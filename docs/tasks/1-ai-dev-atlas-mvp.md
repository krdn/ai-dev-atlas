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
  - 연구 근거(`docs/start-context.json`), 설계·사용성 가설(`docs/design/architecture-and-research.md`), 주간 갱신 운영 안내(`docs/OPERATIONS.md`) 작성
  - 17개 분야·12단계 순서·3등급(필수/중요/심화)·중복 제거 85개 단일 기술/도구(원리 vs 선택지)·정방향 3종 및 역방향 사고 복구 2종(가상 동네 행사 신청 앱 중복 저장·배포 502) 목표 경로·공식 출처 18건 레지스트리 구축
  - 한국어 반응형 정적 웹 MVP(`base: './'`, 환승 노선도 SVG + WAI 텍스트 동등표, 모바일 세로 노선, 역 상세·자가 실습·오답 피드백, 한/영 검색, 중요도 필터, `localStorage` 진척 복원, URL 선택 공유, roving tabindex 키보드·모션 감소) 구현
  - 주간 공식 출처 대조 Fail-Closed 검증기(`src/utils/weeklyRefresh.ts`, `scripts/weekly-refresh-check.mjs`)와 격리 픽스처 테스트 및 GitHub Actions CI(`.github/workflows/ci.yml`) 추가
  - 사전 이종 코드 리뷰(`agy` 기본 포함 할당량, `claude-sonnet-5-5-high`, `useG1Credits:false`) 지적 사항 B1(누락·중복 probe Fail-Closed) 및 M1~M7(SVG `role="group"`, roving tabindex 실제 포커스, `<nav aria-current>`, `localStorage` `try/catch`·ID 정제·버전 보호, `changed` 확인일 미선반영, 고대비 비강조 스타일) 전부 반영
- 검사 명령·결과·대상 SHA:
  - `gon-workflow ready .`: 통과 (`46906e2d`)
  - `gon-workflow implementation-ready .`: 통과
  - `npm run verify:data && npm run typecheck && npm run test && npm run build`: 3개 테스트 파일(12건) 통과, `dist/index.html` 상대 경로(`./assets/`) 확인, `npm audit` 취약점 0건
  - `node scripts/weekly-refresh-check.mjs --fixture tests/fixtures/weekly-refresh-sample.json`: 4시나리오(`changed: 1`, `unchanged: 1`, `invalid_source: 1`, `fetch_failed: 1`, `preserveExistingData: true`, `canCreateDraftPr: false`) 통과
  - 실제 브라우저 검증(동적 `127.0.0.1` 포트 `/ai-dev-atlas/` 하위 경로, PC 1440×900 & 모바일 390×844): 13개 흐름 + roving tabindex(`ArrowRight`×2 → `3. 설계`, `End` → `17. 프로젝트 관리`) 통과, 가로 넘침 0, 콘솔 오류 0
  - 민감정보·개인 경로 스캔: 0건(`PRIVACY_SCAN_CLEAN`)
  - `.project-atlas` 조회: 신규 저장소로 미생성(`DIR_NOT_FOUND`) 확인
- 미검증·남은 작업:
  - 실제 사람 사용자 대상 사용성 테스트 과제(H1~H4): `NOT_RUN`
  - Draft PR 오픈 후 원격 GitHub Actions CI 및 소유자 검토·최종 독립 승인·병합 여부 결정(초안 해제·`main` 병합·운영 배포 미수행)
- 실패·차단 원인과 반복하지 않을 시도: `gon-workflow start`가 `gh project list` `--closed` 미전달로 `totalCount=21 > len=9` 오류를 일으켰으나 중앙 저장소를 수정하지 않고 승인된 보완 절차로 `ggw-ai-dev-atlas`(#27)를 안전 생성·연결해 해결.
- 결정과 이유·보존할 사용자 변경: React 19 + TypeScript strict + Vite 정적 SPA(`base: './'`) 채택.

## 다음 행동

`gon-workflow implementation-ready` 통과 후 `feat/ai-dev-atlas-mvp`에서 앱 스캐폴딩, 17분야 단일 데이터 원본, 한국어 인터랙티브 환승 노선도 UI, 무결성·주간갱신 테스트, PC/모바일 브라우저 검증, Draft PR까지 순차 완료한다.

## 새 세션 시작 문구

> docs/STATE.md와 이 작업 파일을 읽고, 먼저 읽을 자료 및 관련 이슈·PR·CI를 확인해 다음 행동부터 이어가줘. 이전 대화와 전체 파일은 다시 읽지 말고, 필요한 부분만 추가로 확인해.
