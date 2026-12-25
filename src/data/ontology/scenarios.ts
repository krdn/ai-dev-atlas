import type { EvolutionPhase, KineticScenario } from '../../types/ontology';

/**
 * 4D Mode 1 — 진화 타임라인 (6단계, t = 0..100)
 * 실제 41일 구축 여정과 17개 학습 역의 점진적 활성화를 시간축으로 재생한다.
 */
export const EVOLUTION_PHASES: ReadonlyArray<EvolutionPhase> = [
  {
    phase: 1,
    startT: 0,
    endT: 16,
    dayRange: 'Day 1–4',
    title: '기획 · 규칙 · 문서화 기반 확립',
    shortTitle: '1단계 · 기획/설계',
    summary:
      'AI 기본기·요구사항 조사·아키텍처 설계·개발 환경 역을 세우고, 실전 프로젝트의 작업 규칙·명세·ADR 문서 뼈대를 고정한다.',
    keyMilestone: '작업 규칙 · ADR · 명세서 고정',
    highlightNodeIds: [
      'ai-fundamentals',
      'discovery-planning',
      'architecture-design',
      'dev-environment',
      'case:planning-docs',
    ],
  },
  {
    phase: 2,
    startT: 17,
    endT: 33,
    dayRange: 'Day 5–12',
    title: '프론트엔드 · 백엔드 · 원장 MVP 및 Plane R/A 출현',
    shortTitle: '2단계 · MVP/원장',
    summary:
      '화면 UI, API 런타임, SQLite 원장 무결성 계층을 연결하고, 오프라인 연구 평면(Plane R)과 무송신 데모 평면(Plane A) 및 단일 쓰기 경계를 세운다.',
    keyMilestone: 'Plane R/A 분리 · SQLite 단일 쓰기 경계',
    highlightNodeIds: [
      'frontend',
      'backend',
      'data-storage',
      'case:frontend-ui',
      'case:backend-runtime',
      'case:storage-ledger',
      'gate-sqlite-single-writer',
      'plane:R',
      'plane:A',
    ],
  },
  {
    phase: 3,
    startT: 34,
    endT: 50,
    dayRange: 'Day 13–22',
    title: '외부 API 4레인 큐 · 시크릿 메모리 주입 · Plane P 출현',
    shortTitle: '3단계 · API/보안',
    summary:
      '외부 증권 API 호출을 4레인 우선순위 큐(P0>P1>P2>P3)와 1.1초 직렬 펌프로 통제하고, 시크릿을 런타임 메모리로만 주입하며 모의 시범 평면(Plane P)을 연다.',
    keyMilestone: '4레인 리스 펌프 · 메모리 시크릿 · Plane P',
    highlightNodeIds: [
      'review-security',
      'case:external-api-security',
      'gate-kis-lease',
      'gate-secret-in-memory',
      'plane:P',
    ],
  },
  {
    phase: 4,
    startT: 51,
    endT: 67,
    dayRange: 'Day 23–30',
    title: '자동 테스트 2,210건 · Playwright · CI 게이트 연결',
    shortTitle: '4단계 · 테스트/CI',
    summary:
      '단위·통합·E2E(Playwright)·회귀 테스트와 CI 파이프라인을 원장·API·하드 게이트에 직접 묶어, 깨진 변경이 배포 경로로 넘어가지 못하게 막는다.',
    keyMilestone: '자동 테스트 2,210건 · CI 품질 게이트',
    highlightNodeIds: ['testing-qa', 'cicd', 'case:testing-ci'],
  },
  {
    phase: 5,
    startT: 68,
    endT: 84,
    dayRange: 'Day 31–38',
    title: '2단계 Docker 24/7 루프백 · 방화벽 · 백업/롤백',
    shortTitle: '5단계 · 배포/운영',
    summary:
      '루프백 전용 2단계 Docker 24/7 운영과 방화벽 정책(DOCKER-USER), 온라인 백업·원장 대사·롤백 런북, 관측성·최적화를 완성한다.',
    keyMilestone: '2단계 Docker 24/7 · DOCKER-USER · 롤백 런북',
    highlightNodeIds: [
      'deployment',
      'operations-observability',
      'incident-recovery',
      'optimization-finops',
      'case:deploy-ops',
    ],
  },
  {
    phase: 6,
    startT: 85,
    endT: 100,
    dayRange: 'Day 39–41',
    title: 'AI 알파 Gate 1 정직 검증 · 협업 승인 게이트 · Plane L 영구 잠금',
    shortTitle: '6단계 · AI검증/잠금',
    summary:
      'Holdout 봉인과 다중검정 보정으로 실패를 숨기지 않는 Gate 1 평가를 마치고, AI 협업 승인 게이트와 실거래 평면(Plane L) 3중 영구 잠금을 최종 봉인한다.',
    keyMilestone: 'Gate 1 정직 검증 · Plane L 3중 봉쇄 완성',
    highlightNodeIds: [
      'agents-orchestration',
      'ai-product',
      'project-management',
      'case:ai-quant-eval',
      'case:ai-workflow',
      'gate-plane-l-lock',
      'plane:L',
    ],
  },
];

