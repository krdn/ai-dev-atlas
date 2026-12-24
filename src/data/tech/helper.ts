import type { ImportanceTier, SourceRelation, TechKind, TechnologyItem } from '../../types/atlas';

const PRINCIPLE_NOTE = '도구가 바뀌어도 그대로 적용되는 공통 핵심 원리입니다.';
const TOOL_NOTE = '여러 대안 중 하나의 선택 도구입니다. 전부 배울 필요 없이 목적에 맞는 1~2개를 고릅니다.';

/** 간결하고 일관된 기술 항목 생성 헬퍼 */
export function t(
  id: string,
  name: string,
  aliases: string[],
  kind: TechKind,
  tier: ImportanceTier,
  summary: string,
  whenToUse: string,
  stationIds: string[],
  sourceId: string,
  sourceRelation: SourceRelation = kind === 'tool' ? 'official' : 'guide',
  selectionNote?: string,
): TechnologyItem {
  return {
    id,
    name,
    aliases,
    kind,
    tier,
    summary,
    whenToUse,
    selectionNote: selectionNote ?? (kind === 'principle' ? PRINCIPLE_NOTE : TOOL_NOTE),
    stationIds,
    sourceId,
    sourceRelation,
  };
}
