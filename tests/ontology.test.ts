import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OntologyWorkbenchView } from '../src/components/OntologyWorkbenchView';
import {
  computeOrbitDragDelta,
  computeYawRotatedPanDelta,
  resolveCameraLerpFactor,
} from '../src/components/ontology/canvasShared';
import {
  createFiberOpticTubeShaderMaterial,
  createFresnelRimShaderMaterial,
  createGlassDeckShaderMaterial,
  createHexShieldDomeShaderMaterial,
  createShockwaveRingShaderMaterial,
} from '../src/components/ontology/shaders';
import { ATLAS_DATA } from '../src/data';
import {
  buildCoreOntologyGraph,
  buildExpandedOntologyGraph,
  buildSatelliteNodes,
  CORE_ONTOLOGY_GRAPH,
  LIFECYCLE_AXIS_TICKS,
  ONTOLOGY_LAYERS,
  resolveOntologyNodeTarget,
} from '../src/data/ontology/buildOntologyGraph';
import { EVOLUTION_PHASES, KINETIC_SCENARIOS } from '../src/data/ontology/scenarios';
import type { OntologyLinkType, OntologyObjectType } from '../src/types/ontology';
import {
  clampExplodeFactor,
  computeBlastRadius,
  computeExplodedY,
  computeLinkVisibilityTier,
  computeShortestPath,
  evaluate4DFrame,
  filterOntologyGraph,
  getLinkRelationBadgeLabel,
  reconcileExternalNodeSelection,
} from '../src/utils/ontologyGraph';

