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
  /** 환승 노선도 SVG 논리 좌표 (viewBox 0 0 980 490 기준) */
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
  /** 역 상세 첫 화면에 우선 강조할 대표 기술 ID (나머지는 펼치기/탐색 시 노출) */
  featuredTechIds: string[];
  /** 이 역에 연결된 전체 단일 정의 기술 ID (단일 카탈로그에서 자동 동기화) */
  techIds: string[];
  /** 연결된 공식 출처 ID 목록 */
  sourceIds: string[];
}

/** 기술 항목과 연결 출처의 관계 구분 */
export type SourceRelation = 'official' | 'guide' | 'domain_reference';

/** 출처 URL 실제 검증 상태 */
export type SourceVerificationStatus = 'verified' | 'restricted' | 'unverified';

/** 중복 없이 1회 정의되는 개별 기술·선택지 도구 */
export interface TechnologyItem {
  id: string;
  name: string;
  /** 동일 개념의 번역·영문 약칭만 포함 (서로 다른 기술 혼입 금지) */
  aliases: string[];
  kind: TechKind;
  tier: ImportanceTier;
  /** 이해하기 쉬운 한 줄 뜻 */
  summary: string;
  /** 어느 문제에서 쓰는지 */
  whenToUse: string;
  /** 원리 대비 선택 도구 안내 */
  selectionNote: string;
  /** 이 기술이 쓰이는 분야 역 ID 목록 */
  stationIds: string[];
  /** 연결된 공식 출처 ID */
  sourceId: string;
  /** 원문(공식 문서·표준) / 관련 해설 / 분야 참고 구분 */
  sourceRelation: SourceRelation;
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
  /** 이 단계와 맞물리는 핵심 15개 우선순위 ID */
  priorityIds: string[];
}

/** 핵심 15개 우선순위 주제 */
export interface CorePriority {
  id: string;
  rank: number;
  title: string;
  summary: string;
  stageNumber: number;
  stationId: string;
  techId: string;
}

/** 학습자 성장 7단계 (공인 척도가 아닌 선택 학습 가이드) */
export interface GrowthStage {
  level: number;
  title: string;
  focus: string;
  recommendedStages: number[];
  keyStationIds: string[];
}

/** 공식 출처 레지스트리 항목 */
export interface SourceRecord {
  id: string;
  category: 'research' | 'standard' | 'platform' | 'engineering';
  organization: string;
  title: string;
  url: string;
  /**
   * 정당한 공식 타 도메인 리다이렉트가 확인된 출처에 한해 예외 허용할 대상 호스트명 목록(소문자 정확 일치).
   * 미지정 시 동일 호스트/www 또는(공용 멀티테넌트 제외) 동일 조직 registrable domain 내에서만 리다이렉트를 허용한다.
   */
  allowedRedirectHosts?: string[];
  verificationStatus: SourceVerificationStatus;
  /** 실제 확인된 경우에만 YYYY-MM-DD, 미확인·접근 제한 시 null */
  lastVerifiedAt: string | null;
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

/** 실전 사례 정량 스냅샷 지표 */
export interface CaseStudyMetric {
  label: string;
  value: string;
  detail: string;
}

/** 실전 사례 4평면 물리 분리 구조 항목 */
export interface CaseStudyPlane {
  code: string;
  name: string;
  purpose: string;
  status: string;
  boundary: string;
}

/** 실전 사례 현재 서비스·운영 구조 요약 */
export interface CaseStudyLiveStatus {
  summary: string;
  deploymentModel: string;
  securityControls: string[];
  honestValidation: string;
  disclaimer: string;
}

/** 실전 사례 영역별 기술 선택·대안·트레이드오프 */
export interface CaseStudyChoice {
  chosen: string;
  alternatives: string[];
  rationale: string;
  tradeoff: string;
}

/** 실전 사례 영역별 장애·전환 교훈 */
export interface CaseStudyLesson {
  incident: string;
  fix: string;
}

/** 실전 사례 9개 영역 분석 단위 */
export interface CaseStudyArea {
  id: string;
  order: number;
  stageLabel: string;
  title: string;
  /** 입문자용 쉬운 일상어 3줄 요약 */
  easySummary: string[];
  /** 왜 이 기술을 골랐는지 1줄 결론 */
  whyShort: string;
  /** 핵심 기술명·역할 태그 */
  stackBadges: Array<{ name: string; role: string }>;
  /** 실무자 심화: 선택 이유·대안 비교·실제 트레이드오프 */
  choices: CaseStudyChoice[];
  /** 실무자 심화: 실제 겪은 장애·전환 교훈 */
  lessons: CaseStudyLesson[];
  /** AI Dev Atlas 역(Station) 연결 ID */
  relatedStationIds: string[];
  /** AI Dev Atlas 기술 사전(TechnologyItem) 연결 ID */
  relatedTechIds: string[];
}

/** 도구 중립적 적용 키트 체크리스트 항목 */
export interface AdoptionChecklistItem {
  id: string;
  phase: string;
  title: string;
  detail: string;
  why: string;
}

/** 도구 중립적 복붙 스타터 템플릿 */
export interface AdoptionTemplate {
  id: string;
  title: string;
  filename: string;
  summary: string;
  content: string;
}

/** 상황별 기술·워크플로우 대안 선택표 행 */
export interface DecisionMatrixRow {
  scenario: string;
  caseChoice: string;
  recommendedAlternative: string;
  whenToSwitch: string;
}

/** 도구 중립적 내 프로젝트 적용 키트 */
export interface CaseStudyAdoptionKit {
  intro: string;
  checklist: AdoptionChecklistItem[];
  templates: AdoptionTemplate[];
  decisionMatrix: DecisionMatrixRow[];
}

/** 실전 프로젝트 아키텍처·의사결정 사례 */
export interface CaseStudy {
  id: string;
  title: string;
  subtitle: string;
  repoUrl: string;
  snapshotDate: string;
  snapshotDisclaimer: string;
  metrics: CaseStudyMetric[];
  architecturePlanes: CaseStudyPlane[];
  liveStatus: CaseStudyLiveStatus;
  areas: CaseStudyArea[];
  adoptionKit: CaseStudyAdoptionKit;
}

export interface AtlasDataset {
  version: string;
  lastUpdatedAt: string;
  lines: TransitLine[];
  stations: Station[];
  technologies: TechnologyItem[];
  goals: GoalPath[];
  stages: LearningStage[];
  corePriorities: CorePriority[];
  growthStages: GrowthStage[];
  sources: SourceRecord[];
  changeLog: ChangeLogEntry[];
  caseStudies: CaseStudy[];
}
