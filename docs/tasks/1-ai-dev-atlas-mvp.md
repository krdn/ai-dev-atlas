# 작업: AI Dev Atlas 공개 저장소 초기화 및 한국어 인터랙티브 학습 지도 웹 MVP

기준 이슈: https://github.com/krdn/ai-dev-atlas/issues/1

- 상태: 검증 대기
- 목표·완료 조건:
  1. `krdn/ai-dev-atlas` 공개 저장소 초기화, `ggw-ai-dev-atlas` Project(#27)·Milestone(#1)·이슈(#1) 연결, `main` 브랜치 보호 및 `gon-workflow ready` 통과
  2. 5개 1차 학습·시각화·접근성 문헌 확인 결과를 `docs/start-context.json`에 기록하고 `gon-workflow implementation-ready` 통과
  3. 17개 분야·12단계 학습 순서·3등급(필수/중요/심화)·중복 제거 단일 기술 카탈로그(원리 vs 선택지 도구)·정방향/역방향(동네 행사 신청 앱 중복 저장 사고 포함) 목표 경로·공식 출처 레지스트리(확인일·변경 이력·영향 경로)를 단일 원본으로 구축
  4. 한국어 반응형 정적 웹 MVP(환승 노선도 SVG + WAI 텍스트 동등 목록, 목표 전환, 역 상세 서랍, 한/영 검색, 중요도 필터, `localStorage` 진척 복원, URL 공유 링크, 키보드·포커스·모션 감소, `base: './'` 하위 경로 배포 지원) 구현
  5. 데이터 무결성 테스트, 주간 갱신 4시나리오(변경·무변경·잘못된 출처·실패 시 기존본 보존) 픽스처 테스트, 동적 loopback 포트 PC/모바일 브라우저 실측·스크린샷 검증, 민감정보 검사 및 검토용 Draft PR 제출
- 기존 구현·확인한 증거 / 이번에 남은 변경:
  - 완료: `gon-workflow start`로 중앙 워크플로 `e136ae7` 동기화, 로컬 템플릿 생성, 공개 저장소(`https://github.com/krdn/ai-dev-atlas`), 마일스톤(#1), 이슈(#1) 생성 완료. `github_setup.py:463-465`의 `gh project list` `--closed` 누락 버그(`totalCount=21` vs `len=9`)로 중단된 잔여 단계는 승인(안 B)에 따라 전체 목록(`--closed`, 21/21 일치) 대조 후 `ggw-ai-dev-atlas`(#27) 생성·연결, `.github/project-setup.json` 작성, 첫 기준 커밋(`46906e2d`) 1회 `main` 푸시, `main` 브랜치 보호 검증, `gon-workflow ready` 통과, Orca 저장소 등록 완료. `.project-atlas`는 신규 저장소로 미생성 확인(`DIR_NOT_FOUND`).
  - 남은 변경: 이슈 #1 갱신, `gon-workflow implementation-ready` 통과, React+TS+Vite 웹 MVP 구현·테스트·브라우저 검증·외부 리뷰 확인·Draft PR 작성.
- 허용된 작업·제외 범위:
  - 허용: `krdn/ai-dev-atlas` 저장소(`feat/ai-dev-atlas-mvp` 브랜치)의 구현·테스트·Draft PR.
  - 제외: 중앙 워크플로(`krdn/gon-github-workflow`) 수정, `main` 직접 병합/푸시, 초안 해제, 운영 배포, 중복 주간 스케줄러 등록, 유료 API/크레딧 사용.
- 동작·공통 서비스·수정 파일의 소유권 / 후속 이관 이슈: 단일 정적 프런트엔드 앱(`src/`, `tests/`, `scripts/`, `docs/`, `package.json`, `vite.config.ts`, `.github/workflows/ci.yml`).
- 선행 이슈·native 관계 / 착수에 필요한 검증·통합·수용 조건: 선행 `krdn/gon-github-workflow` PR #38(`e136ae7`) 병합 및 CI 성공 확인 완료.
- 이슈 / PR / 설계 원격 링크:
  - 이슈: https://github.com/krdn/ai-dev-atlas/issues/1
  - Project: https://github.com/users/krdn/projects/27
  - 설계·연구 문서: `docs/design/architecture-and-research.md`, `docs/OPERATIONS.md`, `docs/start-context.json`
- 작업 브랜치 / 기준선·마지막 확인 SHA: `feat/ai-dev-atlas-mvp` (기준선 `main` `46906e2dbeb7248bef105abf241bd5d548eb2688`)
- 해당 변경의 사용자 수용 대상·답변 근거 / 최종 통합 수용과의 구분: 검토용 Draft PR 및 로컬 미리보기/시안 증거까지 제출. `main` 병합과 실제 공개 배포는 소유자 확인 후 별도 승인.

## 먼저 읽을 자료

- `docs/start-context.json`
- `docs/design/architecture-and-research.md`
- `docs/OPERATIONS.md`
- `docs/WORKFLOW.md`

## 현재 결과

- 완료한 변경:
  - 공개 저장소 초기화 보완(`46906e2d`), `gon-workflow ready` 및 `gon-workflow implementation-ready` 통과
  - 1차 MVP 구현 및 사전 이종 리뷰(`claude-sonnet-5-5-high`, `useG1Credits:false`) 지적 B1·M1~M7 반영 후 Draft PR #2 오픈(`131ba8c0`)
  - **후속 보강(Draft PR #2 이어서)**:
    1. 17개 분야 전 범위 세분화: 85건 → **350건**(원리 211건 + 선택 도구 139건), 서로 다른 기술 분리·동일 개념 별칭만 통합, 전 항목 한 줄 뜻·사용 문제·원문 출처 연결(`docs/design/architecture-and-research.md`에 전·후 분야별 수 기록)
    2. 12단계 추천 순서 + **핵심 15개 우선순위** + **학습자 성장 7단계**(비공인 선택 가이드 명시) 통합
    3. PC(1440×900)·모바일(390×844) 지도·첫 행동 중심 UI 개편: 1줄 헤더 + 슬림 일상어 목표(지도 상단 340px→138px), PC 역명 실측 18px(>=14px)/본문 16.32px, 구현 용어 제거(`목록으로 보기`), 모바일 첫 화면 선택 목표 첫 행동·세로 순서 우선 표시, 중복 신청 2회 미니 실습 시뮬레이터(`DuplicateSignupMiniLab`)
    4. 오프라인 `file://` 단일 자체완결 HTML 생성기(`scripts/build-standalone-preview.mjs`) 및 `file://` 공유 시 로컬 경로 미노출 보안 처리
- 검사 명령·결과·대상 SHA:
  - `gon-workflow ready .` (`46906e2d`) 및 `gon-workflow implementation-ready .`: 통과
  - `npm run verify:data && npm run typecheck && npm run test && npm run build`: 3개 파일 12건 통과(추가 도구 포함 별칭 검색·`file://` 공유 프라이버시 검증 포함), `dist/index.html` 상대 경로 `./assets/`, `npm audit` 0건
  - `node scripts/weekly-refresh-check.mjs --fixture tests/fixtures/weekly-refresh-sample.json`: 4시나리오 Fail-Closed 통과(`preserveExistingData: true`)
  - `file://` 오프라인 단일 HTML 실브라우저 검증(PC 1440×900 & 모바일 390×844): 상단 138px, 역명 18px, 본문 16.32px, 350개 기술 표기 일치, 중복 신청 미니 실험 `2건→1건`, 오답/정답 피드백·새로고침 진척 복원, 공유 시 사적 경로 미노출, 모바일 첫 화면 역추적 순서, 콘솔 오류 0
  - 민감정보·개인 경로 스캔: 공개 커밋 대상 0건(`STAGED_PRIVACY_CLEAN`)
  - `.project-atlas` 조회: 신규 저장소로 미생성(`DIR_NOT_FOUND`) 확인
- 미검증·남은 작업:
  - 실제 사람 사용자 대상 사용성 테스트 과제(H1~H4): `NOT_RUN`
  - Draft PR #2 최종 독립 PR 판정(총괄 별도 조율) 및 소유자 시안 확인·병합 여부 결정(병합·초안 해제·운영 배포·중복 스케줄러 미수행)
- 실패·차단 원인과 반복하지 않을 시도: `gon-workflow start`가 `gh project list` `--closed` 미전달로 `totalCount=21 > len=9` 오류를 일으켰으나 중앙 저장소를 수정하지 않고 승인된 보완 절차로 `ggw-ai-dev-atlas`(#27)를 안전 생성·연결해 해결.
- 결정과 이유·보존할 사용자 변경: React 19 + TypeScript strict + Vite 정적 SPA(`base: './'`) + 오프라인 단일 HTML 시안 생성기 채택.

## 다음 행동

Draft PR #2 최신 커밋 CI 통과 확인 후 소유자 시안 확인 및 총괄의 최종 독립 리뷰·병합 승인 절차를 기다린다.

## 새 세션 시작 문구

> docs/STATE.md와 이 작업 파일을 읽고, 먼저 읽을 자료 및 관련 이슈·PR·CI를 확인해 다음 행동부터 이어가줘. 이전 대화와 전체 파일은 다시 읽지 말고, 필요한 부분만 추가로 확인해.
