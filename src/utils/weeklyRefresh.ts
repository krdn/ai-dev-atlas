import type { GoalPath, SourceRecord } from '../types/atlas';

export type RefreshStatus =
  | 'unchanged'
  | 'changed'
  | 'restricted_manual'
  | 'invalid_source'
  | 'fetch_failed';

export interface SourceProbeResult {
  sourceId: string;
  url: string;
  ok: boolean;
  httpStatus?: number;
  finalUrl?: string;
  /** 리다이렉트 경유지 URL 목록 (모든 경유지가 공식 HTTPS 검증을 통과해야 함) */
  redirectChain?: string[];
  fingerprint?: string;
  title?: string;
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
  httpStatus?: number;
  finalUrl?: string;
}

export interface WeeklyRefreshReport {
  checkedAt: string;
  /** 실패·잘못된 출처가 있거나 변경 후보가 0건이면 기존 공개본 유지 */
  preserveExistingData: boolean;
  /** 예상치 못한 오류·잘못된 출처가 0건이고 유효 변경 후보가 1건 이상일 때만 Draft PR 후보 허용 */
  canCreateDraftPr: boolean;
  summary: {
    total: number;
    changed: number;
    unchanged: number;
    restrictedManual: number;
    invalidSource: number;
    fetchFailed: number;
  };
  /** 사전 접근 제한(restricted)으로 분류되어 사람 수동 점검 대상으로 유지된 출처 목록 */
  manualReviewItems: SourceRefreshItem[];
  items: SourceRefreshItem[];
  /**
   * 실제 공개 데이터와 분리된 초안 후보 레코드.
   * - 자동 HTTP 성공이나 지문 일치만으로 verificationStatus를 verified로 바꾸거나
   *   lastVerifiedAt 날짜를 자동으로 앞당기지 않는다.
   * - 사람 검토 전까지 기존 공개 레코드의 verificationStatus와 lastVerifiedAt을 보존한다.
   */
  nextRegistryCandidate: SourceRecord[];
}

const IPV4_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const NUMERIC_OR_HEX_HOST = /^(?:0x[0-9a-f]+|\d+)$/i;

export function isValidOfficialHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    // IPv4 / 단일 정수 IP / IPv6 리터럴(사설 IP·루프백·메타데이터 주소 포함) 거부
    if (IPV4_PATTERN.test(host) || NUMERIC_OR_HEX_HOST.test(host) || host.includes(':')) {
      return false;
    }
    return host.includes('.');
  } catch {
    return false;
  }
}

/**
 * 외부 문서 본문을 신뢰할 수 없는 순수 데이터로만 취급해
 * 스크립트·스타일·주석·변동 공백을 제거한 의미 텍스트와 제목을 추출한다.
 */
export function extractSemanticDocumentText(
  rawBody: string,
  maxTextLength = 65536,
): { title: string; normalizedText: string } {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(rawBody);
  const title = (titleMatch?.[1] ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);

  const stripped = rawBody
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    title,
    normalizedText: `${title}\n${stripped}`.trim().slice(0, maxTextLength),
  };
}

function hasInvalidRedirect(probe: SourceProbeResult): string | null {
  if (probe.redirectChain) {
    for (const hop of probe.redirectChain) {
      if (!isValidOfficialHttpsUrl(hop)) {
        return `리다이렉트 경유지(${hop})가 안전한 공식 HTTPS 주소가 아닙니다. 기존 공개 원본을 보존합니다.`;
      }
    }
  }
  if (probe.finalUrl && !isValidOfficialHttpsUrl(probe.finalUrl)) {
    return `리다이렉트 최종 URL(${probe.finalUrl})이 안전한 공식 HTTPS 주소가 아닙니다. 기존 공개 원본을 보존합니다.`;
  }
  return null;
}

