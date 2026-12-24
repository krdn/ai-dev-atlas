import { useState } from 'react';

interface DuplicateSignupMiniLabProps {
  stationId: string;
}

interface LabFlags {
  idempotency: boolean;
  dbUnique: boolean;
  regressionTest: boolean;
  opsReconcile: boolean;
}

interface SimResult {
  /** 같은 요청 재전송(동일 Idempotency-Key 2회) 저장 건수 */
  retrySaved: number;
  retrySecondResponse: string;
  /** 서로 다른 요청 동시 신청(두 탭·다른 요청 ID 2건) 저장 건수 */
  concurrentSaved: number;
  concurrentSecondResponse: string;
  /** 실시간 저장 방지 관점의 핵심 설명 */
  livePreventionNote: string;
  /** 회귀 테스트(배포 전 재발 감시, 실시간 저장 차단 아님) 상태 설명 */
  regressionNote: string;
  /** 운영 대사(기존 중복 사후 탐지·정리, 실시간 저장 차단 아님) 상태 설명 */
  opsReconcileNote: string;
  verdict: 'danger' | 'partial' | 'safe';
  verdictLabel: string;
}

interface ExecutedRun {
  flags: LabFlags;
  result: SimResult;
  runCount: number;
}

function getDefaultFlags(stationId: string): LabFlags {
  switch (stationId) {
    case 'incident-recovery':
      return { idempotency: false, dbUnique: false, regressionTest: false, opsReconcile: false };
    case 'backend':
      return { idempotency: true, dbUnique: false, regressionTest: false, opsReconcile: false };
    case 'data-storage':
      return { idempotency: true, dbUnique: true, regressionTest: false, opsReconcile: false };
    case 'testing-qa':
      return { idempotency: true, dbUnique: true, regressionTest: true, opsReconcile: false };
    default:
      return { idempotency: true, dbUnique: true, regressionTest: true, opsReconcile: true };
  }
}

/**
 * 실시간 중복 저장 차단 여부는 오직 API 멱등성 키와 DB 고유 제약으로 결정한다.
 * 회귀 테스트와 운영 대사는 실시간 저장 차단 기능이 아니라 재발 감시·사후 복구 역할로 분리 설명한다.
 */
function runOfflineSimulation(flags: LabFlags): SimResult {
  let retrySaved: number;
  let retrySecondResponse: string;
  let concurrentSaved: number;
  let concurrentSecondResponse: string;
  let livePreventionNote: string;
  let verdict: SimResult['verdict'];
  let verdictLabel: string;

  if (!flags.idempotency && !flags.dbUnique) {
    retrySaved = 2;
    retrySecondResponse = '201 Created (중복 신청 2건 저장됨)';
    concurrentSaved = 2;
    concurrentSecondResponse = '201 Created (동시 중복 2건 저장됨)';
    livePreventionNote =
      '실시간 저장 방지 없음: 같은 요청 재전송과 두 탭 동시 신청 모두 2건씩 중복 저장됩니다.';
    verdict = 'danger';
    verdictLabel = '위험 (실시간 중복 발생)';
  } else if (flags.idempotency && !flags.dbUnique) {
    retrySaved = 1;
    retrySecondResponse = '200 OK (저장된 기존 응답 재반환)';
    concurrentSaved = 2;
    concurrentSecondResponse = '201 Created (요청 ID가 달라 API 멱등성만으로 차단 불가)';
    livePreventionNote =
      'API 멱등성만 적용: 같은 요청 재전송은 1건으로 막지만, 서로 다른 요청 ID가 동시에 들어오면 DB 제약이 없어 2건이 저장됩니다.';
    verdict = 'partial';
    verdictLabel = '부분 방어 (동시 다른 요청 중복 위험)';
  } else if (!flags.idempotency && flags.dbUnique) {
    retrySaved = 1;
    retrySecondResponse = '409 Conflict (DB UNIQUE 위반으로 차단)';
    concurrentSaved = 1;
    concurrentSecondResponse = '409 Conflict (DB UNIQUE 위반으로 차단)';
    livePreventionNote =
      'DB 고유 제약만 적용: 재전송과 동시 신청 모두 1건만 저장되지만, API 멱등성이 없어 2번째 요청이 409 오류로 실패합니다.';
    verdict = 'partial';
    verdictLabel = '저장 안전 · 재전송 오류 (409)';
  } else {
    retrySaved = 1;
    retrySecondResponse = '200 OK (멱등성 키로 기존 성공 응답 재반환)';
    concurrentSaved = 1;
    concurrentSecondResponse = '409 Conflict (다른 요청 ID지만 DB UNIQUE 제약이 최종 중복 차단)';
    livePreventionNote =
      'API 멱등성 + DB 고유 제약 동시 적용: 같은 요청 재전송은 200 OK로 매끄럽게 처리하고, 서로 다른 요청의 동시 중복도 DB 제약이 최종 차단합니다.';
    verdict = 'safe';
    verdictLabel = '실시간 중복 차단 완료';
  }

  const regressionNote = flags.regressionTest
    ? '켜짐 — 배포 전 자동 검증으로 제약 누락 재발을 감시합니다(실시간 요청 차단 기능은 아님).'
    : '꺼짐 — 향후 코드 수정 시 멱등성·DB 제약이 실수로 풀려도 배포 전 감지할 수 없습니다.';

  const opsReconcileNote = flags.opsReconcile
    ? '켜짐 — 사고 이전 이미 쌓인 중복 행을 사후 탐지·정리합니다(실시간 요청 차단 기능은 아님).'
    : '꺼짐 — 앞으로의 중복을 막더라도 과거 사고로 이미 저장된 중복 행은 그대로 남습니다.';

  return {
    retrySaved,
    retrySecondResponse,
    concurrentSaved,
    concurrentSecondResponse,
    livePreventionNote,
    regressionNote,
    opsReconcileNote,
    verdict,
    verdictLabel,
  };
}

