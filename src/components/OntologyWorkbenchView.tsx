import {
  Component,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  buildExpandedOntologyGraph,
  CORE_ONTOLOGY_GRAPH,
  ONTOLOGY_LAYERS,
  ONTOLOGY_LINK_META,
  ONTOLOGY_OBJECT_META,
  resolveOntologyNodeTarget,
} from '../data/ontology/buildOntologyGraph';
import { EVOLUTION_PHASES, KINETIC_SCENARIOS } from '../data/ontology/scenarios';
import type {
  CameraPresetId,
  Ontology4DMode,
  OntologyCameraMode,
  OntologyLinkType,
  OntologyNode,
  OntologyObjectType,
  OntologyQualityMode,
  OntologyRendererMode,
} from '../types/ontology';
import {
  CAMERA_PRESETS,
  clampExplodeFactor,
  clampTimeT,
  computeBlastRadius,
  computeShortestPath,
  evaluate4DFrame,
  filterOntologyGraph,
  reconcileExternalNodeSelection,
} from '../utils/ontologyGraph';
import { Fallback25DOntologyCanvas } from './ontology/Fallback25DOntologyCanvas';

const IS_STANDALONE = typeof __STANDALONE_BUILD__ !== 'undefined' && __STANDALONE_BUILD__;

/** 일반 웹 빌드에서만 Three.js WebGL 렌더러 청크를 지연 로딩한다. */
const LazyThreeOntologyCanvas = lazy(() => import('./ontology/ThreeOntologyCanvas'));

const ALL_OBJECT_TYPES: OntologyObjectType[] = [
  'station',
  'case_area',
  'safety_gate',
  'plane',
  'technology',
];

const ALL_LINK_TYPES: OntologyLinkType[] = [
  'depends_on',
  'implements',
  'guarded_by',
  'verifies',
  'mitigates',
  'isolates',
];

const QUICK_PATH_PRESETS: ReadonlyArray<{ label: string; source: string; target: string }> = [
  { label: '프론트 → Plane L 잠금', source: 'frontend', target: 'plane:L' },
  { label: '중복 요청 → 단일 쓰기 게이트', source: 'case:frontend-ui', target: 'gate-sqlite-single-writer' },
  { label: 'AI 기본기 → 실전 배포·운영', source: 'ai-fundamentals', target: 'case:deploy-ops' },
];

