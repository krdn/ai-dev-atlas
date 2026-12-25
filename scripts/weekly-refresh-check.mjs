#!/usr/bin/env node
/**
 * 주간 공식 출처 대조 점검 CLI (공개 데이터 무변경·후보 판정 전용).
 * - src/utils/weeklyRefresh.ts 및 src/data/index.ts와 동일한 판정·리다이렉트 경계 로직을 공유한다.
 * - --fixture <path.json>: 격리된 결정적 시나리오 검증(외부 네트워크 없음, CI 포함 가능).
 * - --live: 등록된 공식 HTTPS 출처(SOURCE_REGISTRY)만 대상으로 제한된 조회 수행
 *   (고정 DNS + https.request 직접 연결, 리다이렉트 도메인 경계 검증, 타임아웃/용량 상한, 의미 지문 생성).
 * - 이 스크립트는 공개 데이터(src/data/)를 절대 자동 수정하지 않으며,
 *   후보 리포트 출력만 담당한다. 오류/잘못된 출처 발생 시 비정상 종료(exit 1)한다.
 */
import crypto from 'node:crypto';
import dnsSync from 'node:dns';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import {
  assertPublicDns,
  createPinnedLookup,
  DEFAULT_CONCURRENCY,
  DEFAULT_MAX_BYTES,
  DEFAULT_MAX_REDIRECTS,
  DEFAULT_TIMEOUT_MS,
  fetchRegisteredSource,
  isPrivateOrSpecialIp,
  readBodyCapped,
  requestHttpsPinned,
} from './weekly-refresh-net.mjs';

export {
  assertPublicDns,
  createPinnedLookup,
  DEFAULT_CONCURRENCY,
  DEFAULT_MAX_BYTES,
  DEFAULT_MAX_REDIRECTS,
  DEFAULT_TIMEOUT_MS,
  fetchRegisteredSource,
  isPrivateOrSpecialIp,
  readBodyCapped,
  requestHttpsPinned,
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const USAGE_TEXT = `사용법:
  1) 격리 픽스처 검증(오프라인·결정적):
     node scripts/weekly-refresh-check.mjs --fixture <fixture.json> [--expect-fail-closed] [--bootstrap]
  2) 실제 등록 공개 출처 점검(주간 자동화용, 공개 원본 무변경):
     node scripts/weekly-refresh-check.mjs --live --baseline <baseline.json> [--out-report <report.json>]
     node scripts/weekly-refresh-check.mjs --live --bootstrap --out-baseline <baseline.json> [--out-report <report.json>]`;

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

function parseIntegerOption(flagName, rawValue, { min, max }) {
  if (typeof rawValue !== 'string' || !/^-?\d+$/.test(rawValue.trim())) {
    throw new Error(`${flagName} 옵션 값은 유한한 정수여야 합니다: ${String(rawValue)}`);
  }
  const num = Number(rawValue.trim());
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    throw new Error(`${flagName} 옵션 값은 ${min}..${max} 범위의 정수여야 합니다: ${rawValue}`);
  }
  return num;
}

export function parseArgs(argv) {
  const opts = {
    help: false,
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
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) {
        throw new Error(`${arg} 옵션에 값이 필요합니다.`);
      }
      i += 1;
      return argv[i];
    };

    if (arg === '--help' || arg === '-h') {
      opts.help = true;
      return opts;
    }
    if (arg === '--fixture') opts.fixture = path.resolve(next());
    else if (arg === '--live') opts.live = true;
    else if (arg === '--baseline') opts.baseline = path.resolve(next());
    else if (arg === '--bootstrap') opts.bootstrap = true;
    else if (arg === '--out-report') opts.outReport = path.resolve(next());
    else if (arg === '--out-baseline') opts.outBaseline = path.resolve(next());
    else if (arg === '--expect-fail-closed') opts.expectFailClosed = true;
    else if (arg === '--source-id') opts.sourceIds.push(next());
    else if (arg === '--timeout-ms') {
      opts.timeoutMs = parseIntegerOption('--timeout-ms', next(), { min: 1, max: 300_000 });
    } else if (arg === '--max-bytes') {
      opts.maxBytes = parseIntegerOption('--max-bytes', next(), {
        min: 1,
        max: 10 * 1024 * 1024,
      });
    } else if (arg === '--max-redirects') {
      opts.maxRedirects = parseIntegerOption('--max-redirects', next(), { min: 0, max: 10 });
    } else if (arg === '--concurrency') {
      opts.concurrency = parseIntegerOption('--concurrency', next(), { min: 1, max: 32 });
    } else {
      throw new Error(`알 수 없는 옵션: ${arg}`);
    }
  }

  if ((opts.fixture && opts.live) || (!opts.fixture && !opts.live)) {
    throw new Error('--fixture <path> 또는 --live 중 하나만 지정해야 합니다.');
  }
  return opts;
}

