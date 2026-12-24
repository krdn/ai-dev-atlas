import { useState } from 'react';
import { STATION_BY_ID, TIER_META } from '../data';
import type { TechKind, TechnologyItem } from '../types/atlas';

interface CatalogViewProps {
  technologies: TechnologyItem[];
  query: string;
  onJumpToTech: (stationId: string, techId: string) => void;
}

export function CatalogView({ technologies, query, onJumpToTech }: CatalogViewProps) {
  const [kindFilter, setKindFilter] = useState<TechKind | 'all'>('all');

  const filtered = technologies.filter(
    (tech) => kindFilter === 'all' || tech.kind === kindFilter,
  );

  return (
    <section className="full-view" aria-label="17개 분야 전체 기술·도구 단일 카탈로그">
      <div className="panel">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <div>
            <h2 className="map-heading">
              전체 개별 기술 · 선택지 도구 탐색 ({filtered.length}개)
            </h2>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
              중복 기술은 한 번만 정의하고 여러 분야 역에 연결했습니다.{' '}
              <strong>원리</strong>는 공통 필수 개념이며, <strong>선택지 도구</strong>는 전부 배울
              필요 없이 목적에 맞는 1~2개만 골라 씁니다.
            </p>
          </div>
          <div className="tier-group" role="group" aria-label="원리 및 선택지 구분 필터">
            {(
              [
                { value: 'all', label: '전체' },
                { value: 'principle', label: '핵심 원리' },
                { value: 'tool', label: '선택지 도구' },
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

      {filtered.length === 0 ? (
        <div className="panel">
          <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>
            검색어 “{query}” 및 현재 필터 조건에 맞는 기술이 없습니다. 검색어를 비우거나 중요도
            필터를 ‘전체’로 바꿔 보세요.
          </p>
        </div>
      ) : (
        <div className="catalog-grid">
          {filtered.map((tech) => (
            <article key={tech.id} className="tech-item">
              <div className="tech-item-head">
                <span className="tech-name">{tech.name}</span>
                <span
                  className={`badge ${
                    tech.kind === 'principle' ? 'badge-principle' : 'badge-tool'
                  }`}
                >
                  {tech.kind === 'principle' ? '원리' : '선택지'}
                </span>
                <span className={`badge badge-tier-${tech.tier}`}>
                  {TIER_META[tech.tier].label}
                </span>
              </div>
              <p className="tech-summary">{tech.summary}</p>
              <p className="tech-selection-note">{tech.selectionNote}</p>
              <div style={{ marginTop: '0.4rem', fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                키워드: {tech.aliases.join(' · ')}
              </div>
              <div className="link-pills">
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
                      {station.order}. {station.name} 보기
                    </button>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
