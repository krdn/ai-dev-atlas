import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ATLAS_DATA,
  CASE_STUDY_BY_ID,
  getCaseStudyAreasByStation,
  getCaseStudyAreasByTech,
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
    expect(ATLAS_DATA.technologies).toHaveLength(352);

    // 17개 역 자가 실습의 정답 위치가 한 자리(예: 모두 b)에 고정되지 않고 a/b/c에 고르게 분포하는지 확인
    const correctPosCounts: Record<string, number> = { a: 0, b: 0, c: 0 };
    for (const station of ATLAS_DATA.stations) {
      const correctOpt = station.practice.options.find((o) => o.isCorrect);
      expect(correctOpt).toBeDefined();
      correctPosCounts[correctOpt!.id] = (correctPosCounts[correctOpt!.id] ?? 0) + 1;
    }
    expect(correctPosCounts.a).toBeGreaterThanOrEqual(4);
    expect(correctPosCounts.b).toBeGreaterThanOrEqual(4);
    expect(correctPosCounts.c).toBeGreaterThanOrEqual(4);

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

    const seenUrls = new Set<string>();
    for (const src of ATLAS_DATA.sources) {
      expect(isValidOfficialHttpsUrl(src.url), `출처 URL: ${src.url}`).toBe(true);
      expect(seenUrls.has(src.url), `중복 출처 URL: ${src.url}`).toBe(false);
      seenUrls.add(src.url);
      expect(
        src.impactedStationIds.length,
        `미사용 고아 출처: ${src.id}`,
      ).toBeGreaterThanOrEqual(1);
      if (src.verificationStatus === 'verified') {
        expect(src.lastVerifiedAt, `verified 출처 확인일 누락: ${src.id}`).not.toBeNull();
        expect(/^\d{4}-\d{2}-\d{2}$/.test(src.lastVerifiedAt ?? '')).toBe(true);
      } else {
        expect(
          src.lastVerifiedAt,
          `미확인/접근제한 출처(${src.id})는 확인일을 과장 표기하면 안 됩니다`,
        ).toBeNull();
      }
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

  it('회귀 검증: 개별 도구(SQLx·Cargo·cargo test·Figma·Playwright 등)는 분야 대표 자료가 아닌 전용 공식 원문에 연결된다', () => {
    // 모든 선택 도구(kind === 'tool')는 공식 원문(official)으로 연결되어야 함
    for (const tech of ATLAS_DATA.technologies) {
      if (tech.kind === 'tool') {
        expect(tech.sourceRelation, `도구 ${tech.id}는 official이어야 함`).toBe('official');
      }
    }

    const assertToolSource = (
      techId: string,
      expectedUrl: string,
      forbiddenSubstrings: string[] = [],
    ) => {
      const tech = TECH_BY_ID.get(techId);
      expect(tech, `기술 누락: ${techId}`).toBeDefined();
      const src = SOURCE_BY_ID.get(tech!.sourceId);
      expect(src, `출처 누락: ${techId} -> ${tech!.sourceId}`).toBeDefined();
      expect(tech!.sourceRelation, `${techId} sourceRelation`).toBe('official');
      expect(src!.verificationStatus, `${techId} 출처 확인 상태`).toBe('verified');
      expect(src!.url, `${techId} 공식 URL 불일치`).toBe(expectedUrl);
      for (const bad of forbiddenSubstrings) {
        expect(src!.url, `${techId}에 부적절한 URL(${bad}) 연결됨`).not.toContain(bad);
      }
    };

    // 소유자·총괄이 직접 발견한 실제 오류 4건 + 대조군 Playwright
    assertToolSource('sqlx', 'https://docs.rs/sqlx/latest/sqlx/', ['postgresql.org']);
    assertToolSource('cargo', 'https://doc.rust-lang.org/cargo/', ['github.com/en/actions']);
    assertToolSource('cargo-test', 'https://doc.rust-lang.org/cargo/commands/cargo-test.html', [
      'github.com/en/actions',
    ]);
    assertToolSource(
      'figma',
      'https://help.figma.com/hc/en-us/categories/360002042553-Figma-Design',
      ['umd.edu'],
    );
    assertToolSource('playwright', 'https://playwright.dev/docs/intro');

    // Cargo 설명이 패키지·빌드 시스템(Cargo)과 툴체인 관리자(rustup)를 혼동하지 않는지 검증
    const cargo = TECH_BY_ID.get('cargo')!;
    expect(cargo.summary).toContain('패키지 매니저');
    expect(cargo.summary).toContain('빌드');
    expect(cargo.summary).toContain('rustup');

    // 주요 도구 공식 원문 교차 검증
    assertToolSource('cursor', 'https://cursor.com/', ['grok.com']);
    assertToolSource('codex', 'https://github.com/openai/codex', ['learn.chatgpt.com']);
    assertToolSource('claude-code', 'https://code.claude.com/docs/en/overview');
    assertToolSource('recharts', 'https://github.com/recharts/recharts');
    assertToolSource('trivy', 'https://trivy.dev/docs/latest/guide/');
    assertToolSource('sqlite', 'https://www.sqlite.org/docs.html');
    assertToolSource('prisma', 'https://www.prisma.io/docs');
    assertToolSource('drizzle', 'https://orm.drizzle.team/docs/overview');
    assertToolSource('vitest', 'https://vitest.dev/guide/');
    assertToolSource('jest', 'https://jestjs.io/docs/getting-started');
    assertToolSource('pytest', 'https://docs.pytest.org/en/stable/');
    assertToolSource('terraform', 'https://developer.hashicorp.com/terraform/docs');
    assertToolSource('prometheus', 'https://prometheus.io/docs/introduction/overview/');
    assertToolSource('grafana', 'https://grafana.com/docs/grafana/latest/');
    assertToolSource('sentry', 'https://docs.sentry.io/');
    assertToolSource('langfuse', 'https://langfuse.com/docs');
    assertToolSource('infisical', 'https://infisical.com/docs/documentation/getting-started/introduction');
    assertToolSource('hashicorp-vault', 'https://developer.hashicorp.com/vault/docs');
    assertToolSource('nginx', 'https://nginx.org/en/docs/');
    assertToolSource('caddy', 'https://caddyserver.com/docs/');
    assertToolSource('traefik', 'https://doc.traefik.io/traefik/');
    assertToolSource('tailscale', 'https://tailscale.com/kb');
    assertToolSource('wireguard', 'https://www.wireguard.com/');
    assertToolSource('n8n', 'https://docs.n8n.io/');
    assertToolSource('dify', 'https://docs.dify.ai/');
    assertToolSource('langgraph', 'https://langchain-ai.github.io/langgraph/');
    assertToolSource('mariadb', 'https://mariadb.org/documentation/');
    assertToolSource('valkey', 'https://valkey.io/topics/');

    // 서로 다른 제품을 별칭으로 합치지 않았는지, AI 심사 별칭 중복이 정리되었는지 검증
    expect(TECH_BY_ID.get('mysql')?.aliases).not.toContain('MariaDB');
    expect(TECH_BY_ID.get('redis')?.aliases).not.toContain('Valkey');
    expect(TECH_BY_ID.get('ai-evals')?.aliases).not.toContain('AI 심사');
    expect(TECH_BY_ID.get('llm-judge-eval-dataset')?.aliases).toContain('AI 심사');

    // 분야 대표 자료의 무관한 역 일괄 대입이 제거되었는지 검증
    expect(STATION_BY_ID.get('discovery-planning')?.sourceIds).not.toContain('src-shneiderman-1996');
    expect(STATION_BY_ID.get('dev-environment')?.sourceIds).not.toContain('src-github-actions');
    expect(STATION_BY_ID.get('project-management')?.sourceIds).not.toContain('src-github-actions');
  });

  it('출처 총 개수(227건)·상태 분포(226 verified / 1 restricted / 0 unverified)와 기준선 파일이 정확히 일치한다', () => {
    expect(ATLAS_DATA.sources).toHaveLength(227);

    const verifiedSources = ATLAS_DATA.sources.filter((s) => s.verificationStatus === 'verified');
    const restrictedSources = ATLAS_DATA.sources.filter(
      (s) => s.verificationStatus === 'restricted',
    );
    const unverifiedSources = ATLAS_DATA.sources.filter(
      (s) => s.verificationStatus === 'unverified',
    );

    expect(verifiedSources).toHaveLength(226);
    expect(restrictedSources.map((s) => s.id)).toEqual(['src-nesbit-adesope-2006']);
    expect(unverifiedSources).toHaveLength(0);

    for (const src of ATLAS_DATA.sources) {
      if (src.allowedRedirectHosts !== undefined) {
        expect(src.allowedRedirectHosts.length, `${src.id} 빈 allowedRedirectHosts 금지`).toBeGreaterThan(
          0,
        );
        for (const host of src.allowedRedirectHosts) {
          expect(host, `${src.id} 소문자 정규화 호스트 필요`).toBe(host.trim().toLowerCase());
          expect(
            isValidOfficialHttpsUrl(`https://${host}/`),
            `${src.id} 유효하지 않은 허용 리다이렉트 호스트: ${host}`,
          ).toBe(true);
        }
      }
    }

    const baselinePath = path.resolve(__dirname, '../data/source-fingerprints.json');
    const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8')) as {
      sourceCount: number;
      fingerprintedCount: number;
      restrictedManualIds: string[];
      fingerprints: Record<string, string>;
    };

    expect(baseline.sourceCount).toBe(ATLAS_DATA.sources.length);
    expect(baseline.restrictedManualIds).toEqual(restrictedSources.map((s) => s.id));
    expect(baseline.fingerprintedCount).toBe(verifiedSources.length);

    const fingerprintEntries = Object.entries(baseline.fingerprints);
    expect(fingerprintEntries).toHaveLength(verifiedSources.length);

    const verifiedIdSet = new Set(verifiedSources.map((s) => s.id));
    const restrictedIdSet = new Set(restrictedSources.map((s) => s.id));

    for (const [sourceId, fp] of fingerprintEntries) {
      expect(SOURCE_BY_ID.has(sourceId), `기준선에 미등록 출처 존재: ${sourceId}`).toBe(true);
      expect(restrictedIdSet.has(sourceId), `restricted 출처 지문 혼입 금지: ${sourceId}`).toBe(
        false,
      );
      expect(verifiedIdSet.has(sourceId), `verified 출처만 기준선 지문 보유: ${sourceId}`).toBe(
        true,
      );
      expect(fp, `${sourceId} SHA-256 지문 형식`).toMatch(/^sha256:[0-9a-f]{64}$/);
    }
  });

  it('실전 사례(gon-stock03) 9개 영역·양방향 연결 ID·도구 중립적 적용 키트 무결성을 충족한다', () => {
    expect(ATLAS_DATA.caseStudies.length).toBeGreaterThanOrEqual(1);
    const gonStock = CASE_STUDY_BY_ID.get('gon-stock03');
    expect(gonStock, 'gon-stock03 실전 사례 누락').toBeDefined();
    expect(gonStock!.snapshotDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(gonStock!.repoUrl).toBe('https://github.com/krdn/gon-stock03');
    expect(gonStock!.metrics.length).toBeGreaterThanOrEqual(6);
    expect(gonStock!.architecturePlanes).toHaveLength(4);

    const expectedAreaIds = [
      'planning-docs',
      'frontend-ui',
      'backend-runtime',
      'storage-ledger',
      'external-api-security',
      'ai-quant-eval',
      'testing-ci',
      'deploy-ops',
      'ai-workflow',
    ];
    expect(gonStock!.areas.map((a) => a.id)).toEqual(expectedAreaIds);

    for (const area of gonStock!.areas) {
      expect(area.easySummary, `${area.id} easySummary는 3줄`).toHaveLength(3);
      for (const line of area.easySummary) {
        expect(line.trim().length, `${area.id} 빈 요약 금지`).toBeGreaterThan(10);
      }
      expect(area.whyShort.trim().length, `${area.id} whyShort`).toBeGreaterThan(10);
      expect(area.stackBadges.length, `${area.id} stackBadges`).toBeGreaterThanOrEqual(3);
      expect(area.choices.length, `${area.id} choices`).toBeGreaterThanOrEqual(1);
      expect(area.lessons.length, `${area.id} lessons`).toBeGreaterThanOrEqual(1);
      expect(area.relatedStationIds.length, `${area.id} relatedStationIds`).toBeGreaterThanOrEqual(1);
      expect(area.relatedTechIds.length, `${area.id} relatedTechIds`).toBeGreaterThanOrEqual(3);

      for (const sid of area.relatedStationIds) {
        expect(STATION_BY_ID.has(sid), `${area.id} 미등록 stationId: ${sid}`).toBe(true);
      }
      for (const tid of area.relatedTechIds) {
        expect(TECH_BY_ID.has(tid), `${area.id} 미등록 techId: ${tid}`).toBe(true);
      }
    }

    // 양방향 역링크 조회 헬퍼 검증
    expect(getCaseStudyAreasByStation('data-storage').some((x) => x.area.id === 'storage-ledger')).toBe(
      true,
    );
    expect(getCaseStudyAreasByTech('sqlite').some((x) => x.area.id === 'storage-ledger')).toBe(true);

    // 적용 키트 무결성 (7단계 14개 체크리스트 + 스타터 템플릿 3종 + 상황별 대안 선택표)
    const { checklist, templates, decisionMatrix } = gonStock!.adoptionKit;
    expect(checklist).toHaveLength(14);
    expect(new Set(checklist.map((c) => c.id)).size).toBe(14);
    expect(new Set(checklist.map((c) => c.phase)).size).toBe(7);
    expect(templates).toHaveLength(3);
    expect(new Set(templates.map((t) => t.id)).size).toBe(3);
    for (const tpl of templates) {
      expect(tpl.content.trim().length, `템플릿 ${tpl.id} 내용`).toBeGreaterThan(100);
    }
    expect(decisionMatrix.length).toBeGreaterThanOrEqual(5);
  });

  it('공개 데이터 원본과 실전 사례에 사적 경로·내부 IP·비밀 토큰·내부 자동화 도구명이 섞이지 않았다', () => {
    const serialized = JSON.stringify(ATLAS_DATA);
    expect(serialized).not.toMatch(
      /\/(?:home|Users)\/[a-zA-Z0-9._-]+\/|\b192\.168\.\d+\.\d+\b|\b10\.0\.\d+\.\d+\b|\b172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+\b|\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-(?:proj-|live-)?[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,})\b/,
    );
    expect(serialized).not.toMatch(
      /\b(?:dev-orchestrator|dev-reviewer|decision-arbiter|gon-orca-bots|Hermes)\b/i,
    );
    expect(serialized).not.toContain('sample-changed');
    expect(serialized).not.toContain('example.org');

    // 실전 사례 및 도구 중립적 적용 키트는 개인/특정 에이전트 플랫폼명(Orca, agy 등)과 사설 경로/IP도 0건이어야 함
    const serializedCaseStudies = JSON.stringify(ATLAS_DATA.caseStudies);
    expect(serializedCaseStudies).not.toMatch(
      /\/(?:home|Users)\/|\b192\.168\.|\b10\.0\.|\b172\.(?:1[6-9]|2\d|3[01])\.|\b(?:ghp_|github_pat_|sk-|AIza)|\b(?:dev-orchestrator|dev-reviewer|decision-arbiter|gon-orca-bots|Hermes|Orca|agy)\b/i,
    );
  });
});
