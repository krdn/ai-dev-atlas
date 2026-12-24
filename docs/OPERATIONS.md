# 주간 출처 갱신 및 운영 안내

## 1. 운영 원칙

- AI Dev Atlas의 모든 지식 콘텐츠(`src/data/`)는 UI 컴포넌트(`src/components/`)와 분리된 단일 데이터 원본으로 관리한다.
- **미검증 정보 자동 게시 금지**: 공식 출처 대조 결과는 항상 검토 가능한 **초안(Draft) PR**로만 제안하며, 사람의 확인과 자동 무결성 검증을 통과하기 전에는 `main`에 병합하거나 게시하지 않는다.
- 주간 자동화(매주 월요일 오전 9시 KST)는 별도 외부 스케줄러에 이미 등록되어 있으므로 **이 저장소 내부에 중복 크론 스케줄러를 추가하지 않는다**.

## 2. 주간 갱신 절차 및 검증 대상

1. 공식 출처 레지스트리(`src/data/sources/sources-foundation.ts`, `sources-build.ts`, `sources-ops.ts`, `index.ts`가 집계하는 `SOURCE_REGISTRY`)에 등록된 모든 고유 HTTPS URL(현재 **225건**: `verified` 224건 · `restricted` 1건 · `unverified` 0건)을 조회해 HTTP 상태·리다이렉트·문서 제목·지문 변화를 대조한다.
   - `verificationStatus: 'restricted'` 항목(현재 1건: `src-nesbit-adesope-2006`, SAGE DOI HTTP 403)은 `lastVerifiedAt: null`로 표기하며, 자동 조회만으로 확인 완료 처리하지 않고 수동 점검 대상으로 유지한다.
2. 변경 감지 결과에 따라 아래와 같이 처리한다.
   - **무변경 (`unchanged`)**: 이전 지문과 일치하고 HTTP 2xx가 확인된 경우에만 `lastVerifiedAt` 갱신 후보로 기록하며, 실제 내용 변경이 없으면 불필요한 PR을 만들지 않는다.
   - **유효한 변경 (`changed`)**: 변경된 공식 출처 ID, 영향받는 학습 역(`impactedStationIds`)과 목표 경로(`impactedGoalIds`), 변경 이력 항목 초안을 생성해 Draft PR로 제안한다. 사람 검토 전까지 변경 항목의 `lastVerifiedAt`은 앞당기지 않는다.
   - **잘못된 출처 (`invalid_source`) 또는 조회 실패 (`fetch_failed`)**: **기존 공개 원본을 절대 덮어쓰지 않고 100% 보존**하며 실패 사유를 리포트에만 기록한다.
3. PR 병합 전 아래 검증 명령을 모두 통과해야 한다.

```bash
npm run verify:data
npm run typecheck
npm run test
npm run build
```

## 2.1 출처 전수 점검 현황 (2026-12-24 기준)

- **총 고유 출처 URL**: **225건** (중복 URL 0건, 미사용 고아 출처 0건, 350개 기술·도구 및 17개 분야 전체 연결)
  - `verified` (HTTP 200 실측 확인): **224건** (`lastVerifiedAt: "2026-12-24"`)
  - `restricted` (HTTP 403 자동화 접근 제한, 수동 확인 필요): **1건** (`src-nesbit-adesope-2006` SAGE DOI, `lastVerifiedAt: null`)
  - `unverified` (미확인): **0건**
- **기술별 출처 관계 구분 (350건)**:
  - `official` (공식 원문): **213건** (선택 도구 139건 100% 포함 + 공식 명세/표준 개념 74건)
  - `guide` (관련 해설): **110건** (개념을 직접 다루는 원저·표준 기구·엔지니어링 해설)
  - `domain_reference` (분야 참고): **27건** (단일 도구 명세가 없는 범용 실무 방법론)
- **실측 조사 중 대체 공식 근거로 교체한 7건과 사유**:
  1. `src-cursor`: 기존 `docs.cursor.com`이 무관한 외부 도메인(`docs.grok.com`)으로 리다이렉트 → 공식 홈 `https://cursor.com/` (HTTP 200)
  2. `src-openai-codex`: 기존 `developers.openai.com/codex`가 일반 문서 허브(`learn.chatgpt.com/docs`)로 리다이렉트 → 공식 저장소 `https://github.com/openai/codex` (HTTP 200)
  3. `src-recharts`: `recharts.org/en-US/guide` 404 및 루트 이전 안내 → 공식 저장소 `https://github.com/recharts/recharts` (HTTP 200)
  4. `src-trivy`: `trivy.dev/latest/` 404 → 공식 가이드 `https://trivy.dev/docs/latest/guide/` (HTTP 200)
  5. `src-bash-manual`: `gnu.org/software/bash/manual/` 네트워크 도달 불가 → Bash 메인테이너 공식 미러 `https://tiswww.case.edu/php/chet/bash/bashref.html` (HTTP 200)
  6. `src-mysql`: `dev.mysql.com/doc/refman/8.4/en/` 자동 조회 403 차단 → MySQL 공식 저장소 `https://github.com/mysql/mysql-server` (HTTP 200)
  7. `src-spdx-licenses`: `opensource.org/licenses` 자동 조회 403 차단 → ISO/IEC 표준 SPDX 공식 라이선스 목록 `https://spdx.org/licenses/` (HTTP 200)

## 3. 갱신 검증 스크립트와 예시 픽스처 시험

실제 공개 데이터에 시험값을 섞지 않기 위해 검증기와 단위 테스트(`scripts/weekly-refresh-check.mjs`, `tests/weekly-refresh.test.ts`)는 격리된 메모리/임시 픽스처 데이터로 아래 4가지 시나리오를 항상 점검한다.

| 시나리오 | 기대 동작 |
| --- | --- |
| `changed` (공식 문서 내용 변경) | 변경 감지, 영향받는 역·경로 계산, 초안 diff 생성, 기존 원본 파일은 `--write` 전 무변경 |
| `unchanged` (내용 동일) | 변경 0건, 기존본 그대로 유지 |
| `invalid_source` (비-HTTPS·잘못된 URL·미등록 출처 ID) | 즉시 오류로 격리, 기존 공개 원본 100% 보존 |
| `fetch_failed` (네트워크 타임아웃·HTTP 5xx/404) | 실패 항목 기록, 기존 공개 원본 100% 보존 및 자동 게시 차단 |

### 수동 점검 실행 예시 (공개 데이터 무변경)

```bash
node scripts/weekly-refresh-check.mjs --fixture tests/fixtures/weekly-refresh-sample.json
```

## 4. 배포 경로 호환성

- Vite 빌드는 `base: './'` 상대 경로를 사용한다.
- 정적 호스팅 루트(`/`)뿐 아니라 GitHub Pages 하위 경로(`/ai-dev-atlas/`)나 임의 서브디렉터리에서도 자산·링크·공유 URL이 깨지지 않고 동작한다.
