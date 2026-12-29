import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CASE_CHECKLIST_STORAGE_KEY,
  createEmptyProgress,
  loadCaseChecklist,
  loadProgress,
  resetCaseChecklist,
  saveCaseChecklist,
  saveProgress,
} from '../src/utils/storage';
import {
  buildSafeShareLink,
  parseUrlState,
  readStateFromLocation,
  serializeUrlState,
  tryParseHashState,
} from '../src/utils/urlState';

type YamlScalar = string | number | boolean | null;
type YamlValue = YamlScalar | YamlValue[] | YamlMap;
interface YamlMap {
  [key: string]: YamlValue;
}

interface UsesPinEntry {
  path: string;
  uses: string;
  comment: string | null;
}

interface ParsedWorkflowDocument {
  data: YamlMap;
  usesEntries: UsesPinEntry[];
}

const SHA_PINNED_ACTION_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+@[0-9a-f]{40}$/;
const VERSION_COMMENT_RE = /^#\s*v\d+\.\d+\.\d+\b/;

/**
 * 따옴표 바깥의 인라인 주석(`# ...`)과 본문 값을 분리한다.
 */
function splitYamlValueAndComment(raw: string): { value: string; comment: string | null } {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw.charAt(i);
    if (inSingle) {
      if (ch === "'" && raw.charAt(i + 1) === "'") {
        i += 1;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === '#' && (i === 0 || raw.charAt(i - 1) === ' ' || raw.charAt(i - 1) === '\t')) {
      return {
        value: raw.slice(0, i).trim(),
        comment: raw.slice(i).trim(),
      };
    }
  }
  return { value: raw.trim(), comment: null };
}

/**
 * YAML 매핑 라인에서 첫 번째 유효 `key: value` 경계를 찾는다.
 */
