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
  isOnGoal: boolean,
  isCompleted: boolean,
  isMuted: boolean,
) {
  const strokeColor = isSelected || isOnGoal ? color : isMuted ? '#6b7280' : color;
  const fill = isSelected ? color : isCompleted ? '#ecfdf5' : '#ffffff';
  const strokeWidth = isSelected ? 3.8 : isOnGoal ? 3 : 2.1;

  switch (symbol) {
    case 'circle':
      return <circle cx={x} cy={y} r={15} fill={fill} stroke={strokeColor} strokeWidth={strokeWidth} />;
    case 'square':
      return (
        <rect
          x={x - 14}
          y={y - 14}
          width={28}
          height={28}
          rx={6}
          fill={fill}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
        />
      );
    case 'diamond':
      return (
        <polygon
          points={`${x},${y - 17} ${x + 17},${y} ${x},${y + 17} ${x - 17},${y}`}
          fill={fill}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
        />
      );
    case 'hexagon':
      return (
        <polygon
          points={`${x - 9},${y - 15} ${x + 9},${y - 15} ${x + 17},${y} ${x + 9},${y + 15} ${x - 9},${y + 15} ${x - 17},${y}`}
          fill={fill}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
        />
      );
    case 'ring':
      return (
        <g>
          <circle cx={x} cy={y} r={16} fill={fill} stroke={strokeColor} strokeWidth={strokeWidth} />
          <circle
            cx={x}
            cy={y}
            r={9.5}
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
  const [showListTable, setShowListTable] = useState(false);
  const [showMobileSvg, setShowMobileSvg] = useState(false);
  const stationRefs = useRef<Record<string, SVGGElement | null>>({});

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

  const currentStepIdx = activeGoal.steps.findIndex((s) => s.stationId === selectedStationId);
  const currentStep = currentStepIdx >= 0 ? activeGoal.steps[currentStepIdx] : activeGoal.steps[0];

  return (
    <section className="panel map-panel" aria-label="AI 소프트웨어 개발 학습 노선도">
      {/* 컴팩트한 지도 상단 줄 */}
      <div className="map-header">
        <div>
          <h2 className="map-heading">
            {isReverse ? '↺ 역추적 경로' : '→ 추천 경로'}: {activeGoal.title}
          </h2>
          <p className="map-subline">{activeGoal.scenario}</p>
        </div>
        <div className="map-header-actions">
          <button
            type="button"
            className="btn btn-sm"
            aria-expanded={showListTable}
            aria-controls="accessible-station-list"
            onClick={() => setShowListTable((v) => !v)}
          >
            {showListTable ? '목록 닫기' : '목록으로 보기'}
          </button>
          <button
            type="button"
            className="btn btn-sm mobile-only-toggle"
            aria-expanded={showMobileSvg}
            aria-controls="transit-svg-figure"
            onClick={() => setShowMobileSvg((v) => !v)}
          >
            {showMobileSvg ? '전체 그림 접기' : '전체 그림 보기'}
          </button>
        </div>
      </div>

      {/* 모바일 최우선 첫 화면: 현재 목표의 첫 행동 + 선택 경로 순서 세로 노선 */}
      <section className="mobile-route-view" aria-label="선택한 목표의 진행 순서">
        {currentStep && (
          <div className={`mobile-first-action${isReverse ? ' reverse' : ''}`}>
            <span className="mobile-first-label">
              {currentStepIdx >= 0
                ? `지금 볼 단계 (${currentStepIdx + 1}/${activeGoal.steps.length})`
                : '첫 행동'}
            </span>
            <strong>{currentStep.stepTitle}</strong>
            <p>{currentStep.action}</p>
          </div>
        )}

        <ol className="mobile-goal-stepper">
          {activeGoal.steps.map((step, idx) => {
            const station = STATION_BY_ID.get(step.stationId);
            if (!station) return null;
            const isSelected = station.id === selectedStationId;
            const isCompleted = completedStations.has(station.id);
            return (
              <li key={`mob-${activeGoal.id}-${step.stationId}-${idx}`}>
                <button
                  type="button"
                  className={`mobile-step-btn${isReverse ? ' reverse' : ''}${
                    isSelected ? ' selected' : ''
                  }`}
                  aria-current={isSelected ? 'step' : undefined}
                  onClick={() => onSelectStation(station.id)}
                >
                  <span className="mobile-step-num" aria-hidden="true">
                    {isCompleted ? '✓' : idx + 1}
                  </span>
                  <span className="mobile-step-body">
                    <span className="mobile-step-title">
                      {station.name} · {step.stepTitle}
                    </span>
                    <span className="mobile-step-origin">{step.originStageNote}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {/* 모바일에서 전체 17개 분야·범례는 필요할 때만 펼치기 */}
        <details className="mobile-all-stations">
          <summary>전체 17개 분야 · 노선 범례 펼치기</summary>
          <div className="mobile-all-inner">
            <div className="map-legend" role="group" aria-label="노선 범례">
              {TRANSIT_LINES.map((line) => (
                <span key={line.id} className="legend-item">
                  <svg width="24" height="12" aria-hidden="true" focusable="false">
                    <line
                      x1="2"
                      y1="6"
                      x2="22"
                      y2="6"
                      stroke={line.color}
                      strokeWidth="3"
                      strokeDasharray={line.dashArray === 'none' ? undefined : line.dashArray}
                    />
                  </svg>
                  <span>{line.shortName}</span>
                </span>
              ))}
            </div>
            {TRANSIT_LINES.map((line) => (
              <div key={line.id} className="mobile-line-group">
                <h3 className="mobile-line-title" style={{ color: line.color }}>
                  {line.name}
                </h3>
                <ul className="mobile-station-list">
                  {line.stationIds.map((stationId) => {
                    const station = STATION_BY_ID.get(stationId);
                    if (!station) return null;
                    const isSelected = station.id === selectedStationId;
                    const isCompleted = completedStations.has(station.id);
                    const isFilteredOut =
                      !matchedStationIds.has(station.id) &&
                      (hasActiveSearch || tierFilter !== 'all');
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
                          <span style={{ fontWeight: 700 }}>
                            {station.name}
                            {isCompleted ? ' ✓' : ''}
                          </span>
                          <span style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                            {TIER_META[station.tier].label} · {station.deliverable}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </details>
      </section>

      {/* 데스크톱 기본 환승 노선도 SVG (PC에서 역명 실제 14px+ 가독성 확보) */}
      <figure
        id="transit-svg-figure"
        className={`svg-map-figure desktop-map-default${showMobileSvg ? ' mobile-svg-open' : ''}`}
      >
        <div className="svg-map-wrap">
          <svg
            className="transit-svg"
            viewBox="0 0 940 476"
            role="group"
            aria-labelledby="atlas-map-title atlas-map-desc"
          >
            <title id="atlas-map-title">AI Dev Atlas 17개 분야 5개 호선 학습 노선도</title>
            <desc id="atlas-map-desc">
              기초·설계, 구현·데이터, 품질·보안, 배포·운영·복구, 최적화·확장 5개 호선에 17개 분야가
              고정 배치되어 있으며, 선택한 목표({activeGoal.title})의 순서가 굵은 선과 번호로
              표시됩니다. 방향키와 Home/End로 이동하고 Enter로 선택합니다.
            </desc>

            <defs>
              <pattern id="atlas-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                <path
                  d="M 32 0 L 0 0 0 32"
                  fill="none"
                  stroke="#ece9df"
                  strokeWidth="1"
                />
              </pattern>
              <marker
                id="route-arrow-forward"
                viewBox="0 0 10 10"
                refX="8.5"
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
                refX="8.5"
                refY="5"
                markerWidth="5.5"
                markerHeight="5.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#be123c" />
              </marker>
            </defs>

            {/* 은은한 지도 모눈 배경 */}
            <rect x="0" y="0" width="940" height="476" fill="#faf9f5" />
            <rect x="0" y="0" width="940" height="476" fill="url(#atlas-grid)" />

            {/* 좌측 호선 라벨 */}
            {TRANSIT_LINES.map((line) => {
              const firstStation = STATION_BY_ID.get(line.stationIds[0] ?? '');
              if (!firstStation) return null;
              return (
                <g key={`label-${line.id}`} aria-hidden="true">
                  <rect
                    x={14}
                    y={firstStation.y - 14}
                    width={96}
                    height={28}
                    rx={7}
                    fill={line.color}
                    opacity={0.11}
                  />
                  <text
                    x={62}
                    y={firstStation.y + 4.5}
                    textAnchor="middle"
                    fontSize="13"
                    fontWeight="700"
                    fill={line.color}
                  >
                    {line.shortName}
                  </text>
                </g>
              );
            })}

            {/* 호선 간 환승 보조 연결선 */}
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
                  stroke="#d5d0c4"
                  strokeWidth={1.8}
                  strokeDasharray="4 4"
                />
              );
            })}

            {/* 5개 기본 환승 노선 트랙 (색상 + 선 모양 병행) */}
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
                  opacity={0.26}
                />
              );
            })}

            {/* 현재 선택 목표 경로 (방향·순서 강조) */}
            {goalRouteStations.length > 1 && (
              <path
                aria-hidden="true"
                d={buildRoutePath(goalRouteStations)}
                fill="none"
                stroke={routeStroke}
                strokeWidth={5}
                strokeLinecap="round"
                strokeDasharray={isReverse ? '10 6' : undefined}
                markerMid={isReverse ? 'url(#route-arrow-reverse)' : 'url(#route-arrow-forward)'}
                markerEnd={isReverse ? 'url(#route-arrow-reverse)' : 'url(#route-arrow-forward)'}
                opacity={0.9}
              />
            )}

            {/* 17개 역 노드: 불필요한 다중 번호 제거, 깔끔한 역명(16.5~17 SVG px -> 실제 14.5px+) */}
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
                  aria-label={`${station.name}, ${line.shortName} 호선, ${TIER_META[station.tier].label}${
                    stepNum ? `, 선택 경로 ${stepNum}번째` : ''
                  }${isCompleted ? ', 완료됨' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => onSelectStation(station.id)}
                  onKeyDown={(e) => handleStationKeyDown(e, index)}
                >
                  <circle className="station-focus-ring" cx={station.x} cy={station.y} r={24} />
                  {isSelected && (
                    <circle
                      cx={station.x}
                      cy={station.y}
                      r={22}
                      fill="none"
                      stroke={routeStroke}
                      strokeWidth={3}
                    />
                  )}

                  {renderStationSymbol(
                    line.symbol,
                    station.x,
                    station.y,
                    isOnGoal || isSelected ? routeStroke : line.color,
                    isSelected,
                    isOnGoal,
                    isCompleted,
                    isMuted,
                  )}

                  {/* 역 내부: 완료 ✓ 또는 현재 경로 순번 (비경로 역은 깔끔한 점) */}
                  {isCompleted ? (
                    <text
                      x={station.x}
                      y={station.y + 5}
                      textAnchor="middle"
                      fontSize="14"
                      fontWeight="800"
                      fill={isSelected ? '#ffffff' : '#047857'}
                    >
                      ✓
                    </text>
                  ) : stepNum !== undefined ? (
                    <text
                      x={station.x}
                      y={station.y + 5}
                      textAnchor="middle"
                      fontSize="13.5"
                      fontWeight="800"
                      fill={isSelected ? '#ffffff' : routeStroke}
                    >
                      {stepNum}
                    </text>
                  ) : (
                    <circle
                      cx={station.x}
                      cy={station.y}
                      r={3.5}
                      fill={isSelected ? '#ffffff' : isMuted ? '#6b7280' : line.color}
                    />
                  )}

                  {/* 선명한 역명 라벨 (배경 후광으로 선 겹침에도 100% 판독) */}
                  <text
                    className="station-label-text"
                    x={station.x}
                    y={station.y + 35}
                    textAnchor="middle"
                    fontSize={isSelected || isOnGoal ? '17' : '16'}
                    fontWeight={isSelected || isOnGoal ? '800' : '600'}
                    fill={isMuted ? '#475467' : '#141923'}
                    stroke="#faf9f5"
                    strokeWidth={5}
                    paintOrder="stroke"
                    strokeLinejoin="round"
                  >
                    {station.name}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* 데스크톱 하단 간결한 범례 + 선택 경로 한 줄 스텝 */}
        <div className="map-footer-bar">
          <div className="map-legend-inline" role="group" aria-label="노선 색·기호 안내">
            {TRANSIT_LINES.map((line) => (
              <span key={line.id} className="legend-item">
                <svg width="22" height="12" aria-hidden="true" focusable="false">
                  <line
                    x1="1"
                    y1="6"
                    x2="21"
                    y2="6"
                    stroke={line.color}
                    strokeWidth="3"
                    strokeDasharray={line.dashArray === 'none' ? undefined : line.dashArray}
                  />
                </svg>
                <span>
                  {line.shortName} ({line.symbolLabel})
                </span>
              </span>
            ))}
          </div>

          <section className="route-stepper" aria-label="선택한 경로 진행 순서">
            <ol className="route-step-rail">
              {activeGoal.steps.map((step, idx) => {
                const station = STATION_BY_ID.get(step.stationId);
                if (!station) return null;
                const isSelected = station.id === selectedStationId;
                const isCompleted = completedStations.has(station.id);
                return (
                  <li key={`${activeGoal.id}-${step.stationId}-${idx}`}>
                    <button
                      type="button"
                      className={`rail-step-pill${isReverse ? ' reverse' : ''}${
                        isSelected ? ' selected' : ''
                      }`}
                      aria-current={isSelected ? 'step' : undefined}
                      onClick={() => onSelectStation(station.id)}
                    >
                      <span className="rail-num">{isCompleted ? '✓' : idx + 1}</span>
                      <span>{station.name}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>

        <figcaption className="sr-only">
          17개 분야를 5개 호선으로 시각화한 학습 노선도입니다. 방향키·Home·End와 Enter로 역을
          선택할 수 있으며 ‘목록으로 보기’에서 표 형태로 동일한 내용을 확인할 수 있습니다.
        </figcaption>
      </figure>

      {/* 텍스트 동등 목록 (자연스러운 한국어 제목) */}
      {showListTable && (
        <section
          id="accessible-station-list"
          className="text-equiv-section"
          aria-label="전체 17개 분야 목록"
        >
          <h3 className="route-stepper-title">전체 17개 분야와 연결 관계 목록</h3>
          <div style={{ overflowX: 'auto' }}>
            <table className="text-equiv-table">
              <thead>
                <tr>
                  <th scope="col">분야</th>
                  <th scope="col">노선 / 순서</th>
                  <th scope="col">중요도</th>
                  <th scope="col">만드는 결과물</th>
                  <th scope="col">먼저 볼 곳 → 다음 갈 곳</th>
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
                          {station.name}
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
                          .join(', ') || '출발'}
                        {' · '}
                        후속:{' '}
                        {station.nextStations
                          .map((id) => STATION_BY_ID.get(id)?.name ?? id)
                          .join(', ') || '순환'}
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
