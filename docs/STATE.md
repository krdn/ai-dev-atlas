# 작업 인수인계

기준: https://github.com/krdn/ai-dev-atlas/issues

- 목표: AI로 소프트웨어 서비스를 시작·조사·설계·개발·테스트·배포·운영하는 전체 기술 지형을 목표·선행 지식·실패 원인·검증 증거로 연결한 한국어 인터랙티브 학습 지도 정적 웹 구축 및 안전한 공개 배포 준비
- 현재 작업: [docs/tasks/3-pages-deploy-and-hardening.md](tasks/3-pages-deploy-and-hardening.md) (이슈 [#3](https://github.com/krdn/ai-dev-atlas/issues/3), 관련 [#1](https://github.com/krdn/ai-dev-atlas/issues/1), 브랜치 `feat/pages-deploy-and-hardening`)
- 이전 완료 작업: [docs/tasks/1-ai-dev-atlas-mvp.md](tasks/1-ai-dev-atlas-mvp.md) (이슈 [#1](https://github.com/krdn/ai-dev-atlas/issues/1), PR #2 `main` `dc993a8` 통합 완료)
- 다음 작업: 이슈 #3 Draft PR 독립 리뷰 및 소유자 승인 후 `main` 병합, GitHub Pages 활성화 및 `aidevatlas.krdn.net` DNS 연결
- 작업 파일 양식: [TEMPLATE](tasks/TEMPLATE.md)
- 확정 결정:
  - React 19 + TypeScript strict + Vite 정적 SPA (`base: './'`, 회원가입·AI API 키 불필요)
  - 대표 공개 도메인 `https://aidevatlas.krdn.net/`(`public/CNAME`) 구성과 동시에 `base: './'` 상대 자산 경로를 유지해 하위 경로(`/ai-dev-atlas/`) 및 오프라인 `file://` 단일 HTML 호환성 보존
  - 17개 분야·12단계 학습 순서·필수/중요/심화·352개 단일 기술 카탈로그·정방향/역방향 목표 경로·227개 공식 출처 레지스트리를 단일 데이터 원본으로 분리
  - 문헌 근거([start-context.json](start-context.json))와 미검증 사용성 가설([architecture-and-research.md](design/architecture-and-research.md))을 구분 기록
  - 주간 출처 갱신·보안 가드레일·GitHub Pages 배포/롤백 절차는 [OPERATIONS.md](OPERATIONS.md)에 정의(저장소 내 중복 정기 스케줄러 미등록, 실패·오류 시 기존 공개본 보존)
- 완료/미완료: MVP PR #2 `main`(`dc993a8`) 병합 완료; 이슈 #3 후속 보안 하드닝(IPv6 특수 대역 3종·기본 443 포트 제한·DNS 타임아웃 예산 통합·실제 Node `https.request` 로컬 TLS 통합 테스트) 및 GitHub Pages(`aidevatlas.krdn.net`) 배포 워크플로·문서 Draft PR 준비 완료 / 독립 리뷰·병합·실제 Pages 활성화·DNS 연결 대기
- 검증 근거: `npm run verify:data && npm run verify:weekly && npm run typecheck && npm test && npm run build && npm run build:standalone` (3파일 29건 오프라인 단위·실제 로컬 TLS 통합 테스트 통과, `dist/index.html` `./assets/` 상대 경로 및 `dist/CNAME` `aidevatlas.krdn.net` 확인, `--live` 227건 공식 출처 회귀 실측[`unchanged 200`, `changed 26`, `restrictedManual 1`, `invalidSource 0`, `fetchFailed 0`] 오탐 0건 확인), 실제 사람 사용자 시험 `NOT_RUN`
- 다음 행동: 이슈 #3 Draft PR 원격 CI 통과 확인 후 독립 리뷰 및 소유자 최종 승인 대기
