import {
  ATLAS_DATA,
  CHANGE_LOG,
  getGoalsImpactedBySource,
  GOAL_BY_ID,
  SOURCE_REGISTRY,
  STATION_BY_ID,
} from '../data';

interface SourcesViewProps {
  onJumpToStation: (stationId: string) => void;
  onSelectGoal: (goalId: string) => void;
}

const CATEGORY_LABEL: Record<string, string> = {
  research: '학습·시각화 연구',
  standard: '국제 표준',
  platform: '공식 플랫폼 문서',
  engineering: '엔지니어링 가이드',
};

export function SourcesView({ onJumpToStation, onSelectGoal }: SourcesViewProps) {
  return (
    <section className="full-view" aria-label="공식 출처 레지스트리와 주간 갱신 이력">
      <div className="panel">
        <h2 className="map-heading">
          공식 출처 레지스트리 · 확인일 · 변경 이력 (기준일 {ATLAS_DATA.lastUpdatedAt})
        </h2>
        <p style={{ margin: '0.35rem 0 0', fontSize: '0.87rem', color: 'var(--ink-secondary)' }}>
          콘텐츠 데이터(`src/data/`)와 화면 표현을 분리해 관리하며, 모든 공식 출처는 최종 확인일과
          영향받는 역·경로를 함께 기록합니다. 주간 공식 자료 대조에서 조회 실패나 비정상 출처가
          감지되면 기존 공개 원본을 보존하고 미검증 자동 게시를 차단합니다.
        </p>
        <div className="notice-box" style={{ marginTop: '0.75rem' }}>
          <strong>근거와 미검증 가설의 구분:</strong> Shneiderman(1996) 시각 탐색 계층,
          Nesbit·Adesope(2006) 개념 지도 메타분석, IES WWC Practice Guide 1(도해·예제·회상), W3C WAI
          Complex Images 및 WCAG 2.2는 직접 확인한 문헌 근거입니다. 반면 “환승 노선도 + 역방향 사고
          복구 전환이 기존 선형 로드맵보다 초보자의 첫 행동 선택과 원인 파악 시간을 줄인다”는
          사용성 가설은 실제 사용자 시험 전(<code>NOT_RUN</code>) 상태입니다.
        </div>
      </div>

      {/* 변경 이력 및 영향 경로 */}
      <div className="panel">
        <h3 style={{ margin: '0 0 0.6rem', fontSize: '0.96rem' }}>최근 지식 변경 이력</h3>
        {CHANGE_LOG.map((entry) => (
          <article key={entry.id} className="kv-box">
            <div style={{ fontWeight: 700, marginBottom: '0.25rem' }}>
              {entry.date} · {entry.id}
            </div>
            <p style={{ margin: '0 0 0.5rem' }}>{entry.summary}</p>
            <div className="link-pills">
              <span style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>영향받는 경로:</span>
              {entry.impactedGoalIds.map((gid) => {
                const goal = GOAL_BY_ID.get(gid);
                if (!goal) return null;
                return (
                  <button
                    key={gid}
                    type="button"
                    className="station-jump-pill"
                    onClick={() => onSelectGoal(gid)}
                  >
                    {goal.shortTitle}
                  </button>
                );
              })}
            </div>
          </article>
        ))}
      </div>

      {/* 공식 출처 목록 */}
      <div className="panel">
        <h3 style={{ margin: '0 0 0.65rem', fontSize: '0.96rem' }}>
          등록된 공식 출처 ({SOURCE_REGISTRY.length}건)
        </h3>
        <div style={{ overflowX: 'auto' }}>
          <table className="text-equiv-table">
            <thead>
              <tr>
                <th scope="col">분류 / 기관</th>
                <th scope="col">출처 제목 및 확인 메모</th>
                <th scope="col">최종 확인일</th>
                <th scope="col">영향받는 역 · 학습 경로</th>
              </tr>
            </thead>
            <tbody>
              {SOURCE_REGISTRY.map((src) => {
                const impactedGoals = getGoalsImpactedBySource(src.id);
                return (
                  <tr key={src.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{CATEGORY_LABEL[src.category]}</div>
                      <div className="source-meta">{src.organization}</div>
                    </td>
                    <td>
                      <a href={src.url} target="_blank" rel="noreferrer" style={{ fontWeight: 700 }}>
                        {src.title}
                      </a>
                      <div className="source-meta" style={{ marginTop: '0.2rem' }}>
                        {src.verificationNote}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {src.lastVerifiedAt}
                    </td>
                    <td>
                      <div className="link-pills" style={{ marginTop: 0 }}>
                        {src.impactedStationIds.map((sid) => {
                          const station = STATION_BY_ID.get(sid);
                          if (!station) return null;
                          return (
                            <button
                              key={sid}
                              type="button"
                              className="station-jump-pill"
                              onClick={() => onJumpToStation(sid)}
                            >
                              {station.order}. {station.name}
                            </button>
                          );
                        })}
                      </div>
                      {impactedGoals.length > 0 && (
                        <div className="source-meta" style={{ marginTop: '0.3rem' }}>
                          영향 경로:{' '}
                          {impactedGoals
                            .map((gid) => GOAL_BY_ID.get(gid)?.shortTitle ?? gid)
                            .join(', ')}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
