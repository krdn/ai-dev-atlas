import { ATLAS_DATA, STATION_BY_ID, TECH_BY_ID } from '../index';
import type {
  OntologyGraph,
  OntologyLayerId,
  OntologyLink,
  OntologyLinkType,
  OntologyNode,
  OntologyObjectType,
  Vec3,
} from '../../types/ontology';

/** 아키텍처 5층 Y축 유리 데크 메타데이터 (L5 최상단 ~ L1 최하단) */
export const ONTOLOGY_LAYERS: ReadonlyArray<{
  id: OntologyLayerId;
  code: 'L5' | 'L4' | 'L3' | 'L2' | 'L1';
  y: number;
  label: string;
  shortLabel: string;
  color: string;
}> = [
  {
    id: 'ai-collab',
    code: 'L5',
    y: 6.4,
    label: 'L5 · AI · 협업 · 평가',
    shortLabel: 'AI · 협업 · 평가',
    color: '#a78bfa',
  },
  {
    id: 'ui-user',
    code: 'L4',
    y: 3.2,
    label: 'L4 · UI · 사용자 경험',
    shortLabel: 'UI · 사용자 경험',
    color: '#38bdf8',
  },
  {
    id: 'app-runtime',
    code: 'L3',
    y: 0.0,
    label: 'L3 · 앱 · API · 런타임',
    shortLabel: '앱 · API · 런타임',
    color: '#22d3ee',
  },
  {
    id: 'data-ledger',
    code: 'L2',
    y: -3.2,
    label: 'L2 · 데이터 · 원장',
    shortLabel: '데이터 · 원장',
    color: '#34d399',
  },
  {
    id: 'infra-gate',
    code: 'L1',
    y: -6.4,
    label: 'L1 · 인프라 · 보안 게이트 · 4평면',
    shortLabel: '인프라 · 게이트 · 4평면',
    color: '#f59e0b',
  },
];

/** 최하단 X축 생애주기 진행 레일 눈금 (좌→우 6단계 흐름) */
export const LIFECYCLE_AXIS_TICKS: ReadonlyArray<{
  step: number;
  x: number;
  label: string;
}> = [
  { step: 1, x: -12.0, label: '시작' },
  { step: 2, x: -7.2, label: '설계' },
  { step: 3, x: -2.4, label: '구현' },
  { step: 4, x: 2.4, label: '테스트' },
  { step: 5, x: 7.2, label: '배포' },
  { step: 6, x: 12.0, label: '운영' },
];

/** Object Type 5종 메타데이터 */
export const ONTOLOGY_OBJECT_META: Record<
  OntologyObjectType,
  { label: string; shortLabel: string; color: string; shapeLabel: string }
> = {
  station: {
    label: 'AI Dev Atlas 역 (17)',
    shortLabel: '학습 역',
    color: '#38bdf8',
    shapeLabel: '받침대·유리 코어·궤도 링',
  },
  case_area: {
    label: 'gon-stock03 실전 영역 (9)',
    shortLabel: '실전 영역',
    color: '#34d399',
    shapeLabel: '역할별 아키텍처 3D 모듈',
  },
  safety_gate: {
    label: '하드 게이트 (4)',
    shortLabel: '하드 게이트',
    color: '#f59e0b',
    shapeLabel: '육각 장갑 모놀리스·방어막 돔',
  },
  plane: {
    label: '4평면 물리 격리 (4)',
    shortLabel: '격리 평면',
    color: '#fb7185',
    shapeLabel: '유리 격리 패드·4코너 파일런',
  },
  technology: {
    label: '하위 기술 위성 (352)',
    shortLabel: '기술 위성',
    color: '#a78bfa',
    shapeLabel: '다면체 궤도 위성',
  },
};

/** Link Type 6종 메타데이터 */
export const ONTOLOGY_LINK_META: Record<
  OntologyLinkType,
  { label: string; shortLabel: string; color: string; description: string }
