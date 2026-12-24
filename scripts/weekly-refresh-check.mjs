#!/usr/bin/env node
/**
 * 주간 공식 출처 대조 점검 CLI (공개 데이터 무변경·후보 판정 전용).
 * - src/utils/weeklyRefresh.ts 및 src/data/index.ts와 동일한 판정 로직을 공유한다.
 * - --fixture <path.json>: 격리된 결정적 시나리오 검증(외부 네트워크 없음, CI 포함 가능).
 * - --live: 등록된 공식 HTTPS 출처(SOURCE_REGISTRY)만 대상으로 제한된 조회 수행
 *   (리다이렉트 경유지·최종 URL·DNS 사설 IP 검증, 타임아웃/용량 제한, 의미 지문 생성).
 * - 이 스크립트는 공개 데이터(src/data/)를 절대 자동 수정하지 않으며,
 *   후보 리포트 출력만 담당한다. 오류/잘못된 출처 발생 시 비정상 종료(exit 1)한다.
 */
import crypto from 'node:crypto';
import dnsSync from 'node:dns';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

// IPv6가 차단·블랙홀된 환경에서 Node fetch(undici)가 ETIMEDOUT에 걸리지 않도록 IPv4 우선 연결
dnsSync.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 512 * 1024;
const DEFAULT_MAX_REDIRECTS = 5;
const DEFAULT_CONCURRENCY = 8;

