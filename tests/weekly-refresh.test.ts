import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ATLAS_DATA } from '../src/data';
import { s } from '../src/data/sources/helper';
import type { SourceRecord } from '../src/types/atlas';
import {
  evaluateWeeklyRefresh,
  extractSemanticDocumentText,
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
