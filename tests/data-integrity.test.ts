import { describe, expect, it } from 'vitest';
import {
  ATLAS_DATA,
  GOAL_BY_ID,
  LINE_BY_ID,
  PRIORITY_BY_ID,
  searchAtlas,
  SOURCE_BY_ID,
  STATION_BY_ID,
  TECH_BY_ID,
} from '../src/data';
import { isValidOfficialHttpsUrl } from '../src/utils/weeklyRefresh';

describe('AI Dev Atlas 데이터 무결성 및 전 범위 검증', () => {
  it('모든 엔터티 ID가 고유하고 17개 분야·12단계·15개 핵심 우선순위·7단계 선택 가이드가 모두 유효하다', () => {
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
    checkUnique(ATLAS_DATA.corePriorities.map((p) => p.id), 'corePriorities');
    checkUnique(ATLAS_DATA.sources.map((s) => s.id), 'sources');
    checkUnique(ATLAS_DATA.changeLog.map((c) => c.id), 'changeLog');

    expect(ATLAS_DATA.stations).toHaveLength(17);
    expect(ATLAS_DATA.stages).toHaveLength(12);
    expect(ATLAS_DATA.corePriorities).toHaveLength(15);
    expect(ATLAS_DATA.growthStages).toHaveLength(7);

    for (const prio of ATLAS_DATA.corePriorities) {
      expect(STATION_BY_ID.has(prio.stationId), `priority ${prio.id} station`).toBe(true);
      expect(TECH_BY_ID.has(prio.techId), `priority ${prio.id} tech`).toBe(true);
    }

    for (const g of ATLAS_DATA.growthStages) {
      for (const sid of g.keyStationIds) {
        expect(STATION_BY_ID.has(sid), `growth ${g.level} station ${sid}`).toBe(true);
      }
    }
  });

  it('모든 호선·역·기술·목표·단계·출처·변경이력의 참조 ID가 유효하고 필수 필드를 충족한다', () => {
    const coveredByLines = new Set<string>();
    for (const line of ATLAS_DATA.lines) {
      for (const sid of line.stationIds) {
        expect(STATION_BY_ID.has(sid)).toBe(true);
        coveredByLines.add(sid);
      }
    }
    expect(coveredByLines.size).toBe(17);

    const coveredByStages = new Set<string>();
    for (const stage of ATLAS_DATA.stages) {
      for (const sid of stage.stationIds) {
        expect(STATION_BY_ID.has(sid)).toBe(true);
        coveredByStages.add(sid);
      }
      for (const pid of stage.priorityIds) {
        expect(PRIORITY_BY_ID.has(pid), `stage ${stage.stageNumber} priority ${pid}`).toBe(true);
      }
    }
    expect(coveredByStages.size).toBe(17);

    for (const station of ATLAS_DATA.stations) {
      expect(LINE_BY_ID.has(station.lineId)).toBe(true);
      expect(station.plainSummary.trim().length).toBeGreaterThan(10);
      expect(station.deliverable.trim().length).toBeGreaterThan(5);
      expect(station.whyNextMatters.trim().length).toBeGreaterThan(10);
      expect(station.concreteExample.trim().length).toBeGreaterThan(10);
      expect(station.techIds.length).toBeGreaterThanOrEqual(5);

      for (const fid of station.featuredTechIds) {
        expect(TECH_BY_ID.has(fid), `${station.id} featuredTech ${fid}`).toBe(true);
        expect(
          station.techIds.includes(fid),
          `${station.id} featuredTech ${fid} must belong to station`,
        ).toBe(true);
      }

      const correctCount = station.practice.options.filter((o) => o.isCorrect).length;
      expect(correctCount, `${station.id} 실습 정답 개수`).toBe(1);
      for (const opt of station.practice.options) {
        expect(opt.feedback.trim().length).toBeGreaterThan(5);
      }

      for (const srcId of station.sourceIds) {
        expect(SOURCE_BY_ID.has(srcId), `${station.id} source ${srcId}`).toBe(true);
      }
    }

    for (const tech of ATLAS_DATA.technologies) {
      expect(tech.summary.trim().length, `${tech.id} summary`).toBeGreaterThan(8);
      expect(tech.whenToUse.trim().length, `${tech.id} whenToUse`).toBeGreaterThan(8);
      expect(SOURCE_BY_ID.has(tech.sourceId), `${tech.id} sourceId ${tech.sourceId}`).toBe(true);
      expect(tech.stationIds.length).toBeGreaterThanOrEqual(1);
      for (const sid of tech.stationIds) {
        expect(STATION_BY_ID.has(sid), `tech ${tech.id} -> ${sid}`).toBe(true);
      }
    }

    for (const goal of ATLAS_DATA.goals) {
      expect(goal.steps.length).toBeGreaterThanOrEqual(5);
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
      expect(isValidOfficialHttpsUrl(src.url), `출처 URL: ${src.url}`).toBe(true);
      expect(/^\d{4}-\d{2}-\d{2}$/.test(src.lastVerifiedAt)).toBe(true);
    }

    for (const entry of ATLAS_DATA.changeLog) {
      for (const srcId of entry.sourceIds) expect(SOURCE_BY_ID.has(srcId)).toBe(true);
      for (const sid of entry.impactedStationIds) expect(STATION_BY_ID.has(sid)).toBe(true);
      for (const gid of entry.impactedGoalIds) expect(GOAL_BY_ID.has(gid)).toBe(true);
    }
  });

  it('17개 분야 원본 개념 및 추가 예시 도구가 뭉뚱그려지지 않고 별칭 포함 검색으로 모두 조회된다', () => {
    // 서로 다른 기술이 개별 항목으로 분리되어 있는지 확인
    expect(TECH_BY_ID.has('react')).toBe(true);
    expect(TECH_BY_ID.has('vue')).toBe(true);
    expect(TECH_BY_ID.has('svelte')).toBe(true);
    expect(TECH_BY_ID.has('playwright')).toBe(true);
    expect(TECH_BY_ID.has('cypress')).toBe(true);
    expect(TECH_BY_ID.has('aws')).toBe(true);
    expect(TECH_BY_ID.has('gcp')).toBe(true);
    expect(TECH_BY_ID.has('azure')).toBe(true);

    // 중복 기술 1회 정의 교차 연결 확인
    expect(TECH_BY_ID.get('zod')?.stationIds).toEqual(expect.arrayContaining(['frontend', 'backend']));
    expect(TECH_BY_ID.get('docker')?.stationIds).toEqual(
      expect.arrayContaining(['deployment', 'dev-environment']),
    );
    expect(TECH_BY_ID.get('langfuse')?.stationIds).toEqual(
      expect.arrayContaining(['operations-observability', 'testing-qa', 'ai-product']),
    );

    const requiredTerms = [
      // 개발·설계
      'VS Code', 'GitHub CLI', 'Node.js', 'pnpm', 'npm', 'Cargo', 'uv', 'Docker', 'tmux', 'Orca', 'dbdiagram.io',
      'ChatGPT', 'Codex', 'Claude Code', 'Gemini CLI', 'Antigravity', 'Copilot', 'Cursor', 'Ollama', 'OpenRouter', 'LiteLLM',
      'Mermaid', 'Excalidraw', 'Draw.io', 'PlantUML', 'Figma', 'OpenAPI', 'Swagger',
      // UI
      'shadcn/ui', 'Radix UI', 'Design Token', 'Component Library', 'Zustand', 'Redux Toolkit',
      'TanStack Query', 'React Hook Form', 'Zod', 'React Router', 'ECharts', 'D3.js', 'Recharts',
      'Lightweight Charts', 'React Native', 'Flutter', 'Tauri', 'Electron', 'WCAG', 'SSR', 'SSG',
      // 백엔드·데이터
      'Async/Await', 'Event Loop', 'Thread', 'Mutex', 'Lock', 'Serde', 'Cron', 'systemd Timer',
      'RabbitMQ', 'Kafka', 'NATS', 'Prisma', 'Drizzle', 'SQLx', 'Time Series DB', '멱등성', 'ACID',
      // 에이전트
      'Codex SDK', 'OpenAI Agents SDK', 'Claude Agent SDK', 'LangGraph', 'LangChain',
      'Google ADK', 'CrewAI', 'n8n', 'Dify', 'Playwright', 'MCP Server', 'A2A', 'AGENTS.md',
      // QA·보안
      'Vitest', 'Jest', 'pytest', 'cargo test', 'Cypress', 'Postman', 'Bruno', 'curl', 'k6', 'Locust',
      'Storybook', 'Chromatic', 'Promptfoo', 'Langfuse', 'ESLint', 'Biome', 'Prettier', 'Clippy',
      'Ruff', 'SonarQube', 'CodeQL', 'Dependabot', 'Renovate', 'Trivy', 'Infisical', 'Vault', 'SBOM', 'OWASP',
      // 인프라·운영·최적화·AI제품·관리
      'Ubuntu', 'Debian', 'Bind Mount', 'UFW', 'nftables', 'Nginx', 'Caddy', 'Traefik', "Let's Encrypt",
      'WireGuard', 'Tailscale', 'AWS', 'GCP', 'Azure', 'Terraform', 'OpenTofu', 'K3s', 'Helm',
      'Loki', 'Elasticsearch', 'Tempo', 'Jaeger', 'Sentry', 'Uptime Kuma', 'Slack', 'Telegram', 'Discord',
      'Log Rotation', 'OpenTelemetry', 'Prometheus', 'Grafana', 'RTO', 'FinOps', 'GraphRAG', 'QLoRA', 'LLMOps', 'DoD',
    ];

    for (const term of requiredTerms) {
      const res = searchAtlas(term, 'all');
      expect(res.matchedTechs.length, `검색 누락 항목: ${term}`).toBeGreaterThan(0);
    }
  });

  it('역방향 중복 저장 복구 경로가 재현→멱등성→DB제약→회귀테스트→운영검증 순서로 연결된다', () => {
    const incident = GOAL_BY_ID.get('goal-incident-duplicate-signup');
    expect(incident?.direction).toBe('reverse');
    expect(incident?.steps.map((s) => s.stationId)).toEqual([
      'incident-recovery',
      'backend',
      'data-storage',
      'testing-qa',
      'operations-observability',
    ]);
  });

  it('공개 데이터 원본에 사적 경로·내부 IP·비밀 토큰·시험 픽스처 값이 섞이지 않았다', () => {
    const serialized = JSON.stringify(ATLAS_DATA);
    expect(serialized).not.toMatch(
      /\/(?:home|Users)\/[a-zA-Z0-9._-]+\/|\b192\.168\.\d+\.\d+\b|\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-(?:proj-|live-)?[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,})\b/,
    );
    expect(serialized).not.toContain('sample-changed');
    expect(serialized).not.toContain('example.org');
  });
});
