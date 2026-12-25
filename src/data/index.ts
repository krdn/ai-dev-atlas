import type {
  AtlasDataset,
  CaseStudy,
  CaseStudyArea,
  ImportanceTier,
  SourceRecord,
  SourceRelation,
  SourceVerificationStatus,
  Station,
  TechnologyItem,
} from '../types/atlas';
import { CASE_STUDIES, GON_STOCK03_CASE_STUDY } from './case-studies/gon-stock03';
import { GOAL_PATHS } from './goals';
import { TRANSIT_LINES } from './lines';
import { CHANGE_LOG, RAW_SOURCE_REGISTRY } from './sources';
import { CORE_PRIORITIES, GROWTH_STAGES, LEARNING_STAGES } from './stages';
import { STATIONS_PART_1 } from './stations-part1';
import { STATIONS_PART_2 } from './stations-part2';
import { CATALOG_BUILD } from './tech/catalog-build';
import { CATALOG_FOUNDATION } from './tech/catalog-foundation';
import { CATALOG_QUALITY_OPS } from './tech/catalog-quality-ops';
import { CATALOG_SCALE } from './tech/catalog-scale';

export {
  CASE_STUDIES,
  GON_STOCK03_CASE_STUDY,
  GOAL_PATHS,
  TRANSIT_LINES,
  CHANGE_LOG,
  LEARNING_STAGES,
  CORE_PRIORITIES,
  GROWTH_STAGES,
};

export const TECHNOLOGIES: TechnologyItem[] = [
  ...CATALOG_FOUNDATION,
  ...CATALOG_BUILD,
  ...CATALOG_QUALITY_OPS,
  ...CATALOG_SCALE,
];

// 단일 카탈로그(tech.stationIds)를 기준으로 각 역의 techIds 자동 동기화
const techIdsByStation = new Map<string, string[]>();
for (const tech of TECHNOLOGIES) {
  for (const sid of tech.stationIds) {
    const list = techIdsByStation.get(sid) ?? [];
    list.push(tech.id);
    techIdsByStation.set(sid, list);
  }
}

export const STATIONS: Station[] = [...STATIONS_PART_1, ...STATIONS_PART_2].map((station) => ({
  ...station,
  techIds: techIdsByStation.get(station.id) ?? [],
}));

// 각 출처가 실제 연결된 역(station.sourceIds + tech.sourceId → tech.stationIds)을 자동 집계
const impactedBySource = new Map<string, Set<string>>();
for (const station of STATIONS) {
  for (const srcId of station.sourceIds) {
    const set = impactedBySource.get(srcId) ?? new Set<string>();
    set.add(station.id);
    impactedBySource.set(srcId, set);
  }
}
for (const tech of TECHNOLOGIES) {
  const set = impactedBySource.get(tech.sourceId) ?? new Set<string>();
  for (const sid of tech.stationIds) set.add(sid);
  impactedBySource.set(tech.sourceId, set);
}

const stationOrderById = new Map(STATIONS.map((st) => [st.id, st.order]));

export const SOURCE_REGISTRY: SourceRecord[] = RAW_SOURCE_REGISTRY.map((raw) => ({
  ...raw,
  impactedStationIds: Array.from(impactedBySource.get(raw.id) ?? []).sort(
    (a, b) => (stationOrderById.get(a) ?? 99) - (stationOrderById.get(b) ?? 99),
  ),
}));

export const ATLAS_DATA: AtlasDataset = {
  version: '0.3.0',
  lastUpdatedAt: '2026-12-24',
  lines: TRANSIT_LINES,
  stations: STATIONS,
  technologies: TECHNOLOGIES,
  goals: GOAL_PATHS,
  stages: LEARNING_STAGES,
  corePriorities: CORE_PRIORITIES,
  growthStages: GROWTH_STAGES,
  sources: SOURCE_REGISTRY,
  changeLog: CHANGE_LOG,
  caseStudies: CASE_STUDIES,
};

export const CASE_STUDY_BY_ID: ReadonlyMap<string, CaseStudy> = new Map(
  CASE_STUDIES.map((cs) => [cs.id, cs]),
);

export const STATION_BY_ID: ReadonlyMap<string, Station> = new Map(
  STATIONS.map((station) => [station.id, station]),
);

export const TECH_BY_ID: ReadonlyMap<string, TechnologyItem> = new Map(
  TECHNOLOGIES.map((tech) => [tech.id, tech]),
);

export const LINE_BY_ID = new Map(TRANSIT_LINES.map((line) => [line.id, line]));
export const SOURCE_BY_ID = new Map(SOURCE_REGISTRY.map((source) => [source.id, source]));
export const GOAL_BY_ID = new Map(GOAL_PATHS.map((goal) => [goal.id, goal]));
export const PRIORITY_BY_ID = new Map(CORE_PRIORITIES.map((p) => [p.id, p]));

export const TIER_META: Record<
  ImportanceTier,
  { label: string; shortLabel: string; description: string }
> = {
  essential: {
    label: '필수',
    shortLabel: '필수',
    description: '첫 서비스부터 안전하게 만들고 운영하기 위해 반드시 먼저 익힐 핵심 원리',
  },
  important: {
    label: '중요',
    shortLabel: '중요',
    description: '품질을 안정화하고 팀·AI 기능을 확장할 때 우선적으로 익힐 실무 역량',
  },
  advanced: {
    label: '심화',
    shortLabel: '심화',
    description: '트래픽·조직·특수 요구가 커졌을 때 선택적으로 도입하는 확장 전략',
  },
};

