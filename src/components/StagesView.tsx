import {
  CORE_PRIORITIES,
  GROWTH_STAGES,
  LEARNING_STAGES,
  PRIORITY_BY_ID,
  STATION_BY_ID,
  TIER_META,
} from '../data';

interface StagesViewProps {
  completedStations: Set<string>;
  onJumpToStation: (stationId: string, techId?: string | null) => void;
}

export function StagesView({ completedStations, onJumpToStation }: StagesViewProps) {
  return (
    <section className="full-view" aria-label="12단계 추천 순서, 핵심 15개 우선순위 및 선택 성장 가이드">
      {/* 1. 12단계 추천 학습 순서 */}
      <div className="panel">
        <h2 className="map-heading">12단계 추천 학습 순서</h2>
        <p className="body-lead">
          17개 분야를 <strong>기초 뼈대 → 구현과 연결 → 안전장치 → 운영과 확장</strong> 12단계로
          묶었습니다. 각 단계는 아래 핵심 15개 우선순위와 직접 연결됩니다.
        </p>

        <div className="stage-list" style={{ marginTop: '0.85rem' }}>
          {LEARNING_STAGES.map((stage) => {
            const doneCount = stage.stationIds.filter((id) => completedStations.has(id)).length;
            return (
              <article key={stage.stageNumber} className="stage-card">
                <div className="stage-card-top">
                  <span className="stage-num">
                    {stage.stageNumber}단계 · {stage.phase}
                  </span>
                  <span className={`badge badge-tier-${stage.priority}`}>
                    {TIER_META[stage.priority].label}
                  </span>
                </div>
                <h3 className="stage-title">{stage.title}</h3>
                <p className="stage-desc">{stage.goalSummary}</p>
                <p className="stage-rationale">{stage.rationale}</p>

                {stage.priorityIds.length > 0 && (
                  <div className="link-pills">
                    {stage.priorityIds.map((pid) => {
                      const p = PRIORITY_BY_ID.get(pid);
                      if (!p) return null;
                      return (
                        <button
                          key={pid}
                          type="button"
                          className="priority-chip"
                          onClick={() => onJumpToStation(p.stationId, p.techId)}
                        >
                          핵심 #{p.rank} {p.title}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="stage-card-foot">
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
                          onClick={() => onJumpToStation(stationId, null)}
                        >
                          {station.name}
                          {done ? ' ✓' : ''}
                        </button>
                      );
                    })}
                  </div>
                  <span className="stage-done-count">
                    완료 {doneCount}/{stage.stationIds.length}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* 2. 핵심 15개 우선순위 */}
      <div className="panel">
        <h2 className="map-heading">핵심 15개 우선순위</h2>
        <p className="body-lead">
          도구 이름보다 오래 남는 15가지 핵심 축입니다. 항목을 누르면 지도에서 해당 역과 기술로 바로
          이동합니다.
        </p>
        <ol className="priority-grid">
          {CORE_PRIORITIES.map((item) => {
            const station = STATION_BY_ID.get(item.stationId);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className="priority-card"
                  onClick={() => onJumpToStation(item.stationId, item.techId)}
                >
                  <span className="priority-card-head">
                    <span className="priority-rank">{item.rank}</span>
                    <strong>{item.title}</strong>
                    <span className="priority-meta">
                      {item.stageNumber}단계 · {station?.name}
                    </span>
                  </span>
                  <span className="priority-summary">{item.summary}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* 3. 학습자 성장 7단계 (비공인 선택 가이드) */}
      <div className="panel">
        <div className="section-head-row">
          <h2 className="map-heading">학습자 성장 7단계 (선택 학습 가이드)</h2>
          <span className="badge badge-tool">공인 자격·공식 평가 척도 아님</span>
        </div>
        <p className="body-lead">
          현재 위치에서 다음에 넓힐 역량을 고르는 참고용 흐름입니다. 공인 등급이 아니므로 목표에
          맞춰 자유롭게 건너뛰거나 순서를 바꿔 학습하세요.
        </p>
        <ol className="growth-grid">
          {GROWTH_STAGES.map((g) => (
            <li key={g.level} className="growth-card">
              <div className="growth-head">
                <span className="growth-level">{g.level}단계</span>
                <strong>{g.title}</strong>
                <span className="growth-stages-ref">
                  추천 {g.recommendedStages.join('·')}단계
                </span>
              </div>
              <p className="growth-focus">{g.focus}</p>
              <div className="link-pills">
                {g.keyStationIds.map((sid) => {
                  const st = STATION_BY_ID.get(sid);
                  if (!st) return null;
                  return (
                    <button
                      key={sid}
                      type="button"
                      className="station-jump-pill"
                      onClick={() => onJumpToStation(sid, null)}
                    >
                      {st.name}
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
