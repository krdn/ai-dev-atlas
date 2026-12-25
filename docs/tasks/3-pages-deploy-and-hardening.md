# 작업: 이슈 #3 주간 검증기 네트워크·TLS 후속 하드닝 및 GitHub Pages(`aidevatlas.krdn.net`) 배포 준비

기준 이슈: https://github.com/krdn/ai-dev-atlas/issues/3

- 상태: 검증 대기
- 목표·완료 조건:
  1. `scripts/weekly-refresh-net.mjs`의 `isPrivateOrSpecialIp` IPv6 128-bit CIDR 판정에 `2001:2::/48`(RFC 5180), `3fff::/20`(RFC 9637), `5f00::/16`(RFC 9602) 3개 특수 대역과 경계·인접 공인 IPv6 단위 테스트 추가
  2. `src/utils/weeklyRefresh.ts` 및 `scripts/weekly-refresh-net.mjs` 단일 진실 공급원에서 기본 HTTPS 포트(`443` 또는 생략)만 허용하고 동일 호스트 비표준 포트 리다이렉트(`:8443` 등)를 `invalid_source`(`exit 1`, 기준선 보존)로 차단
  3. `--timeout-ms` 예산을 DNS 조회(`lookupFn`) 단계와 다중 리다이렉트 홉까지 통합 적용하고(`finally` 타이머 해제), DNS 타임아웃 시 크래시 없이 개별 `fetch_failed`로 격리
  4. CLI 비노출 내부 테스트 DI를 통해 실제 Node `https.request` 소켓 + 로컬 임시 자체서명 TLS 서버(`127.0.0.1:0`) 상대로 단일 DNS 피닝·SNI/SAN 불일치 거부·소켓 `remoteAddress` 재검증 차단·302 타 도메인/비표준 포트 차단 및 `agent: false` 커넥션 격리 오프라인 통합 테스트 검증
  5. GitHub Pages 배포 워크플로(`.github/workflows/deploy-pages.yml`), 커스텀 도메인 `public/CNAME`(`aidevatlas.krdn.net`), `index.html` 메타데이터(`canonical`, Open Graph, 인라인 SVG 데이터 URI 파비콘), 공유 URL 루트/서브패스 호환 테스트 및 `README.md`·`docs/OPERATIONS.md`(Cloudflare DNS·보안 가드레일·`restricted_manual` 월 1회 수동 점검·롤백 절차) 정비
  6. 결정적 검증 전수 통과, 227개 공식 출처 읽기 전용 `--live` 회귀 실측 오탐 0건 확인, 민감정보·사적 경로 0건 스캔 후 Draft PR 제출 및 원격 CI 통과 확인
- 기존 구현·확인한 증거 / 이번에 남은 변경:
  - 완료: MVP 및 주간 출처 검증기 1·2차 보안 하드닝이 `main`(`dc993a8`)에 통합 완료됨.
  - 이번 변경: 이슈 #3 비차단 후속 보안·통합 테스트 4건과 GitHub Pages(`aidevatlas.krdn.net`) 정적 배포 파이프라인·문서 준비를 Draft PR로 구현.
- 허용된 작업·제외 범위:
  - 허용: `feat/pages-deploy-and-hardening` 브랜치에서의 코드·테스트·워크플로·문서 변경 및 Draft PR 오픈.
  - 제외: `main` 병합, Draft 해제, 실제 GitHub Pages 활성화(`POST /pages`), 저장소 `homepage` 설정 변경, 실제 Cloudflare DNS 변경, 강제 푸시.
- 동작·공통 서비스·수정 파일의 소유권 / 후속 이관 이슈: `scripts/weekly-refresh-net.mjs`, `scripts/weekly-refresh-check.mjs`, `scripts/weekly-refresh-check.d.mts`, `scripts/build-standalone-preview.mjs`, `src/utils/weeklyRefresh.ts`, `src/utils/urlState.ts`, `tests/weekly-refresh.test.ts`, `tests/state-utils.test.ts`, `public/CNAME`, `index.html`, `.github/workflows/deploy-pages.yml`, `.github/workflows/ci.yml`, `README.md`, `docs/OPERATIONS.md`, `docs/STATE.md`.
- 선행 이슈·native 관계 / 착수에 필요한 검증·통합·수용 조건: 이슈 #1 MVP PR #2(`dc993a8`) `main` 통합 완료.
- 이슈 / PR / 설계 원격 링크:
  - 이슈: https://github.com/krdn/ai-dev-atlas/issues/3 (관련: https://github.com/krdn/ai-dev-atlas/issues/1)
  - 운영·보안 문서: `docs/OPERATIONS.md`
