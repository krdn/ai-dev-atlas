import { resolveOntologyNodeTarget } from '../data/ontology/buildOntologyGraph';
import { EVOLUTION_PHASES, KINETIC_SCENARIO_BY_ID, KINETIC_SCENARIOS } from '../data/ontology/scenarios';
import type {
  BlastRadiusResult,
  CameraPresetId,
  LinkVisibilityTier,
  LinkVisualStatus,
  NodeVisualStatus,
  Ontology4DCallout,
  Ontology4DMode,
  OntologyFilterOptions,
  OntologyFrameState,
  OntologyGraph,
  OntologyLink,
  OntologyNode,
  ShortestPathResult,
  ShortestPathStep,
  Vec3,
} from '../types/ontology';

/** 카메라 프리셋 5종 정의 (구면 좌표 yaw/pitch/distance + lookAt 타깃) */
export interface CameraPresetConfig {
  id: CameraPresetId;
  label: string;
  shortLabel: string;
  yaw: number;
  pitch: number;
  distance: number;
  target: Vec3;
}

export const CAMERA_PRESETS: ReadonlyArray<CameraPresetConfig> = [
  {
    id: 'matrix',
    label: '전체 매트릭스',
    shortLabel: '전체',
    yaw: 0.28,
    pitch: 0.34,
    distance: 36.8,
    target: { x: 0.0, y: -1.05, z: 0.8 },
  },
  {
    id: 'planes',
    label: '4평면 레이어',
    shortLabel: '4평면',
    yaw: 0.24,
    pitch: 0.46,
    distance: 23,
    target: { x: 0.0, y: -5.4, z: 5.4 },
  },
  {
    id: 'case-study',
    label: '실전 사례',
    shortLabel: '실전 사례',
    yaw: -0.35,
    pitch: 0.26,
    distance: 24,
    target: { x: 1.0, y: 0.6, z: 4.8 },
  },
  {
    id: 'gates',
    label: '하드 게이트',
    shortLabel: '하드 게이트',
    yaw: 0.14,
    pitch: 0.18,
    distance: 20,
    target: { x: 2.2, y: -3.2, z: 0.3 },
  },
  {
    id: 'focus',
    label: '선택 노드 포커스',
    shortLabel: '선택 포커스',
    yaw: 0.48,
    pitch: 0.28,
    distance: 13.5,
    target: { x: 0, y: 0, z: 0 },
  },
];

/** 인접 리스트 구축 (방향 정보 유지) */
function buildAdjacency(
  graph: OntologyGraph,
): Map<string, Array<{ neighborId: string; link: OntologyLink; direction: 'outgoing' | 'incoming' }>> {
  const adj = new Map<
    string,
    Array<{ neighborId: string; link: OntologyLink; direction: 'outgoing' | 'incoming' }>
  >();

  for (const node of graph.nodes) {
    adj.set(node.id, []);
  }
  for (const link of graph.links) {
    if (!graph.nodeById.has(link.source) || !graph.nodeById.has(link.target)) continue;
    adj.get(link.source)?.push({ neighborId: link.target, link, direction: 'outgoing' });
    adj.get(link.target)?.push({ neighborId: link.source, link, direction: 'incoming' });
  }
  return adj;
}

/**
 * 자유 노드 실시간 영향 반경(Blast Radius) BFS 계산.
 * - 1차 → 2차 → 3차 홉 파급 노드와 통과 링크를 계산한다.
 * - 파급 경로에서 `safety_gate` 객체를 만나면 차단 게이트(`blockingGateIds`)로 기록하고,
 *   출발 노드 자신이 아닌 경우 그 너머의 무제한 확산을 차단한다(하드 게이트 방어 의미 반영).
 */
