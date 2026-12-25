import { useEffect, useMemo, useRef } from 'react';
import { ONTOLOGY_LAYERS } from '../../data/ontology/buildOntologyGraph';
import type { OntologyNode, Vec3 } from '../../types/ontology';
import {
  computeArcControlPoint,
  cullOverlappingLabels,
  type OntologyCanvasProps,
  type ProjectedLabel,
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

/** 3D 월드 좌표를 카메라 구면 오빗 좌표계로 원근 투영한다. */
function project3D(
  p: Vec3,
  orbit: OrbitState,
  width: number,
  height: number,
): ProjectedPoint {
  const cosY = Math.cos(orbit.yaw);
  const sinY = Math.sin(orbit.yaw);
  const cosP = Math.cos(orbit.pitch);
  const sinP = Math.sin(orbit.pitch);

  const rx = p.x - orbit.target.x;
  const ry = p.y - orbit.target.y;
  const rz = p.z - orbit.target.z;

  // Yaw 회전 (Y축 기준)
  const x1 = rx * cosY - rz * sinY;
  const z1 = rx * sinY + rz * cosY;
  // Pitch 회전 (X축 기준)
  const y2 = ry * cosP - z1 * sinP;
  const z2 = ry * sinP + z1 * cosP;

  const camDist = orbit.distance;
  const depth = camDist - z2;
  if (depth < 1.2) {
    return { x: -9999, y: -9999, depth, scale: 0, visible: false };
  }

  const fov = Math.min(width, height) * 0.94;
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
 * 무의존성 2.5D 3D 원근 투영 캔버스 엔진.
 * 오프라인 단일 HTML(file://), WebGL 불가 환경, 경량 모드 토글에서
 * Three.js 3D 엔진과 동일한 4D 재생·파급·최단 경로·위성 확장 기능을 100% 제공한다.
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
  reducedMotion,
  onSelectNode,
  onHoverNode,
}: OntologyCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenNodesRef = useRef<Array<{ id: string; x: number; y: number; r: number; depth: number }>>([]);
  const pointerStateRef = useRef<{
    dragging: boolean;
    panning: boolean;
    moved: boolean;
    lastX: number;
    lastY: number;
  }>({ dragging: false, panning: false, moved: false, lastX: 0, lastY: 0 });

  const initialPreset = resolveCameraPreset(cameraPreset, undefined);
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

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const propsRef = useRef({
    nodes,
    links,
    frame,
    selectedNodeId,
    hoveredNodeId,
    expandedParentId,
    reducedMotion,
    nodeMap,
  });
  propsRef.current = {
    nodes,
    links,
    frame,
    selectedNodeId,
    hoveredNodeId,
    expandedParentId,
    reducedMotion,
    nodeMap,
  };

  // 카메라 프리셋 변경 시 부드러운 목표 오빗 갱신
  useEffect(() => {
    const selected = selectedNodeId ? nodeMap.get(selectedNodeId) : undefined;
    const cfg = resolveCameraPreset(cameraPreset, selected);
    orbitRef.current.goalYaw = cfg.yaw;
    orbitRef.current.goalPitch = cfg.pitch;
    orbitRef.current.goalDistance = cfg.distance;
    orbitRef.current.goalTarget = { ...cfg.target };
    if (reducedMotion) {
      orbitRef.current.yaw = cfg.yaw;
      orbitRef.current.pitch = cfg.pitch;
      orbitRef.current.distance = cfg.distance;
      orbitRef.current.target = { ...cfg.target };
    }
  }, [cameraPreset, cameraRequestNonce, selectedNodeId, nodeMap, reducedMotion]);

  // 메인 렌더 루프 + ResizeObserver
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = Math.max(300, container.clientWidth);
    let height = Math.max(360, container.clientHeight);
    let dpr = Math.min(2, window.devicePixelRatio || 1);

    const resize = () => {
      width = Math.max(280, container.clientWidth);
      height = Math.max(320, container.clientHeight);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(container);

    let rafId = 0;
    const startTime = performance.now();

    const drawFrame = (now: number) => {
      const elapsed = propsRef.current.reducedMotion ? 0 : (now - startTime) * 0.001;
      const orbit = orbitRef.current;
      const damp = propsRef.current.reducedMotion ? 1 : 0.12;
      orbit.yaw += (orbit.goalYaw - orbit.yaw) * damp;
      orbit.pitch += (orbit.goalPitch - orbit.pitch) * damp;
      orbit.distance += (orbit.goalDistance - orbit.distance) * damp;
      orbit.target.x += (orbit.goalTarget.x - orbit.target.x) * damp;
      orbit.target.y += (orbit.goalTarget.y - orbit.target.y) * damp;
      orbit.target.z += (orbit.goalTarget.z - orbit.target.z) * damp;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 다크 옵시디언 전술 배경
      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.42,
        24,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.78,
      );
      bgGrad.addColorStop(0, '#0d1b34');
      bgGrad.addColorStop(0.55, '#070f20');
      bgGrad.addColorStop(1, '#040812');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // 5층 아키텍처 Y축 반투명 전술 그리드 평면
      for (const layer of ONTOLOGY_LAYERS) {
        const y = layer.y;
        const corners = [
          project3D({ x: -13.8, y, z: -6.8 }, orbit, width, height),
          project3D({ x: 13.8, y, z: -6.8 }, orbit, width, height),
          project3D({ x: 13.8, y, z: 7.4 }, orbit, width, height),
          project3D({ x: -13.8, y, z: 7.4 }, orbit, width, height),
        ];
        if (corners.every((c) => c.visible)) {
          ctx.beginPath();
          ctx.moveTo(corners[0]!.x, corners[0]!.y);
          ctx.lineTo(corners[1]!.x, corners[1]!.y);
          ctx.lineTo(corners[2]!.x, corners[2]!.y);
          ctx.lineTo(corners[3]!.x, corners[3]!.y);
          ctx.closePath();
          ctx.fillStyle = 'rgba(56, 189, 248, 0.022)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
          ctx.lineWidth = 1;
          ctx.stroke();

          // 계층 좌측 마이크로 라벨
          ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
          ctx.fillStyle = 'rgba(148, 163, 184, 0.52)';
          ctx.textAlign = 'left';
          ctx.fillText(layer.shortLabel, corners[0]!.x + 6, corners[0]!.y - 3);
        }
      }

      const {
        nodes: curNodes,
        links: curLinks,
        frame: curFrame,
        selectedNodeId: curSelected,
        hoveredNodeId: curHovered,
        expandedParentId: curExpanded,
        nodeMap: curNodeMap,
      } = propsRef.current;

      // 위성 궤도 링 표시
      if (curExpanded) {
        const parent = curNodeMap.get(curExpanded);
        if (parent) {
          for (const radius of [2.35, 3.55]) {
            ctx.beginPath();
            let started = false;
            for (let step = 0; step <= 48; step++) {
              const ang = (step / 48) * Math.PI * 2;
              const p = project3D(
                {
                  x: parent.position.x + Math.cos(ang) * radius,
                  y: parent.position.y + Math.sin(ang * 2) * 0.4,
                  z: parent.position.z + Math.sin(ang) * radius,
                },
                orbit,
                width,
                height,
              );
              if (!p.visible) continue;
              if (!started) {
                ctx.moveTo(p.x, p.y);
                started = true;
              } else {
                ctx.lineTo(p.x, p.y);
              }
            }
            ctx.strokeStyle = 'rgba(167, 139, 250, 0.28)';
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }

      // 3D 곡선 링크 + 에너지 펄스 파티클
      const projCache = new Map<string, ProjectedPoint>();
      for (const n of curNodes) {
        projCache.set(n.id, project3D(n.position, orbit, width, height));
      }

      for (let i = 0; i < curLinks.length; i++) {
        const link = curLinks[i]!;
        const srcNode = curNodeMap.get(link.source);
        const dstNode = curNodeMap.get(link.target);
        if (!srcNode || !dstNode) continue;

        const p1 = projCache.get(link.source);
        const p2 = projCache.get(link.target);
        if (!p1?.visible || !p2?.visible) continue;

        const ctrl3D = computeArcControlPoint(srcNode.position, dstNode.position);
        const pc = project3D(ctrl3D, orbit, width, height);
        if (!pc.visible) continue;

        const status = curFrame.linkStatus.get(link.id) ?? 'normal';
        const color = resolveLinkColor(link, status);
        const touchesSelection =
          curSelected !== null && (link.source === curSelected || link.target === curSelected);

        let alpha = 0.24;
        let lineW = 1.1;
        if (status === 'inactive') {
          alpha = 0.05;
          lineW = 0.7;
        } else if (status === 'path') {
          alpha = 0.96;
          lineW = 3.2;
        } else if (status === 'impacted' || status === 'blocked') {
          alpha = 0.88;
          lineW = 2.4;
        } else if (status === 'recovered' || status === 'highlighted') {
          alpha = 0.72;
          lineW = 1.9;
        } else if (touchesSelection) {
          alpha = 0.78;
          lineW = 2.0;
        }

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = lineW;
        if (status === 'path') {
          ctx.shadowColor = '#fde047';
          ctx.shadowBlur = 10;
        }
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.quadraticCurveTo(pc.x, pc.y, p2.x, p2.y);
        ctx.stroke();

        // 방향성 에너지 펄스 파티클 (활성·파급·경로 링크)
        if (
          status !== 'inactive' &&
          (status === 'path' ||
            status === 'impacted' ||
            status === 'blocked' ||
            status === 'highlighted' ||
            status === 'recovered' ||
            touchesSelection)
        ) {
          const speed = status === 'path' ? 0.65 : status === 'impacted' ? 0.55 : 0.34;
          const u = (elapsed * speed + (i * 0.17) % 1) % 1;
          const inv = 1 - u;
          const px = inv * inv * p1.x + 2 * inv * u * pc.x + u * u * p2.x;
          const py = inv * inv * p1.y + 2 * inv * u * pc.y + u * u * p2.y;
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = status === 'path' ? '#fef08a' : color;
          ctx.beginPath();
          ctx.arc(px, py, status === 'path' ? 3.5 : 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 4D Kinetic / Blast 충격파 링
      for (const sw of curFrame.shockwaveOrigins) {
        const node = curNodeMap.get(sw.nodeId);
        if (!node) continue;
        const center = projCache.get(sw.nodeId);
        if (!center?.visible) continue;
        const pulse = propsRef.current.reducedMotion ? 0.6 : (elapsed * 0.9) % 1;
        const rx = Math.max(12, sw.radius * center.scale * (0.45 + pulse * 0.55));
        ctx.save();
        ctx.strokeStyle = sw.color;
        ctx.globalAlpha = Math.max(0.12, 0.78 * (1 - pulse * 0.72));
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.ellipse(center.x, center.y, rx, rx * 0.58, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Z-정렬(Painter's Algorithm: 먼 노드 → 가까운 노드)
      const renderItems: Array<{ node: OntologyNode; proj: ProjectedPoint }> = [];
      for (const node of curNodes) {
        const proj = projCache.get(node.id);
        if (proj?.visible) renderItems.push({ node, proj });
      }
      renderItems.sort((a, b) => b.proj.depth - a.proj.depth);

      const hitList: Array<{ id: string; x: number; y: number; r: number; depth: number }> = [];
      const labelCandidates: ProjectedLabel[] = [];

      for (const { node, proj } of renderItems) {
        const status = curFrame.nodeStatus.get(node.id) ?? 'normal';
        const color = resolveNodeColor(node, status);
        const isSelected = node.id === curSelected;
        const isHovered = node.id === curHovered;

        const baseSize =
          node.type === 'plane'
            ? 0.95
            : node.type === 'safety_gate'
              ? 0.78
              : node.type === 'case_area'
                ? 0.72
                : node.type === 'technology'
                  ? 0.42
                  : 0.66;
        const r = Math.max(5.5, Math.min(24, baseSize * proj.scale));
        hitList.push({ id: node.id, x: proj.x, y: proj.y, r: Math.max(12, r + 5), depth: proj.depth });

        ctx.save();
        ctx.globalAlpha = status === 'inactive' ? 0.2 : 1;

        // 방사형 전술 글로우
        const glowR = r * (isSelected || status === 'origin' || status === 'blocked' ? 2.8 : 2.1);
        const glow = ctx.createRadialGradient(proj.x, proj.y, r * 0.15, proj.x, proj.y, glowR);
        glow.addColorStop(0, `${color}aa`);
        glow.addColorStop(0.5, `${color}30`);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, glowR, 0, Math.PI * 2);
        ctx.fill();

        // Object Type별 구별된 지오메트리 실루엣
        ctx.fillStyle = color;
        ctx.strokeStyle = isSelected ? '#ffffff' : isHovered ? '#e2e8f0' : 'rgba(248,250,252,0.55)';
        ctx.lineWidth = isSelected ? 2.4 : isHovered ? 1.8 : 1.1;

        if (node.type === 'plane') {
          const w = r * 2.2;
          const h = r * 1.15;
          ctx.fillStyle = `${color}36`;
          ctx.fillRect(proj.x - w / 2, proj.y - h / 2, w, h);
          ctx.strokeStyle = color;
          ctx.lineWidth = isSelected ? 2.4 : 1.7;
          ctx.strokeRect(proj.x - w / 2, proj.y - h / 2, w, h);
          if (node.id === 'plane:L') {
            ctx.beginPath();
            ctx.moveTo(proj.x - w * 0.35, proj.y - h * 0.35);
            ctx.lineTo(proj.x + w * 0.35, proj.y + h * 0.35);
            ctx.moveTo(proj.x + w * 0.35, proj.y - h * 0.35);
            ctx.lineTo(proj.x - w * 0.35, proj.y + h * 0.35);
            ctx.stroke();
          }
        } else if (node.type === 'safety_gate') {
          // 방어 링 + 정팔면체 다이아몬드
          ctx.beginPath();
          ctx.ellipse(proj.x, proj.y, r * 1.65, r * 0.68, elapsed * 0.7, 0, Math.PI * 2);
          ctx.strokeStyle = `${color}cc`;
          ctx.lineWidth = 1.6;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(proj.x, proj.y - r * 1.25);
          ctx.lineTo(proj.x + r * 1.05, proj.y);
          ctx.lineTo(proj.x, proj.y + r * 1.25);
          ctx.lineTo(proj.x - r * 1.05, proj.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (node.type === 'case_area') {
          // 프리즘 다이아몬드
          ctx.beginPath();
          ctx.moveTo(proj.x, proj.y - r * 1.15);
          ctx.lineTo(proj.x + r * 0.95, proj.y - r * 0.2);
          ctx.lineTo(proj.x + r * 0.65, proj.y + r * 1.0);
          ctx.lineTo(proj.x - r * 0.65, proj.y + r * 1.0);
          ctx.lineTo(proj.x - r * 0.95, proj.y - r * 0.2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (node.type === 'station') {
          // 정이십면체 실루엣(육각형)
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const ang = (k / 6) * Math.PI * 2 - Math.PI / 6;
            const vx = proj.x + Math.cos(ang) * r;
            const vy = proj.y + Math.sin(ang) * r;
            if (k === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          // 위성 기술 구체
          ctx.beginPath();
          ctx.arc(proj.x, proj.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        if (isSelected) {
          ctx.beginPath();
          ctx.arc(proj.x, proj.y, r + 5.5, 0, Math.PI * 2);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();

        if (status !== 'inactive' || isSelected || isHovered) {
          let priority = 100 - proj.depth;
          if (isSelected) priority += 1000;
          if (isHovered) priority += 800;
          if (status === 'origin' || status === 'blocked' || status === 'path') priority += 500;
          if (status === 'impacted' || status === 'recovered') priority += 300;
          if (node.isLandmark) priority += 160;
          if (node.type === 'plane' || node.type === 'safety_gate') priority += 180;
          if (node.type === 'technology') priority -= 40;

          labelCandidates.push({
            id: node.id,
            text: node.shortLabel,
            x: proj.x,
            y: proj.y - r - 2,
            color,
            status,
            isSelected,
            isHovered,
            type: node.type,
            priority,
          });
        }
      }

      // 히트 테스트용은 가까운 노드 우선
      hitList.sort((a, b) => a.depth - b.depth);
      screenNodesRef.current = hitList;

      // 충돌 회피 한글 라벨 렌더링
      const visibleLabels = cullOverlappingLabels(labelCandidates, width, height, width < 520 ? 14 : 26);
      ctx.font = '600 11px "Pretendard Variable", "Noto Sans KR", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (const lbl of visibleLabels) {
        const textW = ctx.measureText(lbl.text).width;
        const padX = 7;
        const boxW = textW + padX * 2 + 8;
        const boxH = 20;
        const bx = lbl.x - boxW / 2;
        const by = lbl.y - boxH - 4;

        ctx.save();
        ctx.fillStyle = lbl.isSelected
          ? 'rgba(15, 23, 42, 0.94)'
          : 'rgba(6, 12, 26, 0.82)';
        ctx.strokeStyle = lbl.isSelected
          ? '#ffffff'
          : lbl.status === 'blocked'
            ? '#f59e0b'
            : lbl.status === 'origin' || lbl.status === 'impacted'
              ? '#fb7185'
              : lbl.status === 'path'
                ? '#fde047'
                : 'rgba(148, 163, 184, 0.32)';
        ctx.lineWidth = lbl.isSelected ? 1.5 : 1;

        ctx.beginPath();
        traceRoundedRect(ctx, bx, by, boxW, boxH, 6);
        ctx.fill();
        ctx.stroke();

        // 타입 도트
        ctx.fillStyle = lbl.color;
        ctx.beginPath();
        ctx.arc(bx + 8, by + boxH / 2, 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.fillText(lbl.text, lbl.x + 4, by + boxH / 2 + 0.5);
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const orbit = orbitRef.current;
      orbit.goalDistance = Math.max(9, Math.min(54, orbit.goalDistance + e.deltaY * 0.02));
    };
    canvas.addEventListener('wheel', onNativeWheel, { passive: false });

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      canvas.removeEventListener('wheel', onNativeWheel);
      ro?.disconnect();
    };
  }, []);

  const findHitNode = (clientX: number, clientY: number): string | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    for (const item of screenNodesRef.current) {
      const dist = Math.hypot(x - item.x, y - item.y);
      if (dist <= item.r) return item.id;
    }
    return null;
  };

  return (
    <div
      ref={containerRef}
      className="ontology-canvas-host"
      data-renderer="canvas25d"
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="ontology-canvas-el"
        role="img"
        aria-label="Palantir 3D/4D 온톨로지 2.5D 원근 투영 캔버스 — 드래그로 회전, 휠로 줌, 노드 클릭으로 객체 탐색"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pointerStateRef.current = {
            dragging: true,
            panning: e.button === 2 || e.shiftKey,
            moved: false,
            lastX: e.clientX,
            lastY: e.clientY,
          };
        }}
        onPointerMove={(e) => {
          const ps = pointerStateRef.current;
          if (ps.dragging) {
            const dx = e.clientX - ps.lastX;
            const dy = e.clientY - ps.lastY;
            if (Math.hypot(dx, dy) > 2) ps.moved = true;
            ps.lastX = e.clientX;
            ps.lastY = e.clientY;
            const orbit = orbitRef.current;
            if (ps.panning) {
              const factor = orbit.distance * 0.0022;
              orbit.goalTarget.x -= Math.cos(orbit.yaw) * dx * factor;
              orbit.goalTarget.z += Math.sin(orbit.yaw) * dx * factor;
              orbit.goalTarget.y += dy * factor;
            } else {
              orbit.goalYaw -= dx * 0.0075;
              orbit.goalPitch = Math.max(-1.15, Math.min(1.25, orbit.goalPitch + dy * 0.0065));
            }
            return;
          }
          const hit = findHitNode(e.clientX, e.clientY);
          if (hit !== hoveredNodeId) {
            onHoverNode(hit);
          }
        }}
        onPointerUp={(e) => {
          const ps = pointerStateRef.current;
          ps.dragging = false;
          if (!ps.moved) {
            const hit = findHitNode(e.clientX, e.clientY);
            if (hit) onSelectNode(hit);
          }
        }}
        onPointerLeave={() => {
          pointerStateRef.current.dragging = false;
          pointerStateRef.current.panning = false;
          pointerStateRef.current.moved = false;
          if (hoveredNodeId !== null) onHoverNode(null);
        }}
        onPointerCancel={() => {
          pointerStateRef.current.dragging = false;
          pointerStateRef.current.panning = false;
          pointerStateRef.current.moved = false;
          if (hoveredNodeId !== null) onHoverNode(null);
        }}
      />
    </div>
  );
}
