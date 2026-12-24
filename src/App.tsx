import { useEffect, useMemo, useRef, useState } from 'react';
import { CatalogView } from './components/CatalogView';
import { SourcesView } from './components/SourcesView';
import { StagesView } from './components/StagesView';
import { StationDetail } from './components/StationDetail';
import { TransitMap } from './components/TransitMap';
import {
  ATLAS_DATA,
  GOAL_BY_ID,
  GOAL_PATHS,
  searchAtlas,
  STATION_BY_ID,
  STATIONS,
  TIER_META,
} from './data';
import type { ImportanceTier } from './types/atlas';
import {
  type AtlasProgressState,
  createEmptyProgress,
  loadProgress,
  saveProgress,
} from './utils/storage';
import {
  type AtlasUrlState,
  type AtlasViewMode,
  parseUrlState,
  serializeUrlState,
} from './utils/urlState';

export function App() {
  const [urlState, setUrlState] = useState<AtlasUrlState>(() =>
    parseUrlState(typeof window !== 'undefined' ? window.location.search : ''),
  );
  const initialLoad = useMemo(() => loadProgress(), []);
  const [progress, setProgress] = useState<AtlasProgressState>(initialLoad.state);
  const [storageNotice, setStorageNotice] = useState<string | null>(() =>
    initialLoad.incompatibleVersion
      ? '상위 버전의 진척 데이터가 감지되어 기존 저장본을 덮어쓰지 않습니다.'
      : !initialLoad.storageAvailable
        ? '브라우저 저장소가 제한되어 진척이 이 세션에만 유지됩니다.'
        : null,
  );
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const shareTimerRef = useRef<number | null>(null);

  // 선택 상태가 바뀔 때 주소창 쿼리를 상대 경로·해시 보존 방식으로 동기화
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const nextSearch = serializeUrlState(urlState);
    if (window.location.search !== nextSearch) {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${nextSearch}${window.location.hash}`,
      );
    }
  }, [urlState]);

  useEffect(() => {
    const onPopState = () => setUrlState(parseUrlState(window.location.search));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // 학습 진척 localStorage 자동 저장 (상위 호환 버전 감지 시 덮어쓰지 않음)
  useEffect(() => {
    if (initialLoad.incompatibleVersion) return;
    const ok = saveProgress(progress);
    if (!ok) {
      setStorageNotice('브라우저 저장소가 제한되어 진척이 이 세션에만 유지됩니다.');
    }
  }, [progress, initialLoad.incompatibleVersion]);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
      }
    };
  }, []);

  const activeGoal = GOAL_BY_ID.get(urlState.goalId) ?? GOAL_PATHS[0]!;
  const selectedStation = STATION_BY_ID.get(urlState.stationId) ?? STATIONS[0]!;

  const completedStationSet = useMemo(
    () => new Set(progress.completedStations),
    [progress.completedStations],
  );

  const { matchedStationIds, matchedTechs } = useMemo(
    () => searchAtlas(urlState.query, urlState.tier),
    [urlState.query, urlState.tier],
  );

  const activeGoalCompletedCount = activeGoal.steps.filter((step) =>
    completedStationSet.has(step.stationId),
  ).length;

  const updateUrlState = (patch: Partial<AtlasUrlState>) => {
    setUrlState((prev) => ({ ...prev, ...patch }));
  };

  const handleSelectGoal = (goalId: string) => {
    const goal = GOAL_BY_ID.get(goalId);
    if (!goal) return;
    const firstStepStation = goal.steps[0]?.stationId ?? STATIONS[0]!.id;
    updateUrlState({
      goalId: goal.id,
      stationId: firstStepStation,
      view: 'map',
      techId: null,
    });
  };

  const handleSelectStation = (stationId: string, techId: string | null = null) => {
    if (!STATION_BY_ID.has(stationId)) return;
    updateUrlState({ stationId, techId, view: 'map' });
  };

  const handleStartTodayTask = () => {
    const nextUnfinished =
      activeGoal.steps.find((step) => !completedStationSet.has(step.stationId)) ??
      activeGoal.steps[0];
    if (nextUnfinished) {
      updateUrlState({
        stationId: nextUnfinished.stationId,
        view: 'map',
        techId: nextUnfinished.focusTechIds[0] ?? null,
      });
    }
  };

  const handleToggleComplete = (stationId: string) => {
    setProgress((prev) => {
      const exists = prev.completedStations.includes(stationId);
      const nextStations = exists
        ? prev.completedStations.filter((id) => id !== stationId)
        : [...prev.completedStations, stationId];
      return {
        ...prev,
        completedStations: nextStations,
      };
    });
  };

  const handleAnswerPractice = (stationId: string, optionId: string, isCorrect: boolean) => {
    setProgress((prev) => {
      const nextAnswers = { ...prev.practiceAnswers, [stationId]: optionId };
      if (!isCorrect) {
        return { ...prev, practiceAnswers: nextAnswers };
      }
      const nextStations = prev.completedStations.includes(stationId)
        ? prev.completedStations
        : [...prev.completedStations, stationId];
      return {
        ...prev,
        practiceAnswers: nextAnswers,
        completedStations: nextStations,
      };
    });
  };

  const handleCopyShareLink = async () => {
    const qs = serializeUrlState(urlState);
    const shareUrl = `${window.location.origin}${window.location.pathname}${qs}`;
    if (shareTimerRef.current !== null) {
      window.clearTimeout(shareTimerRef.current);
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        setShareFeedback('현재 선택 상태 링크를 클립보드에 복사했습니다.');
      } else {
        setShareFeedback(`클립보드 자동 복사가 지원되지 않습니다. 주소창 링크를 직접 복사하세요 (${qs}).`);
      }
    } catch {
      setShareFeedback(`클립보드 복사에 실패했습니다. 주소창 링크를 직접 복사하세요 (${qs}).`);
    }
    shareTimerRef.current = window.setTimeout(() => {
      setShareFeedback(null);
      shareTimerRef.current = null;
    }, 4000);
  };

  const handleResetProgress = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setProgress(createEmptyProgress());
    setConfirmReset(false);
  };

  const hasActiveSearch = urlState.query.trim().length > 0;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        본문으로 바로 가기
      </a>

      {/* 상단 컴팩트 마스트헤드 */}
      <header className="masthead">
        <div className="brand-group">
          <div className="brand-title-row">
            <h1 className="brand-title">AI Dev Atlas</h1>
            <span className="brand-tag">17개 분야 · 12단계 · 정방향/역방향 학습 지도</span>
          </div>
          <p className="brand-subtitle">
            목표·선행 지식·실패 원인·검증 증거를 환승 노선도로 연결합니다. 회원가입·API 키 없이
            브라우저에서 바로 실행됩니다.
          </p>
        </div>

        <div className="masthead-actions">
          <span className="progress-pill" aria-live="polite">
            전체 진척 {progress.completedStations.length}/{STATIONS.length}역 · 현재 경로{' '}
            {activeGoalCompletedCount}/{activeGoal.steps.length}
          </span>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleStartTodayTask}>
            오늘 할 일 하나 시작
          </button>
          <button type="button" className="btn btn-sm" onClick={handleCopyShareLink}>
            선택 링크 복사
          </button>
          {progress.completedStations.length > 0 && (
            <>
              <button type="button" className="btn btn-sm" onClick={handleResetProgress}>
                {confirmReset ? '정말 진척 초기화' : '진척 초기화'}
              </button>
              {confirmReset && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setConfirmReset(false)}
                >
                  취소
                </button>
              )}
            </>
          )}
        </div>
        <div role="status" aria-live="polite" style={{ width: '100%' }}>
          {shareFeedback && <div className="share-toast">{shareFeedback}</div>}
          {storageNotice && (
            <div style={{ fontSize: '0.8rem', color: 'var(--accent-warn)', fontWeight: 600 }}>
              {storageNotice}
            </div>
          )}
        </div>
      </header>

      {/* 뷰 전환 · 검색 · 중요도 필터 · 목표 스위처 */}
      <section className="control-strip" aria-label="탐색 및 필터 제어">
        <div className="nav-and-search">
          <nav className="view-tabs" aria-label="보기 전환">
            {(
              [
                { id: 'map', label: '환승 노선도' },
                { id: 'stages', label: '12단계 순서·우선순위' },
                { id: 'catalog', label: `전체 기술 (${ATLAS_DATA.technologies.length})` },
                { id: 'sources', label: `공식 출처·갱신 (${ATLAS_DATA.sources.length})` },
              ] as Array<{ id: AtlasViewMode; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`tab-btn${urlState.view === tab.id ? ' active' : ''}`}
                aria-current={urlState.view === tab.id ? 'page' : undefined}
                onClick={() => updateUrlState({ view: tab.id })}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="filter-tools">
            <div className="search-box">
              <label htmlFor="atlas-search" className="sr-only">
                기술·도구·분야 검색 (한국어 또는 영문 약칭)
              </label>
              <input
                id="atlas-search"
                type="search"
                maxLength={120}
                className="search-input"
                placeholder="기술·약칭 검색 (예: 멱등성, MCP, SQLx, WCAG, k6)"
                value={urlState.query}
                onChange={(e) => updateUrlState({ query: e.target.value })}
              />
              {urlState.query && (
                <button
                  type="button"
                  className="search-clear"
                  aria-label="검색어 지우기"
                  onClick={() => updateUrlState({ query: '', techId: null })}
                >
                  ×
                </button>
              )}
            </div>

            <div className="tier-group" role="group" aria-label="중요도 필터">
              {(
                [
                  { value: 'all', label: '전체' },
                  { value: 'essential', label: TIER_META.essential.label },
                  { value: 'important', label: TIER_META.important.label },
                  { value: 'advanced', label: TIER_META.advanced.label },
                ] as Array<{ value: ImportanceTier | 'all'; label: string }>
              ).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className="tier-btn"
                  aria-pressed={urlState.tier === item.value}
                  onClick={() => updateUrlState({ tier: item.value })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 검색어 입력 시 매칭 기술 즉시 이동 칩 */}
        {hasActiveSearch && (
          <div className="search-results-bar">
            <div className="search-results-head">
              “{urlState.query}” 검색 결과: 관련 역 {matchedStationIds.size}개 · 개별 기술/도구{' '}
              {matchedTechs.length}개
            </div>
            {matchedTechs.length === 0 && matchedStationIds.size === 0 ? (
              <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                일치하는 항목이 없습니다. 한국어 개념(예: 백업, 멱등성)이나 영문 약칭(예: PRD,
                ERD, RAG, OWASP)으로 검색해 보세요.
              </div>
            ) : (
              <div className="search-chip-list">
                {matchedTechs.slice(0, 10).map((tech) => {
                  const primaryStationId = tech.stationIds[0];
                  const primaryStation = primaryStationId
                    ? STATION_BY_ID.get(primaryStationId)
                    : undefined;
                  return (
                    <button
                      key={tech.id}
                      type="button"
                      className="search-chip"
                      onClick={() => {
                        if (primaryStationId) handleSelectStation(primaryStationId, tech.id);
                      }}
                    >
                      <span>{tech.name}</span>
                      {primaryStation && (
                        <span style={{ color: 'var(--ink-muted)', fontSize: '0.75rem' }}>
                          → {primaryStation.order}. {primaryStation.name}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 목표 전환기 (정방향 제작 + 역방향 장애 원인·복구) */}
        <div className="goal-bar">
          <div className="goal-bar-head">
            <span className="goal-label">
              목표 선택 (같은 지도에서 정방향 제작과 역방향 장애 복구 경로가 바뀝니다)
            </span>
          </div>
          <div className="goal-pills" role="group" aria-label="학습 목표 선택">
            {GOAL_PATHS.map((goal) => {
              const isActive = goal.id === activeGoal.id;
              return (
                <button
                  key={goal.id}
                  type="button"
                  className={`goal-pill ${goal.direction}${isActive ? ' active' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => handleSelectGoal(goal.id)}
                >
                  <span className="goal-dir-tag">
                    {goal.direction === 'forward' ? '정방향' : '↺ 역추적'}
                  </span>
                  <span>{goal.title}</span>
                </button>
              );
            })}
          </div>

          <div
            className={`goal-context-banner${
              activeGoal.direction === 'reverse' ? ' reverse' : ''
            }`}
          >
            <div className="goal-context-copy">
              <span className="goal-context-title">
                {activeGoal.direction === 'reverse' ? '역방향 사고·복구 시나리오: ' : '제작 목표: '}
                {activeGoal.scenario}
              </span>
              <span className="goal-context-summary">{activeGoal.summary}</span>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => updateUrlState({ view: 'catalog' })}
            >
              숙련자: 전체 기술 바로 탐색
            </button>
          </div>
        </div>
      </section>

      {/* 메인 콘텐츠 */}
      <main id="main-content">
        {urlState.view === 'map' && (
          <div className="main-workspace">
            <TransitMap
              activeGoal={activeGoal}
              selectedStationId={selectedStation.id}
              matchedStationIds={matchedStationIds}
              completedStations={completedStationSet}
              tierFilter={urlState.tier}
              hasActiveSearch={hasActiveSearch}
              onSelectStation={(id) => handleSelectStation(id, null)}
            />
            <StationDetail
              station={selectedStation}
              activeGoal={activeGoal}
              tierFilter={urlState.tier}
              highlightedTechId={urlState.techId}
              isCompleted={completedStationSet.has(selectedStation.id)}
              selectedPracticeOptionId={progress.practiceAnswers[selectedStation.id]}
              onToggleComplete={handleToggleComplete}
              onAnswerPractice={handleAnswerPractice}
              onSelectStation={handleSelectStation}
            />
          </div>
        )}

        {urlState.view === 'stages' && (
          <StagesView
            completedStations={completedStationSet}
            onJumpToStation={(stationId) => handleSelectStation(stationId, null)}
          />
        )}

        {urlState.view === 'catalog' && (
          <CatalogView
            technologies={matchedTechs}
            query={urlState.query}
            onJumpToTech={(stationId, techId) => handleSelectStation(stationId, techId)}
          />
        )}

        {urlState.view === 'sources' && (
          <SourcesView
            onJumpToStation={(stationId) => handleSelectStation(stationId, null)}
            onSelectGoal={handleSelectGoal}
          />
        )}
      </main>

      <footer className="footer-bar">
        <span>
          AI Dev Atlas v{ATLAS_DATA.version} · 데이터 기준일 {ATLAS_DATA.lastUpdatedAt} · 정적 웹
          서비스 (가상 예시: 동네 행사 신청 앱)
        </span>
        <span>실제 AGI를 자처하지 않으며 공식 출처·검증 증거에 기반해 주간 초안 PR로 갱신합니다.</span>
      </footer>
    </div>
  );
}
