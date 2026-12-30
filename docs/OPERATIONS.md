# 주간 출처 갱신 및 공개 배포 운영 안내

## 1. 운영 원칙

- AI Dev Atlas의 모든 지식 콘텐츠(`src/data/`)는 UI 컴포넌트(`src/components/`)와 분리된 단일 데이터 원본으로 관리한다.
- **자동 반영·미검증 게시 금지**: `scripts/weekly-refresh-check.mjs`는 공개 데이터(`src/data/`)를 수정하는 `--write`나 자동 반영 기능을 제공하지 않는다. 실제 갱신은 **후보 리포트 출력 → 사람(또는 검토 자동화)이 원문 의미 확인 → 검토된 내용만 초안(Draft) PR로 제안 → 자동 검증·사람 승인 후 병합** 순서로만 진행한다.
- **출처 응답/지문 변동 ≠ 콘텐츠 검증 완료**: HTTP 200 응답이나 이전 지문 일치만으로 `verificationStatus: 'verified'`를 자동 부여하거나 `lastVerifiedAt` 날짜를 자동으로 앞당기지 않는다. 기본 출처 헬퍼(`s()`)도 미확인(`unverified`, `lastVerifiedAt: null`)을 기본값으로 사용한다.
- **중복 스케줄러 금지**: 매주 월요일 오전 9시 KST에 실행되는 기존 외부 주간 점검 자동화가 일정·의미 검토·Draft PR 제안의 주체이며, 이 저장소 내부에는 중복 크론/GitHub Actions 정기 스케줄러나 자동 게시 워크플로를 추가하지 않는다.
- **외부 문서 보안 경계**: 조회한 외부 HTML/텍스트는 신뢰할 수 없는 순수 데이터로만 취급해 태그·스크립트·주석을 제거한 의미 텍스트 해시(`SHA-256`) 계산에만 사용한다.

## 2. 주간 갱신 절차 (월요일 09시 KST 외부 주간 점검 연계)

1. 점검 대상: `src/data/sources/`(`sources-foundation.ts`, `sources-build.ts`, `sources-ops.ts`, `index.ts`)가 집계하는 등록된 고유 공식 HTTPS 출처 **`SOURCE_REGISTRY` 전체 227건**(`verified` 226건 · `restricted` 1건 · `unverified` 0건).
2. 주간 점검 자동화는 아래 **실제 등록 공개 출처 점검 명령**을 읽기 전용으로 실행해 후보 리포트를 생성한다.

```bash
node scripts/weekly-refresh-check.mjs \
  --live \
  --baseline data/source-fingerprints.json \
  --out-report /tmp/ai-dev-atlas-weekly-report.json
```