async function loadSharedModules() {
  const [refreshBuild, dataBuild] = await Promise.all([
    esbuild.build({
      entryPoints: [path.join(repoRoot, 'src/utils/weeklyRefresh.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      write: false,
    }),
    esbuild.build({
      entryPoints: [path.join(repoRoot, 'src/data/index.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      write: false,
    }),
  ]);
  const refreshMod = await import(
    'data:text/javascript;base64,' + Buffer.from(refreshBuild.outputFiles[0].text).toString('base64')
  );
  const dataMod = await import(
    'data:text/javascript;base64,' + Buffer.from(dataBuild.outputFiles[0].text).toString('base64')
  );
  return { refreshMod, dataMod };
}

function isPrivateOrSpecialIp(ip) {
  const family = net.isIP(ip);
  if (family === 4) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrSpecialIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function assertPublicDns(hostname) {
  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error(`DNS 조회 결과 없음(${hostname})`);
  }
  for (const rec of records) {
    if (isPrivateOrSpecialIp(rec.address)) {
      throw new Error(`사설/특수 IP 차단(${hostname} -> ${rec.address})`);
    }
  }
}

async function readBodyCapped(response, maxBytes) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (total + value.byteLength > maxBytes) {
        const remaining = maxBytes - total;
        if (remaining > 0) chunks.push(value.subarray(0, remaining));
        await reader.cancel();
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

async function fetchRegisteredSource(source, { isValidOfficialHttpsUrl, extractSemanticDocumentText }, opts) {
  const redirectChain = [];
  let currentUrl = source.url;

  if (!isValidOfficialHttpsUrl(currentUrl)) {
    return {
      sourceId: source.id,
      url: source.url,
      ok: false,
      error: '등록 URL이 공식 HTTPS 기준에 맞지 않습니다.',
    };
  }

  for (let hop = 0; hop <= opts.maxRedirects; hop += 1) {
    const parsed = new URL(currentUrl);
    try {
      await assertPublicDns(parsed.hostname);
    } catch (err) {
      return {
        sourceId: source.id,
        url: source.url,
        ok: false,
        finalUrl: currentUrl,
        redirectChain,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
    let response;
    try {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AI-Dev-Atlas-SourceCheck/1.0)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      const causeCode = err && typeof err === 'object' && 'cause' in err ? err.cause?.code : undefined;
      const msg = err instanceof Error ? err.message : String(err);
      return {
        sourceId: source.id,
        url: source.url,
        ok: false,
        finalUrl: currentUrl,
        redirectChain,
        error: causeCode ? `${msg} (${causeCode})` : msg,
      };
    }

    const status = response.status;
    if (status >= 300 && status < 400) {
      const loc = response.headers.get('location');
      try {
        await response.body?.cancel();
      } catch {
        // ignore cancel error
      }
      clearTimeout(timer);
      if (!loc) {
        return {
          sourceId: source.id,
          url: source.url,
          ok: false,
          httpStatus: status,
          finalUrl: currentUrl,
          redirectChain,
          error: `리다이렉트 Location 헤더 누락(HTTP ${status})`,
        };
      }
      if (hop === opts.maxRedirects) {
        return {
          sourceId: source.id,
          url: source.url,
          ok: false,
          httpStatus: status,
          finalUrl: currentUrl,
          redirectChain,
          error: `최대 리다이렉트 횟수(${opts.maxRedirects}) 초과`,
        };
      }
      let nextUrl;
      try {
        nextUrl = new URL(loc, currentUrl).toString();
      } catch {
        return {
          sourceId: source.id,
          url: source.url,
          ok: false,
          httpStatus: status,
          finalUrl: loc,
          redirectChain,
          error: `잘못된 리다이렉트 URL(${loc})`,
        };
      }
      redirectChain.push(nextUrl);
      if (!isValidOfficialHttpsUrl(nextUrl)) {
        return {
          sourceId: source.id,
          url: source.url,
          ok: false,
          httpStatus: status,
          finalUrl: nextUrl,
          redirectChain,
          error: `허용되지 않는 리다이렉트 대상(${nextUrl})`,
        };
      }
      currentUrl = nextUrl;
      continue;
    }

    try {
      const rawBody = status >= 200 && status < 300 ? await readBodyCapped(response, opts.maxBytes) : '';
      if (status < 200 || status >= 300) {
        try {
          await response.body?.cancel();
        } catch {
          // ignore
        }
        return {
          sourceId: source.id,
          url: source.url,
          ok: false,
          httpStatus: status,
          finalUrl: currentUrl,
          redirectChain,
          error: `HTTP ${status}`,
        };
      }
      // 외부 문서 본문은 지시문이 아닌 순수 텍스트 데이터로만 해시 계산
      const { title, normalizedText } = extractSemanticDocumentText(rawBody);
      const fingerprint =
        'sha256:' + crypto.createHash('sha256').update(normalizedText, 'utf8').digest('hex');
      return {
        sourceId: source.id,
        url: source.url,
        ok: true,
        httpStatus: status,
        finalUrl: currentUrl,
        redirectChain,
        title,
        fingerprint,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    sourceId: source.id,
    url: source.url,
    ok: false,
    finalUrl: currentUrl,
    redirectChain,
    error: '리다이렉트 처리 종료',
  };
}

function parseArgs(argv) {
  const opts = {
    fixture: null,
    live: false,
    baseline: null,
    bootstrap: false,
    outReport: null,
    outBaseline: null,
    expectFailClosed: false,
    sourceIds: [],
    timeoutMs: DEFAULT_TIMEOUT_MS,
    maxBytes: DEFAULT_MAX_BYTES,
    maxRedirects: DEFAULT_MAX_REDIRECTS,
    concurrency: DEFAULT_CONCURRENCY,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) {
        throw new Error(`${arg} 옵션에 값이 필요합니다.`);
      }
      i += 1;
      return argv[i];
    };
    if (arg === '--fixture') opts.fixture = path.resolve(next());
    else if (arg === '--live') opts.live = true;
    else if (arg === '--baseline') opts.baseline = path.resolve(next());
    else if (arg === '--bootstrap') opts.bootstrap = true;
    else if (arg === '--out-report') opts.outReport = path.resolve(next());
    else if (arg === '--out-baseline') opts.outBaseline = path.resolve(next());
    else if (arg === '--expect-fail-closed') opts.expectFailClosed = true;
    else if (arg === '--source-id') opts.sourceIds.push(next());
    else if (arg === '--timeout-ms') opts.timeoutMs = Math.max(1000, Number(next()));
    else if (arg === '--max-bytes') opts.maxBytes = Math.max(1024, Number(next()));
    else if (arg === '--max-redirects') opts.maxRedirects = Math.max(0, Number(next()));
    else if (arg === '--concurrency') opts.concurrency = Math.max(1, Math.min(16, Number(next())));
    else if (arg === '--help' || arg === '-h') {
      console.log(`사용법:
  1) 격리 픽스처 검증(오프라인·결정적):
     node scripts/weekly-refresh-check.mjs --fixture <fixture.json> [--expect-fail-closed] [--bootstrap]
  2) 실제 등록 공개 출처 점검(주간 자동화용, 공개 원본 무변경):
     node scripts/weekly-refresh-check.mjs --live --baseline <baseline.json> [--out-report <report.json>]
     node scripts/weekly-refresh-check.mjs --live --bootstrap --out-baseline <baseline.json> [--out-report <report.json>]`);
      process.exit(0);
    } else {
      throw new Error(`알 수 없는 옵션: ${arg}`);
    }
  }
  if ((opts.fixture && opts.live) || (!opts.fixture && !opts.live)) {
    throw new Error('--fixture <path> 또는 --live 중 하나만 지정해야 합니다.');
  }
  return opts;
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= items.length) break;
      results[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { refreshMod, dataMod } = await loadSharedModules();
  const { evaluateWeeklyRefresh } = refreshMod;
  const { ATLAS_DATA } = dataMod;

  let report;
  let modeLabel;
  let probes = [];
  let targetSources = [];

  if (opts.fixture) {
    modeLabel = 'fixture';
    const fixture = JSON.parse(fs.readFileSync(opts.fixture, 'utf8'));
    targetSources = fixture.currentSources;
    probes = fixture.probes;
    report = evaluateWeeklyRefresh({
      checkedAt: fixture.checkedAt,
      currentSources: fixture.currentSources,
      previousFingerprints: fixture.previousFingerprints ?? {},
      probes: fixture.probes,
      goals: ATLAS_DATA.goals,
      allowBootstrap: opts.bootstrap || Boolean(fixture.allowBootstrap),
    });
  } else {
    modeLabel = 'live';
    const checkedAt = new Date().toISOString();
    targetSources =
      opts.sourceIds.length > 0
        ? ATLAS_DATA.sources.filter((s) => opts.sourceIds.includes(s.id))
        : ATLAS_DATA.sources;

    if (opts.sourceIds.length > 0 && targetSources.length !== opts.sourceIds.length) {
      const found = new Set(targetSources.map((s) => s.id));
      const unknown = opts.sourceIds.filter((id) => !found.has(id));
      throw new Error(`등록되지 않은 --source-id: ${unknown.join(', ')}`);
    }

    let previousFingerprints = {};
    if (opts.baseline) {
      const rawBaseline = JSON.parse(fs.readFileSync(opts.baseline, 'utf8'));
      previousFingerprints = rawBaseline.fingerprints ?? rawBaseline;
    } else if (!opts.bootstrap) {
      throw new Error('--live 실행 시 --baseline <path> 또는 --bootstrap 을 지정해야 합니다.');
    }

    probes = await runPool(targetSources, opts.concurrency, async (source) => {
      if (source.verificationStatus === 'restricted') {
        // 사전 restricted 출처는 수동 확인 대상으로 유지하며 불필요한 403 재시도 없이 정책 상태 기록
        return {
          sourceId: source.id,
          url: source.url,
          ok: false,
          httpStatus: 403,
          error: '사전 접근 제한 출처(자동 조회 제외·수동 확인 유지)',
        };
      }
      const first = await fetchRegisteredSource(source, refreshMod, opts);
      const isTransient =
        !first.ok &&
        (first.httpStatus === undefined ||
          first.httpStatus === 502 ||
          first.httpStatus === 503 ||
          first.httpStatus === 504) &&
        !String(first.error || '').includes('차단') &&
        !String(first.error || '').includes('허용되지');
      if (isTransient) {
        await new Promise((r) => setTimeout(r, 600));
        return fetchRegisteredSource(source, refreshMod, opts);
      }
      return first;
    });

    report = evaluateWeeklyRefresh({
      checkedAt,
      currentSources: targetSources,
      previousFingerprints,
      probes,
      goals: ATLAS_DATA.goals,
      allowBootstrap: opts.bootstrap,
    });

    if (opts.outBaseline) {
      const hasFailures = report.summary.invalidSource > 0 || report.summary.fetchFailed > 0;
      if (hasFailures) {
        console.error(
          '오류 또는 잘못된 출처가 감지되어 기준선 파일을 생성·덮어쓰지 않고 기존본을 보존합니다.',
        );
      } else {
        const fingerprints = {};
        for (const p of probes) {
          if (p.ok && p.fingerprint) fingerprints[p.sourceId] = p.fingerprint;
        }
        const baselinePayload = {
          generatedAt: checkedAt,
          note: '자동 생성된 공식 출처 의미 텍스트 지문 기준선. 지문 수집/일치만으로 콘텐츠 검증 완료(verified)를 뜻하지 않는다.',
          sourceCount: targetSources.length,
          fingerprintedCount: Object.keys(fingerprints).length,
          restrictedManualIds: report.manualReviewItems.map((m) => m.sourceId),
          fingerprints,
        };
        fs.mkdirSync(path.dirname(opts.outBaseline), { recursive: true });
        fs.writeFileSync(opts.outBaseline, JSON.stringify(baselinePayload, null, 2) + '\n', 'utf8');
      }
    }
  }

  const output = {
    mode: modeLabel,
    fixture: opts.fixture ? path.basename(opts.fixture) : undefined,
    checkedAt: report.checkedAt,
    summary: report.summary,
    preserveExistingData: report.preserveExistingData,
    canCreateDraftPr: report.canCreateDraftPr,
    manualReviewSources: report.manualReviewItems.map((i) => ({
      sourceId: i.sourceId,
      reason: i.reason,
      httpStatus: i.httpStatus,
    })),
    changedCandidates: report.items
      .filter((i) => i.status === 'changed')
      .map((i) => ({
        sourceId: i.sourceId,
        impactedStationIds: i.impactedStationIds,
        impactedGoalIds: i.impactedGoalIds,
        previousFingerprint: i.previousFingerprint,
        nextFingerprint: i.nextFingerprint,
        reason: i.reason,
      })),
    errors: report.items
      .filter((i) => i.status === 'invalid_source' || i.status === 'fetch_failed')
      .map((i) => ({
        sourceId: i.sourceId,
        status: i.status,
        httpStatus: i.httpStatus,
        finalUrl: i.finalUrl,
        reason: i.reason,
      })),
  };

  if (opts.outReport) {
    fs.mkdirSync(path.dirname(opts.outReport), { recursive: true });
    fs.writeFileSync(opts.outReport, JSON.stringify(output, null, 2) + '\n', 'utf8');
  }

  console.log(JSON.stringify(output, null, 2));

  const hasFailures = report.summary.invalidSource > 0 || report.summary.fetchFailed > 0;
  if (opts.expectFailClosed) {
    if (!hasFailures || !report.preserveExistingData || report.canCreateDraftPr) {
      console.error('Fail-Closed 기대 조건을 충족하지 못했습니다.');
      process.exit(1);
    }
    process.exit(0);
  }

  if (hasFailures) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
