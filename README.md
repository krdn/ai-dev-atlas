# AI Dev Atlas

AI로 소프트웨어 서비스를 **시작 · 조사 · 설계 · 개발 · 테스트 · 배포 · 운영 · 복구 · 최적화 · AI 제품 · 프로젝트 관리**하는 전체 기술 지형을 목표·선행 지식·실패 원인·검증 증거로 연결한 한국어 반응형 정적 학습 지도입니다.

- 회원가입, 백엔드 서버, 유료 AI API 키 없이 브라우저에서 바로 동작합니다.
- `base: './'` 상대 경로 빌드를 사용해 루트(`/`)뿐 아니라 저장소 하위 경로(`/ai-dev-atlas/`)에서도 그대로 배포할 수 있습니다.
- 실제 AGI를 자처하지 않으며, 모든 시나리오 예시는 가상의 서비스(**동네 행사 신청 앱**)만 사용합니다.

## 주요 기능

- **환승 노선도 + 텍스트 동등표(WAI)**: 17개 분야를 5개 호선으로 시각화하고, 색상 외 선 모양·역 기호·키보드 탐색·구조화 표를 함께 제공합니다.
- **정방향 제작 & 역방향 사고 복구 경로**: 목표를 바꾸면 같은 지도 위에서 추천 경로와 선행·현재·다음이 전환됩니다(예: *‘신청이 두 번 저장됐다’* → 중복 재현 → 멱등성 → DB 고유 제약 → 회귀 테스트 → 운영 검증).
- **17개 분야 단일 데이터 원본 & 12단계 학습 순서**: 중복 기술은 1회 정의해 여러 역에서 교차 연결하고, 핵심 **원리**와 **선택지 도구**를 분리해 특정 제품 전부 학습 오해를 막습니다.
- **자가 실습 · 진척 복원 · 선택 공유**: 각 역의 1문항 실습과 오답 피드백, `localStorage` 진척 저장·복원, URL 쿼리 상태 공유 링크를 지원합니다.
- **공식 출처 레지스트리 & 주간 갱신 검증**: 공식 HTTPS 출처별 최종 확인일, 변경 이력, 영향받는 학습 경로를 표시하며, 조회 실패·비정상 출처 시 기존 공개본을 보존합니다([docs/OPERATIONS.md](docs/OPERATIONS.md)).

## 로컬 실행 및 검증

```bash
npm ci
npm run verify:data
npm run typecheck
npm run test
npm run build
npm run dev
```

## 문서

- 연구 근거 및 설계·사용성 가설: [docs/design/architecture-and-research.md](docs/design/architecture-and-research.md)
- 1차 문헌 확인 기록: [docs/start-context.json](docs/start-context.json)
- 주간 출처 갱신 운영 안내: [docs/OPERATIONS.md](docs/OPERATIONS.md)
- 작업 기록 및 인수인계: [docs/STATE.md](docs/STATE.md), [docs/tasks/1-ai-dev-atlas-mvp.md](docs/tasks/1-ai-dev-atlas-mvp.md)
