import { useEffect, useMemo, useRef } from 'react';
import {
  LIFECYCLE_AXIS_TICKS,
  ONTOLOGY_LAYERS,
} from '../../data/ontology/buildOntologyGraph';
import type { OntologyCameraMode, OntologyNode, Vec3 } from '../../types/ontology';
import {
  computeExplodedY,
  computeLinkVisibilityTier,
  getLinkRelationBadgeLabel,
} from '../../utils/ontologyGraph';
import {
  computeArcControlPoint,
  computeOrbitDragDelta,
  computeYawRotatedPanDelta,
  cullOverlappingBadges,
  cullOverlappingLabels,
  type OntologyCanvasProps,
  type ProjectedCalloutPin,
  type ProjectedLabel,
  type ProjectedRelationBadge,
  resolveCameraLerpFactor,
  resolveCameraPreset,
  resolveLinkColor,
  resolveNodeColor,
} from './canvasShared';

interface ProjectedPoint {
  x: number;
  y: number;
  depth: number;
  scale: number;
  visible: boolean;
}

interface OrbitState {
  yaw: number;
  pitch: number;
  distance: number;
  target: Vec3;
  goalYaw: number;
  goalPitch: number;
  goalDistance: number;
  goalTarget: Vec3;
}

const DECK_HALF_W = 14.5;
const DECK_HALF_D = 8.2;
const DECK_FLOOR_OFFSET = -0.78;

/** ctx.roundRect 미지원 구형 브라우저에서도 안전하게 둥근 사각형 경로를 그린다. */
function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const rad = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/** 3D 월드 좌표를 원근(Perspective) 또는 직교(Orthographic CAD) 투영한다. */
function project3D(
  p: Vec3,
  orbit: OrbitState,
  width: number,
  height: number,
  cameraMode: OntologyCameraMode,
): ProjectedPoint {
  const cosY = Math.cos(orbit.yaw);
  const sinY = Math.sin(orbit.yaw);
  const cosP = Math.cos(orbit.pitch);
  const sinP = Math.sin(orbit.pitch);

  const rx = p.x - orbit.target.x;
  const ry = p.y - orbit.target.y;
  const rz = p.z - orbit.target.z;

  const x1 = rx * cosY - rz * sinY;
  const z1 = rx * sinY + rz * cosY;
  const y2 = ry * cosP - z1 * sinP;
  const z2 = ry * sinP + z1 * cosP;

  const depth = orbit.distance - z2;
  const fov = Math.min(width, height) * 0.94;

  if (cameraMode === 'orthographic') {
    const orthoScale = fov / Math.max(8, orbit.distance);
    return {
      x: width * 0.5 + x1 * orthoScale,
      y: height * 0.5 - y2 * orthoScale,
      depth,
      scale: orthoScale,
      visible: true,
    };
  }

  if (depth < 1.2) {
    return { x: -9999, y: -9999, depth, scale: 0, visible: false };
  }

  const scale = fov / depth;
  return {
    x: width * 0.5 + x1 * scale,
    y: height * 0.5 - y2 * scale,
    depth,
    scale,
    visible: true,
  };
}

/**
 * 무의존성 2.5D 3D 투영 캔버스 엔진.
 * 오프라인 단일 HTML(file://), WebGL 불가 환경, 경량 모드에서
 * 5층 유리 데크 · 생애주기 레일 · 수직 테더 · 원근/직교 CAD · 층간 분해 ·
 * 3단계 Focus+Context · 활성 한글 관계 뱃지 · 4D 콜아웃 핀을 동일하게 제공한다.
 */
