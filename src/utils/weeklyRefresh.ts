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
  /** 리다이렉트 경유지 URL 목록 (모든 경유지가 등록 출처의 허용 도메인 경계를 통과해야 함) */
  redirectChain?: string[];
  fingerprint?: string;
  title?: string;
  /** 응답 원문 바이트가 용량 상한(기본 512KB)에서 절단되었는지 여부 */
  bodyTruncated?: boolean;
  /** 정규화 의미 텍스트가 길이 상한(기본 65,536자)에서 절단되었는지 여부 */
  textTruncated?: boolean;
  /** 원문 바이트 또는 의미 텍스트 중 하나라도 상한에서 절단되었는지 여부 */
  truncated?: boolean;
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
  bodyTruncated?: boolean;
  textTruncated?: boolean;
  truncated?: boolean;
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

/**
 * 서로 다른 조직·사용자가 서브도메인 또는 경로 테넌트를 공유하는 공용 호스팅/멀티테넌트 도메인.
 * 이 도메인군에 속한 호스트는 동일 registrable domain이라는 이유만으로 타 서브도메인/호스트 전환을 허용하지 않는다.
 */
export const MULTI_TENANT_REDIRECT_BOUNDARY_DOMAINS: readonly string[] = [
  'github.com',
  'githubusercontent.com',
  'github.io',
  'gitlab.com',
  'gitlab.io',
  'bitbucket.org',
  'bitbucket.io',
  'readthedocs.io',
  'readthedocs.org',
  'vercel.app',
  'netlify.app',
  'pages.dev',
  'workers.dev',
  'web.app',
  'firebaseapp.com',
  'appspot.com',
  'cloudfront.net',
  'amazonaws.com',
  'googleapis.com',
  'azurewebsites.net',
  'azurestaticapps.net',
  'herokuapp.com',
  'onrender.com',
  'fly.dev',
  'railway.app',
  'deno.dev',
  'surge.sh',
  'doi.org',
  'medium.com',
  'substack.com',
  'dev.to',
  'js.org',
  'hf.space',
  'huggingface.co',
  'gitbook.io',
  'mintlify.app',
  'readme.io',
  'notion.site',
];

/** 서브도메인 자체가 개별 테넌트 경계인 공용 호스팅 루트(루트 ↔ www 전환도 금지) */
const SUBDOMAIN_TENANT_ROOTS = new Set<string>([
  'github.io',
  'gitlab.io',
  'bitbucket.io',
  'readthedocs.io',
  'readthedocs.org',
  'vercel.app',
  'netlify.app',
  'pages.dev',
  'workers.dev',
  'web.app',
  'firebaseapp.com',
  'appspot.com',
  'cloudfront.net',
  'amazonaws.com',
  'googleapis.com',
  'azurewebsites.net',
  'azurestaticapps.net',
  'herokuapp.com',
  'onrender.com',
  'fly.dev',
  'railway.app',
  'deno.dev',
  'surge.sh',
  'substack.com',
  'js.org',
  'hf.space',
  'gitbook.io',
  'mintlify.app',
  'readme.io',
  'notion.site',
]);

/** 국가 코드 2단계 공공 접미사(ccSLD) 판정용 2차 레이블 */
const COMMON_CC_SECOND_LEVEL_LABELS = new Set<string>([
  'co',
  'com',
  'org',
  'or',
  'net',
  'ne',
  'gov',
  'go',
  'gob',
  'govt',
  'edu',
  'ed',
  'ac',
  'mil',
  'lg',
  'gr',
  're',
  'me',
]);

/** HTTPS 프로토콜 및 기본 포트(443 또는 포트 생략)만 허용하는지 검사한다. */
function isDefaultHttpsPort(parsed: URL): boolean {
  return parsed.protocol === 'https:' && (parsed.port === '' || parsed.port === '443');
}

export function isValidOfficialHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (!isDefaultHttpsPort(parsed)) return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host.startsWith('.') ||
      host.endsWith('.') ||
      host.includes('..') ||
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

export function isMultiTenantHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return MULTI_TENANT_REDIRECT_BOUNDARY_DOMAINS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );
}