export function computeBlastRadius(
  graph: OntologyGraph,
  originNodeId: string,
  maxHops = 3,
): BlastRadiusResult {
  const safeMaxHops = Math.max(1, Math.min(6, Math.floor(maxHops)));
  const hopByNodeId = new Map<string, number>();
  const nodesByHop: string[][] = Array.from({ length: safeMaxHops + 1 }, () => []);
  const traversedLinkIds = new Set<string>();
  const linkHopById = new Map<string, number>();
  const blockingGateSet = new Set<string>();

  if (!graph.nodeById.has(originNodeId)) {
    return {
      originNodeId,
      maxHops: safeMaxHops,
      hopByNodeId,
      nodesByHop,
      traversedLinkIds,
      linkHopById,
      blockingGateIds: [],
      totalImpactedCount: 0,
    };
  }

  const adj = buildAdjacency(graph);
  hopByNodeId.set(originNodeId, 0);
  nodesByHop[0]!.push(originNodeId);

  const queue: Array<{ nodeId: string; hop: number }> = [{ nodeId: originNodeId, hop: 0 }];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.hop >= safeMaxHops) continue;

    const currentNode = graph.nodeById.get(current.nodeId);
    // 출발 노드가 아닌 safety_gate에 도달하면 그 게이트가 파급을 차단(방어 경계)
    if (current.hop > 0 && currentNode?.type === 'safety_gate') {
      continue;
    }

    const neighbors = adj.get(current.nodeId) ?? [];
    for (const edge of neighbors) {
      const nextHop = current.hop + 1;
      const existingHop = hopByNodeId.get(edge.neighborId);

      if (existingHop === undefined) {
        hopByNodeId.set(edge.neighborId, nextHop);
        nodesByHop[nextHop]!.push(edge.neighborId);
        traversedLinkIds.add(edge.link.id);
        linkHopById.set(edge.link.id, nextHop);

        const nextNode = graph.nodeById.get(edge.neighborId);
        if (nextNode?.type === 'safety_gate') {
          blockingGateSet.add(edge.neighborId);
        } else {
          queue.push({ nodeId: edge.neighborId, hop: nextHop });
        }
      } else if (existingHop === nextHop && !traversedLinkIds.has(edge.link.id)) {
        traversedLinkIds.add(edge.link.id);
        linkHopById.set(edge.link.id, nextHop);
      }
    }
  }

  const totalImpactedCount = Math.max(0, hopByNodeId.size - 1);
  return {
    originNodeId,
    maxHops: safeMaxHops,
    hopByNodeId,
    nodesByHop,
    traversedLinkIds,
    linkHopById,
    blockingGateIds: Array.from(blockingGateSet),
    totalImpactedCount,
  };
}

/**
 * 임의 두 노드 사이의 최단 온톨로지 의존·방어 경로를 BFS로 탐색한다.
 */
export function computeShortestPath(
  graph: OntologyGraph,
  sourceId: string,
  targetId: string,
): ShortestPathResult {
  if (!graph.nodeById.has(sourceId) || !graph.nodeById.has(targetId)) {
    return { sourceId, targetId, found: false, nodeIds: [], steps: [] };
  }

  if (sourceId === targetId) {
    return { sourceId, targetId, found: true, nodeIds: [sourceId], steps: [] };
  }

  const adj = buildAdjacency(graph);
  const visited = new Set<string>([sourceId]);
  const parent = new Map<
    string,
    { prevId: string; link: OntologyLink; direction: 'outgoing' | 'incoming' }
  >();
  const queue: string[] = [sourceId];

  let found = false;
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === targetId) {
      found = true;
      break;
    }
    for (const edge of adj.get(cur) ?? []) {
      if (visited.has(edge.neighborId)) continue;
      visited.add(edge.neighborId);
      parent.set(edge.neighborId, {
        prevId: cur,
        link: edge.link,
        direction: edge.direction,
      });
      queue.push(edge.neighborId);
    }
  }

  if (!found) {
    return { sourceId, targetId, found: false, nodeIds: [], steps: [] };
  }

  const nodeIds: string[] = [];
  const steps: ShortestPathStep[] = [];
  let cursor = targetId;
  while (cursor !== sourceId) {
    nodeIds.push(cursor);
    const info = parent.get(cursor);
    if (!info) break;
    steps.push({
      fromId: info.prevId,
      toId: cursor,
      link: info.link,
      direction: info.direction,
    });
    cursor = info.prevId;
  }
  nodeIds.push(sourceId);
  nodeIds.reverse();
  steps.reverse();

  return {
    sourceId,
    targetId,
    found: true,
    nodeIds,
    steps,
  };
}