/**
 * 주간 공식 출처 대조 결과를 Fail-Closed로 판정한다.
 * - 사전에 verificationStatus === 'restricted'로 등록된 출처는 명시적 수동 확인 목록
 *   (restricted_manual)으로 유지하며, 나머지 정상 출처의 변경 후보 생성을 막지 않는다.
 * - 반대로 기존 verified/unverified 출처의 누락·중복·잘못된 URL/리다이렉트·신규 403/5xx 오류는
 *   Fail-Closed로 기존 공개본을 보존하고 후보 생성을 차단한다.
 * - 자동 HTTP 200 응답이나 지문 일치만으로 verificationStatus를 verified로 승격하거나
 *   lastVerifiedAt 날짜를 부여·갱신하지 않는다(사람 검토 후 Draft PR에서만 갱신).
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

  const findImpactedGoals = (stationIds: string[]): string[] => {
    const stationSet = new Set(stationIds);
    return params.goals
      .filter((goal) => goal.steps.some((step) => stationSet.has(step.stationId)))
      .map((goal) => goal.id);
  };

  // 1) 미등록 출처 및 중복 probe 분류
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

  // 2) 등록된 모든 출처 검증
  for (const existing of params.currentSources) {
    const impactedGoals = findImpactedGoals(existing.impactedStationIds);
    const matchingProbes = probesBySourceId.get(existing.id) ?? [];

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

    const probe = matchingProbes[0];

    // URL 및 리다이렉트 경유지/최종 URL 검증은 사전 restricted 여부와 무관하게 항상 적용
    if (probe) {
      if (!isValidOfficialHttpsUrl(probe.url) || probe.url !== existing.url) {
        items.push({
          sourceId: existing.id,
          status: 'invalid_source',
          reason:
            '공식 HTTPS URL 형식이 아니거나 등록된 원천 URL과 다릅니다. 기존 공개 원본을 보존합니다.',
          impactedStationIds: existing.impactedStationIds,
          impactedGoalIds: impactedGoals,
          httpStatus: probe.httpStatus,
          finalUrl: probe.finalUrl,
        });
        continue;
      }

      const redirectError = hasInvalidRedirect(probe);
      if (redirectError) {
        items.push({
          sourceId: existing.id,
          status: 'invalid_source',
          reason: redirectError,
          impactedStationIds: existing.impactedStationIds,
          impactedGoalIds: impactedGoals,
          httpStatus: probe.httpStatus,
          finalUrl: probe.finalUrl,
        });
        continue;
      }
    }

    // 사전 restricted 출처: 명시적 수동 확인 목록으로 유지(정상 후보 차단 금지, 자동 verified 승격 금지)
    if (existing.verificationStatus === 'restricted') {
      const validHttp =
        probe !== undefined &&
        probe.ok &&
        (probe.httpStatus === undefined || (probe.httpStatus >= 200 && probe.httpStatus < 300));
      items.push({
        sourceId: existing.id,
        status: 'restricted_manual',
        reason: validHttp
          ? '사전 접근 제한 출처에서 응답이 확인되었으나 자동 확인됨(verified)·확인일 부여를 하지 않고 사람 수동 확인 목록으로 유지합니다.'
          : `사전 접근 제한 출처(${probe?.httpStatus ? `HTTP ${probe.httpStatus}` : '자동 조회 제한'})로 수동 확인 목록을 유지합니다. 정상 출처 변경 후보는 계속 진행합니다.`,
        impactedStationIds: existing.impactedStationIds,
        impactedGoalIds: impactedGoals,
        httpStatus: probe?.httpStatus,
        finalUrl: probe?.finalUrl,
        nextFingerprint: probe?.fingerprint,
      });
      continue;
    }

    if (!probe) {
      items.push({
        sourceId: existing.id,
        status: 'fetch_failed',
        reason: '등록된 출처의 조회 결과가 누락되었습니다. 기존 공개 원본을 보존합니다.',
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
          : `예상치 못한 HTTP 오류(${probe.httpStatus ?? 'unknown'}): 기존 공개 원본을 보존합니다.`,
        impactedStationIds: existing.impactedStationIds,
        impactedGoalIds: impactedGoals,
        httpStatus: probe.httpStatus,
        finalUrl: probe.finalUrl,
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
            '이전 검증 지문 기준선이 없어 변경 여부를 판정할 수 없습니다(--bootstrap 초기 기준선 생성 필요). 기존 공개 원본을 보존합니다.',
          impactedStationIds: existing.impactedStationIds,
          impactedGoalIds: impactedGoals,
          httpStatus: probe.httpStatus,
          finalUrl: probe.finalUrl,
          nextFingerprint: probe.fingerprint,
        });
        continue;
      }
      items.push({
        sourceId: existing.id,
        status: 'changed',
        reason:
          '최초 기준선 지문을 수집했습니다(사람 검토 대상이며 verificationStatus·lastVerifiedAt은 자동 변경하지 않습니다).',
        impactedStationIds: existing.impactedStationIds,
        impactedGoalIds: impactedGoals,
        httpStatus: probe.httpStatus,
        finalUrl: probe.finalUrl,
        nextFingerprint: probe.fingerprint,
      });
      continue;
    }

    if (prevFp === probe.fingerprint) {
      // 자동 지문 일치만으로 verified 승격이나 lastVerifiedAt 갱신을 수행하지 않음
      items.push({
        sourceId: existing.id,
        status: 'unchanged',
        reason:
          '이전 기준선 지문과 동일합니다(자동 조회만으로 확인 상태·확인일을 변경하지 않습니다).',
        impactedStationIds: existing.impactedStationIds,
        impactedGoalIds: impactedGoals,
        previousFingerprint: prevFp,
        nextFingerprint: probe.fingerprint,
        httpStatus: probe.httpStatus,
        finalUrl: probe.finalUrl,
      });
      continue;
    }

    // changed: 사람 검토 후 Draft PR에서만 콘텐츠·확인일을 갱신하도록 기존 메타 보존
    items.push({
      sourceId: existing.id,
      status: 'changed',
      reason:
        '공식 문서 지문 변경이 감지되었습니다. 사람 검토용 Draft PR 후보로 기록하며 승인 전까지 기존 확인 상태·확인일을 유지합니다.',
      impactedStationIds: existing.impactedStationIds,
      impactedGoalIds: impactedGoals,
      previousFingerprint: prevFp,
      nextFingerprint: probe.fingerprint,
      httpStatus: probe.httpStatus,
      finalUrl: probe.finalUrl,
    });
  }

  const changed = items.filter((i) => i.status === 'changed').length;
  const unchanged = items.filter((i) => i.status === 'unchanged').length;
  const manualReviewItems = items.filter((i) => i.status === 'restricted_manual');
  const restrictedManual = manualReviewItems.length;
  const invalidSource = items.filter((i) => i.status === 'invalid_source').length;
  const fetchFailed = items.filter((i) => i.status === 'fetch_failed').length;

  const hasFailures = invalidSource > 0 || fetchFailed > 0;
  // 자동 실행 단계에서는 기존 공개 레코드의 verificationStatus 및 lastVerifiedAt을 절대 임의 변조하지 않음
  const nextRegistryCandidate = params.currentSources.map((s) => ({ ...s }));

  return {
    checkedAt: params.checkedAt,
    preserveExistingData: hasFailures || changed === 0,
    canCreateDraftPr: !hasFailures && changed > 0,
    summary: {
      total: items.length,
      changed,
      unchanged,
      restrictedManual,
      invalidSource,
      fetchFailed,
    },
    manualReviewItems,
    items,
    nextRegistryCandidate,
  };
}
