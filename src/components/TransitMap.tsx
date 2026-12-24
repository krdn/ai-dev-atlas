import { useRef, useState, type KeyboardEvent } from 'react';
import { LINE_BY_ID, STATION_BY_ID, STATIONS, TIER_META, TRANSIT_LINES } from '../data';
import type { GoalPath, ImportanceTier, Station, TransitLine } from '../types/atlas';

interface TransitMapProps {
  activeGoal: GoalPath;
  selectedStationId: string;
  matchedStationIds: Set<string>;
  completedStations: Set<string>;
  tierFilter: ImportanceTier | 'all';
  hasActiveSearch: boolean;
  onSelectStation: (stationId: string) => void;
}

const TRANSFER_CONNECTORS: Array<{ from: string; to: string }> = [
  { from: 'dev-environment', to: 'frontend' },
  { from: 'architecture-design', to: 'data-storage' },
  { from: 'backend', to: 'testing-qa' },
  { from: 'agents-orchestration', to: 'ai-product' },
  { from: 'cicd', to: 'deployment' },
  { from: 'incident-recovery', to: 'optimization-finops' },
];

function renderStationSymbol(
  symbol: TransitLine['symbol'],
  x: number,
  y: number,
  color: string,
  isSelected: boolean,
  isCompleted: boolean,
  isMuted: boolean,
) {
  const strokeColor = isMuted ? '#6b7280' : color;
  const fill = isSelected ? color : isCompleted ? '#ecfdf5' : '#ffffff';
  const strokeWidth = isSelected ? 3.5 : isMuted ? 2 : 2.6;

  switch (symbol) {
    case 'circle':
      return <circle cx={x} cy={y} r={14} fill={fill} stroke={strokeColor} strokeWidth={strokeWidth} />;
    case 'square':
      return (
        <rect
          x={x - 13}
          y={y - 13}
          width={26}
          height={26}
          rx={5}
          fill={fill}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
        />
      );
    case 'diamond':
      return (
        <polygon
          points={`${x},${y - 16} ${x + 16},${y} ${x},${y + 16} ${x - 16},${y}`}
          fill={fill}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
        />
      );
    case 'hexagon':
      return (
        <polygon
          points={`${x - 8},${y - 14} ${x + 8},${y - 14} ${x + 16},${y} ${x + 8},${y + 14} ${x - 8},${y + 14} ${x - 16},${y}`}
          fill={fill}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
        />
      );
    case 'ring':
      return (
        <g>
          <circle cx={x} cy={y} r={15} fill={fill} stroke={strokeColor} strokeWidth={strokeWidth} />
          <circle
            cx={x}
            cy={y}
            r={8.5}
            fill="none"
            stroke={isSelected ? '#ffffff' : strokeColor}
            strokeWidth={1.8}
          />
        </g>
      );
  }
}

function buildRoutePath(stations: Station[]): string {
  if (stations.length === 0) return '';
  return stations
    .map((station, idx) => {
      if (idx === 0) return `M ${station.x} ${station.y}`;
      const prev = stations[idx - 1];
      if (!prev) return `L ${station.x} ${station.y}`;
      if (prev.y === station.y) {
        return `L ${station.x} ${station.y}`;
      }
      const midY = (prev.y + station.y) / 2;
      return `C ${prev.x} ${midY}, ${station.x} ${midY}, ${station.x} ${station.y}`;
    })
    .join(' ');
}