/**
 * Object Type, Link Type, 검색어로 온톨로지 그래프를 필터링한다.
 */
export function filterOntologyGraph(
  graph: OntologyGraph,
  filters: OntologyFilterOptions,
): {
  visibleNodes: OntologyNode[];
  visibleLinks: OntologyLink[];
  visibleNodeIds: Set<string>;
} {
  const normalizedQuery = filters.query.trim().toLowerCase();

  const visibleNodes = graph.nodes.filter((node) => {
    if (!filters.objectTypes.has(node.type)) return false;
    if (!normalizedQuery) return true;
    return (
      node.label.toLowerCase().includes(normalizedQuery) ||
      node.shortLabel.toLowerCase().includes(normalizedQuery) ||
      node.subtitle.toLowerCase().includes(normalizedQuery) ||
      node.summary.toLowerCase().includes(normalizedQuery) ||
      node.id.toLowerCase().includes(normalizedQuery) ||
      node.tags.some((t) => t.toLowerCase().includes(normalizedQuery))
    );
  });

  const visibleNodeIds = new Set(visibleNodes.map((n) => n.id));
  const visibleLinks = graph.links.filter(
    (link) =>
      filters.linkTypes.has(link.type) &&
      visibleNodeIds.has(link.source) &&
      visibleNodeIds.has(link.target),
  );

  return { visibleNodes, visibleLinks, visibleNodeIds };
}

