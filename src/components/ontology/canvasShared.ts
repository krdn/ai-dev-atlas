import { ONTOLOGY_LINK_META, ONTOLOGY_OBJECT_META } from '../../data/ontology/buildOntologyGraph';
import type {
  CameraPresetId,
  LinkVisualStatus,
  NodeVisualStatus,
  OntologyFrameState,
  OntologyLink,
  OntologyNode,
  Vec3,
} from '../../types/ontology';
import { CAMERA_PRESETS, type CameraPresetConfig } from '../../utils/ontologyGraph';

export interface OntologyCanvasProps {
  nodes: OntologyNode[];
  links: OntologyLink[];
  frame: OntologyFrameState;
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  expandedParentId: string | null;
  cameraPreset: CameraPresetId;
  cameraRequestNonce: number;
  reducedMotion: boolean;
  onSelectNode: (nodeId: string) => void;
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
  type: OntologyNode['type'];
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

/** 카메라 프리셋 목표 좌표 계산 (`focus` 프리셋은 선택 노드를 중심으로 조준) */
export function resolveCameraPreset(
  presetId: CameraPresetId,
  selectedNode: OntologyNode | undefined,
): CameraPresetConfig {
  const base = CAMERA_PRESETS.find((p) => p.id === presetId) ?? CAMERA_PRESETS[0]!;
  if (presetId === 'focus' && selectedNode) {
    return {
      ...base,
      target: { ...selectedNode.position },
      distance: selectedNode.type === 'technology' ? 9.5 : 13.5,
    };
  }
  return base;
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