function splitYamlMappingLine(trimmed: string): { key: string; rest: string } | null {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed.charAt(i);
    if (inSingle) {
      if (ch === "'" && trimmed.charAt(i + 1) === "'") {
        i += 1;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (
      ch === ':' &&
      (i === trimmed.length - 1 || trimmed.charAt(i + 1) === ' ' || trimmed.charAt(i + 1) === '\t')
    ) {
      const rawKey = trimmed.slice(0, i).trim();
      if (!rawKey) return null;
      const key = parseYamlScalar(rawKey);
      return {
        key: String(key),
        rest: trimmed.slice(i + 1).trim(),
      };
    }
  }
  return null;
}

/**
 * YAML 스칼라 또는 인라인 플로우 배열(`[a, b]`)을 파싱한다.
 */
function parseYamlScalar(raw: string): YamlValue {
  if (raw.startsWith('[') && raw.endsWith(']')) {
    const inner = raw.slice(1, -1).trim();
    if (!inner) return [];
    const items: string[] = [];
    let current = '';
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < inner.length; i += 1) {
      const ch = inner.charAt(i);
      if (inSingle) {
        current += ch;
        if (ch === "'" && inner.charAt(i + 1) === "'") {
          current += inner.charAt(i + 1);
          i += 1;
        } else if (ch === "'") {
          inSingle = false;
        }
        continue;
      }
      if (inDouble) {
        current += ch;
        if (ch === '\\' && i + 1 < inner.length) {
          current += inner.charAt(i + 1);
          i += 1;
        } else if (ch === '"') {
          inDouble = false;
        }
        continue;
      }
      if (ch === "'") {
        inSingle = true;
        current += ch;
      } else if (ch === '"') {
        inDouble = true;
        current += ch;
      } else if (ch === ',') {
        items.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    if (current.trim().length > 0) items.push(current.trim());
    return items.map((item) => parseYamlScalar(item));
  }
  if (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) {
    return raw.slice(1, -1).replace(/''/g, "'");
  }
  if (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) {
    return raw
      .slice(1, -1)
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw === 'null' || raw === '~') return null;
  if (/^-?\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  return raw;
}

/**
 * 외부 의존성 없이 GitHub Actions 워크플로 YAML의 최상위·잡·스텝 구조를 파싱한다.
 * 블록 스칼라(`|`/`>`) 내부 텍스트는 YAML 키로 오인하지 않으며,
 * 각 스텝의 `uses` 값과 인라인 버전 주석을 AST 경로와 함께 수집한다.
 */
function parseWorkflowYaml(source: string): ParsedWorkflowDocument {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const usesEntries: UsesPinEntry[] = [];

  const lineAt = (index: number): string => lines[index] ?? '';

  const isBlankOrComment = (line: string): boolean => {
    const trimmed = line.trim();
    return trimmed.length === 0 || trimmed.startsWith('#');
  };

  const getIndent = (line: string): number => line.length - line.trimStart().length;

  const nextContentIndex = (from: number): number => {
    let idx = from;
    while (idx < lines.length && isBlankOrComment(lineAt(idx))) {
      idx += 1;
    }
    return idx;
  };

  const parseBlockScalar = (
    startIndex: number,
    parentIndent: number,
  ): { value: string; nextIndex: number } => {
    let idx = startIndex;
    let blockIndent: number | null = null;
    const collected: string[] = [];

    while (idx < lines.length) {
      const line = lineAt(idx);
      if (line.trim().length === 0) {
        collected.push('');
        idx += 1;
        continue;
      }
      const indent = getIndent(line);
      if (indent <= parentIndent) {
        break;
      }
      if (blockIndent === null) {
        blockIndent = indent;
      }
      collected.push(line.slice(Math.min(blockIndent, indent)));
      idx += 1;
    }

    while (collected.length > 0 && collected[collected.length - 1] === '') {
      collected.pop();
    }
    return { value: collected.join('\n'), nextIndex: idx };
  };

  const parseEntryValue = (
    key: string,
    rawRest: string,
    parentIndent: number,
    nextLineIndex: number,
    entryPath: string,
  ): { value: YamlValue; nextIndex: number } => {
    const { value: rawValue, comment } = splitYamlValueAndComment(rawRest);

    if (/^[|>][+-]?$/.test(rawValue)) {
      return parseBlockScalar(nextLineIndex, parentIndent);
    }

    if (rawValue.length > 0) {
      const parsed = parseYamlScalar(rawValue);
      if (key === 'uses' && typeof parsed === 'string') {
        usesEntries.push({ path: entryPath, uses: parsed, comment });
      }
      return { value: parsed, nextIndex: nextLineIndex };
    }

    const peek = nextContentIndex(nextLineIndex);
    if (peek >= lines.length) {
      return { value: null, nextIndex: peek };
    }
    const peekLine = lineAt(peek);
    const peekIndent = getIndent(peekLine);
    const peekTrimmed = peekLine.trimStart();
    if (
      peekIndent > parentIndent ||
      (peekIndent === parentIndent && (peekTrimmed === '-' || peekTrimmed.startsWith('- ')))
    ) {
      return parseNode(peek, peekIndent, entryPath);
    }
    return { value: null, nextIndex: peek };
  };

  const parseMapping = (
    startIndex: number,
    mapIndent: number,
    pathPrefix: string,
    initialMap: YamlMap = {},
  ): { value: YamlMap; nextIndex: number } => {
    const result: YamlMap = { ...initialMap };
    let idx = startIndex;

    while (true) {
      idx = nextContentIndex(idx);
      if (idx >= lines.length) break;
      const line = lineAt(idx);
      const indent = getIndent(line);
      if (indent < mapIndent) break;
      if (indent > mapIndent) {
        throw new Error(`Unexpected indentation at line ${idx + 1}: ${line}`);
      }
      const trimmed = line.trimStart();
      if (trimmed === '-' || trimmed.startsWith('- ')) break;

      const split = splitYamlMappingLine(trimmed);
      if (!split) {
        throw new Error(`Invalid YAML mapping at line ${idx + 1}: ${line}`);
      }
      const entryPath = pathPrefix ? `${pathPrefix}.${split.key}` : split.key;
      const parsed = parseEntryValue(split.key, split.rest, mapIndent, idx + 1, entryPath);
      result[split.key] = parsed.value;
      idx = parsed.nextIndex;
    }

    return { value: result, nextIndex: idx };
  };

  const parseSequence = (
    startIndex: number,
    seqIndent: number,
    pathPrefix: string,
  ): { value: YamlValue[]; nextIndex: number } => {
    const items: YamlValue[] = [];
    let idx = startIndex;

    while (true) {
      idx = nextContentIndex(idx);
      if (idx >= lines.length) break;
      const line = lineAt(idx);
      const indent = getIndent(line);
      if (indent < seqIndent) break;
      if (indent > seqIndent) {
        throw new Error(`Unexpected sequence indentation at line ${idx + 1}: ${line}`);
      }
      const trimmed = line.trimStart();
      if (trimmed !== '-' && !trimmed.startsWith('- ')) break;

      const itemPath = `${pathPrefix}[${items.length}]`;
      const rest = trimmed === '-' ? '' : trimmed.slice(2).trim();
      const itemContentIndent = seqIndent + 2;

      if (rest.length === 0) {
        const peek = nextContentIndex(idx + 1);
        const peekIndent = peek < lines.length ? getIndent(lineAt(peek)) : -1;
        if (peek < lines.length && peekIndent > seqIndent) {
          const nested = parseNode(peek, peekIndent, itemPath);
          items.push(nested.value);
          idx = nested.nextIndex;
        } else {
          items.push(null);
          idx = peek;
        }
        continue;
      }

      const inlineMapping = splitYamlMappingLine(rest);
      if (inlineMapping) {
        const firstEntryPath = `${itemPath}.${inlineMapping.key}`;
        const firstParsed = parseEntryValue(
          inlineMapping.key,
          inlineMapping.rest,
          itemContentIndent,
          idx + 1,
          firstEntryPath,
        );
        const itemMap: YamlMap = { [inlineMapping.key]: firstParsed.value };
        const peek = nextContentIndex(firstParsed.nextIndex);
        if (peek < lines.length && getIndent(lineAt(peek)) === itemContentIndent) {
          const merged = parseMapping(peek, itemContentIndent, itemPath, itemMap);
          items.push(merged.value);
          idx = merged.nextIndex;
        } else {
          items.push(itemMap);
          idx = firstParsed.nextIndex;
        }
      } else {
        const { value: scalarRaw } = splitYamlValueAndComment(rest);
        items.push(parseYamlScalar(scalarRaw));
        idx += 1;
      }
    }

    return { value: items, nextIndex: idx };
  };

  const parseNode = (
    startIndex: number,
    indent: number,
    pathPrefix: string,
  ): { value: YamlValue; nextIndex: number } => {
    const trimmed = lineAt(startIndex).trimStart();
    if (trimmed === '-' || trimmed.startsWith('- ')) {
      return parseSequence(startIndex, indent, pathPrefix);
    }
    return parseMapping(startIndex, indent, pathPrefix);
  };

  const first = nextContentIndex(0);
  if (first >= lines.length) {
    return { data: {}, usesEntries };
  }
  const root = parseMapping(first, getIndent(lineAt(first)), '');
  return { data: root.value, usesEntries };
}

function asYamlMap(value: YamlValue | undefined, label: string): YamlMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Expected YAML mapping for ${label}`);
  }
  return value;
}

function asYamlSteps(value: YamlValue | undefined, label: string): YamlMap[] {
  if (!Array.isArray(value)) {
    throw new Error(`Expected YAML sequence for ${label}`);
  }
  return value.map((step, idx) => asYamlMap(step, `${label}[${idx}]`));
}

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

  it('실전 사례 URL 쿼리·화이트리스트 검증·file:// 해시 공유 및 체크리스트 저장·복구·초기화가 안전하게 동작한다', () => {
    const caseState = {
      goalId: 'goal-first-web-service',
      stationId: 'ai-fundamentals',
      tier: 'all' as const,
      query: '',
      view: 'case-study' as const,
      techId: null,
      caseId: 'gon-stock03',
      caseAreaId: 'storage-ledger',
    };

    const qs = serializeUrlState(caseState);
    expect(qs).toContain('view=case-study');
    expect(qs).toContain('case=gon-stock03');
    expect(qs).toContain('area=storage-ledger');
    expect(parseUrlState(qs)).toEqual(caseState);

    // 대표 도메인 및 file:// 해시 공유 링크 양쪽 검증
    const domainShare = buildSafeShareLink(caseState, {
      protocol: 'https:',
      origin: 'https://aidevatlas.krdn.net',
      pathname: '/',
    });
    expect(domainShare.isLocalFile).toBe(false);
    expect(domainShare.shareText).toBe(`https://aidevatlas.krdn.net/${qs}`);

    const fileShare = buildSafeShareLink(caseState, {
      protocol: 'file:',
      origin: 'null',
      pathname: '/home/example-user/preview.html',
    });
    expect(fileShare.isLocalFile).toBe(true);
    expect(fileShare.shareText).toBe(qs);
    expect(fileShare.shareText).not.toContain('/home/');
    expect(
      readStateFromLocation({
        protocol: 'file:',
        search: '',
        hash: `#${qs.slice(1)}`,
      }),
    ).toEqual(caseState);

    // 잘못된 case/area 파라미터는 화이트리스트로 무시됨
    const invalidCase = parseUrlState('?view=case-study&case=evil-case&area=invalid-area');
    expect(invalidCase.view).toBe('case-study');
    expect(invalidCase.caseId).toBeUndefined();
    expect(invalidCase.caseAreaId).toBeUndefined();

    // 체크리스트 localStorage 저장·중복/미등록 ID 정제·손상 복구·상위 버전 보호·초기화·예외 처리
    const store = new Map<string, string>();
    const memoryStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    expect(
      saveCaseChecklist(
        'gon-stock03',
        ['kit-start-goal', 'kit-start-goal', 'kit-ops-runbook', 'unknown-item'],
        memoryStorage,
      ),
    ).toBe(true);
    expect(loadCaseChecklist('gon-stock03', memoryStorage)).toEqual({
      checkedIds: ['kit-start-goal', 'kit-ops-runbook'],
      storageAvailable: true,
      incompatibleVersion: false,
    });

    expect(resetCaseChecklist('gon-stock03', memoryStorage)).toBe(true);
    expect(loadCaseChecklist('gon-stock03', memoryStorage).checkedIds).toEqual([]);

    memoryStorage.setItem(CASE_CHECKLIST_STORAGE_KEY, '{corrupt-json');
    expect(loadCaseChecklist('gon-stock03', memoryStorage)).toEqual({
      checkedIds: [],
      storageAvailable: false,
      incompatibleVersion: false,
    });

    memoryStorage.setItem(CASE_CHECKLIST_STORAGE_KEY, JSON.stringify({ version: 2 }));
    expect(loadCaseChecklist('gon-stock03', memoryStorage).incompatibleVersion).toBe(true);
    expect(saveCaseChecklist('gon-stock03', ['kit-start-goal'], memoryStorage)).toBe(false);

    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadCaseChecklist('gon-stock03', throwingStorage).storageAvailable).toBe(false);
    expect(saveCaseChecklist('gon-stock03', ['kit-start-goal'], throwingStorage)).toBe(false);
  });

  it('온톨로지 3D/4D URL 화이트리스트 파싱·t 클램프·위성 노드 딥링크 및 file:// 공유가 안전하게 동작한다', () => {
    const ontoState = {
      goalId: 'goal-first-web-service',
      stationId: 'ai-fundamentals',
      tier: 'all' as const,
      query: '',
      view: 'ontology' as const,
      techId: null,
      ontologyNodeId: 'gate-sqlite-single-writer',
      ontologyMode: 'kinetic' as const,
      ontologyScenarioId: 'sqlite-sigbus',
      ontologyT: 62,
    };

    const qs = serializeUrlState(ontoState);
    expect(qs).toContain('view=ontology');
    expect(qs).toContain('node=gate-sqlite-single-writer');
    expect(qs).toContain('mode=kinetic');
    expect(qs).toContain('scenario=sqlite-sigbus');
    expect(qs).toContain('t=62');
    expect(parseUrlState(qs)).toEqual(ontoState);

    // 위성 기술 딥링크(tech:sqlite) 및 t 범위 클램프(음수→0, 초과→100)
    const clampedHigh = parseUrlState('?view=ontology&node=tech:sqlite&mode=blast&t=240');
    expect(clampedHigh.view).toBe('ontology');
    expect(clampedHigh.ontologyNodeId).toBe('tech:sqlite');
    expect(clampedHigh.ontologyMode).toBe('blast');
    expect(clampedHigh.ontologyT).toBe(100);

    const clampedLow = parseUrlState('?view=ontology&mode=evolution&t=-15');
    expect(clampedLow.ontologyT).toBe(0);

    // 화이트리스트에 없는 node/mode/scenario/t는 안전하게 무시
    const invalidOnto = parseUrlState(
      '?view=ontology&node=../../etc/passwd&mode=hack&scenario=evil&t=NaN',
    );
    expect(invalidOnto.view).toBe('ontology');
    expect(invalidOnto.ontologyNodeId).toBeUndefined();
    expect(invalidOnto.ontologyMode).toBeUndefined();
    expect(invalidOnto.ontologyScenarioId).toBeUndefined();
    expect(invalidOnto.ontologyT).toBeUndefined();

    // file:// 해시 공유 시 사적 로컬 경로 미노출 및 복원 검증
    const mockLocalPath = `/${['ho', 'me'].join('')}/example-user/preview.html`;
    const fileShare = buildSafeShareLink(ontoState, {
      protocol: 'file:',
      origin: 'null',
      pathname: mockLocalPath,
    });
    expect(fileShare.isLocalFile).toBe(true);
    expect(fileShare.shareText).toBe(qs);
    expect(fileShare.shareText).not.toContain('example-user');
    expect(
      readStateFromLocation({
        protocol: 'file:',
        search: '',
        hash: `#${qs.slice(1)}`,
      }),
    ).toEqual(ontoState);
  });

  it('공개 배포용 index.html 메타·인라인 파비콘·public/CNAME·워크플로 잡 단위 YAML 구조·SHA 고정이 정합성을 유지한다', () => {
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

    // 1) deploy-pages.yml 잡 단위 YAML 구조·동시성 격리·최소 권한·액션 40자 SHA 고정 검증
    const deployRaw = fs.readFileSync(
      path.join(repoRoot, '.github/workflows/deploy-pages.yml'),
      'utf8',
    );
    const deployParsed = parseWorkflowYaml(deployRaw);
    const deployDoc = deployParsed.data;

    // 트리거: main push + workflow_dispatch만 허용, pull_request/schedule 금지
    const deployOn = asYamlMap(deployDoc.on, 'deploy.on');
    const deployPush = asYamlMap(deployOn.push, 'deploy.on.push');
    expect(deployPush.branches).toEqual(['main']);
    expect('workflow_dispatch' in deployOn).toBe(true);
    expect('pull_request' in deployOn).toBe(false);
    expect('pull_request_target' in deployOn).toBe(false);
    expect('schedule' in deployOn).toBe(false);

    // 최상위 최소 권한 및 최상위 concurrency 제거(비-main 수동 실행이 pages 큐를 점유하지 않도록 deploy 잡에만 배치)
    expect(deployDoc.permissions).toEqual({ contents: 'read' });
    expect(deployDoc.concurrency).toBeUndefined();

    const deployJobs = asYamlMap(deployDoc.jobs, 'deploy.jobs');
    expect(Object.keys(deployJobs)).toEqual(['build', 'deploy']);

    // build 잡 구조 검증
    const buildJob = asYamlMap(deployJobs.build, 'jobs.build');
    expect(buildJob['runs-on']).toBe('ubuntu-latest');
    expect(buildJob['timeout-minutes']).toBe(10);
    expect(buildJob.permissions).toEqual({ contents: 'read' });
    expect(buildJob.concurrency).toBeUndefined();

    const buildSteps = asYamlSteps(buildJob.steps, 'jobs.build.steps');
    const buildCheckout = buildSteps.find(
      (step) => typeof step.uses === 'string' && step.uses.startsWith('actions/checkout@'),
    );
    const buildSetupNode = buildSteps.find(
      (step) => typeof step.uses === 'string' && step.uses.startsWith('actions/setup-node@'),
    );
    const buildUploadPages = buildSteps.find(
      (step) =>
        typeof step.uses === 'string' && step.uses.startsWith('actions/upload-pages-artifact@'),
    );
    expect(buildCheckout).toBeDefined();
    expect(asYamlMap(buildCheckout?.with, 'build.checkout.with')).toEqual({
      'persist-credentials': false,
    });
    expect(buildSetupNode).toBeDefined();
    expect(asYamlMap(buildSetupNode?.with, 'build.setup-node.with')).toEqual({
      'node-version': 22,
      cache: 'npm',
    });
    expect(buildUploadPages).toBeDefined();
    expect(asYamlMap(buildUploadPages?.with, 'build.upload-pages-artifact.with')).toEqual({
      path: 'dist',
      'include-hidden-files': true,
    });
    expect(
      buildSteps.some(
        (step) =>
          typeof step.uses === 'string' &&
          (step.uses.startsWith('actions/configure-pages@') ||
            step.uses.startsWith('actions/deploy-pages@')),
      ),
    ).toBe(false);

    const buildRunsText = buildSteps
      .map((step) => (typeof step.run === 'string' ? step.run : ''))
      .join('\n');
    expect(buildRunsText).toContain('npm run verify:data');
    expect(buildRunsText).toContain('npm run verify:weekly');
    expect(buildRunsText).toContain('npm run typecheck');
    expect(buildRunsText).toContain('npm run test');
    expect(buildRunsText).toContain('npm run build');
    expect(buildRunsText).toContain('dist/.nojekyll');
    expect(buildRunsText).toContain('dist/CNAME');
    expect(buildRunsText).not.toContain('--live');
    expect(buildRunsText).not.toContain('secrets.');

    // deploy 잡 구조 검증: main 전용 if + build 의존 + deploy 전용 권한 + deploy 한정 concurrency + environment + deploy-pages SHA
    const deployJob = asYamlMap(deployJobs.deploy, 'jobs.deploy');
    expect(deployJob.if).toBe("github.ref == 'refs/heads/main'");
    expect(deployJob.needs).toBe('build');
    expect(deployJob['runs-on']).toBe('ubuntu-latest');
    expect(deployJob['timeout-minutes']).toBe(10);
    expect(deployJob.permissions).toEqual({
      pages: 'write',
      'id-token': 'write',
    });

    const deployConcurrency = asYamlMap(deployJob.concurrency, 'jobs.deploy.concurrency');
    expect(deployConcurrency).toEqual({
      group:
        "${{ github.ref == 'refs/heads/main' && 'pages' || format('pages-non-main-{0}', github.run_id) }}",
      'cancel-in-progress': false,
    });

    expect(deployJob.environment).toEqual({
      name: 'github-pages',
      url: '${{ steps.deployment.outputs.page_url }}',
    });

    const deploySteps = asYamlSteps(deployJob.steps, 'jobs.deploy.steps');
    const deployActionStep = deploySteps.find(
      (step) => typeof step.uses === 'string' && step.uses.startsWith('actions/deploy-pages@'),
    );
    expect(deployActionStep).toBeDefined();
    expect(deployActionStep?.id).toBe('deployment');
    const deployRunsText = deploySteps
      .map((step) => (typeof step.run === 'string' ? step.run : ''))
      .join('\n');
    expect(deployRunsText).not.toContain('--live');
    expect(deployRunsText).not.toContain('secrets.');

    // deploy-pages.yml의 모든 uses 참조가 40자 커밋 SHA + 버전 주석(# vX.Y.Z)으로 고정되어 있는지 전수 검증
    expect(deployParsed.usesEntries.length).toBe(4);
    for (const entry of deployParsed.usesEntries) {
      expect(entry.uses, `${entry.path} must pin a 40-char SHA`).toMatch(SHA_PINNED_ACTION_RE);
      expect(entry.comment ?? '', `${entry.path} must include a version comment`).toMatch(
        VERSION_COMMENT_RE,
      );
    }

    // 2) ci.yml 잡 단위 YAML 구조·액션 40자 SHA 고정 및 deploy-pages.yml과의 SHA 정합성 검증
    const ciRaw = fs.readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
    const ciParsed = parseWorkflowYaml(ciRaw);
    const ciDoc = ciParsed.data;
    const ciOn = asYamlMap(ciDoc.on, 'ci.on');
    expect(asYamlMap(ciOn.push, 'ci.on.push').branches).toEqual(['main']);
    expect('pull_request' in ciOn).toBe(true);
    expect('schedule' in ciOn).toBe(false);
    expect(ciDoc.permissions).toEqual({ contents: 'read' });

    const ciJobs = asYamlMap(ciDoc.jobs, 'ci.jobs');
    expect(Object.keys(ciJobs)).toEqual(['verify']);
    const verifyJob = asYamlMap(ciJobs.verify, 'ci.jobs.verify');
    expect(verifyJob['runs-on']).toBe('ubuntu-latest');
    expect(verifyJob['timeout-minutes']).toBe(10);
    expect(verifyJob.permissions).toBeUndefined();

    const verifySteps = asYamlSteps(verifyJob.steps, 'ci.jobs.verify.steps');
    const ciCheckout = verifySteps.find(
      (step) => typeof step.uses === 'string' && step.uses.startsWith('actions/checkout@'),
    );
    const ciSetupNode = verifySteps.find(
      (step) => typeof step.uses === 'string' && step.uses.startsWith('actions/setup-node@'),
    );
    expect(ciCheckout?.uses).toBe(buildCheckout?.uses);
    expect(asYamlMap(ciCheckout?.with, 'ci.checkout.with')).toEqual({
      'persist-credentials': false,
    });
    expect(ciSetupNode?.uses).toBe(buildSetupNode?.uses);
    expect(asYamlMap(ciSetupNode?.with, 'ci.setup-node.with')).toEqual({
      'node-version': 22,
      cache: 'npm',
    });

    expect(ciParsed.usesEntries.length).toBe(2);
    for (const entry of ciParsed.usesEntries) {
      expect(entry.uses, `${entry.path} must pin a 40-char SHA`).toMatch(SHA_PINNED_ACTION_RE);
      expect(entry.comment ?? '', `${entry.path} must include a version comment`).toMatch(
        VERSION_COMMENT_RE,
      );
    }

    const ciRunsText = verifySteps
      .map((step) => (typeof step.run === 'string' ? step.run : ''))
      .join('\n');
    expect(ciRunsText).not.toContain('--live');
    expect(ciRunsText).not.toContain('secrets.');

    // 3) YAML 구조 파서 자체의 회귀 검증: 최상위 concurrency 잔존·권한 오배치·가변 태그 참조를 정확히 식별
    const misconfigured = parseWorkflowYaml(`
name: Broken
permissions:
  contents: read
concurrency:
  group: pages
  cancel-in-progress: false
jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      pages: write
    steps:
      - uses: actions/checkout@v4
      - name: script
        run: |
          echo "uses: actions/fake@v1"
`);
    expect(misconfigured.data.concurrency).toEqual({
      group: 'pages',
      'cancel-in-progress': false,
    });
    const brokenJobs = asYamlMap(misconfigured.data.jobs, 'broken.jobs');
    expect(asYamlMap(brokenJobs.build, 'broken.build').permissions).toEqual({ pages: 'write' });
    expect(misconfigured.usesEntries).toHaveLength(1);
    const firstBrokenUses = misconfigured.usesEntries[0];
    expect(firstBrokenUses?.uses ?? '').not.toMatch(SHA_PINNED_ACTION_RE);
    expect(firstBrokenUses?.comment).toBeNull();
  });
});