3. 실행 동작과 보안 하드닝 (`src/utils/weeklyRefresh.ts` 및 `scripts/weekly-refresh-net.mjs` 공유):
   - **등록 출처 전용 HTTPS 및 기본 443 포트 강제**: 등록된 `SOURCE_REGISTRY`의 공식 HTTPS URL만 조회한다(임의 URL 입력 불가, 비HTTPS·비표준 포트[`:8443`, `:8080` 등 — 기본 포트 `443` 또는 생략만 허용]·IP 리터럴·localhost·점 비정상 호스트·URL 자격증명 거부). 초기 등록 URL, 리다이렉트 경유지(`redirectChain`), 최종 URL(`finalUrl`) 모두 동일한 포트·호스트 규칙을 적용한다.
   - **DNS 재해석 TOCTOU 제거 및 수치 CIDR 차단**: 호스트당 `dns.lookup(..., { all: true })`를 1회만 수행해 모든 반환 IP를 수치 CIDR(`isPrivateOrSpecialIp`: IPv4 32-bit 사설/루프백/링크로컬·클라우드 메타데이터 `169.254.0.0/16`/CGNAT `100.64.0.0/10`/문서·벤치마크/멀티캐스트/예약, IPv6 128-bit `BigInt` 루프백/IPv4-mapped `::ffff:0:0/96` 내장 IPv4 중첩 검사/NAT64/Teredo `2001::/32`/벤치마크 `2001:2::/48`[RFC 5180]/문서 `2001:db8::/32`·`3fff::/20`[RFC 9637]/6to4 `2002::/16`/SRv6 SIDs `5f00::/16`[RFC 9602]/Discard/ULA/링크·사이트로컬/멀티캐스트)로 전수 검증한다. 사설/특수 IP가 1개라도 섞여 있으면 소켓 연결 전에 즉시 차단하고, 통과 시 `https.request`의 고정 `lookup` + `servername` TLS SNI + 인증서 호스트 검증(`rejectUnauthorized: true`) + `agent: false` 독립 커넥션 + 소켓 `remoteAddress` 재검증으로 검증된 공인 IP에만 연결한다.
   - **리다이렉트 허용 도메인·포트 경계 고정 (`isAllowedRedirectUrl`)**: 최대 5홉(`--max-redirects`, `0..10`)까지 수동 추적하며 모든 경유지와 최종 URL(`finalUrl`)이 기본 HTTPS 포트(`443`/생략)와 등록 출처의 허용 도메인 경계 안에 있어야 한다. 기본값은 동일 호스트, `www.<host>` ↔ `<host>`, 또는(공용 멀티테넌트/호스팅 도메인 `github.com`·`github.io`·`vercel.app`·`pages.dev`·`js.org`·`doi.org` 등이 아닌 경우에 한해) 동일 조직 registrable domain 하위 도메인만 허용한다. 정당한 공식 타 도메인 리다이렉트가 필요한 출처는 전역 완화 없이 해당 `SourceRecord`의 `allowedRedirectHosts`에만 명시한다.
   - **DNS 포함 전 구간 타임아웃 예산·용량 상한·절단 투명성·오류 격리**: DNS 조회(`lookupFn`)부터 TLS 핸드셰이크·응답 헤더·본문 스트리밍·다중 리다이렉트 홉까지 전체 요청 예산에 타임아웃(`--timeout-ms`, 기본 `10000`, 허용 범위 `1..300000`)을 강제하고 모든 타이머는 `finally`에서 해제한다. 동시성 제한(`--concurrency`, 기본 `8`, 허용 범위 `1..32`), 응답 원문 상한(`--max-bytes`, 기본 `512KB`, 허용 범위 `1..10485760`), 의미 텍스트 상한(`65,536자`)을 적용하며 비숫자·`NaN`·범위 밖 CLI 인자는 즉시 거부한다. 상한에서 절단된 출처는 `bodyTruncated`/`textTruncated`(`truncatedSources`)로 리포트에 투명 표기하고, DNS 조회 타임아웃·본문 수신 타임아웃·스트림 오류는 단일 출처 `fetch_failed`로 격리해 전체 리포트를 남긴 뒤 `exit 1`로 종료한다.
   - **기준선 파일 원자적 보호 (`--out-baseline`)**: `invalid_source` 또는 `fetch_failed`가 1건이라도 있으면 기준선 파일을 절대 생성·수정하지 않는다. 기존 기준선 파일 덮어쓰기는 `--bootstrap`을 명시한 경우에만 허용하며, 동일 디렉터리 임시 파일 기록·`fsync` 후 `rename`으로 원자적 저장한다.
4. 판정 상태별 처리:
   - **`restricted_manual` (사전 접근 제한 출처)**: 현재 1건(`src-nesbit-adesope-2006`, SAGE DOI HTTP 403)은 `manualReviewSources` 목록에 명시적으로 유지하며, 나머지 정상 출처의 변경 후보 생성을 막지 않는다. 자동 조회에서 200이 나오더라도 사람 확인 전까지 `restricted`와 `lastVerifiedAt: null`을 유지한다.
   - **`unchanged` (지문 동일)**: 내용 변경이 없으며, 자동 지문 일치만으로 `lastVerifiedAt`을 변경하지 않는다. 전체가 `unchanged`(+ `restricted_manual`)이면 `canCreateDraftPr: false`로 불필요한 PR을 만들지 않는다.
   - **`changed` (의미 텍스트 지문 변경)**: `changedCandidates`에 변경 출처 ID·영향 역(`impactedStationIds`)·영향 경로(`impactedGoalIds`)·절단 여부(`bodyTruncated`/`textTruncated`)를 출력한다. 사람이 실제 원문 변경 사항을 확인하고 필요한 콘텐츠·`lastVerifiedAt`·`CHANGE_LOG`·`data/source-fingerprints.json`을 수정해 **Draft PR**로 제안한다.
   - **`invalid_source` / `fetch_failed` (신규 403·5xx·누락·중복·허용 도메인/포트 밖 리다이렉트·DNS 사설 IP 차단·DNS 타임아웃·기준선 누락)**: 즉시 Fail-Closed(`preserveExistingData: true`, `canCreateDraftPr: false`, `exit 1`) 처리해 기존 공개 원본과 기준선을 보존한다.