export function TransitMap({
  activeGoal,
  selectedStationId,
  matchedStationIds,
  completedStations,
  tierFilter,
  hasActiveSearch,
  onSelectStation,
}: TransitMapProps) {
  const [showTextEquivalent, setShowTextEquivalent] = useState(false);
  const [showMobileSvg, setShowMobileSvg] = useState(false);
  const stationRefs = useRef<Record<string, SVGGElement | null>>({});

  // 같은 역이 경로에 여러 번 등장해도 첫 순번을 우선 기록
  const goalStepIndexByStation = new Map<string, number>();
  activeGoal.steps.forEach((step, index) => {
    if (!goalStepIndexByStation.has(step.stationId)) {
      goalStepIndexByStation.set(step.stationId, index + 1);
    }
  });

  const goalRouteStations = activeGoal.steps
    .map((step) => STATION_BY_ID.get(step.stationId))
    .filter((station): station is Station => station !== undefined);

  const isReverse = activeGoal.direction === 'reverse';
  const routeStroke = isReverse ? '#be123c' : '#1d4ed8';

  const focusAndSelect = (targetStation: Station | undefined) => {
    if (!targetStation) return;
    onSelectStation(targetStation.id);
    stationRefs.current[targetStation.id]?.focus();
  };

  /** roving tabindex + 방향키·Home·End 실제 포커스 이동 */
  const handleStationKeyDown = (event: KeyboardEvent<SVGGElement>, currentIndex: number) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const current = STATIONS[currentIndex];
      if (current) onSelectStation(current.id);
      return;
    }
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      focusAndSelect(STATIONS[(currentIndex + 1) % STATIONS.length]);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      focusAndSelect(STATIONS[(currentIndex - 1 + STATIONS.length) % STATIONS.length]);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusAndSelect(STATIONS[0]);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusAndSelect(STATIONS[STATIONS.length - 1]);
    }
  };

  return (
    <section className="panel" aria-label="AI 소프트웨어 개발 환승 학습 노선도">
      <div className="map-header">
        <h2 className="map-heading">
          환승 학습 노선도 ({isReverse ? '역방향 사고·복구 오버레이' : '정방향 제작 경로 오버레이'})
        </h2>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            aria-expanded={showTextEquivalent}
            aria-controls="wai-text-equiv-table"
            onClick={() => setShowTextEquivalent((v) => !v)}
          >
            {showTextEquivalent ? '텍스트 동등표 닫기' : '텍스트 동등표 (WAI)'}
          </button>
          <button
            type="button"
            className="btn btn-sm mobile-only-toggle"
            aria-expanded={showMobileSvg}
            aria-controls="transit-svg-figure"
            onClick={() => setShowMobileSvg((v) => !v)}
          >
            {showMobileSvg ? '노선도 그림 접기' : '노선도 그림 보기'}
          </button>
        </div>
      </div>

      {/* 색상 + 선 모양 + 역 기호 범례 */}
      <div className="map-legend" role="group" aria-label="노선 범례">
        {TRANSIT_LINES.map((line) => (
          <span key={line.id} className="legend-item">
            <svg width="28" height="14" aria-hidden="true" focusable="false">
              <line
                x1="2"
                y1="7"
                x2="26"
                y2="7"
                stroke={line.color}
                strokeWidth="3.5"
                strokeDasharray={line.dashArray === 'none' ? undefined : line.dashArray}
              />
            </svg>
            <span>
              {line.shortName} ({line.symbolLabel})
            </span>
          </span>
        ))}
      </div>

      {/* 데스크톱 기본 환승 노선도 SVG (role="group"으로 내부 역 버튼 접근성 트리 노출 유지) */}
      <figure
        id="transit-svg-figure"
        className={`svg-map-figure desktop-map-default${showMobileSvg ? ' mobile-svg-open' : ''}`}
      >
        <div className="svg-map-wrap">
          <svg
            className="transit-svg"
            viewBox="0 0 1040 538"
            role="group"
            aria-labelledby="atlas-map-title atlas-map-desc"
          >
            <title id="atlas-map-title">AI Dev Atlas 17개 분야 5개 호선 환승 학습 지도</title>
            <desc id="atlas-map-desc">
              기초·설계, 구현·데이터, 품질·보안, 배포·운영·복구, 최적화·확장 5개 호선에 17개 역이
              배치되어 있으며 현재 선택된 목표({activeGoal.title})의 추천 경로가 번호와 화살표로
              강조되어 있습니다. 방향키와 Home/End로 역을 이동하고 Enter로 선택합니다.
            </desc>

            <defs>
              <marker
                id="route-arrow-forward"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5.5"
                markerHeight="5.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#1d4ed8" />
              </marker>
              <marker
                id="route-arrow-reverse"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5.5"
                markerHeight="5.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#be123c" />
              </marker>
            </defs>

            {/* 노선 행 라벨 */}
            {TRANSIT_LINES.map((line) => {
              const firstStation = STATION_BY_ID.get(line.stationIds[0] ?? '');
              if (!firstStation) return null;
              return (
                <g key={`label-${line.id}`} aria-hidden="true">
                  <rect
                    x={16}
                    y={firstStation.y - 13}
                    width={84}
                    height={26}
                    rx={6}
                    fill={line.color}
                    opacity={0.12}
                  />
                  <text
                    x={58}
                    y={firstStation.y + 4}
                    textAnchor="middle"
                    fontSize="11.5"
                    fontWeight="700"
                    fill={line.color}
                  >
                    {line.shortName}
                  </text>
                </g>
              );
            })}

            {/* 호선 간 환승 점선 커넥터 */}
            {TRANSFER_CONNECTORS.map(({ from, to }) => {
              const a = STATION_BY_ID.get(from);
              const b = STATION_BY_ID.get(to);
              if (!a || !b) return null;
              const midY = (a.y + b.y) / 2;
              return (
                <path
                  key={`${from}-${to}`}
                  aria-hidden="true"
                  d={`M ${a.x} ${a.y} C ${a.x} ${midY}, ${b.x} ${midY}, ${b.x} ${b.y}`}
                  fill="none"
                  stroke="#c8c2b4"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                />
              );
            })}

            {/* 5개 기본 환승 노선 트랙 */}
            {TRANSIT_LINES.map((line) => {
              const lineStations = line.stationIds
                .map((id) => STATION_BY_ID.get(id))
                .filter((s): s is Station => s !== undefined);
              const d = lineStations
                .map((s, idx) => `${idx === 0 ? 'M' : 'L'} ${s.x} ${s.y}`)
                .join(' ');
              return (
                <path
                  key={line.id}
                  aria-hidden="true"
                  d={d}
                  fill="none"
                  stroke={line.color}
                  strokeWidth={5}
                  strokeLinecap="round"
                  strokeDasharray={line.dashArray === 'none' ? undefined : line.dashArray}
                  opacity={0.28}
                />
              );
            })}

            {/* 현재 선택 목표 경로 오버레이 */}
            {goalRouteStations.length > 1 && (
              <path
                aria-hidden="true"
                d={buildRoutePath(goalRouteStations)}
                fill="none"
                stroke={routeStroke}
                strokeWidth={4.5}
                strokeLinecap="round"
                strokeDasharray={isReverse ? '10 6' : undefined}
                markerMid={isReverse ? 'url(#route-arrow-reverse)' : 'url(#route-arrow-forward)'}
                markerEnd={isReverse ? 'url(#route-arrow-reverse)' : 'url(#route-arrow-forward)'}
                opacity={0.86}
              />
            )}

            {/* 17개 역 노드 (roving tabindex + WCAG 4.5:1 이상 대비 유지) */}
            {STATIONS.map((station, index) => {
              const line = LINE_BY_ID.get(station.lineId);
              if (!line) return null;
              const isSelected = station.id === selectedStationId;
              const stepNum = goalStepIndexByStation.get(station.id);
              const isOnGoal = stepNum !== undefined;
              const isCompleted = completedStations.has(station.id);
              const isMatched = matchedStationIds.has(station.id);
              const isMuted =
                (!isMatched && (hasActiveSearch || tierFilter !== 'all')) ||
                (!isOnGoal && !isSelected && !hasActiveSearch && tierFilter === 'all');

              return (
                <g
                  key={station.id}
                  ref={(el) => {
                    stationRefs.current[station.id] = el;
                  }}
                  className="station-node"
                  role="button"
                  tabIndex={isSelected ? 0 : -1}
                  aria-label={`${station.order}. ${station.name}, ${line.name}, ${TIER_META[station.tier].label}${
                    stepNum ? `, 현재 경로 ${stepNum}단계` : ', 경로 외'
                  }${isCompleted ? ', 완료됨' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => onSelectStation(station.id)}
                  onKeyDown={(e) => handleStationKeyDown(e, index)}
                >
                  <circle className="station-focus-ring" cx={station.x} cy={station.y} r={22} />
                  {isSelected && (
                    <circle
                      cx={station.x}
                      cy={station.y}
                      r={20}
                      fill="none"
                      stroke={routeStroke}
                      strokeWidth={2.5}
                    />
                  )}

                  {renderStationSymbol(
                    line.symbol,
                    station.x,
                    station.y,
                    line.color,
                    isSelected,
                    isCompleted,
                    isMuted,
                  )}

                  <text
                    x={station.x}
                    y={station.y + 4.5}
                    textAnchor="middle"
                    fontSize="11.5"
                    fontWeight="800"
                    fill={
                      isSelected
                        ? '#ffffff'
                        : isCompleted
                          ? '#047857'
                          : isMuted
                            ? '#475467'
                            : '#141923'
                    }
                  >
                    {isCompleted ? '✓' : station.order}
                  </text>

                  {stepNum !== undefined && (
                    <g aria-hidden="true">
                      <circle
                        cx={station.x + 17}
                        cy={station.y - 16}
                        r={10.5}
                        fill={routeStroke}
                        stroke="#ffffff"
                        strokeWidth={2}
                      />
                      <text
                        x={station.x + 17}
                        y={station.y - 12.2}
                        textAnchor="middle"
                        fontSize="10.5"
                        fontWeight="800"
                        fill="#ffffff"
                      >
                        {stepNum}
                      </text>
                    </g>
                  )}

                  {/* 고대비(>= 7:1) 유지 역 이름 라벨 + 배경 후광 */}
                  <text
                    x={station.x}
                    y={station.y + 32}
                    textAnchor="middle"
                    fontSize="13"
                    fontWeight={isSelected || isOnGoal ? '800' : '600'}
                    fill={isMuted ? '#475467' : '#141923'}
                    stroke="#fcfbf8"
                    strokeWidth={4}
                    paintOrder="stroke"
                    strokeLinejoin="round"
                  >
                    {station.order}. {station.name}
                  </text>
                  <text
                    x={station.x}
                    y={station.y + 47}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="600"
                    fill="#475467"
                    stroke="#fcfbf8"
                    strokeWidth={3.5}
                    paintOrder="stroke"
                    strokeLinejoin="round"
                  >
                    {station.stageNumber}단계 · {TIER_META[station.tier].label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
        <figcaption className="sr-only">
          17개 소프트웨어 개발 분야를 5개 환승 노선으로 시각화한 지도입니다. 방향키·Home·End와
          Enter로 역을 선택할 수 있으며 아래 경로 단계 목록과 텍스트 동등표에서 동일한 정보를 확인할
          수 있습니다.
        </figcaption>
      </figure>

      {/* 모바일 전용 세로 환승 경로 및 호선별 역 목록 */}
      <section className="mobile-route-view" aria-label="모바일 세로 환승 노선 목록">
        {TRANSIT_LINES.map((line) => (
          <div key={line.id} className="mobile-line-group">
            <h3 className="mobile-line-title" style={{ color: line.color }}>
              <span aria-hidden="true">●</span> {line.name}
            </h3>
            <ul className="mobile-station-list">
              {line.stationIds.map((stationId) => {
                const station = STATION_BY_ID.get(stationId);
                if (!station) return null;
                const stepNum = goalStepIndexByStation.get(station.id);
                const isSelected = station.id === selectedStationId;
                const isCompleted = completedStations.has(station.id);
                const isFilteredOut =
                  !matchedStationIds.has(station.id) && (hasActiveSearch || tierFilter !== 'all');
                return (
                  <li key={station.id}>
                    <button
                      type="button"
                      className={`mobile-station-btn${isSelected ? ' selected' : ''}${
                        isFilteredOut ? ' dimmed' : ''
                      }`}
                      aria-pressed={isSelected}
                      onClick={() => onSelectStation(station.id)}
                    >
                      <span
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.5rem',
                          fontWeight: 700,
                        }}
                      >
                        <span>
                          {station.order}. {station.name}
                          {isCompleted ? ' ✓' : ''}
                        </span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--ink-secondary)' }}>
                          {stepNum ? `경로 ${stepNum}단계 · ` : ''}
                          {TIER_META[station.tier].label}
                        </span>
                      </span>
                      <span style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                        {station.deliverable}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>

      {/* 현재 목표 경로 단계 스텝 스트립 */}
      <section className="route-stepper" aria-label="현재 목표 추천 경로 순서">
        <h3 className="route-stepper-title">
          {isReverse ? '↺ 역방향 복구 순서' : '→ 정방향 추천 경로'} ({activeGoal.steps.length}단계)
        </h3>
        <ol className="route-step-list">
          {activeGoal.steps.map((step, idx) => {
            const station = STATION_BY_ID.get(step.stationId);
            if (!station) return null;
            const isSelected = station.id === selectedStationId;
            const isCompleted = completedStations.has(station.id);
            return (
              <li key={`${activeGoal.id}-${step.stationId}-${idx}`}>
                <button
                  type="button"
                  className={`route-step-btn${isReverse ? ' reverse' : ''}${
                    isSelected ? ' selected' : ''
                  }`}
                  aria-current={isSelected ? 'step' : undefined}
                  onClick={() => onSelectStation(station.id)}
                >
                  <span className="route-step-top">
                    <span>
                      STEP {idx + 1} · {station.order}. {station.name}
                    </span>
                    {isCompleted && <span style={{ color: 'var(--accent-success)' }}>완료 ✓</span>}
                  </span>
                  <span className="route-step-name">{step.stepTitle}</span>
                  <span className="route-step-origin">{step.originStageNote}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      {/* WAI Complex Images 텍스트 동등 구조화 표 */}
      {showTextEquivalent && (
        <section
          id="wai-text-equiv-table"
          className="text-equiv-section"
          aria-label="환승 노선도 텍스트 동등 표"
        >
          <h3 className="route-stepper-title">
            WAI 텍스트 동등 정보: 17개 역과 선행·후속 관계 전체 표
          </h3>
          <div style={{ overflowX: 'auto' }}>
            <table className="text-equiv-table">
              <thead>
                <tr>
                  <th scope="col">역</th>
                  <th scope="col">호선 / 단계</th>
                  <th scope="col">중요도</th>
                  <th scope="col">만드는 산출물</th>
                  <th scope="col">선행 → 후속</th>
                </tr>
              </thead>
              <tbody>
                {STATIONS.map((station) => {
                  const line = LINE_BY_ID.get(station.lineId);
                  return (
                    <tr key={station.id}>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => onSelectStation(station.id)}
                        >
                          {station.order}. {station.name}
                        </button>
                      </td>
                      <td>
                        {line?.shortName} · {station.stageNumber}단계
                      </td>
                      <td>{TIER_META[station.tier].label}</td>
                      <td>{station.deliverable}</td>
                      <td>
                        선행:{' '}
                        {station.prerequisites
                          .map((id) => STATION_BY_ID.get(id)?.name ?? id)
                          .join(', ') || '없음'}
                        <br />
                        후속:{' '}
                        {station.nextStations
                          .map((id) => STATION_BY_ID.get(id)?.name ?? id)
                          .join(', ') || '없음'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </section>
  );
}