> = {
  depends_on: {
    label: '선행 · 의존 (depends_on)',
    shortLabel: '의존',
    color: '#60a5fa',
    description: '선행 개념이나 상위 단계가 갖춰져야 다음 단계가 안정적으로 동작하는 관계',
  },
  implements: {
    label: '실전 구현 (implements)',
    shortLabel: '실전 구현',
    color: '#34d399',
    description: 'AI Dev Atlas 학습 원리가 gon-stock03 실전 영역에서 구현된 매핑',
  },
  guarded_by: {
    label: '하드 게이트 보호 (guarded_by)',
    shortLabel: '게이트 보호',
    color: '#f59e0b',
    description: '사고·오염·비승인 실행을 런타임·네트워크·타입 경계로 차단하는 보호 관계',
  },
  verifies: {
    label: '검증 · 평가 (verifies)',
    shortLabel: '검증',
    color: '#a78bfa',
    description: '자동 테스트·CI·정직한 평가 게이트로 품질과 무결성을 검증하는 관계',
  },
  mitigates: {
    label: '장애 완화 · 복구 (mitigates)',
    shortLabel: '완화 · 복구',
    color: '#2dd4bf',
    description: '장애 파급 시 복구 절차·관측성·게이트로 피해를 차단·복원하는 관계',
  },
  isolates: {
    label: '4평면 격리 (isolates)',
    shortLabel: '평면 격리',
    color: '#fb7185',
    description: '연구·데모·모의·실거래 평면을 물리·네트워크 경계로 분리하는 관계',
  },
};

interface StationLayoutSpec {
  layer: OntologyLayerId;
  position: Vec3;
  phase: number;
  isLandmark?: boolean;
}

const STATION_LAYOUT: Record<string, StationLayoutSpec> = {
  'ai-fundamentals': { layer: 'ai-collab', position: { x: -12.5, y: 6.4, z: -5.4 }, phase: 1, isLandmark: true },
  'discovery-planning': { layer: 'ai-collab', position: { x: -8.2, y: 6.4, z: -4.2 }, phase: 1 },
  'architecture-design': { layer: 'ui-user', position: { x: -9.5, y: 3.2, z: -5.2 }, phase: 1, isLandmark: true },
  'dev-environment': { layer: 'app-runtime', position: { x: -8.8, y: 0.0, z: -5.6 }, phase: 1 },
  frontend: { layer: 'ui-user', position: { x: -3.2, y: 3.2, z: -5.0 }, phase: 2 },
  backend: { layer: 'app-runtime', position: { x: -3.0, y: 0.0, z: -5.2 }, phase: 2, isLandmark: true },
  'data-storage': { layer: 'data-ledger', position: { x: -2.4, y: -3.2, z: -5.2 }, phase: 2, isLandmark: true },
  'review-security': { layer: 'infra-gate', position: { x: 1.8, y: -6.4, z: -5.6 }, phase: 3 },
  'testing-qa': { layer: 'app-runtime', position: { x: 2.8, y: 0.0, z: -5.2 }, phase: 4, isLandmark: true },
  cicd: { layer: 'infra-gate', position: { x: 5.8, y: -6.4, z: -4.8 }, phase: 4 },
  deployment: { layer: 'infra-gate', position: { x: 9.2, y: -6.4, z: -5.4 }, phase: 5, isLandmark: true },
  'operations-observability': { layer: 'infra-gate', position: { x: 12.6, y: -6.4, z: -4.4 }, phase: 5 },
  'incident-recovery': { layer: 'data-ledger', position: { x: 11.4, y: -3.2, z: -5.4 }, phase: 5, isLandmark: true },
  'optimization-finops': { layer: 'data-ledger', position: { x: 5.6, y: -3.2, z: -5.0 }, phase: 5 },
  'agents-orchestration': { layer: 'ai-collab', position: { x: 1.4, y: 6.4, z: -5.4 }, phase: 6 },
  'ai-product': { layer: 'ai-collab', position: { x: 6.2, y: 6.4, z: -4.6 }, phase: 6 },
  'project-management': { layer: 'ai-collab', position: { x: 11.2, y: 6.4, z: -5.2 }, phase: 6 },
};

const CASE_AREA_LAYOUT: Record<
  string,
  { layer: OntologyLayerId; position: Vec3; phase: number; shortLabel: string; isLandmark?: boolean }