/**
 * 호스트명에서 조직 단위 등록 가능 도메인(registrable domain, eTLD+1)을 계산한다.
 * 국가 코드 2단계 공공 접미사(예: .co.uk, .or.kr, .co.jp, .com.au)는 3개 레이블을 요구한다.
 */
export function getRegistrableDomain(hostname: string): string | null {
  const host = hostname.toLowerCase();
  const labels = host.split('.').filter(Boolean);
  if (labels.length < 2) return null;

  const tld = labels[labels.length - 1]!;
  const sld = labels[labels.length - 2]!;
  if (tld.length === 2 && COMMON_CC_SECOND_LEVEL_LABELS.has(sld)) {
    if (labels.length < 3) return null;
    return labels.slice(-3).join('.');
  }
  return labels.slice(-2).join('.');
}

/**
 * 등록 출처의 리다이렉트 경유지/최종 URL이 허용 도메인 경계 안에 있는지 판정하는 단일 진실 공급원.
 * 1) 원천 URL과 후보 URL 모두 공식 HTTPS 형식(비IP·비localhost·비자격증명)을 통과해야 한다.
 * 2) 해당 출처에 명시적 allowedRedirectHosts가 있으면 소문자 정확 일치 호스트만 예외 허용한다.
 * 3) 동일 호스트명 또는 안전한 www.<host> <-> <host> 전환을 허용한다.
 * 4) 공용 멀티테넌트/호스팅 도메인이 아닌 경우에 한해 동일 조직 registrable domain 하위 도메인 전환을 허용한다.
 */
export function isAllowedRedirectUrl(
  source: Pick<SourceRecord, 'url' | 'allowedRedirectHosts'> | string,
  candidateUrl: string,
): boolean {
  const sourceUrl = typeof source === 'string' ? source : source.url;
  const allowedRedirectHosts =
    typeof source === 'object' && source !== null ? source.allowedRedirectHosts : undefined;

  if (!isValidOfficialHttpsUrl(sourceUrl) || !isValidOfficialHttpsUrl(candidateUrl)) {
    return false;
  }

  const originParsed = new URL(sourceUrl);
  const candidateParsed = new URL(candidateUrl);
  if (!isDefaultHttpsPort(originParsed) || !isDefaultHttpsPort(candidateParsed)) {
    return false;
  }

  const originHost = originParsed.hostname.toLowerCase();
  const candidateHost = candidateParsed.hostname.toLowerCase();

  if (Array.isArray(allowedRedirectHosts) && allowedRedirectHosts.length > 0) {
    const matchedWhitelist = allowedRedirectHosts.some(
      (allowed) => allowed.trim().toLowerCase() === candidateHost,
    );
    if (matchedWhitelist) return true;
  }

  if (candidateHost === originHost) {
    return true;
  }

  if (candidateHost === `www.${originHost}` || originHost === `www.${candidateHost}`) {
    const bareHost = originHost.startsWith('www.') ? candidateHost : originHost;
    if (!SUBDOMAIN_TENANT_ROOTS.has(bareHost)) {
      return true;
    }
  }

  if (isMultiTenantHost(originHost) || isMultiTenantHost(candidateHost)) {
    return false;
  }

  const originRegistrable = getRegistrableDomain(originHost);
  const candidateRegistrable = getRegistrableDomain(candidateHost);
  return Boolean(
    originRegistrable && candidateRegistrable && originRegistrable === candidateRegistrable,
  );
}

/**
 * 외부 문서 본문을 신뢰할 수 없는 순수 데이터로만 취급해
 * 스크립트·스타일·주석·변동 공백을 제거한 의미 텍스트와 제목 및 절단 여부를 추출한다.
 */
export function extractSemanticDocumentText(
  rawBody: string,
  maxTextLength = 65536,
): { title: string; normalizedText: string; textTruncated: boolean } {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(rawBody);
  const title = (titleMatch?.[1] ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);

  const stripped = rawBody
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const combined = `${title}\n${stripped}`.trim();
  const textTruncated = combined.length > maxTextLength;

  return {
    title,
    normalizedText: textTruncated ? combined.slice(0, maxTextLength) : combined,
    textTruncated,
  };
}