/**
 * 기준선 JSON을 원자적(동일 디렉터리 임시 파일 -> fsync -> rename)으로 기록하고 기존 파일을 보호한다.
 * - invalid_source 또는 fetch_failed가 1건이라도 존재하면(hasFailures=true) 절대 파일을 건드리지 않는다.
 * - allowOverwrite=false(--bootstrap 미지정) 상태에서 기존 파일이 있으면 즉시 덮어쓰기를 거부한다.
 */
export function saveBaselineAtomically({ outPath, payload, hasFailures, allowOverwrite }) {
  if (hasFailures) {
    return { written: false, reason: 'has_failures' };
  }
  const resolvedOut = path.resolve(outPath);
  if (!allowOverwrite && fs.existsSync(resolvedOut)) {
    throw new Error(
      `--bootstrap 옵션 없이는 기존 기준선 파일을 덮어쓸 수 없습니다: ${resolvedOut}`,
    );
  }

  const dir = path.dirname(resolvedOut);
  fs.mkdirSync(dir, { recursive: true });
  const nonce = `${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}`;
  const tmpPath = path.join(dir, `.${path.basename(resolvedOut)}.${nonce}.tmp`);
  const content = JSON.stringify(payload, null, 2) + '\n';

  let fd = null;
  try {
    fd = fs.openSync(tmpPath, 'wx', 0o644);
    fs.writeFileSync(fd, content, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;

    if (!allowOverwrite && fs.existsSync(resolvedOut)) {
      throw new Error(
        `--bootstrap 옵션 없이는 기존 기준선 파일을 덮어쓸 수 없습니다: ${resolvedOut}`,
      );
    }
    fs.renameSync(tmpPath, resolvedOut);
    return { written: true, outPath: resolvedOut };
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
    throw err;
  }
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

export async function runWeeklyRefreshCli(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(USAGE_TEXT);
    return 0;
  }

  if (opts.outBaseline && !opts.bootstrap && fs.existsSync(opts.outBaseline)) {
    throw new Error(
      `--bootstrap 옵션 없이는 기존 기준선 파일을 덮어쓸 수 없습니다: ${opts.outBaseline}`,
    );
  }

  dnsSync.setDefaultResultOrder('ipv4first');
  if (typeof net.setDefaultAutoSelectFamily === 'function') {
    net.setDefaultAutoSelectFamily(false);
  }

  const { refreshMod, dataMod } = await loadSharedModules();
  const { evaluateWeeklyRefresh } = refreshMod;
  const { ATLAS_DATA } = dataMod;

  let report;
  let modeLabel;
  let probes = [];
  let targetSources = [];
  let checkedAt;

  if (opts.fixture) {
    modeLabel = 'fixture';
    const fixture = JSON.parse(fs.readFileSync(opts.fixture, 'utf8'));
    checkedAt = fixture.checkedAt;
    targetSources = fixture.currentSources;
    probes = fixture.probes;
    report = evaluateWeeklyRefresh({
      checkedAt,
      currentSources: targetSources,
      previousFingerprints: fixture.previousFingerprints ?? {},
      probes,
      goals: ATLAS_DATA.goals,
      allowBootstrap: opts.bootstrap || Boolean(fixture.allowBootstrap),
    });
  } else {
    modeLabel = 'live';
    checkedAt = new Date().toISOString();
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
        return {
          sourceId: source.id,
          url: source.url,
          ok: false,
          httpStatus: 403,
          error: '사전 접근 제한 출처(자동 조회 제외·수동 확인 유지)',
        };
      }
      const first = await fetchRegisteredSource(source, refreshMod, opts);
      const errText = String(first.error || '');
      const isTransient =
        !first.ok &&
        (first.httpStatus === undefined ||
          first.httpStatus === 502 ||
          first.httpStatus === 503 ||
          first.httpStatus === 504) &&
        !errText.includes('차단') &&
        !errText.includes('허용되지');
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
  }

  const hasFailures = report.summary.invalidSource > 0 || report.summary.fetchFailed > 0;

  if (opts.outBaseline) {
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
      saveBaselineAtomically({
        outPath: opts.outBaseline,
        payload: baselinePayload,
        hasFailures,
        allowOverwrite: opts.bootstrap,
      });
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
        bodyTruncated: Boolean(i.bodyTruncated),
        textTruncated: Boolean(i.textTruncated),
        truncated: Boolean(i.truncated),
        reason: i.reason,
      })),
    truncatedSources: report.items
      .filter((i) => i.bodyTruncated || i.textTruncated || i.truncated)
      .map((i) => ({
        sourceId: i.sourceId,
        bodyTruncated: Boolean(i.bodyTruncated),
        textTruncated: Boolean(i.textTruncated),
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

  if (opts.expectFailClosed) {
    if (!hasFailures || !report.preserveExistingData || report.canCreateDraftPr) {
      console.error('Fail-Closed 기대 조건을 충족하지 못했습니다.');
      return 1;
    }
    return 0;
  }

  return hasFailures ? 1 : 0;
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename);
  } catch {
    return path.resolve(process.argv[1]) === __filename;
  }
}

if (isExecutedDirectly()) {
  runWeeklyRefreshCli(process.argv.slice(2))
    .then((code) => {
      if (code !== 0) process.exit(code);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
