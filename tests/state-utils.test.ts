import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createEmptyProgress, loadProgress, saveProgress } from '../src/utils/storage';
import {
  buildSafeShareLink,
  parseUrlState,
  readStateFromLocation,
  serializeUrlState,
  tryParseHashState,
} from '../src/utils/urlState';

describe('로컬 진척 저장 및 URL/file:// 선택 상태 공유', () => {
  it('진척 상태를 저장·복원하고, 미등록·중복 역 ID를 정제하며 손상/상위 버전/예외를 안전 처리한다', () => {
    const store = new Map<string, string>();
    const memoryStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    const next = {
      version: 1 as const,
      completedStations: ['ai-fundamentals', 'backend'],
      practiceAnswers: { 'ai-fundamentals': 'b' },
    };

    expect(saveProgress(next, memoryStorage)).toBe(true);
    expect(loadProgress(memoryStorage)).toEqual({
      state: next,
      storageAvailable: true,
      incompatibleVersion: false,
    });

    memoryStorage.setItem(
      'ai-dev-atlas:progress:v1',
      JSON.stringify({
        version: 1,
        completedStations: ['backend', 'backend', 'deleted-station'],
        practiceAnswers: { backend: 'b', 'deleted-station': 'a' },
      }),
    );
    expect(loadProgress(memoryStorage).state).toEqual({
      version: 1,
      completedStations: ['backend'],
      practiceAnswers: { backend: 'b' },
    });

    memoryStorage.setItem('ai-dev-atlas:progress:v1', JSON.stringify({ version: 2 }));
    expect(loadProgress(memoryStorage).incompatibleVersion).toBe(true);

    memoryStorage.setItem('ai-dev-atlas:progress:v1', '{invalid-json');
    expect(loadProgress(memoryStorage).state).toEqual(createEmptyProgress());

    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadProgress(throwingStorage).storageAvailable).toBe(false);
    expect(saveProgress(next, throwingStorage)).toBe(false);
  });

  it('URL 쿼리·file:// 해시 직렬화/복원과 로컬 파일 공유 시 사적 경로 미노출을 보장한다', () => {
    const state = {
      goalId: 'goal-incident-duplicate-signup',
      stationId: 'backend',
      tier: 'essential' as const,
      query: '멱등성',
      view: 'map' as const,
      techId: 'idempotency',
    };

    const qs = serializeUrlState(state);
    expect(parseUrlState(qs)).toEqual(state);

    // file:// 환경에서 해시 상태 읽기 + #main-content 앵커 해시 무시(Major 1 회귀)
    const fromFileHash = readStateFromLocation({
      protocol: 'file:',
      search: '',
      hash: `#${qs.slice(1)}`,
    });
    expect(fromFileHash).toEqual(state);
    expect(tryParseHashState('#main-content')).toBeNull();
    expect(tryParseHashState(`#${qs.slice(1)}`)).toEqual(state);

    // file:// 환경 공유 링크에 로컬 파일 경로가 절대 포함되지 않음
    const fileShare = buildSafeShareLink(state, {
      protocol: 'file:',
      origin: 'null',
      pathname: '/home/example-user/private/ai-dev-atlas-preview.html',
    });
    expect(fileShare.isLocalFile).toBe(true);
    expect(fileShare.shareText).toBe(qs);
    expect(fileShare.shareText).not.toContain('file://');
    expect(fileShare.shareText).not.toContain('/home/');

    // https 서브패스 환경(krdn.github.io/ai-dev-atlas/)에서는 하위 경로를 유지한 전체 URL 반환 및 복원
    const webShare = buildSafeShareLink(state, {
      protocol: 'https:',
      origin: 'https://krdn.github.io',
      pathname: '/ai-dev-atlas/',
    });
    expect(webShare.isLocalFile).toBe(false);
    expect(webShare.shareText).toBe(`https://krdn.github.io/ai-dev-atlas/${qs}`);
    const parsedSubpathUrl = new URL(webShare.shareText);
    expect(parsedSubpathUrl.pathname).toBe('/ai-dev-atlas/');
    expect(
      readStateFromLocation({
        protocol: parsedSubpathUrl.protocol,
        search: parsedSubpathUrl.search,
        hash: parsedSubpathUrl.hash,
      }),
    ).toEqual(state);

    // https 대표 커스텀 도메인(aidevatlas.krdn.net/) 루트 경로에서도 공유 URL 생성·복원 정상 동작
    const customDomainShare = buildSafeShareLink(state, {
      protocol: 'https:',
      origin: 'https://aidevatlas.krdn.net',
      pathname: '/',
    });
    expect(customDomainShare.isLocalFile).toBe(false);
    expect(customDomainShare.shareText).toBe(`https://aidevatlas.krdn.net/${qs}`);
    const parsedCustomUrl = new URL(customDomainShare.shareText);
    expect(parsedCustomUrl.pathname).toBe('/');
    expect(
      readStateFromLocation({
        protocol: parsedCustomUrl.protocol,
        search: parsedCustomUrl.search,
        hash: parsedCustomUrl.hash,
      }),
    ).toEqual(state);

    // pathname이 빈 문자열로 전달되는 비표준 Location 모의 입력에서도 루트 슬래시(/) 보정
    const emptyPathnameShare = buildSafeShareLink(state, {
      protocol: 'https:',
      origin: 'https://aidevatlas.krdn.net',
      pathname: '',
    });
    expect(emptyPathnameShare.shareText).toBe(`https://aidevatlas.krdn.net/${qs}`);

    const invalid = parseUrlState('?goal=unknown&station=nope&tier=hack&view=invalid&tech=bad');
    expect(invalid.goalId).toBe('goal-first-web-service');
    expect(invalid.stationId).toBe('ai-fundamentals');
    expect(invalid.tier).toBe('all');
    expect(invalid.view).toBe('map');
    expect(invalid.techId).toBeNull();
  });

  it('공개 배포용 index.html 메타·인라인 파비콘·public/CNAME·deploy-pages.yml 보안 제약이 정합성을 유지한다', () => {
    const repoRoot = path.resolve(__dirname, '..');
    const indexHtml = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
    expect(indexHtml).toContain('<html lang="ko">');
    expect(indexHtml).toContain('<link rel="canonical" href="https://aidevatlas.krdn.net/" />');
    expect(indexHtml).toContain('property="og:title"');
    expect(indexHtml).toContain('property="og:description"');
    expect(indexHtml).toContain('property="og:type" content="website"');
    expect(indexHtml).toContain('property="og:locale" content="ko_KR"');
    expect(indexHtml).toContain('property="og:url" content="https://aidevatlas.krdn.net/"');
    expect(indexHtml).toContain('rel="icon"');
    expect(indexHtml).toContain('href="data:image/svg+xml,');

    const cnameContent = fs.readFileSync(path.join(repoRoot, 'public/CNAME'), 'utf8');
    expect(cnameContent).toBe('aidevatlas.krdn.net\n');

    const deployWorkflow = fs.readFileSync(
      path.join(repoRoot, '.github/workflows/deploy-pages.yml'),
      'utf8',
    );
    expect(deployWorkflow).toContain('branches: [main]');
    expect(deployWorkflow).toContain('workflow_dispatch:');
    expect(deployWorkflow).not.toContain('pull_request');
    expect(deployWorkflow).not.toContain('self-hosted');
    expect(deployWorkflow).not.toContain('--live');
    expect(deployWorkflow).not.toContain('secrets.');
    expect(deployWorkflow).toContain('cancel-in-progress: false');
    expect(deployWorkflow).toContain('persist-credentials: false');
    expect(deployWorkflow).toContain("if: github.ref == 'refs/heads/main'");
    expect(deployWorkflow).not.toContain('actions/configure-pages');
    expect(deployWorkflow).toContain('actions/upload-pages-artifact@v3');
    expect(deployWorkflow).toContain('actions/deploy-pages@v4');
  });
});
