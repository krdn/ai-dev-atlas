import { ONTOLOGY_LINK_META, ONTOLOGY_OBJECT_META } from '../../data/ontology/buildOntologyGraph';
import type {
  CameraPresetId,
  LinkVisualStatus,
  NodeVisualStatus,
  Ontology4DCallout,
  OntologyCameraMode,
  OntologyFrameState,
  OntologyLink,
  OntologyNode,
  OntologyQualityMode,
  Vec3,
} from '../../types/ontology';
import {
  CAMERA_PRESETS,
  type CameraPresetConfig,
  computeExplodedY,
} from '../../utils/ontologyGraph';

export interface OntologyCanvasProps {
  nodes: OntologyNode[];
  links: OntologyLink[];
  frame: OntologyFrameState;
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  expandedParentId: string | null;
  cameraPreset: CameraPresetId;
  cameraRequestNonce: number;
  cameraMode: OntologyCameraMode;
  explodeFactor: number;
  qualityMode: OntologyQualityMode;
  showAllLinks: boolean;
  hasActivePath: boolean;
  hasActiveBlast: boolean;
  reducedMotion: boolean;
  canvasAriaLabel?: string;
  canvasDescribedBy?: string;
  onSelectNode: (nodeId: string) => void;
  onClearSelection?: () => void;
  onHoverNode: (nodeId: string | null) => void;
  onWebGLFallback?: (reason: string) => void;
}

export interface ProjectedLabel {
  id: string;
  text: string;
  x: number;
  y: number;
  color: string;
  status: NodeVisualStatus;
  isSelected: boolean;
  isHovered: boolean;
  dimmed?: boolean;
  type: OntologyNode['type'];
  priority: number;
}

export interface ProjectedRelationBadge {
  id: string;
  text: string;
  x: number;
  y: number;
  color: string;
  priority: number;
}

export interface ProjectedCalloutPin {
  nodeId: string;
  stepBadge: string;
  tone: Ontology4DCallout['tone'];
  x: number;
  y: number;
  priority: number;
}

/** 노드 타입과 현재 4D 상태에 따른 표시 색상 결정 */
export function resolveNodeColor(node: OntologyNode, status: NodeVisualStatus): string {
  if (status === 'origin') return '#f43f5e';
  if (status === 'impacted') return '#fb7185';
  if (status === 'blocked') return '#f59e0b';
  if (status === 'recovered') return '#34d399';
  if (status === 'path') return '#fde047';
  if (status === 'inactive') return '#334155';
  if (node.type === 'plane') {
    if (node.id === 'plane:L') return '#f43f5e';
    if (node.id === 'plane:P') return '#38bdf8';
    if (node.id === 'plane:A') return '#a78bfa';
    return '#22d3ee';
  }
  return ONTOLOGY_OBJECT_META[node.type].color;
}

/** 링크 타입과 현재 4D 상태에 따른 표시 색상 결정 */
export function resolveLinkColor(link: OntologyLink, status: LinkVisualStatus): string {
  if (status === 'path') return '#fde047';
  if (status === 'impacted') return '#fb7185';
  if (status === 'blocked') return '#f59e0b';
  if (status === 'recovered') return '#34d399';
  if (status === 'inactive') return '#1e293b';
  return ONTOLOGY_LINK_META[link.type].color;
}

/** 카메라 프리셋 목표 좌표 계산 (`focus` 프리셋 및 층간 분해 배율 반영) */
export function resolveCameraPreset(
  presetId: CameraPresetId,
  selectedNode: OntologyNode | undefined,
  explodeFactor = 1.0,
): CameraPresetConfig {
  const base = CAMERA_PRESETS.find((p) => p.id === presetId) ?? CAMERA_PRESETS[0]!;
  if (presetId === 'focus' && selectedNode) {
    return {
      ...base,
      target: {
        x: selectedNode.position.x,
        y: computeExplodedY(selectedNode.position.y, explodeFactor),
        z: selectedNode.position.z,
      },
      distance: selectedNode.type === 'technology' ? 9.5 : 14.2,
    };
  }
  const explodeDistScale = 1 + Math.max(0, explodeFactor - 1) * 0.44;
  return {
    ...base,
    distance: Number((base.distance * explodeDistScale).toFixed(2)),
    target: {
      x: base.target.x,
      y: computeExplodedY(base.target.y, explodeFactor),
      z: base.target.z,
    },
  };
}

/** 관계 뱃지 / 4D 콜아웃 핀 2D 충돌 회피 유틸리티 */
export function cullOverlappingBadges<
  T extends { x: number; y: number; priority: number },
