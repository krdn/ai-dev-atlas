import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  LIFECYCLE_AXIS_TICKS,
  ONTOLOGY_LAYERS,
} from '../../data/ontology/buildOntologyGraph';
import type { LinkVisibilityTier, OntologyLink, Vec3 } from '../../types/ontology';
import {
  computeExplodedY,
  computeLinkVisibilityTier,
  getLinkRelationBadgeLabel,
} from '../../utils/ontologyGraph';
import {
  computeArcControlPoint,
  computeOrbitDragDelta,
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
import {
  buildCompositeNodeModel,
  type BuiltNodeModel,
  createSharedNodeGeometryPool,
  DECK_FLOOR_OFFSET,
} from './nodeModels';
import {
  createFiberOpticTubeShaderMaterial,
  createGlassDeckShaderMaterial,
  createShockwaveRingShaderMaterial,
} from './shaders';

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

interface LinkVisualRecord {
  linkId: string;
  link: OntologyLink;
  line: Line2;
  geometry: LineGeometry;
  material: LineMaterial;
  curve: THREE.QuadraticBezierCurve3;
  positionsBuf: Float32Array;
  pulseMesh: THREE.Mesh;
  pulseMat: THREE.MeshBasicMaterial;
  phaseOffset: number;
  midpoint: THREE.Vector3;
}

interface ActiveTubeRecord {
  linkId: string;
  radius: number;
  tubeMesh: THREE.Mesh;
  tubeGeom: THREE.TubeGeometry;
  tubeMat: THREE.ShaderMaterial;
  arrowMesh: THREE.Mesh;
  arrowMat: THREE.MeshBasicMaterial;
}

interface ShockwaveSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
}

const DECK_WIDTH = 29.0;
const DECK_DEPTH = 16.4;
const LINK_SEGMENTS = 22;
const ACTIVE_TUBE_SEGMENTS = 26;
const ACTIVE_TUBE_RADIAL_SEGMENTS = 8;
const NODE_LABEL_POOL_SIZE = 28;
const RELATION_BADGE_POOL_SIZE = 12;
const CALLOUT_PIN_POOL_SIZE = 8;
const SHOCKWAVE_POOL_SIZE = 8;
const PERSP_FOV = 40;
const HALF_FOV_TAN = Math.tan(THREE.MathUtils.degToRad(PERSP_FOV) * 0.5);

// 활성 광섬유 TubeGeometry 인플레이스 버텍스 갱신용 사전 계산 단면 삼각 테이블
const TUBE_RING_COS = new Float32Array(ACTIVE_TUBE_RADIAL_SEGMENTS + 1);
const TUBE_RING_SIN = new Float32Array(ACTIVE_TUBE_RADIAL_SEGMENTS + 1);
for (let j = 0; j <= ACTIVE_TUBE_RADIAL_SEGMENTS; j++) {
  const angle = (j / ACTIVE_TUBE_RADIAL_SEGMENTS) * Math.PI * 2;
  TUBE_RING_COS[j] = -Math.cos(angle);
  TUBE_RING_SIN[j] = Math.sin(angle);
}

/** DOM 풀 엘리먼트에 텍스트·색상·위치를 React setState 없이 직접 반영한다. */
function applyDirectTransform(el: HTMLDivElement, x: number, y: number) {
  el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
}

