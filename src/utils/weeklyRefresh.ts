import type { GoalPath, SourceRecord } from '../types/atlas';

export type RefreshStatus = 'unchanged' | 'changed' | 'invalid_source' | 'fetch_failed';

export interface SourceProbeResult {
  sourceId: string;
  url: string;
  ok: boolean;
  httpStatus?: number;
  finalUrl?: string;
  fingerprint?: string;
  error?: string;
}

export interface SourceRefreshItem {
  sourceId: string;
  status: RefreshStatus;
  reason: string;
  impactedStationIds: string[];
  impactedGoalIds: string[];
  previousFingerprint?: string;
  nextFingerprint?: string;
}

export interface WeeklyRefreshReport {
  checkedAt: string;
  /** 실패·누락·중복·잘못된 출처가 하나라도 있으면 자동 반영 차단, 기존 공개본 유지 */
  preserveExistingData: boolean;
  canCreateDraftPr: boolean;
  summary: {
    total: number;
    changed: number;
    unchanged: number;
    invalidSource: number;
    fetchFailed: number;
  };
  items: SourceRefreshItem[];
  /**
   * 실제 공개 데이터와 분리된 초안 후보 레코드.
   * - 실패/잘못된 출처 발생 시: 기존 공개 원본 100% 보존.
   * - changed 출처: 사람이 Draft PR을 검토하기 전까지 기존 lastVerifiedAt을 임의로 앞당기지 않음.
   * - unchanged 출처: 이전 지문 일치 검증 완료 시에만 lastVerifiedAt 갱신 허용.
   */
  nextRegistryCandidate: SourceRecord[];
}

const IPV4_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/;

export function isValidOfficialHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return false;
    }
    // IPv4 / IPv6 리터럴(사설 IP·메타데이터 주소 포함) 거부
    if (IPV4_PATTERN.test(host) || host.includes(':')) return false;
    return host.includes('.');
  } catch {
    return false;
  }
}

/**
 * 주간 공식 출처 대조 결과를 Fail-Closed로 판정한다.
 * - currentSources 전체를 기준으로 누락된 probe는 fetch_failed로 처리한다.
 * - 미등록 sourceId나 중복 probe는 invalid_source로 처리한다.
 * - changed 출처는 사람 검토 전까지 lastVerifiedAt을 미리 올리지 않는다.
 */
