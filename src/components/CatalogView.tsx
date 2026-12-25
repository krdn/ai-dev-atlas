import { useEffect, useState } from 'react';
import {
  ATLAS_DATA,
  getCaseStudyAreasByTech,
  SOURCE_BY_ID,
  SOURCE_RELATION_META,
  STATION_BY_ID,
  STATIONS,
  TIER_META,
  VERIFICATION_STATUS_META,
} from '../data';
import type { TechKind, TechnologyItem } from '../types/atlas';

interface CatalogViewProps {
  technologies: TechnologyItem[];
  query: string;
  highlightedTechId?: string | null;
  onJumpToTech: (stationId: string, techId: string) => void;
  onOpenCaseArea: (caseId: string, areaId: string) => void;
  onOpenOntology: (nodeId: string) => void;
}

export function CatalogView({
  technologies,
  query,
  highlightedTechId = null,
  onJumpToTech,
  onOpenCaseArea,
  onOpenOntology,
}: CatalogViewProps) {
  const [kindFilter, setKindFilter] = useState<TechKind | 'all'>('all');
  const [stationFilter, setStationFilter] = useState<string>('all');

  useEffect(() => {
    if (!highlightedTechId) return;
    setKindFilter('all');
    setStationFilter('all');
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`catalog-tech-${highlightedTechId}`);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 40);
    return () => window.clearTimeout(timer);
  }, [highlightedTechId]);

  const filtered = technologies.filter((tech) => {
    if (kindFilter !== 'all' && tech.kind !== kindFilter) return false;
    if (stationFilter !== 'all' && !tech.stationIds.includes(stationFilter)) return false;
    return true;
  });

  return (
    <section className="full-view" aria-label="17개 분야 전체 기술·선택 도구 사전">
      <div className="panel">
        <div className="catalog-head">
          <div>
            <h2 className="map-heading">
              기술 · 선택 도구 사전 ({filtered.length} / 전체 {ATLAS_DATA.technologies.length}개)
            </h2>
            <p className="body-lead">
              서로 다른 기술은 각각 따로 정의하고, 같은 개념의 별칭·번역만 하나로 묶었습니다.{' '}
              <strong>원리</strong>는 공통 필수 개념이며, <strong>선택 도구</strong>는 목적에 맞는
              1~2개만 골라 씁니다.
            </p>
          </div>

          <div className="catalog-controls">
            <label className="sr-only" htmlFor="catalog-station-select">
              분야 선택
            </label>
            <select
              id="catalog-station-select"
              className="catalog-select"
              value={stationFilter}
              onChange={(e) => setStationFilter(e.target.value)}
            >
              <option value="all">전체 17개 분야</option>
              {STATIONS.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.order}. {st.name} ({st.techIds.length})
                </option>
              ))}
            </select>

            <div className="tier-group" role="group" aria-label="원리 및 선택 도구 구분">
              {(
                [
                  { value: 'all', label: '전체' },
                  { value: 'principle', label: '원리' },
                  { value: 'tool', label: '선택 도구' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="tier-btn"
                  aria-pressed={kindFilter === opt.value}
                  onClick={() => setKindFilter(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="panel">
          <p className="body-lead">
            검색어 “{query}” 및 현재 필터 조건에 맞는 기술이 없습니다. 검색어를 비우거나 분야·중요도
            필터를 ‘전체’로 바꿔 보세요.
          </p>
        </div>
      ) : (
        <div className="catalog-grid">
          {filtered.map((tech) => {
            const source = SOURCE_BY_ID.get(tech.sourceId);
            const caseLinks = getCaseStudyAreasByTech(tech.id);
            const primaryCase = caseLinks[0];
            return (
              <article
                key={tech.id}
                id={`catalog-tech-${tech.id}`}
                className={`tech-item${highlightedTechId === tech.id ? ' highlighted' : ''}`}
              >
                <div className="tech-item-head">
                  <span className="tech-name">{tech.name}</span>
                  <span
                    className={`badge ${
                      tech.kind === 'principle' ? 'badge-principle' : 'badge-tool'
                    }`}
                  >
                    {tech.kind === 'principle' ? '원리' : '선택 도구'}
                  </span>
                  <span className={`badge badge-tier-${tech.tier}`}>
                    {TIER_META[tech.tier].label}
                  </span>
                </div>
                <p className="tech-summary">{tech.summary}</p>
                <p className="tech-when">
                  <strong>언제 쓰나:</strong> {tech.whenToUse}
                </p>
                <div className="tech-aliases">별칭: {tech.aliases.join(' · ')}</div>
                <div className="tech-meta-row">
                  {source && (
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="tech-src-link"
                      title={`${SOURCE_RELATION_META[tech.sourceRelation].label} · ${source.title} (${source.url})`}
                    >
                      [{SOURCE_RELATION_META[tech.sourceRelation].label}] {source.title}
                      {source.verificationStatus !== 'verified'
                        ? ` (${VERIFICATION_STATUS_META[source.verificationStatus].shortLabel})`
                        : ''}
                      <span className="sr-only"> (새 탭에서 열림)</span>
                    </a>
                  )}
                  {primaryCase && (
                    <button
                      type="button"
                      className="case-backlink-pill"
                      title={`실전 사례 영역으로 이동: ${primaryCase.area.order}. ${primaryCase.area.title}`}
                      onClick={() => onOpenCaseArea(primaryCase.caseStudy.id, primaryCase.area.id)}
                    >
                      실전 사례: {primaryCase.caseStudy.id}
                    </button>
                  )}
                  <button
                    type="button"
                    className="ontology-jump-pill"
                    title={`${tech.name} 기술을 3D/4D 온톨로지 위성으로 보기`}
                    onClick={() => onOpenOntology(`tech:${tech.id}`)}
                  >
                    3D/4D 온톨로지에서 보기
                  </button>
                  {tech.stationIds.map((stationId) => {
                    const station = STATION_BY_ID.get(stationId);
                    if (!station) return null;
                    return (
                      <button
                        key={stationId}
                        type="button"
                        className="station-jump-pill"
                        onClick={() => onJumpToTech(stationId, tech.id)}
                      >
                        {station.name}
                      </button>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