### 사전 접근 제한 출처(`restricted_manual`) 월 1회 수동 점검 절차

- **대상**: `src-nesbit-adesope-2006` (`https://doi.org/10.3102/00346543076003413`, Nesbit & Adesope, 2006, *Review of Educational Research* — 출판사 봇 차단으로 자동 조회 시 HTTP 403).
- **점검 주기**: 매월 1회(매월 첫 영업주 기준).
- **수동 점검 항목**:
  1. 일반 웹 브라우저에서 공식 DOI(`https://doi.org/10.3102/00346543076003413`)에 직접 접속해 DOI 리다이렉트와 출판사 서지 페이지가 정상 응답하는지 확인한다.
  2. 논문 제목·저자·출판 연도(2006)·초록이 저장소 인용 내용(개념도·노드-링크 구조의 학습 유지·전이 효과 근거)과 변함없이 일치하는지 대조한다.
  3. 자동 크롤러 HTTP 403 제한이 유지되는 동안에는 과장 없이 `verificationStatus: 'restricted'`, `lastVerifiedAt: null`을 유지하고, DOI 경로 변경·정오표·대체 공식 오픈액세스 판본이 확인될 때만 검토된 Draft PR로 `src/data/sources/` 및 `verificationNote`를 갱신한다.

### 최초 기준선 생성 명령 (`--bootstrap`, 새 출처 추가 후 기준선 갱신 시)

```bash
node scripts/weekly-refresh-check.mjs \
  --live \
  --bootstrap \
  --out-baseline data/source-fingerprints.json \
  --out-report /tmp/ai-dev-atlas-bootstrap-report.json
```

> 오류가 1건이라도 있으면 `--out-baseline` 파일을 생성하거나 덮어쓰지 않으며, `--bootstrap` 없이 이미 존재하는 기준선 경로를 `--out-baseline`에 지정하면 실행을 거부한다. 특정 출처만 수동 재점검할 때는 `--source-id <id>` 옵션을 반복 지정할 수 있다.

## 3. 출처 전수 점검 현황 및 잔여 한계 (2026-12-24 기준)

- **총 고유 출처 URL**: **227건** (중복 URL 0건, 미사용 고아 출처 0건, 352개 기술·도구 및 17개 분야 전체 연결, `tests/data-integrity.test.ts`에서 개수·분포·기준선 지문 226건 일치 회귀 검증)
  - `verified` (HTTP 200 실측 확인): **226건** (`lastVerifiedAt: "2026-12-24"`)
  - `restricted` (HTTP 403 자동화 접근 제한, 월 1회 수동 확인 유지): **1건** (`src-nesbit-adesope-2006` SAGE DOI, `lastVerifiedAt: null`)
  - `unverified` (미확인): **0건**
- **기술별 출처 관계 구분 (352건: 원리 211 + 선택 도구 141)**:
  - `official` (공식 원문): **215건** (선택 도구 141건 100% 포함 + 공식 명세/표준 개념 74건)
  - `guide` (관련 해설): **110건** (개념을 직접 다루는 원저·표준 기구·엔지니어링 해설)
  - `domain_reference` (분야 참고): **27건** (단일 도구 명세가 없는 범용 실무 방법론)
- **실측 조사 중 대체 공식 근거로 교체한 7건과 사유**:
  1. `src-cursor`: `docs.cursor.com`이 무관한 외부 도메인(`docs.grok.com`)으로 리다이렉트 → 공식 홈 `https://cursor.com/` (HTTP 200)
  2. `src-openai-codex`: `developers.openai.com/codex`가 일반 문서 허브로 리다이렉트 → 공식 저장소 `https://github.com/openai/codex` (HTTP 200)
  3. `src-recharts`: `recharts.org/en-US/guide` 404 및 루트 이전 안내 → 공식 저장소 `https://github.com/recharts/recharts` (HTTP 200)
  4. `src-trivy`: `trivy.dev/latest/` 404 → 공식 가이드 `https://trivy.dev/docs/latest/guide/` (HTTP 200)
  5. `src-bash-manual`: `gnu.org/software/bash/manual/` 네트워크 도달 불가 → Bash 메인테이너 공식 미러 `https://tiswww.case.edu/php/chet/bash/bashref.html` (HTTP 200)
  6. `src-mysql`: `dev.mysql.com/doc/refman/8.4/en/` 자동 조회 403 차단 → MySQL 공식 저장소 `https://github.com/mysql/mysql-server` (HTTP 200)
  7. `src-spdx-licenses`: `opensource.org/licenses` 자동 조회 403 차단 → ISO/IEC 표준 SPDX 공식 라이선스 목록 `https://spdx.org/licenses/` (HTTP 200)
