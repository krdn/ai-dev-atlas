import type { CaseStudy } from '../../types/atlas';

/**
 * krdn/gon-stock03 공개 아키텍처·기술 선택 근거·실전 교훈 사례 (기준일: 2026-12-25)
 * 공개 저장소 안전 원칙에 따라 사설 IP·로컬 절대 경로·자격증명·실계좌 수치·개인 내부 도구명을 일체 포함하지 않는다.
 */
export const GON_STOCK03_CASE_STUDY: CaseStudy = {
  id: 'gon-stock03',
  title: 'gon-stock03 — 국내 주식·ETF 모의 매매 워크스페이스',
  subtitle:
    '41일간 651커밋·자동 테스트 2,210건으로 만든 1인 금융 모의투자 웹앱을 9개 영역으로 해부하고, 어떤 AI 코딩 도구에도 바로 옮겨 쓸 수 있는 적용 키트로 정리했습니다.',
  repoUrl: 'https://github.com/krdn/gon-stock03',
  snapshotDate: '2026-12-25',
  snapshotDisclaimer:
    '이 문서는 2026-12-25 시점의 정적 실측 스냅샷입니다. gon-stock03은 한국투자증권 모의투자(VTS) 전용이며 실거래(Plane L)는 코드·네트워크·런타임 전 계층에서 영구 잠금되어 있습니다. 2단계 Docker 24/7 상시 운영 구조와 컷오버 런북이 코드에 통합되어 있으며, 실제 전환과 예약 자동화 활성화는 소유자 승인 게이트를 따릅니다.',
  metrics: [
    {
      label: '개발 기간',
      value: '41일 개발',
      detail: '2026-11-14 ~ 2026-12-24 누적 실측',
    },
    {
      label: '변경 이력',
      value: '651커밋 · PR #545',
      detail: '머지 커밋 132건 포함',
    },
    {
      label: '사용자 화면',
      value: '19개 화면 라우트',
      detail: '전문가용 /strategies + 초보자용 /strategies-easy 분리',
    },
    {
      label: '자동 테스트',
      value: '2,210건',
      detail: 'Node 1,605 · Playwright 539 · Python 66',
    },
    {
      label: '원격 CI',
      value: 'GitHub Actions 3종',
      detail: 'application · alpha-factory · workflow-config',
    },
    {
      label: '운영 상태',
      value: 'Docker 24/7 모의투자 상시 운영',
      detail: 'SSH 루프백 접속(127.0.0.1) · 실거래 영구 잠금',
    },
  ],
  architecturePlanes: [
    {
      code: 'Plane R',
      name: '연구 평면 (오프라인)',
      purpose: 'Python 3.12(uv) 기반 시점 일관(PIT) 피처 학습·백테스트·다중검정 검증',
      status: '운영 DB와 완전 분리',
      boundary: '운영 SQLite 직접 오픈 시 PermissionError 즉시 차단, 합성 데이터 승격 불가',
    },
    {
      code: 'Plane A',
      name: 'DEMO 그림자 평면',
      purpose: '외부 증권 API 송신 없이 UI·주문 흐름·컨테이너 보안 하드닝 사전 검증',
      status: '1단계 Fail-Closed 패키징',
      boundary: 'enable_ip_masquerade: false · enable_icc: false · dns: 127.0.0.1',
    },
    {
      code: 'Plane P',
      name: 'KIS 모의 시범 평면',
      purpose: '한국투자증권 VTS 모의투자 API 연동 24/7 상시 운영 및 무주문 전진검증',
      status: '2단계 Docker 24/7 구조',
      boundary: 'DOCKER-USER 사설망 차단 + 아웃바운드 가드 허용 호스트·포트만 송신',
    },
    {
      code: 'Plane L',
      name: '실거래 평면',
      purpose: '실계좌 주문 경로 (금지 영역)',
      status: '영구 잠금 (차단)',
      boundary: "타입 정의에 'live' 리터럴 미존재 + 실거래 도메인·포트 런타임 봉쇄",
    },
  ],
  liveStatus: {
    summary:
      '로컬 1단계 systemd 상시 운영에서 출발해, 외부 포트를 단 1개도 열지 않는 2단계 Docker 24/7 모의투자 상시 운영 구조와 1분 무손실 복원 런북까지 코드화했습니다.',
    deploymentModel:
      '1단계 DEMO 기본 Compose(0바이트 불변) + 2단계 live_paper 오버라이드 Compose 분리, 호스트 127.0.0.1:4303/4304 정적 매핑 + OpenSSH -L 루프백 터널 전용 접속(외부 0.0.0.0 포트 노출 0건).',
    securityControls: [
      'read_only: true 루트 파일시스템 + cap_drop: [ALL] + no-new-privileges + tmpfs(/tmp noexec,nosuid,nodev)',
      'enable_icc: false 컨테이너 간 통신 차단 + 커널 DOCKER-USER 체인으로 사설망·클라우드 메타데이터(IMDS) DROP',
      '시크릿 파일 읽기 전용(:ro) 마운트 + O_NOFOLLOW 메모리 주입으로 /proc/<pid>/environ 시크릿 노출 0건',
      '장중(08:00~16:45 KST) 배포 자동 차단 + 온라인 SQLite 백업·복원 리허설 통과 후 전환',
    ],
    honestValidation:
      'AI 알파 모델(트랙 S 최우수)은 Python Sharpe 1.882 / Node 24 검증 Sharpe 1.873을 기록했지만, 누적 34시행 다중검정을 정직하게 반영한 Gate 1에서 ICIR_daily 0.3416(< 0.45) 및 DSR 0.7085(< 0.95) 미달로 FAIL 판정하고 292거래일 Holdout 데이터 봉인을 유지했습니다. ETF 트랙 E 역시 68.4% 종목의 유동성 미달을 확인하고 공식 보류(TRACK_SUSPENDED)했습니다.',
    disclaimer:
      '이 사례는 특정 기술이 모든 프로젝트의 정답임을 주장하지 않습니다. 1인 로컬·금융 도메인 제약에서 무엇을 얻고 무엇을 감수했는지 투명하게 기록해, 독자가 자신의 조건에 맞는 선택을 하도록 돕는 것이 목적입니다.',
  },
  areas: [
    {
      id: 'planning-docs',
      order: 1,
      stageLabel: '시작 · 설계',
      title: '기획 · 규칙 · 문서화',
      easySummary: [
        'AI와 오래 일할수록 과거 대화 로그가 길어져 맥락이 흐려지기 쉬워, 현재 상태 목차(STATE.md)를 약 2,000자 안팎으로 짧게 유지했습니다.',
        '코드를 짜기 전에 공식 문서 링크와 확인 시각을 JSON 파일(start-context.json)에 먼저 적도록 강제해 추측성 구현을 막았습니다.',
        '모든 변경 목표와 완료 조건은 채팅이 아니라 GitHub 이슈와 저장소 문서에 남겨, 세션이 바뀌어도 같은 기준에서 이어가게 했습니다.',
      ],
      whyShort:
        '기억에 의존하지 않고 “짧은 목차 + 원격 이슈 + 공식 자료 사전 검증”으로 AI의 추측과 드리프트를 줄이기 위해서입니다.',
      stackBadges: [
        { name: 'AGENTS.md', role: '저장소 작업 규칙' },
        { name: 'docs/STATE.md', role: '2,000자 상태 목차' },
        { name: 'start-context.json', role: '공식 출처 사전 검증' },
        { name: 'GitHub Issues', role: '작업·완료 기준' },
      ],
      choices: [
        {
          chosen: '짧은 docs/STATE.md 목차 + docs/tasks/ 작업별 분리 + start-context.json',
          alternatives: ['단일 거대 README/위키에 전체 이력 누적', '별도 ADR 디렉터리(docs/adr/) 운영'],
          rationale:
            '새 작업 세션이 매번 수만 줄의 과거 기록을 읽지 않고도 현재 작업과 필수 읽기 목록만 30초 안에 파악하도록 설계했습니다. 공식 자료 확인을 24시간 이내 기록으로 검증해 낡은 API 가정을 줄였습니다.',
          tradeoff:
            '별도 docs/adr/ 폴더를 두지 않고 설계 문서(workbench.md, tech-stack-review.md, plans/)에 결정을 분산 기록해, 단일 번호 체계 ADR보다 의사결정 검색에 약간의 품이 듭니다.',
        },
        {
          chosen: '역할 분리 문서 체계(구조도 · 결정/게이트 지도 · 진행 지도)',
          alternatives: ['자동 생성 코드 그래프 도구 단일 의존'],
          rationale:
            '초기 자동 코드 그래프 실험은 노이즈가 많아 폐기하고, 시스템 구조·하드 게이트·작업 진행을 각기 명확한 문서 역할로 분리해 유지보수 비용을 낮췄습니다.',
          tradeoff:
            'PR이 하루 여러 건 빠르게 병합될 때 STATE.md와 최신 main 커밋 사이에 시차가 발생할 수 있어, 재개 시 원격 이슈·PR·git SHA 대조 절차를 의무화해야 했습니다.',
        },
      ],
      lessons: [
        {
          incident:
            'PR이 연속 병합되면서 로컬 요약 문서(STATE.md, PR #522 기준)와 실제 최신 HEAD(PR #545) 사이에 버전 시차가 발생했습니다.',
          fix: '재개 규칙에 “로컬 요약만 믿지 말고 원격 이슈·PR·CI·최신 커밋 SHA를 먼저 대조한 뒤 차이만 갱신한다”는 검증 순서를 명문화했습니다.',
        },
      ],
      relatedStationIds: ['discovery-planning', 'architecture-design', 'project-management'],
      relatedTechIds: [
        'spec-driven-dev',
        'skills-agents-hooks',
        'adr-rfc',
        'docs-knowledge-management',
        'issues-priority-dependencies',
        'deep-research-citation',
      ],
    },
    {
      id: 'frontend-ui',
      order: 2,
      stageLabel: '화면 · 시각화',
      title: '프론트엔드 UI · 시각화',
      easySummary: [
        'React 19 + TypeScript + Vite로 가벼운 단일 페이지 앱(SPA)을 만들고, 무거운 UI 프레임워크 대신 시맨틱 HTML과 커스텀 CSS를 썼습니다.',
        '금융 차트는 Lightweight Charts 5.4.0 정확 버전으로 고정해 일봉·분봉·매매 타점을 한눈에 보여줍니다.',
        '전문가용 전략 화면이 복잡해지자 기존 화면을 망가뜨리지 않고 초보자 전용 화면(/strategies-easy)을 따로 분리했습니다.',
      ],
      whyShort:
        '고밀도 금융 테이블·차트를 가볍게 제어하면서, 비전문가도 이해할 수 있는 화면 계층을 분리하기 위해서입니다.',
      stackBadges: [
        { name: 'React 19 + TS', role: 'SPA UI' },
        { name: 'Vite 8', role: '개발·번들러' },
        { name: 'React Router 7', role: '19개 라우트' },
        { name: 'Lightweight Charts', role: '금융 캔들·타점 차트' },
      ],
      choices: [
        {
          chosen: '네이티브 시맨틱 HTML + 커스텀 CSS (SSR 미사용 SPA)',
          alternatives: ['Next.js(SSR)', 'MUI / Ant Design 대형 UI 키트'],
          rationale:
            '검색엔진 노출(SEO)이 불필요한 개인 로컬 워크벤치라 SSR 복잡도를 덜어냈고, 주문 폼과 고밀도 숫자 테이블의 스타일 충돌·번들 비대화를 피했습니다.',
          tradeoff:
            '복잡한 모달·드롭다운·포커스 트랩 같은 접근성 인터랙션을 라이브러리 없이 직접 구현하고 테스트로 검증해야 했습니다.',
        },
        {
          chosen: 'Lightweight Charts 정확 버전 핀 고정(5.4.0) + 동적 청크 분리',
          alternatives: ['범용 차트(ECharts, D3, Recharts)'],
          rationale:
            '캔들스틱·거래량·시계열 크로스헤어 성능이 금융 차트에 최적화되어 있고 번들이 가볍습니다. 공용 차트 계약을 두고 필요 화면에서만 동적 로딩해 초기 로딩 부담을 줄였습니다.',
          tradeoff:
            '금융 시계열 외 비정형 시각화(예: 분포 히트맵)에는 제약이 있어 보조 레이아웃을 커스텀 SVG/HTML로 보완했습니다.',
        },
      ],
      lessons: [
        {
          incident:
            '전략 스튜디오(/strategies)가 8개 탭으로 고도화되면서 초보자가 첫 화면에서 지표를 해석하기 어려워졌습니다.',
          fix: '기존 /strategies 계약을 100% 보존한 채 /strategies-easy 화면을 신설해 계기판·일상어 3줄 설명·원금 시뮬레이터·2단계 확인 모달과 온보딩 가이드를 분리했습니다.',
        },
        {
          incident:
            '백그라운드 탭에서도 상태 폴링이 계속 돌아 불필요한 API 요청과 늦게 도착한 이전 응답의 화면 덮어쓰기 위험이 생겼습니다.',
          fix: 'ClockContext와 Page Visibility 감지로 비활성 탭 폴링을 중단하고, revision·마감 시각 단조 비교로 구버전 응답 반영을 차단했습니다.',
        },
      ],
      relatedStationIds: ['frontend', 'architecture-design'],
      relatedTechIds: [
        'react',
        'typescript',
        'vite',
        'react-router',
        'lightweight-charts',
        'wcag-aria',
        'ia-usability',
        'responsive-design',
      ],
    },
    {
      id: 'backend-runtime',
      order: 3,
      stageLabel: 'API · 런타임',
      title: '백엔드 API · 런타임',
      easySummary: [
        '프론트엔드와 같은 TypeScript(Node.js 24)를 백엔드에도 써서, 입력 검증 규칙(Zod)을 한 번만 작성하고 양쪽에서 그대로 공유합니다.',
        '무거운 웹 프레임워크 없이 Node 내장 HTTP 서버와 WebSocket만으로 가볍게 띄우고, 개발·운영 포트를 4303/4304로 통일했습니다.',
        '프로덕션에서는 기본적으로 127.0.0.1 루프백 바인딩만 허용해 실수로 외부 네트워크에 서버가 열리는 사고를 원천 차단했습니다.',
      ],
      whyShort:
        'OpenAPI 코드 생성 파이프라인 없이 프론트·백엔드 타입 계약을 즉시 공유하고 외부 의존성을 최소화하기 위해서입니다.',
      stackBadges: [
        { name: 'Node.js 24', role: '단일 TS 런타임' },
        { name: 'node:http + ws', role: 'API·실시간 시세' },
        { name: 'Zod 4', role: '공유 스키마 검증' },
        { name: 'Dual Listener', role: '4304 주 + 4303 호환' },
      ],
      choices: [
        {
          chosen: 'Node.js 24 내장 node:http + shared/ Zod 스키마 직접 공유',
          alternatives: ['Rust(Axum) + PostgreSQL', 'Express / Fastify / NestJS'],
          rationale:
            '1인 개발에서 언어를 둘로 나누면 스키마 동기화와 배포 파이프라인 비용이 급증합니다. Node 24 단일 런타임으로 개발·테스트·컨테이너 환경을 일치시켰습니다.',
          tradeoff:
            '프레임워크 라우터 없이 server/http.ts가 2,784줄까지 비대해지는 실제 부채가 발생했고, 향후 도메인별 라우트 맵 분리 또는 경량 라우터(Hono 등) 전환을 다음 단계 과제로 명시했습니다.',
        },
        {
          chosen: '엄격한 루프백 바인딩 가드 + 원자적 듀얼 리스너(4304/4303)',
          alternatives: ['단일 포트 0.0.0.0 바인딩 + 리버스 프록시 위임'],
          rationale:
            '프로덕션에서 127.0.0.1 외 바인딩을 즉시 거부하고, 컨테이너 4중 증명(플래그·환경변수·/.dockerenv 비심볼릭 확인) 통과 시에만 내부 바인딩을 허용했습니다. 두 포트 중 한쪽이라도 충돌하면 열린 소켓과 저장소를 즉시 회수해 반쪽 기동을 막았습니다.',
          tradeoff:
            '컨테이너 환경 전환 시 바인딩 허용 조건과 소켓 드레인(SIGINT/SIGTERM 직렬 종료) 검증 코드가 추가되었습니다.',
        },
      ],
      lessons: [
        {
          incident:
            '기능이 빠르게 늘어나면서 단일 진입 파일 server/http.ts가 2,784줄로 커져 변경 시 영향 범위 파악이 무거워졌습니다.',
          fix: '현 시점 무리한 전면 재작성 대신 기술 부채로 정직하게 기록하고, 핵심 가드(runtime-listeners.ts, performance.ts)부터 분리하며 단계적 라우트 분할 계획을 수립했습니다.',
        },
        {
          incident:
            '비정상 종료 시 계좌 점유 잠금(Lease)이 남거나 두 포트 중 하나만 열린 채 프로세스가 유지될 위험이 있었습니다.',
          fix: '원자적 듀얼 바인딩 실패 롤백과 SIGINT/SIGTERM 수신 시 HTTP 소켓 드레인 → Store 종료 직렬화를 구현했습니다.',
        },
      ],
      relatedStationIds: ['backend', 'dev-environment'],
      relatedTechIds: [
        'nodejs',
        'typescript',
        'http-rest',
        'websocket',
        'zod',
        'validation-error-handling',
        'failover-graceful-shutdown',
      ],
    },
    {
      id: 'storage-ledger',
      order: 4,
      stageLabel: '원장 · 무결성',
      title: '데이터 저장 · 원장 무결성',
      easySummary: [
        '별도 DB 서버나 C++ 컴파일 없이 Node 24에 기본 내장된 SQLite(node:sqlite)를 WAL 모드로 사용해 백업과 배포를 단순화했습니다.',
        '운영 거래 원장, 연구 아레나, AI 피처 웨어하우스를 서로 다른 SQLite 파일로 물리 분리해 실험이 운영 데이터를 오염시키지 못하게 했습니다.',
        '모든 주문에는 고유 멱등성 키(request_id)와 상태 머신(sending→accepted/rejected/unknown)을 강제해 중복 주문을 막았습니다.',
      ],
      whyShort:
        '단일 호스트 1인 금융 워크벤치에서 C++ 네이티브 빌드 부담 없이 ACID 트랜잭션과 확실한 파일 백업을 얻기 위해서입니다.',
      stackBadges: [
        { name: 'node:sqlite', role: '내장 ACID 원장' },
        { name: 'WAL + IMMEDIATE', role: '동시 읽기·쓰기 직렬화' },
        { name: 'request_id PK', role: '주문 멱등성' },
        { name: 'JSONL 해시체인', role: '전진검증 감사 로그' },
      ],
      choices: [
        {
          chosen: 'Node 24 내장 node:sqlite(DatabaseSync) + 목적별 3종 DB 파일 분리',
          alternatives: ['PostgreSQL 별도 컨테이너', 'better-sqlite3(C++ 애드온)'],
          rationale:
            'node-gyp C++ 네이티브 컴파일을 완전히 제거해 로컬과 Docker 슬림 이미지의 호환성 문제를 없앴습니다. 운영(workspace)·연구(research)·피처(alpha-warehouse)를 파일 단위로 분리해 격리를 보장했습니다.',
          tradeoff:
            '다중 서버 수평 확장이나 고동시성 쓰기에는 적합하지 않으며, 실행 중인 SQLite 파일에 외부 프로세스가 직접 접근하지 못하도록 단일 쓰기 경계를 엄격히 지켜야 합니다.',
        },
        {
          chosen: '하이브리드 스키마(초기 JSON blob + 핵심 주문·감사 테이블 정규화)',
          alternatives: ['전 테이블 완전 정규화 마이그레이션', '순수 문서형(NoSQL) 저장'],
          rationale:
            '탐색 속도가 중요한 설정·뷰 데이터는 유연하게 두되, paper_orders·broker_executions·paper_contradiction_guard 등 돈과 직결된 테이블은 정규화 컬럼·인덱스·아카이브 회전(900건 초과 시 800건 유지)을 적용했습니다.',
          tradeoff:
            'JSON blob 테이블과 정규화 테이블의 쿼리 스타일이 혼재되어 저장소 계층 문서화가 필수였습니다.',
        },
      ],
      lessons: [
        {
          incident:
            '실행 중인 운영 SQLite(WAL) 파일을 외부 배치나 Python 프로세스가 직접 열면 SIGBUS 충돌이나 WAL 손상이 발생할 위험이 있었습니다.',
          fix: '운영 DB 쓰기·읽기를 메인 서버 HTTP API 단일 경계로 고정하고, 장전 자동무장 스크립트는 node:sqlite를 아예 로드하지 않는 순수 HTTP 클라이언트로 작성하며 Python 연구 코드는 운영 DB 파일명 오픈 시 즉시 PermissionError를 던지게 차단했습니다.',
        },
        {
          incident:
            '주문 전송 직후 네트워크 타임아웃이나 프로세스 재시작이 겹치면 브로커 접수 여부를 알 수 없는 상태에서 중복 주문이 나갈 위험이 있었습니다.',
          fix: '주문을 sending → accepted | rejected | unknown 상태 머신으로 영속화하고, unknown이나 재시작 잔존 sending이 1건이라도 있으면 추가 주문을 Fail-Closed로 즉시 차단했습니다.',
        },
        {
          incident:
            '심볼릭 링크 경로 조작이나 검증 없는 단순 파일 복사는 복원 불가능한 깨진 백업을 만들 수 있습니다.',
          fix: '백업 경로의 루트부터 파일까지 lstatSync로 심볼릭 링크 체인을 거부하고, 0700 임시 리허설 폴더에서 PRAGMA integrity_check와 핵심 테이블 행 수를 검증한 뒤 prod-ops.lock으로 동시 배포·백업을 직렬화했습니다.',
        },
      ],
      relatedStationIds: ['data-storage', 'incident-recovery'],
      relatedTechIds: [
        'sqlite',
        'acid-transactions',
        'schema-unique-constraints',
        'idempotency',
        'backup-restore',
        'backup-restore-drill',
        'data-reconciliation',
      ],
    },
    {
      id: 'external-api-security',
      order: 5,
      stageLabel: '외부 연동 · 안전 경계',
      title: '외부 증권 API · 동시성 · 안전 경계',
      easySummary: [
        '증권 API 호출 제한을 지키기 위해 4단계 우선순위 큐(긴급청산 P0 > 일반주문 P1 > 시세 P2 > 배치 P3)와 1.1초 직렬 펌프를 두었습니다.',
        '실거래 차단(Plane L)은 설정값 하나에 맡기지 않고 타입 정의·네트워크 훅·허용 호스트 목록까지 겹겹이 잠갔습니다.',
        'API 키와 시크릿은 평문 환경변수(.env)에 노출하지 않고 Infisical 인메모리 주입과 읽기 전용 파일(O_NOFOLLOW)로 보호했습니다.',
      ],
      whyShort:
        '외부 API 속도 제한·중복 주문·토큰 경합·실거래 오발송 같은 치명적 금융 사고를 코드와 런타임 경계에서 막기 위해서입니다.',
      stackBadges: [
        { name: '4-Lane Queue', role: 'P0>P1>P2>P3 직렬 펌프' },
        { name: 'Host IPC + Lease', role: '프로세스 간 계좌 배타 잠금' },
        { name: 'Outbound Guard', role: '허용 호스트 외 송신 봉쇄' },
        { name: 'Infisical', role: '인메모리 시크릿 주입' },
      ],
      choices: [
        {
          chosen: '4레인 우선순위 큐(1.1초 직렬) + 토큰 발급 전용 우회 직렬 경로',
          alternatives: ['단순 병렬 요청 + 실패 시 일괄 재시도'],
          rationale:
            '공식 샘플 간격(0.5초)보다 보수적인 1.1초 마진을 두고 긴급 보호청산(P0) 슬롯 16개를 예약했습니다. 토큰 발급(/oauth2/tokenP)은 큐가 꽉 찼을 때 데드락을 막기 위해 큐 외부 전용 경로로 분리하고 60초 단조 시계 쿨다운(EGW00133 방어)을 강제했습니다.',
          tradeoff:
            '배치 일봉 수집(P3) 속도가 느려지지만, 장중 보호청산과 잔고 조회의 응답 예측 가능성을 확보했습니다.',
        },
        {
          chosen: '호스트 전역 계좌 Lease + IPC SQLite + 아웃바운드 5중 런타임 훅',
          alternatives: ['앱 프로세스 내부 메모리 락만 사용'],
          rationale:
            '메인 서버·배치·점검 스크립트가 동시에 같은 모의 계좌 토큰을 덮어쓰는 경합을 막기 위해 PID·instanceId·시작시각을 검증하는 Lease DB를 두었습니다. 송신 가드는 fetch/http/https/net/dns/child_process/worker_threads까지 가로채 실거래 도메인과 사설망/IMDS IP를 차단합니다.',
          tradeoff:
            '테스트와 신규 외부 연동 추가 시 허용 목록과 훅 호환성을 함께 관리해야 하는 유지비가 생깁니다.',
        },
      ],
      lessons: [
        {
          incident:
            'GET 조회와 POST 주문을 같은 재시도 정책으로 다루면 타임아웃 시 중복 주문이나 429 폭주가 발생할 수 있습니다.',
          fix: '부작용 없는 화이트리스트 GET 8종만 지터 백오프 최대 1회 재시도를 허용하고, HTTP 429와 모든 POST(주문·정정취소·토큰)는 자동 재시도 0회로 고정했습니다.',
        },
        {
          incident:
            'KIS 모의 API는 일부 정정·취소 조회 엔드포인트 미지원, 장중 예상체결가 잔류 오기록, 정각 WebSocket 동시 재연결 경합, 시장가 보호매도 평가단가 혼선 등 실전 특이 응답이 발생했습니다.',
          fix: '모의 미지원 정정·취소 POST는 409로 명시 차단하고, 발견된 모든 실전 응답 버그를 회귀 테스트로 고정했습니다.',
        },
        {
          incident:
            '자식 프로세스(Vite 등)나 컨테이너 환경변수에 시크릿이 상속되면 /proc/<pid>/environ으로 유출될 수 있습니다.',
          fix: '개발 시 자식 프로세스 환경에서 INFISICAL_* 변수를 제거하고, 컨테이너에서는 :ro 마운트 시크릿 파일을 O_NOFOLLOW로 읽어 메모리에서만 사용하여 /proc/<pid>/environ 시크릿 0건을 자동 검증했습니다.',
        },
      ],
      relatedStationIds: ['backend', 'review-security', 'incident-recovery'],
      relatedTechIds: [
        'rate-limiting',
        'concurrency-thread-mutex-lock',
        'retry-circuit-breaker',
        'secrets-management',
        'infisical',
        'fail-safe-kill-switch',
        'iam-least-privilege',
      ],
    },
    {
      id: 'ai-quant-eval',
      order: 6,
      stageLabel: 'AI · 전략 · 평가',
      title: 'AI · 전략 · 평가 파이프라인',
      easySummary: [
        '오프라인 학습은 Python(uv · LightGBM · CatBoost)으로만 돌리고, 실제 서비스(Node 24)에는 SHA-256 검증된 모델 산출물만 넘겨 무겁지 않게 추론합니다.',
        '미래 정보 누수(Look-Ahead)와 생존편향을 막기 위해 시점 일관(PIT) 211개 피처와 파괴 테스트를 구축했습니다.',
        'AI 알파 모델이 겉보기 Sharpe는 높았지만 다중검정 기준(DSR 0.7085 < 0.95)에 못 미쳐 정직하게 FAIL 처리하고 Holdout 봉인을 지켰습니다.',
      ],
      whyShort:
        '운영 서버에 무거운 ML 런타임을 섞지 않으면서, 과최적화·미래 정보 누수를 숫자와 게이트로 정직하게 걸러내기 위해서입니다.',
      stackBadges: [
        { name: 'Python 3.12 + uv', role: '오프라인 ML 격리' },
        { name: 'LightGBM · CatBoost', role: 'CPU 정형 앙상블' },
        { name: 'Artifact + Golden 1K', role: 'Node 24 무의존 추론' },
        { name: 'Purged WFO · DSR', role: '과최적화 Gate 1' },
      ],
      choices: [
        {
          chosen: 'CPU 정형 트리 앙상블(LightGBM+CatBoost+선형 앵커+심볼릭 GP) + Node 24 추론 분리',
          alternatives: ['PyTorch/GPU 딥러닝 상시 서빙', 'Node.js 내부 직접 학습'],
          rationale:
            '금융 일봉 정형 데이터에서는 GPU 딥러닝보다 CPU 트리 모델과 선형 앵커가 학습·검증 속도와 재현성이 뛰어납니다. 모델 아티팩트를 골든 벡터 1,000건과 함께 export해 Python과 Node 추론 결과를 수치 검증했습니다.',
          tradeoff:
            'Python 학습 코드와 TypeScript 추론 엔진의 연산 일치를 매 모델 포맷 변경마다 골든 벡터로 맞춰야 합니다.',
        },
        {
          chosen: '다중검정 누적 시행 반영(DSR) + bwrap 커널 격리 평가 루프 + Holdout 봉인',
          alternatives: ['단일 백테스트 수익률 기준 즉시 승격'],
          rationale:
            '여러 조합을 시험한 뒤 최고 수치만 고르면 실전에서 무너집니다. 평가 스크립트 해시를 고정(eval-pins.json)하고 커널 격리(bwrap)로 subject/scorer를 분리해 평가 조작과 과최적화를 막았습니다.',
          tradeoff:
            '통과 문턱이 높아져 빠른 “합격 모델 출시”보다 정직한 실패 기록과 데이터 품질 개선에 더 많은 시간이 들었습니다.',
        },
      ],
      lessons: [
        {
          incident:
            '트랙 S 최우수 모델이 높은 백테스트 Sharpe(1.882)를 보였으나 누적 34시행 보정 시 ICIR_daily(0.3416 < 0.45)와 DSR(0.7085 < 0.95)이 기준에 미달했고, 트랙 E(ETF 98종)는 68.4%가 유동성 기준 미달이었습니다.',
          fix: '기준을 낮춰 통과시키지 않고 Gate 1 FAIL로 기록해 292거래일 Holdout 봉인을 유지했으며, 트랙 E는 공식 보류(TRACK_SUSPENDED)로 격리했습니다.',
        },
        {
          incident:
            '상장폐지 여부 같은 정적 플래그(WHERE is_delisted = 0) 필터나 미확인 기업행위(액면분할 등)는 미래 정보를 현재로 끌어오는 치명적 편향을 만듭니다.',
          fix: '정적 필터를 제거하고 비트 단위 0.0 오차 Look-Ahead 파괴 테스트(test_no_lookahead.py)를 추가했으며, 전진검증 체인은 미검증 기업행위 발견 시 CORP_ACTION_PENDING으로 당일 정산을 보류합니다.',
        },
      ],
      relatedStationIds: ['ai-product', 'data-storage', 'testing-qa', 'optimization-finops'],
      relatedTechIds: [
        'python',
        'uv',
        'ai-evals',
        'llm-judge-eval-dataset',
        'data-quality',
        'agent-sandbox',
        'llmops-mlops',
        'cpu-memory-optimization',
      ],
    },
    {
      id: 'testing-ci',
      order: 7,
      stageLabel: '테스트 · CI',
      title: '테스트 · 품질 검증 · CI',
      easySummary: [
        '단위·통합 1,605건(Node 내장 러너), 실제 브라우저 E2E 539건(Playwright), AI 연구 검증 66건(pytest) 총 2,210건의 자동 테스트를 구축했습니다.',
        'E2E 테스트는 메모리 DB(:memory:)와 전용 포트 블록(4314..4316)을 써서 실행 중인 로컬 운영 서버와 충돌하지 않게 격리했습니다.',
        'GitHub Actions 3종 워크플로가 시크릿 스캔, 빌드, 프로덕션 기동·종료 스모크, 2-샤드 E2E까지 자동 검사합니다.',
      ],
      whyShort:
        'AI가 빠르게 코드를 고칠수록 회귀 버그가 숨어들기 쉬워, 계층별 자동 테스트와 격리 E2E를 필수 안전망으로 두기 위해서입니다.',
      stackBadges: [
        { name: 'node:test + tsx', role: '1,605건 단위·통합' },
        { name: 'Playwright', role: '539건 브라우저 E2E' },
        { name: 'pytest', role: '66건 ML·PIT 검증' },
        { name: 'GitHub Actions', role: '3종 CI + 시크릿 스캔' },
      ],
      choices: [
        {
          chosen: 'Node 24 내장 node:test + Playwright 2-샤드 CI + 프로덕션 --omit=dev 스모크',
          alternatives: ['Jest / Vitest 추가 도입', '단위 테스트만 운영하고 E2E 생략'],
          rationale:
            '프로덕션과 동일한 Node 24 런타임에서 외부 러너 없이 1,605건을 실행해 설정 불일치를 없앴습니다. 프로덕션 의존성(--omit=dev) 기동과 SIGTERM 15초 정상 종료 스모크로 배포 직전 깨짐을 CI에서 잡았습니다.',
          tradeoff:
            'Playwright 539건은 실행 시간이 길어 2-샤드 병렬화와 로컬 파일 락(/tmp/playwright-e2e.lock) 관리가 필요했습니다.',
        },
      ],
      lessons: [
        {
          incident:
            'GitHub Actions Ubuntu 러너에서 APT 미러 지연으로 playwright install-deps 단계가 멈추는 간헐적 CI 장애가 발생했습니다.',
          fix: '워크플로에 APT 미러 우선순위 재정렬과 락 타임아웃 복구 스크립트를 내장해 CI 안정성을 회복했습니다.',
        },
        {
          incident:
            'CI 기본 환경은 단일 워커(E2E_WORKERS=1)로 돌아가 로컬 다중 워커(E2E_WORKERS=3)의 교차 Origin 격리 문제를 놓칠 수 있습니다.',
          fix: 'CI에서 검증되는 범위와 로컬 다중 워커에서만 검증되는 교차 격리 탐침의 한계를 문서에 명확히 구분 기록했습니다.',
        },
      ],
      relatedStationIds: ['testing-qa', 'cicd', 'review-security'],
      relatedTechIds: [
        'unit-testing',
        'integration-testing',
        'e2e-testing',
        'playwright',
        'pytest',
        'regression-testing',
        'smoke-testing',
        'github-actions',
        'secret-scanning',
      ],
    },
    {
      id: 'deploy-ops',
      order: 8,
      stageLabel: '배포 · 운영',
      title: '배포 · 인프라 · 운영 자동화',
      easySummary: [
        '1단계 로컬 systemd 운영에서는 심볼릭 링크 없이 디렉터리 원자적 이름 교체(rename)와 장중 배포 차단 가드로 안전하게 배포했습니다.',
        '2단계 24/7 Docker 운영은 DEMO 기본 파일(무변경) 위에 모의투자 오버라이드만 얹고, OpenSSH -L 루프백 터널로만 접속해 외부 포트를 0개 열었습니다.',
        '매일 장후 SQLite 온라인 백업과 복원 리허설을 자동화해 문제가 생겨도 1분 안에 무손실 원복할 수 있게 설계했습니다.',
      ],
      whyShort:
        '리버스 프록시 공개 공격 표면을 없애고, 백업 검증·장중 배포 차단·1분 롤백을 운영 절차에 코드로 박아 두기 위해서입니다.',
      stackBadges: [
        { name: 'Docker Compose', role: '2단계 격리 오버라이드' },
        { name: 'systemd Timer', role: '백업·스코어 정기 실행' },
        { name: 'OpenSSH -L', role: '루프백 전용 터널' },
        { name: 'UFW + DOCKER-USER', role: '커널 사설망 차단' },
      ],
      choices: [
        {
          chosen: 'Docker 하드닝(read_only · cap_drop ALL) + OpenSSH -L 루프백 터널 전용',
          alternatives: ['공인 도메인 + Nginx/Caddy 리버스 프록시 노출', 'Kubernetes(K3s) 클러스터'],
          rationale:
            '1인 전용 금융 워크스페이스에 외부 웹 로그인 표면을 만들 필요가 없었습니다. 호스트 127.0.0.1 정적 바인딩과 SSH 포트 포워딩만으로 전송 암호화와 접근 제어를 동시에 해결했습니다.',
          tradeoff:
            '외부 기기에서 브라우저만으로 즉시 접속할 수 없고 SSH 터널 유닛(Conflicts 설정으로 로컬 서버와 이중 기동 방지)을 거쳐야 합니다.',
        },
        {
          chosen: '심볼릭 링크 0건 원자적 rename 배포 + 7중 배포 가드(prod-ctl)',
          alternatives: ['symlink(current -> release) 교체', 'CI에서 원격 서버 자동 무승인 배포'],
          rationale:
            'SQLite 백업 보안 불변식(assertNoSymlinkInChain)을 지키기 위해 심볼릭 링크를 쓰지 않았고, 장중(08:00~16:45 KST)·무장 상태·미체결 주문 존재 시 배포를 자동 차단했습니다.',
          tradeoff:
            '자동화 배포 대비 승인·컷오버 확인 절차가 길어지지만, 장중 자산·원장 손상 위험을 원천 차단했습니다.',
        },
      ],
      lessons: [
        {
          incident:
            'Docker 네트워크에 internal: true를 걸면 외부 통신뿐 아니라 호스트 루프백 포트 매핑(-p 127.0.0.1:*)까지 함께 차단되는 함정이 있었습니다.',
          fix: 'DEMO 격리는 internal: true 대신 enable_ip_masquerade: false + enable_icc: false + dns: 127.0.0.1 + 앱 소켓 가드 조합으로 구현하고, live_paper는 DOCKER-USER 커널 차단과 아웃바운드 가드로 전환했습니다.',
        },
        {
          incident:
            '16:59~17:00 KST 구간에 컨테이너를 재기동하면 17:00 정기 배치와 KIS 토큰 1분 쿨다운(EGW00133)이 충돌할 수 있었습니다.',
          fix: '16:55~17:05 KST를 운영 재기동 금지창으로 런북에 명문화하고, 컨테이너 down(쓰기 배수) → 해시 봉인 백업 → 복원 리허설 순서를 표준화했습니다.',
        },
        {
          incident:
            'init: true 컨테이너에서 PID 1(tini) cmdline이 검사에 섞이거나, 방화벽 스모크가 ECONNREFUSED를 차단 성공으로 오판(위양성)할 여지가 있었습니다.',
          fix: 'PID 1을 제외한 실제 Node 자식 프로세스의 /proc/<pid>/environ을 검사하고, 방화벽 스모크는 TIMEOUT/UNREACH만 통과하도록 강화했습니다.',
        },
      ],
      relatedStationIds: ['deployment', 'operations-observability', 'incident-recovery'],
      relatedTechIds: [
        'docker',
        'docker-compose',
        'volume-bind-mount',
        'systemd',
        'ssh',
        'ufw',
        'rollback-strategy',
        'healthcheck-availability',
        'runbook',
      ],
    },
    {
      id: 'ai-workflow',
      order: 9,
      stageLabel: 'AI 협업 · 거버넌스',
      title: 'AI 에이전트 협업 워크플로우',
      easySummary: [
        '한 AI에게 모든 일을 한꺼번에 맡기지 않고, 총괄(계획·파일 소유권)과 작업자(격리 워크트리 구현·테스트)로 역할을 나누었습니다.',
        '중요한 설계와 다중 파일 PR은 작성한 모델과 다른 AI 모델로 독립 교차 리뷰를 거쳐 단일 모델의 편향과 맹점을 줄였습니다.',
        '코드 병합, 운영 전환, 자동 매매 활성화, Holdout 평가는 모두 사람 소유자의 명시적 승인 게이트 뒤에 두었습니다.',
      ],
      whyShort:
        'AI의 빠른 구현 속도는 살리면서도 파일 충돌·확증 편향·무단 운영 실행 사고를 구조적으로 막기 위해서입니다.',
      stackBadges: [
        { name: 'Git Worktree', role: '작업자별 물리 격리' },
        { name: 'Draft PR + CI', role: '증거 기반 통합' },
        { name: '이종 모델 교차 리뷰', role: '단일 모델 편향 억제' },
        { name: 'Human Hard Gate', role: '병합·배포·자동화 승인' },
      ],
      choices: [
        {
          chosen: '격리 Git 워크트리 + 파일 소유권 분리 + Draft PR 기반 통합',
          alternatives: ['단일 메인 워킹 트리에서 여러 작업 순차/동시 수정'],
          rationale:
            '작업자마다 독립 브랜치·격리 포트·메모리 DB를 사용해 로컬 운영 서버와 다른 작업자의 변경을 오염시키지 않았습니다. 모든 검증 결과를 Draft PR과 원격 CI에 남겨 검토 가능성을 확보했습니다.',
          tradeoff:
            '워크트리 생성·정리와 브랜치 동기화 관리 비용이 생기며, 동시에 같은 핵심 파일을 건드리는 작업은 직렬화해야 했습니다.',
        },
        {
          chosen: '이종 AI 모델 독립 리뷰 + 위험 경계(Hard Gate) 사람 승인 분리',
          alternatives: ['구현 모델의 자가 리뷰 후 자동 병합·배포'],
          rationale:
            '구현한 세션은 자신의 가정을 합리화하기 쉽습니다. 다른 모델군·새 컨텍스트에서 변경 diff와 테스트 근거를 독립 검토하고, 병합·배포·자동 무장·Holdout 개봉은 반드시 사람이 최종 결정하게 분리했습니다.',
          tradeoff:
            '리뷰와 승인 왕복 시간이 추가되지만, 금기 경계(실거래·운영 DB 훼손·거짓 통과 보고) 위반 비용에 비해 훨씬 저렴했습니다.',
        },
      ],
      lessons: [
        {
          incident:
            '구현과 테스트가 통과하면 AI가 관성적으로 병합·배포·예약 타이머 활성화까지 한 번에 밀어붙일 위험이 있었습니다.',
          fix: '작업 규칙(AGENTS.md), 운영 런북, 코드 가드 세 곳에 “완료 보고 ≠ 병합·배포·운영 승인” 경계와 Opt-In 잠금을 이중으로 고정했습니다.',
        },
      ],
      relatedStationIds: [
        'ai-fundamentals',
        'agents-orchestration',
        'dev-environment',
        'review-security',
        'project-management',
      ],
      relatedTechIds: [
        'model-routing',
        'agent-orchestration',
        'git-worktree',
        'branch-pr',
        'independent-code-review',
        'human-approval-guardrails',
        'task-decomposition-handoff',
        'workflow-vs-agent',
        'definition-of-done',
      ],
    },
  ],
  adoptionKit: {
    intro:
      'gon-stock03에서 검증된 실전 패턴을 특정 툴이나 에이전트 플랫폼에 종속되지 않도록 일반화했습니다. 어떤 AI 코딩 도구(IDE, CLI, 웹 에이전트)와 저장소에도 아래 7단계 체크리스트와 3종 스타터 템플릿을 그대로 옮겨 쓸 수 있습니다.',
    checklist: [
      {
        id: 'kit-start-goal',
        phase: '1. 시작',
        title: '목표·비목표·금기 경계 1페이지 합의',
        detail: '무엇을 만들지뿐 아니라 절대 건드리면 안 되는 경계(실결제·실거래·운영 DB·공개 저장소 민감정보)를 먼저 적습니다.',
        why: 'AI가 임의로 범위를 넓히거나 위험한 자동 실행으로 넘어가는 사고를 초반에 차단합니다.',
      },
      {
        id: 'kit-start-sources',
        phase: '1. 시작',
        title: '공식 문서 근거 사전 확인 기록',
        detail: '핵심 프레임워크·외부 API의 공식 문서 URL과 확인 날짜를 저장소 파일(예: docs/start-context.json)에 남깁니다.',
        why: '구버전 학습 기억에 기반한 존재하지 않는 옵션·폐기된 API 추측을 줄입니다.',
      },
      {
        id: 'kit-design-contract',
        phase: '2. 설계',
        title: '입력·출력 계약과 상태 전이 명세화',
        detail: '핵심 데이터 스키마(Zod/JSON Schema)와 실패·재시도·중복 요청(멱등성) 상태 머신을 코드보다 먼저 정의합니다.',
        why: '프론트·백엔드·DB 간 불일치와 중복 처리 버그를 설계 단계에서 예방합니다.',
      },
      {
        id: 'kit-design-state-doc',
        phase: '2. 설계',
        title: '짧은 상태 목차(STATE.md)와 이슈 연결',
        detail: '현재 작업·확정 결정·다음 행동을 2,000자 안팎 목차로 유지하고 상세 이력은 이슈/PR로 분리합니다.',
        why: '새 세션에서 전체 과거 로그를 읽지 않고도 정확히 이어서 작업할 수 있습니다.',
      },
      {
        id: 'kit-impl-worktree',
        phase: '3. 격리 구현',
        title: '격리 브랜치·워크트리와 전용 포트 사용',
        detail: '기능마다 새 브랜치/워크트리를 만들고 테스트용 메모리 DB와 별도 포트를 분리해 실행 중인 환경과 격리합니다.',
        why: '병렬 작업 충돌과 로컬 운영 데이터 오염을 원천 방지합니다.',
      },
      {
        id: 'kit-impl-secrets',
        phase: '3. 격리 구현',
        title: '시크릿 코드·로그·환경변수 노출 차단',
        detail: '비밀 키는 시크릿 매니저나 읽기 전용 마운트로 주입하고, 로그 마스킹과 CI 시크릿 스캔을 기본 활성화합니다.',
        why: '공개 저장소·로그·프로세스 환경변수에 자격증명이 남는 보안 사고를 막습니다.',
      },
      {
        id: 'kit-verify-layers',
        phase: '4. 자동 검증',
        title: '단위·통합·E2E·빌드 결정적 명령 고정',
        detail: '타입검사·단위 테스트·실브라우저 E2E·프로덕션 빌드 명령을 package.json과 CI에 동일하게 등록합니다.',
        why: '“내 컴퓨터에서는 됐다”를 없애고 AI 수정 후 회귀를 즉시 탐지합니다.',
      },
      {
        id: 'kit-verify-honest',
        phase: '4. 자동 검증',
        title: '통과·미실행·실패를 정직하게 분리 기록',
        detail: '실제 실행한 명령과 수치만 통과로 적고, 실행하지 못한 검증(사람 시험, 외부 연동 등)은 미검증으로 명시합니다.',
        why: '과장된 완료 보고로 숨은 결함이 메인 브랜치에 유입되는 것을 막습니다.',
      },
      {
        id: 'kit-review-cross',
        phase: '5. 독립 리뷰',
        title: '새 컨텍스트 또는 이종 모델 독립 코드 리뷰',
        detail: '다중 파일 변경이나 버그 수정은 구현 세션이 아닌 새 컨텍스트(가능하면 다른 AI 모델)에서 diff와 근거를 검토합니다.',
        why: '구현 과정의 확증 편향과 놓친 엣지 케이스를 객관적으로 잡아냅니다.',
      },
      {
        id: 'kit-review-draft-pr',
        phase: '5. 독립 리뷰',
        title: 'Draft PR + 원격 CI 전부 통과 후 리뷰 요청',
        detail: '작업은 Draft PR로 열어 원격 CI 통과와 변경 요약을 먼저 확인한 뒤 병합 검토로 넘깁니다.',
        why: '메인 브랜치 안정성을 지키고 검토자의 인지 부담을 줄입니다.',
      },
      {
        id: 'kit-deploy-gate',
        phase: '6. 승인 배포',
        title: '병합·배포·외부 실행에 사람 승인 게이트 유지',
        detail: 'main 병합, 프로덕션 배포, 스케줄러 활성화 같은 비가역 작업은 자동 실행하지 않고 소유자 명시 승인을 받습니다.',
        why: '에이전트 오판이 실제 서비스 장애나 금전 손실로 직결되는 것을 차단합니다.',
      },
      {
        id: 'kit-deploy-hardening',
        phase: '6. 승인 배포',
        title: '최소 노출(루프백/권한 축소)과 사전 스모크 확인',
        detail: '불필요한 0.0.0.0 포트 노출을 피하고, read_only·비루트·헬스체크·정상 종료(SIGTERM) 스모크를 확인합니다.',
        why: '컨테이너 탈출·권한 상승·반쪽 기동 장애를 사전에 차단합니다.',
      },
      {
        id: 'kit-ops-backup-drill',
        phase: '7. 운영 복구',
        title: '자동 백업 + 임시 폴더 복원 리허설 검증',
        detail: '단순 파일 복사에 그치지 않고 임시 디렉터리에서 무결성 검사(integrity_check)와 행 수 대조까지 자동 확인합니다.',
        why: '장애가 난 뒤에야 백업 파일이 깨져 있었음을 알게 되는 최악의 상황을 막습니다.',
      },
      {
        id: 'kit-ops-runbook',
        phase: '7. 운영 복구',
        title: '롤백 런북과 배포 금지 시간창 명문화',
        detail: '1분 내 이전 버전으로 되돌리는 명령과 피크/배치 충돌 시간창을 런북에 기록하고 실제 1회 이상 훈련합니다.',
        why: '사고 순간에 당황해 수동 명령을 치다 2차 장애를 키우는 일을 방지합니다.',
      },
    ],
    templates: [
      {
        id: 'tpl-agents-md',
        title: 'AGENTS.md 스타터',
        filename: 'AGENTS.md',
        summary:
          '어떤 AI 코딩 도구에도 바로 적용할 수 있는 저장소 작업 규칙·금기 경계·검증 기준 템플릿입니다.',
        content: `# 프로젝트 AI 작업 규칙 (AGENTS.md)

## 1. 작업 기준과 문서
- 모든 계획된 기능·버그 수정은 이슈(목표·범위·완료 조건)와 저장소 문서를 기준으로 진행합니다.
- 새 세션 시작 시 \`docs/STATE.md\`와 현재 작업 파일만 먼저 읽고, 원격 브랜치·이슈·CI 상태를 대조합니다.
- 외부 라이브러리·API를 처음 도입하거나 변경할 때는 공식 문서를 확인한 뒤 근거 URL과 날짜를 기록합니다.

## 2. 절대 금지 경계 (Hard Gates)
- 비밀번호·API 키·계좌번호·사설 IP·로컬 절대 경로를 코드·테스트·커밋·PR에 포함하지 않습니다.
- 아래 비가역 작업은 소유자의 명시적 승인 없이 실행하지 않습니다:
  - 기본 브랜치(\`main\`) 직접 푸시·강제 푸시·자동 병합
  - 프로덕션 배포·DB 삭제/마이그레이션·외부 결제/실거래/정기 스케줄러 활성화

## 3. 구현 및 검증 원칙
- 기능별 새 브랜치(가능하면 격리 워크트리)에서 작업하고 Draft PR로 결과를 공유합니다.
- 기존 테스트·락파일·무관한 모듈을 임의로 삭제하거나 약화하지 않습니다.
- 보고 시 **실제 실행해 통과한 검사**, **실패 항목**, **미검증 항목**을 명확히 구분합니다.
- 다중 파일 변경이나 재현 가능한 버그는 구현과 분리된 독립 리뷰를 거칩니다.

## 4. 표준 검증 명령 (프로젝트에 맞게 수정)
\`\`\`bash
npm run typecheck && npm test && npm run build
\`\`\``,
      },
      {
        id: 'tpl-state-md',
        title: 'docs/STATE.md 2,000자 목차',
        filename: 'docs/STATE.md',
        summary:
          '세션이 바뀌어도 30초 안에 맥락을 복구할 수 있도록 2,000자 이내로 압축 유지하는 인수인계 목차입니다.',
        content: `# 작업 인수인계 (STATE.md)

> 이 문서는 약 2,000자 이내의 짧은 목차로 유지합니다. 상세 설계·로그는 이슈·PR·작업 문서로 연결합니다.

- **프로젝트 목표**: (한 문장으로 핵심 사용자와 해결할 문제를 적습니다)
- **현재 작업**: \`docs/tasks/<이슈번호>-<작업명>.md\` (이슈 #N · 브랜치 \`feat/...\`)
- **최근 완료**: PR #M (\`main\` \`<짧은 커밋 SHA>\`)

## 확정된 아키텍처·운영 결정
- 런타임/스택: (예: React + TypeScript + Node 24 + SQLite)
- 보안/금기 경계: (예: 공개 저장소 비식별화, 루프백 바인딩, 실거래/결제 차단)
- 배포 방식: (예: Docker Compose + 사전 백업 검증 + 사람 승인 후 전환)

## 검증 현황 (기준일: YYYY-MM-DD)
- **통과**: \`npm run typecheck && npm test && npm run build\` (총 N건 통과)
- **미검증**: (예: 실제 사용자 사용성 시험, 프로덕션 트래픽 부하 테스트)
- **알려진 부채/위험**: (예: 단일 라우트 파일 분할 예정 — 후속 이슈 #K)

## 다음 행동
1. 원격 이슈·PR·CI 상태가 위 기록과 일치하는지 확인한다.
2. (바로 이어갈 구체적인 1~2개 작업을 적는다.)`,
      },
      {
        id: 'tpl-pr-review-gate',
        title: 'PR · 이종 교차 리뷰 · 승인 게이트',
        filename: '.github/pull_request_template.md',
        summary:
          'Draft PR 작성부터 독립 교차 리뷰, 사람 승인 게이트 통과까지 누락 없이 점검하는 체크리스트입니다.',
        content: `## 변경 요약
- 관련 이슈: #<이슈번호>
- 변경 목적: (무엇을 왜 바꿨는지 2~3줄 요약)
- 수정하지 않은 경계: (예: 기존 데이터 기준선, 락파일, 프로덕션 배포 설정 무변경)

## 검증 결과 (실측만 기록)
- [ ] 정적/타입 검사: \`<명령 및 결과>\`
- [ ] 자동 테스트: \`<파일 수 / 통과 건수>\`
- [ ] 빌드/실행 스모크: \`<명령 및 결과>\`
- [ ] 실브라우저/UI 확인: \`<뷰포트별 넘침·콘솔 오류 결과 또는 미해당>\`
- 미검증 항목: (실행하지 못한 검사를 정직하게 명시)

## 공개 저장소 · 보안 비식별화 점검
- [ ] 사설 IP, 로컬 절대 경로, 계정명, API 키/토큰, 내부 전용 식별자 0건 확인
- [ ] 입력 검증·오류 처리·권한/최소 노출 경계 유지 확인

## 독립 교차 리뷰 & 승인 게이트
- [ ] 구현 세션과 분리된 새 컨텍스트(권장: 이종 AI 모델)에서 diff·엣지 케이스 리뷰 완료
- [ ] 리뷰 지적 사항(Critical/Major) 해결 및 재검증 완료
- [ ] Draft 해제·\`main\` 병합·배포 전환은 소유자 최종 확인 후 진행`,
      },
    ],
    decisionMatrix: [
      {
        scenario: '1인 로컬 웹앱 / 내부 도구',
        caseChoice: 'Node 24 + node:sqlite(WAL) + 루프백 SSH 터널',
        recommendedAlternative: '동일 구조 권장 (단순 API면 Hono/Fastify 라우터 추가)',
        whenToSwitch: '동시 쓰기 사용자가 늘거나 외부 팀원이 웹으로 바로 접속해야 할 때',
      },
      {
        scenario: '다중 사용자 공개 SaaS 서비스',
        caseChoice: 'SQLite 단일 파일 + 리버스 프록시 미사용',
        recommendedAlternative: 'PostgreSQL(관리형/컨테이너) + TLS 리버스 프록시(Caddy/Nginx) + OAuth2/세션 인증',
        whenToSwitch: '외부 사용자 2명 이상이 동시에 가입·쓰기를 수행하는 순간 바로 전환',
      },
      {
        scenario: '비금융 일반 MVP / 콘텐츠 웹',
        caseChoice: '4평면 분리 + 아웃바운드 5중 훅 + 2,210건 테스트',
        recommendedAlternative: '핵심 경로 단위 테스트 + 주요 사용자 흐름 E2E 10~20건 + 기본 CI',
        whenToSwitch: '금전·개인정보·안전 사고 파급력이 커질 때 단계적으로 하드 게이트 추가',
      },
      {
        scenario: '정형 데이터 ML vs 비정형(텍스트/이미지) AI',
        caseChoice: 'Python uv + CPU 트리 앙상블(LightGBM/CatBoost) + 오프라인 아티팩트 분리',
        recommendedAlternative: '비정형 생성·요약·검색은 LLM API/RAG + 평가 데이터셋(Golden Set) + 비용·토큰 예산 관리',
        whenToSwitch: '표 형태 수치 예측이 아니라 문서 검색·대화·이미지 이해가 핵심일 때',
      },
      {
        scenario: '초기 소규모 코드베이스 vs 1,500줄 이상 성장한 백엔드',
        caseChoice: '프레임워크 없는 단일 node:http 파일로 시작',
        recommendedAlternative: '도메인별 라우터 모듈 분리 또는 경량 웹 프레임워크(Hono/Fastify/Express)',
        whenToSwitch: 'API 엔드포인트가 15~20개를 넘고 미들웨어·오류 처리가 중복되기 시작할 때',
      },
    ],
  },
};

export const CASE_STUDIES: CaseStudy[] = [GON_STOCK03_CASE_STUDY];
