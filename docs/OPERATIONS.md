# 주간 출처 갱신 및 운영 안내

## 1. 운영 원칙

- AI Dev Atlas의 모든 지식 콘텐츠(`src/data/`)는 UI 컴포넌트(`src/components/`)와 분리된 단일 데이터 원본으로 관리한다.
- **자동 반영·미검증 게시 금지**: `scripts/weekly-refresh-check.mjs`는 공개 데이터(`src/data/`)를 수정하는 `--write`나 자동 반영 기능을 제공하지 않는다. 실제 갱신은 **후보 리포트 출력 → 사람(또는 검토 자동화)이 원문 의미 확인 → 검토된 내용만 초안(Draft) PR로 제안 → 자동 검증·사람 승인 후 병합** 순서로만 진행한다.
- **출처 응답/지문 변동 ≠ 콘텐츠 검증 완료**: HTTP 200 응답이나 이전 지문 일치만으로 `verificationStatus: 'verified'`를 자동 부여하거나 `lastVerifiedAt` 날짜를 자동으로 앞당기지 않는다. 기본 출처 헬퍼(`s()`)도 미확인(`unverified`, `lastVerifiedAt: null`)을 기본값으로 사용한다.
- **중복 스케줄러 금지**: 매주 월요일 오전 9시 KST에 실행되는 기존 Orca 자동화가 일정·의미 검토·Draft PR 제안의 주체이며, 이 저장소 내부에는 중복 크론/GitHub Actions 스케줄러나 자동 게시 워크플로를 추가하지 않는다.
- **외부 문서 보안 경계**: 조회한 외부 HTML/텍스트는 신뢰할 수 없는 순수 데이터로만 취급해 태그·스크립트·주석을 제거한 의미 텍스트 해시(`SHA-256`) 계산에만 사용한다.

## 2. 주간 갱신 절차 (기존 월요일 09시 KST Orca 자동화 연계)

1. 점검 대상: `src/data/sources/`(`sources-foundation.ts`, `sources-build.ts`, `sources-ops.ts`, `index.ts`)가 집계하는 등록된 고유 공식 HTTPS 출처 **`SOURCE_REGISTRY` 전체 227건**(`verified` 226건 · `restricted` 1건 · `unverified` 0건).
2. 기존 월요일 09시 Orca 자동화는 아래 **실제 등록 공개 출처 점검 명령**을 실행해 후보 리포트를 생성한다.

```bash
node scripts/weekly-refresh-check.mjs \
  --live \
  --baseline data/source-fingerprints.json \
  --out-report /tmp/ai-dev-atlas-weekly-report.json
```

3. 실행 동작과 보안 제한 (`src/utils/weeklyRefresh.ts`와 단일 판정 로직 공유):
   - 등록된 `SOURCE_REGISTRY`의 공식 HTTPS URL만 조회한다(임의 URL 입력 불가).
   - 리다이렉트를 수동 추적(`redirect: 'manual'`, 최대 5홉)하며 **모든 경유지와 최종 URL(`finalUrl`)**에 HTTPS·사설/루프백/메타데이터 IP·DNS 사설 IP 차단 검사를 적용한다.
   - 요청당 타임아웃(기본 10초)과 응답 본문 용량 상한(기본 512KB)을 적용한다.
   - 오류(`invalid_source` 또는 `fetch_failed`)가 1건이라도 발생하면 **비정상 종료(exit 1)**하고 기존 공개본과 기준선을 100% 보존한다.
4. 판정 상태별 처리:
   - **`restricted_manual` (사전 접근 제한 출처)**: 현재 1건(`src-nesbit-adesope-2006`, SAGE DOI HTTP 403)은 `manualReviewSources` 목록에 명시적으로 유지하며, 나머지 정상 출처의 변경 후보 생성을 막지 않는다. 자동 조회에서 200이 나오더라도 사람 확인 전까지 `restricted`와 `lastVerifiedAt: null`을 유지한다.
   - **`unchanged` (지문 동일)**: 내용 변경이 없으며, 자동 지문 일치만으로 `lastVerifiedAt`을 변경하지 않는다. 전체가 `unchanged`(+ `restricted_manual`)이면 `canCreateDraftPr: false`로 불필요한 PR을 만들지 않는다.
   - **`changed` (의미 텍스트 지문 변경)**: `changedCandidates`에 변경 출처 ID·영향 역(`impactedStationIds`)·영향 경로(`impactedGoalIds`)를 출력한다. 사람이 실제 원문 변경 사항을 확인하고 필요한 콘텐츠·`lastVerifiedAt`·`CHANGE_LOG`·`data/source-fingerprints.json`을 수정해 **Draft PR**로 제안한다.
   - **`invalid_source` / `fetch_failed` (신규 403·5xx·누락·중복·잘못된 리다이렉트·기준선 누락)**: 즉시 Fail-Closed(`preserveExistingData: true`, `canCreateDraftPr: false`, exit 1) 처리해 기존 공개 원본을 보존한다.