export function Fallback25DOntologyCanvas({
  nodes,
  links,
  frame,
  selectedNodeId,
  hoveredNodeId,
  expandedParentId,
  cameraPreset,
  cameraRequestNonce,
  cameraMode,
  explodeFactor,
  showAllLinks,
  hasActivePath,
  hasActiveBlast,
  reducedMotion,
  canvasAriaLabel,
  canvasDescribedBy,
  onSelectNode,
  onClearSelection,
  onHoverNode,
}: OntologyCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scheduleRenderRef = useRef<(() => void) | null>(null);
  const screenNodesRef = useRef<Array<{ id: string; x: number; y: number; r: number; depth: number }>>(
    [],
  );
  const pointerStateRef = useRef<{
    dragging: boolean;
    panning: boolean;
    moved: boolean;
    lastX: number;
    lastY: number;
  }>({ dragging: false, panning: false, moved: false, lastX: 0, lastY: 0 });

  const initialPreset = resolveCameraPreset(cameraPreset, undefined, explodeFactor);
  const orbitRef = useRef<OrbitState>({
    yaw: initialPreset.yaw,
    pitch: initialPreset.pitch,
    distance: initialPreset.distance,
    target: { ...initialPreset.target },
    goalYaw: initialPreset.yaw,
    goalPitch: initialPreset.pitch,
    goalDistance: initialPreset.distance,
    goalTarget: { ...initialPreset.target },
  });
  const explodeAnimRef = useRef<number>(explodeFactor);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const propsRef = useRef({
    nodes,
    links,
    frame,
    selectedNodeId,
    hoveredNodeId,
    expandedParentId,
    cameraMode,
    explodeFactor,
    showAllLinks,
    hasActivePath,
    hasActiveBlast,
    reducedMotion,
    nodeMap,
    onSelectNode,
    onClearSelection,
    onHoverNode,
  });

  useEffect(() => {
    propsRef.current = {
      nodes,
      links,
      frame,
      selectedNodeId,
      hoveredNodeId,
      expandedParentId,
      cameraMode,
      explodeFactor,
      showAllLinks,
      hasActivePath,
      hasActiveBlast,
      reducedMotion,
      nodeMap,
      onSelectNode,
      onClearSelection,
      onHoverNode,
    };
    scheduleRenderRef.current?.();
  }, [
    nodes,
    links,
    frame,
    selectedNodeId,
    hoveredNodeId,
    expandedParentId,
    cameraMode,
    explodeFactor,
    showAllLinks,
    hasActivePath,
    hasActiveBlast,
    reducedMotion,
    nodeMap,
    onSelectNode,
    onClearSelection,
    onHoverNode,
  ]);

  // 카메라 프리셋 적용
  useEffect(() => {
    const selected = selectedNodeId ? nodeMap.get(selectedNodeId) : undefined;
    const preset = resolveCameraPreset(cameraPreset, selected, explodeFactor);
    orbitRef.current.goalYaw = preset.yaw;
    orbitRef.current.goalPitch = preset.pitch;
    orbitRef.current.goalDistance = preset.distance;
    orbitRef.current.goalTarget = { ...preset.target };
    scheduleRenderRef.current?.();
  }, [cameraPreset, cameraRequestNonce, selectedNodeId, nodeMap, explodeFactor]);

  // 렌더 루프 + 마우스/터치/휠 인터랙션
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = container.clientWidth || 720;
    let height = container.clientHeight || 520;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rafId = 0;
    let disposed = false;

    let isDocHidden = typeof document !== 'undefined' && document.hidden;

    /** reduced-motion 포함 조작·리사이즈·상태 변화 시 1프레임 즉시 재그리기를 예약한다(PM-05). */
    const scheduleRender = () => {
      if (disposed || isDocHidden || rafId !== 0) return;
      rafId = window.requestAnimationFrame(renderFrame);
    };
    scheduleRenderRef.current = scheduleRender;

    const resize = () => {
      width = Math.max(280, container.clientWidth || 720);
      height = Math.max(280, container.clientHeight || 520);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      scheduleRender();
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    resizeObserver?.observe(container);

    const onVisibility = () => {
      isDocHidden = document.hidden;
      if (!isDocHidden) {
        scheduleRender();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const findHitNode = (localX: number, localY: number): string | null => {
      const items = screenNodesRef.current;
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i]!;
        const dx = localX - it.x;
        const dy = localY - it.y;
        const hitR = Math.max(16, it.r + 6);
        if (dx * dx + dy * dy <= hitR * hitR) {
          return it.id;
        }
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerStateRef.current.dragging = true;
      pointerStateRef.current.panning = e.shiftKey || e.button === 2;
      pointerStateRef.current.moved = false;
      pointerStateRef.current.lastX = e.clientX;
      pointerStateRef.current.lastY = e.clientY;
      canvas.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      const p = pointerStateRef.current;

      if (p.dragging) {
        const dx = e.clientX - p.lastX;
        const dy = e.clientY - p.lastY;
        if (Math.abs(dx) + Math.abs(dy) > 3) p.moved = true;
        p.lastX = e.clientX;
        p.lastY = e.clientY;

        if (p.panning) {
          const panScale = orbitRef.current.goalDistance * 0.0022;
          const delta = computeYawRotatedPanDelta(dx, dy, orbitRef.current.yaw, panScale);
          orbitRef.current.goalTarget.x += delta.x;
          orbitRef.current.goalTarget.y += delta.y;
          orbitRef.current.goalTarget.z += delta.z;
        } else {
          const { dYaw, nextPitch } = computeOrbitDragDelta(
            dx,
            dy,
            orbitRef.current.goalPitch,
            0.0072,
            0.0068,
            -1.15,
            1.22,
          );
          orbitRef.current.goalYaw += dYaw;
          orbitRef.current.goalPitch = nextPitch;
        }
        scheduleRender();
        return;
      }

      const hit = findHitNode(localX, localY);
      canvas.style.cursor = hit ? 'pointer' : 'grab';
      if (hit !== propsRef.current.hoveredNodeId) {
        propsRef.current.onHoverNode(hit);
        scheduleRender();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasMoved = pointerStateRef.current.moved;
      pointerStateRef.current.dragging = false;
      pointerStateRef.current.panning = false;
      if (!wasMoved) {
        const rect = canvas.getBoundingClientRect();
        const hit = findHitNode(e.clientX - rect.left, e.clientY - rect.top);
        if (hit) {
          propsRef.current.onSelectNode(hit);
        } else {
          propsRef.current.onClearSelection?.();
        }
      }
      scheduleRender();
    };

    const onPointerLeave = () => {
      pointerStateRef.current.dragging = false;
      pointerStateRef.current.panning = false;
      propsRef.current.onHoverNode(null);
      scheduleRender();
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbitRef.current.goalDistance = Math.max(
        10,
        Math.min(56, orbitRef.current.goalDistance + e.deltaY * 0.022),
      );
      scheduleRender();
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerLeave);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);

    const drawNodeShape = (
      node: OntologyNode,
      x: number,
      y: number,
      r: number,
      color: string,
      isSelected: boolean,
      isHovered: boolean,
      status: string,
      tSec: number,
      reduced: boolean,
    ) => {
      ctx.save();
      if (node.type === 'station') {
        // 받침대 링 + 육각 유리 코어 + 발광 내핵
        ctx.beginPath();
        ctx.ellipse(x, y + r * 0.5, r * 1.15, r * 0.42, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#0d182d';
        ctx.fill();
        ctx.strokeStyle = `${color}aa`;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = (Math.PI / 3) * i - Math.PI / 6;
          const px = x + Math.cos(ang) * r;
          const py = y + Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = `${color}44`;
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = isSelected ? 2.4 : 1.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      } else if (node.type === 'case_area') {
        // 다층 아키텍처 모듈 블록 (적층 사각 모듈 + 발광 라인)
        const w = r * 1.9;
        const h = r * 1.5;
        ctx.beginPath();
        traceRoundedRect(ctx, x - w / 2, y - h / 2, w, h, 4);
        ctx.fillStyle = '#0d182d';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = isSelected ? 2.4 : 1.6;
        ctx.stroke();

        ctx.strokeStyle = `${color}cc`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x - w * 0.34, y - h * 0.14);
        ctx.lineTo(x + w * 0.34, y - h * 0.14);
        ctx.moveTo(x - w * 0.34, y + h * 0.16);
        ctx.lineTo(x + w * 0.34, y + h * 0.16);
        ctx.stroke();
      } else if (node.type === 'safety_gate') {
        // 육각 장갑 모놀리스 + 역회전 링 + 육각 방어막 쉴드 돔
        const isAlert = status === 'blocked' || isSelected;
        const shieldR = r * (isAlert ? 2.15 : 1.55);
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = (Math.PI / 3) * i + (reduced ? 0 : tSec * (isAlert ? 0.55 : 0.15));
          const px = x + Math.cos(ang) * shieldR;
          const py = y + Math.sin(ang) * shieldR;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = isAlert ? `${color}3a` : `${color}14`;
        ctx.fill();
        ctx.strokeStyle = isAlert ? '#fde68a' : `${color}88`;
        ctx.lineWidth = isAlert ? 2.1 : 1.1;
        ctx.stroke();

        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = (Math.PI / 3) * i;
          const px = x + Math.cos(ang) * (r * 0.95);
          const py = y + Math.sin(ang) * (r * 0.95);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = '#0f172a';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (node.type === 'plane') {
        // 리세스 유리 격리 패드 + 4코너 파일런 + Plane L 적색 봉쇄 펜스
        const w = r * 3.1;
        const h = r * 1.45;
        ctx.beginPath();
        traceRoundedRect(ctx, x - w / 2, y - h / 2, w, h, 5);
        ctx.fillStyle = `${color}28`;
        ctx.fill();
        ctx.strokeStyle = node.id === 'plane:L' ? '#fb7185' : color;
        ctx.lineWidth = isSelected || node.id === 'plane:L' ? 2.2 : 1.5;
        ctx.stroke();

        for (const [cx, cy] of [
          [x - w / 2 + 3, y - h / 2 + 3],
          [x + w / 2 - 3, y - h / 2 + 3],
          [x - w / 2 + 3, y + h / 2 - 3],
          [x + w / 2 - 3, y + h / 2 - 3],
        ] as const) {
          ctx.beginPath();
          ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
        }
      } else {
        // 위성 기술 노드
        ctx.beginPath();
        ctx.arc(x, y, Math.max(4.5, r * 0.72), 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      }

      if (isSelected || isHovered) {
        ctx.beginPath();
        ctx.arc(x, y, r * 1.65, 0, Math.PI * 2);
        ctx.strokeStyle = isSelected ? '#ffffff' : `${color}cc`;
        ctx.lineWidth = isSelected ? 2 : 1.2;
        ctx.stroke();
      }
      ctx.restore();
    };

    const renderFrame = (nowMs: number) => {
      rafId = 0;
      if (disposed || isDocHidden) return;

      const cur = propsRef.current;
      const orb = orbitRef.current;
      const lerp = resolveCameraLerpFactor(cur.reducedMotion, 0.14);
      const tSec = cur.reducedMotion ? 0 : nowMs * 0.001;

      orb.yaw += (orb.goalYaw - orb.yaw) * lerp;
      orb.pitch += (orb.goalPitch - orb.pitch) * lerp;
      orb.distance += (orb.goalDistance - orb.distance) * lerp;
      orb.target.x += (orb.goalTarget.x - orb.target.x) * lerp;
      orb.target.y += (orb.goalTarget.y - orb.target.y) * lerp;
      orb.target.z += (orb.goalTarget.z - orb.target.z) * lerp;

      const exLerp = cur.reducedMotion ? 1.0 : 0.16;
      explodeAnimRef.current += (cur.explodeFactor - explodeAnimRef.current) * exLerp;
      const ex = explodeAnimRef.current;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. 깊은 네이비-슬레이트 배경
      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        30,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.76,
      );
      bgGrad.addColorStop(0, '#0b162d');
      bgGrad.addColorStop(0.55, '#070f20');
      bgGrad.addColorStop(1, '#040812');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. 5층 반투명 유리 데크 (바닥부터 상단 순으로 투영)
      const layersBottomToTop = [...ONTOLOGY_LAYERS].reverse();
      for (const layer of layersBottomToTop) {
        const deckY = computeExplodedY(layer.y, ex) + DECK_FLOOR_OFFSET;
        const c1 = project3D({ x: -DECK_HALF_W, y: deckY, z: -DECK_HALF_D }, orb, width, height, cur.cameraMode);
        const c2 = project3D({ x: DECK_HALF_W, y: deckY, z: -DECK_HALF_D }, orb, width, height, cur.cameraMode);
        const c3 = project3D({ x: DECK_HALF_W, y: deckY, z: DECK_HALF_D }, orb, width, height, cur.cameraMode);
        const c4 = project3D({ x: -DECK_HALF_W, y: deckY, z: DECK_HALF_D }, orb, width, height, cur.cameraMode);
        if (!c1.visible || !c2.visible || !c3.visible || !c4.visible) continue;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(c1.x, c1.y);
        ctx.lineTo(c2.x, c2.y);
        ctx.lineTo(c3.x, c3.y);
        ctx.lineTo(c4.x, c4.y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(10, 20, 38, 0.34)';
        ctx.fill();
        ctx.strokeStyle = `${layer.color}66`;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // 미세 좌표 격자 (X 5선 + Z 3선)
        ctx.strokeStyle = `${layer.color}1e`;
        ctx.lineWidth = 0.7;
        for (let gx = -9.6; gx <= 9.6; gx += 4.8) {
          const ga = project3D({ x: gx, y: deckY, z: -DECK_HALF_D }, orb, width, height, cur.cameraMode);
          const gb = project3D({ x: gx, y: deckY, z: DECK_HALF_D }, orb, width, height, cur.cameraMode);
          ctx.beginPath();
          ctx.moveTo(ga.x, ga.y);
          ctx.lineTo(gb.x, gb.y);
          ctx.stroke();
        }
        for (let gz = -4; gz <= 4; gz += 4) {
          const ga = project3D({ x: -DECK_HALF_W, y: deckY, z: gz }, orb, width, height, cur.cameraMode);
          const gb = project3D({ x: DECK_HALF_W, y: deckY, z: gz }, orb, width, height, cur.cameraMode);
          ctx.beginPath();
          ctx.moveTo(ga.x, ga.y);
          ctx.lineTo(gb.x, gb.y);
          ctx.stroke();
        }

        // 좌측 데크 계층 라벨
        if (c4.x > 8 && c4.x < width - 110 && c4.y > 38 && c4.y < height - 30) {
          const tag = `${layer.code} ${layer.shortLabel}`;
          ctx.font = '700 10.5px Pretendard, system-ui, sans-serif';
          const tw = ctx.measureText(tag).width + 12;
          ctx.beginPath();
          traceRoundedRect(ctx, c4.x + 4, c4.y - 16, tw, 17, 4);
          ctx.fillStyle = 'rgba(5, 10, 20, 0.84)';
          ctx.fill();
          ctx.strokeStyle = `${layer.color}88`;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = layer.color;
          ctx.fillText(tag, c4.x + 10, c4.y - 4);
        }
        ctx.restore();
      }

      // 3. 최하단 앞쪽 X축 생애주기 진행 레일 (시작 → 설계 → 구현 → 테스트 → 배포 → 운영)
      const railY = computeExplodedY(-6.4, ex) + DECK_FLOOR_OFFSET + 0.04;
      const railStart = project3D({ x: -13.2, y: railY, z: 8.85 }, orb, width, height, cur.cameraMode);
      const railEnd = project3D({ x: 13.4, y: railY, z: 8.85 }, orb, width, height, cur.cameraMode);
      if (railStart.visible && railEnd.visible) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(railStart.x, railStart.y);
        ctx.lineTo(railEnd.x, railEnd.y);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // 방향 화살촉
        const rAng = Math.atan2(railEnd.y - railStart.y, railEnd.x - railStart.x);
        ctx.beginPath();
        ctx.moveTo(railEnd.x, railEnd.y);
        ctx.lineTo(railEnd.x - Math.cos(rAng - 0.45) * 9, railEnd.y - Math.sin(rAng - 0.45) * 9);
        ctx.lineTo(railEnd.x - Math.cos(rAng + 0.45) * 9, railEnd.y - Math.sin(rAng + 0.45) * 9);
        ctx.closePath();
        ctx.fillStyle = '#38bdf8';
        ctx.fill();

        ctx.font = '700 10px Pretendard, system-ui, sans-serif';
        ctx.textAlign = 'center';
        for (const tick of LIFECYCLE_AXIS_TICKS) {
          const tp = project3D({ x: tick.x, y: railY, z: 9.25 }, orb, width, height, cur.cameraMode);
          if (!tp.visible || tp.x < 18 || tp.x > width - 18 || tp.y > height - 20) continue;
          ctx.beginPath();
          ctx.arc(tp.x, tp.y - 6, 2.6, 0, Math.PI * 2);
          ctx.fillStyle = '#7dd3fc';
          ctx.fill();
          ctx.fillStyle = '#bae6fd';
          ctx.fillText(tick.label, tp.x, tp.y + 8);
        }
        ctx.restore();
      }

      // 4. 노드 위치 투영 캐시 (explodeFactor 반영)
      const projectedNodeMap = new Map<string, { node: OntologyNode; pt: ProjectedPoint; wy: number }>();
      for (const node of cur.nodes) {
        const wy = computeExplodedY(node.position.y, ex);
        const pt = project3D(
          { x: node.position.x, y: wy, z: node.position.z },
          orb,
          width,
          height,
          cur.cameraMode,
        );
        if (pt.visible) {
          projectedNodeMap.set(node.id, { node, pt, wy });
        }
      }

      // 5. 3단계 Focus + Context 링크 렌더링
      const focusNodeId = cur.hoveredNodeId ?? cur.selectedNodeId;
      const hasCausalFocus =
        focusNodeId !== null ||
        cur.hasActivePath ||
        cur.frame.mode === 'kinetic' ||
        (cur.frame.mode === 'blast' && cur.hasActiveBlast);

      const activeNeighborSet = new Set<string>();
      if (focusNodeId) activeNeighborSet.add(focusNodeId);

      const badgeCandidates: ProjectedRelationBadge[] = [];

      for (let li = 0; li < cur.links.length; li++) {
        const link = cur.links[li]!;
        const status = cur.frame.linkStatus.get(link.id) ?? 'normal';
        const tier = computeLinkVisibilityTier({
          link,
          linkStatus: status,
          focusNodeId,
          showAllLinks: cur.showAllLinks,
          mode: cur.frame.mode,
          hasActivePath: cur.hasActivePath,
          hasActiveBlast: cur.hasActiveBlast,
          expandedParentId: cur.expandedParentId,
        });
        if (tier === 'hidden') continue;

        const srcInfo = projectedNodeMap.get(link.source);
        const dstInfo = projectedNodeMap.get(link.target);
        if (!srcInfo || !dstInfo) continue;

        const ctrl3D = computeArcControlPoint(
          { x: srcInfo.node.position.x, y: srcInfo.wy, z: srcInfo.node.position.z },
          { x: dstInfo.node.position.x, y: dstInfo.wy, z: dstInfo.node.position.z },
        );
        const cp = project3D(ctrl3D, orb, width, height, cur.cameraMode);
        if (!cp.visible) continue;

        const color = resolveLinkColor(link, status);

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(srcInfo.pt.x, srcInfo.pt.y);
        ctx.quadraticCurveTo(cp.x, cp.y, dstInfo.pt.x, dstInfo.pt.y);

        if (tier === 'context') {
          ctx.strokeStyle = '#64748b';
          ctx.globalAlpha = hasCausalFocus ? 0.05 : 0.065;
          ctx.lineWidth = 0.85;
          ctx.stroke();
        } else if (tier === 'backbone') {
          ctx.strokeStyle = color;
          ctx.globalAlpha = status === 'highlighted' ? 0.8 : 0.62;
          ctx.lineWidth = 1.9;
          ctx.stroke();

          if (!cur.reducedMotion) {
            const u = (tSec * 0.25 + (li % 11) * 0.09) % 1;
            const inv = 1 - u;
            const px = inv * inv * srcInfo.pt.x + 2 * inv * u * cp.x + u * u * dstInfo.pt.x;
            const py = inv * inv * srcInfo.pt.y + 2 * inv * u * cp.y + u * u * dstInfo.pt.y;
            ctx.beginPath();
            ctx.arc(px, py, 2.3, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.globalAlpha = 0.92;
            ctx.fill();
          }
        } else {
          // tier === 'active': 굵은 발광 광섬유 + 방향 화살촉 + 중점 한글 관계 뱃지
          activeNeighborSet.add(link.source);
          activeNeighborSet.add(link.target);

          ctx.strokeStyle = color;
          ctx.globalAlpha = 0.3;
          ctx.lineWidth = 6.2;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(srcInfo.pt.x, srcInfo.pt.y);
          ctx.quadraticCurveTo(cp.x, cp.y, dstInfo.pt.x, dstInfo.pt.y);
          ctx.globalAlpha = 0.95;
          ctx.lineWidth = 2.6;
          ctx.stroke();

          // u=0.75 방향 화살촉
          const u = 0.75;
          const inv = 1 - u;
          const ax = inv * inv * srcInfo.pt.x + 2 * inv * u * cp.x + u * u * dstInfo.pt.x;
          const ay = inv * inv * srcInfo.pt.y + 2 * inv * u * cp.y + u * u * dstInfo.pt.y;
          const tx = 2 * inv * (cp.x - srcInfo.pt.x) + 2 * u * (dstInfo.pt.x - cp.x);
          const ty = 2 * inv * (cp.y - srcInfo.pt.y) + 2 * u * (dstInfo.pt.y - cp.y);
          const ang = Math.atan2(ty, tx);
          ctx.beginPath();
          ctx.moveTo(ax + Math.cos(ang) * 5, ay + Math.sin(ang) * 5);
          ctx.lineTo(ax - Math.cos(ang - 0.5) * 7, ay - Math.sin(ang - 0.5) * 7);
          ctx.lineTo(ax - Math.cos(ang + 0.5) * 7, ay - Math.sin(ang + 0.5) * 7);
          ctx.closePath();
          ctx.fillStyle = color;
          ctx.fill();

          // 중점 한글 관계 뱃지 후보 수집
          const mx = 0.25 * srcInfo.pt.x + 0.5 * cp.x + 0.25 * dstInfo.pt.x;
          const my = 0.25 * srcInfo.pt.y + 0.5 * cp.y + 0.25 * dstInfo.pt.y;
          badgeCandidates.push({
            id: link.id,
            text: getLinkRelationBadgeLabel(link, status),
            x: mx,
            y: my,
            color,
            priority: status === 'blocked' ? 98 : status === 'path' ? 94 : 82,
          });

          if (!cur.reducedMotion) {
            const pu = (tSec * 0.55 + (li % 7) * 0.14) % 1;
            const pinv = 1 - pu;
            const px = pinv * pinv * srcInfo.pt.x + 2 * pinv * pu * cp.x + pu * pu * dstInfo.pt.x;
            const py = pinv * pinv * srcInfo.pt.y + 2 * pinv * pu * cp.y + pu * pu * dstInfo.pt.y;
            ctx.beginPath();
            ctx.arc(px, py, 3.2, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // 6. 4D 충격파 확장 링
      for (const sw of cur.frame.shockwaveOrigins) {
        const info = projectedNodeMap.get(sw.nodeId);
        if (!info) continue;
        const pulse = cur.reducedMotion ? 0.5 : (tSec * 0.72) % 1;
        const radPx = Math.max(14, sw.radius * info.pt.scale * (0.38 + pulse * 0.55));
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(info.pt.x, info.pt.y + 6, radPx, radPx * 0.48, 0, 0, Math.PI * 2);
        ctx.strokeStyle = sw.color;
        ctx.globalAlpha = Math.max(0.15, (1 - pulse) * 0.82);
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();
      }

      // 7. 수직 광선 테더 + 바닥 접지 링 + Depth 정렬 노드 렌더링
      const sortedNodes = Array.from(projectedNodeMap.values()).sort((a, b) => b.pt.depth - a.pt.depth);
      const hitList: Array<{ id: string; x: number; y: number; r: number; depth: number }> = [];
      const labelCandidates: ProjectedLabel[] = [];

      for (const { node, pt, wy } of sortedNodes) {
        const status = cur.frame.nodeStatus.get(node.id) ?? 'normal';
        const isSel = node.id === cur.selectedNodeId;
        const isHov = node.id === cur.hoveredNodeId;
        const isCausalNode =
          isSel ||
          isHov ||
          status === 'origin' ||
          status === 'impacted' ||
          status === 'blocked' ||
          status === 'recovered' ||
          status === 'path' ||
          activeNeighborSet.has(node.id);
        const dimmed = hasCausalFocus && !isCausalNode && status !== 'inactive';

        const color = resolveNodeColor(node, status);
        const baseR =
          node.type === 'technology'
            ? 6.2
            : node.type === 'safety_gate'
              ? 12.2
              : node.type === 'plane'
                ? 13.0
                : 10.6;
        const r = Math.max(4.5, Math.min(20, (baseR * pt.scale) / 23));

        // 수직 테더 & 바닥 접지 링
        if (node.type !== 'plane') {
          const floorPt = project3D(
            { x: node.position.x, y: wy + DECK_FLOOR_OFFSET, z: node.position.z },
            orb,
            width,
            height,
            cur.cameraMode,
          );
          if (floorPt.visible) {
            ctx.save();
            ctx.globalAlpha = status === 'inactive' ? 0.08 : dimmed ? 0.14 : 0.52;
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(pt.x, pt.y + r * 0.4);
            ctx.lineTo(floorPt.x, floorPt.y);
            ctx.stroke();

            ctx.beginPath();
            ctx.ellipse(floorPt.x, floorPt.y, r * 0.72, r * 0.3, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }

        ctx.save();
        ctx.globalAlpha = status === 'inactive' ? 0.18 : dimmed ? 0.28 : 1;
        drawNodeShape(node, pt.x, pt.y, r, color, isSel, isHov, status, tSec, cur.reducedMotion);
        ctx.restore();

        hitList.push({ id: node.id, x: pt.x, y: pt.y, r, depth: pt.depth });

        if (status !== 'inactive') {
          let prio = node.isLandmark ? 62 : 34;
          if (node.type === 'safety_gate' || node.type === 'plane') prio += 20;
          if (node.type === 'technology') prio -= 14;
          if (status === 'origin' || status === 'blocked') prio += 40;
          else if (status === 'path' || status === 'impacted' || status === 'recovered') prio += 28;
          if (isCausalNode && hasCausalFocus) prio += 22;
          if (dimmed) prio -= 30;
          if (isHov) prio += 75;
          if (isSel) prio += 100;

          labelCandidates.push({
            id: node.id,
            text: node.shortLabel,
            x: pt.x,
            y: pt.y - r * 0.7,
            color,
            status,
            isSelected: isSel,
            isHovered: isHov,
            dimmed,
            type: node.type,
            priority: prio,
          });
        }
      }
      screenNodesRef.current = hitList;

      // 8. 4D 단계 콜아웃 핀 투영
      const calloutCandidates: ProjectedCalloutPin[] = [];
      for (const co of cur.frame.callouts) {
        const info = projectedNodeMap.get(co.nodeId);
        if (!info) continue;
        calloutCandidates.push({
          nodeId: co.nodeId,
          stepBadge: co.stepBadge,
          tone: co.tone,
          x: info.pt.x,
          y: info.pt.y - 28,
          priority: co.priority,
        });
      }
      const placedCallouts = cullOverlappingBadges(
        calloutCandidates,
        width,
        height,
        (c) => ({ w: Math.max(72, c.stepBadge.length * 8.5 + 18), h: 22 }),
        8,
      );
      const occupiedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
      for (const co of placedCallouts) {
        ctx.save();
        ctx.font = '800 10.5px Pretendard, system-ui, sans-serif';
        const w = ctx.measureText(co.stepBadge).width + 16;
        const h = 21;
        const bx = co.x - w / 2;
        const by = co.y - h / 2;
        const bg =
          co.tone === 'blocked'
            ? 'rgba(245, 158, 11, 0.94)'
            : co.tone === 'recovered'
              ? 'rgba(16, 185, 129, 0.94)'
              : 'rgba(244, 63, 94, 0.94)';
        const fg = co.tone === 'blocked' ? '#0b1120' : '#ffffff';
        ctx.beginPath();
        traceRoundedRect(ctx, bx, by, w, h, 999);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.fillStyle = fg;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(co.stepBadge, co.x, co.y);
        ctx.restore();
        occupiedBoxes.push({ x1: bx, y1: by, x2: bx + w, y2: by + h });
      }

      // 9. 활성 링크 중점 한글 관계 뱃지
      const placedBadges = cullOverlappingBadges(
        badgeCandidates,
        width,
        height,
        (b) => ({ w: Math.max(52, b.text.length * 8 + 16), h: 19 }),
        10,
        occupiedBoxes,
      );
      for (const b of placedBadges) {
        ctx.save();
        ctx.font = '700 10px Pretendard, system-ui, sans-serif';
        const w = ctx.measureText(b.text).width + 14;
        const h = 18;
        ctx.beginPath();
        traceRoundedRect(ctx, b.x - w / 2, b.y - h / 2, w, h, 999);
        ctx.fillStyle = 'rgba(5, 10, 20, 0.92)';
        ctx.fill();
        ctx.strokeStyle = `${b.color}cc`;
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.fillStyle = b.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.text, b.x, b.y);
        ctx.restore();
      }

      // 10. 충돌 회피 노드 한글 라벨
      const placedLabels = cullOverlappingLabels(
        labelCandidates,
        width,
        height,
        width < 520 ? 12 : 24,
      );
      for (const lbl of placedLabels) {
        ctx.save();
        ctx.globalAlpha = lbl.dimmed ? 0.44 : 1;
        ctx.font = lbl.isSelected
          ? '700 11.5px Pretendard, system-ui, sans-serif'
          : '600 10.5px Pretendard, system-ui, sans-serif';
        const tw = ctx.measureText(lbl.text).width;
        const bw = tw + 18;
        const bh = 20;
        const bx = lbl.x - bw / 2;
        const by = lbl.y - bh - 6;

        ctx.beginPath();
        traceRoundedRect(ctx, bx, by, bw, bh, 5);
        ctx.fillStyle = lbl.isSelected ? 'rgba(15, 23, 42, 0.95)' : 'rgba(5, 10, 20, 0.82)';
        ctx.fill();
        ctx.strokeStyle = lbl.isSelected ? lbl.color : `${lbl.color}77`;
        ctx.lineWidth = lbl.isSelected ? 1.5 : 1;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(bx + 7, by + bh / 2, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = lbl.color;
        ctx.fill();

        ctx.fillStyle = '#f1f5f9';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl.text, bx + 13, by + bh / 2);
        ctx.restore();
      }

      ctx.restore();

      // 동작 줄이기 모드에서는 연속 rAF를 돌리지 않고 상호작용·상태 변경 시 scheduleRender()로 1프레임 즉시 갱신
      if (!cur.reducedMotion && !disposed && !isDocHidden) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    resize();

    return () => {
      disposed = true;
      scheduleRenderRef.current = null;
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      resizeObserver?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerLeave);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="ontology-canvas-host"
      data-renderer="canvas25d"
      role="region"
      aria-label={canvasAriaLabel ?? '5층 AI 소프트웨어 아키텍처 2.5D 경량 온톨로지 뷰포트'}
      aria-describedby={canvasDescribedBy}
    >
      <canvas ref={canvasRef} className="ontology-canvas-el" aria-hidden="true" />
    </div>
  );
}
