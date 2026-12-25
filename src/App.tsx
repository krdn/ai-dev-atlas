import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CaseStudiesView } from './components/CaseStudiesView';
import { CatalogView } from './components/CatalogView';
import { OntologyWorkbenchView } from './components/OntologyWorkbenchView';
import { SourcesView } from './components/SourcesView';
import { StagesView } from './components/StagesView';
import { StationDetail } from './components/StationDetail';
import { TransitMap } from './components/TransitMap';
import {
  ATLAS_DATA,
  CASE_STUDIES,
  CASE_STUDY_BY_ID,
  GOAL_BY_ID,
  GOAL_PATHS,
  searchAtlas,
  STATION_BY_ID,
  STATIONS,
  TECH_BY_ID,
  TIER_META,
} from './data';
import type { ImportanceTier } from './types/atlas';
import type { Ontology4DMode } from './types/ontology';
import {
  type AtlasProgressState,
  createEmptyProgress,
  loadProgress,
  saveProgress,
} from './utils/storage';
import {
  type AtlasUrlState,
  type AtlasViewMode,
  buildSafeShareLink,
  readStateFromLocation,
  serializeUrlState,
  tryParseHashState,
} from './utils/urlState';

export function App() {
  const [urlState, setUrlState] = useState<AtlasUrlState>(() => readStateFromLocation());
  const initialLoad = useMemo(() => loadProgress(), []);
  const [progress, setProgress] = useState<AtlasProgressState>(initialLoad.state);
  const [storageNotice, setStorageNotice] = useState<string | null>(() =>
    initialLoad.incompatibleVersion
      ? '상위 버전 진척 데이터가 있어 기존 저장본을 덮어쓰지 않습니다.'
      : !initialLoad.storageAvailable
        ? '브라우저 저장소가 제한되어 진척이 이 화면에만 임시 유지됩니다.'
        : null,
  );
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const shareTimerRef = useRef<number | null>(null);
  const lastWrittenHashRef = useRef<string | null>(null);

  // http(s)에서는 쿼리 replaceState, file://에서는 replaceState 우선 + 자체 기록 해시 무시로 입력/뒤로가기 보존
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const nextSearch = serializeUrlState(urlState);
    try {
      if (window.location.protocol === 'file:') {
        const nextHash = `#${nextSearch.slice(1)}`;
        if (window.location.hash !== nextHash) {
          lastWrittenHashRef.current = nextHash;
          try {
            window.history.replaceState(null, '', nextHash);
          } catch {
            window.location.hash = nextHash;
          }
        }
      } else if (window.location.search !== nextSearch) {
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${nextSearch}${window.location.hash}`,
        );
      }
    } catch {
      // 일부 제한된 샌드박스/로컬 파일 환경에서 주소 갱신이 막혀도 화면은 정상 동작
    }
  }, [urlState]);

  useEffect(() => {
    const onPopState = () => {
      if (window.location.protocol === 'file:') {
        const parsed = tryParseHashState(window.location.hash);
        if (!parsed) return;
        setUrlState((prev) =>
          serializeUrlState(prev) === serializeUrlState(parsed) ? prev : parsed,
        );
        return;
      }
      setUrlState(readStateFromLocation());
    };
    const onHashChange = () => {
      if (window.location.hash === lastWrittenHashRef.current) {
        lastWrittenHashRef.current = null;
        return;
      }
      // #main-content 같은 일반 앵커 해시는 현재 선택 상태를 초기화하지 않고 무시
      const parsed = tryParseHashState(window.location.hash);
      if (!parsed) return;
      setUrlState((prev) =>
        serializeUrlState(prev) === serializeUrlState(parsed) ? prev : parsed,
      );
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  useEffect(() => {
    if (initialLoad.incompatibleVersion) return;
    const ok = saveProgress(progress);
    if (!ok) {
      setStorageNotice('브라우저 저장소가 제한되어 진척이 이 화면에만 임시 유지됩니다.');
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
  const activeCaseStudy =
    (urlState.caseId ? CASE_STUDY_BY_ID.get(urlState.caseId) : undefined) ?? CASE_STUDIES[0]!;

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
      caseId: undefined,
      caseAreaId: undefined,
      ontologyNodeId: undefined,
      ontologyMode: undefined,
      ontologyScenarioId: undefined,
      ontologyT: undefined,
    });
  };

  const handleSelectStation = (stationId: string, techId: string | null = null) => {
    if (!STATION_BY_ID.has(stationId)) return;
    updateUrlState({
      stationId,
      techId,
      view: 'map',
      caseId: undefined,
      caseAreaId: undefined,
      ontologyNodeId: undefined,
      ontologyMode: undefined,
      ontologyScenarioId: undefined,
      ontologyT: undefined,
    });
  };

  const handleSelectTech = (techId: string) => {
    if (!TECH_BY_ID.has(techId)) return;
    updateUrlState({
      view: 'catalog',
      techId,
      query: '',
      tier: 'all',
      caseId: undefined,
      caseAreaId: undefined,
      ontologyNodeId: undefined,
      ontologyMode: undefined,
      ontologyScenarioId: undefined,
      ontologyT: undefined,
    });
  };

  const handleOpenCaseStudy = (caseId: string, areaId?: string) => {
    const targetCase = CASE_STUDY_BY_ID.get(caseId) ?? CASE_STUDIES[0];
    if (!targetCase) return;
    const validArea = areaId && targetCase.areas.some((a) => a.id === areaId) ? areaId : undefined;
    updateUrlState({
      view: 'case-study',
      techId: null,
      caseId: targetCase.id,
      caseAreaId: validArea,
      ontologyNodeId: undefined,
      ontologyMode: undefined,
      ontologyScenarioId: undefined,
      ontologyT: undefined,
    });
    if (!validArea && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleOpenOntology = (
    nodeId?: string,
    mode?: Ontology4DMode,
    scenarioId?: string,
    t?: number,
  ) => {
    updateUrlState({
      view: 'ontology',
      caseId: undefined,
      caseAreaId: undefined,
      ontologyNodeId: nodeId,
      ontologyMode: mode ?? 'evolution',
      ontologyScenarioId: scenarioId,
      ontologyT: t,
    });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleSyncOntologyUrl = useCallback(
    (patch: {
      ontologyNodeId?: string;
      ontologyMode?: Ontology4DMode;
      ontologyScenarioId?: string;
      ontologyT?: number;
    }) => {
      setUrlState((prev) => {
        if (prev.view !== 'ontology') return prev;
        if (
          prev.ontologyNodeId === patch.ontologyNodeId &&
          prev.ontologyMode === patch.ontologyMode &&
          prev.ontologyScenarioId === patch.ontologyScenarioId &&
          prev.ontologyT === patch.ontologyT
        ) {
          return prev;
        }
        return { ...prev, ...patch };
      });
    },
    [],
  );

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
      return { ...prev, completedStations: nextStations };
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
    const { shareText, isLocalFile } = buildSafeShareLink(urlState);
    let message: string;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareText);
        message = isLocalFile
          ? `로컬 파일 경로를 제외하고 선택 상태(${shareText})만 복사했습니다. 웹 주소 뒤에 붙여 공유하세요.`
          : '현재 선택 상태 링크를 복사했습니다.';
      } else {
        message = isLocalFile
          ? `로컬 파일 모드: 경로 없이 선택 상태(${shareText})만 공유하세요.`
          : `자동 복사가 제한되어 있습니다. 주소창 링크(${shareText})를 복사하세요.`;
      }
    } catch {
      message = isLocalFile
        ? `로컬 파일 모드: 경로 없이 선택 상태(${shareText})만 공유하세요.`
        : `복사에 실패했습니다. 상태 값(${shareText})을 직접 복사하세요.`;
    }
    setShareFeedback(message);
    if (shareTimerRef.current !== null) {
      window.clearTimeout(shareTimerRef.current);
    }
    shareTimerRef.current = window.setTimeout(() => {
      setShareFeedback(null);
      shareTimerRef.current = null;
    }, 4500);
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

      {/* 한 줄의 간결한 상단 헤더 */}
      <header className="topbar">
        <div className="topbar-left">
          <h1 className="brand-title">AI Dev Atlas</h1>
          <nav className="view-tabs" aria-label="보기 전환">
            {(
              [
                { id: 'map', label: '노선도' },
                { id: 'stages', label: '12단계·우선순위' },
                { id: 'catalog', label: `기술 사전 (${ATLAS_DATA.technologies.length})` },
                { id: 'case-study', label: '실전 사례' },
                { id: 'ontology', label: '온톨로지 3D/4D' },
                { id: 'sources', label: `출처·갱신 (${ATLAS_DATA.sources.length})` },
              ] as Array<{ id: AtlasViewMode; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`tab-btn${urlState.view === tab.id ? ' active' : ''}`}
                aria-current={urlState.view === tab.id ? 'page' : undefined}
                onClick={() =>
                  tab.id === 'case-study'
                    ? handleOpenCaseStudy(urlState.caseId ?? CASE_STUDIES[0]!.id)
                    : tab.id === 'ontology'
                      ? handleOpenOntology(urlState.ontologyNodeId, urlState.ontologyMode, urlState.ontologyScenarioId, urlState.ontologyT)
                      : updateUrlState({
                          view: tab.id,
                          caseId: undefined,
                          caseAreaId: undefined,
                          ontologyNodeId: undefined,
                          ontologyMode: undefined,
                          ontologyScenarioId: undefined,
                          ontologyT: undefined,
                        })
                }
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="topbar-right">
          <div className="search-box">
            <label htmlFor="atlas-search" className="sr-only">
              기술·도구·분야 검색 (한국어 또는 영문 약칭)
            </label>
            <input
              id="atlas-search"
              type="search"
              maxLength={120}
              className="search-input"
              placeholder="기술 검색 (예: 멱등성, MCP, SQLx, k6)"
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

          <span className="progress-pill" aria-live="polite">
            {progress.completedStations.length}/{STATIONS.length}역 · 경로{' '}
            {activeGoalCompletedCount}/{activeGoal.steps.length}
          </span>

          <button type="button" className="btn btn-primary btn-sm" onClick={handleStartTodayTask}>
            오늘 할 일
          </button>
          <button type="button" className="btn btn-sm" onClick={handleCopyShareLink}>
            공유
          </button>
          {progress.completedStations.length > 0 && (
            <>
              <button type="button" className="btn btn-sm" onClick={handleResetProgress}>
                {confirmReset ? '초기화 확인' : '초기화'}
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
      </header>

      {/* 상태 알림 (공유·저장소 예외 안내) */}
      <div role="status" aria-live="polite" className="status-banner-slot">
        {shareFeedback && <div className="share-toast">{shareFeedback}</div>}
        {storageNotice && <div className="storage-warn">{storageNotice}</div>}
      </div>

      {/* 슬림한 목표 선택 + 중요도 필터 스트립 (실전 사례·온톨로지 전용 뷰에서는 첫 화면 집중도를 위해 숨김) */}
      {urlState.view !== 'case-study' && urlState.view !== 'ontology' && (
        <section className="goal-strip" aria-label="목표 및 중요도 선택">
          <div className="goal-pills" role="group" aria-label="무엇을 하려나요?">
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
                  <span className="goal-dir-dot" aria-hidden="true">
                    {goal.direction === 'forward' ? '→' : '↺'}
                  </span>
                  <span>{goal.title}</span>
                </button>
              );
            })}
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
        </section>
      )}

      {/* 검색어 입력 시 매칭 기술 즉시 이동 칩 */}
      {hasActiveSearch && (
        <div className="search-results-bar">
          <div className="search-results-head">
            “{urlState.query}” 검색 결과: 분야 {matchedStationIds.size}개 · 기술/도구{' '}
            {matchedTechs.length}개
          </div>
          {matchedTechs.length === 0 && matchedStationIds.size === 0 ? (
            <div style={{ fontSize: '0.92rem', color: 'var(--ink-secondary)' }}>
              일치하는 항목이 없습니다. 한국어 개념(예: 멱등성, 백업)이나 영문 약칭(예: MCP, SQLx,
              k6)으로 검색해 보세요.
            </div>
          ) : (
            <div className="search-chip-list">
              {matchedTechs.slice(0, 12).map((tech) => {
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
                      <span className="search-chip-dest">→ {primaryStation.name}</span>
                    )}
                  </button>
                );
              })}
              {matchedTechs.length > 12 && (
                <button
                  type="button"
                  className="search-chip"
                  onClick={() => updateUrlState({ view: 'catalog' })}
                >
                  전체 {matchedTechs.length}개 결과 사전에서 보기 →
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 메인 콘텐츠 */}
      <main id="main-content" tabIndex={-1}>
        {urlState.view === 'map' && (
          <>
            <aside className="case-entry-banner" aria-label="실전 프로젝트 적용 사례 및 3D/4D 온톨로지 안내">
              <p className="case-entry-text">
                <span className="badge badge-principle">실전 적용 사례</span>
                <span>gon-stock03은 9개 영역에서 어떤 기술을 왜 골랐을까?</span>
              </p>
              <div className="case-entry-actions">
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => handleOpenCaseStudy(CASE_STUDIES[0]!.id)}
                >
                  실전 사례·적용 키트 보기
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleOpenOntology(selectedStation.id)}
                >
                  온톨로지 3D/4D 열기
                </button>
              </div>
            </aside>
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
                key={selectedStation.id}
                station={selectedStation}
                activeGoal={activeGoal}
                tierFilter={urlState.tier}
                highlightedTechId={urlState.techId}
                isCompleted={completedStationSet.has(selectedStation.id)}
                selectedPracticeOptionId={progress.practiceAnswers[selectedStation.id]}
                onToggleComplete={handleToggleComplete}
                onAnswerPractice={handleAnswerPractice}
                onSelectStation={handleSelectStation}
                onOpenCaseArea={handleOpenCaseStudy}
                onOpenOntology={(nodeId) => handleOpenOntology(nodeId)}
              />
            </div>
          </>
        )}

        {urlState.view === 'stages' && (
          <StagesView
            completedStations={completedStationSet}
            onJumpToStation={(stationId, techId) => handleSelectStation(stationId, techId ?? null)}
          />
        )}

        {urlState.view === 'catalog' && (
          <CatalogView
            technologies={matchedTechs}
            query={urlState.query}
            highlightedTechId={urlState.techId}
            onJumpToTech={(stationId, techId) => handleSelectStation(stationId, techId)}
            onOpenCaseArea={handleOpenCaseStudy}
            onOpenOntology={(nodeId) => handleOpenOntology(nodeId)}
          />
        )}

        {urlState.view === 'case-study' && (
          <CaseStudiesView
            caseStudy={activeCaseStudy}
            activeAreaId={urlState.caseAreaId}
            onSelectArea={(areaId) =>
              updateUrlState({
                view: 'case-study',
                caseId: activeCaseStudy.id,
                caseAreaId: areaId,
              })
            }
            onSelectStation={(stationId) => handleSelectStation(stationId, null)}
            onSelectTech={handleSelectTech}
            onOpenOntology={(nodeId) => handleOpenOntology(nodeId)}
          />
        )}

        {urlState.view === 'ontology' && (
          <OntologyWorkbenchView
            initialNodeId={urlState.ontologyNodeId}
            initialMode={urlState.ontologyMode}
            initialScenarioId={urlState.ontologyScenarioId}
            initialT={urlState.ontologyT}
            onSyncUrlState={handleSyncOntologyUrl}
            onJumpToStation={(stationId, techId) => handleSelectStation(stationId, techId ?? null)}
            onJumpToCaseArea={(caseId, areaId) => handleOpenCaseStudy(caseId, areaId)}
            onJumpToTech={handleSelectTech}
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
          AI Dev Atlas v{ATLAS_DATA.version} · {ATLAS_DATA.technologies.length}개 기술/도구 · 기준일{' '}
          {ATLAS_DATA.lastUpdatedAt} · 가상 예시(동네 행사 신청 앱)
        </span>
        <span>
          회원가입·API 키 없이 정적 파일로 동작하며, 주간 출처 점검 후보를 사람 검토 후 초안 PR로
          갱신합니다.
        </span>
      </footer>
    </div>
  );
}