/**
 * ‘신청이 두 번 됐어요’ 역추적 시나리오용 오프라인 시뮬레이터.
 * 초기에는 대기 상태를 유지하며, 실행 버튼 클릭 시 현재 설정으로 가상 요청 2건을 확정 실행한다.
 */
export function DuplicateSignupMiniLab({ stationId }: DuplicateSignupMiniLabProps) {
  const [flags, setFlags] = useState<LabFlags>(() => getDefaultFlags(stationId));
  const [lastRun, setLastRun] = useState<ExecutedRun | null>(null);
  const [configChangedAfterRun, setConfigChangedAfterRun] = useState(false);

  const toggle = (key: keyof LabFlags) => {
    setFlags((prev) => ({ ...prev, [key]: !prev[key] }));
    if (lastRun !== null) {
      setLastRun(null);
      setConfigChangedAfterRun(true);
    }
  };

  const handleRun = () => {
    const result = runOfflineSimulation(flags);
    setLastRun((prev) => ({
      flags: { ...flags },
      result,
      runCount: (prev?.runCount ?? 0) + 1,
    }));
    setConfigChangedAfterRun(false);
  };

  const handleReset = () => {
    setFlags(getDefaultFlags(stationId));
    setLastRun(null);
    setConfigChangedAfterRun(false);
  };

  return (
    <section
      className="minilab-box"
      aria-label="2회 신청 사고 재현 및 방어 오프라인 시뮬레이터"
      data-minilab-state={lastRun ? 'executed' : configChangedAfterRun ? 'config-changed' : 'idle'}
    >
      <div className="minilab-head">
        <strong>직접 실험 (오프라인 시뮬레이션): 2회 신청 요청 결과 비교</strong>
        <div className="minilab-actions">
          <button
            type="button"
            className="btn btn-sm btn-reverse"
            data-testid="minilab-run"
            onClick={handleRun}
          >
            빠르게 2번 신청 보내기
          </button>
          <button
            type="button"
            className="btn btn-sm"
            data-testid="minilab-reset"
            onClick={handleReset}
          >
            초기화
          </button>
        </div>
      </div>

      <div className="minilab-groups">
        <fieldset className="minilab-fieldset">
          <legend className="minilab-legend">실시간 저장 방지 계층 (저장 건수·응답 결정)</legend>
          <div className="minilab-toggles">
            <label className="minilab-toggle">
              <input
                type="checkbox"
                checked={flags.idempotency}
                onChange={() => toggle('idempotency')}
              />
              <span>API 멱등성 키</span>
            </label>
            <label className="minilab-toggle">
              <input
                type="checkbox"
                checked={flags.dbUnique}
                onChange={() => toggle('dbUnique')}
              />
              <span>DB 고유 제약</span>
            </label>
          </div>
        </fieldset>

        <fieldset className="minilab-fieldset">
          <legend className="minilab-legend">재발 감시 · 사후 복구 (실시간 차단과 별개)</legend>
          <div className="minilab-toggles">
            <label className="minilab-toggle">
              <input
                type="checkbox"
                checked={flags.regressionTest}
                onChange={() => toggle('regressionTest')}
              />
              <span>회귀 테스트</span>
            </label>
            <label className="minilab-toggle">
              <input
                type="checkbox"
                checked={flags.opsReconcile}
                onChange={() => toggle('opsReconcile')}
              />
              <span>운영 대사</span>
            </label>
          </div>
        </fieldset>
      </div>

      <div
        className={`minilab-result ${lastRun ? lastRun.result.verdict : 'idle'}`}
        role="status"
        aria-live="polite"
      >
        {lastRun === null ? (
          <p className="minilab-idle-msg">
            {configChangedAfterRun
              ? '보호 설정이 변경되어 이전 시험 결과를 초기화했습니다. 바뀐 설정으로 [빠르게 2번 신청 보내기]를 다시 실행해 새 결과를 확인하세요.'
              : '대기 중: 아직 가상 요청을 실행하지 않았습니다. 방어 설정을 고른 뒤 [빠르게 2번 신청 보내기]를 눌러 두 가지 2회 신청 결과를 확인하세요.'}
          </p>
        ) : (
          <>
            <div className="minilab-run-header">
              <strong>[{lastRun.result.verdictLabel}]</strong>
              <span className="minilab-run-count">현재 설정 실행 {lastRun.runCount}회</span>
            </div>

            <div className="minilab-scenarios">
              <div className="minilab-scenario-row">
                <strong>1) 같은 요청 재전송 (동일 키 2회):</strong>{' '}
                <span>
                  <strong>{lastRun.result.retrySaved}건 저장</strong> · 2번째 응답:{' '}
                  {lastRun.result.retrySecondResponse}
                </span>
              </div>
              <div className="minilab-scenario-row">
                <strong>2) 서로 다른 요청 동시 신청 (두 탭 2건):</strong>{' '}
                <span>
                  <strong>{lastRun.result.concurrentSaved}건 저장</strong> · 2번째 응답:{' '}
                  {lastRun.result.concurrentSecondResponse}
                </span>
              </div>
            </div>

            <p className="minilab-note">{lastRun.result.livePreventionNote}</p>
            <ul className="minilab-followup-list">
              <li>
                <strong>회귀 테스트:</strong> {lastRun.result.regressionNote}
              </li>
              <li>
                <strong>운영 대사:</strong> {lastRun.result.opsReconcileNote}
              </li>
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
