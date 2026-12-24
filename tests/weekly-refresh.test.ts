import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough, Readable } from 'node:stream';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  assertPublicDns,
  fetchRegisteredSource,
  isPrivateOrSpecialIp,
  parseArgs,
  readBodyCapped,
  saveBaselineAtomically,
} from '../scripts/weekly-refresh-check.mjs';
import { ATLAS_DATA } from '../src/data';
import { s } from '../src/data/sources/helper';
import type { SourceRecord } from '../src/types/atlas';
import {
  evaluateWeeklyRefresh,
  extractSemanticDocumentText,
  isAllowedRedirectUrl,
  isValidOfficialHttpsUrl,
  type SourceProbeResult,
} from '../src/utils/weeklyRefresh';

interface SampleFixture {
  checkedAt: string;
  currentSources: SourceRecord[];
  previousFingerprints: Record<string, string>;
  probes: SourceProbeResult[];
}

const fixturePath = path.resolve(__dirname, 'fixtures/weekly-refresh-sample.json');
const cliScriptPath = path.resolve(__dirname, '../scripts/weekly-refresh-check.mjs');
const sampleFixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8')) as SampleFixture;

function makeHealthyProbesForAll(changedId?: string): SourceProbeResult[] {
  return sampleFixture.currentSources.map((src) => ({
    sourceId: src.id,
    url: src.url,
    ok: true,
    httpStatus: 200,
    finalUrl: src.url,
    redirectChain: [],
    fingerprint:
      src.id === changedId
        ? `${sampleFixture.previousFingerprints[src.id]}-updated`
        : sampleFixture.previousFingerprints[src.id],
  }));
}