> = {
  'planning-docs': { layer: 'ai-collab', position: { x: -10.4, y: 6.4, z: 4.6 }, phase: 1, shortLabel: '실전 기획·규칙' },
  'frontend-ui': { layer: 'ui-user', position: { x: -4.2, y: 3.2, z: 4.8 }, phase: 2, shortLabel: '실전 UI·시각화' },
  'backend-runtime': { layer: 'app-runtime', position: { x: -3.6, y: 0.0, z: 4.8 }, phase: 2, shortLabel: '실전 API·런타임', isLandmark: true },
  'storage-ledger': { layer: 'data-ledger', position: { x: -2.4, y: -3.2, z: 5.0 }, phase: 2, shortLabel: '실전 원장·DB', isLandmark: true },
  'external-api-security': { layer: 'app-runtime', position: { x: 1.6, y: 0.0, z: 4.8 }, phase: 3, shortLabel: '외부 API·보안', isLandmark: true },
  'testing-ci': { layer: 'app-runtime', position: { x: 5.8, y: 0.0, z: 4.8 }, phase: 4, shortLabel: '실전 테스트·CI', isLandmark: true },
  'deploy-ops': { layer: 'data-ledger', position: { x: 10.6, y: -3.2, z: 4.8 }, phase: 5, shortLabel: '실전 배포·운영', isLandmark: true },
  'ai-quant-eval': { layer: 'ai-collab', position: { x: 4.2, y: 6.4, z: 4.8 }, phase: 6, shortLabel: '실전 AI·평가', isLandmark: true },
  'ai-workflow': { layer: 'ai-collab', position: { x: 10.2, y: 6.4, z: 4.8 }, phase: 6, shortLabel: 'AI 협업·승인' },
};

const PLANE_LAYOUT: Record<string, { id: string; position: Vec3; phase: number }> = {
  'Plane R': { id: 'plane:R', position: { x: -9.6, y: -6.6, z: 6.8 }, phase: 2 },
  'Plane A': { id: 'plane:A', position: { x: -3.2, y: -6.6, z: 6.8 }, phase: 2 },
  'Plane P': { id: 'plane:P', position: { x: 3.2, y: -6.6, z: 6.8 }, phase: 3 },
  'Plane L': { id: 'plane:L', position: { x: 9.6, y: -6.6, z: 6.8 }, phase: 6 },
};

/** 4대 핵심 하드 게이트(SafetyGate) 객체 정의 */
const SAFETY_GATE_NODES: OntologyNode[] = [
  {
    id: 'gate-sqlite-single-writer',
    type: 'safety_gate',
    label: 'SQLite 단일 쓰기 경계',
    shortLabel: '단일 쓰기 게이트',
    subtitle: 'HTTP Single-Writer · WAL/SIGBUS 차단',
    summary:
      '외부 배치나 보조 스크립트가 SQLite 파일에 직접 쓰지 못하도록 백엔드 HTTP API 단일 쓰기 경계와 멱등성·고유 제약을 강제한다.',
    layer: 'data-ledger',
    position: { x: -3.0, y: -3.2, z: 0.0 },
    phase: 2,
    metrics: [
      { label: '쓰기 경로', value: 'API 단일 진입' },
      { label: '차단 대상', value: 'WAL 경합 · SIGBUS · 중복 원장' },
    ],
    tags: ['Single-Writer', 'WAL', 'Idempotency'],
    sourceCount: 4,
    caseId: 'gon-stock03',
    caseAreaId: 'storage-ledger',
    stationId: 'data-storage',
    relatedTechIds: ['sqlite', 'acid-transactions', 'schema-unique-constraints', 'idempotency', 'backup-restore'],
    isLandmark: true,
  },
  {
    id: 'gate-kis-lease',
    type: 'safety_gate',
    label: '외부 API 4레인 리스 펌프',
    shortLabel: 'API 4레인 게이트',
    subtitle: 'P0>P1>P2>P3 우선순위 · 1.1초 직렬 제어',
    summary:
      '보호청산(P0) > 주문(P1) > 계좌(P2) > 시세(P3) 4레인 우선순위 큐와 1.1초 직렬 펌프, 토큰 쿨다운으로 외부 API 폭주와 경합을 원천 차단한다.',
    layer: 'app-runtime',
    position: { x: -0.6, y: 0.0, z: 0.2 },
    phase: 3,
    metrics: [
      { label: '우선순위', value: 'P0 > P1 > P2 > P3' },
      { label: '직렬 간격', value: '1.1초 펌프 · 리스 락' },
    ],
    tags: ['Rate-Limit', '4-Lane Queue', 'Circuit-Breaker'],
    sourceCount: 4,
    caseId: 'gon-stock03',
    caseAreaId: 'external-api-security',
    stationId: 'backend',
    relatedTechIds: ['rate-limiting', 'concurrency-thread-mutex-lock', 'retry-circuit-breaker', 'fail-safe-kill-switch'],
    isLandmark: true,
  },
  {
    id: 'gate-secret-in-memory',
    type: 'safety_gate',
    label: '시크릿 메모리 주입 경계',
    shortLabel: '시크릿 게이트',
    subtitle: '디스크 미저장 · 로그 마스킹 · 최소 권한',
    summary:
      'API 키와 자격증명을 저장소·컨테이너 이미지·평문 파일에 남기지 않고 중앙 시크릿 관리 도구에서 런타임 메모리로만 주입한다.',
    layer: 'infra-gate',
    position: { x: 3.8, y: -6.4, z: 0.0 },
    phase: 3,
    metrics: [
      { label: '저장 원칙', value: '디스크 평문 0건' },
      { label: '방어 계층', value: '시크릿 스캔 + 최소 권한' },
    ],
    tags: ['Secret-Scan', 'In-Memory', 'Least-Privilege'],
    sourceCount: 3,
    caseId: 'gon-stock03',
    caseAreaId: 'external-api-security',
    stationId: 'review-security',
    relatedTechIds: ['secrets-management', 'infisical', 'secret-scanning', 'iam-least-privilege'],
    isLandmark: true,
  },
  {
    id: 'gate-plane-l-lock',
    type: 'safety_gate',
    label: 'Plane L 3중 영구 잠금',
    shortLabel: 'Plane L 잠금',
    subtitle: '타입 · 네트워크 · 런타임 3중 봉쇄',
    summary:
      '실계좌 주문(Plane L) 및 비승인 장중 배포 경로를 코드 타입·네트워크 방화벽·런타임 실행 플래그 3중 게이트로 영구 차단한다.',
    layer: 'infra-gate',
    position: { x: 9.2, y: -6.4, z: 0.6 },
    phase: 6,
    metrics: [
      { label: '잠금 상태', value: '영구 봉쇄 (Fail-Closed)' },
      { label: '차단 계층', value: '타입 · 네트워크 · 런타임' },
    ],
    tags: ['Fail-Closed', 'Plane-L-Lock', 'Human-Approval'],
    sourceCount: 4,
    caseId: 'gon-stock03',
    caseAreaId: 'deploy-ops',
    stationId: 'deployment',
    relatedTechIds: ['fail-safe-kill-switch', 'human-approval-guardrails', 'ufw', 'rollback-strategy'],
    isLandmark: true,
  },
];