- **별도 제품 분리 추가 (2건)**: `MariaDB`(`https://mariadb.org/documentation/`, HTTP 200)와 `Valkey`(`https://valkey.io/topics/`, HTTP 200)를 `MySQL`·`Redis` 별칭에서 분리해 전용 공식 출처로 연결했다.
- **알려진 한계**:
  - `src-nesbit-adesope-2006`(SAGE DOI) 1건은 출판사 봇 차단(HTTP 403)으로 자동 지문 비교 대상에서 제외되며 월 1회 수동 확인 항목(`restricted_manual`)으로 유지된다.
  - 512KB / 65,536자 상한을 넘는 초대형 단일 페이지 명세는 앞부분 상한 구간까지만 지문을 계산하므로(`truncatedSources`에 표시), 문서 말미만 소폭 수정된 경우에는 지문이 변하지 않을 수 있다.
  - 환승 노선도 및 역방향 복구 시나리오의 학습자 사용성 가설(H1~H4)은 실제 사람 사용자 시험 전(`NOT_RUN`) 상태다.

## 4. 격리된 결정적 검증 (CI 포함, 외부 네트워크 0건) vs 실제 외부 HTTP 점검 (CI 제외)

- **오프라인 결정적 검증 (CI 필수 게이트)**: 공격·SSRF·DNS rebinding·무관 도메인/비표준 포트 리다이렉트·DNS/본문 타임아웃·실제 Node `https.request` + 로컬 임시 TLS 서버 핸드셰이크(SNI/SAN·`remoteAddress` 재검증·`agent: false` 소켓 격리)·기준선 보호 재현은 외부 사이트로 요청을 보내지 않고 100% 오프라인 격리 테스트(`tests/weekly-refresh.test.ts`, `tests/data-integrity.test.ts`, `tests/state-utils.test.ts`)로만 검증한다.
- **실제 외부 HTTP 점검 (`--live`, CI 제외)**: 외부 네트워크 상태와 원격 서버 응답 변동에 의존하므로 기본 PR/배포 CI에는 포함하지 않고, 주간 점검 및 출처 회귀 확인 시에만 읽기 전용으로 실행한다.
- **주간 검증기 CI 연결 시 보안 가드레일**: 향후 `weekly-refresh-check.mjs --live`를 GitHub Actions 워크플로에서 실행할 경우에는 반드시 다음 3가지 원칙을 강제한다.
  1. **GitHub 호스팅 러너(`runs-on: ubuntu-latest`) 전용**: 내부 사설망이나 호스트 자원에 접근 가능한 **self-hosted runner 사용을 절대 금지**한다.
  2. **최소 권한 고정**: 워크플로 및 잡 `GITHUB_TOKEN` 권한을 `permissions: contents: read`로 제한하고 자동 쓰기·푸시를 금지한다.
  3. **시크릿 미주입**: PAT, 클라우드 자격증명, 외부 API 키 등 어떠한 시크릿도 해당 잡 환경변수에 주입하지 않는다.

```bash
npm run verify:data
npm run verify:weekly
npm run typecheck
npm run test
npm run build
npm run build:standalone -- --out /tmp/ai-dev-atlas-standalone-check.html
```

## 5. GitHub Pages 공개 배포 파이프라인 및 커스텀 도메인(`aidevatlas.krdn.net`) 운영

### 배포 주소 및 경로 호환성

- **대표 공개 주소**: `https://aidevatlas.krdn.net/` (`public/CNAME` → 빌드 시 `dist/CNAME` 자동 포함, `index.html` `canonical` 및 `og:url` 기준)
- **다중 경로 무회귀 호환**: `vite.config.ts`는 `base: './'` 상대 경로를 유지하므로 커스텀 도메인 루트(`https://aidevatlas.krdn.net/`), GitHub Pages 기본 하위 경로(`https://krdn.github.io/ai-dev-atlas/`), 로컬 서브패스 미리보기, 오프라인 `file://` 단일 HTML 시안 모두에서 정적 자산과 공유 URL(`?goal=...&station=...`)이 깨지지 않고 동작한다.

