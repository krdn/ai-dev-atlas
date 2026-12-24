import { describe, expect, it } from 'vitest';
import {
  ATLAS_DATA,
  GOAL_BY_ID,
  LINE_BY_ID,
  searchAtlas,
  SOURCE_BY_ID,
  STATION_BY_ID,
  TECH_BY_ID,
} from '../src/data';
import { isValidOfficialHttpsUrl } from '../src/utils/weeklyRefresh';

describe('AI Dev Atlas 데이터 무결성', () => {
  it('모든 엔터티의 ID가 고유하고 17개 분야·12단계가 빠짐없이 존재한다', () => {
    const checkUnique = (ids: string[], label: string) => {
      const seen = new Set<string>();
      for (const id of ids) {
        expect(seen.has(id), `${label} 중복 ID: ${id}`).toBe(false);
        seen.add(id);
      }
    };

    checkUnique(ATLAS_DATA.lines.map((l) => l.id), 'lines');
    checkUnique(ATLAS_DATA.stations.map((s) => s.id), 'stations');
    checkUnique(ATLAS_DATA.technologies.map((t) => t.id), 'technologies');
    checkUnique(ATLAS_DATA.goals.map((g) => g.id), 'goals');
    checkUnique(ATLAS_DATA.sources.map((s) => s.id), 'sources');
    checkUnique(ATLAS_DATA.changeLog.map((c) => c.id), 'changeLog');

    expect(ATLAS_DATA.stations).toHaveLength(17);
    expect(ATLAS_DATA.stations.map((s) => s.order)).toEqual(
      Array.from({ length: 17 }, (_, i) => i + 1),
    );
    expect(ATLAS_DATA.stages).toHaveLength(12);
    expect(ATLAS_DATA.stages.map((s) => s.stageNumber)).toEqual(
      Array.from({ length: 12 }, (_, i) => i + 1),
    );
  });

  it('모든 호선·역·기술·목표·단계·출처·변경이력의 참조 ID가 유효하고 양방향 일관성을 유지한다', () => {
    const coveredByLines = new Set<string>();
    for (const line of ATLAS_DATA.lines) {
      for (const sid of line.stationIds) {
        expect(STATION_BY_ID.has(sid), `존재하지 않는 line stationId: ${sid}`).toBe(true);
        coveredByLines.add(sid);
      }
    }
    expect(coveredByLines.size).toBe(17);

    const coveredByStages = new Set<string>();
    for (const stage of ATLAS_DATA.stages) {
      for (const sid of stage.stationIds) {
        expect(STATION_BY_ID.has(sid), `존재하지 않는 stage stationId: ${sid}`).toBe(true);
        coveredByStages.add(sid);
      }
    }
    expect(coveredByStages.size).toBe(17);

    for (const station of ATLAS_DATA.stations) {
      expect(LINE_BY_ID.has(station.lineId)).toBe(true);
      expect(station.stageNumber).toBeGreaterThanOrEqual(1);
      expect(station.stageNumber).toBeLessThanOrEqual(12);
      expect(station.plainSummary.trim().length).toBeGreaterThan(10);
      expect(station.deliverable.trim().length).toBeGreaterThan(5);
      expect(station.whyNextMatters.trim().length).toBeGreaterThan(10);
      expect(station.concreteExample.trim().length).toBeGreaterThan(10);
      expect(station.humanJudgement.length).toBeGreaterThanOrEqual(2);
      expect(station.aiDelegation.length).toBeGreaterThanOrEqual(2);

      // 실습 문항: 정확히 1개 정답, 모든 선택지 피드백 필수
      const correctCount = station.practice.options.filter((o) => o.isCorrect).length;
      expect(correctCount, `${station.id} 실습 정답 개수`).toBe(1);
      for (const opt of station.practice.options) {
        expect(opt.feedback.trim().length, `${station.id}:${opt.id} 피드백`).toBeGreaterThan(5);
      }
      expect(station.practice.successEvidence.trim().length).toBeGreaterThan(5);

      for (const pre of station.prerequisites) {
        expect(STATION_BY_ID.has(pre), `${station.id} 선행 역 누락: ${pre}`).toBe(true);
      }
      for (const nxt of station.nextStations) {
        expect(STATION_BY_ID.has(nxt), `${station.id} 후속 역 누락: ${nxt}`).toBe(true);
      }
      for (const tid of station.techIds) {
        const tech = TECH_BY_ID.get(tid);
        expect(tech, `${station.id} 기술 ID 누락: ${tid}`).toBeDefined();
        expect(
          tech?.stationIds.includes(station.id),
          `양방향 불일치: station ${station.id} -> tech ${tid}`,
        ).toBe(true);
      }
      expect(station.sourceIds.length).toBeGreaterThanOrEqual(1);
      for (const srcId of station.sourceIds) {
        expect(SOURCE_BY_ID.has(srcId), `${station.id} 출처 ID 누락: ${srcId}`).toBe(true);
      }
    }

    for (const tech of ATLAS_DATA.technologies) {
      expect(tech.stationIds.length).toBeGreaterThanOrEqual(1);
      for (const sid of tech.stationIds) {
        const station = STATION_BY_ID.get(sid);
        expect(station, `tech ${tech.id} -> station ${sid}`).toBeDefined();
        expect(
          station?.techIds.includes(tech.id),
          `양방향 불일치: tech ${tech.id} -> station ${sid}`,
        ).toBe(true);
      }
    }

    for (const goal of ATLAS_DATA.goals) {
      expect(goal.steps.length).toBeGreaterThanOrEqual(4);
      for (const step of goal.steps) {
        expect(STATION_BY_ID.has(step.stationId), `goal ${goal.id} station ${step.stationId}`).toBe(
          true,
        );
        for (const tid of step.focusTechIds) {
          expect(TECH_BY_ID.has(tid), `goal ${goal.id} focusTech ${tid}`).toBe(true);
        }
      }
    }

    for (const src of ATLAS_DATA.sources) {
      expect(isValidOfficialHttpsUrl(src.url), `잘못된 출처 URL: ${src.url}`).toBe(true);
      expect(/^\d{4}-\d{2}-\d{2}$/.test(src.lastVerifiedAt)).toBe(true);
      for (const sid of src.impactedStationIds) {
        expect(STATION_BY_ID.has(sid), `source ${src.id} impacted station ${sid}`).toBe(true);
      }
    }

    for (const entry of ATLAS_DATA.changeLog) {
      for (const srcId of entry.sourceIds) {
        expect(SOURCE_BY_ID.has(srcId)).toBe(true);
      }
      for (const sid of entry.impactedStationIds) {
        expect(STATION_BY_ID.has(sid)).toBe(true);
      }
      for (const gid of entry.impactedGoalIds) {
        expect(GOAL_BY_ID.has(gid)).toBe(true);
      }
    }
  });

  it('중복 기술은 1회 정의되어 여러 분야 역에 교차 연결되고, 핵심 한/영 약칭이 모두 검색된다', () => {
    expect(TECH_BY_ID.get('typescript')?.stationIds).toContain('frontend');
    expect(TECH_BY_ID.get('typescript')?.stationIds).toContain('backend');
    expect(TECH_BY_ID.get('linux-shell-ssh')?.stationIds).toContain('dev-environment');
    expect(TECH_BY_ID.get('linux-shell-ssh')?.stationIds).toContain('deployment');
    expect(TECH_BY_ID.get('ai-evals')?.stationIds.length).toBeGreaterThanOrEqual(3);

    const requiredSearchTerms = [
      'LLM',
      'Ollama',
      'PRD',
      'ERD',
      'C4',
      'ADR',
      'Mermaid',
      'SemVer',
      'bisect',
      'Zod',
      'WCAG',
      'SSR',
      'Axum',
      '멱등성',
      'OIDC',
      'ABAC',
      'SQLx',
      'ACID',
      'MCP',
      'AGENTS.md',
      'RAG',
      'A2A',
      'Playwright',
      'k6',
      'OWASP',
      'ASVS',
      'SBOM',
      '프롬프트 주입',
      'GitHub Actions',
      'GitOps',
      'Docker',
      'systemd',
      'Kubernetes',
      'OpenTelemetry',
      'SLI',
      '런북',
      'RTO',
      '데이터 대사',
      'FinOps',
      'GraphRAG',
      'QLoRA',
      'LLMOps',
      '칸반',
    ];

    for (const term of requiredSearchTerms) {
      const result = searchAtlas(term, 'all');
      expect(
        result.matchedTechs.length + result.matchedStationIds.size,
        `검색어 누락: ${term}`,
      ).toBeGreaterThan(0);
    }
  });

  it('역방향 사고 복구(신청 중복 저장) 경로가 재현→멱등성→DB제약→회귀테스트→운영검증 순서로 연결된다', () => {
    const incident = GOAL_BY_ID.get('goal-incident-duplicate-signup');
    expect(incident).toBeDefined();
    expect(incident?.direction).toBe('reverse');
    expect(incident?.steps.map((s) => s.stationId)).toEqual([
      'incident-recovery',
      'backend',
      'data-storage',
      'testing-qa',
      'operations-observability',
    ]);
  });

  it('공개 데이터 원본에 개인 경로·내부 IP·비밀 토큰·시험 픽스처 값이 섞이지 않았다', () => {
    const serialized = JSON.stringify(ATLAS_DATA);
    expect(serialized).not.toMatch(
      /\/(?:home|Users)\/[a-zA-Z0-9._-]+\/|\b192\.168\.\d+\.\d+\b|\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-(?:proj-|live-)?[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,})\b/,
    );
    expect(serialized).not.toContain('sample-changed');
    expect(serialized).not.toContain('example.org');
  });
});
