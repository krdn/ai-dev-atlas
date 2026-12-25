# AI Dev Atlas

AI로 소프트웨어 서비스를 **시작 · 조사 · 설계 · 개발 · 테스트 · 배포 · 운영 · 복구 · 최적화 · AI 제품 · 프로젝트 관리**하는 전체 기술 지형을 목표·선행 지식·실패 원인·검증 증거로 연결한 한국어 반응형 정적 학습 지도입니다.

- 대표 공개 주소(GitHub Pages 커스텀 도메인 구성): `https://aidevatlas.krdn.net/`
- 회원가입, 백엔드 서버, 유료 AI API 키 없이 브라우저에서 바로 동작합니다.
- `base: './'` 상대 경로 빌드를 사용해 커스텀 도메인 루트(`https://aidevatlas.krdn.net/`)뿐 아니라 GitHub Pages 기본 하위 경로(`https://krdn.github.io/ai-dev-atlas/`) 및 오프라인 `file://` 단일 HTML에서도 그대로 동작합니다.
- 실제 AGI를 자처하지 않으며, 모든 시나리오 예시는 가상의 서비스(**동네 행사 신청 앱**)만 사용합니다.

## 주요 기능

- **환승 노선도 + 목록으로 보기**: 17개 분야를 5개 호선으로 시각화하고, 색상 외 선 모양·역 기호·키보드 roving tabindex·표 목록을 함께 제공합니다.
- **정방향 제작 & 역방향 사고 복구 경로**: 일상어 목표(`첫 서비스 만들기`, `신청이 두 번 됐어요`, `배포 후 502가 나요` 등)를 바꾸면 같은 지도에서 추천 경로와 다음 할 일이 전환되며, 중복 신청 시나리오에서는 2회 요청 미니 실험으로 방어 계층별 결과 차이를 직접 확인할 수 있습니다.
- **17개 분야 352개 세분화 카탈로그 + 227개 공식 출처 레지스트리**: 서로 다른 개념·도구를 뭉뚱그리지 않고 개별 항목(원리 211 + 선택 도구 141)으로 정의하고, 227개 고유 HTTPS 출처(HTTP 200 실측 226건 · 접근 제한 1건)를 `공식 원문`·`관련 해설`·`분야 참고`로 구분해 연결합니다. 12단계 추천 순서·핵심 15개 우선순위·선택 7단계 성장 가이드를 함께 제공합니다.
- **자가 실습 · 진척 복원 · 안전한 공유**: 각 역의 1문항 실습과 오답 피드백, `localStorage` 진척 복원, 커스텀 도메인 루트·서브패스 웹 쿼리 및 `file://` 로컬 파일 사적 경로 미노출 공유를 지원합니다.
- **오프라인 단일 HTML 미리보기 & 주간 갱신 검증**: `node scripts/build-standalone-preview.mjs`로 별도 서버 없이 열리는 단일 HTML 시안을 생성할 수 있으며, 주간 공식 출처 대조는 조회 실패·비정상 출처 시 기존 공개본을 보존합니다([docs/OPERATIONS.md](docs/OPERATIONS.md)).

## 로컬 실행 및 검증

```bash
npm ci
npm run verify:data
npm run verify:weekly
npm run typecheck
npm run test
npm run build
npm run dev
```

## 공개 배포 파이프라인 (GitHub Pages)

- **배포 워크플로**: [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) (GitHub Actions 커스텀 배포에서는 `dist/CNAME`만으로 도메인이 자동 바인딩되지 않으므로, DNS `CNAME` 등록 전에 TXT 도메인 소유권 검증 및 저장소 `Settings → Pages`에서 Source `GitHub Actions`·Custom domain `aidevatlas.krdn.net` 설정을 먼저 완료한 뒤 공개 서빙)
- **자동 검증 후 배포**: `main` 브랜치 반영(`push`) 시 결정적 검증 게이트(`verify:data`, `verify:weekly`, `typecheck`, `test`, `build`, `./assets/` 상대 경로·`dist/CNAME`·`dist/.nojekyll` 확인)가 모두 통과하고 `github.ref == 'refs/heads/main'`이 확인될 때만 `github-pages` 환경으로 배포됩니다. PR 이벤트나 비기본 브랜치에서는 배포가 실행되지 않습니다.
- **수동 재배포 및 롤백**: 일시적 배포 재시도는 Actions의 `workflow_dispatch`(`main` 브랜치)로 수동 실행하며, 배포된 변경에 문제가 있을 때는 스쿼시 병합 커밋은 `git revert <squash-sha>`, 일반 병합 커밋은 `git revert -m 1 <merge-sha>`(또는 GitHub PR의 Revert 버튼)로 되돌림 PR을 만들어 `main`에 반영해 이전 정상 번들로 롤백합니다. 상세 DNS·보안 절차는 [docs/OPERATIONS.md](docs/OPERATIONS.md)를 참고하세요.

## 문서

- 연구 근거 및 설계·사용성 가설: [docs/design/architecture-and-research.md](docs/design/architecture-and-research.md)
- 1차 문헌 확인 기록: [docs/start-context.json](docs/start-context.json)
- 주간 출처 갱신 및 배포 운영 안내: [docs/OPERATIONS.md](docs/OPERATIONS.md)
- 작업 기록 및 인수인계: [docs/STATE.md](docs/STATE.md), [docs/tasks/3-pages-deploy-and-hardening.md](docs/tasks/3-pages-deploy-and-hardening.md)
