import { useState } from 'react';

interface DuplicateSignupMiniLabProps {
  stationId: string;
}

interface SimResult {
  retrySaved: number;
  concurrentSaved: number;
  secondResponse: string;
  reconciliationNote: string;
  verdict: 'danger' | 'partial' | 'safe';
  verdictLabel: string;
}

function getDefaultFlags(stationId: string) {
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

function runSimulation(flags: {
  idempotency: boolean;
  dbUnique: boolean;
  regressionTest: boolean;
  opsReconcile: boolean;
}): SimResult {
  const retrySaved = flags.idempotency || flags.dbUnique ? 1 : 2;
  const concurrentSaved = flags.dbUnique ? 1 : 2;

  const secondResponse = flags.idempotency
    ? '200 OK (기존 신청 결과 재반환)'
    : flags.dbUnique
      ? '409 Conflict (DB 고유 제약으로 차단)'
      : '201 Created (중복 신청 2건 저장됨!)';

  let reconciliationNote: string;
  if (flags.idempotency && flags.dbUnique && flags.regressionTest && flags.opsReconcile) {
    reconciliationNote =
      'API 멱등성 + DB 제약 + 회귀 테스트 + 운영 대사까지 모두 연결되어 신규 중복과 재발, 기존 중복까지 안전히 정리됩니다.';
  } else if (flags.dbUnique && !flags.idempotency) {
    reconciliationNote =
      'DB가 중복 저장은 막지만 API 멱등성이 꺼져 있어 2번째 요청이 409 오류로 실패합니다. API 멱등성 키를 함께 켜야 사용자 경험이 매끄럽습니다.';
  } else if (flags.dbUnique && flags.regressionTest) {
    reconciliationNote =
      '신규 중복과 재발은 막혔지만, 사고 당시 이미 쌓인 기존 중복 1건을 정리할 운영 대사가 남아 있습니다.';
  } else if (flags.dbUnique) {
    reconciliationNote =
      '저장은 1건으로 안전하지만, 회귀 테스트가 꺼져 있어 향후 코드 수정 시 제약이 풀릴 위험이 남습니다.';
  } else if (flags.idempotency) {
    reconciliationNote =
      '같은 요청 재전송은 막지만, DB 고유 제약이 없어 두 탭 동시 클릭이나 서버 재시작 시 중복 저장 위험이 남습니다.';
  } else {
    reconciliationNote =
      '방어 없음: 빠른 2회 클릭이 그대로 2건 저장되는 사고 재현 상태입니다.';
  }

  const verdict: SimResult['verdict'] =
    flags.idempotency && flags.dbUnique && flags.regressionTest && flags.opsReconcile
      ? 'safe'
      : retrySaved === 1
        ? 'partial'
        : 'danger';

  const verdictLabel =
    verdict === 'safe' ? '안전' : verdict === 'partial' ? '부분 방어' : '위험 (중복 발생)';

  return { retrySaved, concurrentSaved, secondResponse, reconciliationNote, verdict, verdictLabel };
}

/**
 * ‘신청이 두 번 됐어요’ 역추적 시나리오용 인터랙티브 시뮬레이터.
 * 방어 계층을 켜고 끄며 2회 요청 결과 차이를 바로 확인한다.
 */
export function DuplicateSignupMiniLab({ stationId }: DuplicateSignupMiniLabProps) {
  const [flags, setFlags] = useState(() => getDefaultFlags(stationId));
  const [sendCount, setSendCount] = useState(0);

  const result = runSimulation(flags);

  const toggle = (key: keyof typeof flags) => {
    setFlags((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <section className="minilab-box" aria-label="2회 신청 사고 재현 및 방어 실험">
      <div className="minilab-head">
        <strong>직접 실험: 버튼 2번 클릭 시 단계별 결과 차이</strong>
        <button
          type="button"
          className="btn btn-sm btn-reverse"
          onClick={() => setSendCount((c) => c + 1)}
        >
          빠르게 2번 신청 보내기
        </button>
      </div>

      <fieldset className="minilab-toggles" style={{ border: 0, margin: 0, padding: 0 }}>
        <legend className="sr-only">방어 계층 선택</legend>
        <label className="minilab-toggle">
          <input
            type="checkbox"
            checked={flags.idempotency}
            onChange={() => toggle('idempotency')}
          />
          <span>API 멱등성 키</span>
        </label>
        <label className="minilab-toggle">
          <input type="checkbox" checked={flags.dbUnique} onChange={() => toggle('dbUnique')} />
          <span>DB 고유 제약</span>
        </label>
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
      </fieldset>

      <div className={`minilab-result ${result.verdict}`} role="status" aria-live="polite">
        <div className="minilab-metrics">
          <strong>[{result.verdictLabel}]</strong>
          <span>
            재전송 2회 → <strong>{result.retrySaved}건 저장</strong>
          </span>
          <span>
            동시 2탭 → <strong>{result.concurrentSaved}건 저장</strong>
          </span>
          <span>
            2번째 응답: <strong>{result.secondResponse}</strong>
          </span>
        </div>
        <p style={{ margin: '0.35rem 0 0', fontSize: '0.88rem' }}>
          {sendCount > 0 ? `[2회 전송 시험 ${sendCount}회] ` : ''}
          {result.reconciliationNote}
        </p>
      </div>
    </section>
  );
}