### 최초 기준선 생성 명령 (`--bootstrap`, 새 출처 추가 후 기준선 갱신 시)

```bash
node scripts/weekly-refresh-check.mjs \
  --live \
  --bootstrap \
  --out-baseline data/source-fingerprints.json \
  --out-report /tmp/ai-dev-atlas-bootstrap-report.json
```

> 오류가 1건이라도 있으면 `--out-baseline` 파일을 생성하거나 덮어쓰지 않는다. 특정 출처만 수동 재점검할 때는 `--source-id <id>` 옵션을 반복 지정할 수 있다.

## 3. 출처 전수 점검 현황 (2026-12-24 실측 기준)

- **총 고유 출처 URL**: **227건** (중복 URL 0건, 미사용 고아 출처 0건, 352개 기술·도구 및 17개 분야 전체 연결)
  - `verified` (HTTP 200 실측 확인): **226건** (`lastVerifiedAt: "2026-12-24"`)
  - `restricted` (HTTP 403 자동화 접근 제한, 수동 확인 유지): **1건** (`src-nesbit-adesope-2006` SAGE DOI, `lastVerifiedAt: null`)
  - `unverified` (미확인): **0건**
- **기술별 출처 관계 구분 (352건: 원리 211 + 선택 도구 141)**:
  - `official` (공식 원문): **215건** (선택 도구 141건 100% 포함 + 공식 명세/표준 개념 74건)
  - `guide` (관련 해설): **110건** (개념을 직접 다루는 원저·표준 기구·엔지니어링 해설)
  - `domain_reference` (분야 참고): **27건** (단일 도구 명세가 없는 범용 실무 방법론)
- **실측 조사 중 대체 공식 근거로 교체한 7건과 사유**:
  1. `src-cursor`: `docs.cursor.com`이 무관한 도메인(`docs.grok.com`)으로 리다이렉트 → 공식 홈 `https://cursor.com/` (HTTP 200)
  2. `src-openai-codex`: `developers.openai.com/codex`가 일반 문서 허브로 리다이렉트 → 공식 저장소 `https://github.com/openai/codex` (HTTP 200)
  3. `src-recharts`: `recharts.org/en-US/guide` 404 및 루트 이전 안내 → 공식 저장소 `https://github.com/recharts/recharts` (HTTP 200)
  4. `src-trivy`: `trivy.dev/latest/` 404 → 공식 가이드 `https://trivy.dev/docs/latest/guide/` (HTTP 200)
  5. `src-bash-manual`: `gnu.org/software/bash/manual/` 네트워크 도달 불가 → Bash 메인테이너 공식 미러 `https://tiswww.case.edu/php/chet/bash/bashref.html` (HTTP 200)
  6. `src-mysql`: `dev.mysql.com/doc/refman/8.4/en/` 자동 조회 403 차단 → MySQL 공식 저장소 `https://github.com/mysql/mysql-server` (HTTP 200)
  7. `src-spdx-licenses`: `opensource.org/licenses` 자동 조회 403 차단 → ISO/IEC 표준 SPDX 공식 라이선스 목록 `https://spdx.org/licenses/` (HTTP 200)
- **별도 제품 분리 추가 (2건)**: `MariaDB`(`https://mariadb.org/documentation/`, HTTP 200)와 `Valkey`(`https://valkey.io/topics/`, HTTP 200)를 `MySQL`·`Redis` 별칭에서 분리해 전용 공식 출처로 연결했다.

## 4. 격리된 결정적 검증 (CI 포함) vs 실제 외부 HTTP 점검 (CI 제외)

- 외부 HTTP 조회(`--live`)는 네트워크·외부 서버 상태에 따라 비결정적이므로 **GitHub Actions CI 필수 조건에 넣지 않는다**.
- 대신 CI와 로컬 표준 검증에서는 외부 네트워크 없이 격리된 픽스처와 단위 테스트로 `changed`·`unchanged`·`restricted_manual`·`invalid_source`·`fetch_failed`·부트스트랩·리다이렉트 차단·확인일 보존을 결정적으로 검증한다.

```bash
npm run verify:data
npm run verify:weekly
npm run typecheck
npm run test
npm run build
npm run build:standalone -- --out /tmp/ai-dev-atlas-standalone-check.html
```

## 5. 배포 경로 호환성

- Vite 빌드는 `base: './'` 상대 경로를 사용한다.
- 정적 호스팅 루트(`/`)뿐 아니라 GitHub Pages 하위 경로(`/ai-dev-atlas/`)나 임의 서브디렉터리에서도 자산·링크·공유 URL이 깨지지 않고 동작한다.
