import {
  CASE_STUDIES,
  CASE_STUDY_BY_ID,
  getCaseStudyArea,
  GOAL_BY_ID,
  STATION_BY_ID,
  TECH_BY_ID,
} from '../data';
import { resolveOntologyNodeTarget } from '../data/ontology/buildOntologyGraph';
import { KINETIC_SCENARIO_BY_ID } from '../data/ontology/scenarios';
import type { ImportanceTier } from '../types/atlas';
import type { Ontology4DMode } from '../types/ontology';

export type AtlasViewMode =
  | 'map'
  | 'stages'
  | 'catalog'
  | 'case-study'
  | 'ontology'
  | 'sources';

export interface AtlasUrlState {
  goalId: string;
  stationId: string;
  tier: ImportanceTier | 'all';
  query: string;
  view: AtlasViewMode;
  techId: string | null;
  caseId?: string;
  caseAreaId?: string;
  ontologyNodeId?: string;
  ontologyMode?: Ontology4DMode;
  ontologyScenarioId?: string;
  ontologyT?: number;
}

export const DEFAULT_URL_STATE: AtlasUrlState = {
  goalId: 'goal-first-web-service',
  stationId: 'ai-fundamentals',
  tier: 'all',
  query: '',
  view: 'map',
  techId: null,
};

const VALID_TIERS = new Set<string>(['all', 'essential', 'important', 'advanced']);
const VALID_VIEWS = new Set<string>([
  'map',
  'stages',
  'catalog',
  'case-study',
  'ontology',
  'sources',
]);
const VALID_ONTOLOGY_MODES = new Set<string>(['evolution', 'kinetic', 'blast']);

function parseClampedT(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === '') return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num)) return undefined;
  return Math.max(0, Math.min(100, Math.round(num)));
}

/** 쿼리 문자열(`?...`) 또는 해시 상태(`#?...` / `#goal=...`)에서 안전한 선택 상태를 복원한다. */
export function parseUrlState(rawInput: string): AtlasUrlState {
  const trimmed = rawInput.trim();
  const queryLike = trimmed.startsWith('#')
    ? trimmed.slice(1).replace(/^\?/, '')
    : trimmed.replace(/^\?/, '');

  const params = new URLSearchParams(queryLike);
  const rawGoal = params.get('goal') ?? '';
  const goalId = GOAL_BY_ID.has(rawGoal) ? rawGoal : DEFAULT_URL_STATE.goalId;

  const rawStation = params.get('station') ?? '';
  const fallbackStation =
    GOAL_BY_ID.get(goalId)?.steps[0]?.stationId ?? DEFAULT_URL_STATE.stationId;
  const stationId = STATION_BY_ID.has(rawStation) ? rawStation : fallbackStation;

  const rawTier = params.get('tier') ?? 'all';
  const tier = VALID_TIERS.has(rawTier)
    ? (rawTier as ImportanceTier | 'all')
    : DEFAULT_URL_STATE.tier;

  const rawView = params.get('view') ?? 'map';
  const view = VALID_VIEWS.has(rawView) ? (rawView as AtlasViewMode) : DEFAULT_URL_STATE.view;

  const rawTech = params.get('tech') ?? '';
  const techId = rawTech && TECH_BY_ID.has(rawTech) ? rawTech : null;

  const query = Array.from(params.get('q') ?? '')
    .slice(0, 120)
    .join('');

  const rawCase = params.get('case') ?? '';
  const validCaseId = rawCase && CASE_STUDY_BY_ID.has(rawCase) ? rawCase : undefined;

  const rawArea = params.get('area') ?? '';
  const areaLookupCaseId = validCaseId ?? CASE_STUDIES[0]?.id;
  const validAreaId =
    rawArea && areaLookupCaseId && getCaseStudyArea(areaLookupCaseId, rawArea)
      ? rawArea
      : undefined;

  // 온톨로지 3D/4D 화이트리스트 파라미터 파싱
  const rawNode = params.get('node') ?? '';
  const resolvedNode = rawNode ? resolveOntologyNodeTarget(rawNode) : null;
  const validOntologyNodeId = resolvedNode?.nodeId;

  const rawMode = params.get('mode') ?? '';
  const validOntologyMode = VALID_ONTOLOGY_MODES.has(rawMode)
    ? (rawMode as Ontology4DMode)
    : undefined;

  const rawScenario = params.get('scenario') ?? '';
  const validOntologyScenarioId =
    rawScenario && KINETIC_SCENARIO_BY_ID.has(rawScenario) ? rawScenario : undefined;

  const validOntologyT = parseClampedT(params.get('t'));

  const state: AtlasUrlState = { goalId, stationId, tier, query, view, techId };
  if (validCaseId) state.caseId = validCaseId;
  if (validAreaId) state.caseAreaId = validAreaId;
  if (validOntologyNodeId) state.ontologyNodeId = validOntologyNodeId;
  if (validOntologyMode) state.ontologyMode = validOntologyMode;
  if (validOntologyScenarioId) state.ontologyScenarioId = validOntologyScenarioId;
  if (validOntologyT !== undefined) state.ontologyT = validOntologyT;
  return state;
}

