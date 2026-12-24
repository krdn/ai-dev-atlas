/** 학습 중요도 3등급: 필수 / 중요 / 심화 */
export type ImportanceTier = 'essential' | 'important' | 'advanced';

/** 기술 항목 구분: 핵심 원리 vs 선택지(예시 도구) */
export type TechKind = 'principle' | 'tool';

/** 환승 노선선 구분 (색상 + 선 모양 + 역 기호로 색각 이상 대응) */
export type TransitLineId = 'foundation' | 'build' | 'quality' | 'runtime' | 'scale';

/** 목표 경로 방향: 정방향 제작 vs 역방향 장애·원인 복구 */
export type GoalDirection = 'forward' | 'reverse';

export interface TransitLine {
  id: TransitLineId;
  name: string;
  shortName: string;
  description: string;
  color: string;
  /** SVG stroke-dasharray (색상 외 형태 구분용) */
  dashArray: string;
  /** 역 기호 형태 (색상 외 기호 구분용) */
  symbol: 'circle' | 'square' | 'diamond' | 'hexagon' | 'ring';
  symbolLabel: string;
  stationIds: string[];
}

export interface PracticeOption {
  id: string;
  label: string;
  isCorrect: boolean;
  feedback: string;
}

export interface StationPractice {
  prompt: string;
  options: PracticeOption[];
  successEvidence: string;
}

/** 17개 분야 역(Station) 정의 */
export interface Station {
  id: string;
  order: number;
  name: string;
  englishName: string;
  lineId: TransitLineId;
  /** 12단계 학습 순서 매핑 (1~12) */
  stageNumber: number;
  tier: ImportanceTier;
  /** 환승 노선도 SVG 논리 좌표 (viewBox 0 0 1120 620 기준) */
  x: number;
  y: number;
  /** 쉬운 한 문장 요약 */
  plainSummary: string;
  /** 이 단계에서 만드는 산출물 */
  deliverable: string;
  /** 다음 단계가 왜 필요한지 */
  whyNextMatters: string;
  /** 가상 '동네 행사 신청 앱' 구체 예시 */
  concreteExample: string;
  /** 사람이 직접 판단·책임질 일 */
  humanJudgement: string[];
  /** AI에게 위임·보조받기 좋은 일 */
  aiDelegation: string[];
  /** 1문항 자가 실습과 성공 증거·오답 피드백 */
  practice: StationPractice;
  /** 선행 역 ID */
  prerequisites: string[];
  /** 후속 역 ID */
  nextStations: string[];
  /** 연결된 단일 정의 기술 ID 목록 */
  techIds: string[];
  /** 연결된 공식 출처 ID 목록 */
  sourceIds: string[];
}

/** 중복 없이 1회 정의되는 개별 기술·선택지 도구 */
export interface TechnologyItem {
  id: string;
  name: string;
  aliases: string[];
  kind: TechKind;
  tier: ImportanceTier;
  summary: string;
  /** 원리 대비 도구 선택 가이드 (특정 제품 전부 필수 오해 방지) */
  selectionNote: string;
  /** 이 기술이 쓰이는 분야 역 ID 목록 (다중 단계 연결 허용) */
  stationIds: string[];
}

export interface GoalStep {
  stationId: string;
  /** 이 목표에서 해당 역의 역할 (예: 중복 재현, 멱등성 적용 등) */
  stepTitle: string;
  /** 목표 맥락에서 지금 할 일 */
  action: string;
  /** 원래 제작 단계와의 연결 설명 (역방향 복구 시 특히 중요) */
  originStageNote: string;
  /** 이 스텝에서 집중해서 볼 기술 ID */
  focusTechIds: string[];
}

/** 목표별 추천 경로 (정방향 제작 / 역방향 사고 복구) */
export interface GoalPath {
  id: string;
  title: string;
  shortTitle: string;
  direction: GoalDirection;
  audience: string;
  scenario: string;
  summary: string;
  steps: GoalStep[];
}

/** 12단계 학습 순서 및 우선순위 맥락 */
export interface LearningStage {
  stageNumber: number;
  title: string;
  phase: '기초 뼈대' | '구현과 연결' | '안전장치' | '운영과 확장';
  priority: ImportanceTier;
  goalSummary: string;
  rationale: string;
  stationIds: string[];
}

/** 공식 출처 레지스트리 항목 */
export interface SourceRecord {
  id: string;
  category: 'research' | 'standard' | 'platform' | 'engineering';
  organization: string;
  title: string;
  url: string;
  lastVerifiedAt: string;
  verificationNote: string;
  impactedStationIds: string[];
}

/** 공식 출처·지식 변경 이력 */
export interface ChangeLogEntry {
  id: string;
  date: string;
  summary: string;
  sourceIds: string[];
  impactedStationIds: string[];
  impactedGoalIds: string[];
}

export interface AtlasDataset {
  version: string;
  lastUpdatedAt: string;
  lines: TransitLine[];
  stations: Station[];
  technologies: TechnologyItem[];
  goals: GoalPath[];
  stages: LearningStage[];
  sources: SourceRecord[];
  changeLog: ChangeLogEntry[];
}