/**
 * 기본(미선택) 화면에서 97개 선 엉킴 없이 전체 구조가 3초 안에 읽히도록
 * 생애주기 주축 + 핵심 수직 실전 구현 + 4대 하드 게이트 방어 + 4평면 격리 척추 26개 링크를 지정한다.
 */
const BACKBONE_LINK_KEYS: ReadonlySet<string> = new Set([
  // 1. 생애주기 학습 주축 (11)
  'ai-fundamentals__depends_on__discovery-planning',
  'discovery-planning__depends_on__architecture-design',
  'architecture-design__depends_on__frontend',
  'architecture-design__depends_on__backend',
  'backend__depends_on__data-storage',
  'backend__depends_on__testing-qa',
  'testing-qa__depends_on__cicd',
  'cicd__depends_on__deployment',
  'deployment__depends_on__operations-observability',
  'operations-observability__depends_on__incident-recovery',
  'agents-orchestration__depends_on__ai-product',
  // 2. 실전 사례 진행 주축 (4)
  'case:planning-docs__depends_on__case:backend-runtime',
  'case:backend-runtime__depends_on__case:storage-ledger',
  'case:backend-runtime__depends_on__case:external-api-security',
  'case:testing-ci__depends_on__case:deploy-ops',
  // 3. 핵심 수직 실전 구현 (3)
  'frontend__implements__case:frontend-ui',
  'backend__implements__case:backend-runtime',
  'data-storage__implements__case:storage-ledger',
  // 4. 4대 하드 게이트 핵심 방어 (4)
  'case:storage-ledger__guarded_by__gate-sqlite-single-writer',
  'case:external-api-security__guarded_by__gate-kis-lease',
  'case:external-api-security__guarded_by__gate-secret-in-memory',
  'case:deploy-ops__guarded_by__gate-plane-l-lock',
  // 5. 4평면 물리 격리 척추 (4)
  'plane:R__isolates__plane:A',
  'plane:A__isolates__plane:P',
  'plane:P__isolates__plane:L',
  'gate-plane-l-lock__isolates__plane:L',
]);

/**
 * ATLAS_DATA 단일 진실 공급원에서 핵심 Palantir 온톨로지 그래프(34 Object)를 결정론적으로 파생한다.
 */