/**
 * Three.js WebGL Palantir-grade 3D/4D 정밀 시네마틱 렌더러.
 * - 5층 반투명 유리 데크(GLSL 좌표 격자·발광 림) + X축 생애주기 레일 + 수직 광선 테더·접지 링
 * - 원근(Perspective) ↔ 직교(Orthographic CAD) 카메라 전환 + 층간 분해(Exploded View 1.0x~2.2x)
 * - PMREM 스튜디오 환경광(RoomEnvironment) + ACESFilmicToneMapping + 선택적 UnrealBloomPass
 * - 3단계 Focus+Context: Line2 핵심 척추 + 활성 GLSL TubeGeometry 광섬유 + 3D 방향 원뿔 + 한글 관계 뱃지
 * - 4D 3D 앵커 단계 콜아웃 핀 + 하드 게이트 GLSL 육각 방어막 쉴드 돔 + 충격파 링
 * - 0건/프레임 할당 지향 + 20Hz/60Hz React setState 완전 제거(직접 DOM ref 투영) + 완전 dispose()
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
  cameraMode,
  explodeFactor,
  qualityMode,
  showAllLinks,
  hasActivePath,
  hasActiveBlast,
  reducedMotion,
  canvasAriaLabel,
  canvasDescribedBy,
  onSelectNode,
  onClearSelection,
  onHoverNode,
  onWebGLFallback,
}: OntologyCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  // React setState 없이 60fps 직접 DOM 투영을 위한 풀링된 오버레이 ref들
  const deckLabelRefs = useRef<Array<HTMLDivElement | null>>([]);
  const axisLabelRefs = useRef<Array<HTMLDivElement | null>>([]);
  const nodeLabelRefs = useRef<Array<HTMLDivElement | null>>([]);
  const relationBadgeRefs = useRef<Array<HTMLDivElement | null>>([]);
  const calloutPinRefs = useRef<Array<HTMLDivElement | null>>([]);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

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
    cameraMode,
    explodeFactor,
    qualityMode,
    showAllLinks,
    hasActivePath,
    hasActiveBlast,
    reducedMotion,
    nodeMap,
    onSelectNode,
    onClearSelection,
    onHoverNode,
    onWebGLFallback,
  });

  useEffect(() => {
    stateRef.current = {
      nodes,
      links,
      frame,
      selectedNodeId,
      hoveredNodeId,
      expandedParentId,
      cameraMode,
      explodeFactor,
      qualityMode,
      showAllLinks,
      hasActivePath,
      hasActiveBlast,
      reducedMotion,
      nodeMap,
      onSelectNode,
      onClearSelection,
      onHoverNode,
      onWebGLFallback,
    };
  }, [
    nodes,
    links,
    frame,
    selectedNodeId,
    hoveredNodeId,
    expandedParentId,
    cameraMode,
    explodeFactor,
    qualityMode,
    showAllLinks,
    hasActivePath,
    hasActiveBlast,
    reducedMotion,
    nodeMap,
    onSelectNode,
    onClearSelection,
    onHoverNode,
    onWebGLFallback,
  ]);

  // 카메라 프리셋 전환 (층간 분해 배율 반영)
  useEffect(() => {
    const selectedNode = selectedNodeId ? nodeMap.get(selectedNodeId) : undefined;
    const preset = resolveCameraPreset(cameraPreset, selectedNode, explodeFactor);
    orbitRef.current.goalYaw = preset.yaw;
    orbitRef.current.goalPitch = preset.pitch;
    orbitRef.current.goalDistance = preset.distance;
    orbitRef.current.goalTarget = { ...preset.target };
  }, [cameraPreset, cameraRequestNonce, selectedNodeId, nodeMap, explodeFactor]);

  // 노드/링크 컬렉션 변경 시 씬 그래프 재동기화 트리거
  const graphSignature = useMemo(
    () =>
      `${nodes.map((n) => n.id).join(',')}::${links.map((l) => l.id).join(',')}::${expandedParentId ?? ''}`,
    [nodes, links, expandedParentId],
  );
  const rebuildGraphFnRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    rebuildGraphFnRef.current?.();
  }, [graphSignature]);

  // Three.js WebGL 씬·PMREM·Bloom·5층 데크·생애주기 레일·오빗 루프 초기화
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      stateRef.current.onWebGLFallback?.(
        'WebGL 컨텍스트를 생성할 수 없어 2.5D 경량 투영 엔진으로 전환했습니다.',
      );
      return;
    }

    const initW = Math.max(300, host.clientWidth || 720);
    const initH = Math.max(300, host.clientHeight || 520);
    const initAspect = initW / initH;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initW, initH);
    renderer.setClearColor('#050a14', 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.className = 'ontology-canvas-el';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.insertBefore(renderer.domElement, host.firstChild);

    const scene = new THREE.Scene();
    // 표준 직결(WebGLRenderer)과 Bloom(EffectComposer + OutputPass) 간 배경 색공간·톤 일관성 유지
    scene.background = new THREE.Color('#050a14');
    scene.fog = new THREE.FogExp2('#050a14', 0.0085);

    // PMREM 스튜디오 환경 반사 맵 생성 (유리·메탈릭 PBR 입체감)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    // 원근 3D + 직교 CAD 이중 카메라 (오빗 타깃·각도·배율 완벽 동기화)
    const perspCamera = new THREE.PerspectiveCamera(PERSP_FOV, initAspect, 0.1, 240);
    const initHalfH = orbitRef.current.distance * HALF_FOV_TAN;
    const orthoCamera = new THREE.OrthographicCamera(
      -initHalfH * initAspect,
      initHalfH * initAspect,
      initHalfH,
      -initHalfH,
      -120,
      240,
    );

    // 선택적 UnrealBloomPass 후처리 파이프라인
    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, perspCamera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(initW, initH),
      0.48,
      0.42,
      0.76,
    );
    const outputPass = new OutputPass();
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);

    // 스튜디오 3점 조명 (키 라이트 + 쿨 림 라이트 + 반구 채움광)
    const hemiLight = new THREE.HemisphereLight('#93c5fd', '#0b1426', 0.58);
    scene.add(hemiLight);
    const keyLight = new THREE.DirectionalLight('#e0f2fe', 1.55);
    keyLight.position.set(16, 26, 18);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight('#818cf8', 0.92);
    rimLight.position.set(-18, 12, -16);
    scene.add(rimLight);

    // 5층 반투명 유리 아키텍처 데크 (GLSL 좌표 격자·발광 림 + 베벨 외곽선)
    const deckGroup = new THREE.Group();
    scene.add(deckGroup);
    const deckPlaneGeom = new THREE.PlaneGeometry(DECK_WIDTH, DECK_DEPTH);
    const deckSlabGeom = new THREE.BoxGeometry(DECK_WIDTH, 0.1, DECK_DEPTH);
    const deckEdgeGeom = new THREE.EdgesGeometry(deckSlabGeom);
    const ownedStaticMaterials: THREE.Material[] = [];
    const ownedStaticGeometries: THREE.BufferGeometry[] = [
      deckPlaneGeom,
      deckSlabGeom,
      deckEdgeGeom,
    ];

    const deckRecords: Array<{
      layer: (typeof ONTOLOGY_LAYERS)[number];
      group: THREE.Group;
      shaderMat: THREE.ShaderMaterial;
    }> = [];

    for (const layer of ONTOLOGY_LAYERS) {
      const g = new THREE.Group();
      const shaderMat = createGlassDeckShaderMaterial(layer.color, DECK_WIDTH, DECK_DEPTH);
      ownedStaticMaterials.push(shaderMat);

      const deckMesh = new THREE.Mesh(deckPlaneGeom, shaderMat);
      deckMesh.rotation.x = -Math.PI / 2;
      g.add(deckMesh);

      const borderMat = new THREE.LineBasicMaterial({
        color: layer.color,
        transparent: true,
        opacity: 0.48,
      });
      ownedStaticMaterials.push(borderMat);
      const borderLines = new THREE.LineSegments(deckEdgeGeom, borderMat);
      borderLines.position.y = -0.05;
      g.add(borderLines);

      g.position.y = computeExplodedY(layer.y, explodeAnimRef.current) + DECK_FLOOR_OFFSET;
      deckGroup.add(g);
      deckRecords.push({ layer, group: g, shaderMat });
    }

    // 최하단 앞쪽 X축 생애주기 진행 레일 (시작 → 설계 → 구현 → 테스트 → 배포 → 운영)
    const axisGroup = new THREE.Group();
    scene.add(axisGroup);

    const axisRailGeom = new LineGeometry();
    axisRailGeom.setPositions([-13.4, 0, 8.85, 13.4, 0, 8.85]);
    const axisRailMat = new LineMaterial({
      color: 0x38bdf8,
      linewidth: 2.6,
      transparent: true,
      opacity: 0.85,
      resolution: new THREE.Vector2(initW, initH),
    });
    const axisRailLine = new Line2(axisRailGeom, axisRailMat);
    axisGroup.add(axisRailLine);

    const axisArrowGeom = new THREE.ConeGeometry(0.24, 0.72, 10);
    const axisArrowMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const axisArrow = new THREE.Mesh(axisArrowGeom, axisArrowMat);
    axisArrow.rotation.z = -Math.PI / 2;
    axisArrow.position.set(13.75, 0, 8.85);
    axisGroup.add(axisArrow);

    const axisTickGeom = new THREE.BoxGeometry(0.08, 0.24, 0.44);
    const axisTickMat = new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.9,
    });
    for (const tick of LIFECYCLE_AXIS_TICKS) {
      const m = new THREE.Mesh(axisTickGeom, axisTickMat);
      m.position.set(tick.x, 0.04, 8.85);
      axisGroup.add(m);
    }
    ownedStaticGeometries.push(axisRailGeom, axisArrowGeom, axisTickGeom);
    ownedStaticMaterials.push(axisRailMat, axisArrowMat, axisTickMat);
    axisGroup.position.y = computeExplodedY(-6.4, explodeAnimRef.current) + DECK_FLOOR_OFFSET + 0.04;

    // 씬 동적 그룹들
    const nodeGroup = new THREE.Group();
    const linkGroup = new THREE.Group();
    const activeTubeGroup = new THREE.Group();
    const orbitHelperGroup = new THREE.Group();
    const shockwaveGroup = new THREE.Group();
    scene.add(orbitHelperGroup, linkGroup, activeTubeGroup, shockwaveGroup, nodeGroup);

    // 공유 지오메트리 풀 + 공용 화살촉/펄스/충격파 지오메트리
    const nodeGeomPool = createSharedNodeGeometryPool();
    const sharedArrowGeom = new THREE.ConeGeometry(0.145, 0.42, 10);
    const sharedPulseGeom = new THREE.SphereGeometry(0.085, 8, 8);
    const sharedShockPlaneGeom = new THREE.PlaneGeometry(2.0, 2.0);
    ownedStaticGeometries.push(sharedArrowGeom, sharedPulseGeom, sharedShockPlaneGeom);

    // 충격파 링 풀 (사전 할당)
    const shockwavePool: ShockwaveSlot[] = [];
    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      const mat = createShockwaveRingShaderMaterial('#f43f5e');
      const mesh = new THREE.Mesh(sharedShockPlaneGeom, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      shockwaveGroup.add(mesh);
      shockwavePool.push({ mesh, mat });
    }

    // 동적 맵 (링크 ID 기반 안전 참조)
    const nodeModels = new Map<string, BuiltNodeModel>();
    const linkRecordsById = new Map<string, LinkVisualRecord>();
    const activeTubeRecords = new Map<string, ActiveTubeRecord>();
    const hitMeshes: THREE.Mesh[] = [];
    const orbitHelperMeshes: Array<{ mesh: THREE.Mesh; geom: THREE.BufferGeometry; mat: THREE.Material }> = [];

    let viewportW = initW;
    let viewportH = initH;
    let lastAppliedExplode = explodeAnimRef.current;
    let lastActiveTubeSig = '';

    // 프레임당 할당 0건을 위한 사전 할당 스크래치 객체
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const scratchVecA = new THREE.Vector3();
    const scratchVecB = new THREE.Vector3();
    const scratchCtrl = new THREE.Vector3();
    const scratchPt = new THREE.Vector3();
    const scratchTan = new THREE.Vector3();
    const scratchUp = new THREE.Vector3(0, 1, 0);
    const scratchColor = new THREE.Color();
    const scratchDimColor = new THREE.Color('#334155');
    const scratchCamPos = new THREE.Vector3();
    const scratchRight = new THREE.Vector3();
    const scratchForward = new THREE.Vector3();
    const scratchCamUp = new THREE.Vector3();
    const scratchTubeP = new THREE.Vector3();
    const scratchTubeT = new THREE.Vector3();
    const scratchTubeN = new THREE.Vector3();
    const scratchTubeB = new THREE.Vector3();
    const scratchTubeRef = new THREE.Vector3();
    const activeIdScratchSet = new Set<string>();

    const clearActiveTubes = () => {
      for (const rec of activeTubeRecords.values()) {
        activeTubeGroup.remove(rec.tubeMesh);
        activeTubeGroup.remove(rec.arrowMesh);
        rec.tubeGeom.dispose();
        rec.tubeMat.dispose();
        rec.arrowMat.dispose();
      }
      activeTubeRecords.clear();
      lastActiveTubeSig = '';
    };

    const clearOrbitHelpers = () => {
      for (const item of orbitHelperMeshes) {
        orbitHelperGroup.remove(item.mesh);
        item.geom.dispose();
        item.mat.dispose();
      }
      orbitHelperMeshes.length = 0;
    };

    const clearDynamicGraph = () => {
      clearActiveTubes();
      clearOrbitHelpers();

      for (const model of nodeModels.values()) {
        nodeGroup.remove(model.group);
        for (const m of model.ownedMaterials) {
          m.dispose();
        }
      }
      nodeModels.clear();
      hitMeshes.length = 0;

      for (const rec of linkRecordsById.values()) {
        linkGroup.remove(rec.line);
        linkGroup.remove(rec.pulseMesh);
        rec.geometry.dispose();
        rec.material.dispose();
        rec.pulseMat.dispose();
      }
      linkRecordsById.clear();
    };

    /** 현재 explodeFactor 기준으로 단일 링크의 곡선과 LineGeometry 인터리브 버퍼를 재할당 없이 인플레이스 갱신한다. */
    const updateLinkCurvePositions = (
      rec: LinkVisualRecord,
      explode: number,
    ) => {
      const cur = stateRef.current;
      const srcNode = cur.nodeMap.get(rec.link.source);
      const dstNode = cur.nodeMap.get(rec.link.target);
      if (!srcNode || !dstNode) return;

      const srcY = computeExplodedY(srcNode.position.y, explode);
      const dstY = computeExplodedY(dstNode.position.y, explode);
      const ctrl = computeArcControlPoint(
        { x: srcNode.position.x, y: srcY, z: srcNode.position.z },
        { x: dstNode.position.x, y: dstY, z: dstNode.position.z },
      );

      rec.curve.v0.set(srcNode.position.x, srcY, srcNode.position.z);
      rec.curve.v1.set(ctrl.x, ctrl.y, ctrl.z);
      rec.curve.v2.set(dstNode.position.x, dstY, dstNode.position.z);

      const buf = rec.positionsBuf;
      for (let i = 0; i <= LINK_SEGMENTS; i++) {
        const u = i / LINK_SEGMENTS;
        rec.curve.getPoint(u, scratchPt);
        const idx = i * 3;
        buf[idx] = scratchPt.x;
        buf[idx + 1] = scratchPt.y;
        buf[idx + 2] = scratchPt.z;
      }

      // 최초 1회 이후에는 LineGeometry.setPositions() 내부 Float32Array 재할당 대신 instanceStart 버퍼를 직접 덮어쓴다
      const instanceStart = rec.geometry.attributes
        .instanceStart as THREE.InterleavedBufferAttribute | undefined;
      if (instanceStart && instanceStart.data.array.length === LINK_SEGMENTS * 6) {
        const pairBuf = instanceStart.data.array as Float32Array;
        for (let i = 0; i < LINK_SEGMENTS; i++) {
          const srcIdx = i * 3;
          const dstIdx = i * 6;
          pairBuf[dstIdx] = buf[srcIdx]!;
          pairBuf[dstIdx + 1] = buf[srcIdx + 1]!;
          pairBuf[dstIdx + 2] = buf[srcIdx + 2]!;
          pairBuf[dstIdx + 3] = buf[srcIdx + 3]!;
          pairBuf[dstIdx + 4] = buf[srcIdx + 4]!;
          pairBuf[dstIdx + 5] = buf[srcIdx + 5]!;
        }
        instanceStart.data.needsUpdate = true;
      } else {
        rec.geometry.setPositions(buf);
      }

      rec.curve.getPoint(0.5, rec.midpoint);
    };

    const rebuildGraph = () => {
      clearDynamicGraph();
      const cur = stateRef.current;
      const explode = explodeAnimRef.current;

      // 1. 노드 복합 3D 모듈 생성
      for (const node of cur.nodes) {
        const status = cur.frame.nodeStatus.get(node.id) ?? 'normal';
        const colorHex = resolveNodeColor(node, status);
        const model = buildCompositeNodeModel(node, colorHex, nodeGeomPool);
        model.group.position.set(
          node.position.x,
          computeExplodedY(node.position.y, explode),
          node.position.z,
        );
        nodeGroup.add(model.group);
        nodeModels.set(node.id, model);
        hitMeshes.push(model.hitMesh);
      }

      // 2. 위성 확장 부모 노드 주변 정밀 이중 궤도 링 생성
      if (cur.expandedParentId) {
        const parentNode = cur.nodeMap.get(cur.expandedParentId);
        if (parentNode) {
          const parentY = computeExplodedY(parentNode.position.y, explode);
          for (const radius of [2.35, 3.55]) {
            const geom = new THREE.TorusGeometry(radius, 0.02, 8, 56);
            const mat = new THREE.MeshBasicMaterial({
              color: '#a78bfa',
              transparent: true,
              opacity: 0.42,
              depthWrite: false,
            });
            const ring = new THREE.Mesh(geom, mat);
            ring.rotation.x = Math.PI / 2;
            ring.position.set(parentNode.position.x, parentY, parentNode.position.z);
            orbitHelperGroup.add(ring);
            orbitHelperMeshes.push({ mesh: ring, geom, mat });
          }
        }
      }

      // 3. Line2 광섬유 척추·배경 링크 생성 (링크 ID 기반 안전 맵)
      let linkIdx = 0;
      for (const link of cur.links) {
        const src = cur.nodeMap.get(link.source);
        const dst = cur.nodeMap.get(link.target);
        if (!src || !dst) continue;

        const positionsBuf = new Float32Array((LINK_SEGMENTS + 1) * 3);
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(),
          new THREE.Vector3(),
          new THREE.Vector3(),
        );
        const geometry = new LineGeometry();
        const status = cur.frame.linkStatus.get(link.id) ?? 'normal';
        const colorHex = resolveLinkColor(link, status);

        const material = new LineMaterial({
          color: new THREE.Color(colorHex).getHex(),
          linewidth: link.isBackbone ? 2.3 : 1.0,
          transparent: true,
          opacity: link.isBackbone ? 0.72 : 0.06,
          depthWrite: false,
          resolution: new THREE.Vector2(viewportW, viewportH),
        });

        const line = new Line2(geometry, material);
        line.frustumCulled = false;

        const pulseMat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const pulseMesh = new THREE.Mesh(sharedPulseGeom, pulseMat);
        pulseMesh.visible = false;

        const rec: LinkVisualRecord = {
          linkId: link.id,
          link,
          line,
          geometry,
          material,
          curve,
          positionsBuf,
          pulseMesh,
          pulseMat,
          phaseOffset: (linkIdx * 0.19) % 1,
          midpoint: new THREE.Vector3(),
        };
        updateLinkCurvePositions(rec, explode);
        linkGroup.add(line);
        linkGroup.add(pulseMesh);
        linkRecordsById.set(link.id, rec);
        linkIdx++;
      }
      lastAppliedExplode = explode;
    };

    rebuildGraphFnRef.current = rebuildGraph;
    rebuildGraph();

    /** 기존 TubeGeometry의 position/normal 버퍼와 화살촉 변환을 재할당 없이 인플레이스 갱신한다. */
    const updateActiveTubeGeometryInPlace = (
      tubeRec: ActiveTubeRecord,
      rec: LinkVisualRecord,
    ) => {
      const posAttr = tubeRec.tubeGeom.getAttribute('position') as THREE.BufferAttribute | undefined;
      const normAttr = tubeRec.tubeGeom.getAttribute('normal') as THREE.BufferAttribute | undefined;
      if (posAttr && normAttr) {
        const posArr = posAttr.array as Float32Array;
        const normArr = normAttr.array as Float32Array;
        const radius = tubeRec.radius;
        let outIdx = 0;

        for (let i = 0; i <= ACTIVE_TUBE_SEGMENTS; i++) {
          const u = i / ACTIVE_TUBE_SEGMENTS;
          rec.curve.getPoint(u, scratchTubeP);
          rec.curve.getTangent(u, scratchTubeT).normalize();

          if (i === 0) {
            if (Math.abs(scratchTubeT.y) < 0.92) {
              scratchTubeRef.set(0, 1, 0);
            } else {
              scratchTubeRef.set(1, 0, 0);
            }
            scratchTubeN.crossVectors(scratchTubeT, scratchTubeRef).normalize();
          } else {
            const dotTN = scratchTubeN.dot(scratchTubeT);
            scratchTubeN.addScaledVector(scratchTubeT, -dotTN);
            if (scratchTubeN.lengthSq() < 1e-8) {
              if (Math.abs(scratchTubeT.y) < 0.92) {
                scratchTubeRef.set(0, 1, 0);
              } else {
                scratchTubeRef.set(1, 0, 0);
              }
              scratchTubeN.crossVectors(scratchTubeT, scratchTubeRef);
            }
            scratchTubeN.normalize();
          }
          // 외향 와인딩(T x B = -N)을 유지하는 직교 바이노멀 계산
          scratchTubeB.crossVectors(scratchTubeT, scratchTubeN).normalize();

          for (let j = 0; j <= ACTIVE_TUBE_RADIAL_SEGMENTS; j++) {
            const cosV = TUBE_RING_COS[j]!;
            const sinV = TUBE_RING_SIN[j]!;
            const nx = cosV * scratchTubeN.x + sinV * scratchTubeB.x;
            const ny = cosV * scratchTubeN.y + sinV * scratchTubeB.y;
            const nz = cosV * scratchTubeN.z + sinV * scratchTubeB.z;

            normArr[outIdx] = nx;
            normArr[outIdx + 1] = ny;
            normArr[outIdx + 2] = nz;

            posArr[outIdx] = scratchTubeP.x + radius * nx;
            posArr[outIdx + 1] = scratchTubeP.y + radius * ny;
            posArr[outIdx + 2] = scratchTubeP.z + radius * nz;
            outIdx += 3;
          }
        }
        posAttr.needsUpdate = true;
        normAttr.needsUpdate = true;
      }

      // 3D 방향 원뿔 화살촉 (곡선 접선 방향 정렬, 도착 노드 직전 u=0.76 배치)
      rec.curve.getPoint(0.76, scratchPt);
      rec.curve.getTangent(0.76, scratchTan).normalize();
      tubeRec.arrowMesh.position.copy(scratchPt);
      tubeRec.arrowMesh.quaternion.setFromUnitVectors(scratchUp, scratchTan);
    };

    // 활성 링크용 굵은 GLSL TubeGeometry + 3D 방향 원뿔 화살촉 차분 동기화 (분해 슬라이더와 분리 — PM-03)
    const syncActiveTubes = (activeIds: string[]) => {
      const sig = activeIds.join('|');
      if (sig === lastActiveTubeSig) return;
      lastActiveTubeSig = sig;

      activeIdScratchSet.clear();
      for (const id of activeIds) activeIdScratchSet.add(id);

      // 비활성화된 링크의 튜브만 선별 폐기
      for (const [linkId, tubeRec] of activeTubeRecords) {
        if (!activeIdScratchSet.has(linkId)) {
          activeTubeGroup.remove(tubeRec.tubeMesh);
          activeTubeGroup.remove(tubeRec.arrowMesh);
          tubeRec.tubeGeom.dispose();
          tubeRec.tubeMat.dispose();
          tubeRec.arrowMat.dispose();
          activeTubeRecords.delete(linkId);
        }
      }

      // 새로 활성화된 링크만 TubeGeometry/ShaderMaterial 생성
      const cur = stateRef.current;
      for (const linkId of activeIds) {
        if (activeTubeRecords.has(linkId)) continue;
        const rec = linkRecordsById.get(linkId);
        if (!rec) continue;
        const status = cur.frame.linkStatus.get(linkId) ?? 'normal';
        const colorHex = resolveLinkColor(rec.link, status);
        const radius =
          status === 'path'
            ? 0.092
            : status === 'blocked' || status === 'impacted'
              ? 0.084
              : 0.068;

        const tubeGeom = new THREE.TubeGeometry(
          rec.curve,
          ACTIVE_TUBE_SEGMENTS,
          radius,
          ACTIVE_TUBE_RADIAL_SEGMENTS,
          false,
        );
        const speed = status === 'impacted' || status === 'blocked' ? 1.85 : 1.3;
        const tubeMat = createFiberOpticTubeShaderMaterial(colorHex, speed);
        const tubeMesh = new THREE.Mesh(tubeGeom, tubeMat);
        tubeMesh.frustumCulled = false;
        activeTubeGroup.add(tubeMesh);

        const arrowMat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.96,
        });
        const arrowMesh = new THREE.Mesh(sharedArrowGeom, arrowMat);
        activeTubeGroup.add(arrowMesh);

        const tubeRec: ActiveTubeRecord = {
          linkId,
          radius,
          tubeMesh,
          tubeGeom,
          tubeMat,
          arrowMesh,
          arrowMat,
        };
        updateActiveTubeGeometryInPlace(tubeRec, rec);
        activeTubeRecords.set(linkId, tubeRec);
      }
    };

    // 포인터/휠 인터랙션 (오빗 회전 · Shift/우클릭 팬 · 휠 줌 · 클릭 선택/해제)
    const canvas = renderer.domElement;

    const getActiveCamera = (): THREE.PerspectiveCamera | THREE.OrthographicCamera =>
      stateRef.current.cameraMode === 'orthographic' ? orthoCamera : perspCamera;

    const pickNodeAt = (clientX: number, clientY: number): string | null => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, getActiveCamera());
      const hits = raycaster.intersectObjects(hitMeshes, false);
      if (hits.length > 0) {
        const hitId = hits[0]!.object.userData.nodeId as string | undefined;
        return hitId ?? null;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerRef.current.dragging = true;
      pointerRef.current.panning = e.shiftKey || e.button === 2;
      pointerRef.current.moved = false;
      pointerRef.current.lastX = e.clientX;
      pointerRef.current.lastY = e.clientY;
      canvas.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      const p = pointerRef.current;
      if (p.dragging) {
        const dx = e.clientX - p.lastX;
        const dy = e.clientY - p.lastY;
        if (Math.abs(dx) + Math.abs(dy) > 3) p.moved = true;
        p.lastX = e.clientX;
        p.lastY = e.clientY;

        if (p.panning) {
          const panScale = orbitRef.current.goalDistance * 0.0018;
          const activeCam = getActiveCamera();
          activeCam.getWorldDirection(scratchForward);
          scratchRight.crossVectors(scratchForward, scratchUp).normalize();
          scratchCamUp.crossVectors(scratchRight, scratchForward).normalize();
          orbitRef.current.goalTarget.x -= scratchRight.x * dx * panScale;
          orbitRef.current.goalTarget.z -= scratchRight.z * dx * panScale;
          orbitRef.current.goalTarget.y += scratchCamUp.y * dy * panScale;
        } else {
          const { dYaw, nextPitch } = computeOrbitDragDelta(
            dx,
            dy,
            orbitRef.current.goalPitch,
            0.0072,
            0.0068,
            -1.18,
            1.22,
          );
          orbitRef.current.goalYaw += dYaw;
          orbitRef.current.goalPitch = nextPitch;
        }
        return;
      }

      const hitId = pickNodeAt(e.clientX, e.clientY);
      canvas.style.cursor = hitId ? 'pointer' : 'grab';
      if (hitId !== stateRef.current.hoveredNodeId) {
        stateRef.current.onHoverNode(hitId);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasMoved = pointerRef.current.moved;
      pointerRef.current.dragging = false;
      pointerRef.current.panning = false;
      if (!wasMoved) {
        const hitId = pickNodeAt(e.clientX, e.clientY);
        if (hitId) {
          stateRef.current.onSelectNode(hitId);
        } else {
          stateRef.current.onClearSelection?.();
        }
      }
    };

    const onPointerLeave = () => {
      pointerRef.current.dragging = false;
      pointerRef.current.panning = false;
      stateRef.current.onHoverNode(null);
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbitRef.current.goalDistance = Math.max(
        9,
        Math.min(58, orbitRef.current.goalDistance + e.deltaY * 0.022),
      );
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    const onContextLost = (e: Event) => {
      e.preventDefault();
      stateRef.current.onWebGLFallback?.(
        'WebGL 컨텍스트가 손실되어 2.5D 경량 투영 엔진으로 자동 전환했습니다.',
      );
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerLeave);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('webglcontextlost', onContextLost);

    // ResizeObserver: 카메라·Bloom·LineMaterial 해상도 동기화
    const applyResize = () => {
      viewportW = Math.max(280, host.clientWidth || 720);
      viewportH = Math.max(280, host.clientHeight || 520);
      const aspect = viewportW / viewportH;

      perspCamera.aspect = aspect;
      perspCamera.updateProjectionMatrix();

      renderer.setSize(viewportW, viewportH);
      composer.setSize(viewportW, viewportH);
      bloomPass.resolution.set(viewportW, viewportH);
      axisRailMat.resolution.set(viewportW, viewportH);
      for (const rec of linkRecordsById.values()) {
        rec.material.resolution.set(viewportW, viewportH);
      }
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(applyResize) : null;
    resizeObserver?.observe(host);

    // 탭 비활성화 시 연속 렌더링 일시 정지
    let isDocHidden = typeof document !== 'undefined' && document.hidden;
    const onVisibilityChange = () => {
      isDocHidden = document.hidden;
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    // 3D→2D 투영 헬퍼 (할당 0)
    const projectWorldToScreen = (
      wx: number,
      wy: number,
      wz: number,
      cam: THREE.Camera,
      out: THREE.Vector3,
    ): boolean => {
      out.set(wx, wy, wz).project(cam);
      if (out.z < -1 || out.z > 1) return false;
      out.x = (out.x * 0.5 + 0.5) * viewportW;
      out.y = (-out.y * 0.5 + 0.5) * viewportH;
      return true;
    };

    // 메인 60fps 렌더 루프 (Zero React setState, 직접 DOM ref 투영)
    let rafId = 0;
    let disposed = false;
    const activeIdsScratch: string[] = [];
    const activeNeighborSet = new Set<string>();
    const labelCandidates: ProjectedLabel[] = [];
    const badgeCandidates: ProjectedRelationBadge[] = [];
    const calloutCandidates: ProjectedCalloutPin[] = [];

    const animate = (nowMs: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(animate);
      if (isDocHidden) return;

      const cur = stateRef.current;
      const orb = orbitRef.current;
      const lerpFactor = resolveCameraLerpFactor(cur.reducedMotion, 0.12);
      const tSec = nowMs * 0.001;

      // 1. 오빗 카메라 보간
      orb.yaw += (orb.goalYaw - orb.yaw) * lerpFactor;
      orb.pitch += (orb.goalPitch - orb.pitch) * lerpFactor;
      orb.distance += (orb.goalDistance - orb.distance) * lerpFactor;
      orb.target.x += (orb.goalTarget.x - orb.target.x) * lerpFactor;
      orb.target.y += (orb.goalTarget.y - orb.target.y) * lerpFactor;
      orb.target.z += (orb.goalTarget.z - orb.target.z) * lerpFactor;

      const cx = orb.target.x + orb.distance * Math.cos(orb.pitch) * Math.sin(orb.yaw);
      const cy = orb.target.y + orb.distance * Math.sin(orb.pitch);
      const cz = orb.target.z + orb.distance * Math.cos(orb.pitch) * Math.cos(orb.yaw);
      scratchCamPos.set(cx, cy, cz);

      perspCamera.position.copy(scratchCamPos);
      perspCamera.lookAt(orb.target.x, orb.target.y, orb.target.z);

      const aspect = viewportW / Math.max(1, viewportH);
      const halfH = orb.distance * HALF_FOV_TAN;
      orthoCamera.left = -halfH * aspect;
      orthoCamera.right = halfH * aspect;
      orthoCamera.top = halfH;
      orthoCamera.bottom = -halfH;
      orthoCamera.position.copy(scratchCamPos);
      orthoCamera.lookAt(orb.target.x, orb.target.y, orb.target.z);
      orthoCamera.updateProjectionMatrix();

      const activeCamera = cur.cameraMode === 'orthographic' ? orthoCamera : perspCamera;
      renderPass.camera = activeCamera;

      // 2. 층간 분해(Exploded View) 실시간 부드러운 보간
      const prevExplode = explodeAnimRef.current;
      const explodeLerp = cur.reducedMotion ? 1.0 : 0.16;
      const nextExplode = prevExplode + (cur.explodeFactor - prevExplode) * explodeLerp;
      explodeAnimRef.current =
        Math.abs(cur.explodeFactor - nextExplode) < 0.001 ? cur.explodeFactor : nextExplode;

      const explodeMoved = Math.abs(explodeAnimRef.current - lastAppliedExplode) > 0.0008;
      if (explodeMoved) {
        const ex = explodeAnimRef.current;
        for (const dr of deckRecords) {
          dr.group.position.y = computeExplodedY(dr.layer.y, ex) + DECK_FLOOR_OFFSET;
        }
        axisGroup.position.y = computeExplodedY(-6.4, ex) + DECK_FLOOR_OFFSET + 0.04;

        for (const node of cur.nodes) {
          const model = nodeModels.get(node.id);
          if (model) {
            model.group.position.y = computeExplodedY(node.position.y, ex);
          }
        }
        if (cur.expandedParentId) {
          const parentNode = cur.nodeMap.get(cur.expandedParentId);
          if (parentNode) {
            const py = computeExplodedY(parentNode.position.y, ex);
            for (const item of orbitHelperMeshes) {
              item.mesh.position.y = py;
            }
          }
        }
        for (const rec of linkRecordsById.values()) {
          updateLinkCurvePositions(rec, ex);
        }
        // 활성 광섬유 튜브도 새 TubeGeometry 생성 없이 기존 버퍼를 인플레이스 갱신
        for (const [linkId, tubeRec] of activeTubeRecords) {
          const rec = linkRecordsById.get(linkId);
          if (rec) {
            updateActiveTubeGeometryInPlace(tubeRec, rec);
          }
        }
        lastAppliedExplode = ex;
      }

      // 데크 GLSL 시간 갱신
      for (const dr of deckRecords) {
        dr.shaderMat.uniforms.uTime!.value = cur.reducedMotion ? 0 : tSec;
      }

      // 3. 3단계 Focus + Context 판정 (활성 링크 + 연결된 1홉 이웃 노드 수집)
      const focusNodeId = cur.hoveredNodeId ?? cur.selectedNodeId;
      const hasCausalFocus =
        focusNodeId !== null ||
        cur.hasActivePath ||
        cur.frame.mode === 'kinetic' ||
        (cur.frame.mode === 'blast' && cur.hasActiveBlast);

      activeIdsScratch.length = 0;
      activeNeighborSet.clear();
      if (focusNodeId) activeNeighborSet.add(focusNodeId);

      for (const link of cur.links) {
        const rec = linkRecordsById.get(link.id);
        if (!rec) continue;
        const status = cur.frame.linkStatus.get(link.id) ?? 'normal';
        const tier: LinkVisibilityTier = computeLinkVisibilityTier({
          link,
          linkStatus: status,
          focusNodeId,
          showAllLinks: cur.showAllLinks,
          mode: cur.frame.mode,
          hasActivePath: cur.hasActivePath,
          hasActiveBlast: cur.hasActiveBlast,
          expandedParentId: cur.expandedParentId,
        });

        if (tier === 'hidden') {
          rec.line.visible = false;
          rec.pulseMesh.visible = false;
        } else if (tier === 'active') {
          rec.line.visible = false;
          rec.pulseMesh.visible = false;
          activeIdsScratch.push(link.id);
          activeNeighborSet.add(link.source);
          activeNeighborSet.add(link.target);
        } else if (tier === 'backbone') {
          rec.line.visible = true;
          const colHex = resolveLinkColor(link, status);
          scratchColor.set(colHex);
          rec.material.color.copy(scratchColor);
          rec.material.linewidth = status === 'highlighted' ? 2.6 : 2.15;
          rec.material.opacity = status === 'highlighted' ? 0.84 : 0.66;

          if (!cur.reducedMotion) {
            rec.pulseMesh.visible = true;
            const prog = (tSec * 0.24 + rec.phaseOffset) % 1;
            rec.curve.getPoint(prog, scratchPt);
            rec.pulseMesh.position.copy(scratchPt);
            rec.pulseMat.color.copy(scratchColor);
            rec.pulseMat.opacity = 0.88;
          } else {
            rec.pulseMesh.visible = false;
          }
        } else {
          // tier === 'context' (초저불투명도 배경 맥락선)
          rec.line.visible = true;
          rec.pulseMesh.visible = false;
          rec.material.color.copy(scratchDimColor);
          rec.material.linewidth = 1.0;
          rec.material.opacity = hasCausalFocus ? 0.048 : 0.062;
        }
      }

      // 활성 광섬유 TubeGeometry 차분 동기화 & 셰이더 펄스·반경 인플레이스 갱신
      syncActiveTubes(activeIdsScratch);
      for (const [linkId, tubeRec] of activeTubeRecords) {
        const status = cur.frame.linkStatus.get(linkId) ?? 'normal';
        const rec = linkRecordsById.get(linkId);
        if (!rec) continue;
        const targetRadius =
          status === 'path'
            ? 0.092
            : status === 'blocked' || status === 'impacted'
              ? 0.084
              : 0.068;
        if (Math.abs(tubeRec.radius - targetRadius) > 1e-4) {
          tubeRec.radius = targetRadius;
          updateActiveTubeGeometryInPlace(tubeRec, rec);
        }
        const colHex = resolveLinkColor(rec.link, status);
        scratchColor.set(colHex);
        tubeRec.tubeMat.uniforms.uColor!.value.copy(scratchColor);
        tubeRec.tubeMat.uniforms.uSpeed!.value =
          status === 'impacted' || status === 'blocked' ? 1.85 : 1.3;
        tubeRec.tubeMat.uniforms.uTime!.value = cur.reducedMotion ? 0.4 : tSec;
        tubeRec.tubeMat.uniforms.uIntensity!.value =
          status === 'path' || status === 'blocked' || status === 'impacted' ? 1.55 : 1.25;
        tubeRec.arrowMat.color.copy(scratchColor);
      }

      // 4. 노드 복합 3D 모델 상태·회전·디밍·하드 게이트 육각 방어막 쉴드 돔 갱신
      for (const node of cur.nodes) {
        const model = nodeModels.get(node.id);
        if (!model) continue;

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

        const colHex = resolveNodeColor(node, status);
        scratchColor.set(colHex);

        const baseOpacity = status === 'inactive' ? 0.16 : dimmed ? 0.28 : 0.96;
        const emissiveIntensity =
          status === 'inactive'
            ? 0.05
            : dimmed
              ? 0.14
              : isSel || isHov
                ? 1.55
                : status === 'origin' || status === 'blocked' || status === 'path'
                  ? 1.48
                  : status === 'impacted' || status === 'recovered' || status === 'highlighted'
                    ? 1.12
                    : 0.72;

        for (const pm of model.primaryMats) {
          pm.color.copy(scratchColor);
          pm.emissive.copy(scratchColor);
          pm.emissiveIntensity = emissiveIntensity;
          pm.opacity = baseOpacity;
        }
        for (const cm of model.chassisMats) {
          cm.emissive.copy(scratchColor);
          cm.emissiveIntensity = status === 'inactive' || dimmed ? 0.04 : 0.18;
          cm.opacity = status === 'inactive' ? 0.14 : dimmed ? 0.26 : node.type === 'plane' ? 0.52 : 0.92;
        }

        if (model.fresnelMat) {
          model.fresnelMat.uniforms.uColor!.value.copy(scratchColor);
          model.fresnelMat.uniforms.uOpacity!.value =
            status === 'inactive' ? 0.08 : dimmed ? 0.16 : isSel || isHov ? 0.95 : 0.68;
          model.fresnelMat.uniforms.uIntensity!.value =
            isSel || isHov || status === 'origin' || status === 'path' ? 1.55 : 1.05;
        }

        if (model.shieldMat) {
          const isAlert = status === 'blocked' || isSel;
          model.shieldMat.uniforms.uTime!.value = cur.reducedMotion ? 0 : tSec;
          model.shieldMat.uniforms.uColor!.value.copy(scratchColor);
          model.shieldMat.uniforms.uAlert!.value =
            status === 'blocked' ? 1.0 : isSel ? 0.58 : dimmed ? 0.08 : 0.2;
          model.shieldMat.uniforms.uOpacity!.value =
            status === 'inactive' ? 0.1 : isAlert ? 0.96 : dimmed ? 0.22 : 0.68;
        }

        if (node.type !== 'plane') {
          model.tetherMat.color.copy(scratchColor);
          model.tetherMat.opacity = status === 'inactive' ? 0.05 : dimmed ? 0.12 : 0.48;
          model.baseRingMat.color.copy(scratchColor);
          model.baseRingMat.opacity = status === 'inactive' ? 0.08 : dimmed ? 0.15 : isSel ? 0.9 : 0.56;
        }

        if (model.wireMat) {
          model.wireMat.color.copy(scratchColor);
          model.wireMat.opacity = status === 'inactive' ? 0.16 : dimmed ? 0.26 : 0.92;
        }
        if (model.laserMats) {
          const laserPulse = cur.reducedMotion ? 0.85 : 0.62 + 0.38 * Math.sin(tSec * 4.2);
          for (const lm of model.laserMats) {
            lm.opacity = (status === 'inactive' ? 0.15 : dimmed ? 0.25 : 0.95) * laserPulse;
          }
        }

        const targetScale = isSel ? 1.18 : isHov ? 1.11 : status === 'blocked' ? 1.14 : 1.0;
        model.group.scale.setScalar(targetScale);

        if (!cur.reducedMotion) {
          for (const sp of model.spinParts) {
            const mult = status === 'blocked' ? 2.1 : 1.0;
            sp.obj.rotation[sp.axis] += 0.012 * sp.speed * mult;
          }
        }
      }

      // 5. 4D 충격파 확장 링 GLSL 갱신
      for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
        const slot = shockwavePool[i]!;
        const sw = cur.frame.shockwaveOrigins[i];
        if (!sw) {
          slot.mesh.visible = false;
          continue;
        }
        const originNode = cur.nodeMap.get(sw.nodeId);
        if (!originNode) {
          slot.mesh.visible = false;
          continue;
        }
        slot.mesh.visible = true;
        const pulseProg = cur.reducedMotion ? 0.45 : (tSec * 0.72 + i * 0.23) % 1;
        const rad = Math.max(1.2, sw.radius * (0.55 + pulseProg * 0.65));
        slot.mesh.scale.set(rad, rad, 1);
        slot.mesh.position.set(
          originNode.position.x,
          computeExplodedY(originNode.position.y, explodeAnimRef.current) + DECK_FLOOR_OFFSET + 0.06,
          originNode.position.z,
        );
        slot.mat.uniforms.uColor!.value.set(sw.color);
        slot.mat.uniforms.uTime!.value = cur.reducedMotion ? 0 : tSec;
        slot.mat.uniforms.uProgress!.value = pulseProg;
      }

      // 6. 렌더링 (고화질 Bloom / 표준 직통 전환)
      const useBloom = cur.qualityMode === 'high' && !cur.reducedMotion;
      if (useBloom) {
        composer.render();
      } else {
        renderer.render(scene, activeCamera);
      }

      // 7. 직접 DOM Ref HUD 투영 (React setState 0건!)
      const ex = explodeAnimRef.current;

      // 7a. 5층 데크 좌측 계층 라벨
      for (let i = 0; i < ONTOLOGY_LAYERS.length; i++) {
        const el = deckLabelRefs.current[i];
        if (!el) continue;
        const layer = ONTOLOGY_LAYERS[i]!;
        const deckY = computeExplodedY(layer.y, ex) + DECK_FLOOR_OFFSET + 0.14;
        const ok = projectWorldToScreen(-DECK_WIDTH * 0.5 + 0.6, deckY, DECK_DEPTH * 0.5 - 0.5, activeCamera, scratchVecA);
        if (
          ok &&
          scratchVecA.x > 16 &&
          scratchVecA.x < viewportW - 120 &&
          scratchVecA.y > 42 &&
          scratchVecA.y < viewportH - 36
        ) {
          el.style.display = 'inline-flex';
          applyDirectTransform(el, scratchVecA.x, scratchVecA.y);
        } else {
          el.style.display = 'none';
        }
      }

      // 7b. X축 생애주기 진행 레일 눈금 라벨
      const railY = computeExplodedY(-6.4, ex) + DECK_FLOOR_OFFSET - 0.1;
      for (let i = 0; i < LIFECYCLE_AXIS_TICKS.length; i++) {
        const el = axisLabelRefs.current[i];
        if (!el) continue;
        const tick = LIFECYCLE_AXIS_TICKS[i]!;
        const ok = projectWorldToScreen(tick.x, railY, 9.25, activeCamera, scratchVecA);
        if (
          ok &&
          scratchVecA.x > 20 &&
          scratchVecA.x < viewportW - 20 &&
          scratchVecA.y > 38 &&
          scratchVecA.y < viewportH - 18
        ) {
          el.style.display = 'inline-flex';
          applyDirectTransform(el, scratchVecA.x, scratchVecA.y);
        } else {
          el.style.display = 'none';
        }
      }

      // 7c. 4D 3D 앵커 단계 콜아웃 핀 (최우선 충돌 회피, 노드 라벨 위 깔끔한 간격 유지)
      calloutCandidates.length = 0;
      for (const co of cur.frame.callouts) {
        const node = cur.nodeMap.get(co.nodeId);
        if (!node) continue;
        const ny = computeExplodedY(node.position.y, ex) + (node.type === 'plane' ? 1.85 : 2.15);
        if (!projectWorldToScreen(node.position.x, ny, node.position.z, activeCamera, scratchVecA)) {
          continue;
        }
        calloutCandidates.push({
          nodeId: co.nodeId,
          stepBadge: co.stepBadge,
          tone: co.tone,
          x: scratchVecA.x,
          y: scratchVecA.y,
          priority: co.priority,
        });
      }
      const placedCallouts = cullOverlappingBadges(
        calloutCandidates,
        viewportW,
        viewportH,
        (c) => ({ w: Math.max(76, c.stepBadge.length * 9 + 24), h: 24 }),
        CALLOUT_PIN_POOL_SIZE,
      );
      const occupiedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
      for (let i = 0; i < CALLOUT_PIN_POOL_SIZE; i++) {
        const el = calloutPinRefs.current[i];
        if (!el) continue;
        const item = placedCallouts[i];
        if (!item) {
          el.style.display = 'none';
          continue;
        }
        el.style.display = 'inline-flex';
        applyDirectTransform(el, item.x, item.y);
        if (el.dataset.text !== item.stepBadge) {
          el.dataset.text = item.stepBadge;
          el.textContent = item.stepBadge;
        }
        if (el.dataset.tone !== item.tone) {
          el.dataset.tone = item.tone;
        }
        const bw = Math.max(76, item.stepBadge.length * 9 + 24);
        occupiedBoxes.push({
          x1: item.x - bw * 0.5,
          y1: item.y - 12,
          x2: item.x + bw * 0.5,
          y2: item.y + 12,
        });
      }

      // 7d. 활성 링크 중점 한글 관계 뱃지
      badgeCandidates.length = 0;
      for (const linkId of activeIdsScratch) {
        const rec = linkRecordsById.get(linkId);
        if (!rec) continue;
        const status = cur.frame.linkStatus.get(linkId) ?? 'normal';
        const text = getLinkRelationBadgeLabel(rec.link, status);
        if (
          !projectWorldToScreen(
            rec.midpoint.x,
            rec.midpoint.y + 0.12,
            rec.midpoint.z,
            activeCamera,
            scratchVecB,
          )
        ) {
          continue;
        }
        const prio =
          status === 'blocked'
            ? 98
            : status === 'path'
              ? 94
              : status === 'impacted'
                ? 88
                : 78;
        badgeCandidates.push({
          id: linkId,
          text,
          x: scratchVecB.x,
          y: scratchVecB.y,
          color: resolveLinkColor(rec.link, status),
          priority: prio,
        });
      }
      const placedBadges = cullOverlappingBadges(
        badgeCandidates,
        viewportW,
        viewportH,
        (b) => ({ w: Math.max(54, b.text.length * 8.5 + 18), h: 20 }),
        RELATION_BADGE_POOL_SIZE,
        occupiedBoxes,
      );
      for (let i = 0; i < RELATION_BADGE_POOL_SIZE; i++) {
        const el = relationBadgeRefs.current[i];
        if (!el) continue;
        const item = placedBadges[i];
        if (!item) {
          el.style.display = 'none';
          continue;
        }
        el.style.display = 'inline-flex';
        applyDirectTransform(el, item.x, item.y);
        el.style.borderColor = `${item.color}aa`;
        el.style.color = item.color;
        if (el.dataset.text !== item.text) {
          el.dataset.text = item.text;
          el.textContent = item.text;
        }
      }

      // 7e. 노드 라벨 충돌 회피 투영
      labelCandidates.length = 0;
      for (const node of cur.nodes) {
        const status = cur.frame.nodeStatus.get(node.id) ?? 'normal';
        if (status === 'inactive') continue;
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
        const dimmed = hasCausalFocus && !isCausalNode;

        const yLift = node.type === 'plane' ? 0.85 : node.type === 'technology' ? 0.55 : 0.92;
        if (
          !projectWorldToScreen(
            node.position.x,
            computeExplodedY(node.position.y, ex) + yLift,
            node.position.z,
            activeCamera,
            scratchCtrl,
          )
        ) {
          continue;
        }

        let priority = node.isLandmark ? 62 : 34;
        if (node.type === 'safety_gate' || node.type === 'plane') priority += 20;
        if (node.type === 'technology') priority -= 14;
        if (status === 'origin' || status === 'blocked') priority += 40;
        else if (status === 'path' || status === 'impacted' || status === 'recovered') priority += 28;
        if (isCausalNode && hasCausalFocus) priority += 22;
        if (dimmed) priority -= 30;
        if (isHov) priority += 75;
        if (isSel) priority += 100;

        labelCandidates.push({
          id: node.id,
          text: node.shortLabel,
          x: scratchCtrl.x,
          y: scratchCtrl.y,
          color: resolveNodeColor(node, status),
          status,
          isSelected: isSel,
          isHovered: isHov,
          dimmed,
          type: node.type,
          priority,
        });
      }

      const maxNodeLabels = viewportW < 540 ? 12 : NODE_LABEL_POOL_SIZE;
      const placedLabels = cullOverlappingLabels(
        labelCandidates,
        viewportW,
        viewportH,
        maxNodeLabels,
      );

      for (let i = 0; i < NODE_LABEL_POOL_SIZE; i++) {
        const el = nodeLabelRefs.current[i];
        if (!el) continue;
        const item = placedLabels[i];
        if (!item) {
          el.style.display = 'none';
          continue;
        }
        el.style.display = 'inline-flex';
        applyDirectTransform(el, item.x, item.y);
        el.style.opacity = item.dimmed ? '0.42' : '1';
        el.style.borderColor = item.isSelected || item.isHovered ? item.color : `${item.color}66`;

        const tone = item.isSelected
          ? 'selected'
          : item.status === 'blocked'
            ? 'blocked'
            : item.status === 'origin' || item.status === 'impacted'
              ? 'impacted'
              : item.status === 'path'
                ? 'path'
                : 'normal';
        if (el.dataset.tone !== tone) {
          el.dataset.tone = tone;
        }
        const dotEl = el.firstElementChild as HTMLSpanElement | null;
        const textEl = el.lastElementChild as HTMLSpanElement | null;
        if (dotEl && dotEl.dataset.col !== item.color) {
          dotEl.dataset.col = item.color;
          dotEl.style.background = item.color;
        }
        if (textEl && textEl.dataset.text !== item.text) {
          textEl.dataset.text = item.text;
          textEl.textContent = item.text;
        }
      }
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerLeave);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('webglcontextlost', onContextLost);

      clearDynamicGraph();
      for (const sw of shockwavePool) {
        shockwaveGroup.remove(sw.mesh);
        sw.mat.dispose();
      }
      for (const g of ownedStaticGeometries) g.dispose();
      for (const m of ownedStaticMaterials) m.dispose();
      nodeGeomPool.dispose();

      envRT.dispose();
      pmremGenerator.dispose();
      renderPass.dispose();
      bloomPass.dispose();
      outputPass.dispose();
      composer.dispose();
      renderer.dispose();
      try {
        if (!renderer.getContext().isContextLost()) {
          renderer.forceContextLoss();
        }
      } catch {
        // 헤드리스/소프트웨어 WebGL 환경에서 컨텍스트 손실 확장이 없을 수 있음
      }
      if (canvas.parentElement === host) {
        host.removeChild(canvas);
      }
    };
  }, []);

  return (
    <div
      ref={hostRef}
      className="ontology-canvas-host"
      data-renderer="webgl"
      role="region"
      aria-label={canvasAriaLabel ?? '5층 AI 소프트웨어 아키텍처 3D WebGL 온톨로지 뷰포트'}
      aria-describedby={canvasDescribedBy}
    >
      {/* 5층 유리 데크 좌측 계층 라벨 (직접 DOM 투영) */}
      <div className="ontology-hud-layer" aria-hidden="true">
        {ONTOLOGY_LAYERS.map((layer, idx) => (
          <div
            key={layer.id}
            ref={(el) => {
              deckLabelRefs.current[idx] = el;
            }}
            className="ontology-deck-label"
            style={{ display: 'none', borderColor: `${layer.color}77` }}
          >
            <span className="onto-deck-code" style={{ color: layer.color }}>
              {layer.code}
            </span>
            <span>{layer.shortLabel}</span>
          </div>
        ))}

        {/* X축 생애주기 진행 레일 눈금 라벨 */}
        {LIFECYCLE_AXIS_TICKS.map((tick, idx) => (
          <div
            key={tick.step}
            ref={(el) => {
              axisLabelRefs.current[idx] = el;
            }}
            className="ontology-axis-label"
            style={{ display: 'none' }}
          >
            {tick.label}
          </div>
        ))}

        {/* 노드 라벨 풀 (React setState 0건) */}
        {Array.from({ length: NODE_LABEL_POOL_SIZE }, (_, idx) => (
          <div
            key={`nl-${idx}`}
            ref={(el) => {
              nodeLabelRefs.current[idx] = el;
            }}
            className="ontology-hud-label"
            style={{ display: 'none' }}
          >
            <span className="ontology-hud-label-dot" />
            <span />
          </div>
        ))}

        {/* 활성 인과 링크 중점 한글 관계 뱃지 풀 */}
        {Array.from({ length: RELATION_BADGE_POOL_SIZE }, (_, idx) => (
          <div
            key={`rb-${idx}`}
            ref={(el) => {
              relationBadgeRefs.current[idx] = el;
            }}
            className="ontology-relation-badge"
            style={{ display: 'none' }}
          />
        ))}

        {/* 4D 단계 3D 앵커 콜아웃 핀 풀 */}
        {Array.from({ length: CALLOUT_PIN_POOL_SIZE }, (_, idx) => (
          <div
            key={`cp-${idx}`}
            ref={(el) => {
              calloutPinRefs.current[idx] = el;
            }}
            className="ontology-4d-callout"
            style={{ display: 'none' }}
          />
        ))}
      </div>
    </div>
  );
}