function detectWebGLAvailable(): boolean {
  if (IS_STANDALONE || typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    // 임시 탐색 컨텍스트를 즉시 반환해 브라우저 WebGL 컨텍스트 한도 누적 방지(PM-06)
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

class WebGLErrorBoundary extends Component<
  { fallback: ReactNode; onError: () => void; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; onError: () => void; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export interface OntologyWorkbenchViewProps {
  initialNodeId?: string;
  initialMode?: Ontology4DMode;
  initialScenarioId?: string;
  initialT?: number;
  onSyncUrlState: (patch: {
    ontologyNodeId?: string;
    ontologyMode?: Ontology4DMode;
    ontologyScenarioId?: string;
    ontologyT?: number;
  }) => void;
  onJumpToStation: (stationId: string, techId?: string | null) => void;
  onJumpToCaseArea: (caseId: string, areaId?: string) => void;
  onJumpToTech: (techId: string) => void;
}

type InspectorTab = 'detail' | 'path' | 'list';

export function OntologyWorkbenchView({
  initialNodeId,
  initialMode,
  initialScenarioId,
  initialT,
  onSyncUrlState,
  onJumpToStation,
  onJumpToCaseArea,
  onJumpToTech,
}: OntologyWorkbenchViewProps) {
  const initialResolved = initialNodeId ? resolveOntologyNodeTarget(initialNodeId) : null;

  const [mode, setMode] = useState<Ontology4DMode>(initialMode ?? 'evolution');
  const [scenarioId, setScenarioId] = useState<string>(
    initialScenarioId ?? KINETIC_SCENARIOS[0]!.id,
  );
  const [t, setT] = useState<number>(() =>
    initialT !== undefined ? clampTimeT(initialT) : (initialMode ?? 'evolution') === 'evolution' ? 100 : 58,
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<0.5 | 1 | 2>(1);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    initialResolved?.nodeId ?? null,
  );
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [expandedParentId, setExpandedParentId] = useState<string | null>(
    initialResolved?.expandParentId ?? null,
  );
  const [blastOriginId, setBlastOriginId] = useState<string>(
    initialResolved?.nodeId ?? 'case:storage-ledger',
  );

  // 최단 경로 상태
  const [pathSourceId, setPathSourceId] = useState<string>('frontend');
  const [pathTargetId, setPathTargetId] = useState<string>('plane:L');
  const [pathActive, setPathActive] = useState<boolean>(false);

  // 필터 및 검색 상태 (기본: 핵심 척추 링크 26개 중심, 필요 시 전체 링크 토글)
  const [enabledObjects, setEnabledObjects] = useState<Set<OntologyObjectType>>(
    () => new Set(ALL_OBJECT_TYPES),
  );
  const [enabledLinks, setEnabledLinks] = useState<Set<OntologyLinkType>>(
    () => new Set(ALL_LINK_TYPES),
  );
  const [showAllLinks, setShowAllLinks] = useState<boolean>(false);
  const [nodeQuery, setNodeQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // 카메라 모드(원근/직교 CAD) · 층간 분해(1.0x~2.2x) · 품질(Bloom/표준) · 렌더러 · 전체화면
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('matrix');
  const [cameraRequestNonce, setCameraRequestNonce] = useState(0);
  const [cameraMode, setCameraMode] = useState<OntologyCameraMode>('perspective');
  const [explodeFactor, setExplodeFactor] = useState<number>(1.0);
  const webglSupported = useMemo(() => detectWebGLAvailable(), []);
  const [rendererMode, setRendererMode] = useState<OntologyRendererMode>(() =>
    webglSupported && !IS_STANDALONE ? 'webgl' : 'canvas25d',
  );
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const fullscreenBtnRef = useRef<HTMLButtonElement | null>(null);
  const wasFullscreenRef = useRef(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('detail');
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );
  const [qualityMode, setQualityMode] = useState<OntologyQualityMode>(() => {
    if (typeof window === 'undefined') return 'high';
    const isNarrow = window.innerWidth < 640;
    const isReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return isNarrow || isReduced ? 'standard' : 'high';
  });

  // 확장된 온톨로지 그래프 (핵심 34 + 선택 부모 노드의 동적 위성)
  const activeGraph = useMemo(
    () => buildExpandedOntologyGraph(expandedParentId, CORE_ONTOLOGY_GRAPH),
    [expandedParentId],
  );
  const activeGraphRef = useRef(activeGraph);
  const expandedParentIdRef = useRef(expandedParentId);

  useEffect(() => {
    activeGraphRef.current = activeGraph;
    expandedParentIdRef.current = expandedParentId;
  }, [activeGraph, expandedParentId]);

  // 자신이 onSyncUrlState로 내보낸 마지막 URL 페이로드를 추적해 자기 되먹임을 차단한다.
  const lastSyncedRef = useRef<{
    sig: string;
    nodeId: string | null;
    mode: Ontology4DMode | null;
    scenarioId: string | undefined;
    t: number | undefined;
  }>({
    sig: '',
    nodeId: initialResolved?.nodeId ?? null,
    mode: initialMode ?? null,
    scenarioId: initialScenarioId,
    t: initialT !== undefined ? clampTimeT(initialT) : undefined,
  });

  // 외부 URL 상태가 실제로 바뀌어 들어온 경우에만 반영 (자기 되먹임 및 활성 위성 부모 덮어쓰기 방지)
  useEffect(() => {
    const next = reconcileExternalNodeSelection({
      incomingNodeId: initialNodeId,
      lastSyncedNodeId: lastSyncedRef.current.nodeId,
      activeGraph: activeGraphRef.current,
      currentExpandedParentId: expandedParentIdRef.current,
    });
    if (!next) return;
    setSelectedNodeId(next.nextSelectedNodeId);
    if (next.nextExpandedParentId !== expandedParentIdRef.current) {
      setExpandedParentId(next.nextExpandedParentId);
    }
  }, [initialNodeId]);

  useEffect(() => {
    if (!initialMode || initialMode === lastSyncedRef.current.mode) return;
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (!initialScenarioId || initialScenarioId === lastSyncedRef.current.scenarioId) return;
    setScenarioId(initialScenarioId);
  }, [initialScenarioId]);

  useEffect(() => {
    if (initialT === undefined) return;
    const clamped = clampTimeT(initialT);
    if (clamped === lastSyncedRef.current.t) return;
    setT(clamped);
  }, [initialT]);

  // prefers-reduced-motion 감지 (동작 줄이기 활성 시 표준 품질 전환)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => {
      setReducedMotion(e.matches);
      if (e.matches) setQualityMode('standard');
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Escape 키로 전체화면 종료 및 종료 시 트리거 버튼 포커스 복귀
  useEffect(() => {
    if (isFullscreen) {
      wasFullscreenRef.current = true;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setIsFullscreen(false);
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }
    if (wasFullscreenRef.current) {
      wasFullscreenRef.current = false;
      fullscreenBtnRef.current?.focus();
    }
    return undefined;
  }, [isFullscreen]);

  // 4D 시간축 재생 타이머 (reducedMotion 시 자동 재생 중단)
  useEffect(() => {
    if (!isPlaying) return;
    if (reducedMotion) {
      setIsPlaying(false);
      return;
    }
    const intervalMs = 110;
    const timer = window.setInterval(() => {
      setT((prev) => {
        const step = playbackSpeed === 0.5 ? 1 : playbackSpeed === 2 ? 3 : 2;
        return prev >= 100 ? 0 : Math.min(100, prev + step);
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, playbackSpeed, reducedMotion]);

  // URL 상태 동기화: 자동 재생 중에는 t 동기화를 보류하고, 일시정지·수동 조작·노드/모드/시나리오 변경 시에만 반영한다.
  useEffect(() => {
    const effectiveScenario = mode === 'kinetic' ? scenarioId : undefined;
    const effectiveT = isPlaying ? lastSyncedRef.current.t : Math.round(t);
    const sig = `${selectedNodeId ?? ''}|${mode}|${effectiveScenario ?? ''}|${effectiveT ?? ''}`;
    if (sig === lastSyncedRef.current.sig) return;

    lastSyncedRef.current = {
      sig,
      nodeId: selectedNodeId,
      mode,
      scenarioId: effectiveScenario,
      t: effectiveT,
    };
    onSyncUrlState({
      ontologyNodeId: selectedNodeId ?? undefined,
      ontologyMode: mode,
      ontologyScenarioId: effectiveScenario,
      ontologyT: effectiveT,
    });
  }, [selectedNodeId, mode, scenarioId, t, isPlaying, onSyncUrlState]);

  // 필터 적용
  const { visibleNodes, visibleLinks } = useMemo(
    () =>
      filterOntologyGraph(activeGraph, {
        objectTypes: enabledObjects,
        linkTypes: enabledLinks,
        query: nodeQuery,
      }),
    [activeGraph, enabledObjects, enabledLinks, nodeQuery],
  );

  // 실시간 Blast Radius & 최단 경로 계산
  const blastResult = useMemo(
    () =>
      mode === 'blast'
        ? computeBlastRadius(activeGraph, blastOriginId, 3)
        : null,
    [activeGraph, mode, blastOriginId],
  );

  const shortestPathResult = useMemo(
    () =>
      pathActive
        ? computeShortestPath(activeGraph, pathSourceId, pathTargetId)
        : null,
    [activeGraph, pathActive, pathSourceId, pathTargetId],
  );

  // 결정론적 4D 프레임 상태 (WebGL / 2.5D 동일 소비)
  const frameState = useMemo(
    () =>
      evaluate4DFrame(activeGraph, mode, t, {
        scenarioId,
        blastResult,
        shortestPath: shortestPathResult,
      }),
    [activeGraph, mode, t, scenarioId, blastResult, shortestPathResult],
  );

  const selectedNode: OntologyNode | undefined = selectedNodeId
    ? activeGraph.nodeById.get(selectedNodeId)
    : undefined;

  const selectedConnections = useMemo(() => {
    if (!selectedNode) return { outgoing: [], incoming: [] };
    const outgoing = activeGraph.links
      .filter((l) => l.source === selectedNode.id)
      .map((link) => ({ link, peer: activeGraph.nodeById.get(link.target) }))
      .filter((x): x is { link: typeof x.link; peer: OntologyNode } => Boolean(x.peer));
    const incoming = activeGraph.links
      .filter((l) => l.target === selectedNode.id)
      .map((link) => ({ link, peer: activeGraph.nodeById.get(link.source) }))
      .filter((x): x is { link: typeof x.link; peer: OntologyNode } => Boolean(x.peer));
    return { outgoing, incoming };
  }, [activeGraph, selectedNode]);

  const handleSelectNode = (nodeId: string, focusCamera = false) => {
    setSelectedNodeId(nodeId);
    if (focusCamera) {
      setCameraPreset('focus');
      setCameraRequestNonce((n) => n + 1);
    }
  };

  const handleRunBlastForNode = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    setBlastOriginId(nodeId);
    setMode('blast');
    setT(85);
    setIsPlaying(false);
  };

  const handleToggleSatellites = (node: OntologyNode) => {
    if (expandedParentId === node.id) {
      setExpandedParentId(null);
      if (selectedNodeId?.startsWith('tech:')) {
        setSelectedNodeId(node.id);
      }
    } else {
      setExpandedParentId(node.id);
      setCameraPreset('focus');
      setCameraRequestNonce((n) => n + 1);
    }
  };

  const handleSwitchMode = (nextMode: Ontology4DMode) => {
    setMode(nextMode);
    setIsPlaying(false);
    if (nextMode === 'evolution') {
      setT(100);
    } else if (nextMode === 'kinetic') {
      setT(58);
    } else {
      setBlastOriginId(selectedNode?.id ?? 'case:storage-ledger');
      setT(85);
    }
  };

  const handleStepTimeline = (delta: -1 | 1) => {
    setIsPlaying(false);
    if (mode === 'evolution') {
      const nextIdx = Math.max(0, Math.min(EVOLUTION_PHASES.length - 1, frameState.stageIndex + delta));
      const targetPhase = EVOLUTION_PHASES[nextIdx]!;
      setT(Math.round((targetPhase.startT + targetPhase.endT) / 2));
    } else if (mode === 'kinetic') {
      const stops = [12, 37, 62, 88];
      const nextIdx = Math.max(0, Math.min(stops.length - 1, frameState.stageIndex + delta));
      setT(stops[nextIdx]!);
    } else {
      const stops = [10, 35, 65, 92];
      const nextIdx = Math.max(0, Math.min(stops.length - 1, frameState.stageIndex + delta));
      setT(stops[nextIdx]!);
    }
  };

  const toggleObjectFilter = (type: OntologyObjectType) => {
    setEnabledObjects((prev) => {
      const next = new Set(prev);
      if (next.has(type)) {
        if (next.size > 1) next.delete(type);
      } else {
        next.add(type);
      }
      return next;
    });
  };

  const toggleLinkFilter = (type: OntologyLinkType) => {
    setEnabledLinks((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const handleWebGLFallback = (reason: string) => {
    setRendererMode('canvas25d');
    setFallbackNotice(reason);
  };

  const canUseWebGL = webglSupported && !IS_STANDALONE;
  const effectiveRenderer: OntologyRendererMode =
    canUseWebGL && rendererMode === 'webgl' ? 'webgl' : 'canvas25d';

  const canvasAriaLabel = `5층 AI 소프트웨어 아키텍처 ${
    effectiveRenderer === 'webgl' ? 'WebGL 3D' : '2.5D 경량'
  } 온톨로지 뷰포트 (${cameraMode === 'orthographic' ? '직교 CAD' : '원근'}, 객체 ${
    visibleNodes.length
  }개${selectedNode ? `, 선택: ${selectedNode.shortLabel}` : ''})`;

  const canvasProps = {
    nodes: visibleNodes,
    links: visibleLinks,
    frame: frameState,
    selectedNodeId: selectedNode?.id ?? null,
    hoveredNodeId,
    expandedParentId,
    cameraPreset,
    cameraRequestNonce,
    cameraMode,
    explodeFactor,
    qualityMode,
    showAllLinks,
    hasActivePath: Boolean(shortestPathResult?.found),
    hasActiveBlast: mode === 'blast' && Boolean(blastResult && blastResult.totalImpactedCount > 0),
    reducedMotion,
    canvasAriaLabel,
    canvasDescribedBy: 'ontology-canvas-a11y-desc ontology-controls-hint ontology-mobile-scroll-hint',
    onSelectNode: (id: string) => handleSelectNode(id, false),
    onClearSelection: () => setSelectedNodeId(null),
    onHoverNode: setHoveredNodeId,
    onWebGLFallback: handleWebGLFallback,
  };

  const backboneLinkCount = useMemo(
    () => visibleLinks.filter((l) => l.isBackbone).length,
    [visibleLinks],
  );

  const groupedNodesForList = useMemo(() => {
    const groups: Array<{ type: OntologyObjectType; items: OntologyNode[] }> = [];
    for (const type of ALL_OBJECT_TYPES) {
      const items = visibleNodes.filter((n) => n.type === type);
      if (items.length > 0) groups.push({ type, items });
    }
    return groups;
  }, [visibleNodes]);

  const activeScenario =
    KINETIC_SCENARIOS.find((s) => s.id === scenarioId) ?? KINETIC_SCENARIOS[0]!;

  const sliderAriaValueText = `${
    mode === 'evolution'
      ? '4D 진화 타임라인'
      : mode === 'kinetic'
        ? '4D 장애·변경 파급'
        : '4D 실시간 영향 반경'
  } ${t}% — ${frameState.stageLabel}`;

  return (
    <section
      className={`ontology-workbench${isFullscreen ? ' fullscreen' : ''}`}
      aria-label="Palantir 3D/4D 통합 온톨로지 전술 워크벤치"
    >
      {/* 상단 전술 HUD 툴바 */}
      <header className="ontology-hud-bar">
        <div className="ontology-hud-row">
          <div className="ontology-brand-block">
            <span className="ontology-eyebrow">PALANTIR 3-LAYER ONTOLOGY · 3D / 4D</span>
            <h2 className="ontology-heading">AI 소프트웨어 아키텍처 전술 온톨로지</h2>
          </div>

          <div className="ontology-mode-switch" role="group" aria-label="4D 시뮬레이션 모드">
            {(
              [
                { id: 'evolution', label: '진화 타임라인' },
                { id: 'kinetic', label: '장애·변경 파급' },
                { id: 'blast', label: '실시간 영향 반경' },
              ] as Array<{ id: Ontology4DMode; label: string }>
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                className={`onto-mode-btn${mode === m.id ? ' active' : ''}`}
                aria-pressed={mode === m.id}
                onClick={() => handleSwitchMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="ontology-hud-actions">
            <button
              type="button"
              className={`onto-tool-btn${cameraMode === 'orthographic' ? ' active' : ''}`}
              aria-pressed={cameraMode === 'orthographic'}
              title="원근 3D 투영과 직교 CAD 설계도 투영 전환"
              onClick={() =>
                setCameraMode((prev) => (prev === 'perspective' ? 'orthographic' : 'perspective'))
              }
            >
              {cameraMode === 'orthographic' ? '직교 CAD' : '원근 3D'}
            </button>
            <button
              type="button"
              className={`onto-tool-btn${showAllLinks ? ' active' : ''}`}
              aria-pressed={showAllLinks}
              title="기본 핵심 척추 링크만 보기와 전체 링크 표시 전환"
              onClick={() => setShowAllLinks((v) => !v)}
            >
              {showAllLinks ? `전체 링크 (${visibleLinks.length})` : `핵심 링크 (${backboneLinkCount})`}
            </button>
            <button
              type="button"
              className={`onto-tool-btn${qualityMode === 'high' && !reducedMotion ? ' active' : ''}`}
              aria-pressed={qualityMode === 'high' && !reducedMotion}
              disabled={effectiveRenderer !== 'webgl' || reducedMotion}
              title={
                effectiveRenderer !== 'webgl'
                  ? '2.5D 경량 엔진에서는 표준 품질로 동작합니다'
                  : reducedMotion
                    ? '동작 줄이기 설정에서는 표준 품질을 사용합니다'
                    : '선택적 Bloom 고화질 후처리와 표준 렌더링 전환'
              }
              onClick={() => setQualityMode((prev) => (prev === 'high' ? 'standard' : 'high'))}
            >
              {qualityMode === 'high' && !reducedMotion && effectiveRenderer === 'webgl'
                ? '고화질(Bloom)'
                : '표준'}
            </button>
            <button
              type="button"
              className="onto-tool-btn"
              aria-expanded={showFilters}
              onClick={() => setShowFilters((v) => !v)}
            >
              필터 ({visibleNodes.length})
            </button>
            <button
              type="button"
              className="onto-tool-btn"
              disabled={!canUseWebGL}
              title={
                canUseWebGL
                  ? 'WebGL 3D 엔진과 무의존성 2.5D 경량 엔진 전환'
                  : '오프라인 단일 HTML 또는 WebGL 미지원 환경에서는 2.5D 경량 엔진으로 동작합니다'
              }
              onClick={() =>
                setRendererMode((prev) => (prev === 'webgl' ? 'canvas25d' : 'webgl'))
              }
            >
              {effectiveRenderer === 'webgl' ? 'WebGL 3D' : '2.5D 경량'}
            </button>
            <button
              ref={fullscreenBtnRef}
              type="button"
              className="onto-tool-btn"
              aria-pressed={isFullscreen}
              onClick={() => setIsFullscreen((v) => !v)}
            >
              {isFullscreen ? '전체화면 닫기 (Esc)' : '전체화면'}
            </button>
          </div>
        </div>

        {/* 카메라 프리셋 + 층간 분해 슬라이더 + 노드 빠른 검색 줄 */}
        <div className="ontology-sub-bar">
          <div className="ontology-preset-group" role="group" aria-label="3D 카메라 프리셋">
            {CAMERA_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`onto-preset-btn${cameraPreset === preset.id ? ' active' : ''}`}
                aria-pressed={cameraPreset === preset.id}
                onClick={() => {
                  setCameraPreset(preset.id);
                  setCameraRequestNonce((n) => n + 1);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="ontology-explode-control">
            <label htmlFor="ontology-explode-slider" className="onto-explode-label">
              층간 분해 <strong>{explodeFactor.toFixed(1)}x</strong>
            </label>
            <input
              id="ontology-explode-slider"
              type="range"
              min={1.0}
              max={2.2}
              step={0.1}
              value={explodeFactor}
              aria-valuetext={`5층 아키텍처 층간 분해 ${explodeFactor.toFixed(1)}배`}
              className="onto-explode-slider"
              onChange={(e) => setExplodeFactor(clampExplodeFactor(Number(e.target.value)))}
            />
          </div>

          <div className="ontology-search-wrap">
            <label htmlFor="ontology-node-search" className="sr-only">
              온톨로지 객체 검색
            </label>
            <input
              id="ontology-node-search"
              type="search"
              className="onto-search-input"
              placeholder="객체 검색 (예: 원장, Plane L, 리스, SQLite)"
              value={nodeQuery}
              onChange={(e) => setNodeQuery(e.target.value)}
            />
          </div>
        </div>

        {/* 접이식 Object / Link 필터 칩 */}
        {showFilters && (
          <div className="ontology-filter-drawer" aria-label="Object 및 Link 필터">
            <div className="ontology-filter-group">
              <span className="onto-filter-label">객체 유형 (Object)</span>
              <div className="onto-chip-row">
                {ALL_OBJECT_TYPES.map((type) => {
                  const meta = ONTOLOGY_OBJECT_META[type];
                  const active = enabledObjects.has(type);
                  return (
                    <button
                      key={type}
                      type="button"
                      className={`onto-filter-chip${active ? ' active' : ''}`}
                      aria-pressed={active}
                      onClick={() => toggleObjectFilter(type)}
                    >
                      <span className="onto-dot" style={{ background: meta.color }} />
                      <span>{meta.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="ontology-filter-group">
              <span className="onto-filter-label">관계 유형 (Link)</span>
              <div className="onto-chip-row">
                {ALL_LINK_TYPES.map((type) => {
                  const meta = ONTOLOGY_LINK_META[type];
                  const active = enabledLinks.has(type);
                  return (
                    <button
                      key={type}
                      type="button"
                      className={`onto-filter-chip${active ? ' active' : ''}`}
                      aria-pressed={active}
                      onClick={() => toggleLinkFilter(type)}
                    >
                      <span className="onto-dot" style={{ background: meta.color }} />
                      <span>{meta.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {fallbackNotice && (
          <div className="onto-notice-bar" role="status" aria-live="polite">
            {fallbackNotice}
          </div>
        )}
      </header>

      {/* 중앙 3D/4D 캔버스 + 우측 Palantir Object Explorer 인스펙터 */}
      <div className="ontology-stage-grid">
        <div className="ontology-viewport-card">
          {/* 스크린리더용 캔버스 구조·대체 탐색 안내 */}
          <p id="ontology-canvas-a11y-desc" className="sr-only">
            5개 아키텍처 층(L5 AI·협업부터 L1 인프라·게이트·4평면)과 생애주기 흐름을 시각화한
            인터랙티브 뷰포트입니다. 키보드 사용자는 우측 인스펙터의 객체 목록 탭과 하단 4D 시간축
            컨트롤로 모든 객체·경로·시나리오를 동일하게 탐색할 수 있습니다.
          </p>

          {/* 상단 좌측 텔레메트리 HUD (live 상태 요약과 슬라이더 연동 분해 배율 pill을 분리해 낭독 중복 방지) */}
          <div className="onto-telemetry-bar">
            <div
              className="onto-telemetry-live"
              role="status"
              aria-live={isPlaying ? 'off' : 'polite'}
              aria-atomic="false"
            >
              <span className="onto-telemetry-pill">
                엔진:{' '}
                <strong>
                  {effectiveRenderer === 'webgl' ? 'WebGL 3D' : '2.5D 투영'} ·{' '}
                  {cameraMode === 'orthographic' ? '직교 CAD' : '원근'}
                </strong>
              </span>
              <span className="onto-telemetry-pill">
                객체: <strong>{visibleNodes.length}</strong> · 척추:{' '}
                <strong>{showAllLinks ? visibleLinks.length : backboneLinkCount}</strong>
              </span>
              {expandedParentId && (
                <span className="onto-telemetry-pill satellite">
                  위성 펼침: <strong>{CORE_ONTOLOGY_GRAPH.nodeById.get(expandedParentId)?.shortLabel}</strong>
                </span>
              )}
              {shortestPathResult?.found && (
                <span className="onto-telemetry-pill path">
                  최단 경로: <strong>{shortestPathResult.steps.length}홉</strong>
                </span>
              )}
            </div>
            {explodeFactor > 1.01 && (
              <span
                className="onto-telemetry-pill onto-telemetry-explode"
                data-explode-pill="true"
                aria-hidden="true"
              >
                분해: <strong>{explodeFactor.toFixed(1)}x</strong>
              </span>
            )}
            {selectedNode && (
              <button
                type="button"
                className="onto-telemetry-clear-btn"
                onClick={() => setSelectedNodeId(null)}
              >
                선택 해제 ×
              </button>
            )}
          </div>

          {/* 3D / 2.5D 캔버스 마운트 */}
          {effectiveRenderer === 'webgl' ? (
            <WebGLErrorBoundary
              fallback={<Fallback25DOntologyCanvas {...canvasProps} />}
              onError={() => handleWebGLFallback('WebGL 렌더 오류로 2.5D 경량 엔진으로 자동 전환했습니다.')}
            >
              <Suspense fallback={<Fallback25DOntologyCanvas {...canvasProps} />}>
                <LazyThreeOntologyCanvas {...canvasProps} />
              </Suspense>
            </WebGLErrorBoundary>
          ) : (
            <Fallback25DOntologyCanvas {...canvasProps} />
          )}

          {/* 좌하단 범례 + 우하단 조작·모바일 스크롤 안내 */}
          <div className="onto-canvas-footer">
            <div className="onto-legend" aria-label="객체 및 4D 상태 범례">
              {ALL_OBJECT_TYPES.map((type) => (
                <span key={type} className="onto-legend-item">
                  <span className="onto-dot" style={{ background: ONTOLOGY_OBJECT_META[type].color }} />
                  <span>{ONTOLOGY_OBJECT_META[type].shortLabel}</span>
                </span>
              ))}
              <span className="onto-legend-item">
                <span className="onto-dot" style={{ background: '#f43f5e' }} />
                <span>파급/잠금</span>
              </span>
              <span className="onto-legend-item">
                <span className="onto-dot" style={{ background: '#fde047' }} />
                <span>최단 경로</span>
              </span>
            </div>
            <span id="ontology-controls-hint" className="onto-controls-hint">
              드래그 회전 · Shift/우클릭 이동 · 휠 줌 · 클릭 선택(배경 클릭 해제) · 키보드는 객체 목록 사용
            </span>
            <span id="ontology-mobile-scroll-hint" className="onto-mobile-scroll-hint">
              세로 스와이프로 페이지 스크롤 · 가로 드래그로 회전 · 탭으로 객체 선택 · 아래 객체 목록에서 전체 탐색
            </span>
          </div>
        </div>

        {/* 우측 Palantir Object Explorer 인스펙터 */}
        <aside className="ontology-inspector" aria-label="Palantir Object Explorer 인스펙터">
          <div className="onto-inspector-tabs" role="tablist" aria-label="인스펙터 패널 전환">
            {(
              [
                { id: 'detail', label: '객체 상세' },
                { id: 'path', label: '최단 경로' },
                { id: 'list', label: `객체 목록 (${visibleNodes.length})` },
              ] as Array<{ id: InspectorTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                id={`onto-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={inspectorTab === tab.id}
                aria-controls={`onto-panel-${tab.id}`}
                className={`onto-insp-tab${inspectorTab === tab.id ? ' active' : ''}`}
                onClick={() => setInspectorTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {inspectorTab === 'detail' && !selectedNode && (
            <div
              id="onto-panel-detail"
              className="onto-inspector-body"
              role="tabpanel"
              aria-labelledby="onto-tab-detail"
            >
              <div className="onto-insp-badges">
                <span className="onto-meta-pill">5층 아키텍처 데크</span>
                <span className="onto-meta-pill">핵심 척추 {backboneLinkCount}선</span>
              </div>
              <h3 className="onto-insp-title">5층 공간 온톨로지 개요</h3>
              <p className="onto-insp-summary">
                기본 화면에서는 5층 유리 데크(L5~L1)와 좌→우 생애주기 흐름, 그리고 핵심 구조 척추{' '}
                {backboneLinkCount}개 경로만 선명하게 보여 97개 선 엉킴을 해소합니다. 임의의 노드를
                클릭하면 1홉 인과 광섬유와 한글 관계 뱃지가 즉시 점등됩니다.
              </p>

              <div className="onto-deck-overview-list">
                {ONTOLOGY_LAYERS.map((layer) => (
                  <div key={layer.id} className="onto-deck-overview-row">
                    <span className="onto-deck-overview-code" style={{ color: layer.color }}>
                      {layer.code}
                    </span>
                    <span className="onto-deck-overview-name">{layer.shortLabel}</span>
                  </div>
                ))}
              </div>

              <div className="onto-jump-section">
                <h4 className="onto-sec-title">핵심 랜드마크 바로 선택</h4>
                <div className="onto-jump-row">
                  {(
                    [
                      { id: 'case:storage-ledger', label: '실전 원장·DB' },
                      { id: 'gate-sqlite-single-writer', label: '단일 쓰기 게이트' },
                      { id: 'gate-kis-lease', label: 'API 4레인 게이트' },
                      { id: 'gate-plane-l-lock', label: 'Plane L 잠금' },
                      { id: 'backend', label: '백엔드 역' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="onto-jump-btn"
                      onClick={() => handleSelectNode(item.id, false)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {inspectorTab === 'detail' && selectedNode && (
            <div
              id="onto-panel-detail"
              className="onto-inspector-body"
              role="tabpanel"
              aria-labelledby="onto-tab-detail"
            >
              <div className="onto-insp-badges">
                <span
                  className="onto-type-badge"
                  style={{
                    borderColor: `${ONTOLOGY_OBJECT_META[selectedNode.type].color}66`,
                    color: ONTOLOGY_OBJECT_META[selectedNode.type].color,
                  }}
                >
                  {ONTOLOGY_OBJECT_META[selectedNode.type].shortLabel}
                </span>
                <span className="onto-meta-pill">
                  {ONTOLOGY_LAYERS.find((l) => l.id === selectedNode.layer)?.shortLabel}
                </span>
                <span className="onto-meta-pill">진화 {selectedNode.phase}단계</span>
              </div>

              <h3 className="onto-insp-title">{selectedNode.label}</h3>
              <p className="onto-insp-sub">{selectedNode.subtitle}</p>
              <p className="onto-insp-summary">{selectedNode.summary}</p>

              <div className="onto-metrics-grid">
                {selectedNode.metrics.map((m) => (
                  <div key={m.label} className="onto-metric-box">
                    <span className="onto-metric-label">{m.label}</span>
                    <strong className="onto-metric-val">{m.value}</strong>
                  </div>
                ))}
                <div className="onto-metric-box">
                  <span className="onto-metric-label">연결 출처/근거</span>
                  <strong className="onto-metric-val">{selectedNode.sourceCount}건</strong>
                </div>
              </div>

              {/* 핵심 전술 액션 버튼 */}
              <div className="onto-action-stack">
                <button
                  type="button"
                  className="onto-cta-blast"
                  onClick={() => handleRunBlastForNode(selectedNode.id)}
                >
                  ⚡ 이 노드가 바뀌면? (4D 영향 반경 실행)
                </button>

                {selectedNode.relatedTechIds.length > 0 && (
                  <button
                    type="button"
                    className={`onto-cta-sat${expandedParentId === selectedNode.id ? ' active' : ''}`}
                    aria-pressed={expandedParentId === selectedNode.id}
                    onClick={() => handleToggleSatellites(selectedNode)}
                  >
                    {expandedParentId === selectedNode.id
                      ? `하위 기술 위성 접기 (${selectedNode.relatedTechIds.length}개)`
                      : `하위 기술 위성 3D 펼치기 (${selectedNode.relatedTechIds.length}개)`}
                  </button>
                )}

                {selectedNode.parentNodeId && (
                  <button
                    type="button"
                    className="onto-cta-secondary"
                    onClick={() => handleSelectNode(selectedNode.parentNodeId!, true)}
                  >
                    ← 상위 핵심 객체로 돌아가기
                  </button>
                )}

                <button
                  type="button"
                  className="onto-cta-secondary"
                  onClick={() => {
                    setPathSourceId(selectedNode.id);
                    setInspectorTab('path');
                  }}
                >
                  이 노드에서 최단 경로 탐색 →
                </button>
              </div>

              {/* 기존 뷰 양방향 점프 */}
              <div className="onto-jump-section">
                <h4 className="onto-sec-title">AI Dev Atlas 기존 뷰 양방향 점프</h4>
                <div className="onto-jump-row">
                  {selectedNode.stationId && (
                    <button
                      type="button"
                      className="onto-jump-btn"
                      onClick={() =>
                        onJumpToStation(selectedNode.stationId!, selectedNode.techId ?? null)
                      }
                    >
                      노선도 역으로 이동 →
                    </button>
                  )}
                  {selectedNode.caseId && (
                    <button
                      type="button"
                      className="onto-jump-btn"
                      onClick={() =>
                        onJumpToCaseArea(selectedNode.caseId!, selectedNode.caseAreaId)
                      }
                    >
                      실전 사례 영역 보기 →
                    </button>
                  )}
                  {selectedNode.techId && (
                    <button
                      type="button"
                      className="onto-jump-btn"
                      onClick={() => onJumpToTech(selectedNode.techId!)}
                    >
                      기술 사전에서 보기 →
                    </button>
                  )}
                </div>
              </div>

              {/* 입/출력 온톨로지 링크 목록 */}
              <div className="onto-links-section">
                <h4 className="onto-sec-title">
                  연결된 온톨로지 링크 (출력 {selectedConnections.outgoing.length} · 입력{' '}
                  {selectedConnections.incoming.length})
                </h4>
                <div className="onto-conn-list">
                  {selectedConnections.outgoing.map(({ link, peer }) => (
                    <button
                      key={link.id}
                      type="button"
                      className="onto-conn-item"
                      onClick={() => handleSelectNode(peer.id, true)}
                    >
                      <span
                        className="onto-conn-type"
                        style={{ color: ONTOLOGY_LINK_META[link.type].color }}
                      >
                        → {ONTOLOGY_LINK_META[link.type].shortLabel}
                      </span>
                      <span className="onto-conn-peer">{peer.shortLabel}</span>
                      <span className="onto-conn-note">{link.label}</span>
                    </button>
                  ))}
                  {selectedConnections.incoming.map(({ link, peer }) => (
                    <button
                      key={`in-${link.id}`}
                      type="button"
                      className="onto-conn-item"
                      onClick={() => handleSelectNode(peer.id, true)}
                    >
                      <span
                        className="onto-conn-type"
                        style={{ color: ONTOLOGY_LINK_META[link.type].color }}
                      >
                        ← {ONTOLOGY_LINK_META[link.type].shortLabel}
                      </span>
                      <span className="onto-conn-peer">{peer.shortLabel}</span>
                      <span className="onto-conn-note">{link.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {inspectorTab === 'path' && (
            <div
              id="onto-panel-path"
              className="onto-inspector-body"
              role="tabpanel"
              aria-labelledby="onto-tab-path"
            >
              <h3 className="onto-insp-title">최단 의존 · 방어 경로 탐색</h3>
              <p className="onto-insp-summary">
                임의의 두 객체 사이를 연결하는 최단 온톨로지 경로를 BFS로 산출해 3D 캔버스에 발광
                레이저 빔으로 강조합니다.
              </p>

              <div className="onto-path-presets">
                {QUICK_PATH_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="onto-chip-btn"
                    onClick={() => {
                      setPathSourceId(preset.source);
                      setPathTargetId(preset.target);
                      setPathActive(true);
                      setSelectedNodeId(preset.source);
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="onto-path-form">
                <label className="onto-field-label" htmlFor="onto-path-src">
                  출발 객체
                </label>
                <select
                  id="onto-path-src"
                  className="onto-select"
                  value={pathSourceId}
                  onChange={(e) => setPathSourceId(e.target.value)}
                >
                  {activeGraph.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      [{ONTOLOGY_OBJECT_META[n.type].shortLabel}] {n.label}
                    </option>
                  ))}
                </select>

                <label className="onto-field-label" htmlFor="onto-path-dst">
                  도착 객체
                </label>
                <select
                  id="onto-path-dst"
                  className="onto-select"
                  value={pathTargetId}
                  onChange={(e) => setPathTargetId(e.target.value)}
                >
                  {activeGraph.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      [{ONTOLOGY_OBJECT_META[n.type].shortLabel}] {n.label}
                    </option>
                  ))}
                </select>

                <div className="onto-path-btn-row">
                  <button
                    type="button"
                    className="onto-cta-blast"
                    onClick={() => setPathActive(true)}
                  >
                    최단 경로 탐색 실행
                  </button>
                  {pathActive && (
                    <button
                      type="button"
                      className="onto-cta-secondary"
                      onClick={() => setPathActive(false)}
                    >
                      강조 해제
                    </button>
                  )}
                </div>
              </div>

              {shortestPathResult && (
                <div className="onto-path-result" role="status" aria-live="polite">
                  {!shortestPathResult.found ? (
                    <p className="onto-insp-summary">
                      선택한 두 객체 사이에 연결 경로가 없습니다.
                    </p>
                  ) : shortestPathResult.steps.length === 0 ? (
                    <p className="onto-insp-summary">출발과 도착 객체가 동일합니다 (0홉).</p>
                  ) : (
                    <>
                      <div className="onto-path-summary-head">
                        최단 경로 발견: <strong>{shortestPathResult.steps.length}홉</strong>
                      </div>
                      <ol className="onto-path-steps">
                        {shortestPathResult.steps.map((step, idx) => {
                          const fromNode = activeGraph.nodeById.get(step.fromId);
                          const toNode = activeGraph.nodeById.get(step.toId);
                          return (
                            <li key={`${step.link.id}-${idx}`} className="onto-path-step-item">
                              <div className="onto-path-step-nodes">
                                <button
                                  type="button"
                                  className="onto-inline-node-btn"
                                  onClick={() => handleSelectNode(step.fromId, true)}
                                >
                                  {fromNode?.shortLabel ?? step.fromId}
                                </button>
                                <span
                                  className="onto-path-rel"
                                  style={{ color: ONTOLOGY_LINK_META[step.link.type].color }}
                                >
                                  {step.direction === 'outgoing' ? '→' : '↔'}{' '}
                                  {ONTOLOGY_LINK_META[step.link.type].shortLabel}
                                </span>
                                <button
                                  type="button"
                                  className="onto-inline-node-btn"
                                  onClick={() => handleSelectNode(step.toId, true)}
                                >
                                  {toNode?.shortLabel ?? step.toId}
                                </button>
                              </div>
                              <div className="onto-path-step-desc">{step.link.label}</div>
                            </li>
                          );
                        })}
                      </ol>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {inspectorTab === 'list' && (
            <div
              id="onto-panel-list"
              className="onto-inspector-body"
              role="tabpanel"
              aria-labelledby="onto-tab-list"
            >
              <p className="onto-insp-summary">
                캔버스 조작 없이 키보드와 스크린리더만으로 모든 온톨로지 객체를 선택하고 영향 반경·위성
                펼치기를 실행할 수 있습니다.
              </p>
              <div className="onto-kb-groups">
                {groupedNodesForList.map(({ type, items }) => (
                  <div key={type} className="onto-kb-group">
                    <h4 className="onto-sec-title">
                      {ONTOLOGY_OBJECT_META[type].label} ({items.length})
                    </h4>
                    <ul className="onto-kb-list">
                      {items.map((node) => {
                        const isSel = node.id === selectedNode?.id;
                        return (
                          <li key={node.id} className="onto-kb-item">
                            <button
                              type="button"
                              className={`onto-kb-select${isSel ? ' active' : ''}`}
                              aria-current={isSel ? 'true' : undefined}
                              onClick={() => {
                                handleSelectNode(node.id, true);
                                setInspectorTab('detail');
                              }}
                            >
                              <span
                                className="onto-dot"
                                style={{ background: ONTOLOGY_OBJECT_META[node.type].color }}
                              />
                              <span>{node.label}</span>
                            </button>
                            <button
                              type="button"
                              className="onto-kb-mini-btn"
                              aria-label={`${node.shortLabel} 영향 반경 실행`}
                              onClick={() => handleRunBlastForNode(node.id)}
                            >
                              파급
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* 하단 4D 시간축 재생 바 */}
      <footer className="ontology-timeline-bar" aria-label="4D 시간축 재생 컨트롤">
        {/* Kinetic 모드일 때 실전 시나리오 4종 선택 스트립 */}
        {mode === 'kinetic' && (
          <div className="onto-scenario-strip" role="group" aria-label="장애·변경 파급 시나리오 선택">
            {KINETIC_SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                className={`onto-scenario-btn${sc.id === activeScenario.id ? ' active' : ''}`}
                aria-pressed={sc.id === activeScenario.id}
                onClick={() => {
                  setScenarioId(sc.id);
                  setT(58);
                  setSelectedNodeId(sc.originNodeId);
                }}
              >
                {sc.shortTitle}
              </button>
            ))}
          </div>
        )}

        {/* 현재 시점 T 해설 배너 (자동 재생 중에는 스크린리더 과낭독 방지를 위해 aria-live="off") */}
        <div
          className="onto-narrative-banner"
          role={isPlaying ? undefined : 'status'}
          aria-live={isPlaying ? 'off' : 'polite'}
        >
          <div className="onto-narrative-top">
            <span className="onto-time-badge">T = {t}%</span>
            <strong className="onto-narrative-title">{frameState.bannerTitle}</strong>
          </div>
          <p className="onto-narrative-desc">{frameState.bannerSummary}</p>
        </div>

        {/* 재생 버튼 + 배속 + 슬라이더 */}
        <div className="onto-playback-row">
          <div className="onto-transport-group">
            <button
              type="button"
              className={`onto-play-btn${isPlaying ? ' playing' : ''}`}
              disabled={reducedMotion}
              title={reducedMotion ? '동작 줄이기 설정에서는 슬라이더로 수동 탐색하세요' : undefined}
              onClick={() => setIsPlaying((v) => !v)}
            >
              {isPlaying ? '⏸ 일시정지' : '▶ 4D 재생'}
            </button>
            <button
              type="button"
              className="onto-step-btn"
              onClick={() => handleStepTimeline(-1)}
            >
              ◀ 이전
            </button>
            <button
              type="button"
              className="onto-step-btn"
              onClick={() => handleStepTimeline(1)}
            >
              다음 ▶
            </button>
            <div className="onto-speed-group" role="group" aria-label="재생 배속">
              {([0.5, 1, 2] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  className={`onto-speed-btn${playbackSpeed === sp ? ' active' : ''}`}
                  aria-pressed={playbackSpeed === sp}
                  onClick={() => setPlaybackSpeed(sp)}
                >
                  {sp}x
                </button>
              ))}
            </div>
          </div>

          <div className="onto-slider-wrap">
            <label htmlFor="ontology-time-slider" className="sr-only">
              4D 시간축 시점 (0% ~ 100%)
            </label>
            <input
              id="ontology-time-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              value={t}
              aria-valuetext={sliderAriaValueText}
              className="onto-time-slider"
              onChange={(e) => {
                setIsPlaying(false);
                setT(clampTimeT(Number(e.target.value)));
              }}
            />
          </div>
        </div>

        {/* 단계 마일스톤 칩 */}
        <div className="onto-milestones" role="group" aria-label="4D 단계 바로가기">
          {mode === 'evolution' &&
            EVOLUTION_PHASES.map((phase) => {
              const isCur = frameState.stageIndex === phase.phase - 1;
              return (
                <button
                  key={phase.phase}
                  type="button"
                  className={`onto-milestone-chip${isCur ? ' active' : ''}`}
                  onClick={() => {
                    setIsPlaying(false);
                    setT(Math.round((phase.startT + phase.endT) / 2));
                  }}
                >
                  <span>{phase.dayRange}</span>
                  <strong>{phase.shortTitle}</strong>
                </button>
              );
            })}

          {mode === 'kinetic' &&
            activeScenario.stages.map((st) => {
              const isCur = frameState.stageIndex === st.stage - 1;
              return (
                <button
                  key={st.stage}
                  type="button"
                  className={`onto-milestone-chip${isCur ? ' active' : ''}`}
                  onClick={() => {
                    setIsPlaying(false);
                    setT(Math.round((st.startT + st.endT) / 2));
                  }}
                >
                  <span>{st.startT}~{st.endT}%</span>
                  <strong>{st.label}</strong>
                </button>
              );
            })}

          {mode === 'blast' &&
            [
              { hop: 0, tVal: 10, label: '0홉 · 발생 기점' },
              { hop: 1, tVal: 35, label: '1홉 · 직접 파급' },
              { hop: 2, tVal: 65, label: '2홉 · 연쇄 파급' },
              { hop: 3, tVal: 92, label: '3홉 · 최대 반경/차단' },
            ].map((item) => {
              const isCur = frameState.stageIndex === item.hop;
              const cnt = blastResult?.nodesByHop[item.hop]?.length ?? 0;
              return (
                <button
                  key={item.hop}
                  type="button"
                  className={`onto-milestone-chip${isCur ? ' active' : ''}`}
                  onClick={() => {
                    setIsPlaying(false);
                    setT(item.tVal);
                  }}
                >
                  <span>{cnt}개 객체</span>
                  <strong>{item.label}</strong>
                </button>
              );
            })}
        </div>
      </footer>
    </section>
  );
}
