# 작업 인수인계

기준: https://github.com/krdn/ai-dev-atlas/issues

- 목표: AI로 소프트웨어 서비스를 시작·조사·설계·개발·테스트·배포·운영하는 전체 기술 지형을 목표·선행 지식·실패 원인·검증 증거로 연결한 한국어 인터랙티브 학습 지도 정적 웹 구축 및 3D/4D 통합 온톨로지 확장
- 현재 작업: Palantir 3계층(Semantic · Kinetic · 4D Dynamic) 통합 온톨로지 3D/4D 그래픽 및 전술 HUD 워크벤치 구현 (브랜치 `feat/palantir-ontology-3d-4d`, Draft PR)
- 이전 완료 작업:
  - `gon-stock03` 실전 사례 & 도구 중립적 적용 키트 추가 (PR #8 `main` `82e2a2c` 통합 완료)
  - [docs/tasks/3-pages-deploy-and-hardening.md](tasks/3-pages-deploy-and-hardening.md) (이슈 [#3](https://github.com/krdn/ai-dev-atlas/issues/3), PR #6 `main` `8fb2085` 통합 완료)
  - [docs/tasks/1-ai-dev-atlas-mvp.md](tasks/1-ai-dev-atlas-mvp.md) (이슈 [#1](https://github.com/krdn/ai-dev-atlas/issues/1), PR #2 `main` `dc993a8` 통합 완료)
- 다음 작업: `feat/palantir-ontology-3d-4d` Draft PR 독립 리뷰 및 소유자 최종 승인 대기
- 작업 파일 양식: [TEMPLATE](tasks/TEMPLATE.md)
- 확정 결정:
  - React 19 + TypeScript strict + Vite 정적 SPA (`base: './'`, 회원가입·AI API 키 불필요)
  - 대표 공개 도메인 `https://aidevatlas.krdn.net/`(`public/CNAME`) 구성과 동시에 `base: './'` 상대 자산 경로 및 오프라인 `file://` 단일 HTML 호환성 보존
  - 기존 17역·12단계·15우선순위·7성장단계·352기술·227출처(`data/source-fingerprints.json`) 기준선을 무변경 유지하고, 단일 진실 공급원(`ATLAS_DATA`)에서 핵심 34개 온톨로지 객체(17역·9실전영역·4하드게이트·4평면)와 6종 링크를 결정론적으로 파생하며 352기술은 동적 3D 궤도 위성으로 확장
  - `three` WebGL 3D 렌더러는 `React.lazy` 및 별도 벤더 청크로 완전 분리해 초기 메인 번들(`index-*.js`)에 포함되지 않게 유지하고, 오프라인 단일 HTML(`file://`)과 WebGL 불가 환경에서는 무의존성 2.5D 원근 투영 캔버스 엔진으로 100% 동일 기능을 제공
  - 공개 저장소 비식별화 원칙: 사설 IP·로컬 절대 경로·자격증명·실계좌 수치·내부 전용 도구명 0건(자동 회귀 테스트 강제)
  - 주간 출처 갱신·보안 가드레일·GitHub Pages 배포/롤백 절차는 [OPERATIONS.md](OPERATIONS.md)에 정의
- 완료/미완료: Palantir 3계층 온톨로지 데이터·이중 4D 시간 엔진(진화 6단계 · Kinetic 4시나리오 · 자유 노드 BFS 영향 반경 · 최단 경로)·WebGL 3D 지연 로딩 렌더러·2.5D 폴백 캔버스·전술 HUD 워크벤치·URL/file:// 딥링크·기존 뷰 양방향 점프·단위/무결성 테스트·실브라우저 검증 완료 / 독립 리뷰 및 소유자 승인 대기(Draft PR 유지)
- 검증 근거: `npm run verify:data && npm run verify:weekly && npm run typecheck && npm test && npm run build && npm run build:standalone` (4파일 40건 통과), `npm audit --omit=dev` 취약점 0건, 메인 번들 `three` 0바이트 분리·단일 HTML 경량화 확인, 실브라우저 1440px/390px/320px 및 `file://` 가로 넘침 0px·콘솔/경고/페이지 오류 0건·전체 인터랙션 및 1R 감사 보완 실측 통과, 실제 사람 사용자 시험 `NOT_RUN`
- 다음 행동: Draft PR 원격 CI 통과 확인 후 독립 리뷰 및 소유자 최종 승인 대기