export function buildCoreOntologyGraph(): OntologyGraph {
  const nodes: OntologyNode[] = [];
  const links: OntologyLink[] = [];
  const linkSeen = new Set<string>();

  const addLink = (
    source: string,
    target: string,
    type: OntologyLinkType,
    label: string,
    phase: number,
  ) => {
    if (source === target) return;
    const key = `${source}__${type}__${target}`;
    if (linkSeen.has(key)) return;
    linkSeen.add(key);
    links.push({
      id: `link:${key}`,
      source,
      target,
      type,
      label,
      phase,
      isBackbone: BACKBONE_LINK_KEYS.has(key),
    });
  };

  // 1. 17개 AI Dev Atlas 역(Station) 파생
  for (const station of ATLAS_DATA.stations) {
    const layout = STATION_LAYOUT[station.id] ?? {
      layer: 'app-runtime' as OntologyLayerId,
      position: { x: 0, y: 0, z: -5 },
      phase: 1,
    };
    nodes.push({
      id: station.id,
      type: 'station',
      label: `${station.order}. ${station.name}`,
      shortLabel: station.name,
      subtitle: `${station.englishName} · 12단계 중 ${station.stageNumber}단계`,
      summary: station.plainSummary,
      layer: layout.layer,
      position: { ...layout.position },
      phase: layout.phase,
      metrics: [
        { label: '연결 기술', value: `${station.techIds.length}개` },
        { label: '공식 출처', value: `${station.sourceIds.length}건` },
      ],
      tags: [station.lineId, `단계 ${station.stageNumber}`],
      sourceCount: station.sourceIds.length,
      stationId: station.id,
      relatedTechIds: [...station.techIds],
      isLandmark: layout.isLandmark,
    });
  }

  // 2. 4개 하드 게이트(SafetyGate) 추가
  for (const gate of SAFETY_GATE_NODES) {
    nodes.push({
      ...gate,
      position: { ...gate.position },
      metrics: [...gate.metrics],
      tags: [...gate.tags],
      relatedTechIds: [...gate.relatedTechIds],
    });
  }

  // 3. 9개 gon-stock03 실전 영역(CaseStudyArea) 파생
  const primaryCase = ATLAS_DATA.caseStudies[0];
  if (primaryCase) {
    for (const area of primaryCase.areas) {
      const layout = CASE_AREA_LAYOUT[area.id] ?? {
        layer: 'app-runtime' as OntologyLayerId,
        position: { x: 0, y: 0, z: 4.8 },
        phase: 2,
        shortLabel: area.title.replace(/\s*·\s*.*$/, ''),
      };
      const nodeId = `case:${area.id}`;
      nodes.push({
        id: nodeId,
        type: 'case_area',
        label: `실전 ${area.order}. ${area.title}`,
        shortLabel: layout.shortLabel,
        subtitle: `${primaryCase.id} · ${area.stageLabel}`,
        summary: area.whyShort,
        layer: layout.layer,
        position: { ...layout.position },
        phase: layout.phase,
        metrics: [
          { label: '핵심 스택', value: `${area.stackBadges.length}개` },
          { label: '실전 교훈', value: `${area.lessons.length}건` },
        ],
        tags: area.stackBadges.slice(0, 3).map((b) => b.name),
        sourceCount: area.relatedTechIds.length,
        caseId: primaryCase.id,
        caseAreaId: area.id,
        stationId: area.relatedStationIds[0],
        relatedTechIds: [...area.relatedTechIds],
        isLandmark: layout.isLandmark,
      });
    }

    // 4. 4개 물리 격리 평면(Plane R/A/P/L) 파생
    for (const plane of primaryCase.architecturePlanes) {
      const spec = PLANE_LAYOUT[plane.code];
      if (!spec) continue;
      const isLocked = plane.code === 'Plane L';
      nodes.push({
        id: spec.id,
        type: 'plane',
        label: `${plane.code} · ${plane.name}`,
        shortLabel: plane.code,
        subtitle: `${plane.status} · ${plane.boundary}`,
        summary: plane.purpose,
        layer: 'infra-gate',
        position: { ...spec.position },
        phase: spec.phase,
        metrics: [
          { label: '운영 상태', value: plane.status },
          { label: '격리 경계', value: isLocked ? '영구 차단' : '물리 분리' },
        ],
        tags: [plane.code, isLocked ? '영구 잠금' : '격리 평면'],
        sourceCount: 2,
        caseId: primaryCase.id,
        caseAreaId: isLocked ? 'deploy-ops' : plane.code === 'Plane R' ? 'ai-quant-eval' : 'deploy-ops',
        relatedTechIds:
          plane.code === 'Plane R'
            ? ['python', 'uv', 'ai-evals', 'data-quality']
            : plane.code === 'Plane A'
              ? ['docker', 'docker-compose', 'smoke-testing']
              : plane.code === 'Plane P'
                ? ['docker', 'ufw', 'healthcheck-availability', 'backup-restore']
                : ['fail-safe-kill-switch', 'human-approval-guardrails', 'iam-least-privilege'],
        isLandmark: true,
      });
    }
  }

  const nodeById = new Map<string, OntologyNode>(nodes.map((n) => [n.id, n]));

  // 5. Typed Link 1: depends_on (역 선행 관계 + 실전 영역 진행 흐름)
  for (const station of ATLAS_DATA.stations) {
    for (const prereqId of station.prerequisites) {
      if (!nodeById.has(prereqId)) continue;
      const targetPhase = Math.max(
        nodeById.get(prereqId)!.phase,
        nodeById.get(station.id)!.phase,
      );
      addLink(prereqId, station.id, 'depends_on', '선행 학습 · 의존', targetPhase);
    }
  }

  const caseDependencies: Array<[string, string, string, number]> = [
    ['case:planning-docs', 'case:frontend-ui', '설계 명세 → 화면 구현', 2],
    ['case:planning-docs', 'case:backend-runtime', '설계 명세 → API 런타임', 2],
    ['case:backend-runtime', 'case:storage-ledger', '주문·상태 원장 기록', 2],
    ['case:backend-runtime', 'case:external-api-security', '외부 시세·주문 중계', 3],
    ['case:storage-ledger', 'case:ai-quant-eval', '시점 일관 데이터 공급', 6],
    ['case:testing-ci', 'case:deploy-ops', 'CI 게이트 통과 후 배포', 5],
    ['case:planning-docs', 'case:ai-workflow', '규칙·문서 기반 협업', 6],
  ];
  for (const [src, dst, lbl, phase] of caseDependencies) {
    if (nodeById.has(src) && nodeById.has(dst)) {
      addLink(src, dst, 'depends_on', lbl, phase);
    }
  }

  // 6. Typed Link 2: implements (학습 역 → gon-stock03 실전 구현)
  if (primaryCase) {
    for (const area of primaryCase.areas) {
      const areaNodeId = `case:${area.id}`;
      const areaNode = nodeById.get(areaNodeId);
      if (!areaNode) continue;
      for (const sid of area.relatedStationIds) {
        if (!nodeById.has(sid)) continue;
        addLink(
          sid,
          areaNodeId,
          'implements',
          `실전 구현 (${area.stageLabel})`,
          Math.max(nodeById.get(sid)!.phase, areaNode.phase),
        );
      }
    }
  }

  // 7. Typed Link 3: guarded_by (핵심 객체 → 4대 하드 게이트 보호)
  const guardLinks: Array<[string, string, string, number]> = [
    ['case:storage-ledger', 'gate-sqlite-single-writer', 'HTTP 단일 쓰기 · 멱등성 보호', 2],
    ['data-storage', 'gate-sqlite-single-writer', '단일 쓰기 경계 · 고유 제약', 2],
    ['case:external-api-security', 'gate-kis-lease', '4레인 우선순위 리스 제어', 3],
    ['backend', 'gate-kis-lease', '직렬 펌프 · 쿨다운 동시성 제어', 3],
    ['case:external-api-security', 'gate-secret-in-memory', '자격증명 메모리 주입 보호', 3],
    ['case:deploy-ops', 'gate-secret-in-memory', '런타임 시크릿 디스크 미저장', 5],
    ['review-security', 'gate-secret-in-memory', '시크릿 스캔 · 최소 권한 검증', 3],
    ['case:deploy-ops', 'gate-plane-l-lock', '실거래 · 장중 배포 3중 차단', 6],
    ['case:ai-workflow', 'gate-plane-l-lock', '사람 승인 없는 실거래 금지', 6],
    ['plane:P', 'gate-plane-l-lock', '모의 평면 → 실거래 경계 봉쇄', 6],
  ];
  for (const [src, dst, lbl, phase] of guardLinks) {
    if (nodeById.has(src) && nodeById.has(dst)) {
      addLink(src, dst, 'guarded_by', lbl, phase);
    }
  }

  // 8. Typed Link 4: verifies (테스트 · CI · 정직한 평가 검증)
  const verifyLinks: Array<[string, string, string, number]> = [
    ['case:testing-ci', 'case:storage-ledger', '원장 무결성 · 중복 회귀 검증', 4],
    ['case:testing-ci', 'case:backend-runtime', 'API 계약 · E2E Playwright 검증', 4],
    ['case:testing-ci', 'case:external-api-security', '4레인 큐 · 장애 모의 검증', 4],
    ['case:testing-ci', 'gate-sqlite-single-writer', '단일 쓰기 · 백업 복원 검증', 4],
    ['case:testing-ci', 'gate-plane-l-lock', 'Fail-Closed 잠금 회귀 검증', 6],
    ['cicd', 'case:deploy-ops', '배포 전 자동 품질 게이트', 5],
    ['case:ai-quant-eval', 'ai-product', 'Gate 1 Holdout 정직 검증', 6],
  ];
  for (const [src, dst, lbl, phase] of verifyLinks) {
    if (nodeById.has(src) && nodeById.has(dst)) {
      addLink(src, dst, 'verifies', lbl, phase);
    }
  }

  // 9. Typed Link 5: mitigates (장애 복구 · 관측성 · 게이트 완화)
  const mitigateLinks: Array<[string, string, string, number]> = [
    ['incident-recovery', 'case:storage-ledger', '온라인 백업 · 원장 대사 복구', 5],
    ['incident-recovery', 'case:deploy-ops', '롤백 · 비상 정지 런북', 5],
    ['gate-sqlite-single-writer', 'incident-recovery', 'WAL/SIGBUS 오염 사전 차단', 5],
    ['gate-kis-lease', 'case:backend-runtime', 'P0 보호청산 레인 생존 보장', 3],
    ['operations-observability', 'case:deploy-ops', '헬스체크 · 이상 징후 조기 탐지', 5],
  ];
  for (const [src, dst, lbl, phase] of mitigateLinks) {
    if (nodeById.has(src) && nodeById.has(dst)) {
      addLink(src, dst, 'mitigates', lbl, phase);
    }
  }

  // 10. Typed Link 6: isolates (4평면 물리·네트워크 격리)
  const isolateLinks: Array<[string, string, string, number]> = [
    ['plane:R', 'case:ai-quant-eval', '오프라인 연구 평면 격리', 6],
    ['plane:A', 'case:frontend-ui', '무송신 DEMO 그림자 검증', 2],
    ['plane:A', 'case:backend-runtime', '1단계 Fail-Closed 패키징 격리', 2],
    ['plane:P', 'case:deploy-ops', '2단계 24/7 루프백 모의 운영', 5],
    ['plane:P', 'case:external-api-security', '모의투자 VTS 전용 네트워크', 3],
    ['plane:P', 'case:storage-ledger', '모의 운영 원장 물리 분리', 3],
    ['plane:R', 'plane:A', '연구 → 데모 단방향 아티팩트', 2],
    ['plane:A', 'plane:P', '데모 검증 후 모의 승격', 3],
    ['plane:P', 'plane:L', '모의 ↔ 실거래 물리 단절', 6],
    ['gate-plane-l-lock', 'plane:L', 'Plane L 영구 잠금 봉쇄', 6],
  ];
  for (const [src, dst, lbl, phase] of isolateLinks) {
    if (nodeById.has(src) && nodeById.has(dst)) {
      addLink(src, dst, 'isolates', lbl, phase);
    }
  }

  return { nodes, links, nodeById };
}