>(
  candidates: T[],
  width: number,
  height: number,
  getSize: (item: T) => { w: number; h: number },
  maxItems = 12,
  occupiedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [],
): T[] {
  const sorted = [...candidates].sort((a, b) => b.priority - a.priority);
  const placed: T[] = [];
  const boxes = [...occupiedBoxes];

  for (const item of sorted) {
    if (placed.length >= maxItems) break;
    if (item.x < 34 || item.x > width - 34 || item.y < 26 || item.y > height - 28) continue;

    const { w, h } = getSize(item);
    const x1 = item.x - w / 2;
    const y1 = item.y - h / 2;
    const x2 = x1 + w;
    const y2 = y1 + h;

    let overlaps = false;
    for (const box of boxes) {
      if (!(x2 + 4 < box.x1 || x1 - 4 > box.x2 || y2 + 4 < box.y1 || y1 - 4 > box.y2)) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    placed.push(item);
    boxes.push({ x1, y1, x2, y2 });
  }
  return placed;
}

/** 2D 화면 라벨 충돌 회피(Collision Culling): 높은 우선순위 라벨을 먼저 배치하고 겹치는 라벨을 숨긴다. */
export function cullOverlappingLabels(
  candidates: ProjectedLabel[],
  width: number,
  height: number,
  maxLabels = 26,
): ProjectedLabel[] {
  const sorted = [...candidates].sort((a, b) => b.priority - a.priority);
  const placed: ProjectedLabel[] = [];
  const boxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  for (const item of sorted) {
    if (placed.length >= maxLabels) break;
    if (item.x < 28 || item.x > width - 28 || item.y < 22 || item.y > height - 22) continue;

    const estW = Math.min(148, Math.max(54, item.text.length * 8.2 + 20));
    const estH = 22;
    const x1 = item.x - estW / 2;
    const y1 = item.y - estH - 12;
    const x2 = x1 + estW;
    const y2 = y1 + estH;

    // 선택·호버 노드는 항상 최우선 표시
    if (!item.isSelected && !item.isHovered) {
      let overlaps = false;
      for (const box of boxes) {
        if (!(x2 + 4 < box.x1 || x1 - 4 > box.x2 || y2 + 3 < box.y1 || y1 - 3 > box.y2)) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
    }

    placed.push(item);
    boxes.push({ x1, y1, x2, y2 });
  }
  return placed;
}

/**
 * 동작 줄이기(prefers-reduced-motion) 여부에 따른 카메라 보간 계수를 반환한다.
 * reducedMotion 활성 시 즉시 목표 위치·각도로 스냅(lerp = 1.0)한다.
 */
export function resolveCameraLerpFactor(reducedMotion: boolean, normalLerp = 0.12): number {
  return reducedMotion ? 1.0 : normalLerp;
}

/**
 * WebGL(ThreeOntologyCanvas)과 2.5D 폴백 캔버스 간 드래그 회전(yaw/pitch) 부호·감도를 통일한다.
 * 오른쪽 드래그(dx > 0) 시 yaw를 감소시켜 장면이 포인터 방향으로 자연스럽게 따라 회전한다(PM-05).
 */
export function computeOrbitDragDelta(
  dx: number,
  dy: number,
  currentPitch: number,
  yawSensitivity = 0.0072,
  pitchSensitivity = 0.0068,
  minPitch = -1.18,
  maxPitch = 1.22,
): { dYaw: number; nextPitch: number } {
  return {
    dYaw: -dx * yawSensitivity,
    nextPitch: Math.max(minPitch, Math.min(maxPitch, currentPitch + dy * pitchSensitivity)),
  };
}

/**
 * 현재 방위각(yaw)을 반영해 화면 기준 상하좌우 팬(pan) 월드 오프셋을 계산한다.
 * 어떤 회전각에서도 오른쪽 드래그(dx > 0)가 화면 우측(depth 변화 0)으로 이동하도록 cos(yaw)/sin(yaw)를 적용한다.
 */
export function computeYawRotatedPanDelta(
  dx: number,
  dy: number,
  yaw: number,
  panScale: number,
): Vec3 {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  return {
    x: -cosY * dx * panScale,
    y: dy * panScale,
    z: sinY * dx * panScale,
  };
}

/** 베지어 곡선 중간 제어점 계산 (3D 곡선 링크가 서로 겹치지 않게 완만한 아치를 형성) */
export function computeArcControlPoint(a: Vec3, b: Vec3): Vec3 {
  const mx = (a.x + b.x) * 0.5;
  const my = (a.y + b.y) * 0.5;
  const mz = (a.z + b.z) * 0.5;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dy, dz);
  const lift = Math.min(2.4, Math.max(0.45, dist * 0.14));
  return {
    x: mx,
    y: my + lift,
    z: mz + (Math.abs(dz) < 0.5 ? 0.5 : 0),
  };
}