export const SOURCE_RELATION_META: Record<SourceRelation, { label: string; description: string }> = {
  official: {
    label: '공식 원문',
    description: '해당 도구·언어·표준의 공식 개발사 또는 표준화 기구 문서',
  },
  guide: {
    label: '관련 해설',
    description: '해당 개념을 직접 다루는 원저·표준 기구·권위 있는 엔지니어링 해설',
  },
  domain_reference: {
    label: '분야 참고',
    description: '단일 명세가 없는 실무 방법론을 다루는 분야 대표 참고 자료',
  },
};

export const VERIFICATION_STATUS_META: Record<
  SourceVerificationStatus,
  { label: string; shortLabel: string }
> = {
  verified: { label: 'HTTP 확인됨', shortLabel: '확인됨' },
  restricted: { label: '접근 제한(수동 확인 필요)', shortLabel: '접근 제한' },
  unverified: { label: '미확인', shortLabel: '미확인' },
};

/** 역에 연결된 단일 정의 기술 목록을 조회 (대표 featured 항목 우선 정렬) */
export function getStationTechnologies(stationId: string): TechnologyItem[] {
  const station = STATION_BY_ID.get(stationId);
  if (!station) return [];
  const featuredRank = new Map(station.featuredTechIds.map((id, i) => [id, i]));
  return station.techIds
    .map((id) => TECH_BY_ID.get(id))
    .filter((item): item is TechnologyItem => item !== undefined)
    .sort((a, b) => {
      const ra = featuredRank.get(a.id) ?? 999;
      const rb = featuredRank.get(b.id) ?? 999;
      if (ra !== rb) return ra - rb;
      if (a.kind !== b.kind) return a.kind === 'principle' ? -1 : 1;
      return 0;
    });
}

/** 한국어·영문·약칭 통합 검색 (분야 역과 개별 기술/도구 동시 매칭) */
export function searchAtlas(
  query: string,
  tierFilter: ImportanceTier | 'all',
): {
  matchedStationIds: Set<string>;
  matchedTechs: TechnologyItem[];
} {
  const normalized = query.trim().toLowerCase();
  const matchedTechs: TechnologyItem[] = [];
  const matchedStationIds = new Set<string>();

  for (const tech of TECHNOLOGIES) {
    if (tierFilter !== 'all' && tech.tier !== tierFilter) continue;
    const matchesQuery =
      !normalized ||
      tech.name.toLowerCase().includes(normalized) ||
      tech.summary.toLowerCase().includes(normalized) ||
      tech.whenToUse.toLowerCase().includes(normalized) ||
      tech.aliases.some((alias) => alias.toLowerCase().includes(normalized));

    if (matchesQuery) {
      matchedTechs.push(tech);
      for (const sid of tech.stationIds) {
        matchedStationIds.add(sid);
      }
    }
  }

  for (const station of STATIONS) {
    if (tierFilter !== 'all' && station.tier !== tierFilter) continue;
    const matchesStation =
      !normalized ||
      station.name.toLowerCase().includes(normalized) ||
      station.englishName.toLowerCase().includes(normalized) ||
      station.plainSummary.toLowerCase().includes(normalized) ||
      station.deliverable.toLowerCase().includes(normalized) ||
      String(station.order) === normalized;
    if (matchesStation) {
      matchedStationIds.add(station.id);
    }
  }

  return { matchedStationIds, matchedTechs };
}

/** 특정 공식 출처가 영향을 주는 목표 경로 목록 계산 */
export function getGoalsImpactedBySource(sourceId: string): string[] {
  const source = SOURCE_BY_ID.get(sourceId);
  if (!source) return [];
  const impactedSet = new Set(source.impactedStationIds);
  return GOAL_PATHS.filter((goal) =>
    goal.steps.some((step) => impactedSet.has(step.stationId)),
  ).map((goal) => goal.id);
}

/** 특정 실전 사례 안의 영역을 ID로 조회 */
export function getCaseStudyArea(caseId: string, areaId: string): CaseStudyArea | undefined {
  const cs = CASE_STUDY_BY_ID.get(caseId);
  if (!cs) return undefined;
  return cs.areas.find((area) => area.id === areaId);
}

/** 특정 역(Station)과 연결된 실전 사례 영역 목록 조회 */
export function getCaseStudyAreasByStation(
  stationId: string,
): Array<{ caseStudy: CaseStudy; area: CaseStudyArea }> {
  const results: Array<{ caseStudy: CaseStudy; area: CaseStudyArea }> = [];
  for (const caseStudy of CASE_STUDIES) {
    for (const area of caseStudy.areas) {
      if (area.relatedStationIds.includes(stationId)) {
        results.push({ caseStudy, area });
      }
    }
  }
  return results;
}

/** 특정 기술(TechnologyItem)과 연결된 실전 사례 영역 목록 조회 */
export function getCaseStudyAreasByTech(
  techId: string,
): Array<{ caseStudy: CaseStudy; area: CaseStudyArea }> {
  const results: Array<{ caseStudy: CaseStudy; area: CaseStudyArea }> = [];
  for (const caseStudy of CASE_STUDIES) {
    for (const area of caseStudy.areas) {
      if (area.relatedTechIds.includes(techId)) {
        results.push({ caseStudy, area });
      }
    }
  }
  return results;
}