### 배포 워크플로 구조 (`.github/workflows/deploy-pages.yml`)

- **실행 조건**: `main` 브랜치 `push` 및 수동 `workflow_dispatch`에서만 트리거되며, `pull_request` 이벤트에서는 절대 실행되지 않는다. 또한 `deploy` 잡에 `if: github.ref == 'refs/heads/main'` 조건을 두어 `workflow_dispatch`가 타 브랜치에서 수동 실행되더라도 실제 Pages 배포는 차단한다.
- **동시성 보호 (워크플로 최상위 조건부 격리 및 역전 경합 차단)**: 워크플로 **최상위(workflow-level)** 에 조건부 `concurrency`(`group: ${{ github.ref == 'refs/heads/main' && 'pages' || format('pages-non-main-{0}', github.run_id) }}`, `cancel-in-progress: false`)를 두어 `main` 실행은 `build` → `deploy` 전 구간을 단일 `pages` 그룹으로 직렬화한다. 이를 통해 진행 중인 `main` 배포가 도중에 취소되지 않게 보호하고, 선행 커밋 빌드가 뒤늦게 끝나 대기 중인 최신 `main` 배포(연속 `push` 또는 롤백 커밋)를 대기열에서 밀어내는 역전 경합을 원천 차단한다. 동시에 비-`main` 브랜치의 수동 `workflow_dispatch` 빌드 검증 실행은 `pages-non-main-<run_id>` 독립 그룹으로 분리되어 `main` 배포 동시성 큐(`pages`)를 점유하거나 가로막지 않는다.
- **액션 커밋 SHA 고정 및 최소 권한 분리 (`ubuntu-latest` 전용, 시크릿 미주입)**:
  - `.github/workflows/deploy-pages.yml`과 `.github/workflows/ci.yml`의 모든 GitHub Actions 참조(`actions/checkout`, `actions/setup-node`, `actions/upload-pages-artifact`, `actions/deploy-pages`)는 가변 메이저 태그 대신 검증된 40자 커밋 SHA와 버전 주석(`# vX.Y.Z`, Node 24 런타임 기준)으로 고정해 공급망 변조 위험을 차단하고 Dependabot의 SHA 갱신을 지원한다.
  - `build` 잡 (`permissions: contents: read`): SHA 고정 `actions/checkout` (`v7.0.1`, `persist-credentials: false`) 및 `actions/setup-node` (`v7.2.0`)로 `npm ci` 후 결정적 검증 게이트(`verify:data`, `verify:weekly`, `typecheck`, `test`, `build`)를 선행 실행하고, `dist/.nojekyll` 생성 및 `dist/index.html`(`./assets/` 상대 경로)·`dist/CNAME`(`aidevatlas.krdn.net`) 검증을 통과한 뒤 SHA 고정 `actions/upload-pages-artifact` (`v5.0.1`, `include-hidden-files: true`로 `dist/.nojekyll`을 포함하고 `.git`/`.github`은 계속 제외)로 아티팩트를 업로드한다(`contents: read` 최소 권한 잡에서 `getPages()` HTTP 403을 유발할 수 있는 `actions/configure-pages`는 사용하지 않는다).
  - `deploy` 잡 (`if: github.ref == 'refs/heads/main'`, `needs: build`, `permissions: { pages: write, id-token: write }`, `environment: github-pages`): SHA 고정 `actions/deploy-pages` (`v5.0.1`)로 업로드된 정적 아티팩트만 게시한다(`--live` 외부 크롤러 미실행).

### GitHub Pages 설정 및 Cloudflare DNS(`krdn.net`) 연결 절차

GitHub Actions 커스텀 워크플로(`upload-pages-artifact` → `deploy-pages`) 배포에서는 빌드 산출물 내 `dist/CNAME` 파일만으로 GitHub Pages의 커스텀 도메인이 자동 바인딩되지 않는다. 서브도메인 탈취(subdomain takeover)를 막고 안전하게 공개를 활성화하기 위해 반드시 **DNS `CNAME` 등록 전**에 아래 순서로 설정한다.