export function evaluateWeeklyRefresh(params: {
  checkedAt: string;
  currentSources: readonly SourceRecord[];
  previousFingerprints: Readonly<Record<string, string>>;
  probes: readonly SourceProbeResult[];
  goals: readonly GoalPath[];
  allowBootstrap?: boolean;
}): WeeklyRefreshReport {
  const sourceById = new Map(params.currentSources.map((s) => [s.id, s]));
  const probesBySourceId = new Map<string, SourceProbeResult[]>();
  const items: SourceRefreshItem[] = [];
  const updatedDate = params.checkedAt.slice(0, 10);
  const nextById = new Map(params.currentSources.map((s) => [s.id, { ...s }]));

  const findImpactedGoals = (stationIds: string[]): string[] => {
    const stationSet = new Set(stationIds);
    return params.goals
      .filter((goal) => goal.steps.some((step) => stationSet.has(step.stationId)))
      .map((goal) => goal.id);
  };

  // 1) 미등록 출처 및 중복 probe 먼저 분류
  for (const probe of params.probes) {
    if (!sourceById.has(probe.sourceId)) {
      items.push({
        sourceId: probe.sourceId,
        status: 'invalid_source',
        reason: '등록되지 않은 출처 ID입니다. 기존 공개 원본을 보존합니다.',
        impactedStationIds: [],
        impactedGoalIds: [],
      });
      continue;
    }
    const bucket = probesBySourceId.get(probe.sourceId) ?? [];
    bucket.push(probe);
    probesBySourceId.set(probe.sourceId, bucket);
  }

  // 2) 등록된 모든 출처를 빠짐없이 검증 (조회 누락 시 fetch_failed)
  for (const existing of params.currentSources) {
    const impactedGoals = findImpactedGoals(existing.impactedStationIds);
    const matchingProbes = probesBySourceId.get(existing.id) ?? [];

    if (matchingProbes.length === 0) {
      items.push({
        sourceId: existing.id,
        status: 'fetch_failed',
        reason: '등록된 출처의 조회 결과가 누락되었습니다. 기존 공개 원본을 보존합니다.',
        impactedStationIds: existing.impactedStationIds,
        impactedGoalIds: impactedGoals,
      });
      continue;
    }

    if (matchingProbes.length > 1) {
      items.push({
        sourceId: existing.id,
        status: 'invalid_source',
        reason: `동일 출처에 중복 조회 결과(${matchingProbes.length}건)가 있습니다. 기존 공개 원본을 보존합니다.`,
        impactedStationIds: existing.impactedStationIds,
        impactedGoalIds: impactedGoals,
      });
      continue;
    }

    const probe = matchingProbes[0]!;

    if (!isValidOfficialHttpsUrl(probe.url) || probe.url !== existing.url) {
      items.push({
        sourceId: existing.id,
        status: 'invalid_source',
        reason: '공식 HTTPS URL 형식이 아니거나 등록된 원천 URL과 다릅니다. 기존 공개 원본을 보존합니다.',
        impactedStationIds: existing.impactedStationIds,
        impactedGoalIds: impactedGoals,
      });
      continue;
    }

    if (probe.finalUrl && !isValidOfficialHttpsUrl(probe.finalUrl)) {
      items.push({
        sourceId: existing.id,
        status: 'invalid_source',
        reason: '리다이렉트 최종 URL이 안전한 공식 HTTPS 주소가 아닙니다. 기존 공개 원본을 보존합니다.',
        impactedStationIds: existing.impactedStationIds,
        impactedGoalIds: impactedGoals,
      });
      continue;
    }

    const validHttp =
      probe.httpStatus === undefined || (probe.httpStatus >= 200 && probe.httpStatus < 300);

    if (!probe.ok || !validHttp || !probe.fingerprint) {
      items.push({
        sourceId: existing.id,
        status: 'fetch_failed',
        reason: probe.error
          ? `조회 실패(${probe.error}): 기존 공개 원본을 보존합니다.`
          : `HTTP 오류(${probe.httpStatus ?? 'unknown'}): 기존 공개 원본을 보존합니다.`,
        impactedStationIds: existing.impactedStationIds,
        impactedGoalIds: impactedGoals,
      });
      continue;
    }

    const prevFp = params.previousFingerprints[existing.id];
    if (!prevFp) {
      if (!params.allowBootstrap) {
        items.push({
          sourceId: existing.id,
          status: 'invalid_source',
          reason:
            '이전 검증 지문 스냅샷이 없어 변경 여부를 판정할 수 없습니다(부트스트랩 필요). 기존 공개 원본을 보존합니다.',
          impactedStationIds: existing.impactedStationIds,
          impactedGoalIds: impactedGoals,
          nextFingerprint: probe.fingerprint,
        });
        continue;
      }
      items.push({
        sourceId: existing.id,
        status: 'changed',
        reason: '초기 부트스트랩 지문이 기록되었습니다(사람 검토 필요, 확인일 미변경).',
        impactedStationIds: existing.impactedStationIds,
        impactedGoalIds: impactedGoals,
        nextFingerprint: probe.fingerprint,
      });
      continue;
    }

    if (prevFp === probe.fingerprint) {
      items.push({
        sourceId: existing.id,
        status: 'unchanged',
        reason: '이전 확인 지문과 동일합니다.',
        impactedStationIds: existing.impactedStationIds,
        impactedGoalIds: impactedGoals,
        previousFingerprint: prevFp,
        nextFingerprint: probe.fingerprint,
      });
      const candidate = nextById.get(existing.id);
      if (candidate) {
        candidate.lastVerifiedAt = updatedDate;
        candidate.verificationStatus = 'verified';
      }
      continue;
    }

    // changed: 사람 검토 후 확인일을 갱신하도록 기존 lastVerifiedAt 유지
    items.push({
      sourceId: existing.id,
      status: 'changed',
      reason:
        '공식 문서 지문 변경이 감지되었습니다. 검토용 Draft PR 후보로 기록하며 사람 승인 전까지 확인일을 유지합니다.',
      impactedStationIds: existing.impactedStationIds,
      impactedGoalIds: impactedGoals,
      previousFingerprint: prevFp,
      nextFingerprint: probe.fingerprint,
    });
  }

  const changed = items.filter((i) => i.status === 'changed').length;
  const unchanged = items.filter((i) => i.status === 'unchanged').length;
  const invalidSource = items.filter((i) => i.status === 'invalid_source').length;
  const fetchFailed = items.filter((i) => i.status === 'fetch_failed').length;

  const hasFailures = invalidSource > 0 || fetchFailed > 0;
  const nextRegistryCandidate = hasFailures
    ? params.currentSources.map((s) => ({ ...s }))
    : params.currentSources.map((s) => nextById.get(s.id) ?? { ...s });

  return {
    checkedAt: params.checkedAt,
    preserveExistingData: hasFailures || changed === 0,
    canCreateDraftPr: !hasFailures && changed > 0,
    summary: {
      total: items.length,
      changed,
      unchanged,
      invalidSource,
      fetchFailed,
    },
    items,
    nextRegistryCandidate,
  };
}