/** 현재 선택 상태를 하위 경로 배포에도 안전한 상대 쿼리 문자열로 직렬화한다. */
export function serializeUrlState(state: AtlasUrlState): string {
  const params = new URLSearchParams();
  params.set('goal', state.goalId);
  params.set('station', state.stationId);
  if (state.tier !== 'all') params.set('tier', state.tier);
  if (state.query.trim()) params.set('q', state.query.trim());
  if (state.view !== 'map') params.set('view', state.view);
  if (state.techId) params.set('tech', state.techId);
  if (state.caseId && CASE_STUDY_BY_ID.has(state.caseId)) {
    params.set('case', state.caseId);
  }
  const areaCaseId = state.caseId ?? CASE_STUDIES[0]?.id;
  if (state.caseAreaId && areaCaseId && getCaseStudyArea(areaCaseId, state.caseAreaId)) {
    params.set('area', state.caseAreaId);
  }
  if (state.ontologyNodeId && resolveOntologyNodeTarget(state.ontologyNodeId)) {
    params.set('node', state.ontologyNodeId);
  }
  if (state.ontologyMode && VALID_ONTOLOGY_MODES.has(state.ontologyMode)) {
    params.set('mode', state.ontologyMode);
  }
  if (state.ontologyScenarioId && KINETIC_SCENARIO_BY_ID.has(state.ontologyScenarioId)) {
    params.set('scenario', state.ontologyScenarioId);
  }
  if (state.ontologyT !== undefined && Number.isFinite(state.ontologyT)) {
    params.set('t', String(Math.max(0, Math.min(100, Math.round(state.ontologyT)))));
  }
  return `?${params.toString()}`;
}

/** 현재 브라우저 위치에서 file:// 해시와 http(s) 쿼리를 안전하게 읽는다. */
export function readStateFromLocation(
  loc?: Pick<Location, 'protocol' | 'search' | 'hash'>,
): AtlasUrlState {
  const target = loc ?? (typeof window !== 'undefined' ? window.location : undefined);
  if (!target) return DEFAULT_URL_STATE;
  if (target.protocol === 'file:') {
    return target.hash && target.hash.includes('=')
      ? parseUrlState(target.hash)
      : DEFAULT_URL_STATE;
  }
  if (target.search) {
    return parseUrlState(target.search);
  }
  if (target.hash && target.hash.includes('=')) {
    return parseUrlState(target.hash);
  }
  return DEFAULT_URL_STATE;
}

/**
 * hashchange 이벤트에서 앱 상태 해시(`=` 포함)만 선별 파싱한다.
 * `#main-content` 같은 문서 내 앵커 해시는 null을 반환해 현재 상태를 유지한다.
 */
export function tryParseHashState(hash: string): AtlasUrlState | null {
  if (!hash || !hash.includes('=')) return null;
  return parseUrlState(hash);
}

/**
 * 공유 링크 문자열 생성:
 * - http(s): origin + pathname + ?query
 * - file:// 로컬 파일 모드: 사적 로컬 경로를 절대 포함하지 않고 상대 쿼리 문자열만 반환한다.
 */
export function buildSafeShareLink(
  state: AtlasUrlState,
  loc?: Pick<Location, 'protocol' | 'origin' | 'pathname'>,
): { shareText: string; isLocalFile: boolean } {
  const qs = serializeUrlState(state);
  const target = loc ?? (typeof window !== 'undefined' ? window.location : undefined);
  if (!target || target.protocol === 'file:' || target.origin === 'null') {
    return { shareText: qs, isLocalFile: true };
  }
  const pathname = target.pathname || '/';
  return { shareText: `${target.origin}${pathname}${qs}`, isLocalFile: false };
}
