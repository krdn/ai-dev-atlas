import { useMemo, useState } from 'react';
import {
  ATLAS_DATA,
  CHANGE_LOG,
  getGoalsImpactedBySource,
  GOAL_BY_ID,
  SOURCE_REGISTRY,
  STATION_BY_ID,
  STATIONS,
  VERIFICATION_STATUS_META,
} from '../data';
import type { SourceRecord, SourceVerificationStatus } from '../types/atlas';

interface SourcesViewProps {
  onJumpToStation: (stationId: string) => void;
  onSelectGoal: (goalId: string) => void;
}

const CATEGORY_LABEL: Record<SourceRecord['category'], string> = {
  research: '학습·시각화 연구',
  standard: '국제 표준·명세',
  platform: '공식 프로젝트·도구 문서',
  engineering: '엔지니어링 해설',
};

export function SourcesView({ onJumpToStation, onSelectGoal }: SourcesViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<SourceRecord['category'] | 'all'>('all');
  const [stationFilter, setStationFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<SourceVerificationStatus | 'all'>('all');
  const [sourceQuery, setSourceQuery] = useState('');

  const statusCounts = useMemo(() => {
    let verified = 0;
    let restricted = 0;
    let unverified = 0;
    for (const s of SOURCE_REGISTRY) {
      if (s.verificationStatus === 'verified') verified += 1;
      else if (s.verificationStatus === 'restricted') restricted += 1;
      else unverified += 1;
    }
    return { verified, restricted, unverified };
  }, []);

  const filteredSources = useMemo(() => {
    const q = sourceQuery.trim().toLowerCase();
    return SOURCE_REGISTRY.filter((src) => {
      if (categoryFilter !== 'all' && src.category !== categoryFilter) return false;
      if (stationFilter !== 'all' && !src.impactedStationIds.includes(stationFilter)) return false;
      if (statusFilter !== 'all' && src.verificationStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        src.title.toLowerCase().includes(q) ||
        src.organization.toLowerCase().includes(q) ||
        src.url.toLowerCase().includes(q) ||
        src.verificationNote.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, stationFilter, statusFilter, sourceQuery]);

  return (
    <section className="full-view" aria-label="공식 출처 레지스트리와 주간 갱신 이력">
      <div className="panel">
        <h2 className="map-heading">
          공식 출처 레지스트리 · 검증 상태 · 변경 이력 (기준일 {ATLAS_DATA.lastUpdatedAt})
        </h2>
        <p className="body-lead">
          모든 출처 URL은 중복 없이 1회만 등록하며, 각 기술·도구는 실제로 해당 주제를 다루는{' '}
          <strong>공식 원문</strong>·<strong>관련 해설</strong>·<strong>분야 참고</strong>로
          구분해 연결합니다. 자동화 접근이 차단된 출처는 확인됨으로 과장하지 않고{' '}
          <strong>접근 제한(수동 확인 필요)</strong>으로 투명하게 표기합니다.
        </p>

        <div className="link-pills" style={{ marginTop: '0.65rem' }}>
          <span className="badge badge-done">HTTP 확인됨 {statusCounts.verified}건</span>
          <span className="badge badge-tier-important">
            접근 제한(수동 확인) {statusCounts.restricted}건
          </span>
          <span className="badge badge-tool">미확인 {statusCounts.unverified}건</span>
          <span className="badge badge-principle">
            고유 URL {SOURCE_REGISTRY.length}건 · {ATLAS_DATA.technologies.length}개 기술 연결
          </span>
        </div>

        <div className="notice-box" style={{ marginTop: '0.75rem' }}>
          <strong>근거와 미검증 가설의 구분:</strong> Shneiderman(1996) 시각 탐색 계층, IES WWC
          Practice Guide 1(도해·예제·회상), W3C WAI Complex Images 및 WCAG 2.2는 원문 HTTP 200으로
          직접 확인했고, Nesbit·Adesope(2006) SAGE DOI는 자동 조회 403 제한을 기록했습니다. 반면
          환승 노선도와 역방향 복구의 사용성 가설(H1~H4)은 실제 사용자 시험 전(
          <code>NOT_RUN</code>) 상태입니다.
        </div>
      </div>

      {/* 변경 이력 및 영향 경로 */}
      <div className="panel">
        <h3 style={{ margin: '0 0 0.6rem', fontSize: '0.98rem' }}>최근 지식 변경 이력</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          {CHANGE_LOG.map((entry) => (
            <article key={entry.id} className="kv-box">
              <div style={{ fontWeight: 700, marginBottom: '0.25rem' }}>
                {entry.date} · {entry.id}
              </div>
              <p style={{ margin: '0 0 0.5rem' }}>{entry.summary}</p>
              <div className="link-pills">
                <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                  영향받는 경로:
                </span>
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
      </div>

      {/* 필터·검색 가능한 고유 출처 레지스트리 */}
      <div className="panel">
        <div className="catalog-head" style={{ marginBottom: '0.75rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1rem' }} role="status" aria-live="polite">
              등록된 고유 출처 ({filteredSources.length} / 전체 {SOURCE_REGISTRY.length}건)
            </h3>
            <p className="helper-copy">
              동일 URL 중복 없이 정리되어 있으며 분야·분류·확인 상태로 좁혀 볼 수 있습니다.
            </p>
          </div>

          <div className="catalog-controls">
            <label className="sr-only" htmlFor="source-search-input">
              출처 검색
            </label>
            <input
              id="source-search-input"
              type="search"
              className="catalog-select"
              placeholder="출처·기관·도메인 검색 (예: sqlx, cargo, figma)"
              value={sourceQuery}
              onChange={(e) => setSourceQuery(e.target.value)}
            />

            <label className="sr-only" htmlFor="source-station-select">
              분야별 출처 필터
            </label>
            <select
              id="source-station-select"
              className="catalog-select"
              value={stationFilter}
              onChange={(e) => setStationFilter(e.target.value)}
            >
              <option value="all">전체 17개 분야</option>
              {STATIONS.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.order}. {st.name}
                </option>
              ))}
            </select>

            <label className="sr-only" htmlFor="source-category-select">
              출처 분류 필터
            </label>
            <select
              id="source-category-select"
              className="catalog-select"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as SourceRecord['category'] | 'all')
              }
            >
              <option value="all">전체 분류</option>
              <option value="platform">공식 프로젝트·도구 문서</option>
              <option value="standard">국제 표준·명세</option>
              <option value="engineering">엔지니어링 해설</option>
              <option value="research">학습·시각화 연구</option>
            </select>

            <label className="sr-only" htmlFor="source-status-select">
              확인 상태 필터
            </label>
            <select
              id="source-status-select"
              className="catalog-select"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as SourceVerificationStatus | 'all')
              }
            >
              <option value="all">전체 상태</option>
              <option value="verified">HTTP 확인됨</option>
              <option value="restricted">접근 제한(수동 확인)</option>
              <option value="unverified">미확인</option>
            </select>
          </div>
        </div>

        <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
          <table className="text-equiv-table">
            <caption className="sr-only">
              등록된 고유 공식 출처 레지스트리 목록 (총 {filteredSources.length}건 표시)
            </caption>
            <thead>
              <tr>
                <th scope="col">분류 / 기관</th>
                <th scope="col">출처 제목 및 확인 메모</th>
                <th scope="col">검증 상태 / 확인일</th>
                <th scope="col">연결 분야 · 영향 경로</th>
              </tr>
            </thead>
            <tbody>
              {filteredSources.map((src) => {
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
                        <span className="sr-only"> (새 탭에서 열림)</span>
                      </a>
                      <div className="source-meta" style={{ wordBreak: 'break-all' }}>
                        {src.url}
                      </div>
                      <div className="source-meta" style={{ marginTop: '0.2rem' }}>
                        {src.verificationNote}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      <span
                        className={`badge ${
                          src.verificationStatus === 'verified'
                            ? 'badge-done'
                            : src.verificationStatus === 'restricted'
                              ? 'badge-tier-important'
                              : 'badge-tool'
                        }`}
                      >
                        {VERIFICATION_STATUS_META[src.verificationStatus].shortLabel}
                      </span>
                      <div className="source-meta" style={{ marginTop: '0.2rem' }}>
                        {src.lastVerifiedAt ?? '미확인(수동 확인)'}
                      </div>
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
                              {station.name}
                            </button>
                          );
                        })}
                      </div>
                      {impactedGoals.length > 0 && (
                        <div className="source-meta" style={{ marginTop: '0.3rem' }}>
                          경로:{' '}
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
