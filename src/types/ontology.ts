/** Palantir 3계층 통합 온톨로지(Semantic · Kinetic · 4D Dynamic) 핵심 타입 정의 */

/** Typed Object Types (5종) */
export type OntologyObjectType =
  | 'station'
  | 'case_area'
  | 'safety_gate'
  | 'plane'
  | 'technology';

/** Typed Link Types (6종) */
export type OntologyLinkType =
  | 'depends_on'
  | 'implements'
  | 'guarded_by'
  | 'verifies'
  | 'mitigates'
  | 'isolates';

/** 4D 시간축 시뮬레이션 모드 (3종) */
export type Ontology4DMode = 'evolution' | 'kinetic' | 'blast';

/** 5층 아키텍처 Y축 전술 계층 */
export type OntologyLayerId =
  | 'ai-collab'
  | 'ui-user'
  | 'app-runtime'
  | 'data-ledger'
  | 'infra-gate';

/** 카메라 프리셋 5종 */
export type CameraPresetId = 'matrix' | 'planes' | 'case-study' | 'gates' | 'focus';

/** 렌더러 엔진 모드 */
export type OntologyRendererMode = 'webgl' | 'canvas25d';

/** 3D 공간 좌표 */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 온톨로지 핵심 객체 및 동적 위성 노드 */
export interface OntologyNode {
  id: string;
  type: OntologyObjectType;
  label: string;
  shortLabel: string;
  subtitle: string;
  summary: string;
  layer: OntologyLayerId;
  position: Vec3;
  /** 진화 타임라인 최초 활성화 단계 (1~6) */
  phase: number;
  metrics: Array<{ label: string; value: string }>;
  tags: string[];
  sourceCount: number;
  /** 기존 AI Dev Atlas 뷰 양방향 점프 메타데이터 */
  stationId?: string;
  caseId?: string;
  caseAreaId?: string;
  techId?: string;
  /** 하위 기술 위성 3D 확장에 연결되는 기술 ID 목록 */
  relatedTechIds: string[];
  /** 위성 기술 노드의 부모 핵심 노드 ID */
  parentNodeId?: string;
  /** 카메라 투영 라벨 우선 노출 여부 */
  isLandmark?: boolean;
}

/** 타입이 지정된 방향성 온톨로지 링크 */
export interface OntologyLink {
  id: string;
  source: string;
  target: string;
  type: OntologyLinkType;
  label: string;
  /** 진화 타임라인 최초 활성화 단계 (1~6) */
  phase: number;
}

/** 불변 온톨로지 그래프 구조 */
export interface OntologyGraph {
  nodes: OntologyNode[];
  links: OntologyLink[];
  nodeById: ReadonlyMap<string, OntologyNode>;
}

/** 4D 진화 타임라인 단계 정의 (6단계) */
export interface EvolutionPhase {
  phase: number;
  startT: number;
  endT: number;
  dayRange: string;
  title: string;
  shortTitle: string;
  summary: string;
  keyMilestone: string;
  highlightNodeIds: string[];
}

/** 4D Kinetic 장애·변경 파급 시나리오 단계 (발생→확산→게이트 차단→복구·검증) */
export interface KineticScenarioStage {
  stage: 1 | 2 | 3 | 4;
  label: string;
  startT: number;
  endT: number;
  description: string;
  activeNodeIds: string[];
  impactedEdgePairs: Array<[string, string]>;
  blockedGateIds: string[];
  recoveredNodeIds: string[];
}

/** 4D Kinetic 실전 파급 시나리오 (4종) */
export interface KineticScenario {
  id: string;
  title: string;
  shortTitle: string;
  summary: string;
  originNodeId: string;
  guardGateIds: string[];
  stages: KineticScenarioStage[];
}

/** 자유 노드 BFS 기반 실시간 영향 반경 결과 */
export interface BlastRadiusResult {
  originNodeId: string;
  maxHops: number;
  hopByNodeId: Map<string, number>;
  nodesByHop: string[][];
  traversedLinkIds: Set<string>;
  linkHopById: Map<string, number>;
  blockingGateIds: string[];
  totalImpactedCount: number;
}

/** 최단 의존·방어 경로 탐색 결과 */
export interface ShortestPathStep {
  fromId: string;
  toId: string;
  link: OntologyLink;
  direction: 'outgoing' | 'incoming';
}

export interface ShortestPathResult {
  sourceId: string;
  targetId: string;
  found: boolean;
  nodeIds: string[];
  steps: ShortestPathStep[];
}

/** 필터 조건 */
export interface OntologyFilterOptions {
  objectTypes: ReadonlySet<OntologyObjectType>;
  linkTypes: ReadonlySet<OntologyLinkType>;
  query: string;
}

/** 특정 시점 T(0..100)에서 노드별 시각 상태 */
export type NodeVisualStatus =
  | 'inactive'
  | 'normal'
  | 'highlighted'
  | 'origin'
  | 'impacted'
  | 'blocked'
  | 'recovered'
  | 'path';

/** 특정 시점 T(0..100)에서 링크별 시각 상태 */
export type LinkVisualStatus =
  | 'inactive'
  | 'normal'
  | 'highlighted'
  | 'impacted'
  | 'blocked'
  | 'recovered'
  | 'path';

/** WebGL 3D와 2.5D Canvas가 동일하게 소비하는 결정론적 4D 프레임 상태 */
export interface OntologyFrameState {
  mode: Ontology4DMode;
  t: number;
  stageIndex: number;
  stageTotal: number;
  stageLabel: string;
  bannerTitle: string;
  bannerSummary: string;
  nodeStatus: Map<string, NodeVisualStatus>;
  linkStatus: Map<string, LinkVisualStatus>;
  shockwaveOrigins: Array<{ nodeId: string; radius: number; color: string }>;
  activeCount: number;
  blockedGateIds: string[];
}
