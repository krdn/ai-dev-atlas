import { LEARNING_STAGES, STATION_BY_ID, TIER_META } from '../data';

interface StagesViewProps {
  completedStations: Set<string>;
  onJumpToStation: (stationId: string) => void;
}

export function StagesView({ completedStations, onJumpToStation }: StagesViewProps) {
  return (
    <section className="full-view" aria-label="12단계 학습 순서 및 핵심 우선순위">
      <div className="panel">
        <h2 className="map-heading">12단계 학습 순서와 핵심 우선순위</h2>
        <p style={{ margin: '0.35rem 0 0', fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
          17개 분야를 한꺼번에 외우지 않고 <strong>기초 뼈대 → 구현과 연결 → 안전장치 → 운영과 확장</strong>{' '}
          순서로 12단계에 걸쳐 쌓아 올리는 권장 흐름입니다. 각 단계에서 연결된 역을 누르면 노선도 상세로
          바로 이동합니다.
        </p>
      </div>

      <div className="stage-list">
        {LEARNING_STAGES.map((stage) => {
          const doneCount = stage.stationIds.filter((id) => completedStations.has(id)).length;
          return (
            <article key={stage.stageNumber} className="stage-card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <span className="stage-num">
                  {stage.stageNumber}단계 · {stage.phase}
                </span>
                <span className={`badge badge-tier-${stage.priority}`}>
                  {TIER_META[stage.priority].label}
                </span>
              </div>
              <h3 style={{ margin: 0, fontSize: '1rem' }}>{stage.title}</h3>
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--ink-primary)' }}>
                {stage.goalSummary}
              </p>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                <strong>왜 이 순서인가:</strong> {stage.rationale}
              </p>
              <div
                style={{
                  marginTop: 'auto',
                  paddingTop: '0.5rem',
                  borderTop: '1px solid var(--border-default)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.4rem',
                }}
              >
                <div className="link-pills" style={{ marginTop: 0 }}>
                  {stage.stationIds.map((stationId) => {
                    const station = STATION_BY_ID.get(stationId);
                    if (!station) return null;
                    const done = completedStations.has(stationId);
                    return (
                      <button
                        key={stationId}
                        type="button"
                        className="station-jump-pill"
                        onClick={() => onJumpToStation(stationId)}
                      >
                        {station.order}. {station.name}
                        {done ? ' ✓' : ''}
                      </button>
                    );
                  })}
                </div>
                <span style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                  완료 {doneCount}/{stage.stationIds.length}
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