/** 기본 핵심 34개 객체 온톨로지 그래프 싱글턴 */
export const CORE_ONTOLOGY_GRAPH: OntologyGraph = buildCoreOntologyGraph();

/** 핵심 노드 ID 화이트리스트 */
export const ONTOLOGY_CORE_NODE_IDS: ReadonlySet<string> = new Set(
  CORE_ONTOLOGY_GRAPH.nodes.map((n) => n.id),
);

/**
 * 선택한 부모 노드(Station / CaseArea / SafetyGate / Plane)의 하위 기술(최대 352개 전체 1:1 매핑)을
 * 3D 궤도 위성 노드로 동적 생성한다.
 */
export function buildSatelliteNodes(
  parentNode: OntologyNode,
  coreGraph: OntologyGraph = CORE_ONTOLOGY_GRAPH,
): { nodes: OntologyNode[]; links: OntologyLink[] } {
  const techIds = parentNode.relatedTechIds.filter((tid) => TECH_BY_ID.has(tid));
  if (techIds.length === 0) {
    return { nodes: [], links: [] };
  }

  const satNodes: OntologyNode[] = [];
  const satLinks: OntologyLink[] = [];
  const total = techIds.length;
  const innerCount = Math.min(total, 14);
  const outerCount = Math.max(0, total - innerCount);

  for (let i = 0; i < total; i++) {
    const techId = techIds[i]!;
    const tech = TECH_BY_ID.get(techId);
    if (!tech) continue;

    const isOuter = i >= innerCount;
    const ringIndex = isOuter ? i - innerCount : i;
    const ringTotal = isOuter ? outerCount : innerCount;
    const angle = (ringIndex / Math.max(1, ringTotal)) * Math.PI * 2 + (isOuter ? Math.PI / ringTotal : 0);
    const radius = isOuter ? 3.55 : 2.35;
    const tiltY = Math.sin(angle * 2) * (isOuter ? 0.65 : 0.42);

    const pos: Vec3 = {
      x: Number((parentNode.position.x + Math.cos(angle) * radius).toFixed(3)),
      y: Number((parentNode.position.y + tiltY).toFixed(3)),
      z: Number((parentNode.position.z + Math.sin(angle) * radius).toFixed(3)),
    };

    const primaryStationId = tech.stationIds[0];
    const primaryStation = primaryStationId ? STATION_BY_ID.get(primaryStationId) : undefined;
    const satId = `tech:${tech.id}`;

    satNodes.push({
      id: satId,
      type: 'technology',
      label: tech.name,
      shortLabel: tech.name,
      subtitle: `${tech.kind === 'principle' ? '핵심 원리' : '선택 도구'} · ${
        primaryStation ? primaryStation.name : parentNode.shortLabel
      }`,
      summary: tech.summary,
      layer: parentNode.layer,
      position: pos,
      phase: parentNode.phase,
      metrics: [
        { label: '유형', value: tech.kind === 'principle' ? '원리' : '선택 도구' },
        { label: '중요도', value: tech.tier === 'essential' ? '필수' : tech.tier === 'important' ? '중요' : '심화' },
      ],
      tags: tech.aliases.slice(0, 3),
      sourceCount: 1,
      stationId: primaryStationId,
      techId: tech.id,
      relatedTechIds: [],
      parentNodeId: parentNode.id,
    });

    satLinks.push({
      id: `link:${parentNode.id}__implements__${satId}`,
      source: parentNode.id,
      target: satId,
      type: tech.kind === 'principle' ? 'depends_on' : 'implements',
      label: tech.kind === 'principle' ? '핵심 원리 위성' : '선택 도구 위성',
      phase: parentNode.phase,
    });

    // 다른 핵심 역이 이미 존재하는 경우 교차 기술 연결 1건 표시 (헤어볼 방지: 최대 1개 교차 링크)
    if (parentNode.type === 'station') {
      const otherStation = tech.stationIds.find((sid) => sid !== parentNode.id && coreGraph.nodeById.has(sid));
      if (otherStation) {
        satLinks.push({
          id: `link:${satId}__depends_on__${otherStation}`,
          source: satId,
          target: otherStation,
          type: 'depends_on',
          label: '교차 분야 공유 기술',
          phase: parentNode.phase,
        });
      }
    }
  }

  return { nodes: satNodes, links: satLinks };
}

