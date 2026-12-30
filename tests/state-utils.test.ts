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
const BLOCK_SCALAR_HEADER_RE = /^([|>])([+-][1-9]|[1-9][+-]|[+-]|[1-9])?$/;
const ALLOWED_STEP_KEYS = new Set([
  'id',
  'if',
  'name',
  'uses',
  'run',
  'working-directory',
  'shell',
  'with',
  'env',
  'continue-on-error',
  'timeout-minutes',
]);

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
 * YAML 플로우 컬렉션(`[...]`, `{...}`) 내부 요소를 최상위 쉼표 기준으로 분리한다.
 */
function splitTopLevelFlowItems(inner: string, contextLabel: string): string[] {
  if (!inner) return [];
  const items: string[] = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let braceDepth = 0;
  let bracketDepth = 0;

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
    } else if (ch === '{') {
      braceDepth += 1;
      current += ch;
    } else if (ch === '}') {
      braceDepth -= 1;
      if (braceDepth < 0) {
        throw new Error(`Unmatched '}' in YAML flow collection at ${contextLabel}`);
      }
      current += ch;
    } else if (ch === '[') {
      bracketDepth += 1;
      current += ch;
    } else if (ch === ']') {
      bracketDepth -= 1;
      if (bracketDepth < 0) {
        throw new Error(`Unmatched ']' in YAML flow collection at ${contextLabel}`);
      }
      current += ch;
    } else if (ch === ',' && braceDepth === 0 && bracketDepth === 0) {
      items.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }

  if (inSingle || inDouble || braceDepth !== 0 || bracketDepth !== 0) {
    throw new Error(`Unclosed quote or bracket in YAML flow collection at ${contextLabel}`);
  }
  if (current.trim().length > 0) {
    items.push(current.trim());
  }
  return items;
}

/**
 * YAML 매핑 라인(또는 플로우 매핑 엔트리)에서 첫 번째 유효 `key: value` 경계를 찾는다.
 * 플로우 컬렉션(`{...}`, `[...]`) 시작 문자열은 블록 매핑 키로 오인하지 않는다.
 */
function splitYamlMappingLine(
  trimmed: string,
  inFlow = false,
): { key: string; rest: string } | null {
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return null;
  }
  let inSingle = false;
  let inDouble = false;
  let braceDepth = 0;
  let bracketDepth = 0;
  let lastNonSpaceBeforeColon = '';

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed.charAt(i);
    if (inSingle) {
      if (ch === "'" && trimmed.charAt(i + 1) === "'") {
        i += 1;
      } else if (ch === "'") {
        inSingle = false;
        lastNonSpaceBeforeColon = "'";
      }
      continue;
    }
    if (inDouble) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === '"') {
        inDouble = false;
        lastNonSpaceBeforeColon = '"';
      }
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '{') {
      braceDepth += 1;
      lastNonSpaceBeforeColon = ch;
      continue;
    }
    if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      lastNonSpaceBeforeColon = ch;
      continue;
    }
    if (ch === '[') {
      bracketDepth += 1;
      lastNonSpaceBeforeColon = ch;
      continue;
    }
    if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      lastNonSpaceBeforeColon = ch;
      continue;
    }

    const nextCh = trimmed.charAt(i + 1);
    const quotedKey = lastNonSpaceBeforeColon === '"' || lastNonSpaceBeforeColon === "'";
    const validSeparator =
      braceDepth === 0 &&
      bracketDepth === 0 &&
      ch === ':' &&
      (i === trimmed.length - 1 ||
        nextCh === ' ' ||
        nextCh === '\t' ||
        (inFlow && (quotedKey || nextCh === '"' || nextCh === "'" || nextCh === '{' || nextCh === '[')));

    if (validSeparator) {
      const rawKey = trimmed.slice(0, i).trim();
      if (!rawKey) return null;
      const key = parseYamlPlainScalar(rawKey);
      if (key === null || typeof key === 'object') return null;
      return {
        key: String(key),
        rest: trimmed.slice(i + 1).trim(),
      };
    }

    if (ch !== ' ' && ch !== '\t') {
      lastNonSpaceBeforeColon = ch;
    }
  }
  return null;
}