describe('주간 공식 출처 갱신 검증 (격리된 예시 픽스처 전용, Fail-Closed)', () => {
  it('전체 출처 정상 + 1건 변경 시 Draft PR 후보를 허용하되, unchanged/changed 모두 확인 상태와 확인일을 자동 변경하지 않는다', () => {
    const probes = makeHealthyProbesForAll('sample-changed');
    const report = evaluateWeeklyRefresh({
      checkedAt: sampleFixture.checkedAt,
      currentSources: sampleFixture.currentSources,
      previousFingerprints: sampleFixture.previousFingerprints,
      probes,
      goals: ATLAS_DATA.goals,
    });

    expect(report.items).toHaveLength(sampleFixture.currentSources.length);
    expect(report.summary).toEqual({
      total: 4,
      changed: 1,
      unchanged: 3,
      restrictedManual: 0,
      invalidSource: 0,
      fetchFailed: 0,
    });
    expect(report.preserveExistingData).toBe(false);
    expect(report.canCreateDraftPr).toBe(true);

    const changedItem = report.items.find((i) => i.sourceId === 'sample-changed');
    expect(changedItem?.impactedStationIds).toContain('frontend');
    expect(changedItem?.impactedGoalIds).toContain('goal-first-web-service');

    // 자동 HTTP 200·지문 일치만으로 확인일(lastVerifiedAt)이나 verificationStatus를 자동 승격/갱신하지 않음
    const changedCand = report.nextRegistryCandidate.find((s) => s.id === 'sample-changed');
    const unchangedCand = report.nextRegistryCandidate.find((s) => s.id === 'sample-unchanged');
    expect(changedCand?.lastVerifiedAt).toBe('2026-12-21');
    expect(unchangedCand?.lastVerifiedAt).toBe('2026-12-21');
  });

  it('기본 출처 헬퍼 s()와 unverified 출처는 자동 HTTP 200·지문 일치만으로 verified나 확인일을 부여하지 않는다', () => {
    const defaultSrc = s(
      'sample-default',
      'platform',
      'Example Org',
      'Default Unverified Doc',
      'https://example.org/default',
      '미검증 기본 생성',
    );
    expect(defaultSrc.verificationStatus).toBe('unverified');
    expect(defaultSrc.lastVerifiedAt).toBeNull();

    const unverifiedSource: SourceRecord = {
      ...defaultSrc,
      impactedStationIds: ['frontend'],
    };
    const report = evaluateWeeklyRefresh({
      checkedAt: '2026-12-28T00:00:00Z',
      currentSources: [unverifiedSource],
      previousFingerprints: { 'sample-default': 'sha256-same' },
      probes: [
        {
          sourceId: 'sample-default',
          url: unverifiedSource.url,
          ok: true,
          httpStatus: 200,
          finalUrl: unverifiedSource.url,
          fingerprint: 'sha256-same',
        },
      ],
      goals: ATLAS_DATA.goals,
    });
    expect(report.summary.unchanged).toBe(1);
    expect(report.nextRegistryCandidate[0]?.verificationStatus).toBe('unverified');
    expect(report.nextRegistryCandidate[0]?.lastVerifiedAt).toBeNull();
  });

  it('사전 restricted 출처 1건(HTTP 403 또는 200)은 수동 확인 목록으로 유지하며 정상 변경 후보를 막지 않고 자동 verified로 승격하지 않는다', () => {
    const restrictedSource: SourceRecord = {
      id: 'sample-restricted',
      category: 'research',
      organization: 'Restricted Publisher',
      title: 'Restricted Paper',
      url: 'https://restricted.example.org/doi',
      verificationStatus: 'restricted',
      lastVerifiedAt: null,
      verificationNote: '자동화 HTTP 403 접근 제한',
      impactedStationIds: ['ai-fundamentals'],
    };
    const sources = [...sampleFixture.currentSources, restrictedSource];

    // 1) 기존 제한 1건(403) + 정상 변경 1건 + 무변경 3건 공존 → 정상 변경 후보 허용
    const probesWith403: SourceProbeResult[] = [
      ...makeHealthyProbesForAll('sample-changed'),
      {
        sourceId: 'sample-restricted',
        url: restrictedSource.url,
        ok: false,
        httpStatus: 403,
        error: 'HTTP 403',
      },
    ];
    const changedReport = evaluateWeeklyRefresh({
      checkedAt: sampleFixture.checkedAt,
      currentSources: sources,
      previousFingerprints: sampleFixture.previousFingerprints,
      probes: probesWith403,
      goals: ATLAS_DATA.goals,
    });
    expect(changedReport.summary).toEqual({
      total: 5,
      changed: 1,
      unchanged: 3,
      restrictedManual: 1,
      invalidSource: 0,
      fetchFailed: 0,
    });
    expect(changedReport.canCreateDraftPr).toBe(true);
    expect(changedReport.manualReviewItems).toHaveLength(1);
    expect(changedReport.manualReviewItems[0]?.sourceId).toBe('sample-restricted');
    const keptRestricted = changedReport.nextRegistryCandidate.find(
      (item) => item.id === 'sample-restricted',
    );
    expect(keptRestricted?.verificationStatus).toBe('restricted');
    expect(keptRestricted?.lastVerifiedAt).toBeNull();

    // 2) 기존 제한 1건이 HTTP 200을 반환하더라도 자동 verified/확인일 부여 금지 + 전체 무변경이면 PR 미생성
    const probesWith200Unchanged: SourceProbeResult[] = [
      ...makeHealthyProbesForAll(),
      {
        sourceId: 'sample-restricted',
        url: restrictedSource.url,
        ok: true,
        httpStatus: 200,
        finalUrl: restrictedSource.url,
        fingerprint: 'sha256-restricted-body',
      },
    ];
    const unchangedReport = evaluateWeeklyRefresh({
      checkedAt: sampleFixture.checkedAt,
      currentSources: sources,
      previousFingerprints: sampleFixture.previousFingerprints,
      probes: probesWith200Unchanged,
      goals: ATLAS_DATA.goals,
    });
    expect(unchangedReport.summary.restrictedManual).toBe(1);
    expect(unchangedReport.summary.changed).toBe(0);
    expect(unchangedReport.canCreateDraftPr).toBe(false);
    expect(unchangedReport.preserveExistingData).toBe(true);
    const stillRestricted = unchangedReport.nextRegistryCandidate.find(
      (item) => item.id === 'sample-restricted',
    );
    expect(stillRestricted?.verificationStatus).toBe('restricted');
    expect(stillRestricted?.lastVerifiedAt).toBeNull();
  });

  it('기존 verified 출처의 신규 HTTP 403은 예상치 못한 실패(fetch_failed)로 처리해 기존본 보존 및 후보 생성을 차단한다', () => {
    const probes = makeHealthyProbesForAll('sample-changed').map((p) =>
      p.sourceId === 'sample-unchanged'
        ? { ...p, ok: false, httpStatus: 403, fingerprint: undefined, error: 'HTTP 403' }
        : p,
    );
    const report = evaluateWeeklyRefresh({
      checkedAt: sampleFixture.checkedAt,
      currentSources: sampleFixture.currentSources,
      previousFingerprints: sampleFixture.previousFingerprints,
      probes,
      goals: ATLAS_DATA.goals,
    });

    expect(report.summary.fetchFailed).toBe(1);
    expect(report.preserveExistingData).toBe(true);
    expect(report.canCreateDraftPr).toBe(false);
    expect(report.nextRegistryCandidate).toEqual(sampleFixture.currentSources);
  });

  it('잘못된 리다이렉트 경유지(redirectChain)나 최종 URL(finalUrl)은 Fail-Closed로 차단한다', () => {
    const probesBadHop = makeHealthyProbesForAll('sample-changed').map((p) =>
      p.sourceId === 'sample-changed'
        ? {
            ...p,
            redirectChain: ['http://downgrade.example.org/step', 'https://example.org/final'],
            finalUrl: 'https://example.org/final',
          }
        : p,
    );
    const hopReport = evaluateWeeklyRefresh({
      checkedAt: sampleFixture.checkedAt,
      currentSources: sampleFixture.currentSources,
      previousFingerprints: sampleFixture.previousFingerprints,
      probes: probesBadHop,
      goals: ATLAS_DATA.goals,
    });
    expect(hopReport.summary.invalidSource).toBe(1);
    expect(hopReport.canCreateDraftPr).toBe(false);
    expect(hopReport.preserveExistingData).toBe(true);

    const probesBadFinal = makeHealthyProbesForAll('sample-changed').map((p) =>
      p.sourceId === 'sample-changed'
        ? { ...p, finalUrl: 'https://169.254.169.254/latest/meta-data/' }
        : p,
    );
    const finalReport = evaluateWeeklyRefresh({
      checkedAt: sampleFixture.checkedAt,
      currentSources: sampleFixture.currentSources,
      previousFingerprints: sampleFixture.previousFingerprints,
      probes: probesBadFinal,
      goals: ATLAS_DATA.goals,
    });
    expect(finalReport.summary.invalidSource).toBe(1);
    expect(finalReport.canCreateDraftPr).toBe(false);
    expect(finalReport.preserveExistingData).toBe(true);
  });

  it('일부 출처 probe가 누락·중복되거나 이전 기준선이 비어 있으면 Fail-Closed로 기존 공개본을 보존한다', () => {
    const emptyReport = evaluateWeeklyRefresh({
      checkedAt: sampleFixture.checkedAt,
      currentSources: sampleFixture.currentSources,
      previousFingerprints: sampleFixture.previousFingerprints,
      probes: [],
      goals: ATLAS_DATA.goals,
    });
    expect(emptyReport.summary.fetchFailed).toBe(4);
    expect(emptyReport.preserveExistingData).toBe(true);
    expect(emptyReport.canCreateDraftPr).toBe(false);

    const dupProbes = makeHealthyProbesForAll('sample-changed');
    dupProbes.push({ ...dupProbes[0]! });
    const dupReport = evaluateWeeklyRefresh({
      checkedAt: sampleFixture.checkedAt,
      currentSources: sampleFixture.currentSources,
      previousFingerprints: sampleFixture.previousFingerprints,
      probes: dupProbes,
      goals: ATLAS_DATA.goals,
    });
    expect(dupReport.summary.invalidSource).toBe(1);
    expect(dupReport.preserveExistingData).toBe(true);
    expect(dupReport.canCreateDraftPr).toBe(false);

    const noBaselineReport = evaluateWeeklyRefresh({
      checkedAt: sampleFixture.checkedAt,
      currentSources: sampleFixture.currentSources,
      previousFingerprints: {},
      probes: makeHealthyProbesForAll(),
      goals: ATLAS_DATA.goals,
    });
    expect(noBaselineReport.summary.invalidSource).toBe(4);
    expect(noBaselineReport.preserveExistingData).toBe(true);
    expect(noBaselineReport.canCreateDraftPr).toBe(false);
  });

  it('잘못된 URL·조회 실패(503)·의미 텍스트 추출이 안전하게 동작하고 CLI가 오류 시 비정상 종료(exit 1)한다', () => {
    expect(isValidOfficialHttpsUrl('https://169.254.169.254/latest')).toBe(false);
    expect(isValidOfficialHttpsUrl('https://127.0.0.1/doc')).toBe(false);
    expect(isValidOfficialHttpsUrl('https://sub.localhost/doc')).toBe(false);
    expect(isValidOfficialHttpsUrl('https://user:pass@example.org/doc')).toBe(false);
    expect(isValidOfficialHttpsUrl('http://example.org/doc')).toBe(false);
    expect(isValidOfficialHttpsUrl('https://www.w3.org/TR/WCAG22/')).toBe(true);

    const extracted = extractSemanticDocumentText(
      '<html><head><title>SQLx Docs</title><style>body{color:red}</style></head><body><!-- ignore --><script>alert(1)</script><h1>SQLx</h1><p>Async SQL</p></body></html>',
    );
    expect(extracted.title).toBe('SQLx Docs');
    expect(extracted.normalizedText).toContain('SQLx Async SQL');
    expect(extracted.normalizedText).not.toContain('alert(1)');
    expect(extracted.normalizedText).not.toContain('color:red');

    // 1) 실패 포함 fixture: 기본 실행은 비정상 종료(exit 1), --expect-fail-closed는 정상 검증 통과(exit 0)
    let exitedNonZero = false;
    try {
      execFileSync(process.execPath, [cliScriptPath, '--fixture', fixturePath], {
        stdio: 'pipe',
      });
    } catch {
      exitedNonZero = true;
    }
    expect(exitedNonZero).toBe(true);

    const failClosedOut = execFileSync(
      process.execPath,
      [cliScriptPath, '--fixture', fixturePath, '--expect-fail-closed'],
      { encoding: 'utf8' },
    );
    const failClosedJson = JSON.parse(failClosedOut);
    expect(failClosedJson.preserveExistingData).toBe(true);
    expect(failClosedJson.canCreateDraftPr).toBe(false);
    expect(failClosedJson.summary.invalidSource).toBe(1);
    expect(failClosedJson.summary.fetchFailed).toBe(1);

    // 2) 임시 격리 픽스처: 사전 restricted 1건 + 정상 changed 1건 공존 시 CLI 정상 종료(exit 0) 및 후보 출력
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-weekly-test-'));
    try {
      const healthyPath = path.join(tmpDir, 'healthy-with-restricted.json');
      const healthyFixture = {
        checkedAt: sampleFixture.checkedAt,
        currentSources: [
          ...sampleFixture.currentSources,
          {
            id: 'sample-restricted',
            category: 'research',
            organization: 'Publisher',
            title: 'Restricted Paper',
            url: 'https://restricted.example.org/paper',
            verificationStatus: 'restricted',
            lastVerifiedAt: null,
            verificationNote: 'HTTP 403',
            impactedStationIds: ['ai-fundamentals'],
          },
        ],
        previousFingerprints: sampleFixture.previousFingerprints,
        probes: [
          ...makeHealthyProbesForAll('sample-changed'),
          {
            sourceId: 'sample-restricted',
            url: 'https://restricted.example.org/paper',
            ok: false,
            httpStatus: 403,
            error: 'HTTP 403',
          },
        ],
      };
      fs.writeFileSync(healthyPath, JSON.stringify(healthyFixture), 'utf8');
      const okOut = execFileSync(process.execPath, [cliScriptPath, '--fixture', healthyPath], {
        encoding: 'utf8',
      });
      const okJson = JSON.parse(okOut);
      expect(okJson.canCreateDraftPr).toBe(true);
      expect(okJson.summary.restrictedManual).toBe(1);
      expect(okJson.summary.changed).toBe(1);
      expect(okJson.summary.fetchFailed).toBe(0);
      expect(okJson.changedCandidates).toHaveLength(1);
      expect(okJson.manualReviewSources).toHaveLength(1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

interface MockHttpStep {
  statusCode: number;
  headers?: Record<string, string>;
  bodyChunks?: Array<Buffer | string>;
  /** 본문 전송 도중 스트림 오류 발생 시뮬레이션 */
  streamErrorAfterFirstChunk?: Error;
  /** 응답 헤더 또는 본문 끝을 지연시켜 타임아웃 유발 */
  hangBodyMs?: number;
  /** 소켓 연결 시뮬레이션 원격 IP (기본: lookup 결과 IP) */
  socketRemoteAddress?: string;
}

function createMockHttpsRequest(
  steps: MockHttpStep[],
  recordedCalls: Array<{
    hostname: string;
    servername: string;
    rejectUnauthorized: boolean;
    pinnedIp: string;
    pinnedFamily: number;
    pinnedAll: Array<{ address: string; family: number }>;
  }>,
) {
  let callIdx = 0;
  return function mockRequest(
    options: {
      hostname: string;
      servername: string;
      rejectUnauthorized: boolean;
      lookup: (
        host: string,
        opts: { all?: boolean },
        cb: (
          err: Error | null,
          addressOrList?: string | Array<{ address: string; family: number }>,
          family?: number,
        ) => void,
      ) => void;
    },
    onResponse: (res: PassThrough & { statusCode?: number; headers?: Record<string, string>; complete?: boolean }) => void,
  ) {
    const step = steps[callIdx];
    callIdx += 1;
    if (!step) {
      throw new Error(`예상치 못한 추가 HTTP 요청(${callIdx})`);
    }

    const req = new EventEmitter() as EventEmitter & {
      end: () => void;
      destroy: (err?: Error) => void;
      destroyed: boolean;
    };
    req.destroyed = false;
    let currentRes: (PassThrough & { complete?: boolean }) | null = null;

    req.destroy = (err?: Error) => {
      if (req.destroyed) return;
      req.destroyed = true;
      if (currentRes && !currentRes.destroyed) {
        currentRes.destroy(err);
      }
      if (err) {
        queueMicrotask(() => {
          if (req.listenerCount('error') > 0) req.emit('error', err);
        });
      }
    };

    req.end = () => {
      let pinnedIp = '';
      let pinnedFamily = 0;
      let pinnedAll: Array<{ address: string; family: number }> = [];
      let lookupErr: Error | null = null;

      options.lookup(options.hostname, { all: false }, (err, addr, fam) => {
        if (err) lookupErr = err;
        else {
          pinnedIp = String(addr ?? '');
          pinnedFamily = Number(fam ?? 0);
        }
      });
      options.lookup(options.hostname, { all: true }, (err, list) => {
        if (!err && Array.isArray(list)) pinnedAll = list;
      });

      if (lookupErr) {
        req.destroy(lookupErr);
        return;
      }

      recordedCalls.push({
        hostname: options.hostname,
        servername: options.servername,
        rejectUnauthorized: options.rejectUnauthorized,
        pinnedIp,
        pinnedFamily,
        pinnedAll,
      });

      const fakeSocket = new EventEmitter() as EventEmitter & { remoteAddress?: string };
      fakeSocket.remoteAddress = step.socketRemoteAddress ?? pinnedIp;
      req.emit('socket', fakeSocket);
      fakeSocket.emit('connect');
      if (req.destroyed) return;
      fakeSocket.emit('secureConnect');
      if (req.destroyed) return;

      const res = new PassThrough() as PassThrough & {
        statusCode?: number;
        headers?: Record<string, string>;
        complete?: boolean;
      };
      res.statusCode = step.statusCode;
      res.headers = Object.fromEntries(
        Object.entries(step.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]),
      );
      res.complete = false;
      const origResDestroy = res.destroy.bind(res);
      res.destroy = ((err?: Error) => {
        if (!res.destroyed && !res.complete) {
          res.emit('aborted');
        }
        return origResDestroy(err);
      }) as typeof res.destroy;
      currentRes = res;

      onResponse(res);

      queueMicrotask(() => {
        if (req.destroyed || res.destroyed) return;
        const chunks = step.bodyChunks ?? [];
        if (step.streamErrorAfterFirstChunk) {
          if (chunks[0] !== undefined) res.write(chunks[0]);
          res.destroy(step.streamErrorAfterFirstChunk);
          return;
        }
        if (step.hangBodyMs && step.hangBodyMs > 0) {
          if (chunks[0] !== undefined) res.write(chunks[0]);
          setTimeout(() => {
            if (!req.destroyed && !res.destroyed) {
              for (const c of chunks.slice(1)) res.write(c);
              res.complete = true;
              res.end();
            }
          }, step.hangBodyMs);
          return;
        }
        for (const c of chunks) {
          if (req.destroyed || res.destroyed) return;
          res.write(c);
        }
        if (!req.destroyed && !res.destroyed) {
          res.complete = true;
          res.end();
        }
      });
    };

    return req;
  };
}

describe('주간 갱신기 네트워크·리다이렉트 보안 하드닝 및 CLI 경계 단위 테스트 (100% 오프라인)', () => {
  it('isPrivateOrSpecialIp가 IPv4/IPv6/IPv4-mapped/NAT64/멀티캐스트/예약/공인 IP 경계를 수치 CIDR로 정확히 판정한다', () => {
    // IPv4 차단 대역 경계값
    const blockedIpv4 = [
      '0.0.0.0',
      '0.255.255.255',
      '10.0.0.1',
      '10.255.255.254',
      '100.64.0.0',
      '100.127.255.255',
      '127.0.0.1',
      '127.255.255.254',
      '169.254.0.1',
      '169.254.169.254',
      '169.254.255.255',
      '172.16.0.1',
      '172.31.255.255',
      '192.0.0.1',
      '192.0.2.10',
      '192.88.99.1',
      '192.168.0.5',
      '192.168.255.255',
      '198.18.0.1',
      '198.19.255.255',
      '198.51.100.42',
      '203.0.113.7',
      '224.0.0.1',
      '239.255.255.255',
      '240.0.0.1',
      '255.255.255.255',
    ];
    for (const ip of blockedIpv4) {
      expect(isPrivateOrSpecialIp(ip), `차단되어야 할 IPv4: ${ip}`).toBe(true);
    }

    // IPv4 공인 대역 인접 경계값
    const publicIpv4 = [
      '1.1.1.1',
      '8.8.8.8',
      '93.184.216.34',
      '100.63.255.255',
      '100.128.0.0',
      '172.15.255.255',
      '172.32.0.0',
      '192.0.1.1',
      '192.88.98.255',
      '192.88.100.1',
      '198.17.255.255',
      '198.20.0.0',
      '223.255.255.255',
    ];
    for (const ip of publicIpv4) {
      expect(isPrivateOrSpecialIp(ip), `허용되어야 할 공인 IPv4: ${ip}`).toBe(false);
    }

    // IPv6 차단 대역 (IPv4-mapped 점 표기/16진 표기/비압축 표기, NAT64, Teredo, 6to4, ULA, 링크/사이트로컬, 멀티캐스트, 문서/Discard)
    const blockedIpv6 = [
      '::',
      '::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '0:0:0:0:0:ffff:7f00:0001',
      '::ffff:169.254.169.254',
      '::ffff:a9fe:a9fe',
      '0000:0000:0000:0000:0000:ffff:0a00:0001',
      '::ffff:93.184.216.34',
      '::127.0.0.1',
      '64:ff9b::169.254.169.254',
      '64:ff9b::8.8.8.8',
      '64:ff9b:1:abcd::1',
      '100::1',
      '100::ffff:ffff:ffff:ffff',
      '2001:db8::1',
      '2001:0db8:85a3::8a2e:0370:7334',
      '2001::1',
      '2001:0000:4136:e378:8000:63bf:3fff:fdd2',
      '2002:7f00:0001::1',
      '2002:5db8:d822::1',
      'fc00::1',
      'fd12:3456:789a::1',
      'fe80::1',
      'febf:ffff::1',
      'fec0::1',
      'feff:ffff::1',
      'ff00::1',
      'ff02::1',
      'fe80::1%eth0',
      'not-an-ip',
      '',
    ];
    for (const ip of blockedIpv6) {
      expect(isPrivateOrSpecialIp(ip), `차단되어야 할 IPv6/비정상 입력: ${ip}`).toBe(true);
    }

    // IPv6 공인 글로벌 유니캐스트
    const publicIpv6 = [
      '2606:4700:4700::1111',
      '2001:4860:4860::8888',
      '2606:2800:220:1:248:1893:25c8:1946',
      '2a04:4e42::561',
      '100:0:0:1::1', // 100::/64 바깥
    ];
    for (const ip of publicIpv6) {
      expect(isPrivateOrSpecialIp(ip), `허용되어야 할 공인 IPv6: ${ip}`).toBe(false);
    }
  });

  it('DNS rebinding TOCTOU를 제거해 단일 DNS 해석 공인 IP를 소켓에 고정하고, 사설/혼합 DNS나 변조 소켓 IP는 즉시 차단한다', async () => {
    const testSource: SourceRecord = {
      id: 'src-rebinding-check',
      category: 'platform',
      organization: 'Example Org',
      title: 'Example Docs',
      url: 'https://docs.example.com/guide',
      verificationStatus: 'verified',
      lastVerifiedAt: '2026-12-24',
      verificationNote: '단위 테스트용',
      impactedStationIds: ['backend'],
    };

    // 1) 최초 DNS 조회는 공인 IP 반환, 만약 2차 조회가 일어나면 169.254.169.254를 반환하는 공격 시뮬레이터
    let dnsCallCount = 0;
    const rebindingLookup = async (hostname: string) => {
      dnsCallCount += 1;
      expect(hostname).toBe('docs.example.com');
      if (dnsCallCount === 1) {
        return [
          { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 },
          { address: '93.184.216.34', family: 4 },
        ];
      }
      return [{ address: '169.254.169.254', family: 4 }];
    };

    const recordedCalls: Array<{
      hostname: string;
      servername: string;
      rejectUnauthorized: boolean;
      pinnedIp: string;
      pinnedFamily: number;
      pinnedAll: Array<{ address: string; family: number }>;
    }> = [];
    const mockReq = createMockHttpsRequest(
      [
        {
          statusCode: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
          bodyChunks: ['<html><head><title>Pinned OK</title></head><body>Safe content</body></html>'],
        },
      ],
      recordedCalls,
    );

    const okProbe = await fetchRegisteredSource(
      testSource,
      { isValidOfficialHttpsUrl, isAllowedRedirectUrl, extractSemanticDocumentText },
      {
        timeoutMs: 2000,
        maxBytes: 512 * 1024,
        maxRedirects: 5,
        lookupFn: rebindingLookup,
        requestFn: mockReq,
      },
    );

    expect(okProbe.ok).toBe(true);
    expect(dnsCallCount).toBe(1); // 2차 DNS 재해석 0회 보장
    expect(recordedCalls).toHaveLength(1);
    expect(recordedCalls[0]?.pinnedIp).toBe('93.184.216.34'); // IPv4 우선 고정
    expect(recordedCalls[0]?.pinnedFamily).toBe(4);
    expect(recordedCalls[0]?.servername).toBe('docs.example.com');
    expect(recordedCalls[0]?.rejectUnauthorized).toBe(true);

    // 2) 공인 IP + 사설/메타데이터 IP가 섞인 DNS 응답은 소켓 연결 자체가 일어나기 전에 즉시 차단
    let requestAttemptedOnMixedDns = false;
    await expect(
      assertPublicDns('mixed.example.com', {
        lookupFn: async () => [
          { address: '93.184.216.34', family: 4 },
          { address: '169.254.169.254', family: 4 },
        ],
      }),
    ).rejects.toThrow(/사설\/특수 IP 차단/);

    const mixedProbe = await fetchRegisteredSource(
      testSource,
      { isValidOfficialHttpsUrl, isAllowedRedirectUrl, extractSemanticDocumentText },
      {
        timeoutMs: 2000,
        maxBytes: 512 * 1024,
        maxRedirects: 5,
        lookupFn: async () => [
          { address: '93.184.216.34', family: 4 },
          { address: '::ffff:7f00:1', family: 6 },
        ],
        requestFn: () => {
          requestAttemptedOnMixedDns = true;
          throw new Error('소켓 연결이 호출되면 안 됩니다');
        },
      },
    );
    expect(mixedProbe.ok).toBe(false);
    expect(requestAttemptedOnMixedDns).toBe(false);
    expect(mixedProbe.error).toContain('사설/특수 IP 차단');

    // 3) 소켓 연결 시 remoteAddress가 고정 공인 IP가 아닌 사설 IP로 변조된 경우 방어선 차단
    const rogueSocketProbe = await fetchRegisteredSource(
      testSource,
      { isValidOfficialHttpsUrl, isAllowedRedirectUrl, extractSemanticDocumentText },
      {
        timeoutMs: 2000,
        maxBytes: 512 * 1024,
        maxRedirects: 5,
        lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
        requestFn: createMockHttpsRequest(
          [
            {
              statusCode: 200,
              socketRemoteAddress: '169.254.169.254',
              bodyChunks: ['should never be read'],
            },
          ],
          [],
        ),
      },
    );
    expect(rogueSocketProbe.ok).toBe(false);
    expect(rogueSocketProbe.error).toMatch(/원격 IP 재검증 차단/);
  });

  it('리다이렉트 도메인 경계를 단일 진실 공급원으로 강제해 타 도메인·공용 호스팅 타 테넌트·HTTP 다운그레이드·5홉 초과를 차단하고 allowedRedirectHosts만 예외 허용한다', async () => {
    const cursorSrc: SourceRecord = {
      id: 'src-cursor-legacy',
      category: 'platform',
      organization: 'Cursor',
      title: 'Cursor Docs',
      url: 'https://docs.cursor.com/welcome',
      verificationStatus: 'verified',
      lastVerifiedAt: '2026-12-24',
      verificationNote: '테스트용',
      impactedStationIds: ['dev-environment'],
    };

    // 1) isAllowedRedirectUrl 경계 단위 판정
    expect(isAllowedRedirectUrl(cursorSrc, 'https://docs.cursor.com/en/welcome')).toBe(true);
    expect(isAllowedRedirectUrl(cursorSrc, 'https://cursor.com/docs')).toBe(true);
    expect(isAllowedRedirectUrl(cursorSrc, 'https://www.cursor.com/docs')).toBe(true);
    expect(isAllowedRedirectUrl(cursorSrc, 'https://docs.grok.com/welcome')).toBe(false);
    expect(isAllowedRedirectUrl(cursorSrc, 'http://docs.cursor.com/welcome')).toBe(false);
    expect(isAllowedRedirectUrl('https://localhost./admin', 'https://localhost./admin')).toBe(false);

    // 공용 호스팅/멀티테넌트 타 서브도메인 전환 차단
    const ghPagesSrc = { url: 'https://a.github.io/project/' };
    expect(isAllowedRedirectUrl(ghPagesSrc, 'https://a.github.io/project/v2/')).toBe(true);
    expect(isAllowedRedirectUrl(ghPagesSrc, 'https://b.github.io/project/')).toBe(false);
    expect(isAllowedRedirectUrl(ghPagesSrc, 'https://github.io/')).toBe(false);
    expect(
      isAllowedRedirectUrl({ url: 'https://mermaid.js.org/intro/' }, 'https://evil.js.org/intro/'),
    ).toBe(false);
    expect(
      isAllowedRedirectUrl({ url: 'https://app-a.vercel.app/' }, 'https://app-b.vercel.app/'),
    ).toBe(false);
    expect(
      isAllowedRedirectUrl({ url: 'https://docs.a.co.uk/guide' }, 'https://docs.b.co.uk/guide'),
    ).toBe(false);
    expect(
      isAllowedRedirectUrl({ url: 'https://docs.a.co.uk/guide' }, 'https://www.a.co.uk/guide'),
    ).toBe(true);

    // 명시적 allowedRedirectHosts 화이트리스트가 지정된 출처만 타 도메인 리다이렉트 허용
    const doiSrc: SourceRecord = {
      ...cursorSrc,
      id: 'src-doi-whitelisted',
      url: 'https://doi.org/10.1145/000000',
      allowedRedirectHosts: ['dl.acm.org'],
    };
    expect(isAllowedRedirectUrl({ url: doiSrc.url }, 'https://dl.acm.org/doi/10.1145/000000')).toBe(
      false,
    );
    expect(isAllowedRedirectUrl(doiSrc, 'https://dl.acm.org/doi/10.1145/000000')).toBe(true);
    expect(isAllowedRedirectUrl(doiSrc, 'https://evil.acm.org/doi/10.1145/000000')).toBe(false);

    // 2) fetchRegisteredSource + evaluateWeeklyRefresh 통합: docs.cursor.com -> docs.grok.com 즉시 연결 중단 & invalid_source 판정
    const queriedHosts: string[] = [];
    const crossDomainProbe = await fetchRegisteredSource(
      cursorSrc,
      { isValidOfficialHttpsUrl, isAllowedRedirectUrl, extractSemanticDocumentText },
      {
        timeoutMs: 2000,
        maxBytes: 512 * 1024,
        maxRedirects: 5,
        lookupFn: async (host: string) => {
          queriedHosts.push(host);
          return [{ address: '93.184.216.34', family: 4 }];
        },
        requestFn: createMockHttpsRequest(
          [
            {
              statusCode: 302,
              headers: { location: 'https://docs.grok.com/hijacked' },
            },
          ],
          [],
        ),
      },
    );
    expect(crossDomainProbe.ok).toBe(false);
    expect(queriedHosts).toEqual(['docs.cursor.com']); // docs.grok.com으로는 DNS 조회조차 나가지 않음
    expect(crossDomainProbe.finalUrl).toBe('https://docs.grok.com/hijacked');

    const evalCrossDomain = evaluateWeeklyRefresh({
      checkedAt: '2026-12-28T00:00:00Z',
      currentSources: [cursorSrc],
      previousFingerprints: { [cursorSrc.id]: 'sha256:prev' },
      probes: [crossDomainProbe],
      goals: ATLAS_DATA.goals,
    });
    expect(evalCrossDomain.summary.invalidSource).toBe(1);
    expect(evalCrossDomain.summary.changed).toBe(0);
    expect(evalCrossDomain.canCreateDraftPr).toBe(false);
    expect(evalCrossDomain.preserveExistingData).toBe(true);

    // 만약 외부 픽스처가 ok: true로 변조된 타 도메인 finalUrl을 넘기더라도 evaluateWeeklyRefresh가 동일하게 invalid_source로 차단
    const evalForgedOk = evaluateWeeklyRefresh({
      checkedAt: '2026-12-28T00:00:00Z',
      currentSources: [cursorSrc],
      previousFingerprints: { [cursorSrc.id]: 'sha256:prev' },
      probes: [
        {
          sourceId: cursorSrc.id,
          url: cursorSrc.url,
          ok: true,
          httpStatus: 200,
          redirectChain: ['https://docs.grok.com/hijacked'],
          finalUrl: 'https://docs.grok.com/hijacked',
          fingerprint: 'sha256:forged',
        },
      ],
      goals: ATLAS_DATA.goals,
    });
    expect(evalForgedOk.summary.invalidSource).toBe(1);
    expect(evalForgedOk.canCreateDraftPr).toBe(false);

    // 3) 5홉 초과 리다이렉트 차단 (6번째 302에서 실패)
    const tooManyRedirectsProbe = await fetchRegisteredSource(
      cursorSrc,
      { isValidOfficialHttpsUrl, isAllowedRedirectUrl, extractSemanticDocumentText },
      {
        timeoutMs: 2000,
        maxBytes: 512 * 1024,
        maxRedirects: 5,
        lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
        requestFn: createMockHttpsRequest(
          Array.from({ length: 6 }, (_, idx) => ({
            statusCode: 302,
            headers: { location: `https://docs.cursor.com/step-${idx + 1}` },
          })),
          [],
        ),
      },
    );
    expect(tooManyRedirectsProbe.ok).toBe(false);
    expect(tooManyRedirectsProbe.error).toContain('최대 리다이렉트 횟수(5) 초과');

    // 4) allowedRedirectHosts가 명시된 출처의 정당한 리다이렉트 성공
    const whitelistedProbe = await fetchRegisteredSource(
      doiSrc,
      { isValidOfficialHttpsUrl, isAllowedRedirectUrl, extractSemanticDocumentText },
      {
        timeoutMs: 2000,
        maxBytes: 512 * 1024,
        maxRedirects: 5,
        lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
        requestFn: createMockHttpsRequest(
          [
            {
              statusCode: 302,
              headers: { location: 'https://dl.acm.org/doi/10.1145/000000' },
            },
            {
              statusCode: 200,
              headers: {
                'content-type': 'text/html',
                'content-encoding': 'gzip',
              },
              bodyChunks: [
                zlib.gzipSync(
                  '<html><head><title>ACM Paper</title></head><body>Official DOI Body</body></html>',
                ),
              ],
            },
          ],
          [],
        ),
      },
    );
    expect(whitelistedProbe.ok).toBe(true);
    expect(whitelistedProbe.title).toBe('ACM Paper');
    expect(whitelistedProbe.finalUrl).toBe('https://dl.acm.org/doi/10.1145/000000');
  });

  it('readBodyCapped 및 fetchRegisteredSource가 512KB / 65,536자 상한 절단 메타데이터를 표기하고 본문 수신 중 타임아웃/스트림 예외를 fetch_failed로 안전 격리한다', async () => {
    // 1) 정확히 상한과 같을 때는 truncated=false, 1바이트 초과 시 truncated=true
    const exactBuf = Buffer.alloc(1024, 'a');
    const exactRes = await readBodyCapped(Readable.from([exactBuf]), 1024);
    expect(exactRes.byteLength).toBe(1024);
    expect(exactRes.truncated).toBe(false);

    const overBuf = Buffer.alloc(512 * 1024 + 500, 'b');
    const overRes = await readBodyCapped(Readable.from([overBuf]), 512 * 1024);
    expect(overRes.byteLength).toBe(512 * 1024);
    expect(overRes.truncated).toBe(true);

    // 2) fetchRegisteredSource에서 512KB 초과 본문 + 65,536자 초과 텍스트 수신 시 bodyTruncated/textTruncated/truncated 표기
    const longSrc: SourceRecord = {
      id: 'src-long-doc',
      category: 'standard',
      organization: 'W3C',
      title: 'Long Spec',
      url: 'https://www.w3.org/TR/long-spec/',
      verificationStatus: 'verified',
      lastVerifiedAt: '2026-12-24',
      verificationNote: '테스트용',
      impactedStationIds: ['frontend'],
    };
    const hugeHtml = `<html><head><title>Huge Spec</title></head><body>${'가나다라마바사 '.repeat(40000)}</body></html>`;
    expect(Buffer.byteLength(hugeHtml, 'utf8')).toBeGreaterThan(512 * 1024);

    const truncatedProbe = await fetchRegisteredSource(
      longSrc,
      { isValidOfficialHttpsUrl, isAllowedRedirectUrl, extractSemanticDocumentText },
      {
        timeoutMs: 2000,
        maxBytes: 512 * 1024,
        maxRedirects: 5,
        lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
        requestFn: createMockHttpsRequest(
          [
            {
              statusCode: 200,
              headers: { 'content-type': 'text/html; charset=utf-8' },
              bodyChunks: [Buffer.from(hugeHtml, 'utf8')],
            },
          ],
          [],
        ),
      },
    );
    expect(truncatedProbe.ok).toBe(true);
    expect(truncatedProbe.bodyTruncated).toBe(true);
    expect(truncatedProbe.textTruncated).toBe(true);
    expect(truncatedProbe.truncated).toBe(true);

    // Brotli 압축된 대용량(>512KB) 본문이 조기 절단될 때도 IncomingMessage aborted가 미처리 에러로 터지지 않는지 검증
    const brotliHuge = zlib.brotliCompressSync(Buffer.from(hugeHtml, 'utf8'), {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 1 },
    });
    const brotliTruncatedProbe = await fetchRegisteredSource(
      longSrc,
      { isValidOfficialHttpsUrl, isAllowedRedirectUrl, extractSemanticDocumentText },
      {
        timeoutMs: 2000,
        maxBytes: 512 * 1024,
        maxRedirects: 5,
        lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
        requestFn: createMockHttpsRequest(
          [
            {
              statusCode: 200,
              headers: { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'br' },
              bodyChunks: [brotliHuge, Buffer.from('trailing', 'utf8')],
              hangBodyMs: 100,
            },
          ],
          [],
        ),
      },
    );
    expect(brotliTruncatedProbe.ok).toBe(true);
    expect(brotliTruncatedProbe.bodyTruncated).toBe(true);
    expect(brotliTruncatedProbe.truncated).toBe(true);

    // 3) 본문 스트리밍 도중 에러 및 타임아웃 발생 시 프로세스 크래시 없이 ok=false 반환 → evaluateWeeklyRefresh에서 fetch_failed
    const streamErrProbe = await fetchRegisteredSource(
      longSrc,
      { isValidOfficialHttpsUrl, isAllowedRedirectUrl, extractSemanticDocumentText },
      {
        timeoutMs: 2000,
        maxBytes: 512 * 1024,
        maxRedirects: 5,
        lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
        requestFn: createMockHttpsRequest(
          [
            {
              statusCode: 200,
              bodyChunks: ['<html><body>partial'],
              streamErrorAfterFirstChunk: new Error('ECONNRESET mid-body'),
            },
          ],
          [],
        ),
      },
    );
    expect(streamErrProbe.ok).toBe(false);
    expect(streamErrProbe.error).toContain('ECONNRESET mid-body');

    const timeoutMidBodyProbe = await fetchRegisteredSource(
      longSrc,
      { isValidOfficialHttpsUrl, isAllowedRedirectUrl, extractSemanticDocumentText },
      {
        timeoutMs: 40,
        maxBytes: 512 * 1024,
        maxRedirects: 5,
        lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
        requestFn: createMockHttpsRequest(
          [
            {
              statusCode: 200,
              bodyChunks: ['<html><body>first chunk', 'never arrives in time</body></html>'],
              hangBodyMs: 250,
            },
          ],
          [],
        ),
      },
    );
    expect(timeoutMidBodyProbe.ok).toBe(false);
    expect(timeoutMidBodyProbe.error).toMatch(/시간 초과|timeout|aborted/i);

    const mixedReport = evaluateWeeklyRefresh({
      checkedAt: '2026-12-28T00:00:00Z',
      currentSources: [longSrc],
      previousFingerprints: { [longSrc.id]: 'sha256:old' },
      probes: [timeoutMidBodyProbe],
      goals: ATLAS_DATA.goals,
    });
    expect(mixedReport.summary.fetchFailed).toBe(1);
    expect(mixedReport.preserveExistingData).toBe(true);
    expect(mixedReport.canCreateDraftPr).toBe(false);
  });

  it('--out-baseline 원자적 저장·기존 파일 보호 및 --timeout-ms/--concurrency 비정상 인자 거부를 검증한다', () => {
    // 1) 비숫자·NaN·0 이하·범위 초과 CLI 옵션 거부
    for (const badArgs of [
      ['--live', '--timeout-ms', 'abc'],
      ['--live', '--timeout-ms', 'NaN'],
      ['--live', '--timeout-ms', '0'],
      ['--live', '--timeout-ms', '-500'],
      ['--live', '--concurrency', 'abc'],
      ['--live', '--concurrency', 'NaN'],
      ['--live', '--concurrency', '0'],
      ['--live', '--concurrency', '-2'],
      ['--live', '--concurrency', '999'],
    ]) {
      expect(() => parseArgs(badArgs), `거부되어야 할 인자: ${badArgs.join(' ')}`).toThrow();
    }

    const validParsed = parseArgs([
      '--live',
      '--baseline',
      'data/source-fingerprints.json',
      '--timeout-ms',
      '15000',
      '--concurrency',
      '12',
    ]);
    expect(validParsed.timeoutMs).toBe(15000);
    expect(validParsed.concurrency).toBe(12);

    // 2) --out-baseline 안전성 검증 (실패 시 바이트 보존, --bootstrap 없이 덮어쓰기 거부, 정상 원자적 저장)
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-baseline-guard-'));
    try {
      const baselineFile = path.join(tmpDir, 'fingerprints.json');
      const originalBytes = Buffer.from('{"fingerprints":{"keep":"exact-original-bytes"}}\n', 'utf8');
      fs.writeFileSync(baselineFile, originalBytes);

      // 2-a) 실패가 1건이라도 있을 때 기존 파일 바이트 100% 보존
      const skippedOnFailure = saveBaselineAtomically({
        outPath: baselineFile,
        payload: { fingerprints: { tampered: 'should-not-write' } },
        hasFailures: true,
        allowOverwrite: true,
      });
      expect(skippedOnFailure.written).toBe(false);
      expect(Buffer.compare(fs.readFileSync(baselineFile), originalBytes)).toBe(0);

      // CLI --fixture(실패 포함) + --bootstrap --out-baseline 실행 시에도 exit 1 및 바이트 100% 보존
      let failedExit = false;
      try {
        execFileSync(
          process.execPath,
          [cliScriptPath, '--fixture', fixturePath, '--bootstrap', '--out-baseline', baselineFile],
          { stdio: 'pipe' },
        );
      } catch {
        failedExit = true;
      }
      expect(failedExit).toBe(true);
      expect(Buffer.compare(fs.readFileSync(baselineFile), originalBytes)).toBe(0);

      // 2-b) --bootstrap(allowOverwrite=false) 없이 기존 기준선 파일 덮어쓰기 거부 및 원본 바이트 보존
      expect(() =>
        saveBaselineAtomically({
          outPath: baselineFile,
          payload: { fingerprints: { overwrite: 'denied' } },
          hasFailures: false,
          allowOverwrite: false,
        }),
      ).toThrow(/--bootstrap/);
      expect(Buffer.compare(fs.readFileSync(baselineFile), originalBytes)).toBe(0);

      // 2-c) 정상 신규 저장 및 --bootstrap 덮어쓰기 시 동일 디렉터리 임시 파일 → rename 원자적 저장 (잔여 .tmp 파일 0개)
      const freshFile = path.join(tmpDir, 'fresh-baseline.json');
      const freshWrite = saveBaselineAtomically({
        outPath: freshFile,
        payload: { generatedAt: '2026-12-28T00:00:00Z', fingerprints: { 'src-a': 'sha256:111' } },
        hasFailures: false,
        allowOverwrite: false,
      });
      expect(freshWrite.written).toBe(true);
      expect(JSON.parse(fs.readFileSync(freshFile, 'utf8')).fingerprints['src-a']).toBe('sha256:111');

      const bootstrapOverwrite = saveBaselineAtomically({
        outPath: baselineFile,
        payload: { generatedAt: '2026-12-28T00:00:00Z', fingerprints: { 'src-b': 'sha256:222' } },
        hasFailures: false,
        allowOverwrite: true,
      });
      expect(bootstrapOverwrite.written).toBe(true);
      expect(JSON.parse(fs.readFileSync(baselineFile, 'utf8')).fingerprints['src-b']).toBe(
        'sha256:222',
      );

      const leftoverTmp = fs.readdirSync(tmpDir).filter((name) => name.endsWith('.tmp'));
      expect(leftoverTmp).toEqual([]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