/** 0..100 시간 정수 클램프 */
export function clampTimeT(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

/** 층간 분해 배율(Exploded View)을 1.0x~2.2x 범위로 안전하게 제한한다. */
export function clampExplodeFactor(raw: number): number {
  if (!Number.isFinite(raw)) return 1.0;
  return Math.max(1.0, Math.min(2.2, Math.round(raw * 100) / 100));
}

/** 5층 유리 데크 및 노드 Y 좌표를 층간 분해 배율에 맞춰 단조 확장한다. */
export function computeExplodedY(baseY: number, explodeFactor: number): number {
  const factor = clampExplodeFactor(explodeFactor);
  return Number((baseY * factor).toFixed(4));
}

/** 노드의 3D 좌표에 현재 층간 분해 배율을 적용한다. */
export function getExplodedPosition(position: Vec3, explodeFactor: number): Vec3 {
  return {
    x: position.x,
    y: computeExplodedY(position.y, explodeFactor),
    z: position.z,
  };
}

/**
 * 3단계 Focus + Context 링크 가시성 계층 판정:
 * - hidden: 현재 진화 단계 이전 등 비활성 링크
 * - active: 선택·호버 1홉, 최단 경로, 4D 현재 파급/차단/복구 링크 (굵은 GLSL 광섬유 튜브 + 방향 화살촉 + 한글 관계 뱃지)
 * - backbone: 미선택 기본 화면의 핵심 척추 링크(또는 전체 링크 표시 토글 시 보조 링크)
 * - context: 배경 맥락선 (초저불투명도 0.05~0.07)
 */
export function computeLinkVisibilityTier(params: {
  link: OntologyLink;
  linkStatus: LinkVisualStatus;
  focusNodeId: string | null;
  showAllLinks: boolean;
  mode: Ontology4DMode;
  hasActivePath?: boolean;
  hasActiveBlast?: boolean;
  expandedParentId?: string | null;
}): LinkVisibilityTier {
  const {
    link,
    linkStatus,
    focusNodeId,
    showAllLinks,
    mode,
    hasActivePath = false,
    hasActiveBlast = false,
    expandedParentId = null,
  } = params;

  if (linkStatus === 'inactive') return 'hidden';

  if (
    linkStatus === 'path' ||
    linkStatus === 'impacted' ||
    linkStatus === 'blocked' ||
    linkStatus === 'recovered'
  ) {
    return 'active';
  }

  if (focusNodeId !== null && (link.source === focusNodeId || link.target === focusNodeId)) {
    return 'active';
  }

  const isSatelliteLink = link.source.startsWith('tech:') || link.target.startsWith('tech:');
  if (
    isSatelliteLink &&
    expandedParentId !== null &&
    (link.source === expandedParentId || link.target === expandedParentId)
  ) {
    return focusNodeId === null || focusNodeId === expandedParentId ? 'backbone' : 'context';
  }

  const hasCausalFocus =
    focusNodeId !== null ||
    hasActivePath ||
    mode === 'kinetic' ||
    (mode === 'blast' && hasActiveBlast);

  if (hasCausalFocus) {
    return 'context';
  }

  if (link.isBackbone || showAllLinks || isSatelliteLink) {
    return 'backbone';
  }

  return 'context';
}

/** 활성 링크 중점에 투영할 간결한 한글 관계 뱃지 문구 */
export function getLinkRelationBadgeLabel(
  link: OntologyLink,
  status: LinkVisualStatus,
): string {
  if (status === 'blocked') return '게이트 차단';
  if (status === 'recovered') return '완화·복구';
  switch (link.type) {
    case 'depends_on':
      return '의존';
    case 'implements':
      return '실전 구현';
    case 'guarded_by':
      return '게이트 차단';
    case 'verifies':
      return '검증';
    case 'mitigates':
      return '완화·복구';
    case 'isolates':
      return '격리';
  }
}

/**
 * 외부 URL(`initialNodeId`) 변경을 워크벤치 선택·위성 펼침 상태에 안전하게 반영한다.
 * 1) 워크벤치 자신이 `onSyncUrlState`로 내보낸 자기 되먹임은 무시한다.
 * 2) 이미 현재 활성 그래프(현재 펼친 위성 포함)에 존재하는 노드라면 기존 `expandedParentId`를 덮어쓰지 않는다.
 * 3) 아직 그래프에 없는 외부 딥링크 위성(예: 기술 사전 → 온톨로지)일 때만 기본 부모 노드를 펼친다.
 */
export function reconcileExternalNodeSelection(params: {
  incomingNodeId: string | undefined;
  lastSyncedNodeId: string | null;
  activeGraph: OntologyGraph;
  currentExpandedParentId: string | null;
}): { nextSelectedNodeId: string; nextExpandedParentId: string | null } | null {
  const { incomingNodeId, lastSyncedNodeId, activeGraph, currentExpandedParentId } = params;
  if (!incomingNodeId) return null;
  if (incomingNodeId === lastSyncedNodeId) return null;

  if (activeGraph.nodeById.has(incomingNodeId)) {
    return {
      nextSelectedNodeId: incomingNodeId,
      nextExpandedParentId: currentExpandedParentId,
    };
  }

  const resolved = resolveOntologyNodeTarget(incomingNodeId);
  if (!resolved) return null;
  return {
    nextSelectedNodeId: resolved.nodeId,
    nextExpandedParentId: resolved.expandParentId ?? currentExpandedParentId,
  };
}

/**
 * 현재 4D 모드(`evolution` | `kinetic` | `blast`)와 시점 `t(0..100)`에 따라
 * 모든 노드·링크의 시각 상태와 충격파·해설 배너를 결정론적으로 산출한다.
 */
export function evaluate4DFrame(
  graph: OntologyGraph,
  mode: Ontology4DMode,
  rawT: number,
  options: {
    scenarioId?: string;
    blastResult?: BlastRadiusResult | null;
    shortestPath?: ShortestPathResult | null;
  } = {},
): OntologyFrameState {
  const t = clampTimeT(rawT);
  const nodeStatus = new Map<string, NodeVisualStatus>();
  const linkStatus = new Map<string, LinkVisualStatus>();
  const shockwaveOrigins: Array<{ nodeId: string; radius: number; color: string }> = [];
  let blockedGateIds: string[] = [];

  const pathNodeSet = new Set(options.shortestPath?.found ? options.shortestPath.nodeIds : []);
  const pathLinkSet = new Set(
    options.shortestPath?.found ? options.shortestPath.steps.map((s) => s.link.id) : [],
  );

  if (mode === 'evolution') {
    const activePhase =
      EVOLUTION_PHASES.find((p) => t >= p.startT && t <= p.endT) ??
      EVOLUTION_PHASES[EVOLUTION_PHASES.length - 1]!;
    const highlightSet = new Set(activePhase.highlightNodeIds);
    let activeCount = 0;

    for (const node of graph.nodes) {
      if (node.phase <= activePhase.phase) {
        activeCount++;
        nodeStatus.set(node.id, highlightSet.has(node.id) ? 'highlighted' : 'normal');
      } else {
        nodeStatus.set(node.id, 'inactive');
      }
    }

    for (const link of graph.links) {
      const srcActive = (nodeStatus.get(link.source) ?? 'inactive') !== 'inactive';
      const dstActive = (nodeStatus.get(link.target) ?? 'inactive') !== 'inactive';
      if (srcActive && dstActive && link.phase <= activePhase.phase) {
        const isCurrentPhase = link.phase === activePhase.phase;
        linkStatus.set(link.id, isCurrentPhase ? 'highlighted' : 'normal');
      } else {
        linkStatus.set(link.id, 'inactive');
      }
    }

    // 최단 경로가 활성화된 경우 레이저 경로 우선 강조
    for (const nid of pathNodeSet) {
      if (nodeStatus.has(nid)) nodeStatus.set(nid, 'path');
    }
    for (const lid of pathLinkSet) {
      if (linkStatus.has(lid)) linkStatus.set(lid, 'path');
    }

    return {
      mode,
      t,
      stageIndex: activePhase.phase - 1,
      stageTotal: EVOLUTION_PHASES.length,
      stageLabel: `${activePhase.dayRange} · ${activePhase.shortTitle}`,
      bannerTitle: `${activePhase.dayRange} — ${activePhase.title}`,
      bannerSummary: activePhase.summary,
      nodeStatus,
      linkStatus,
      shockwaveOrigins,
      callouts: [],
      activeCount,
      blockedGateIds,
    };
  }

  if (mode === 'kinetic') {
    const scenario =
      (options.scenarioId ? KINETIC_SCENARIO_BY_ID.get(options.scenarioId) : undefined) ??
      KINETIC_SCENARIOS[0]!;
    const stage =
      scenario.stages.find((s) => t >= s.startT && t <= s.endT) ??
      scenario.stages[scenario.stages.length - 1]!;

    const activeSet = new Set(stage.activeNodeIds);
    const blockedSet = new Set(stage.blockedGateIds);
    const recoveredSet = new Set(stage.recoveredNodeIds);
    blockedGateIds = [...stage.blockedGateIds];

    for (const node of graph.nodes) {
      if (blockedSet.has(node.id)) {
        nodeStatus.set(node.id, 'blocked');
      } else if (recoveredSet.has(node.id)) {
        nodeStatus.set(node.id, 'recovered');
      } else if (node.id === scenario.originNodeId) {
        nodeStatus.set(node.id, 'origin');
      } else if (activeSet.has(node.id)) {
        nodeStatus.set(node.id, stage.stage >= 4 ? 'recovered' : 'impacted');
      } else {
        nodeStatus.set(node.id, 'normal');
      }
    }

    const impactedPairKeys = new Set<string>();
    for (const [a, b] of stage.impactedEdgePairs) {
      impactedPairKeys.add(`${a}::${b}`);
      impactedPairKeys.add(`${b}::${a}`);
    }

    for (const link of graph.links) {
      const pairKey = `${link.source}::${link.target}`;
      if (impactedPairKeys.has(pairKey)) {
        if (blockedSet.has(link.source) || blockedSet.has(link.target)) {
          linkStatus.set(link.id, 'blocked');
        } else if (stage.stage === 4) {
          linkStatus.set(link.id, 'recovered');
        } else {
          linkStatus.set(link.id, 'impacted');
        }
      } else {
        linkStatus.set(link.id, 'normal');
      }
    }

    const stageSpan = Math.max(1, stage.endT - stage.startT);
    const localProgress = (t - stage.startT) / stageSpan;
    shockwaveOrigins.push({
      nodeId: scenario.originNodeId,
      radius: 1.4 + localProgress * (stage.stage === 1 ? 3.2 : 6.4),
      color: stage.stage === 4 ? '#34d399' : '#f43f5e',
    });
    for (const gateId of stage.blockedGateIds) {
      shockwaveOrigins.push({
        nodeId: gateId,
        radius: 1.2 + localProgress * 3.4,
        color: '#f59e0b',
      });
    }

    for (const nid of pathNodeSet) {
      if (nodeStatus.has(nid)) nodeStatus.set(nid, 'path');
    }
    for (const lid of pathLinkSet) {
      if (linkStatus.has(lid)) linkStatus.set(lid, 'path');
    }

    const callouts: Ontology4DCallout[] = [];
    const calloutSeen = new Set<string>();
    const pushCallout = (
      nodeId: string,
      stepBadge: string,
      tone: Ontology4DCallout['tone'],
      priority: number,
    ) => {
      if (calloutSeen.has(nodeId) || !graph.nodeById.has(nodeId)) return;
      calloutSeen.add(nodeId);
      callouts.push({ nodeId, stepBadge, tone, priority });
    };

    // ③ 게이트 차단 최우선 고정
    for (const gateId of stage.blockedGateIds) {
      pushCallout(gateId, '③ 게이트 차단!', 'blocked', 100);
    }

    // ① 기점 유입 / 원인 해소
    pushCallout(
      scenario.originNodeId,
      stage.stage === 1 ? '① 유입' : stage.stage >= 4 ? '④ 복구·검증' : '① 발생 기점',
      stage.stage >= 4 ? 'recovered' : 'origin',
      96,
    );

    // ④ 복구·검증 (4단계)
    if (stage.stage >= 4) {
      let recCount = 0;
      for (const rid of stage.recoveredNodeIds) {
        if (recCount >= 2) break;
        if (!calloutSeen.has(rid)) {
          pushCallout(rid, '④ 복구·검증', 'recovered', 88 - recCount);
          recCount++;
        }
      }
    } else if (stage.stage >= 2) {
      // ② 확산 (2~3단계)
      let impCount = 0;
      for (const aid of stage.activeNodeIds) {
        if (impCount >= 2) break;
        if (aid === scenario.originNodeId || blockedSet.has(aid) || recoveredSet.has(aid)) continue;
        pushCallout(aid, '② 확산', 'impacted', 86 - impCount);
        impCount++;
      }
    }

    return {
      mode,
      t,
      stageIndex: stage.stage - 1,
      stageTotal: scenario.stages.length,
      stageLabel: `${scenario.shortTitle} · ${stage.label}`,
      bannerTitle: `${scenario.title} — ${stage.label}`,
      bannerSummary: stage.description,
      nodeStatus,
      linkStatus,
      shockwaveOrigins,
      callouts,
      activeCount: activeSet.size + blockedSet.size,
      blockedGateIds,
    };
  }

  // mode === 'blast' (자유 노드 실시간 4D 영향 반경)
  const blast = options.blastResult;
  const maxHopReached = t < 20 ? 0 : t < 50 ? 1 : t < 80 ? 2 : 3;
  const stageLabels = ['발생 기점 (0홉)', '1차 직접 파급 (1홉)', '2차 연쇄 파급 (2홉)', '3차 최대 반경 · 게이트 차단 (3홉)'];

  if (!blast || !graph.nodeById.has(blast.originNodeId)) {
    for (const node of graph.nodes) nodeStatus.set(node.id, 'normal');
    for (const link of graph.links) linkStatus.set(link.id, 'normal');
    return {
      mode,
      t,
      stageIndex: maxHopReached,
      stageTotal: 4,
      stageLabel: '노드를 선택해 영향 반경 실행',
      bannerTitle: '자유 노드 실시간 영향 반경 (Blast Radius)',
      bannerSummary:
        '3D 캔버스나 우측 객체 목록에서 임의의 노드를 선택한 뒤 [이 노드가 바뀌면?] 버튼을 눌러 1~3차 파급과 하드 게이트 차단을 시뮬레이션하세요.',
      nodeStatus,
      linkStatus,
      shockwaveOrigins,
      callouts: [],
      activeCount: 0,
      blockedGateIds: [],
    };
  }

  const originNode = graph.nodeById.get(blast.originNodeId)!;
  const blockedSet = new Set(blast.blockingGateIds);
  const reachedBlocked: string[] = [];
  let impactedSoFar = 0;

  for (const node of graph.nodes) {
    const hop = blast.hopByNodeId.get(node.id);
    if (hop === 0) {
      nodeStatus.set(node.id, 'origin');
    } else if (hop !== undefined && hop <= maxHopReached) {
      impactedSoFar++;
      if (blockedSet.has(node.id)) {
        nodeStatus.set(node.id, 'blocked');
        reachedBlocked.push(node.id);
      } else {
        nodeStatus.set(node.id, 'impacted');
      }
    } else {
      nodeStatus.set(node.id, 'normal');
    }
  }

  for (const link of graph.links) {
    const hop = blast.linkHopById.get(link.id);
    if (hop !== undefined && hop <= maxHopReached) {
      const touchesGate = blockedSet.has(link.source) || blockedSet.has(link.target);
      linkStatus.set(link.id, touchesGate ? 'blocked' : 'impacted');
    } else {
      linkStatus.set(link.id, 'normal');
    }
  }

  blockedGateIds = reachedBlocked;
  shockwaveOrigins.push({
    nodeId: blast.originNodeId,
    radius: 1.5 + (t / 100) * 11.5,
    color: '#fb7185',
  });
  for (const gid of reachedBlocked) {
    shockwaveOrigins.push({
      nodeId: gid,
      radius: 2.3,
      color: '#f59e0b',
    });
  }

  for (const nid of pathNodeSet) {
    if (nodeStatus.has(nid)) nodeStatus.set(nid, 'path');
  }
  for (const lid of pathLinkSet) {
    if (linkStatus.has(lid)) linkStatus.set(lid, 'path');
  }

  const blastCallouts: Ontology4DCallout[] = [];
  const blastSeen = new Set<string>();
  const addBlastCallout = (
    nodeId: string,
    stepBadge: string,
    tone: Ontology4DCallout['tone'],
    priority: number,
  ) => {
    if (blastSeen.has(nodeId) || !graph.nodeById.has(nodeId)) return;
    blastSeen.add(nodeId);
    blastCallouts.push({ nodeId, stepBadge, tone, priority });
  };

  for (const gid of reachedBlocked) {
    addBlastCallout(gid, '③ 게이트 차단!', 'blocked', 100);
  }
  addBlastCallout(blast.originNodeId, '① 유입', 'origin', 96);

  if (maxHopReached >= 1) {
    const hop1 = (blast.nodesByHop[1] ?? []).filter((id) => !blockedSet.has(id));
    for (const id of hop1.slice(0, 2)) {
      addBlastCallout(id, '② 확산', 'impacted', 86);
    }
  }
  if (maxHopReached >= 2) {
    const hop2 = (blast.nodesByHop[2] ?? []).filter((id) => !blockedSet.has(id));
    if (hop2[0]) {
      addBlastCallout(hop2[0], '② 연쇄 확산', 'impacted', 82);
    }
  }

  return {
    mode,
    t,
    stageIndex: maxHopReached,
    stageTotal: 4,
    stageLabel: `${originNode.shortLabel} · ${stageLabels[maxHopReached]}`,
    bannerTitle: `[${originNode.label}] 변경 시 4D 영향 반경 — ${stageLabels[maxHopReached]}`,
    bannerSummary:
      reachedBlocked.length > 0
        ? `현재 ${maxHopReached}홉까지 ${impactedSoFar}개 객체에 파급되며, ${reachedBlocked.length}개 하드 게이트가 추가 확산을 방어하고 있습니다.`
        : `현재 ${maxHopReached}홉까지 ${impactedSoFar}개 객체에 직접·연쇄 영향이 도달합니다 (전체 최대 3홉 반경 ${blast.totalImpactedCount}개).`,
    nodeStatus,
    linkStatus,
    shockwaveOrigins,
    callouts: blastCallouts,
    activeCount: impactedSoFar + 1,
    blockedGateIds,
  };
}