/**
 * 단일 스칼라 리터럴(문자열·불리언·숫자·null)을 파싱한다.
 */
function parseYamlPlainScalar(raw: string): YamlScalar {
  if (raw.startsWith("'") || raw.startsWith('"')) {
    const quote = raw.charAt(0);
    if (raw.length < 2 || !raw.endsWith(quote)) {
      throw new Error(`Unclosed quoted YAML scalar: ${raw}`);
    }
    if (quote === "'") {
      return raw.slice(1, -1).replace(/''/g, "'");
    }
    return raw
      .slice(1, -1)
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
  if (raw.startsWith('&') || raw.startsWith('*') || raw.startsWith('!')) {
    throw new Error(`Unsupported YAML anchor, alias, or tag in workflow scalar: ${raw}`);
  }
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw === 'null' || raw === '~') return null;
  if (/^-?\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  return raw;
}

/**
 * 외부 의존성 없이 GitHub Actions 워크플로 YAML의 최상위·잡·스텝 구조를 파싱한다.
 * 지원하는 YAML 부분집합:
 * - 블록 매핑·시퀀스(하이픈 뒤 가변 공백 포함), 단일 줄 인라인 플로우 배열(`[a, b]`) 및 인라인 플로우 매핑(`{k: v}`)
 * - 블록 스칼라(`|`/`>`, chomping `+-`, 들여쓰기 지시자 `1..9`)
 * - 다중 줄 플로우 컬렉션(`{\n...}` / `[\n...]`)이나 비문자열 `uses`는 명시적 오류로 거부(Fail-Closed)한다.
 * 각 스텝(블록·블록 스칼라·인라인 플로우 매핑 포함)의 `uses` 값과 인라인 버전 주석을 AST 경로와 함께 전수 수집한다.
 */
function parseWorkflowYaml(source: string): ParsedWorkflowDocument {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const usesEntries: UsesPinEntry[] = [];

  const recordUsesEntry = (entryPath: string, value: YamlValue, comment: string | null): void => {
    if (typeof value !== 'string') {
      throw new Error(`Invalid non-string uses value at ${entryPath}`);
    }
    usesEntries.push({ path: entryPath, uses: value.trim(), comment });
  };

  const parseYamlInlineValue = (
    raw: string,
    entryPath: string,
    lineComment: string | null,
  ): YamlValue => {
    if (raw.startsWith('[')) {
      if (!raw.endsWith(']')) {
        throw new Error(`Unsupported multiline or unclosed YAML flow sequence at ${entryPath}: ${raw}`);
      }
      const inner = raw.slice(1, -1).trim();
      const items = splitTopLevelFlowItems(inner, entryPath);
      return items.map((item, idx) =>
        parseYamlInlineValue(item, `${entryPath}[${idx}]`, lineComment),
      );
    }

    if (raw.startsWith('{')) {
      if (!raw.endsWith('}')) {
        throw new Error(`Unsupported multiline or unclosed YAML flow mapping at ${entryPath}: ${raw}`);
      }
      const inner = raw.slice(1, -1).trim();
      const entries = splitTopLevelFlowItems(inner, entryPath);
      const map: YamlMap = {};
      for (const entry of entries) {
        if (!entry) continue;
        const split = splitYamlMappingLine(entry, true);
        if (!split) {
          throw new Error(`Invalid YAML flow mapping entry at ${entryPath}: ${entry}`);
        }
        const childPath = entryPath ? `${entryPath}.${split.key}` : split.key;
        const childVal =
          split.rest.length === 0
            ? null
            : parseYamlInlineValue(split.rest, childPath, lineComment);
        if (split.key === 'uses') {
          recordUsesEntry(childPath, childVal, lineComment);
        }
        map[split.key] = childVal;
      }
      return map;
    }

    return parseYamlPlainScalar(raw);
  };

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
    style: '|' | '>',
    modifier: string,
  ): { value: string; nextIndex: number } => {
    let idx = startIndex;
    const indentDigitMatch = modifier.match(/[1-9]/);
    let blockIndent: number | null = indentDigitMatch
      ? parentIndent + Number(indentDigitMatch[0])
      : null;
    const keepTrailing = modifier.includes('+');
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
      } else if (indent < blockIndent) {
        throw new Error(`Invalid block scalar indentation at line ${idx + 1}: ${line}`);
      }
      collected.push(line.slice(blockIndent));
      idx += 1;
    }

    if (!keepTrailing) {
      while (collected.length > 0 && collected[collected.length - 1] === '') {
        collected.pop();
      }
    }

    if (style === '|') {
      return { value: collected.join('\n'), nextIndex: idx };
    }

    // Folded block scalar ('>'): 기준 들여쓰기 일반 줄바꿈은 공백으로 접고 빈 줄·더 깊은 들여쓰기는 줄바꿈 유지
    const folded: string[] = [];
    for (const seg of collected) {
      if (seg === '') {
        folded.push('\n');
      } else if (
        folded.length === 0 ||
        folded[folded.length - 1] === '\n' ||
        seg.startsWith(' ') ||
        seg.startsWith('\t')
      ) {
        if (folded.length > 0 && folded[folded.length - 1] !== '\n') {
          folded.push(`\n${seg}`);
        } else {
          folded.push(seg);
        }
      } else {
        const prev = folded[folded.length - 1] ?? '';
        if (prev.startsWith(' ') || prev.startsWith('\t') || prev.includes('\n')) {
          folded.push(`\n${seg}`);
        } else {
          folded[folded.length - 1] = `${prev} ${seg}`;
        }
      }
    }
    return { value: folded.join(''), nextIndex: idx };
  };

  const parseEntryValue = (
    key: string,
    rawRest: string,
    parentIndent: number,
    nextLineIndex: number,
    entryPath: string,
  ): { value: YamlValue; nextIndex: number } => {
    const { value: rawValue, comment } = splitYamlValueAndComment(rawRest);

    const blockMatch = rawValue.match(BLOCK_SCALAR_HEADER_RE);
    if (blockMatch) {
      const style = blockMatch[1] as '|' | '>';
      const modifier = blockMatch[2] ?? '';
      const block = parseBlockScalar(nextLineIndex, parentIndent, style, modifier);
      if (key === 'uses') {
        recordUsesEntry(entryPath, block.value, comment);
      }
      return block;
    }
    if (rawValue.startsWith('|') || rawValue.startsWith('>')) {
      throw new Error(`Invalid YAML block scalar header at ${entryPath}: ${rawValue}`);
    }

    if (rawValue.length > 0) {
      const parsed = parseYamlInlineValue(rawValue, entryPath, comment);
      if (key === 'uses') {
        recordUsesEntry(entryPath, parsed, comment);
      }
      return { value: parsed, nextIndex: nextLineIndex };
    }

    const peek = nextContentIndex(nextLineIndex);
    if (peek >= lines.length) {
      if (key === 'uses') {
        throw new Error(`Empty uses entry at ${entryPath}`);
      }
      return { value: null, nextIndex: peek };
    }
    const peekLine = lineAt(peek);
    const peekIndent = getIndent(peekLine);
    const peekTrimmed = peekLine.trimStart();
    if (
      peekIndent > parentIndent ||
      (peekIndent === parentIndent && (peekTrimmed === '-' || peekTrimmed.startsWith('- ')))
    ) {
      if (key === 'uses') {
        throw new Error(`Unsupported multiline mapping/scalar for uses at ${entryPath}`);
      }
      return parseNode(peek, peekIndent, entryPath);
    }
    if (key === 'uses') {
      throw new Error(`Empty uses entry at ${entryPath}`);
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
      const afterHyphen = trimmed.slice(1);
      const rest = afterHyphen.trim();
      const dashAndSpacesWidth =
        rest.length === 0 ? 2 : trimmed.length - afterHyphen.trimStart().length;
      const itemContentIndent = seqIndent + dashAndSpacesWidth;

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
        const { value: scalarRaw, comment: scalarComment } = splitYamlValueAndComment(rest);
        items.push(parseYamlInlineValue(scalarRaw, itemPath, scalarComment));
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

/**
 * 워크플로 YAML AST 전체의 모든 키·문자열 값을 재귀 수집해 `env`/`with`/`run` 등 전 구간의 시크릿·플래그 누수를 검사한다.
 */
function collectYamlStrings(
  node: YamlValue,
  pathPrefix = 'root',
): Array<{ path: string; value: string }> {
  if (typeof node === 'string') {
    return [{ path: pathPrefix, value: node }];
  }
  if (Array.isArray(node)) {
    return node.flatMap((item, idx) => collectYamlStrings(item, `${pathPrefix}[${idx}]`));
  }
  if (node && typeof node === 'object') {
    const collected: Array<{ path: string; value: string }> = [];
    for (const [k, v] of Object.entries(node)) {
      const nextPath = `${pathPrefix}.${k}`;
      collected.push({ path: `${nextPath}<key>`, value: k });
      collected.push(...collectYamlStrings(v, nextPath));
    }
    return collected;
  }
  return [];
}

/**
 * 모든 잡의 스텝 구조(허용 키 집합, `uses` XOR `run`)와 AST상의 `uses` 목록이 `usesEntries`와 1:1 일치하는지 교차 검증한다.
 */
function assertWorkflowStepsAndUsesParity(parsed: ParsedWorkflowDocument, label: string): void {
  const jobs = asYamlMap(parsed.data.jobs, `${label}.jobs`);
  const astUses: Array<{ path: string; uses: string }> = [];

  for (const [jobId, rawJob] of Object.entries(jobs)) {
    const job = asYamlMap(rawJob, `${label}.jobs.${jobId}`);
    expect('uses' in job, `${label}.jobs.${jobId} must not call external reusable workflow`).toBe(
      false,
    );
    const steps = asYamlSteps(job.steps, `${label}.jobs.${jobId}.steps`);
    expect(steps.length).toBeGreaterThan(0);

    steps.forEach((step, idx) => {
      const stepPath = `jobs.${jobId}.steps[${idx}]`;
      for (const key of Object.keys(step)) {
        expect(
          ALLOWED_STEP_KEYS.has(key),
          `${label}.${stepPath} contains unsupported or malformed step key: ${key}`,
        ).toBe(true);
      }
      const hasUses = 'uses' in step;
      const hasRun = 'run' in step;
      expect(hasUses !== hasRun, `${label}.${stepPath} must define exactly one of uses or run`).toBe(
        true,
      );
      if (hasUses) {
        expect(typeof step.uses).toBe('string');
        astUses.push({ path: `${stepPath}.uses`, uses: String(step.uses).trim() });
      }
      if (hasRun) {
        expect(typeof step.run).toBe('string');
      }
    });
  }

  expect(
    parsed.usesEntries.map(({ path: entryPath, uses }) => ({ path: entryPath, uses })),
  ).toEqual(astUses);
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

    // 트리거: 정확히 main push + workflow_dispatch 두 이벤트만 허용(repository_dispatch/schedule/pull_request 등 일절 금지)
    expect(Object.keys(deployDoc).sort()).toEqual([
      'concurrency',
      'jobs',
      'name',
      'on',
      'permissions',
    ]);
    const deployOn = asYamlMap(deployDoc.on, 'deploy.on');
    expect(Object.keys(deployOn).sort()).toEqual(['push', 'workflow_dispatch']);
    const deployPush = asYamlMap(deployOn.push, 'deploy.on.push');
    expect(Object.keys(deployPush)).toEqual(['branches']);
    expect(deployPush.branches).toEqual(['main']);
    expect(deployOn.workflow_dispatch).toBeNull();

    // 최상위 최소 권한 및 최상위 조건부 concurrency(main은 빌드 단계부터 직렬화해 역전 경합 차단, 비-main은 run_id 그룹으로 격리)
    expect(deployDoc.permissions).toEqual({ contents: 'read' });
    const deployTopConcurrency = asYamlMap(deployDoc.concurrency, 'deploy.concurrency');
    expect(deployTopConcurrency).toEqual({
      group:
        "${{ github.ref == 'refs/heads/main' && 'pages' || format('pages-non-main-{0}', github.run_id) }}",
      'cancel-in-progress': false,
    });

    const deployJobs = asYamlMap(deployDoc.jobs, 'deploy.jobs');
    expect(Object.keys(deployJobs)).toEqual(['build', 'deploy']);
    assertWorkflowStepsAndUsesParity(deployParsed, 'deploy');

    // build 잡 구조 검증
    const buildJob = asYamlMap(deployJobs.build, 'jobs.build');
    expect(Object.keys(buildJob).sort()).toEqual([
      'permissions',
      'runs-on',
      'steps',
      'timeout-minutes',
    ]);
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

    // deploy 잡 구조 검증: main 전용 if + build 의존 + deploy 전용 권한 + 잡 단독 concurrency 미사용(최상위에서 직렬화) + environment + deploy-pages SHA
    const deployJob = asYamlMap(deployJobs.deploy, 'jobs.deploy');
    expect(Object.keys(deployJob).sort()).toEqual([
      'environment',
      'if',
      'needs',
      'permissions',
      'runs-on',
      'steps',
      'timeout-minutes',
    ]);
    expect(deployJob.if).toBe("github.ref == 'refs/heads/main'");
    expect(deployJob.needs).toBe('build');
    expect(deployJob['runs-on']).toBe('ubuntu-latest');
    expect(deployJob['timeout-minutes']).toBe(10);
    expect(deployJob.permissions).toEqual({
      pages: 'write',
      'id-token': 'write',
    });
    expect(deployJob.concurrency).toBeUndefined();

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

    // deploy-pages.yml AST 전 구간(최상위/잡/스텝 env·with·run 등 모든 키와 문자열) 시크릿 미주입·--live 미실행 검증
    for (const entry of collectYamlStrings(deployDoc, 'deploy')) {
      expect(entry.value, `${entry.path} must not reference secrets`).not.toMatch(/\bsecrets\b/i);
      expect(entry.value, `${entry.path} must not execute --live`).not.toContain('--live');
    }

    // deploy-pages.yml의 모든 uses 참조가 40자 커밋 SHA + 버전 주석(# vX.Y.Z)으로 고정되어 있는지 전수 검증
    expect(deployParsed.usesEntries.length).toBe(4);
    for (const entry of deployParsed.usesEntries) {
      expect(entry.uses, `${entry.path} must pin a 40-char SHA`).toMatch(SHA_PINNED_ACTION_RE);
      expect(entry.comment ?? '', `${entry.path} must include a version comment`).toMatch(
        VERSION_COMMENT_RE,
      );
    }

    // 2) ci.yml 잡 단위 YAML 구조·정확한 허용 트리거 집합·액션 40자 SHA 고정 및 deploy-pages.yml과의 SHA 정합성 검증
    const ciRaw = fs.readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
    const ciParsed = parseWorkflowYaml(ciRaw);
    const ciDoc = ciParsed.data;
    expect(Object.keys(ciDoc).sort()).toEqual(['jobs', 'name', 'on', 'permissions']);
    const ciOn = asYamlMap(ciDoc.on, 'ci.on');
    expect(Object.keys(ciOn).sort()).toEqual(['pull_request', 'push']);
    const ciPush = asYamlMap(ciOn.push, 'ci.on.push');
    expect(Object.keys(ciPush)).toEqual(['branches']);
    expect(ciPush.branches).toEqual(['main']);
    expect(ciOn.pull_request).toBeNull();
    expect(ciDoc.permissions).toEqual({ contents: 'read' });

    const ciJobs = asYamlMap(ciDoc.jobs, 'ci.jobs');
    expect(Object.keys(ciJobs)).toEqual(['verify']);
    assertWorkflowStepsAndUsesParity(ciParsed, 'ci');
    const verifyJob = asYamlMap(ciJobs.verify, 'ci.jobs.verify');
    expect(Object.keys(verifyJob).sort()).toEqual(['runs-on', 'steps', 'timeout-minutes']);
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

    // ci.yml AST 전 구간(최상위/잡/스텝 env·with·run 등 모든 키와 문자열) 시크릿 미주입·--live 미실행 검증
    for (const entry of collectYamlStrings(ciDoc, 'ci')) {
      expect(entry.value, `${entry.path} must not reference secrets`).not.toMatch(/\bsecrets\b/i);
      expect(entry.value, `${entry.path} must not execute --live`).not.toContain('--live');
    }

    // 3) YAML 구조 파서 자체의 보안 회귀 검증: 블록 스칼라·인라인 매핑 uses, env/with 시크릿, 비허용 트리거, 포맷 변형을 정확히 식별
    const misconfigured = parseWorkflowYaml(`
name: Broken
on:
  push:
    branches: [main]
  workflow_dispatch:
  repository_dispatch:
permissions: {contents: read}
env:
  TOP_SECRET: \${{ secrets.SAMPLE }}
jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      pages: write
    concurrency:
      group: pages
      cancel-in-progress: false
    steps:
      -   uses: actions/checkout@v4
          with:
            token: \${{ secrets.STEP_TOKEN }}
      - uses: >-
          actions/setup-node@v4
      - {uses: actions/upload-pages-artifact@v3}
      - {"uses":"actions/deploy-pages@v4"}
      - name: script
        run: |2-
          echo "uses: actions/fake@v1"
`);
    assertWorkflowStepsAndUsesParity(misconfigured, 'broken');
    expect(misconfigured.data.permissions).toEqual({ contents: 'read' });
    expect(misconfigured.data.concurrency).toBeUndefined();
    const brokenOn = asYamlMap(misconfigured.data.on, 'broken.on');
    expect(Object.keys(brokenOn).sort()).not.toEqual(['push', 'workflow_dispatch']);
    const brokenJobs = asYamlMap(misconfigured.data.jobs, 'broken.jobs');
    expect(asYamlMap(brokenJobs.build, 'broken.build').permissions).toEqual({ pages: 'write' });
    expect(asYamlMap(brokenJobs.build, 'broken.build').concurrency).toEqual({
      group: 'pages',
      'cancel-in-progress': false,
    });

    // 일반·가변 공백·블록 스칼라(>-)·인라인 플로우 매핑({uses: ...}, {"uses":"..."}) 4종이 모두 usesEntries에 포착되고 run 내부 가짜 uses는 제외됨
    expect(misconfigured.usesEntries.map((e) => e.uses)).toEqual([
      'actions/checkout@v4',
      'actions/setup-node@v4',
      'actions/upload-pages-artifact@v3',
      'actions/deploy-pages@v4',
    ]);
    for (const brokenEntry of misconfigured.usesEntries) {
      expect(brokenEntry.uses).not.toMatch(SHA_PINNED_ACTION_RE);
      expect(brokenEntry.comment).toBeNull();
    }

    // 최상위 env 및 스텝 with 내부 secrets 참조(점·대괄호 표기 포함)가 AST 문자열 수집기에서 누락 없이 탐지됨
    const secretHits = collectYamlStrings(misconfigured.data, 'broken').filter((entry) =>
      /\bsecrets\b/i.test(entry.value),
    );
    expect(secretHits.map((hit) => hit.path)).toEqual([
      'broken.env.TOP_SECRET',
      'broken.jobs.build.steps[0].with.token',
    ]);

    // 다중 줄 플로우 매핑 등 미지원 모호 구문은 조용히 통과시키지 않고 즉시 파싱 예외(Fail-Closed)로 거부
    expect(() =>
      parseWorkflowYaml(`
name: MultilineFlow
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - {
          uses: actions/checkout@v4
        }
`),
    ).toThrow(/Unsupported multiline or unclosed YAML flow mapping/);
  });
});