- 작업 브랜치 / 기준선·마지막 확인 SHA: `feat/pages-deploy-and-hardening` (기준선 `main` `dc993a8`)
- 해당 변경의 사용자 수용 대상·답변 근거 / 최종 통합 수용과의 구분: 검토용 Draft PR 및 원격 CI 통과까지 제출하며, 최종 병합·GitHub Pages 활성화·Cloudflare DNS 연결은 독립 검토 및 소유자 승인 후 진행.

## 먼저 읽을 자료

- `docs/OPERATIONS.md`
- `src/utils/weeklyRefresh.ts` (`isValidOfficialHttpsUrl`, `isAllowedRedirectUrl`, `evaluateWeeklyRefresh`)
- `scripts/weekly-refresh-net.mjs` (`isPrivateOrSpecialIp`, `assertPublicDns`, `requestHttpsPinned`, `fetchRegisteredSource`)
- `.github/workflows/deploy-pages.yml`, `.github/workflows/ci.yml`

## 현재 결과

- 완료한 변경:
  - IPv6 특수 대역 3종(`2001:2::/48`, `3fff::/20`, `5f00::/16`) 차단, 기본 HTTPS 포트(`443`/생략) 단일 진실 공급원 강제, DNS 조회 포함 요청 타임아웃 예산 통합(`finally` 타이머 해제), 실제 Node `https.request` + 로컬 임시 TLS 서버 오프라인 통합 테스트 추가
  - `.github/workflows/deploy-pages.yml` 최소 권한 Pages 배포 워크플로, `public/CNAME`(`aidevatlas.krdn.net`), `index.html` `canonical`/Open Graph/인라인 SVG 파비콘, 루트 커스텀 도메인·서브패스·`file://` 공유 URL 테스트, `README.md`·`docs/OPERATIONS.md` 운영 절차 반영
- 검사 명령·결과·대상 SHA: 로컬 결정적 검증(`verify:data`, `verify:weekly`, `typecheck`, `test` 3파일 29건, `build`, `build:standalone`) 전수 통과 및 227개 공식 출처 읽기 전용 `--live` 회귀 실측(`total 227`, `unchanged 200`, `changed 26`, `restrictedManual 1`, `invalidSource 0`, `fetchFailed 0`, 기준선 무변조) 확인
- 미검증·남은 작업:
  - 실제 사람 사용자 대상 사용성 테스트 과제(H1~H4): `NOT_RUN`
  - 독립 리뷰 완료 및 소유자 승인 후 `main` 병합, GitHub Pages `GitHub Actions` 소스 활성화, Cloudflare DNS(`aidevatlas.krdn.net`) 연결
- 실패·차단 원인과 반복하지 않을 시도: 로컬 TLS 통합 테스트에서 TLS 1.3 핸드셰이크 거부 시 서버 `secureConnection` 이벤트보다 클라이언트 인증서 거부가 먼저 종료될 수 있어 `SNICallback`으로 ClientHello SNI를 결정적으로 수집하도록 구성함.
- 결정과 이유·보존할 사용자 변경: 커스텀 도메인(`aidevatlas.krdn.net`)용 `public/CNAME`을 추가하되 `vite.config.ts`의 `base: './'` 상대 경로를 유지해 루트 도메인·하위 경로(`/ai-dev-atlas/`)·오프라인 `file://` 3곳 모두에서 무회귀 동작을 보장함.

## 다음 행동

Draft PR 원격 CI(`CI / verify`, `Workflow configuration`) 통과 확인 후 독립 리뷰 및 소유자 병합·Pages 활성화 결정을 기다린다.

## 새 세션 시작 문구

> docs/STATE.md와 이 작업 파일을 읽고, 먼저 읽을 자료 및 관련 이슈·PR·CI를 확인해 다음 행동부터 이어가줘. 이전 대화와 전체 파일은 다시 읽지 말고, 필요한 부분만 추가로 확인해.
