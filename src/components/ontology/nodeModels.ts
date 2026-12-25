import * as THREE from 'three';
import type { OntologyNode } from '../../types/ontology';
import {
  createFresnelRimShaderMaterial,
  createHexShieldDomeShaderMaterial,
} from './shaders';

/** 데크 바닥면이 노드 중심보다 아래에 위치하는 오프셋(수직 광선 테더·접지 링 높이) */
export const DECK_FLOOR_OFFSET = -0.78;
export const PLANE_FLOOR_OFFSET = -0.18;

/** 공유 지오메트리 풀: 동적 재구축 시 해제하지 않고 언마운트 시 한 번에 전량 dispose() */
export interface SharedNodeGeometryPool {
  set: Set<THREE.BufferGeometry>;
  // 공통 수직 테더 & 접지 링
  tetherCyl: THREE.CylinderGeometry;
  baseRingDisc: THREE.RingGeometry;
  baseRingTorus: THREE.TorusGeometry;
  // 학습 역 (Station)
  stationPlinth: THREE.CylinderGeometry;
  stationPlinthCollar: THREE.CylinderGeometry;
  stationGlassCore: THREE.IcosahedronGeometry;
  stationNucleus: THREE.OctahedronGeometry;
  stationOrbitRing: THREE.TorusGeometry;
  stationFresnelShell: THREE.IcosahedronGeometry;
  // 실전 영역 (Case Area) 역할별 부품
  dbVaultCyl: THREE.CylinderGeometry;
  dbParityRing: THREE.TorusGeometry;
  dbCoreCyl: THREE.CylinderGeometry;
  serverBlade: THREE.BoxGeometry;
  serverBusPillar: THREE.CylinderGeometry;
  uiViewportFrame: THREE.BoxGeometry;
  uiViewportGlass: THREE.BoxGeometry;
  gyroRingOuter: THREE.TorusGeometry;
  gyroRingInner: THREE.TorusGeometry;
  gyroCore: THREE.OctahedronGeometry;
  gantryBase: THREE.BoxGeometry;
  gantryArch: THREE.TorusGeometry;
  gantryBeacon: THREE.OctahedronGeometry;
  // 하드 게이트 (Safety Gate)
  gateMonolith: THREE.CylinderGeometry;
  gateCollar: THREE.CylinderGeometry;
  gateRingOuter: THREE.TorusGeometry;
  gateRingInner: THREE.TorusGeometry;
  gateShieldDome: THREE.SphereGeometry;
  // 4평면 (Plane)
  planePad: THREE.BoxGeometry;
  planeEdges: THREE.EdgesGeometry;
  planePylon: THREE.CylinderGeometry;
  planeBeacon: THREE.SphereGeometry;
  planeLaserRailX: THREE.BoxGeometry;
  planeLaserRailZ: THREE.BoxGeometry;
  // 위성 기술 (Technology)
  satPoly: THREE.OctahedronGeometry;
  satCollar: THREE.TorusGeometry;
  // 히트 테스트용 투명 구체
  hitSphereCore: THREE.SphereGeometry;
  hitSphereSat: THREE.SphereGeometry;
  hitBoxPlane: THREE.BoxGeometry;
  dispose: () => void;
}

