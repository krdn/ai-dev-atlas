# AI Dev Atlas 학습 연구·설계 및 사용성 가설

## 1. 제품 지향점과 경계

- AI Dev Atlas는 실제 AGI를 자처하지 않는다. 대신 **목표 → 선행 지식 → 구현 단계 → 실패 원인 → 검증 증거**가 서로 연결된 한국어 인터랙티브 학습 지도로 소프트웨어 개발 전 생애주기(시작·조사·설계·개발·테스트·배포·운영·복구·최적화·AI 제품·프로젝트 관리)를 안내한다.
- 회원가입, 서버, 유료 AI API 키 없이 브라우저에서 즉시 동작하는 반응형 정적 웹 서비스이며, 저장소 루트 또는 하위 폴더 경로(`/ai-dev-atlas/` 등) 어디서나 상대 경로(`base: './'`)로 배포할 수 있다.
- 모든 시나리오 예시는 가상의 서비스(**동네 행사 신청 앱**)만 사용한다.

## 2. 문헌 근거 vs 미검증 사용성 가설

### 2.1 1차 문헌에서 직접 확인한 설계 근거

| 문헌 | 확인 방식 | 핵심 원칙 | AI Dev Atlas 적용 |
| --- | --- | --- | --- |
| Ben Shneiderman (1996), *The Eyes Have It* ([UMD DRUM](https://drum.lib.umd.edu/items/155a868e-fb83-4115-9899-9187ea8c0498)) | 원문 메타데이터·초록 직접 조회 (HTTP 200) | Overview first, zoom and filter, then details-on-demand | 첫 화면을 17분야 환승 노선도 개요로 고정하고, 상단 목표 전환·중요도 필터·검색으로 노선을 좁힌 뒤, 역을 클릭할 때만 상세 서랍을 열어 인지 과부하를 억제 |
| Nesbit & Adesope (2006), *Learning With Concept and Knowledge Maps* ([SAGE DOI](https://journals.sagepub.com/doi/10.3102/00346543076003413)) | SAGE 페이지 자동 조회 403 확인, 학술 메타분석 요약 교차 확인 | 노드-링크 개념 지도는 선형 텍스트 대비 성취·기억 유지에 긍정 효과, 능동적 탐색·조작이 수동 열람보다 효과적 | 단순 읽기 체크리스트 대신 목표별 정방향/역방향 경로 전환, 선행·후속 역 이동, 각 역 내 1문항 자가 실습과 진척 기록을 결합 |
| IES WWC Practice Guide 1 (Pashler et al., 2007), *Organizing Instruction and Study to Improve Student Learning* ([IES WWC](https://ies.ed.gov/ncee/wwc/PracticeGuide/1)) | 원문 페이지 직접 조회 (HTTP 200) | 도해+설명 통합, 구체 예시와 추상 원리 연결, 풀이 예제와 스스로 풀기 교차, 저부담 퀴즈로 회상 촉진 | 모든 역에 한 문장 쉬운 개념 + 가상 동네 행사 신청 앱 구체 사례 + 사람 판단/AI 위임 경계 + 즉시 오답 피드백 실습과 성공 증거를 인접 배치 |
| W3C WAI Complex Images ([W3C WAI](https://www.w3.org/WAI/tutorials/images/complex/)) | 원문 튜토리얼 직접 조회 (HTTP 200) | 복합 다이어그램은 짧은 대체 텍스트 외에 구조화된 텍스트 동등 정보 제공 필수 | SVG 환승 노선도와 동등한 키보드 탐색 가능 경로·분야·기술 목록 뷰와 `<figure>`/`aria-describedby` 요약 제공 |
| W3C WCAG 2.2 ([W3C TR](https://www.w3.org/TR/WCAG22/)) | 원문 권고안 직접 조회 (HTTP 200) | 색 단독 전달 금지, 충분한 명암비(4.5:1+), 키보드 조작·포커스 가시성, 모션 감소 | 노선 색상에 실선/점선/이중선·역 기호(원/사각/마름모)·텍스트 배지를 병행하고, 키보드 화살표/Tab/Escape와 `prefers-reduced-motion`을 지원 |

### 2.2 기존 학습 지도와의 비교 및 미검증 사용성 가설

> **중요**: 아래 항목은 **검증이 필요한 가설**이며, 아직 실제 사용자 대상 사용성 테스트는 수행하지 않았다(`NOT_RUN`).

| 비교 축 | 기존 트리/체크리스트형 로드맵 (예: roadmap.sh 등) | AI Dev Atlas 설계 접근 | 검증이 필요한 가설 |
| --- | --- | --- | --- |
| 시작 진입점 | 전체 기술 나열에서 초보자가 첫 행동을 고르기 어려움 | 초보자용 "오늘 할 일 하나" 바로가기와 목표별(첫 웹 서비스, AI 도우미 등) 경로 전환 제공 | **H1**: 초보자가 60초 안에 오늘 실습할 첫 역을 선택하고 첫 1문항을 완료하는 비율이 전체 목록형보다 높을 것이다. |
| 문제 해결 방향 | 제작 순서(정방향) 위주로만 구성돼 장애 시 어디를 봐야 할지 불명확 | 사고 증상(예: '신청이 두 번 저장됐다')에서 출발하는 **역방향 원인·복구 노선**을 동일 지도 위에 오버레이 | **H2**: 장애 증상을 제시했을 때 학습자가 3클릭 이내에 원인 기술(멱등성·DB 제약)과 회귀 검증 단계를 연결해 설명할 수 있을 것이다. |
| 도구 과부하 방지 | 특정 벤더·도구 목록이 모두 필수처럼 보일 위험 | 핵심 **원리**와 **선택지(예시 도구)**를 분리 표기하고 중복 기술은 단일 ID로 정의해 여러 역에서 교차 참조 | **H3**: 학습자가 "특정 도구를 전부 배워야 한다"고 오해하는 비율이 줄고, 원리 기준 비교를 선택할 것이다. |
| 모바일·접근성 | 확대/축소 캔버스 위주로 좁은 화면에서 가독성 저하 | 모바일에서는 세로 환승 노선과 구조화 목록을 기본 제공, 색 외 선 모양·기호 병행 | **H4**: 390px 모바일 화면과 키보드 단독 환경에서도 가로 잘림이나 포커스 손실 없이 역 탐색·실습 완료가 가능할 것이다. |

### 2.3 향후 실제 사용자 대상 짧은 테스트 과제 (프로토콜 초안)

1. **과제 1 (초보자 첫 행동)**: "AI로 첫 웹 서비스를 만들고 싶을 때, 오늘 당장 시작할 첫 역을 열어 사람이 판단할 일과 AI에게 맡길 일을 각각 하나씩 말해보세요."
2. **과제 2 (역방향 장애 복구)**: "동네 행사 신청 앱에서 같은 신청이 두 번 저장됐습니다. 지도에서 이 증상 경로를 선택해 중복 재현 → 멱등성 → DB 제약 → 회귀 테스트 → 운영 검증 순서를 확인하고, 관련 실습 1문항을 풀어보세요."
3. **과제 3 (숙련자 기술 검색 & 공유)**: "영문 약칭 `MCP` 또는 `SQLx`를 검색해 해당 기술이 어느 분야와 단계에 연결되는지 확인한 뒤, 현재 선택 상태를 공유 링크로 복사해 새 탭에서 동일하게 열리는지 확인하세요."

## 3. 정보 구조와 데이터 모델

- **단일 원본 (`src/data/`)**:
  - `stations-part1.ts` / `stations-part2.ts`: 17개 분야 역(Station) 정의 — 고정 환승 노선도 좌표(`viewBox 0 0 940 476`), 12단계 학습 순서 매핑, 중요도(`essential`/`important`/`advanced`), 한 문장 쉬운 개념, 만드는 산출물과 다음 단계가 필요한 이유, 가상 동네 행사 신청 앱 예시, 사람 판단 vs AI 위임, 1문항 자가 실습(정답·성공 증거·선택지별 오답 피드백), 대표 기술 5종(`featuredTechIds`), 선행·후속 역 ID, 공식 출처 ID.
  - `tech/catalog-*.ts`: 17개 분야 세부 개념과 예시 도구를 **서로 다른 기술끼리 뭉뚱그리지 않고 개별 1건씩 정의(총 352건: 핵심 원리 211건 + 선택 도구 141건)**. 같은 개념의 번역·영문 약칭만 `aliases`로 묶고(`MySQL`/`MariaDB`, `Redis`/`Valkey` 분리), 여러 분야에 걸친 기술(`Zod`, `Docker`, `Playwright`, `Langfuse`, `TypeScript` 등)은 1회만 정의해 `stationIds`로 교차 연결한다. 모든 항목에 한 줄 뜻(`summary`), 사용 문제(`whenToUse`), 원리/선택 도구 구분(`kind`), 공식 원문 출처(`sourceId`)와 관계 구분(`sourceRelation`: `official` 215건 / `guide` 110건 / `domain_reference` 27건)을 포함한다.
  - `goals.ts`: 5개 일상어 목표 경로 — 정방향 3종(`첫 서비스 만들기`, `AI 도우미 만들기`, `자동화·보안 갖추기`) + 역방향 사고 복구 2종(`신청이 두 번 됐어요`, `배포 후 502가 나요`). 특히 `신청이 두 번 됐어요` 경로에는 방어 계층을 직접 켜고 끄며 2회 요청 결과를 비교하는 오프라인 시뮬레이터(`DuplicateSignupMiniLab`, 초기 대기 → 실행 시 재전송 vs 동시 다른 요청 2건 확정 → 설정 변경 시 초기화)를 결합.
  - `stages.ts`: **12단계 추천 순서**, **핵심 15개 우선순위**(컨텍스트·명세·시스템 설계·에이전트 조율·AI 평가·테스트 자동화·관측·SRE·보안/가드레일·CI/CD·트랜잭션·재해복구·MCP/Skills·LLMOps·IaC), **학습자 성장 7단계**(공인 척도가 아닌 선택 학습 가이드 명시) 통합.
  - `sources/` (`sources-foundation.ts`, `sources-build.ts`, `sources-ops.ts`, `index.ts`): 중복 없는 고유 공식 HTTPS 출처 **227건** 레지스트리(HTTP 200 직접 확인 226건 · HTTP 403 접근 제한 1건 `src-nesbit-adesope-2006` · 미확인 0건)와 변경 이력(`changeLog`). 기본 헬퍼(`s()`)는 미확인(`unverified`)을 기본값으로 사용하며, 모든 선택 도구 141건을 전용 공식 원문에 직접 연결했다(대체 공식 근거 7건 사유 및 실측 기준선 `data/source-fingerprints.json` 절차는 [OPERATIONS.md](../OPERATIONS.md) 참조).

### 3.1 카탈로그 세분화 전·후 분야별 수 및 통합 근거

- **이전(`131ba8c0`)**: 85건 — 서로 다른 선택 도구(예: React·Vue·Svelte·Next.js·Nuxt 등)를 한 항목에 묶어 표기해 개별 기술의 뜻과 사용 맥락을 구분하기 어려웠음.
- **이후**: **총 352건(원리 211건 + 선택 도구 141건)** — 서로 다른 기술(`MySQL`/`MariaDB`, `Redis`/`Valkey` 포함)은 전부 분리하고, 동일 개념의 번역·약칭만 별칭으로 통합. 중복 기술은 단일 ID로 1회 정의해 관련 역에 다중 연결(아래 분야별 수는 교차 연결 포함).

| 분야 | 이전 (`131ba8c0`) | 이후 (세분화) | 주요 보완 내용 |
| --- | ---: | ---: | --- |
| 1. AI 기본기 | 11 | 28 | LLM·토큰·컨텍스트·명세·구조화 출력·환각·Few-shot·추론 강도·라우팅·Evals·버전·멀티모달·로컬 모델 + 개별 AI 도구 10종 분리 |
| 2. 조사·기획 | 8 | 13 | 심층 조사·문제/시장/여정·MVP·PRD·사용자 스토리/인수 조건·KPI·타당성/위험/비용·PoC·로드맵 개별 분리 |
| 3. 설계 | 8 | 24 | 모놀리스·클린·SOLID·패턴·DDD·이벤트·MSA·API·ERD·상태 기계·시퀀스·C4·ADR/RFC·위협 모델링 + Mermaid·Excalidraw·Draw.io·PlantUML·Figma·OpenAPI·Swagger·dbdiagram.io 분리 |
| 4. 환경 | 6 | 33 | Linux·셸·SSH·Git·GitHub·브랜치/PR·Worktree·merge/rebase·bisect·커밋 규칙·SemVer·lockfile·.env·Dev Container·모노레포 + VS Code·gh·Node.js·npm·pnpm·Cargo·uv·Docker·tmux·Orca 분리 |
| 5. 프론트 | 9 | 58 | HTML/CSS/JS/TS·Design Token·Component Library·IA·라우팅·상태·서버 상태·폼·Zod·시각화·WS/SSE·반응형·WCAG/ARIA·코드 분할·SEO/SSR/SSG + React·Vue·Svelte·Next.js·Nuxt·Vite·Tailwind·CSS Modules·shadcn/ui·Radix UI·Zustand·Redux Toolkit·TanStack Query·React Hook Form·React Router·ECharts·D3.js·Recharts·Lightweight Charts·React Native·Flutter·Tauri·Electron 분리 |
| 6. 백엔드 | 13 | 59 | HTTP/REST·JSON Schema·Serde·Async/Await/Event Loop·Thread/Mutex/Lock·세션/JWT/OAuth2/OIDC·RBAC/ABAC·검증·멱등성·재시도/회로차단기·Rate Limit·캐시·Cron/systemd Timer·큐·gRPC·GraphQL·웹훅·SDK + Python/Rust/Go/Express/Fastify/FastAPI/Axum/RabbitMQ/Kafka/NATS 분리 |
| 7. 데이터 | 11 | 30 | SQL·스키마/UNIQUE·인덱스·ACID·마이그레이션·EXPLAIN·백업/복원·복제·ETL/ELT·품질·Time Series DB·Vector DB + SQLite/PostgreSQL/MySQL/Redis/Prisma/Drizzle/SQLx 분리 |
| 8. 에이전트 | 10 | 31 | 워크플로 vs 에이전트·오케스트레이션·도구 호출·MCP/MCP Server·Skills/AGENTS.md/Hooks·분해/인계·RAG·HITL/가드레일·샌드박스·관측·브라우저 자동화·A2A + Codex SDK·OpenAI Agents SDK·Claude Agent SDK·LangGraph·LangChain·Google ADK·CrewAI·n8n·Dify·Playwright 분리 |
| 9. 테스트 | 8 | 37 | 단위·통합·E2E·API/계약·회귀·스모크·시각·접근성·성능/부하·보안·속성 기반·Mock/Fixture·TDD/BDD·커버리지·카오스·UAT·AI Evals + Vitest·Jest·pytest·cargo test·Playwright·Cypress·Postman·Bruno·curl·k6·Locust·Storybook·Chromatic·Promptfoo·Langfuse 분리 |
| 10. 리뷰·보안 | 13 | 49 | 독립 리뷰·정적 분석·의존성·비밀 탐지·SAST/DAST·OWASP/ASVS·시크릿·IAM·TLS·CORS·CSP·SBOM·프롬프트 주입·감사 로그·PII + ESLint·Biome·Prettier·Clippy·Ruff·SonarQube·CodeQL·Dependabot·Renovate·Trivy·Infisical·Vault 분리 |
| 11. CI/CD | 7 | 23 | CI·CD·GitHub Actions·빌드/산출물/레지스트리·릴리스/브랜치 보호·GitOps·기능 플래그·롤백 분리 |
| 12. 배포 | 10 | 59 | Docker·Compose·Bind Mount·systemd·네트워크/DNS·UFW·nftables·리버스 프록시(Nginx/Caddy/Traefik)·Let's Encrypt·WireGuard·Tailscale·Ubuntu·Debian·환경 분리·로드밸런서·AWS·GCP·Azure·IaC·Terraform·OpenTofu·Ansible·Kubernetes·K3s·Helm·블루그린/카나리/HA 분리 |
| 13. 운영 | 6 | 29 | 구조화 로그·메트릭·트레이스·헬스체크·알림/대시보드·APM·SLI/SLO/SLA·Log Rotation·용량·합성 모니터링 + OpenTelemetry·Prometheus·Grafana·Loki·Elasticsearch·Tempo·Jaeger·Sentry·Uptime Kuma·Slack·Telegram·Discord·Langfuse 분리 |
| 14. 복구 | 10 | 21 | 사고 대응·RCA·런북·사후 분석·백업 복원 훈련·DR/RTO/RPO·안전 정지/Kill Switch·장애 전환/정상 종료·데이터 대사·자동 복구 분리 |
| 15. 최적화 | 11 | 31 | 프로파일링·CPU/메모리·압축/CDN·자원 제한/확장·토큰 예산·비용 대비 성공률·프롬프트 캐싱·배치·FinOps 분리 |
| 16. AI 제품 | 13 | 37 | AI API/스트리밍·청킹·하이브리드 검색/재정렬·GraphRAG·OCR·STT/TTS·근거 연결·AI 심사/Golden Set·파인튜닝/LoRA/QLoRA·양자화/서빙·LLMOps/MLOps 분리 |
| 17. 프로젝트 관리 | 6 | 19 | 애자일/칸반·이슈/우선순위/의존관계·문서/지식·DoD·거버넌스·회고·기술 부채·라이선스·서비스 종료 분리 |

- **상태와 영속성**:
  - 진척 상태(완료 역·실습 정답 기록): `localStorage`에 안전 격리(`try/catch`) 저장·복원, 차단 브라우저 시 경고 안내.
  - 선택 상태 공유: `http(s)`에서는 `?goal=...` 쿼리 공유, `file://` 로컬 파일 모드에서는 `#goal=...` 해시 동기화 및 로컬 파일 경로를 제외한 상대 선택 상태만 복사해 사적 경로 유출을 원천 차단.

## 4. TIER_1 경계 판정

- 본 MVP는 백엔드 API, DB 마이그레이션, 외부 인증·결제, 다중 서비스 계약 변경이 없는 **단일 정적 프런트엔드 앱** 범위이므로 `TIER_1` 사전 2인 설계 심사 대상에 해당하지 않는다.
