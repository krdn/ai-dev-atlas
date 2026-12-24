# 주간 출처 갱신 및 운영 안내

## 1. 운영 원칙

- AI Dev Atlas의 모든 지식 콘텐츠(`src/data/`)는 UI 컴포넌트(`src/components/`)와 분리된 단일 데이터 원본으로 관리한다.
- **미검증 정보 자동 게시 금지**: 공식 출처 대조 결과는 항상 검토 가능한 **초안(Draft) PR**로만 제안하며, 사람의 확인과 자동 무결성 검증을 통과하기 전에는 `main`에 병합하거나 게시하지 않는다.
- 주간 자동화(매주 월요일 오전 9시 KST)는 별도 외부 스케줄러에 이미 등록되어 있으므로 **이 저장소 내부에 중복 크론 스케줄러를 추가하지 않는다**.

## 2. 주간 갱신 절차

1. 공식 출처 레지스트리(`src/data/sources.ts` 및 정적 산출물 `data/source-registry.json`)에 등록된 모든 HTTPS URL을 조회해 HTTP 상태·리다이렉트·문서 제목·지문 변화를 대조한다.
2. 변경 감지 결과에 따라 아래와 같이 처리한다.
   - **무변경 (`unchanged`)**: 기존 데이터와 `lastVerifiedAt`만 유지하고 불필요한 내용 변경 PR을 만들지 않는다.
   - **유효한 변경 (`changed`)**: 변경된 공식 출처 ID, 영향받는 학습 역(`impactedStations`)과 목표 경로(`impactedGoals`), 변경 이력 항목 초안을 생성해 Draft PR로 제안한다.
   - **잘못된 출처 (`invalid_source`) 또는 조회 실패 (`fetch_failed`)**: **기존 공개 원본을 절대 덮어쓰지 않고 보존**하며 실패 사유를 리포트에만 기록한다.
3. PR 병합 전 아래 검증 명령을 모두 통과해야 한다.

```bash
npm run verify:data
npm run typecheck
npm run test
npm run build
```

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