describe('Palantir 3D/4D 통합 온톨로지 그래프·알고리즘·시나리오 무결성', () => {
  it('단일 진실 공급원에서 핵심 34개 객체(17역·9실전영역·4하드게이트·4평면)와 6종 링크를 결정론적으로 파생한다', () => {
    const graph = buildCoreOntologyGraph();

    expect(graph.nodes).toHaveLength(34);
    expect(graph.nodes.filter((n) => n.type === 'station')).toHaveLength(17);
    expect(graph.nodes.filter((n) => n.type === 'case_area')).toHaveLength(9);
    expect(graph.nodes.filter((n) => n.type === 'safety_gate')).toHaveLength(4);
    expect(graph.nodes.filter((n) => n.type === 'plane')).toHaveLength(4);

    // 모든 핵심 노드 ID 고유성 및 4개 하드 게이트 존재 확인
    const ids = new Set(graph.nodes.map((n) => n.id));
    expect(ids.size).toBe(34);
    for (const gateId of [
      'gate-kis-lease',
      'gate-plane-l-lock',
      'gate-secret-in-memory',
      'gate-sqlite-single-writer',
    ]) {
      expect(graph.nodeById.get(gateId)?.type).toBe('safety_gate');
    }

    // 6종 Typed Link 전부 존재하고 양 끝점 참조가 모두 유효함
    const linkTypes = new Set(graph.links.map((l) => l.type));
    const expectedLinkTypes: OntologyLinkType[] = [
      'depends_on',
      'implements',
      'guarded_by',
      'verifies',
      'mitigates',
      'isolates',
    ];
    for (const lt of expectedLinkTypes) {
      expect(linkTypes.has(lt), `누락된 링크 타입: ${lt}`).toBe(true);
    }
    for (const link of graph.links) {
      expect(graph.nodeById.has(link.source), `잘못된 source: ${link.source}`).toBe(true);
      expect(graph.nodeById.has(link.target), `잘못된 target: ${link.target}`).toBe(true);
    }

    // 계층형 3D 공간 좌표계 범위(X: -14..14, Y: -8..8, Z: -8..8) 및 최소 이격 거리(>= 2.2) 보장
    for (const n of graph.nodes) {
      expect(n.position.x).toBeGreaterThanOrEqual(-14);
      expect(n.position.x).toBeLessThanOrEqual(14);
      expect(n.position.y).toBeGreaterThanOrEqual(-8);
      expect(n.position.y).toBeLessThanOrEqual(8);
      expect(n.position.z).toBeGreaterThanOrEqual(-8);
      expect(n.position.z).toBeLessThanOrEqual(8);
    }
    for (let i = 0; i < graph.nodes.length; i++) {
      for (let j = i + 1; j < graph.nodes.length; j++) {
        const a = graph.nodes[i]!.position;
        const b = graph.nodes[j]!.position;
        const dist = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
        expect(
          dist,
          `노드 겹침 위험: ${graph.nodes[i]!.id} <-> ${graph.nodes[j]!.id} (${dist.toFixed(2)})`,
        ).toBeGreaterThanOrEqual(2.2);
      }
    }
  });

  it('동적 위성 확장(buildSatelliteNodes)이 전체 352개 기술과 1:1 완결 매핑된다', () => {
    const coveredTechIds = new Set<string>();

    for (const station of ATLAS_DATA.stations) {
      const parent = CORE_ONTOLOGY_GRAPH.nodeById.get(station.id);
      expect(parent).toBeDefined();
      const { nodes: satNodes, links: satLinks } = buildSatelliteNodes(parent!, CORE_ONTOLOGY_GRAPH);
      expect(satNodes).toHaveLength(station.techIds.length);
      expect(satLinks.length).toBeGreaterThanOrEqual(station.techIds.length);

      for (const sat of satNodes) {
        expect(sat.type).toBe('technology');
        expect(sat.techId).toBeDefined();
        expect(sat.parentNodeId).toBe(station.id);
        coveredTechIds.add(sat.techId!);
      }
    }

    expect(coveredTechIds.size).toBe(352);
    for (const tech of ATLAS_DATA.technologies) {
      expect(coveredTechIds.has(tech.id), `위성 누락 기술: ${tech.id}`).toBe(true);
      const resolved = resolveOntologyNodeTarget(`tech:${tech.id}`);
      expect(resolved?.nodeId).toBe(`tech:${tech.id}`);
      expect(resolved?.expandParentId).toBeTruthy();
    }

    // 확장 그래프 결합 검증
    const expanded = buildExpandedOntologyGraph('data-storage', CORE_ONTOLOGY_GRAPH);
    expect(expanded.nodes.length).toBeGreaterThan(34);
    expect(expanded.nodeById.has('tech:sqlite')).toBe(true);
  });

  it('회귀(M1): 하드 게이트 위성 펼침 후 기술 위성 선택·URL 되먹임 시 위성 펼침 부모가 바뀌지 않는다', () => {
    const gateParentId = 'gate-sqlite-single-writer';
    const expandedGateGraph = buildExpandedOntologyGraph(gateParentId, CORE_ONTOLOGY_GRAPH);
    expect(expandedGateGraph.nodeById.get('tech:idempotency')?.parentNodeId).toBe(gateParentId);

    // 1) 자신이 onSyncUrlState로 내보낸 자기 되먹임은 무시(null 반환)
    const selfFeedback = reconcileExternalNodeSelection({
      incomingNodeId: 'tech:idempotency',
      lastSyncedNodeId: 'tech:idempotency',
      activeGraph: expandedGateGraph,
      currentExpandedParentId: gateParentId,
    });
    expect(selfFeedback).toBeNull();

    // 2) 외부 URL로 들어오더라도 이미 현재 활성 그래프에 존재하는 위성이면 기존 부모를 덮어쓰지 않음
    const alreadyInActiveGraph = reconcileExternalNodeSelection({
      incomingNodeId: 'tech:idempotency',
      lastSyncedNodeId: 'gate-sqlite-single-writer',
      activeGraph: expandedGateGraph,
      currentExpandedParentId: gateParentId,
    });
    expect(alreadyInActiveGraph).toEqual({
      nextSelectedNodeId: 'tech:idempotency',
      nextExpandedParentId: gateParentId,
    });

    // 3) 현재 그래프에 없는 외부 기술 딥링크(예: 기술 사전 → playwright)만 해당 기술의 기본 부모 역을 펼침
    const externalDeepLink = reconcileExternalNodeSelection({
      incomingNodeId: 'tech:playwright',
      lastSyncedNodeId: 'gate-sqlite-single-writer',
      activeGraph: expandedGateGraph,
      currentExpandedParentId: gateParentId,
    });
    expect(externalDeepLink?.nextSelectedNodeId).toBe('tech:playwright');
    expect(externalDeepLink?.nextExpandedParentId).toBe('testing-qa');
  });

  it('computeBlastRadius가 1~3홉 파급과 하드 게이트(SafetyGate) 차단을 정확히 산출한다', () => {
    const blast = computeBlastRadius(CORE_ONTOLOGY_GRAPH, 'case:storage-ledger', 3);
    expect(blast.originNodeId).toBe('case:storage-ledger');
    expect(blast.hopByNodeId.get('case:storage-ledger')).toBe(0);
    expect(blast.nodesByHop[1]!.length).toBeGreaterThan(0);
    expect(blast.blockingGateIds).toContain('gate-sqlite-single-writer');
    expect(blast.totalImpactedCount).toBeGreaterThanOrEqual(5);
    expect(blast.traversedLinkIds.size).toBeGreaterThan(0);

    // 미등록 노드는 안전하게 빈 결과 반환
    const unknown = computeBlastRadius(CORE_ONTOLOGY_GRAPH, 'non-existent-node', 3);
    expect(unknown.totalImpactedCount).toBe(0);
    expect(unknown.blockingGateIds).toEqual([]);
  });

  it('computeShortestPath가 최단 경로·동일 노드 0홉·미연결/미등록 노드를 정확히 처리한다', () => {
    const path = computeShortestPath(CORE_ONTOLOGY_GRAPH, 'frontend', 'plane:L');
    expect(path.found).toBe(true);
    expect(path.nodeIds[0]).toBe('frontend');
    expect(path.nodeIds[path.nodeIds.length - 1]).toBe('plane:L');
    expect(path.steps.length).toBe(path.nodeIds.length - 1);
    expect(path.steps.length).toBeGreaterThanOrEqual(2);

    const same = computeShortestPath(CORE_ONTOLOGY_GRAPH, 'backend', 'backend');
    expect(same.found).toBe(true);
    expect(same.nodeIds).toEqual(['backend']);
    expect(same.steps).toEqual([]);

    const missing = computeShortestPath(CORE_ONTOLOGY_GRAPH, 'backend', 'unknown-target');
    expect(missing.found).toBe(false);
    expect(missing.steps).toEqual([]);

    // 고립 노드가 있는 합성 그래프에서 미연결 검증
    const isolatedGraph = {
      nodes: [
        CORE_ONTOLOGY_GRAPH.nodes[0]!,
        { ...CORE_ONTOLOGY_GRAPH.nodes[1]!, id: 'isolated-node' },
      ],
      links: [],
      nodeById: new Map([
        [CORE_ONTOLOGY_GRAPH.nodes[0]!.id, CORE_ONTOLOGY_GRAPH.nodes[0]!],
        ['isolated-node', { ...CORE_ONTOLOGY_GRAPH.nodes[1]!, id: 'isolated-node' }],
      ]),
    };
    const disconnected = computeShortestPath(
      isolatedGraph,
      CORE_ONTOLOGY_GRAPH.nodes[0]!.id,
      'isolated-node',
    );
    expect(disconnected.found).toBe(false);
  });

  it('filterOntologyGraph가 Object Type · Link Type · 검색어 필터를 일관되게 적용한다', () => {
    const gatesOnly = filterOntologyGraph(CORE_ONTOLOGY_GRAPH, {
      objectTypes: new Set<OntologyObjectType>(['safety_gate']),
      linkTypes: new Set<OntologyLinkType>(['guarded_by']),
      query: '',
    });
    expect(gatesOnly.visibleNodes).toHaveLength(4);
    expect(gatesOnly.visibleLinks).toHaveLength(0);

    const queryMatched = filterOntologyGraph(CORE_ONTOLOGY_GRAPH, {
      objectTypes: new Set<OntologyObjectType>(['station', 'case_area', 'safety_gate', 'plane']),
      linkTypes: new Set<OntologyLinkType>([
        'depends_on',
        'implements',
        'guarded_by',
        'verifies',
        'mitigates',
        'isolates',
      ]),
      query: 'Plane L',
    });
    expect(queryMatched.visibleNodes.some((n) => n.id === 'plane:L')).toBe(true);
    expect(queryMatched.visibleNodes.some((n) => n.id === 'gate-plane-l-lock')).toBe(true);
  });

  it('6단계 진화 타임라인과 4종 Kinetic 시나리오의 모든 참조와 4D 프레임 평가가 무결하다', () => {
    expect(EVOLUTION_PHASES).toHaveLength(6);
    expect(EVOLUTION_PHASES[0]!.startT).toBe(0);
    expect(EVOLUTION_PHASES[EVOLUTION_PHASES.length - 1]!.endT).toBe(100);

    for (const phase of EVOLUTION_PHASES) {
      for (const nid of phase.highlightNodeIds) {
        expect(CORE_ONTOLOGY_GRAPH.nodeById.has(nid), `진화 ${phase.phase}단계 누락 노드: ${nid}`).toBe(
          true,
        );
      }
    }

    const frameStart = evaluate4DFrame(CORE_ONTOLOGY_GRAPH, 'evolution', 5);
    const frameEnd = evaluate4DFrame(CORE_ONTOLOGY_GRAPH, 'evolution', 100);
    expect(frameEnd.activeCount).toBe(34);
    expect(frameStart.activeCount).toBeLessThan(frameEnd.activeCount);

    expect(KINETIC_SCENARIOS.map((s) => s.id)).toEqual([
      'dup-signup-ledger',
      'sqlite-sigbus',
      'unauthorized-live-deploy',
      'external-api-burst',
    ]);

    const coreEdgePairSet = new Set<string>();
    for (const link of CORE_ONTOLOGY_GRAPH.links) {
      coreEdgePairSet.add(`${link.source}::${link.target}`);
      coreEdgePairSet.add(`${link.target}::${link.source}`);
    }

    for (const sc of KINETIC_SCENARIOS) {
      expect(CORE_ONTOLOGY_GRAPH.nodeById.has(sc.originNodeId), `${sc.id} origin`).toBe(true);
      expect(sc.stages).toHaveLength(4);
      expect(sc.stages[0]!.startT).toBe(0);
      expect(sc.stages[3]!.endT).toBe(100);

      for (const gid of sc.guardGateIds) {
        expect(CORE_ONTOLOGY_GRAPH.nodeById.get(gid)?.type, `${sc.id} guard ${gid}`).toBe(
          'safety_gate',
        );
      }

      for (const st of sc.stages) {
        for (const nid of [...st.activeNodeIds, ...st.blockedGateIds, ...st.recoveredNodeIds]) {
          expect(CORE_ONTOLOGY_GRAPH.nodeById.has(nid), `${sc.id} stage ${st.stage} node ${nid}`).toBe(
            true,
          );
        }
        for (const [a, b] of st.impactedEdgePairs) {
          expect(CORE_ONTOLOGY_GRAPH.nodeById.has(a), `${sc.id} edge src ${a}`).toBe(true);
          expect(CORE_ONTOLOGY_GRAPH.nodeById.has(b), `${sc.id} edge dst ${b}`).toBe(true);
          expect(
            coreEdgePairSet.has(`${a}::${b}`),
            `${sc.id} stage ${st.stage} impactedEdgePair가 실제 그래프 링크에 존재해야 함: ${a} <-> ${b}`,
          ).toBe(true);
        }
      }

      // 게이트 차단 단계(t=60)에서 blockedGateIds가 정상 출력됨
      const blockFrame = evaluate4DFrame(CORE_ONTOLOGY_GRAPH, 'kinetic', 60, { scenarioId: sc.id });
      expect(blockFrame.blockedGateIds.length).toBeGreaterThanOrEqual(1);
    }

    // Blast 모드 프레임 평가
    const blast = computeBlastRadius(CORE_ONTOLOGY_GRAPH, 'case:storage-ledger', 3);
    const blastFrame = evaluate4DFrame(CORE_ONTOLOGY_GRAPH, 'blast', 90, { blastResult: blast });
    expect(blastFrame.nodeStatus.get('case:storage-ledger')).toBe('origin');
    expect(blastFrame.blockedGateIds).toContain('gate-sqlite-single-writer');
  });

  it('핵심 척추 링크(isBackbone), 3단계 Focus+Context 가시성, 층간 분해(1.0x~2.2x), 4D 콜아웃 핀을 정확히 산출한다', () => {
    // 1. 핵심 척추 링크 수(20~32 범위) 검증
    const backboneLinks = CORE_ONTOLOGY_GRAPH.links.filter((l) => l.isBackbone);
    expect(backboneLinks.length).toBeGreaterThanOrEqual(20);
    expect(backboneLinks.length).toBeLessThanOrEqual(32);

    const nonBackboneLink = CORE_ONTOLOGY_GRAPH.links.find((l) => !l.isBackbone)!;
    const backboneLink = backboneLinks[0]!;
    expect(nonBackboneLink).toBeDefined();

    // 2. computeLinkVisibilityTier: 기본(미선택) / 전체 링크 / 선택 1홉 / 최단경로 / 4D / 비활성
    expect(
      computeLinkVisibilityTier({
        link: backboneLink,
        linkStatus: 'normal',
        focusNodeId: null,
        showAllLinks: false,
        mode: 'evolution',
      }),
    ).toBe('backbone');

    expect(
      computeLinkVisibilityTier({
        link: nonBackboneLink,
        linkStatus: 'normal',
        focusNodeId: null,
        showAllLinks: false,
        mode: 'evolution',
      }),
    ).toBe('context');

    expect(
      computeLinkVisibilityTier({
        link: nonBackboneLink,
        linkStatus: 'normal',
        focusNodeId: null,
        showAllLinks: true,
        mode: 'evolution',
      }),
    ).toBe('backbone');

    expect(
      computeLinkVisibilityTier({
        link: nonBackboneLink,
        linkStatus: 'normal',
        focusNodeId: nonBackboneLink.source,
        showAllLinks: false,
        mode: 'evolution',
      }),
    ).toBe('active');

    expect(
      computeLinkVisibilityTier({
        link: backboneLink,
        linkStatus: 'normal',
        focusNodeId: 'plane:R',
        showAllLinks: false,
        mode: 'evolution',
      }),
    ).toBe(
      backboneLink.source === 'plane:R' || backboneLink.target === 'plane:R'
        ? 'active'
        : 'context',
    );

    expect(
      computeLinkVisibilityTier({
        link: nonBackboneLink,
        linkStatus: 'path',
        focusNodeId: null,
        showAllLinks: false,
        mode: 'evolution',
        hasActivePath: true,
      }),
    ).toBe('active');

    expect(
      computeLinkVisibilityTier({
        link: nonBackboneLink,
        linkStatus: 'blocked',
        focusNodeId: null,
        showAllLinks: false,
        mode: 'kinetic',
      }),
    ).toBe('active');

    expect(
      computeLinkVisibilityTier({
        link: backboneLink,
        linkStatus: 'inactive',
        focusNodeId: null,
        showAllLinks: true,
        mode: 'evolution',
      }),
    ).toBe('hidden');

    // 3. 층간 분해(computeExplodedY): 1.0x~2.2x 클램프, 단조 증가 및 5개 층 비겹침
    expect(clampExplodeFactor(0.4)).toBe(1.0);
    expect(clampExplodeFactor(3.5)).toBe(2.2);
    expect(clampExplodeFactor(Number.NaN)).toBe(1.0);

    for (const factor of [1.0, 1.4, 1.8, 2.2]) {
      const ys = ONTOLOGY_LAYERS.map((l) => computeExplodedY(l.y, factor));
      for (let i = 0; i < ys.length - 1; i++) {
        // L5(상단) -> L1(하단) 순으로 엄격 감소하며 최소 3.2 * factor 이격 보장
        expect(ys[i]! - ys[i + 1]!).toBeCloseTo(3.2 * factor, 3);
      }
    }
    expect(computeExplodedY(6.4, 1.8)).toBeGreaterThan(computeExplodedY(6.4, 1.0));
    expect(computeExplodedY(-6.4, 1.8)).toBeLessThan(computeExplodedY(-6.4, 1.0));

    // 4. X축 생애주기 레일 6눈금 단조 증가 검증
    expect(LIFECYCLE_AXIS_TICKS.map((t) => t.label)).toEqual([
      '시작',
      '설계',
      '구현',
      '테스트',
      '배포',
      '운영',
    ]);
    for (let i = 0; i < LIFECYCLE_AXIS_TICKS.length - 1; i++) {
      expect(LIFECYCLE_AXIS_TICKS[i + 1]!.x).toBeGreaterThan(LIFECYCLE_AXIS_TICKS[i]!.x);
    }

    // 5. 한글 관계 뱃지 및 4D 단계 콜아웃 핀 생성 검증
    expect(getLinkRelationBadgeLabel(backboneLink, 'blocked')).toBe('게이트 차단');
    expect(getLinkRelationBadgeLabel(backboneLink, 'recovered')).toBe('완화·복구');

    const evoFrame = evaluate4DFrame(CORE_ONTOLOGY_GRAPH, 'evolution', 100);
    expect(evoFrame.callouts).toEqual([]);

    const kineticBlockFrame = evaluate4DFrame(CORE_ONTOLOGY_GRAPH, 'kinetic', 62, {
      scenarioId: 'sqlite-sigbus',
    });
    expect(kineticBlockFrame.callouts.some((c) => c.stepBadge.includes('게이트 차단'))).toBe(true);
    expect(kineticBlockFrame.callouts.some((c) => c.tone === 'origin')).toBe(true);

    const kineticRecoverFrame = evaluate4DFrame(CORE_ONTOLOGY_GRAPH, 'kinetic', 92, {
      scenarioId: 'sqlite-sigbus',
    });
    expect(kineticRecoverFrame.callouts.some((c) => c.stepBadge.includes('복구'))).toBe(true);

    const blast = computeBlastRadius(CORE_ONTOLOGY_GRAPH, 'case:storage-ledger', 3);
    const blastFrame = evaluate4DFrame(CORE_ONTOLOGY_GRAPH, 'blast', 90, { blastResult: blast });
    expect(blastFrame.callouts.some((c) => c.tone === 'origin')).toBe(true);
    expect(blastFrame.callouts.some((c) => c.tone === 'blocked')).toBe(true);
  });

  it('온톨로지 데이터·시나리오에 사적 IP·로컬 경로·시크릿·내부 도구명이 단 1건도 포함되지 않았다', () => {
    const fullPayload = JSON.stringify({
      nodes: CORE_ONTOLOGY_GRAPH.nodes,
      links: CORE_ONTOLOGY_GRAPH.links,
      evolution: EVOLUTION_PHASES,
      kinetic: KINETIC_SCENARIOS,
    });
    const localPathPattern = new RegExp(
      `\\/(?:${['ho', 'me'].join('')}|${['Use', 'rs'].join('')})\\/[a-zA-Z0-9._-]+\\/`,
    );
    const privateIpPattern = new RegExp(
      `\\b${['192', '168'].join('\\.')}\\.\\d+\\.\\d+\\b|\\b10\\.\\d+\\.\\d+\\.\\d+\\b|\\b172\\.(?:1[6-9]|2\\d|3[01])\\.\\d+\\.\\d+\\b`,
    );
    const secretPattern = new RegExp(
      `\\b(?:${['ghp', '_'].join('')}[A-Za-z0-9]{20,}|${['github', '_pat_'].join('')}[A-Za-z0-9_]{20,}|${['sk', '-'].join('')}(?:proj-|live-)?[A-Za-z0-9]{20,}|${['AI', 'za'].join('')}[0-9A-Za-z_-]{20,})\\b`,
    );
    const internalBotPattern = new RegExp(
      `\\b(?:${[
        ['dev', 'orchestrator'].join('-'),
        ['dev', 'reviewer'].join('-'),
        ['decision', 'arbiter'].join('-'),
        ['gon', `${'or'}ca`, 'bots'].join('-'),
        ['Her', 'mes'].join(''),
      ].join('|')})\\b`,
      'i',
    );
    expect(fullPayload).not.toMatch(localPathPattern);
    expect(fullPayload).not.toMatch(privateIpPattern);
    expect(fullPayload).not.toMatch(secretPattern);
    expect(fullPayload).not.toMatch(internalBotPattern);

    // 신규 작성 온톨로지 콘텐츠(기존 기술 카탈로그 ID 목록 제외)에는 내부 플랫폼 약칭도 0건이어야 한다
    const authoredPayload = JSON.stringify({
      nodes: CORE_ONTOLOGY_GRAPH.nodes.map(({ relatedTechIds: _ignored, ...rest }) => rest),
      links: CORE_ONTOLOGY_GRAPH.links,
      evolution: EVOLUTION_PHASES,
      kinetic: KINETIC_SCENARIOS,
    });
    const platformShortPattern = new RegExp(
      `\\b(?:${[['Or', 'ca'].join(''), ['a', 'gy'].join('')].join('|')})\\b`,
      'i',
    );
    expect(authoredPayload).not.toMatch(platformShortPattern);
  });

  it('회귀(#11 GLSL): 커스텀 셰이더 5종에 음수 가능 pow가 없고 극점 atan 가드 및 tonemapping/colorspace 톤 일관성을 보장한다', () => {
    const glass = createGlassDeckShaderMaterial('#38bdf8');
    const fiber = createFiberOpticTubeShaderMaterial('#fde047');
    const fresnel = createFresnelRimShaderMaterial('#38bdf8');
    const shield = createHexShieldDomeShaderMaterial('#f59e0b');
    const shockwave = createShockwaveRingShaderMaterial('#f43f5e');
    const materials = [glass, fiber, fresnel, shield, shockwave];

    try {
      for (const mat of materials) {
        expect(mat.toneMapped).toBe(true);
        expect(mat.fragmentShader).toContain('#include <tonemapping_fragment>');
        expect(mat.fragmentShader).toContain('#include <colorspace_fragment>');
        // 음수 밑 가능성이 있는 pow(a - b, ...) 표현 전면 차단 (PM-02)
        expect(mat.fragmentShader).not.toMatch(/pow\s*\([^,;\n]*-[^,;\n]*,/);
      }

      // 4D 충격파 링: pow 없이 exp(-d * d) 제곱식 + 중심 영벡터 atan 가드
      expect(shockwave.fragmentShader).not.toMatch(/\bpow\s*\(/);
      expect(shockwave.fragmentShader).toContain('exp(-leadDelta * leadDelta)');
      expect(shockwave.fragmentShader).toContain('exp(-secondaryDelta * secondaryDelta)');
      expect(shockwave.fragmentShader).toMatch(
        /length\s*\(\s*centered\s*\)\s*<\s*1e-5\s*\?\s*0\.0\s*:\s*atan\s*\(\s*centered\.y\s*,\s*centered\.x\s*\)/,
      );

      // 하드 게이트 쉴드 돔: pow 없이 곱셈식 + 극점 length(vLocalPos.xz) < 1e-5 가드
      expect(shield.fragmentShader).not.toMatch(/\bpow\s*\(/);
      expect(shield.fragmentShader).toMatch(
        /length\s*\(\s*vLocalPos\.xz\s*\)\s*<\s*1e-5\s*\?\s*0\.0\s*:\s*atan\s*\(\s*vLocalPos\.z\s*,\s*vLocalPos\.x\s*\)/,
      );
    } finally {
      for (const mat of materials) {
        mat.dispose();
      }
    }
  });

  it('회귀(#11 2.5D 조작): 드래그 yaw 방향이 WebGL과 일치하고 yaw 회전 반영 팬이 모든 방위각에서 화면 좌우로 이동한다', () => {
    // 오른쪽 드래그(dx > 0) -> yaw 감소 (ThreeOntologyCanvas / OrbitControls와 동일 부호)
    const dragRight = computeOrbitDragDelta(50, 0, 0.4);
    const dragLeft = computeOrbitDragDelta(-50, 0, 0.4);
    expect(dragRight.dYaw).toBeLessThan(0);
    expect(dragLeft.dYaw).toBeGreaterThan(0);
    expect(dragRight.dYaw).toBeCloseTo(-dragLeft.dYaw, 8);

    // pitch 클램프 경계 유지
    expect(computeOrbitDragDelta(0, 1000, 0.5).nextPitch).toBe(1.22);
    expect(computeOrbitDragDelta(0, -1000, -0.5).nextPitch).toBe(-1.18);

    // 임의 방위각(yaw)에서 오른쪽 팬(dx > 0)이 화면 x1만 +dx*scale 만큼 이동하고 깊이 z1은 불변(0)
    const dx = 40;
    const dy = -18;
    const scale = 0.05;
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.73, -1.25]) {
      const delta = computeYawRotatedPanDelta(dx, dy, yaw, scale);
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      // target이 delta만큼 이동할 때 월드 점 p의 화면 수평(x1) 및 깊이(z1) 변화량:
      // Δx1 = (-delta.x) * cosY - (-delta.z) * sinY, Δz1 = (-delta.x) * sinY + (-delta.z) * cosY
      const deltaScreenX = -delta.x * cosY + delta.z * sinY;
      const deltaScreenDepth = -delta.x * sinY - delta.z * cosY;
      expect(deltaScreenX).toBeCloseTo(dx * scale, 8);
      expect(deltaScreenDepth).toBeCloseTo(0, 8);
      expect(delta.y).toBeCloseTo(dy * scale, 8);
    }

    // 2.5D 폴백 캔버스의 reduced-motion 1프레임 즉시 재그리기 및 패시브 휠/컨텍스트메뉴/리스너 해제 점검
    const fallbackSrc = readFileSync(
      path.resolve('src/components/ontology/Fallback25DOntologyCanvas.tsx'),
      'utf8',
    );
    expect(fallbackSrc).toContain('computeOrbitDragDelta(');
    expect(fallbackSrc).toContain('computeYawRotatedPanDelta(');
    expect(fallbackSrc).toContain('scheduleRender');
    expect(fallbackSrc).toContain("canvas.addEventListener('wheel', onWheel, { passive: false })");
    expect(fallbackSrc).toContain("canvas.addEventListener('contextmenu', onContextMenu)");
    expect(fallbackSrc).toContain("canvas.removeEventListener('wheel', onWheel)");
    expect(fallbackSrc).toContain("canvas.removeEventListener('contextmenu', onContextMenu)");
  });

  it('회귀(#11 성능·정리): prefers-reduced-motion 즉시 스냅, 인플레이스 분해 갱신, OutputPass.dispose() 및 컨텍스트 해제를 보장한다', () => {
    expect(resolveCameraLerpFactor(true, 0.12)).toBe(1.0);
    expect(resolveCameraLerpFactor(true, 0.14)).toBe(1.0);
    expect(resolveCameraLerpFactor(false, 0.12)).toBe(0.12);

    const threeSrc = readFileSync(
      path.resolve('src/components/ontology/ThreeOntologyCanvas.tsx'),
      'utf8',
    );
    expect(threeSrc).toContain("scene.background = new THREE.Color('#050a14')");
    expect(threeSrc).toContain('resolveCameraLerpFactor(cur.reducedMotion');
    expect(threeSrc).toContain('updateActiveTubeGeometryInPlace(');
    expect(threeSrc).toContain('instanceStart.data.needsUpdate = true');
    expect(threeSrc).not.toMatch(/syncActiveTubes\([^)]*explode/);
    expect(threeSrc).toContain('outputPass.dispose()');
    expect(threeSrc).toContain('bloomPass.dispose()');
    expect(threeSrc).toContain('composer.dispose()');
    expect(threeSrc).toContain('envRT.dispose()');
    expect(threeSrc).toContain('pmremGenerator.dispose()');
    expect(threeSrc).toContain('renderer.dispose()');
    expect(threeSrc).toContain('renderer.forceContextLoss()');
    expect(threeSrc.indexOf("canvas.removeEventListener('webglcontextlost', onContextLost)")).toBeLessThan(
      threeSrc.indexOf('renderer.forceContextLoss()'),
    );

    const workbenchSrc = readFileSync(
      path.resolve('src/components/OntologyWorkbenchView.tsx'),
      'utf8',
    );
    expect(workbenchSrc).toContain("getExtension('WEBGL_lose_context')?.loseContext()");
  });

  it('회귀(#11 접근성): aria-live 텔레메트리 영역에서 분해 배율 pill을 분리하고 캔버스 보조 라벨·모바일 스크롤 안내를 제공한다', () => {
    const html = renderToStaticMarkup(
      createElement(OntologyWorkbenchView, {
        onSyncUrlState: () => {},
        onJumpToStation: () => {},
        onJumpToCaseArea: () => {},
        onJumpToTech: () => {},
      }),
    );

    // 1) 바깥 onto-telemetry-bar에는 aria-live가 없고, 내부 onto-telemetry-live에만 aria-live="polite" 존재
    expect(html).toContain('<div class="onto-telemetry-bar"><div class="onto-telemetry-live"');
    expect(html).toContain('class="onto-telemetry-live" role="status" aria-live="polite"');

    // 2) 소스 구조상 분해 배율 pill(data-explode-pill)이 onto-telemetry-live 닫힘 태그 바깥에 위치
    const workbenchSrc = readFileSync(
      path.resolve('src/components/OntologyWorkbenchView.tsx'),
      'utf8',
    );
    const liveStart = workbenchSrc.indexOf('className="onto-telemetry-live"');
    const liveClose = workbenchSrc.indexOf('</div>', liveStart);
    const explodePillPos = workbenchSrc.indexOf('data-explode-pill="true"');
    expect(liveStart).toBeGreaterThan(-1);
    expect(liveClose).toBeGreaterThan(liveStart);
    expect(explodePillPos).toBeGreaterThan(liveClose);

    // 3) 4D 재생 중 aria-live="off" 전환 가드 유지 (PM-07)
    expect(workbenchSrc).toContain("aria-live={isPlaying ? 'off' : 'polite'}");

    // 4) 캔버스 region role · aria-label · aria-describedby 및 모바일 스크롤 안내 존재
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="5층 AI 소프트웨어 아키텍처 2.5D 경량 온톨로지 뷰포트');
    expect(html).toContain(
      'aria-describedby="ontology-canvas-a11y-desc ontology-controls-hint ontology-mobile-scroll-hint"',
    );
    expect(html).toContain('id="ontology-canvas-a11y-desc"');
    expect(html).toContain('id="ontology-controls-hint"');
    expect(html).toContain('id="ontology-mobile-scroll-hint"');
    expect(html).toContain('세로 스와이프로 페이지 스크롤');

    // 5) 모바일/터치 뷰포트 스크롤 트랩 방지 CSS 규칙 존재
    const cssSrc = readFileSync(path.resolve('src/styles/ontology.css'), 'utf8');
    expect(cssSrc).toContain('touch-action: pan-y;');
  });
});
