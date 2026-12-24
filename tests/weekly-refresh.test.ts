import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ATLAS_DATA } from '../src/data';
import type { SourceRecord } from '../src/types/atlas';
import {
  evaluateWeeklyRefresh,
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
const sampleFixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8')) as SampleFixture;

function makeHealthyProbesForAll(changedId?: string): SourceProbeResult[] {
  return sampleFixture.currentSources.map((src) => ({
    sourceId: src.id,
    url: src.url,
    ok: true,
    httpStatus: 200,
    fingerprint:
      src.id === changedId
        ? `${sampleFixture.previousFingerprints[src.id]}-updated`
        : sampleFixture.previousFingerprints[src.id],
  }));
}

describe('주간 공식 출처 갱신 검증 (격리된 예시 픽스처 전용, Fail-Closed)', () => {
  it('전체 출처가 모두 정상 조회되고 1건만 변경(changed)일 때 Draft PR 후보를 만들되 변경 출처의 확인일은 사람 검토 전까지 앞당기지 않는다', () => {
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
      invalidSource: 0,
      fetchFailed: 0,
    });
    expect(report.preserveExistingData).toBe(false);
    expect(report.canCreateDraftPr).toBe(true);

    const changedItem = report.items.find((i) => i.sourceId === 'sample-changed');
    expect(changedItem?.impactedStationIds).toContain('frontend');
    expect(changedItem?.impactedGoalIds).toContain('goal-first-web-service');

    // M6: 사람 검토 전 changed 출처의 lastVerifiedAt은 이전 날짜(2026-12-21) 유지, unchanged만 갱신
    const changedCand = report.nextRegistryCandidate.find((s) => s.id === 'sample-changed');
    const unchangedCand = report.nextRegistryCandidate.find((s) => s.id === 'sample-unchanged');
    expect(changedCand?.lastVerifiedAt).toBe('2026-12-21');
    expect(unchangedCand?.lastVerifiedAt).toBe('2026-12-28');
  });

  it('전체 출처가 무변경(unchanged)일 때는 불필요한 PR을 만들지 않는다', () => {
    const probes = makeHealthyProbesForAll();
    const report = evaluateWeeklyRefresh({
      checkedAt: sampleFixture.checkedAt,
      currentSources: sampleFixture.currentSources,
      previousFingerprints: sampleFixture.previousFingerprints,
      probes,
      goals: ATLAS_DATA.goals,
    });

    expect(report.summary.unchanged).toBe(4);
    expect(report.summary.changed).toBe(0);
    expect(report.preserveExistingData).toBe(true);
    expect(report.canCreateDraftPr).toBe(false);
  });

  it('B1: 일부 출처 probe가 누락되거나 빈 배열이거나 중복되면 Fail-Closed로 기존 공개본을 보존한다', () => {
    // 1) 빈 probes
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

    // 2) 1건만 변경 probe 보내고 나머지 3건 누락
    const partialReport = evaluateWeeklyRefresh({
      checkedAt: sampleFixture.checkedAt,
      currentSources: sampleFixture.currentSources,
      previousFingerprints: sampleFixture.previousFingerprints,
      probes: makeHealthyProbesForAll('sample-changed').slice(0, 1),
      goals: ATLAS_DATA.goals,
    });
    expect(partialReport.summary.changed).toBe(1);
    expect(partialReport.summary.fetchFailed).toBe(3);
    expect(partialReport.preserveExistingData).toBe(true);
    expect(partialReport.canCreateDraftPr).toBe(false);
    expect(partialReport.nextRegistryCandidate).toEqual(sampleFixture.currentSources);

    // 3) 동일 sourceId 중복 probe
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
  });

  it('이전 지문 스냅샷이 비어 있으면 자동 변경으로 오판하지 않고 기존 공개본을 보존한다', () => {
    const report = evaluateWeeklyRefresh({
      checkedAt: sampleFixture.checkedAt,
      currentSources: sampleFixture.currentSources,
      previousFingerprints: {},
      probes: makeHealthyProbesForAll(),
      goals: ATLAS_DATA.goals,
    });
    expect(report.summary.invalidSource).toBe(4);
    expect(report.preserveExistingData).toBe(true);
    expect(report.canCreateDraftPr).toBe(false);
    expect(report.nextRegistryCandidate).toEqual(sampleFixture.currentSources);
  });

  it('잘못된 URL(비-HTTPS, 사설 IP, 자격증명 포함)·조회 실패(HTTP 503)가 섞이면 기존 공개본을 100% 보존한다', () => {
    expect(isValidOfficialHttpsUrl('https://169.254.169.254/latest')).toBe(false);
    expect(isValidOfficialHttpsUrl('https://user:pass@example.org/doc')).toBe(false);
    expect(isValidOfficialHttpsUrl('http://example.org/doc')).toBe(false);
    expect(isValidOfficialHttpsUrl('https://www.w3.org/TR/WCAG22/')).toBe(true);

    const report = evaluateWeeklyRefresh({
      checkedAt: sampleFixture.checkedAt,
      currentSources: sampleFixture.currentSources,
      previousFingerprints: sampleFixture.previousFingerprints,
      probes: sampleFixture.probes,
      goals: ATLAS_DATA.goals,
    });

    expect(report.summary).toEqual({
      total: 4,
      changed: 1,
      unchanged: 1,
      invalidSource: 1,
      fetchFailed: 1,
    });
    expect(report.preserveExistingData).toBe(true);
    expect(report.canCreateDraftPr).toBe(false);
    expect(report.nextRegistryCandidate).toEqual(sampleFixture.currentSources);
  });
});