/** 공유 지오메트리 풀 생성 */
export function createSharedNodeGeometryPool(): SharedNodeGeometryPool {
  const set = new Set<THREE.BufferGeometry>();
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    g.userData.shared = true;
    set.add(g);
    return g;
  };

  const planePad = track(new THREE.BoxGeometry(4.45, 0.16, 2.75));
  const planeEdges = track(new THREE.EdgesGeometry(planePad));

  const pool: SharedNodeGeometryPool = {
    set,
    tetherCyl: track(new THREE.CylinderGeometry(0.022, 0.022, Math.abs(DECK_FLOOR_OFFSET), 6)),
    baseRingDisc: track(new THREE.RingGeometry(0.24, 0.56, 28)),
    baseRingTorus: track(new THREE.TorusGeometry(0.56, 0.022, 8, 32)),

    stationPlinth: track(new THREE.CylinderGeometry(0.46, 0.62, 0.2, 24)),
    stationPlinthCollar: track(new THREE.CylinderGeometry(0.51, 0.54, 0.06, 24)),
    stationGlassCore: track(new THREE.IcosahedronGeometry(0.42, 1)),
    stationNucleus: track(new THREE.OctahedronGeometry(0.2, 0)),
    stationOrbitRing: track(new THREE.TorusGeometry(0.72, 0.028, 10, 36)),
    stationFresnelShell: track(new THREE.IcosahedronGeometry(0.48, 2)),

    dbVaultCyl: track(new THREE.CylinderGeometry(0.46, 0.48, 0.17, 24)),
    dbParityRing: track(new THREE.TorusGeometry(0.54, 0.026, 8, 32)),
    dbCoreCyl: track(new THREE.CylinderGeometry(0.32, 0.32, 0.72, 18)),

    serverBlade: track(new THREE.BoxGeometry(0.96, 0.14, 0.72)),
    serverBusPillar: track(new THREE.CylinderGeometry(0.032, 0.032, 0.78, 8)),

    uiViewportFrame: track(new THREE.BoxGeometry(1.06, 0.62, 0.06)),
    uiViewportGlass: track(new THREE.BoxGeometry(0.92, 0.48, 0.08)),

    gyroRingOuter: track(new THREE.TorusGeometry(0.62, 0.034, 10, 36)),
    gyroRingInner: track(new THREE.TorusGeometry(0.44, 0.028, 10, 32)),
    gyroCore: track(new THREE.OctahedronGeometry(0.22, 0)),

    gantryBase: track(new THREE.BoxGeometry(0.96, 0.28, 0.68)),
    gantryArch: track(new THREE.TorusGeometry(0.48, 0.038, 8, 20, Math.PI)),
    gantryBeacon: track(new THREE.OctahedronGeometry(0.16, 0)),

    gateMonolith: track(new THREE.CylinderGeometry(0.48, 0.56, 0.86, 6)),
    gateCollar: track(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 6)),
    gateRingOuter: track(new THREE.TorusGeometry(0.92, 0.04, 10, 36)),
    gateRingInner: track(new THREE.TorusGeometry(0.74, 0.03, 10, 32)),
    gateShieldDome: track(new THREE.SphereGeometry(1.18, 28, 20)),

    planePad,
    planeEdges,
    planePylon: track(new THREE.CylinderGeometry(0.065, 0.09, 0.62, 8)),
    planeBeacon: track(new THREE.SphereGeometry(0.095, 10, 10)),
    planeLaserRailX: track(new THREE.BoxGeometry(4.42, 0.032, 0.032)),
    planeLaserRailZ: track(new THREE.BoxGeometry(0.032, 0.032, 2.72)),

    satPoly: track(new THREE.OctahedronGeometry(0.24, 0)),
    satCollar: track(new THREE.TorusGeometry(0.36, 0.018, 8, 24)),

    hitSphereCore: track(new THREE.SphereGeometry(1.05, 12, 12)),
    hitSphereSat: track(new THREE.SphereGeometry(0.52, 10, 10)),
    hitBoxPlane: track(new THREE.BoxGeometry(4.6, 0.85, 2.9)),

    dispose() {
      for (const g of set) {
        g.dispose();
      }
      set.clear();
    },
  };

  return pool;
}

