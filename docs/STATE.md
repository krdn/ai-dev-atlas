# 작업 인수인계

기준: https://github.com/krdn/ai-dev-atlas/issues

- 목표: AI로 소프트웨어 서비스를 시작·조사·설계·개발·테스트·배포·운영하는 전체 기술 지형을 목표·선행 지식·실패 원인·검증 증거로 연결한 한국어 인터랙티브 학습 지도 정적 웹 구축 및 3D/4D 통합 온톨로지 정밀 고도화
- 현재 작업: 3D/4D 통합 온톨로지 공간 문법·시네마틱 엔지니어링 정밀 고도화 (브랜치 `feat/ontology-3d-4d-precision`, Draft PR)
- 이전 완료 작업:
  - Palantir 3계층(Semantic · Kinetic · 4D Dynamic) 통합 온톨로지 3D/4D 그래픽 및 전술 HUD 워크벤치 (PR #9 `main` `a301184` 통합 완료)
  - `gon-stock03` 실전 사례 & 도구 중립적 적용 키트 추가 (PR #8 `main` `82e2a2c` 통합 완료)
  - [docs/tasks/3-pages-deploy-and-hardening.md](tasks/3-pages-deploy-and-hardening.md) (이슈 [#3](https://github.com/krdn/ai-dev-atlas/issues/3), PR #6 `main` `8fb2085` 통합 완료)
  - [docs/tasks/1-ai-dev-atlas-mvp.md](tasks/1-ai-dev-atlas-mvp.md) (이슈 [#1](https://github.com/krdn/ai-dev-atlas/issues/1), PR #2 `main` `dc993a8` 통합 완료)
- 다음 작업: `feat/ontology-3d-4d-precision` Draft PR 원격 CI 통과 확인 후 독립 리뷰 및 소유자 최종 승인 대기
- 작업 파일 양식: [TEMPLATE](tasks/TEMPLATE.md)
- 확정 결정:
  - React 19 + TypeScript strict + Vite 정적 SPA (`base: './'`, 추가 npm 의존성 0개, 회원가입·AI API 키 불필요)
  - 기존 17역·12단계·15우선순위·7성장단계·352기술·227출처(`data/source-fingerprints.json`) 기준선을 무변경 유지
  - 5층 반투명 유리 데크(L5~L1) · X축 생애주기 레일 · 수직 광선 테더/접지 링 · 원근 3D/직교 CAD 카메라 전환 · 층간 분해(`1.0x~2.2x`) · 3단계 Focus+Context(핵심 척추 26개 + 활성 GLSL 광섬유 튜브 + 3D 방향 원뿔 + 한글 관계 뱃지) · PMREM 스튜디오 환경광 · 선택적 `UnrealBloomPass` · 커스텀 GLSL 셰이더 5종(유리 데크, 광섬유 흐름, 프레넬 림, 하드 게이트 육각 방어막 쉴드 돔, 4D 충격파) · 객체 역할별 복합 3D 모듈 · 4D 3D 앵커 단계 콜아웃 핀 적용
  - `three` WebGL 3D 렌더러는 `React.lazy` 및 별도 벤더 청크로 완전 분리(`index-*.js` 0바이트)하고, 20Hz/60Hz React `setState` 없이 직접 DOM ref 투영을 적용하며, 오프라인 단일 HTML(`file://`)과 WebGL 불가 환경에서는 동일한 5층 데크·CAD·층간 분해·Focus+Context·관계 뱃지·4D 콜아웃을 갖춘 2.5D 경량 투영 엔진으로 자동 동작
  - 공개 저장소 비식별화 원칙: 사설 IP·로컬 절대 경로·자격증명·실계좌 수치·내부 전용 도구명 0건(자동 회귀 테스트 강제)
  - 주간 출처 갱신·보안 가드레일·GitHub Pages 배포/롤백 절차는 [OPERATIONS.md](OPERATIONS.md)에 정의
- 완료/미완료: 3D/4D 공간 문법 대개편·커스텀 GLSL 셰이더 5종·복합 3D 조형·PMREM/Bloom/Line2/직교 CAD/층간 분해·직접 DOM 투영·2.5D 폴백 동등성·HUD/접근성 보완·단위/무결성 테스트(41건)·실브라우저 5종 시각 검증 완료 / 독립 리뷰 및 소유자 승인 대기(Draft PR 유지)
- 검증 근거: `npm run verify:data && npm run verify:weekly && npm run typecheck && npm test && npm run build && npm run build:standalone` (4파일 41건 통과), 메인 번들 `three` 0바이트 분리 확인, `package.json`/`package-lock.json`/`data/source-fingerprints.json` 무변경, 실브라우저 1440px/390px/320px 및 `file://` 가로 넘침 0px·콘솔/WebGL/페이지 오류 0건, 실제 사람 사용자 시험 `NOT_RUN`
- 다음 행동: Draft PR 원격 CI 통과 확인 후 독립 리뷰 및 소유자 최종 승인 대기
