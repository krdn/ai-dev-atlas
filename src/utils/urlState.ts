import { GOAL_BY_ID, STATION_BY_ID, TECH_BY_ID } from '../data';
import type { ImportanceTier } from '../types/atlas';

export type AtlasViewMode = 'map' | 'stages' | 'catalog' | 'sources';

export interface AtlasUrlState {
  goalId: string;
  stationId: string;
  tier: ImportanceTier | 'all';
  query: string;
  view: AtlasViewMode;
  techId: string | null;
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
const VALID_VIEWS = new Set<string>(['map', 'stages', 'catalog', 'sources']);

/** URL 쿼리 문자열에서 안전한 선택 상태를 복원한다 (알 수 없는 값은 기본값으로 폴백). */
export function parseUrlState(search: string): AtlasUrlState {
  const params = new URLSearchParams(search);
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

  const query = (params.get('q') ?? '').slice(0, 120);

  return { goalId, stationId, tier, query, view, techId };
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
  return `?${params.toString()}`;
}