/** 프레임 루프에서 할당 없이 색·발광·회전·방어막 강도를 갱신하기 위한 핸들 */
export interface BuiltNodeModel {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  /** 주 색상·발광 대상 메쉬 재질 목록 */
  primaryMats: THREE.MeshStandardMaterial[];
  /** 구조체 메탈릭/어두운 유리 베이스 재질 목록 */
  chassisMats: THREE.MeshStandardMaterial[];
  /** 프레넬 림 셰이더 재질 (존재 시) */
  fresnelMat?: THREE.ShaderMaterial;
  /** 하드 게이트 육각 방어막 쉴드 돔 셰이더 재질 */
  shieldMat?: THREE.ShaderMaterial;
  /** 바닥 접지 링 및 테더 재질 */
  tetherMat: THREE.MeshBasicMaterial;
  baseRingMat: THREE.MeshBasicMaterial;
  /** Plane 외곽선 / 레이저 재질 */
  wireMat?: THREE.LineBasicMaterial;
  laserMats?: THREE.MeshBasicMaterial[];
  /** 회전 애니메이션 파트와 축/속도 */
  spinParts: Array<{ obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }>;
  /** 언마운트/재구축 시 해제할 개별 생성 재질 목록 */
  ownedMaterials: THREE.Material[];
}

function resolveCaseAreaArchetype(
  node: OntologyNode,
): 'database' | 'server' | 'ui' | 'gyro' | 'gantry' {
  const areaId = node.caseAreaId ?? node.id.replace(/^case:/, '');
  if (areaId === 'storage-ledger') return 'database';
  if (areaId === 'backend-runtime' || areaId === 'external-api-security') return 'server';
  if (areaId === 'frontend-ui') return 'ui';
  if (areaId === 'ai-quant-eval' || areaId === 'ai-workflow' || areaId === 'planning-docs') {
    return 'gyro';
  }
  return 'gantry';
}

/**
 * 객체 유형·역할별 복합 다중 부품 3D 아키텍처 모듈 생성기.
 * 모든 노드는 수직 광선 테더와 바닥 접지 링을 포함해 데크 위 3D (X, Y, Z) 좌표가 즉각 인지된다.
 */
