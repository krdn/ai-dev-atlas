# 작업 인수인계

기준: https://github.com/krdn/ai-dev-atlas/issues

- 목표: AI로 소프트웨어 서비스를 시작·조사·설계·개발·테스트·배포·운영하는 전체 기술 지형을 목표·선행 지식·실패 원인·검증 증거로 연결한 한국어 인터랙티브 학습 지도 정적 웹 구축 및 실전 사례·적용 키트 확장
- 현재 작업: `gon-stock03` 실전 사례 & 도구 중립적 적용 키트 추가 (브랜치 `feat/gon-stock03-case-study`, Draft PR)
- 이전 완료 작업:
  - [docs/tasks/3-pages-deploy-and-hardening.md](tasks/3-pages-deploy-and-hardening.md) (이슈 [#3](https://github.com/krdn/ai-dev-atlas/issues/3), PR #6 `main` `8fb2085` 통합 완료)
  - [docs/tasks/1-ai-dev-atlas-mvp.md](tasks/1-ai-dev-atlas-mvp.md) (이슈 [#1](https://github.com/krdn/ai-dev-atlas/issues/1), PR #2 `main` `dc993a8` 통합 완료)
- 다음 작업: `feat/gon-stock03-case-study` Draft PR 독립 리뷰 및 소유자 최종 승인 대기
- 작업 파일 양식: [TEMPLATE](tasks/TEMPLATE.md)
- 확정 결정:
  - React 19 + TypeScript strict + Vite 정적 SPA (`base: './'`, 회원가입·AI API 키 불필요)
  - 대표 공개 도메인 `https://aidevatlas.krdn.net/`(`public/CNAME`) 구성과 동시에 `base: './'` 상대 자산 경로 및 오프라인 `file://` 단일 HTML 호환성 보존
  - 기존 17역·12단계·15우선순위·7성장단계·352기술·227출처(`data/source-fingerprints.json`) 기준선을 무변경 유지하고, `AtlasDataset.caseStudies` 독립 필드로 `gon-stock03` 9개 영역 실전 사례 및 도구 중립적 적용 키트(7단계 14개 체크리스트·스타터 템플릿 3종·상황별 대안 선택표)를 양방향 연결
  - 공개 저장소 비식별화 원칙: 사설 IP·로컬 절대 경로·자격증명·실계좌 수치·내부 전용 도구명 0건(자동 회귀 테스트 강제)
  - 주간 출처 갱신·보안 가드레일·GitHub Pages 배포/롤백 절차는 [OPERATIONS.md](OPERATIONS.md)에 정의
- 완료/미완료: `gon-stock03` 실전 사례 데이터·전용 뷰·노선도 1줄 진입 배너·역/기술 사전 양방향 역링크·URL/file:// 상태·체크리스트 영속 저장·자동 테스트 보강 및 실브라우저 검증 완료 / 독립 리뷰 및 소유자 승인 대기(Draft PR 유지)
- 검증 근거: `npm run verify:data && npm run verify:weekly && npm run typecheck && npm test && npm run build && npm run build:standalone` (3파일 31건 통과), 실브라우저 320px/390px/1440px 및 `file://` 단일 HTML 가로 넘침 0px·콘솔 오류 0건·6종 인터랙션 실측 통과, 실제 사람 사용자 시험 `NOT_RUN`
- 다음 행동: Draft PR 원격 CI 통과 확인 후 독립 리뷰 및 소유자 최종 승인 대기
