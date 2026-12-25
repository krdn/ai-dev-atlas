import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ONTOLOGY_LAYERS } from '../../data/ontology/buildOntologyGraph';
import type { Vec3 } from '../../types/ontology';
import {
  computeArcControlPoint,
  cullOverlappingLabels,
  type OntologyCanvasProps,
  type ProjectedLabel,
  resolveCameraPreset,
  resolveLinkColor,
  resolveNodeColor,
} from './canvasShared';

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

interface NodeMeshRecord {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  glowSprite: THREE.Sprite;
  ringMesh?: THREE.Mesh;
  wireMat?: THREE.LineBasicMaterial;
}

interface LinkVisualRecord {
  line: THREE.Line;
  material: THREE.LineBasicMaterial;
  curve: THREE.QuadraticBezierCurve3;
  linkId: string;
  source: string;
  target: string;
}

/** 외부 이미지/CDN 없이 메모리 캔버스로 방사형 발광 스프라이트 텍스처를 절차 생성한다. */
function createGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.32, 'rgba(255,255,255,0.45)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Three.js WebGL 지연 로딩 Palantir Dark Tactical HUD 3D/4D 렌더러.
 * - Object Type별 구별된 3D 지오메트리(정이십면체, 프리즘, 방어 링 팔면체, 글래스 프레임, 궤도 위성)
 * - 3D 곡선 베지어 링크 + 방향성 에너지 파티클 + 충격파 링 + 최단 경로 발광 빔
 * - 카메라 투영 충돌 회피 한글 HUD 오버레이 라벨
 * - webglcontextlost 자동 2.5D 폴백 및 언마운트 완전 dispose()
 */