export function buildCompositeNodeModel(
  node: OntologyNode,
  baseColorHex: string,
  pool: SharedNodeGeometryPool,
): BuiltNodeModel {
  const group = new THREE.Group();
  const primaryMats: THREE.MeshStandardMaterial[] = [];
  const chassisMats: THREE.MeshStandardMaterial[] = [];
  const spinParts: BuiltNodeModel['spinParts'] = [];
  const ownedMaterials: THREE.Material[] = [];

  const registerMat = <T extends THREE.Material>(m: T): T => {
    ownedMaterials.push(m);
    return m;
  };

  const makeChassisMat = (opacity = 0.92) => {
    const m = registerMat(
      new THREE.MeshStandardMaterial({
        color: '#0d182d',
        emissive: baseColorHex,
        emissiveIntensity: 0.14,
        roughness: 0.28,
        metalness: 0.78,
        transparent: true,
        opacity,
      }),
    );
    chassisMats.push(m);
    return m;
  };

  const makeCoreMat = (opacity = 0.92, emissiveIntensity = 0.55) => {
    const m = registerMat(
      new THREE.MeshStandardMaterial({
        color: baseColorHex,
        emissive: baseColorHex,
        emissiveIntensity,
        roughness: 0.18,
        metalness: 0.35,
        transparent: true,
        opacity,
      }),
    );
    primaryMats.push(m);
    return m;
  };

  // 수직 광선 테더 + 데크 바닥 접지 링 (Plane은 자체 패드가 바닥에 밀착)
  const tetherMat = registerMat(
    new THREE.MeshBasicMaterial({
      color: baseColorHex,
      transparent: true,
      opacity: node.type === 'plane' ? 0.0 : 0.42,
      depthWrite: false,
    }),
  );
  const baseRingMat = registerMat(
    new THREE.MeshBasicMaterial({
      color: baseColorHex,
      transparent: true,
      opacity: node.type === 'plane' ? 0.0 : 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  if (node.type !== 'plane') {
    const tetherMesh = new THREE.Mesh(pool.tetherCyl, tetherMat);
    tetherMesh.position.y = DECK_FLOOR_OFFSET * 0.5;
    group.add(tetherMesh);

    const disc = new THREE.Mesh(pool.baseRingDisc, baseRingMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = DECK_FLOOR_OFFSET + 0.015;
    group.add(disc);

    const collar = new THREE.Mesh(pool.baseRingTorus, baseRingMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = DECK_FLOOR_OFFSET + 0.02;
    group.add(collar);
  }

  let fresnelMat: THREE.ShaderMaterial | undefined;
  let shieldMat: THREE.ShaderMaterial | undefined;
  let wireMat: THREE.LineBasicMaterial | undefined;
  let laserMats: THREE.MeshBasicMaterial[] | undefined;

  if (node.type === 'station') {
    // 1) 베벨 원형 받침대 + 반투명 유리 코어 + 발광 내핵 + 경사 궤도 캘리브레이션 링
    const plinth = new THREE.Mesh(pool.stationPlinth, makeChassisMat(0.95));
    plinth.position.y = -0.36;
    group.add(plinth);

    const collar = new THREE.Mesh(pool.stationPlinthCollar, makeCoreMat(0.88, 0.52));
    collar.position.y = -0.25;
    group.add(collar);

    const glassCore = new THREE.Mesh(pool.stationGlassCore, makeChassisMat(0.62));
    glassCore.position.y = 0.08;
    group.add(glassCore);

    const nucleus = new THREE.Mesh(pool.stationNucleus, makeCoreMat(0.98, 1.05));
    nucleus.position.y = 0.08;
    group.add(nucleus);
    spinParts.push({ obj: nucleus, axis: 'y', speed: 0.7 });

    fresnelMat = registerMat(createFresnelRimShaderMaterial(baseColorHex, 2.3, 1.1));
    const fresnelShell = new THREE.Mesh(pool.stationFresnelShell, fresnelMat);
    fresnelShell.position.y = 0.08;
    group.add(fresnelShell);

    const orbitRing = new THREE.Mesh(pool.stationOrbitRing, makeCoreMat(0.85, 0.72));
    orbitRing.position.y = 0.08;
    orbitRing.rotation.set(Math.PI / 2.6, 0.25, 0);
    group.add(orbitRing);
    spinParts.push({ obj: orbitRing, axis: 'z', speed: 0.45 });
  } else if (node.type === 'case_area') {
    const archetype = resolveCaseAreaArchetype(node);
    const chassis = makeChassisMat(0.92);
    const core = makeCoreMat(0.95, 0.85);

    if (archetype === 'database') {
      // 세그먼트 유리+메탈 DB 실린더 볼트 + 이중 패리티 링
      for (const yOff of [-0.26, 0.04, 0.34]) {
        const seg = new THREE.Mesh(pool.dbVaultCyl, chassis);
        seg.position.y = yOff;
        group.add(seg);
      }
      const innerCore = new THREE.Mesh(pool.dbCoreCyl, core);
      innerCore.position.y = 0.04;
      group.add(innerCore);

      const parityA = new THREE.Mesh(pool.dbParityRing, core);
      parityA.rotation.x = Math.PI / 2;
      parityA.position.y = -0.11;
      group.add(parityA);
      spinParts.push({ obj: parityA, axis: 'z', speed: 0.65 });

      const parityB = new THREE.Mesh(pool.dbParityRing, core);
      parityB.rotation.x = Math.PI / 2;
      parityB.position.y = 0.19;
      group.add(parityB);
      spinParts.push({ obj: parityB, axis: 'z', speed: -0.65 });
    } else if (archetype === 'server') {
      // 다층 발광 서버 블레이드 스택
      for (const yOff of [-0.24, 0.04, 0.32]) {
        const blade = new THREE.Mesh(pool.serverBlade, chassis);
        blade.position.y = yOff;
        group.add(blade);
      }
      for (const [px, pz] of [
        [-0.38, -0.26],
        [0.38, -0.26],
        [-0.38, 0.26],
        [0.38, 0.26],
      ] as const) {
        const pillar = new THREE.Mesh(pool.serverBusPillar, core);
        pillar.position.set(px, 0.04, pz);
        group.add(pillar);
      }
    } else if (archetype === 'ui') {
      // 적층 부유 유리 뷰포트 프레임
      const offsets: Array<[number, number, number]> = [
        [-0.08, -0.05, -0.2],
        [0.0, 0.08, 0.0],
        [0.08, 0.2, 0.2],
      ];
      for (const [ox, oy, oz] of offsets) {
        const frame = new THREE.Mesh(pool.uiViewportFrame, chassis);
        frame.position.set(ox, oy, oz);
        frame.rotation.y = -0.22;
        group.add(frame);
        const glass = new THREE.Mesh(pool.uiViewportGlass, core);
        glass.position.set(ox, oy, oz);
        glass.rotation.y = -0.22;
        group.add(glass);
      }
    } else if (archetype === 'gyro') {
      // 다중 링 자이로스코프 코어
      const outer = new THREE.Mesh(pool.gyroRingOuter, core);
      outer.position.y = 0.08;
      outer.rotation.set(Math.PI / 3, 0.4, 0);
      group.add(outer);
      spinParts.push({ obj: outer, axis: 'y', speed: 0.62 });

      const inner = new THREE.Mesh(pool.gyroRingInner, chassis);
      inner.position.y = 0.08;
      inner.rotation.set(-Math.PI / 4, 0.2, Math.PI / 3);
      group.add(inner);
      spinParts.push({ obj: inner, axis: 'x', speed: -0.82 });

      const gyroNucleus = new THREE.Mesh(pool.gyroCore, core);
      gyroNucleus.position.y = 0.08;
      group.add(gyroNucleus);
      spinParts.push({ obj: gyroNucleus, axis: 'y', speed: 1.1 });
    } else {
      // 정밀 인터로킹 컨테이너·갠트리 모듈
      const base = new THREE.Mesh(pool.gantryBase, chassis);
      base.position.y = -0.18;
      group.add(base);

      for (const gz of [-0.22, 0.22]) {
        const arch = new THREE.Mesh(pool.gantryArch, core);
        arch.position.set(0, -0.06, gz);
        group.add(arch);
      }

      const beacon = new THREE.Mesh(pool.gantryBeacon, core);
      beacon.position.y = 0.48;
      group.add(beacon);
      spinParts.push({ obj: beacon, axis: 'y', speed: 0.95 });
    }

    fresnelMat = registerMat(createFresnelRimShaderMaterial(baseColorHex, 2.5, 0.95));
    const shell = new THREE.Mesh(pool.stationFresnelShell, fresnelMat);
    shell.position.y = 0.06;
    shell.scale.setScalar(1.22);
    group.add(shell);
  } else if (node.type === 'safety_gate') {
    // 육각 장갑 모놀리스 + 역회전 이중 경계 링 + GLSL 육각 방어막 쉴드 돔
    const monolith = new THREE.Mesh(pool.gateMonolith, makeChassisMat(0.96));
    monolith.position.y = 0.02;
    group.add(monolith);

    const core = makeCoreMat(0.95, 0.95);
    const topCollar = new THREE.Mesh(pool.gateCollar, core);
    topCollar.position.y = 0.44;
    group.add(topCollar);

    const bottomCollar = new THREE.Mesh(pool.gateCollar, core);
    bottomCollar.position.y = -0.4;
    group.add(bottomCollar);

    const outerRing = new THREE.Mesh(pool.gateRingOuter, core);
    outerRing.position.y = 0.04;
    outerRing.rotation.set(Math.PI / 2.2, 0.35, 0);
    group.add(outerRing);
    spinParts.push({ obj: outerRing, axis: 'z', speed: 0.85 });

    const innerRing = new THREE.Mesh(pool.gateRingInner, core);
    innerRing.position.y = 0.04;
    innerRing.rotation.set(Math.PI / 2.2, -0.35, Math.PI / 4);
    group.add(innerRing);
    spinParts.push({ obj: innerRing, axis: 'z', speed: -1.1 });

    // GLSL 육각 방어막 쉴드 돔 (평시 은은 → 4D 차단 시 강렬한 육각 에너지 돔 발광)
    shieldMat = registerMat(createHexShieldDomeShaderMaterial(baseColorHex));
    const dome = new THREE.Mesh(pool.gateShieldDome, shieldMat);
    dome.position.y = 0.04;
    group.add(dome);
  } else if (node.type === 'plane') {
    // 리세스 유리 격리 패드 + 4코너 파일런 + Plane L 적색 레이저 봉쇄 펜스
    const padMat = makeChassisMat(0.55);
    const pad = new THREE.Mesh(pool.planePad, padMat);
    group.add(pad);

    wireMat = registerMat(
      new THREE.LineBasicMaterial({
        color: baseColorHex,
        transparent: true,
        opacity: 0.92,
      }),
    );
    const wire = new THREE.LineSegments(pool.planeEdges, wireMat);
    group.add(wire);

    const pylonMat = makeCoreMat(0.94, 0.82);
    const corners: Array<[number, number]> = [
      [-2.14, -1.28],
      [2.14, -1.28],
      [-2.14, 1.28],
      [2.14, 1.28],
    ];
    for (const [cx, cz] of corners) {
      const pylon = new THREE.Mesh(pool.planePylon, padMat);
      pylon.position.set(cx, 0.34, cz);
      group.add(pylon);

      const tip = new THREE.Mesh(pool.planeBeacon, pylonMat);
      tip.position.set(cx, 0.68, cz);
      group.add(tip);
    }

    // Plane L: 적색 레이저 이중 봉쇄 펜스
    if (node.id === 'plane:L') {
      const lMat = registerMat(
        new THREE.MeshBasicMaterial({
          color: '#fb7185',
          transparent: true,
          opacity: 0.88,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      laserMats = [lMat];
      for (const ly of [0.3, 0.56]) {
        const north = new THREE.Mesh(pool.planeLaserRailX, lMat);
        north.position.set(0, ly, -1.28);
        group.add(north);
        const south = new THREE.Mesh(pool.planeLaserRailX, lMat);
        south.position.set(0, ly, 1.28);
        group.add(south);
        const west = new THREE.Mesh(pool.planeLaserRailZ, lMat);
        west.position.set(-2.14, ly, 0);
        group.add(west);
        const east = new THREE.Mesh(pool.planeLaserRailZ, lMat);
        east.position.set(2.14, ly, 0);
        group.add(east);
      }
    }
  } else {
    // technology 위성: 다면체 발광 위성 + 정밀 궤도 칼라 링
    const satCore = new THREE.Mesh(pool.satPoly, makeCoreMat(0.96, 0.92));
    group.add(satCore);
    spinParts.push({ obj: satCore, axis: 'y', speed: 1.25 });

    const satRing = new THREE.Mesh(pool.satCollar, makeCoreMat(0.8, 0.65));
    satRing.rotation.x = Math.PI / 2.4;
    group.add(satRing);
    spinParts.push({ obj: satRing, axis: 'z', speed: -0.9 });
  }

  // 레이캐스트 히트 테스트용 투명 볼륨
  const hitMat = registerMat(
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  const hitGeom =
    node.type === 'plane'
      ? pool.hitBoxPlane
      : node.type === 'technology'
        ? pool.hitSphereSat
        : pool.hitSphereCore;
  const hitMesh = new THREE.Mesh(hitGeom, hitMat);
  hitMesh.userData.nodeId = node.id;
  group.add(hitMesh);

  return {
    group,
    hitMesh,
    primaryMats,
    chassisMats,
    fresnelMat,
    shieldMat,
    tetherMat,
    baseRingMat,
    wireMat,
    laserMats,
    spinParts,
    ownedMaterials,
  };
}