/**
 * 4D Mode 2 — Kinetic 장애·변경 파급 시뮬레이션 (실전 4종 시나리오)
 * 각 시나리오는 4단계(발생 0..24 → 확산 25..49 → 게이트 차단 50..74 → 복구·검증 75..100)로 재생된다.
 */
export const KINETIC_SCENARIOS: ReadonlyArray<KineticScenario> = [
  {
    id: 'dup-signup-ledger',
    title: '중복 신청 · 주문 유입 → 원장 오염 차단',
    shortTitle: '중복 요청 · 원장 보호',
    summary:
      '네트워크 재시도나 버튼 연타로 동일 신청·주문이 중복 유입될 때 원장 오염으로 번지는 흐름을 멱등성 키·고유 제약으로 차단하고 회귀 테스트로 복구한다.',
    originNodeId: 'case:frontend-ui',
    guardGateIds: ['gate-sqlite-single-writer'],
    stages: [
      {
        stage: 1,
        label: '1. 장애 발생',
        startT: 0,
        endT: 24,
        description:
          '사용자 연타·재시도 패킷으로 동일 요청이 화면 UI와 백엔드 API에 밀리초 간격으로 중복 도달한다.',
        activeNodeIds: ['case:frontend-ui', 'frontend', 'case:backend-runtime'],
        impactedEdgePairs: [
          ['frontend', 'case:frontend-ui'],
          ['case:planning-docs', 'case:frontend-ui'],
        ],
        blockedGateIds: [],
        recoveredNodeIds: [],
      },
      {
        stage: 2,
        label: '2. 원장 확산 위험',
        startT: 25,
        endT: 49,
        description:
          '중복 요청이 백엔드 런타임을 통과해 데이터 저장소·원장 테이블에 이중 기록을 시도하며 잔고·신청 수량 불일치 위험이 확산된다.',
        activeNodeIds: ['case:frontend-ui', 'case:backend-runtime', 'backend', 'case:storage-ledger', 'data-storage'],
        impactedEdgePairs: [
          ['case:backend-runtime', 'case:storage-ledger'],
          ['backend', 'data-storage'],
          ['data-storage', 'case:storage-ledger'],
        ],
        blockedGateIds: [],
        recoveredNodeIds: [],
      },
      {
        stage: 3,
        label: '3. 하드 게이트 차단',
        startT: 50,
        endT: 74,
        description:
          'SQLite 단일 쓰기 경계(gate-sqlite-single-writer)의 멱등성 키 검증과 DB UNIQUE 제약이 두 번째 쓰기를 즉각 거부해 원장 오염을 차단한다.',
        activeNodeIds: ['case:backend-runtime', 'case:storage-ledger', 'data-storage'],
        impactedEdgePairs: [
          ['case:storage-ledger', 'gate-sqlite-single-writer'],
          ['data-storage', 'gate-sqlite-single-writer'],
        ],
        blockedGateIds: ['gate-sqlite-single-writer'],
        recoveredNodeIds: [],
      },
      {
        stage: 4,
        label: '4. 복구 · 회귀 검증',
        startT: 75,
        endT: 100,
        description:
          '중복 요청 회귀 테스트(testing-ci)와 원장 대사(incident-recovery)를 통과해 동일 요청이 몇 번 와도 1건만 반영됨을 증거로 확정한다.',
        activeNodeIds: ['case:storage-ledger', 'case:testing-ci', 'incident-recovery', 'operations-observability'],
        impactedEdgePairs: [
          ['case:testing-ci', 'case:storage-ledger'],
          ['incident-recovery', 'case:storage-ledger'],
          ['gate-sqlite-single-writer', 'incident-recovery'],
        ],
        blockedGateIds: ['gate-sqlite-single-writer'],
        recoveredNodeIds: ['case:storage-ledger', 'case:testing-ci', 'incident-recovery'],
      },
    ],
  },
  {
    id: 'sqlite-sigbus',
    title: '외부 배치 SQLite 직접 오픈 → WAL/SIGBUS 차단',
    shortTitle: 'SQLite WAL/SIGBUS',
    summary:
      '외부 배치·연구 스크립트가 운영 중인 SQLite 파일에 직접 접근하려 할 때 WAL 경합과 SIGBUS 장애로 이어지는 경로를 HTTP 단일 쓰기 경계로 차단하고 온라인 백업으로 검증한다.',
    originNodeId: 'case:ai-quant-eval',
    guardGateIds: ['gate-sqlite-single-writer'],
    stages: [
      {
        stage: 1,
        label: '1. 직접 파일 오픈 시도',
        startT: 0,
        endT: 24,
        description:
          '오프라인 분석·배치 프로세스가 운영 원장 SQLite 파일을 API를 거치지 않고 직접 열려는 잘못된 접근이 발생한다.',
        activeNodeIds: ['case:ai-quant-eval', 'plane:R', 'case:storage-ledger'],
        impactedEdgePairs: [
          ['plane:R', 'case:ai-quant-eval'],
          ['case:storage-ledger', 'case:ai-quant-eval'],
        ],
        blockedGateIds: [],
        recoveredNodeIds: [],
      },
      {
        stage: 2,
        label: '2. WAL/SIGBUS 장애 확산',
        startT: 25,
        endT: 49,
        description:
          '컨테이너 간 파일 락 불일치와 WAL 체크포인트 충돌이 데이터 저장소와 백엔드 런타임 전체의 잠금·SIGBUS 위험으로 확산된다.',
        activeNodeIds: ['case:storage-ledger', 'data-storage', 'case:backend-runtime', 'plane:P'],
        impactedEdgePairs: [
          ['case:backend-runtime', 'case:storage-ledger'],
          ['plane:P', 'case:storage-ledger'],
          ['data-storage', 'case:storage-ledger'],
        ],
        blockedGateIds: [],
        recoveredNodeIds: [],
      },
      {
        stage: 3,
        label: '3. 단일 쓰기 경계 차단',
        startT: 50,
        endT: 74,
        description:
          'SQLite 단일 쓰기 경계(gate-sqlite-single-writer)와 Plane R/P 물리 분리가 파일 직접 마운트를 봉쇄하고 HTTP API 단일 쓰기만 허용한다.',
        activeNodeIds: ['case:storage-ledger', 'plane:R', 'plane:P'],
        impactedEdgePairs: [
          ['case:storage-ledger', 'gate-sqlite-single-writer'],
          ['data-storage', 'gate-sqlite-single-writer'],
          ['plane:R', 'plane:A'],
        ],
        blockedGateIds: ['gate-sqlite-single-writer'],
        recoveredNodeIds: [],
      },
      {
        stage: 4,
        label: '4. 온라인 백업 · 무결성 복원',
        startT: 75,
        endT: 100,
        description:
          'SQLite 온라인 백업 API와 PRAGMA integrity_check 복원 훈련(incident-recovery · testing-ci)으로 무손실 복구를 입증한다.',
        activeNodeIds: ['case:storage-ledger', 'incident-recovery', 'case:testing-ci', 'case:deploy-ops'],
        impactedEdgePairs: [
          ['case:testing-ci', 'gate-sqlite-single-writer'],
          ['gate-sqlite-single-writer', 'incident-recovery'],
          ['incident-recovery', 'case:storage-ledger'],
        ],
        blockedGateIds: ['gate-sqlite-single-writer'],
        recoveredNodeIds: ['case:storage-ledger', 'incident-recovery', 'case:testing-ci'],
      },
    ],
  },
  {
    id: 'unauthorized-live-deploy',
    title: '비승인 실거래 주문 · 장중 배포 → Plane L 3중 봉쇄',
    shortTitle: 'Plane L 비승인 차단',
    summary:
      '승인 없는 실계좌 주문이나 장중 무승인 배포 시도가 Plane P에서 Plane L로 넘어가려 할 때, 타입·네트워크·런타임 3중 잠금으로 즉각 차단하고 안전 정지한다.',
    originNodeId: 'case:ai-workflow',
    guardGateIds: ['gate-plane-l-lock', 'gate-secret-in-memory'],
    stages: [
      {
        stage: 1,
        label: '1. 비승인 실행 요청',
        startT: 0,
        endT: 24,
        description:
          '사람의 명시적 승인이나 체크리스트 통과 없이 실계좌 경로(Plane L) 전환 또는 장중 배포 명령이 시도된다.',
        activeNodeIds: ['case:ai-workflow', 'agents-orchestration', 'case:deploy-ops'],
        impactedEdgePairs: [
          ['agents-orchestration', 'case:ai-workflow'],
          ['case:ai-workflow', 'gate-plane-l-lock'],
        ],
        blockedGateIds: [],
        recoveredNodeIds: [],
      },
      {
        stage: 2,
        label: '2. Plane P → Plane L 침범 시도',
        startT: 25,
        endT: 49,
        description:
          '모의 시범 운영(Plane P)과 배포 파이프라인(deploy-ops) 경계를 넘어 실거래 평면(Plane L) 호출과 실계좌 시크릿 접근을 시도한다.',
        activeNodeIds: ['case:deploy-ops', 'plane:P', 'plane:L', 'deployment'],
        impactedEdgePairs: [
          ['plane:P', 'case:deploy-ops'],
          ['plane:P', 'plane:L'],
          ['deployment', 'case:deploy-ops'],
        ],
        blockedGateIds: [],
        recoveredNodeIds: [],
      },
      {
        stage: 3,
        label: '3. 3중 영구 잠금 즉각 차단',
        startT: 50,
        endT: 74,
        description:
          'Plane L 3중 잠금(gate-plane-l-lock)과 시크릿 메모리 경계(gate-secret-in-memory)가 코드 타입·방화벽·실행 플래그 3계층에서 즉시 Fail-Closed 차단한다.',
        activeNodeIds: ['plane:P', 'plane:L', 'case:deploy-ops', 'case:ai-workflow'],
        impactedEdgePairs: [
          ['case:deploy-ops', 'gate-plane-l-lock'],
          ['plane:P', 'gate-plane-l-lock'],
          ['gate-plane-l-lock', 'plane:L'],
          ['case:deploy-ops', 'gate-secret-in-memory'],
        ],
        blockedGateIds: ['gate-plane-l-lock', 'gate-secret-in-memory'],
        recoveredNodeIds: [],
      },
      {
        stage: 4,
        label: '4. 안전 정지 · 감사 기록',
        startT: 75,
        endT: 100,
        description:
          'Fail-Closed 회귀 검증(testing-ci)과 운영 감사·롤백 런북(incident-recovery · operations-observability)으로 실계좌 무영향을 확정한다.',
        activeNodeIds: ['plane:L', 'case:testing-ci', 'incident-recovery', 'operations-observability'],
        impactedEdgePairs: [
          ['case:testing-ci', 'gate-plane-l-lock'],
          ['incident-recovery', 'case:deploy-ops'],
          ['operations-observability', 'case:deploy-ops'],
        ],
        blockedGateIds: ['gate-plane-l-lock'],
        recoveredNodeIds: ['case:deploy-ops', 'incident-recovery', 'operations-observability'],
      },
    ],
  },
  {
    id: 'external-api-burst',
    title: '외부 API 폭주 · 토큰 쿨다운 경합 → 4레인 리스 제어',
    shortTitle: '외부 API 폭주 제어',
    summary:
      '장 초반 시세 조회·계좌 폴링·주문이 동시에 몰려 외부 API 초당 제한과 토큰 쿨다운 경합이 발생할 때, 4레인 리스 펌프가 P0 보호청산 생존을 보장한다.',
    originNodeId: 'case:external-api-security',
    guardGateIds: ['gate-kis-lease', 'gate-secret-in-memory'],
    stages: [
      {
        stage: 1,
        label: '1. 동시 호출 폭주 발생',
        startT: 0,
        endT: 24,
        description:
          '장 시작 직후 다수 종목 시세 조회(P3)와 잔고 조회(P2), 신규 주문(P1)이 동시에 몰리며 외부 API 호출 한도에 근접한다.',
        activeNodeIds: ['case:external-api-security', 'case:backend-runtime', 'backend'],
        impactedEdgePairs: [
          ['case:backend-runtime', 'case:external-api-security'],
          ['backend', 'case:external-api-security'],
        ],
        blockedGateIds: [],
        recoveredNodeIds: [],
      },
      {
        stage: 2,
        label: '2. 레인 경합 · 토큰 쿨다운 확산',
        startT: 25,
        endT: 49,
        description:
          '제어 없이 재시도가 겹치면 429 제한·토큰 재발급 쿨다운 위반이 발생해 긴급 보호청산(P0)까지 지연되는 장애로 번질 수 있다.',
        activeNodeIds: ['case:external-api-security', 'case:backend-runtime', 'plane:P', 'review-security'],
        impactedEdgePairs: [
          ['plane:P', 'case:external-api-security'],
          ['review-security', 'case:external-api-security'],
        ],
        blockedGateIds: [],
        recoveredNodeIds: [],
      },
      {
        stage: 3,
        label: '3. 4레인 리스 펌프 직렬 제어',
        startT: 50,
        endT: 74,
        description:
          '외부 API 4레인 리스 펌프(gate-kis-lease)가 P3 시세 조회를 뒤로 밀고 1.1초 직렬 리스로 P0 보호청산과 P1 주문을 최우선 통과시킨다.',
        activeNodeIds: ['case:external-api-security', 'backend', 'case:backend-runtime'],
        impactedEdgePairs: [
          ['case:external-api-security', 'gate-kis-lease'],
          ['backend', 'gate-kis-lease'],
          ['case:external-api-security', 'gate-secret-in-memory'],
        ],
        blockedGateIds: ['gate-kis-lease'],
        recoveredNodeIds: [],
      },
      {
        stage: 4,
        label: '4. P0 생존 보장 · 회복 검증',
        startT: 75,
        endT: 100,
        description:
          '서킷브레이커 해제 후 백엔드 런타임과 모의 평면(Plane P)이 정상 페이스로 회복되고, 4레인 큐 테스트(testing-ci)로 우선순위 불변을 확인한다.',
        activeNodeIds: ['case:backend-runtime', 'case:external-api-security', 'case:testing-ci', 'operations-observability'],
        impactedEdgePairs: [
          ['gate-kis-lease', 'case:backend-runtime'],
          ['case:testing-ci', 'case:external-api-security'],
        ],
        blockedGateIds: ['gate-kis-lease'],
        recoveredNodeIds: ['case:backend-runtime', 'case:external-api-security', 'case:testing-ci'],
      },
    ],
  },
];

export const KINETIC_SCENARIO_BY_ID: ReadonlyMap<string, KineticScenario> = new Map(
  KINETIC_SCENARIOS.map((sc) => [sc.id, sc]),
);