export default function ThreeOntologyCanvas({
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
  onWebGLFallback,
}: OntologyCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [labels, setLabels] = useState<ProjectedLabel[]>([]);
  const labelsLastUpdateRef = useRef(0);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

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

  const pointerRef = useRef<{
    dragging: boolean;
    panning: boolean;
    moved: boolean;
    lastX: number;
    lastY: number;
  }>({ dragging: false, panning: false, moved: false, lastX: 0, lastY: 0 });

  const stateRef = useRef({
    nodes,
    links,
    frame,
    selectedNodeId,
    hoveredNodeId,
    expandedParentId,
    reducedMotion,
    nodeMap,
    onSelectNode,
    onHoverNode,
    onWebGLFallback,
  });
  stateRef.current = {
    nodes,
    links,
    frame,
    selectedNodeId,
    hoveredNodeId,
    expandedParentId,
    reducedMotion,
    nodeMap,
    onSelectNode,
    onHoverNode,
    onWebGLFallback,
  };

  // 카메라 프리셋 전환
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

  // WebGL 씬 라이프사이클 (노드/링크 토폴로지 변경 시 동적 서브그룹 재구성, 렌더러 유지)
  const sceneBundleRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    glowTex: THREE.CanvasTexture;
    graphGroup: THREE.Group;
    shockwaveGroup: THREE.Group;
    nodeRecords: Map<string, NodeMeshRecord>;
    linkRecords: LinkVisualRecord[];
    hitMeshes: THREE.Object3D[];
    particlePoints: THREE.Points | null;
    particlePositions: Float32Array | null;
    particleColors: Float32Array | null;
    particleLinks: LinkVisualRecord[];
    sharedGeoms: THREE.BufferGeometry[];
    sharedGeomSet: Set<THREE.BufferGeometry>;
  } | null>(null);

  const disposeGroupResources = (
    group: THREE.Group,
    sharedGeomSet?: Set<THREE.BufferGeometry>,
  ) => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
        const geom = obj.geometry;
        const isShared =
          Boolean(geom?.userData?.shared) || (geom ? Boolean(sharedGeomSet?.has(geom)) : false);
        if (geom && !isShared) {
          geom.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && typeof m.dispose === 'function') m.dispose();
        }
      } else if (obj instanceof THREE.Sprite) {
        obj.material.dispose();
      }
    });
    group.clear();
  };

  // WebGL 렌더러·조명·5층 그리드 초기화
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      stateRef.current.onWebGLFallback?.('WebGL 컨텍스트를 초기화할 수 없어 2.5D 엔진으로 전환했습니다.');
      return;
    }

    const width = Math.max(300, host.clientWidth);
    const height = Math.max(340, host.clientHeight);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(width, height);
    renderer.setClearColor(0x050a14, 1);
    renderer.domElement.className = 'ontology-canvas-el';
    renderer.domElement.setAttribute(
      'aria-label',
      'Palantir 3D/4D WebGL 온톨로지 캔버스 — 드래그로 회전, 휠로 줌, 노드 클릭으로 객체 탐색',
    );
    host.insertBefore(renderer.domElement, host.firstChild);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      stateRef.current.onWebGLFallback?.('WebGL 컨텍스트가 유실되어 2.5D 경량 엔진으로 자동 전환했습니다.');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050a14, 0.012);

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 180);

    // 전술 3점 조명
    const ambient = new THREE.AmbientLight(0x94a3b8, 0.95);
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.35);
    keyLight.position.set(16, 22, 18);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rimLight.position.set(-18, -10, -14);
    scene.add(rimLight);

    // 5층 반투명 전술 그리드 평면
    const staticGridGroup = new THREE.Group();
    for (const layer of ONTOLOGY_LAYERS) {
      const planeGeom = new THREE.PlaneGeometry(27.6, 14.4);
      const planeMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(layer.color),
        transparent: true,
        opacity: 0.025,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const planeMesh = new THREE.Mesh(planeGeom, planeMat);
      planeMesh.rotation.x = -Math.PI / 2;
      planeMesh.position.set(0, layer.y, 0.4);
      staticGridGroup.add(planeMesh);

      const edgesGeom = new THREE.EdgesGeometry(planeGeom);
      const edgesMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(layer.color),
        transparent: true,
        opacity: 0.16,
      });
      const border = new THREE.LineSegments(edgesGeom, edgesMat);
      border.rotation.x = -Math.PI / 2;
      border.position.set(0, layer.y, 0.4);
      staticGridGroup.add(border);
    }
    scene.add(staticGridGroup);

    const glowTex = createGlowTexture();
    const graphGroup = new THREE.Group();
    const shockwaveGroup = new THREE.Group();
    scene.add(graphGroup);
    scene.add(shockwaveGroup);

    // 공유 3D 지오메트리 풀
    const stationGeom = new THREE.IcosahedronGeometry(0.68, 0);
    const caseGeom = new THREE.OctahedronGeometry(0.76, 0);
    caseGeom.scale(0.86, 1.24, 0.86);
    const gateGeom = new THREE.OctahedronGeometry(0.74, 0);
    const gateRingGeom = new THREE.TorusGeometry(1.18, 0.06, 10, 32);
    const planeBoxGeom = new THREE.BoxGeometry(2.8, 0.56, 1.8);
    const planeEdgesGeom = new THREE.EdgesGeometry(planeBoxGeom);
    const techGeom = new THREE.SphereGeometry(0.36, 16, 12);
    const shockRingGeom = new THREE.RingGeometry(0.92, 1.0, 36);
    const sharedGeoms: THREE.BufferGeometry[] = [
      stationGeom,
      caseGeom,
      gateGeom,
      gateRingGeom,
      planeBoxGeom,
      planeEdgesGeom,
      techGeom,
      shockRingGeom,
    ];
    for (const g of sharedGeoms) {
      g.userData = { shared: true };
    }

    sceneBundleRef.current = {
      scene,
      camera,
      renderer,
      glowTex,
      graphGroup,
      shockwaveGroup,
      nodeRecords: new Map(),
      linkRecords: [],
      hitMeshes: [],
      particlePoints: null,
      particlePositions: null,
      particleColors: null,
      particleLinks: [],
      sharedGeoms,
      sharedGeomSet: new Set(sharedGeoms),
    };

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const pickNodeId = (clientX: number, clientY: number): string | null => {
      const bundle = sceneBundleRef.current;
      if (!bundle) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(bundle.hitMeshes, false);
      const first = hits[0];
      return first && typeof first.object.userData.nodeId === 'string'
        ? first.object.userData.nodeId
        : null;
    };

    const onPointerDown = (e: PointerEvent) => {
      renderer.domElement.setPointerCapture(e.pointerId);
      pointerRef.current = {
        dragging: true,
        panning: e.button === 2 || e.shiftKey,
        moved: false,
        lastX: e.clientX,
        lastY: e.clientY,
      };
    };

    const onPointerMove = (e: PointerEvent) => {
      const ps = pointerRef.current;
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
          orbit.goalYaw -= dx * 0.007;
          orbit.goalPitch = Math.max(-1.15, Math.min(1.25, orbit.goalPitch + dy * 0.0065));
        }
        return;
      }
      const hit = pickNodeId(e.clientX, e.clientY);
      if (hit !== stateRef.current.hoveredNodeId) {
        stateRef.current.onHoverNode(hit);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const ps = pointerRef.current;
      ps.dragging = false;
      if (!ps.moved) {
        const hit = pickNodeId(e.clientX, e.clientY);
        if (hit) stateRef.current.onSelectNode(hit);
      }
    };

    const onPointerCancelOrLeave = () => {
      pointerRef.current.dragging = false;
      pointerRef.current.panning = false;
      pointerRef.current.moved = false;
      if (stateRef.current.hoveredNodeId !== null) {
        stateRef.current.onHoverNode(null);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbitRef.current.goalDistance = Math.max(
        8.5,
        Math.min(54, orbitRef.current.goalDistance + e.deltaY * 0.022),
      );
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerCancelOrLeave);
    renderer.domElement.addEventListener('pointercancel', onPointerCancelOrLeave);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const resize = () => {
      const w = Math.max(280, host.clientWidth);
      const h = Math.max(320, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(host);

    const tmpVec = new THREE.Vector3();
    const tmpCol = new THREE.Color();
    const shockMeshes: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(shockRingGeom, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      shockwaveGroup.add(mesh);
      shockMeshes.push(mesh);
    }

    let rafId = 0;
    const startTime = performance.now();

    const animate = (now: number) => {
      const cur = stateRef.current;
      const bundle = sceneBundleRef.current;
      if (!bundle) return;

      const elapsed = cur.reducedMotion ? 0 : (now - startTime) * 0.001;
      const orbit = orbitRef.current;
      const damp = cur.reducedMotion ? 1 : 0.12;
      orbit.yaw += (orbit.goalYaw - orbit.yaw) * damp;
      orbit.pitch += (orbit.goalPitch - orbit.pitch) * damp;
      orbit.distance += (orbit.goalDistance - orbit.distance) * damp;
      orbit.target.x += (orbit.goalTarget.x - orbit.target.x) * damp;
      orbit.target.y += (orbit.goalTarget.y - orbit.target.y) * damp;
      orbit.target.z += (orbit.goalTarget.z - orbit.target.z) * damp;

      const cosP = Math.cos(orbit.pitch);
      camera.position.set(
        orbit.target.x + Math.sin(orbit.yaw) * cosP * orbit.distance,
        orbit.target.y + Math.sin(orbit.pitch) * orbit.distance,
        orbit.target.z + Math.cos(orbit.yaw) * cosP * orbit.distance,
      );
      camera.lookAt(orbit.target.x, orbit.target.y, orbit.target.z);

      // 노드 시각 상태 갱신
      for (const node of cur.nodes) {
        const rec = bundle.nodeRecords.get(node.id);
        if (!rec) continue;
        const status = cur.frame.nodeStatus.get(node.id) ?? 'normal';
        const isSelected = node.id === cur.selectedNodeId;
        const isHovered = node.id === cur.hoveredNodeId;
        const hex = resolveNodeColor(node, status);
        tmpCol.set(hex);

        rec.coreMat.color.copy(tmpCol);
        rec.coreMat.emissive.copy(tmpCol);
        rec.coreMat.emissiveIntensity =
          status === 'inactive'
            ? 0.08
            : isSelected
              ? 0.95
              : status === 'origin' || status === 'blocked' || status === 'path'
                ? 0.85
                : status === 'impacted' || status === 'highlighted'
                  ? 0.6
                  : 0.35;
        rec.coreMat.opacity = status === 'inactive' ? 0.18 : node.type === 'plane' ? 0.34 : 0.92;

        if (rec.wireMat) {
          rec.wireMat.color.copy(tmpCol);
          rec.wireMat.opacity = status === 'inactive' ? 0.18 : isSelected ? 1 : 0.85;
        }

        const pulseScale =
          isSelected
            ? 1.28 + Math.sin(elapsed * 4) * 0.05
            : isHovered
              ? 1.18
              : status === 'origin' || status === 'blocked'
                ? 1.2 + Math.sin(elapsed * 5) * 0.08
                : status === 'path'
                  ? 1.16
                  : 1.0;
        rec.group.scale.setScalar(pulseScale);

        if (rec.ringMesh) {
          rec.ringMesh.rotation.z = elapsed * 0.8;
          rec.ringMesh.rotation.x = Math.PI * 0.36 + Math.sin(elapsed * 0.6) * 0.12;
          const rMat = rec.ringMesh.material as THREE.MeshBasicMaterial;
          rMat.color.copy(tmpCol);
          rMat.opacity = status === 'inactive' ? 0.12 : status === 'blocked' ? 0.95 : 0.65;
        }

        const spMat = rec.glowSprite.material as THREE.SpriteMaterial;
        spMat.color.copy(tmpCol);
        spMat.opacity =
          status === 'inactive'
            ? 0.05
            : isSelected || status === 'origin' || status === 'blocked' || status === 'path'
              ? 0.85
              : 0.45;
      }

      // 링크 상태 및 에너지 파티클 위치 갱신
      const pPos = bundle.particlePositions;
      const pCol = bundle.particleColors;
      for (let i = 0; i < bundle.linkRecords.length; i++) {
        const lr = bundle.linkRecords[i]!;
        const status = cur.frame.linkStatus.get(lr.linkId) ?? 'normal';
        const linkObj = cur.links[i];
        const hex = linkObj ? resolveLinkColor(linkObj, status) : '#60a5fa';
        tmpCol.set(hex);
        const touchesSelection =
          cur.selectedNodeId !== null &&
          (lr.source === cur.selectedNodeId || lr.target === cur.selectedNodeId);

        lr.material.color.copy(tmpCol);
        lr.material.opacity =
          status === 'inactive'
            ? 0.05
            : status === 'path'
              ? 0.98
              : status === 'impacted' || status === 'blocked'
                ? 0.86
                : status === 'recovered' || status === 'highlighted' || touchesSelection
                  ? 0.72
                  : 0.24;

        if (pPos && pCol && i * 3 + 2 < pPos.length) {
          const activeParticle =
            status !== 'inactive' &&
            (status === 'path' ||
              status === 'impacted' ||
              status === 'blocked' ||
              status === 'highlighted' ||
              status === 'recovered' ||
              touchesSelection);
          if (activeParticle) {
            const speed = status === 'path' ? 0.65 : status === 'impacted' ? 0.55 : 0.32;
            const u = (elapsed * speed + ((i * 0.19) % 1)) % 1;
            lr.curve.getPoint(u, tmpVec);
            pPos[i * 3] = tmpVec.x;
            pPos[i * 3 + 1] = tmpVec.y;
            pPos[i * 3 + 2] = tmpVec.z;
            pCol[i * 3] = tmpCol.r;
            pCol[i * 3 + 1] = tmpCol.g;
            pCol[i * 3 + 2] = tmpCol.b;
          } else {
            pPos[i * 3] = 0;
            pPos[i * 3 + 1] = -9999;
            pPos[i * 3 + 2] = 0;
          }
        }
      }
      if (bundle.particlePoints) {
        const geom = bundle.particlePoints.geometry;
        const posAttr = geom.getAttribute('position') as THREE.BufferAttribute | undefined;
        const colAttr = geom.getAttribute('color') as THREE.BufferAttribute | undefined;
        if (posAttr) posAttr.needsUpdate = true;
        if (colAttr) colAttr.needsUpdate = true;
      }

      // 3D 충격파 링 애니메이션
      for (let i = 0; i < shockMeshes.length; i++) {
        const mesh = shockMeshes[i]!;
        const sw = cur.frame.shockwaveOrigins[i];
        const node = sw ? cur.nodeMap.get(sw.nodeId) : undefined;
        if (!sw || !node) {
          mesh.visible = false;
          continue;
        }
        mesh.visible = true;
        mesh.position.set(node.position.x, node.position.y, node.position.z);
        const pulse = cur.reducedMotion ? 0.65 : (elapsed * 0.85 + i * 0.25) % 1;
        const scale = Math.max(1.2, sw.radius * (0.4 + pulse * 0.6));
        mesh.scale.setScalar(scale);
        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.color.set(sw.color);
        mat.opacity = Math.max(0.12, 0.78 * (1 - pulse * 0.75));
      }

      renderer.render(scene, camera);

      // 3D 투영 충돌 회피 한글 오버레이 라벨 갱신 (~20Hz 스로틀로 부드럽고 낮은 CPU 유지)
      if (now - labelsLastUpdateRef.current > 48) {
        labelsLastUpdateRef.current = now;
        const w = host.clientWidth;
        const h = host.clientHeight;
        const candidates: ProjectedLabel[] = [];
        for (const node of cur.nodes) {
          const status = cur.frame.nodeStatus.get(node.id) ?? 'normal';
          const isSelected = node.id === cur.selectedNodeId;
          const isHovered = node.id === cur.hoveredNodeId;
          if (status === 'inactive' && !isSelected && !isHovered) continue;

          tmpVec.set(node.position.x, node.position.y + 0.95, node.position.z);
          tmpVec.project(camera);
          if (tmpVec.z > 1 || tmpVec.z < -1) continue;

          const sx = (tmpVec.x * 0.5 + 0.5) * w;
          const sy = (-tmpVec.y * 0.5 + 0.5) * h;

          let priority = (1 - tmpVec.z) * 120;
          if (isSelected) priority += 1000;
          if (isHovered) priority += 800;
          if (status === 'origin' || status === 'blocked' || status === 'path') priority += 520;
          if (status === 'impacted' || status === 'recovered') priority += 300;
          if (node.isLandmark) priority += 160;
          if (node.type === 'plane' || node.type === 'safety_gate') priority += 180;
          if (node.type === 'technology') priority -= 50;

          candidates.push({
            id: node.id,
            text: node.shortLabel,
            x: sx,
            y: sy,
            color: resolveNodeColor(node, status),
            status,
            isSelected,
            isHovered,
            type: node.type,
            priority,
          });
        }
        setLabels(cullOverlappingLabels(candidates, w, h, w < 520 ? 14 : 26));
      }

      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerCancelOrLeave);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancelOrLeave);
      renderer.domElement.removeEventListener('wheel', onWheel);

      const sharedSet = sceneBundleRef.current?.sharedGeomSet;
      disposeGroupResources(graphGroup, sharedSet);
      disposeGroupResources(shockwaveGroup, sharedSet);
      disposeGroupResources(staticGridGroup);
      for (const g of sceneBundleRef.current?.sharedGeoms ?? []) {
        g.dispose();
      }
      glowTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      sceneBundleRef.current = null;
    };
  }, []);

  // 노드/링크/위성 구조가 바뀔 때만 3D 그래프 메시 재구축
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (!bundle) return;

    disposeGroupResources(bundle.graphGroup, bundle.sharedGeomSet);
    bundle.nodeRecords.clear();
    bundle.linkRecords = [];
    bundle.hitMeshes = [];

    const [stationGeom, caseGeom, gateGeom, gateRingGeom, planeBoxGeom, planeEdgesGeom, techGeom] =
      bundle.sharedGeoms;

    // 1. 위성 궤도 링
    if (expandedParentId) {
      const parent = nodeMap.get(expandedParentId);
      if (parent) {
        for (const radius of [2.35, 3.55]) {
          const orbitRingGeom = new THREE.TorusGeometry(radius, 0.025, 8, 64);
          const orbitRingMat = new THREE.MeshBasicMaterial({
            color: 0xa78bfa,
            transparent: true,
            opacity: 0.34,
          });
          const orbitMesh = new THREE.Mesh(orbitRingGeom, orbitRingMat);
          orbitMesh.rotation.x = Math.PI / 2;
          orbitMesh.position.set(parent.position.x, parent.position.y, parent.position.z);
          bundle.graphGroup.add(orbitMesh);
        }
      }
    }

    // 2. Object Type별 3D 메시 생성
    for (const node of nodes) {
      const group = new THREE.Group();
      group.position.set(node.position.x, node.position.y, node.position.z);

      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.4,
        roughness: 0.25,
        metalness: 0.35,
        transparent: true,
        opacity: node.type === 'plane' ? 0.34 : 0.92,
      });

      const geom =
        node.type === 'plane'
          ? planeBoxGeom!
          : node.type === 'safety_gate'
            ? gateGeom!
            : node.type === 'case_area'
              ? caseGeom!
              : node.type === 'technology'
                ? techGeom!
                : stationGeom!;

      const hitMesh = new THREE.Mesh(geom, coreMat);
      hitMesh.userData = { nodeId: node.id };
      group.add(hitMesh);
      bundle.hitMeshes.push(hitMesh);

      let ringMesh: THREE.Mesh | undefined;
      let wireMat: THREE.LineBasicMaterial | undefined;

      if (node.type === 'safety_gate') {
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.72,
        });
        ringMesh = new THREE.Mesh(gateRingGeom!, ringMat);
        group.add(ringMesh);
      } else if (node.type === 'plane') {
        wireMat = new THREE.LineBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.85,
        });
        const wireframe = new THREE.LineSegments(planeEdgesGeom!, wireMat);
        group.add(wireframe);
      }

      const spriteMat = new THREE.SpriteMaterial({
        map: bundle.glowTex,
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const glowSprite = new THREE.Sprite(spriteMat);
      const spScale = node.type === 'plane' ? 3.8 : node.type === 'technology' ? 1.5 : 2.8;
      glowSprite.scale.set(spScale, spScale, 1);
      group.add(glowSprite);

      bundle.graphGroup.add(group);
      bundle.nodeRecords.set(node.id, {
        group,
        hitMesh,
        coreMat,
        glowSprite,
        ringMesh,
        wireMat,
      });
    }

    // 3. 3D 곡선 베지어 링크 + 파티클 포인트 버퍼
    const linkRecords: LinkVisualRecord[] = [];
    for (const link of links) {
      const src = nodeMap.get(link.source);
      const dst = nodeMap.get(link.target);
      if (!src || !dst) continue;
      const ctrl = computeArcControlPoint(src.position, dst.position);
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(src.position.x, src.position.y, src.position.z),
        new THREE.Vector3(ctrl.x, ctrl.y, ctrl.z),
        new THREE.Vector3(dst.position.x, dst.position.y, dst.position.z),
      );
      const points = curve.getPoints(20);
      const geom = new THREE.BufferGeometry().setFromPoints(points);
      const material = new THREE.LineBasicMaterial({
        color: 0x60a5fa,
        transparent: true,
        opacity: 0.25,
      });
      const line = new THREE.Line(geom, material);
      bundle.graphGroup.add(line);
      linkRecords.push({
        line,
        material,
        curve,
        linkId: link.id,
        source: link.source,
        target: link.target,
      });
    }
    bundle.linkRecords = linkRecords;

    const pCount = Math.max(1, linkRecords.length);
    const pPositions = new Float32Array(pCount * 3);
    const pColors = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      pPositions[i * 3 + 1] = -9999;
    }
    const pGeom = new THREE.BufferGeometry();
    pGeom.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    pGeom.setAttribute('color', new THREE.BufferAttribute(pColors, 3));
    const pMat = new THREE.PointsMaterial({
      size: 0.58,
      map: bundle.glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particlePoints = new THREE.Points(pGeom, pMat);
    bundle.graphGroup.add(particlePoints);

    bundle.particlePoints = particlePoints;
    bundle.particlePositions = pPositions;
    bundle.particleColors = pColors;
    bundle.particleLinks = linkRecords;
  }, [nodes, links, expandedParentId, nodeMap]);

  return (
    <div
      ref={hostRef}
      className="ontology-canvas-host"
      data-renderer="webgl"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 3D 카메라 투영 한글 HUD 오버레이 라벨 (충돌 회피 적용) */}
      <div className="ontology-hud-labels" aria-hidden="true">
        {labels.map((lbl) => (
          <button
            key={lbl.id}
            type="button"
            tabIndex={-1}
            className={`ontology-hud-label${lbl.isSelected ? ' selected' : ''}${
              lbl.status === 'blocked'
                ? ' blocked'
                : lbl.status === 'origin' || lbl.status === 'impacted'
                  ? ' impacted'
                  : lbl.status === 'path'
                    ? ' path'
                    : ''
            }`}
            style={{
              transform: `translate3d(${Math.round(lbl.x)}px, ${Math.round(lbl.y)}px, 0) translate(-50%, -100%)`,
            }}
            onClick={() => onSelectNode(lbl.id)}
          >
            <span className="ontology-hud-label-dot" style={{ background: lbl.color }} />
            <span>{lbl.text}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
