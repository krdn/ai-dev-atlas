# 작업 인수인계

기준: https://github.com/krdn/ai-dev-atlas/issues

- 목표: AI로 소프트웨어 서비스를 시작·조사·설계·개발·테스트·배포·운영하는 전체 기술 지형을 목표·선행 지식·실패 원인·검증 증거로 연결한 한국어 인터랙티브 학습 지도 정적 웹 MVP 구축
- 현재 작업: [docs/tasks/1-ai-dev-atlas-mvp.md](tasks/1-ai-dev-atlas-mvp.md) (이슈 [#1](https://github.com/krdn/ai-dev-atlas/issues/1), 브랜치 `feat/ai-dev-atlas-mvp`)
- 다음 작업: Draft PR 검토 및 소유자 수용 확인 후 병합·정적 배포 여부 결정
- 작업 파일 양식: [TEMPLATE](tasks/TEMPLATE.md)
- 확정 결정:
  - React 19 + TypeScript strict + Vite 정적 SPA (`base: './'`, 회원가입·AI API 키 불필요)
  - 17개 분야·12단계 학습 순서·필수/중요/심화·중복 제거 단일 기술 카탈로그·정방향/역방향 목표 경로·공식 출처 레지스트리를 단일 데이터 원본으로 분리
  - 문헌 근거([start-context.json](start-context.json))와 미검증 사용성 가설([architecture-and-research.md](design/architecture-and-research.md))을 구분 기록
  - 주간 출처 갱신 절차는 [OPERATIONS.md](OPERATIONS.md)에 정의(중복 스케줄러 미등록, 실패·오류 시 기존 공개본 보존)
- 완료/미완료: 공개 저장소(`main` `46906e2d`)·Project(#27)·Draft PR #2(1차 `131ba8c0` + 350개 세분화·UI 개편 `94dd4ad8` + 공식 출처 전수 교정 `1eb37930` + 1차 독립 심사 보완 `e6dd156a` + 2차 독립 심사 주간 갱신기 네트워크·리다이렉트 보안 하드닝 및 결정적 단위 테스트 보강) 완료 / 소유자 시안 확인·총괄 최종 독립 재검토·병합 승인 대기(병합·운영 배포 미수행)
- 실패한 시도: `gon-workflow start`가 중앙 `github_setup.py`의 `gh project list` `--closed` 누락 버그로 중단됨 → 승인(안 B) 하에 Atlas 범위 내 보완 완료 후 `gon-workflow ready` 정식 통과
- 검증 근거: `npm run verify:data && npm run verify:weekly && npm run typecheck && npm test && npm run build && npm run build:standalone` (3파일 21건 통과, 352개 기술·227개 고유 HTTPS 출처[226 확인·1 접근 제한·0 미확인] 및 기준선 정합성, 고정 DNS `https.request` TOCTOU 제거·수치 CIDR·`isAllowedRedirectUrl` 도메인 경계·512KB/65,536자 절단 표기·원자적 기준선 보호 오프라인 단위 테스트, `--live` 227건 회귀 실측 오탐 0[`invalidSource 0`, `fetchFailed 0`, `restrictedManual 1`]), `file://` 단일 HTML 및 `http://127.0.0.1:40695/ai-dev-atlas/` 정상 응답 확인, 실제 사용자 시험 `NOT_RUN`
- 다음 행동: Draft PR #2 최신 CI 확인 후 소유자 시안 검토 및 최종 독립 리뷰·병합 여부 결정 대기
