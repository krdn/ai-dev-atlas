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
  - **출처 전수 교정 및 회귀 보강(Draft PR #2 `94dd4ad8` 후속)**:
    1. 350개 기술·도구 및 17개 분야 전체 출처 전수 대조: 분야 대표 자료 일괄 대입 제거, 고유 HTTPS 출처 **225건**(HTTP 200 확인 224건 · HTTP 403 접근 제한 1건 `src-nesbit-adesope-2006` · 미확인 0건, 중복 URL 0건, 미사용 고아 출처 0건)으로 확장·모듈화(`src/data/sources/`).
    2. 실제 오류 4건 수정 및 설명 교정: `SQLx` → `https://docs.rs/sqlx/latest/sqlx/`, `Cargo` → `https://doc.rust-lang.org/cargo/`(패키지 매니저·빌드 시스템과 `rustup` 툴체인 관리자 구분), `cargo test` → `https://doc.rust-lang.org/cargo/commands/cargo-test.html`, `Figma` → `https://help.figma.com/hc/en-us/categories/360002042553-Figma-Design`, 대조군 `Playwright` 유지.
    3. 리다이렉트·404·403 확인된 7건(`Cursor`, `Codex`, `Recharts`, `Trivy`, `Bash`, `MySQL`, `SPDX`)을 HTTP 200 공식 프로젝트/표준 근거로 대체하고 사유를 `docs/OPERATIONS.md`에 기록.
    4. UI에 출처 관계 배지(`공식 원문` 213건 · `관련 해설` 110건 · `분야 참고` 27건) 및 검증 상태(`HTTP 확인됨` / `접근 제한` / `미확인`) 표시, `출처·갱신` 화면에 검색·분야·분류·상태 필터 및 중복 제거 테이블 도입.
    5. `tests/data-integrity.test.ts`에 `SQLx`/`Cargo`/`cargo test`/`Figma`/`Playwright` 및 26개 주요 도구 공식 원문 회귀 테스트·중복 URL 차단·미확인 출처 확인일 과장 차단 테스트 추가.
  - **독립 심사(`dev-reviewer` agy Sonnet 5.5, `1eb37930` 기준 Blocker 0 / Major 4 + 관련 Minor) 후속 보완**:
    1. **Major 1 (`weeklyRefresh.ts`, `sources/helper.ts`)**: 사전 `restricted` 출처(`src-nesbit-adesope-2006`)를 `restricted_manual` 수동 확인 목록으로 분리해 정상 변경 후보 차단을 제거. 자동 HTTP 200·지문 일치만으로 `verified`/확인일 부여를 금지하고 `s()` 기본값도 `unverified`/`null`로 고정. 기존 제한+변경/무변경 공존·잘못된 리다이렉트·신규 403·확인일 보존 회귀 테스트 추가.
    2. **Major 2 (`weekly-refresh-check.mjs`, `App.tsx`, `OPERATIONS.md`)**: 검증기·CLI 단일 판정 엔진 공유, 등록 공식 HTTPS 출처 전용 `--live` 실측 경로(수동 리다이렉트·DNS 사설 IP 차단·타임아웃/512KB 용량 제한·의미 텍스트 SHA-256 지문·초기 기준선 `data/source-fingerprints.json`·오류 시 exit 1) 구현 및 227건 실측 검증 완료. 미지원 `--write` 문구 제거, 외부 HTTP 조회는 CI 제외 유지.
    3. **Major 3 (`DuplicateSignupMiniLab.tsx`)**: 초기 대기 상태(클릭 전 결과 미노출) → 실행 시 현재 설정으로 재전송 2회 vs 서로 다른 요청 동시 2건 4조합 결과 확정 → 설정 변경 시 이전 결과 초기화 및 재실행 안내 → `[초기화]` 버튼 제공, 회귀 테스트·운영 대사를 실시간 차단 계층과 명시 분리.
    4. **Major 4 (`app.css`, `SourcesView.tsx`)**: `.stage-list`·`.catalog-grid`·`.priority-grid`·`.growth-grid`에 `minmax(min(..., 100%), 1fr)` 및 `min-width: 0`/`overflow-wrap: anywhere` 적용해 320px 넘침(기존 +12px/+20px → 0px) 제거. `.search-clear` 36×36px 터치 영역, 출처 표 `caption` 및 결과 수 `role="status"` 알림, `--ink-muted` 명도(`#475569`) 개선.
    5. **관련 Minor**: `MariaDB`·`Valkey` 별도 도구/공식 출처 분리(352개 기술·227개 출처), `AI 심사` 별칭 중복 정리, 17개 역 실습 정답 위치 `a`(6)/`b`(6)/`c`(5) 분산(선택지·피드백 보존), `esbuild` 명시적 `devDependencies` 및 standalone 빌드·결정적 주간 CLI 검증을 표준 검증/CI에 포함.
  - **2차 독립 심사(`dev-reviewer`, `e6dd156a` 기준 주간 갱신기 보안·테스트 Major 3건 및 동일 파일 Minor) 후속 보완**:
    1. **Major-1 (`scripts/weekly-refresh-net.mjs`)**: `fetch`의 2차 DNS 재해석(DNS rebinding TOCTOU)을 제거하고 단일 DNS 해석 전수 검증 후 Node 내장 `https.request`의 고정 `lookup` + `servername` TLS SNI + 인증서 검증(`rejectUnauthorized: true`) + 소켓 `remoteAddress` 재검증으로 직접 연결. `isPrivateOrSpecialIp`를 IPv4 32-bit / IPv6 128-bit `BigInt` 수치 CIDR 판정(IPv4-mapped `::ffff:0:0/96` 내장 IPv4 중첩 차단·NAT64·Teredo·6to4·CGNAT·메타데이터·멀티캐스트·예약 포함)으로 강화.
    2. **Major-2 (`src/utils/weeklyRefresh.ts`, `src/types/atlas.ts`)**: 단일 진실 공급원 `isAllowedRedirectUrl(source, candidateUrl)`을 공유해 동일 호스트/`www.` 또는(공용 멀티테넌트/호스팅 도메인 제외) 동일 조직 registrable domain 내에서만 리다이렉트를 허용하고, 출처별 명시적 `allowedRedirectHosts` 예외 구조 및 타 도메인 리다이렉트(`docs.cursor.com -> docs.grok.com`, `a.github.io -> b.github.io`) 즉시 차단·`invalid_source` 판정을 구현.
    3. **Major-3 및 Minor (`scripts/weekly-refresh-check.mjs`, `scripts/weekly-refresh-check.d.mts`, `tests/weekly-refresh.test.ts`, `tests/data-integrity.test.ts`, `docs/OPERATIONS.md`)**: 네트워크/CLI 경계 함수 export 및 직접 실행 가드, 512KB/65,536자 절단 투명 표기(`bodyTruncated`/`textTruncated`), 본문 수신 타임아웃/스트림 예외의 `fetch_failed` 격리, `--out-baseline` 원자적 임시 파일→`rename` 저장 및 `--bootstrap` 없는 덮어쓰기 거부, `--timeout-ms`/`--concurrency` 정수 범위 검증, 외부 네트워크 0건 결정적 단위 테스트 및 227개 출처·기준선 정합성 단언 추가, `docs/OPERATIONS.md` 완전 정합화.
- 검사 명령·결과·대상 SHA:
  - `gon-workflow ready .` (`46906e2d`) 및 `gon-workflow implementation-ready .`: 통과
  - `npm run verify:data && npm run verify:weekly && npm run typecheck && npm test && npm run build && npm run build:standalone`: 3개 파일 21건 통과(데이터·기준선 227/226/1/0 정합성 7건, 주간 갱신·네트워크/리다이렉트/CLI 보안 하드닝 오프라인 단위 테스트 12건, 상태 유틸 2건)
  - 실제 공개 출처 회귀 실측: `node scripts/weekly-refresh-check.mjs --live --baseline data/source-fingerprints.json --concurrency 12 --timeout-ms 15000` 227건(`invalidSource 0`, `fetchFailed 0`, `restrictedManual 1`, `unchanged 219`, `changed 7`, `allowedRedirectHosts` 추가 필요 항목 0건, 기준선 무변조) 확인
  - `file://` 오프라인 단일 HTML(`v5`) 및 `http://127.0.0.1:40695/ai-dev-atlas/` 실브라우저 검증(320px · 390px · 1440px): 전 뷰 가로 넘침 0, MiniLab 대기→실행→4조합→설정변경→재실행→초기화 DOM 검증, 검색→공식 링크·분야 이동, 콘솔 오류 0
  - 민감정보·개인 경로 스캔: 공개 커밋 대상 및 `ai-dev-atlas-preview-v5.html` 0건(`STAGED_PRIVACY_CLEAN`)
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