/** 핵심 그래프에 선택된 부모 노드의 동적 기술 위성을 결합한 확장 그래프를 만든다. */
export function buildExpandedOntologyGraph(
  expandedParentId: string | null,
  coreGraph: OntologyGraph = CORE_ONTOLOGY_GRAPH,
): OntologyGraph {
  if (!expandedParentId) return coreGraph;
  const parent = coreGraph.nodeById.get(expandedParentId);
  if (!parent) return coreGraph;

  const { nodes: satNodes, links: satLinks } = buildSatelliteNodes(parent, coreGraph);
  if (satNodes.length === 0) return coreGraph;

  const nodes = [...coreGraph.nodes, ...satNodes];
  const links = [...coreGraph.links, ...satLinks];
  const nodeById = new Map<string, OntologyNode>(nodes.map((n) => [n.id, n]));
  return { nodes, links, nodeById };
}

/** URL 파라미터 `node` 값이 핵심 노드이거나 `tech:<유효기술ID>`인지 검증하고, 기술 위성인 경우 부모 역 ID를 반환한다. */
export function resolveOntologyNodeTarget(rawNodeId: string): {
  nodeId: string;
  expandParentId: string | null;
} | null {
  if (!rawNodeId) return null;
  if (ONTOLOGY_CORE_NODE_IDS.has(rawNodeId)) {
    return { nodeId: rawNodeId, expandParentId: null };
  }
  if (rawNodeId.startsWith('tech:')) {
    const techId = rawNodeId.slice(5);
    const tech = TECH_BY_ID.get(techId);
    if (!tech) return null;
    const parentStationId = tech.stationIds.find((sid) => ONTOLOGY_CORE_NODE_IDS.has(sid)) ?? null;
    return { nodeId: `tech:${tech.id}`, expandParentId: parentStationId };
  }
  return null;
}