> **첫 `main` 병합 시 Pages Source 선설정 유의사항**: `.github/workflows/deploy-pages.yml`을 `main`에 **처음 병합하기 전**에 저장소 `Settings → Pages → Build and deployment`의 Source가 **GitHub Actions**로 설정되어 있어야 한다. Source가 미설정(또는 레거시 브랜치 배포) 상태인 채로 첫 `main` 병합이 일어나면 `push`로 자동 실행된 `Deploy GitHub Pages` 워크플로의 `deploy` 잡(`actions/deploy-pages`)이 Pages 사이트 미활성화 오류(예: `Get Pages site failed` / HTTP 404)로 실패할 수 있다. 이 경우 저장소 `Settings → Pages`에서 Source를 **GitHub Actions**로 먼저 전환한 뒤, Actions 탭에서 `main` 브랜치 기준으로 `workflow_dispatch`를 수동 재실행해 첫 배포를 완료한다.

1. **TXT 도메인 소유권 사전 검증 (서브도메인 탈취 방지 필수 단계)**: GitHub 계정/조직 `Settings → Pages → Verified domains`에서 `aidevatlas.krdn.net`(또는 상위 `krdn.net`) 소유권 검증용 TXT 레코드(`_github-pages-challenge-...`)를 발급받아 Cloudflare DNS에 먼저 등록하고 검증 완료 상태를 확인한다.
2. **GitHub `Settings → Pages` 소스 및 커스텀 도메인 선행 바인딩 (`DNS CNAME` 등록 전 및 첫 `main` 병합 전 수행)**: 저장소 `Settings → Pages → Build and deployment`의 Source를 **GitHub Actions**로 설정하고, 같은 화면의 **Custom domain** 항목에 `aidevatlas.krdn.net`을 먼저 입력·저장해 이 저장소에 도메인을 선점 바인딩한다.
3. **Cloudflare `CNAME` 레코드 등록**: 저장소 바인딩 직후 `krdn.net` 영역에 `CNAME` 레코드 `aidevatlas` → `krdn.github.io`를 추가한다. GitHub Pages의 Let's Encrypt 초기 TLS 인증서 발급과 주기적 자동 갱신이 프록시 간섭 없이 완료되도록 프록시 상태는 **DNS only (회색 구름)** 로 설정하는 것을 권장한다.
4. **첫 `main` 배포 확인 및 HTTPS 강제**: `main` 배포와 TLS 인증서 발급이 완료되면 저장소 `Settings → Pages`에서 **Enforce HTTPS(HTTPS 강제)** 옵션을 활성화한다.

### 수동 재배포 및 롤백 절차

- **수동 재배포**: 일시적 GitHub Pages 인프라 지연 등으로 재배포가 필요할 때는 GitHub Actions 탭에서 `Deploy GitHub Pages` 워크플로를 선택해 반드시 **`main` 브랜치 기준**으로 `workflow_dispatch`를 실행한다.
- **롤백(`git revert`, 병합 방식별 구분)**: `main`에 반영된 변경에서 화면·데이터 회귀가 발견되면 강제 푸시(`git push --force`)를 사용하지 않고 병합 커밋 유형에 맞춰 되돌림 커밋 PR을 생성한다.
  - **스쿼시 병합 커밋(단일 부모)** 인 경우: `git revert <squash-sha>`
  - **일반 병합 커밋(2부모 merge commit)** 인 경우: `git revert -m 1 <merge-sha>` (또는 GitHub PR 화면의 **Revert** 버튼 사용)
  - **리베이스 병합(Rebase and merge, 다중 선형 커밋)** 인 경우: 하나의 PR이 여러 선형 커밋으로 `main`에 반영되므로 마지막 커밋 1개만 되돌리면 부분 롤백이 남는다. 먼저 `git log --oneline <oldest>^..<newest>`로 해당 PR이 유입한 가장 오래된 커밋(`<oldest>`)부터 최신 커밋(`<newest>`)까지의 범위를 확인한 뒤 전체 범위를 역순으로 되돌린다.
    - 커밋별 되돌림 이력을 유지할 때: `git revert <oldest>^..<newest>`
    - 단일 롤백 커밋으로 묶어 PR을 올릴 때: `git revert --no-commit <oldest>^..<newest> && git commit -m "revert: <롤백 요약>"`
  - 되돌림 PR이 CI를 통과해 `main`에 병합되면 `deploy-pages.yml`이 검증 게이트를 거쳐 직전 정상 정적 번들로 자동 재배포한다.