function hasInvalidRedirect(existing: SourceRecord, probe: SourceProbeResult): string | null {
  if (probe.redirectChain) {
    for (const hop of probe.redirectChain) {
      if (!isValidOfficialHttpsUrl(hop)) {
        return `리다이렉트 경유지(${hop})가 안전한 공식 HTTPS 주소가 아닙니다. 기존 공개 원본을 보존합니다.`;
      }
      if (!isAllowedRedirectUrl(existing, hop)) {
        return `리다이렉트 경유지(${hop})가 등록 출처(${existing.url})의 허용 도메인 경계를 벗어났습니다. 기존 공개 원본을 보존합니다.`;
      }
    }
  }
  if (probe.finalUrl) {
    if (!isValidOfficialHttpsUrl(probe.finalUrl)) {
      return `리다이렉트 최종 URL(${probe.finalUrl})이 안전한 공식 HTTPS 주소가 아닙니다. 기존 공개 원본을 보존합니다.`;
    }
    if (!isAllowedRedirectUrl(existing, probe.finalUrl)) {
      return `리다이렉트 최종 URL(${probe.finalUrl})이 등록 출처(${existing.url})의 허용 도메인 경계를 벗어났습니다. 기존 공개 원본을 보존합니다.`;
    }
  }
  return null;
}

function attachTruncationMeta(
  item: SourceRefreshItem,
  probe?: SourceProbeResult,
): SourceRefreshItem {
  if (
    !probe ||
    (probe.bodyTruncated === undefined &&
      probe.textTruncated === undefined &&
      probe.truncated === undefined)
  ) {
    return item;
  }
  const bodyTruncated = Boolean(probe.bodyTruncated);
  const textTruncated = Boolean(probe.textTruncated);
  return {
    ...item,
    bodyTruncated,
    textTruncated,
    truncated: Boolean(probe.truncated ?? (bodyTruncated || textTruncated)),
  };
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

    // URL 및 리다이렉트 경유지/최종 URL 도메인 경계 검증은 사전 restricted 여부와 무관하게 항상 적용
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

      const redirectError = hasInvalidRedirect(existing, probe);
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
      items.push(
        attachTruncationMeta(
          {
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
          },
          probe,
        ),
      );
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
        items.push(
          attachTruncationMeta(
            {
              sourceId: existing.id,
              status: 'invalid_source',
              reason:
                '이전 검증 지문 기준선이 없어 변경 여부를 판정할 수 없습니다(--bootstrap 초기 기준선 생성 필요). 기존 공개 원본을 보존합니다.',
              impactedStationIds: existing.impactedStationIds,
              impactedGoalIds: impactedGoals,
              httpStatus: probe.httpStatus,
              finalUrl: probe.finalUrl,
              nextFingerprint: probe.fingerprint,
            },
            probe,
          ),
        );
        continue;
      }
      items.push(
        attachTruncationMeta(
          {
            sourceId: existing.id,
            status: 'changed',
            reason:
              '최초 기준선 지문을 수집했습니다(사람 검토 대상이며 verificationStatus·lastVerifiedAt은 자동 변경하지 않습니다).',
            impactedStationIds: existing.impactedStationIds,
            impactedGoalIds: impactedGoals,
            httpStatus: probe.httpStatus,
            finalUrl: probe.finalUrl,
            nextFingerprint: probe.fingerprint,
          },
          probe,
        ),
      );
      continue;
    }

    if (prevFp === probe.fingerprint) {
      items.push(
        attachTruncationMeta(
          {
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
          },
          probe,
        ),
      );
      continue;
    }

    items.push(
      attachTruncationMeta(
        {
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
        },
        probe,
      ),
    );
  }

  const changed = items.filter((i) => i.status === 'changed').length;
  const unchanged = items.filter((i) => i.status === 'unchanged').length;
  const manualReviewItems = items.filter((i) => i.status === 'restricted_manual');
  const restrictedManual = manualReviewItems.length;
  const invalidSource = items.filter((i) => i.status === 'invalid_source').length;
  const fetchFailed = items.filter((i) => i.status === 'fetch_failed').length;

  const hasFailures = invalidSource > 0 || fetchFailed > 0;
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
