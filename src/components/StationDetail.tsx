import { useEffect, useState, type ReactNode } from 'react';
import {
  getCaseStudyAreasByStation,
  getStationTechnologies,
  LINE_BY_ID,
  SOURCE_BY_ID,
  SOURCE_RELATION_META,
  STATION_BY_ID,
  TIER_META,
  VERIFICATION_STATUS_META,
} from '../data';
import type { GoalPath, ImportanceTier, Station } from '../types/atlas';
import { DuplicateSignupMiniLab } from './DuplicateSignupMiniLab';

interface StationDetailProps {
  station: Station;
  activeGoal: GoalPath;
  tierFilter: ImportanceTier | 'all';
  highlightedTechId: string | null;
  isCompleted: boolean;
  selectedPracticeOptionId?: string;
  onToggleComplete: (stationId: string) => void;
  onAnswerPractice: (stationId: string, optionId: string, isCorrect: boolean) => void;
  onSelectStation: (stationId: string, techId?: string | null) => void;
  onOpenCaseArea: (caseId: string, areaId: string) => void;
  onOpenOntology: (nodeId: string) => void;
}

/** 문자열 안의 `inline code`를 깔끔한 <code> 요소로 렌더링 */
function renderRichText(text: string): ReactNode {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) =>
    part.startsWith('`') && part.endsWith('`') && part.length > 2 ? (
      <code key={idx} className="inline-code">
        {part.slice(1, -1)}
      </code>
    ) : (
      part
    ),
  );
}

export function StationDetail({
  station,
  activeGoal,
  tierFilter,
  highlightedTechId,
  isCompleted,
  selectedPracticeOptionId,
  onToggleComplete,
  onAnswerPractice,
  onSelectStation,
  onOpenCaseArea,
  onOpenOntology,
}: StationDetailProps) {
  const [showAllTechs, setShowAllTechs] = useState(false);
  const relatedCaseAreas = getCaseStudyAreasByStation(station.id);

  const line = LINE_BY_ID.get(station.lineId);
  const stepIndex = activeGoal.steps.findIndex((s) => s.stationId === station.id);
  const currentGoalStep = stepIndex >= 0 ? activeGoal.steps[stepIndex] : undefined;
  const prevStep = stepIndex > 0 ? activeGoal.steps[stepIndex - 1] : undefined;
  const nextStep =
    stepIndex >= 0 && stepIndex < activeGoal.steps.length - 1
      ? activeGoal.steps[stepIndex + 1]
      : undefined;

  const allTechs = getStationTechnologies(station.id);
  const visibleTechs =
    tierFilter === 'all' ? allTechs : allTechs.filter((t) => t.tier === tierFilter);

  const featuredSet = new Set(station.featuredTechIds);
  const highlightIsOutsideFeatured =
    highlightedTechId !== null &&
    visibleTechs.some((t) => t.id === highlightedTechId && !featuredSet.has(t.id));

  useEffect(() => {
    if (highlightIsOutsideFeatured) {
      setShowAllTechs(true);
    }
  }, [highlightIsOutsideFeatured]);

  const defaultCollapsedList = (() => {
    const featuredMatches = visibleTechs.filter(
      (t) => featuredSet.has(t.id) || t.id === highlightedTechId,
    );
    return (featuredMatches.length > 0 ? featuredMatches : visibleTechs).slice(0, 6);
  })();

  const displayedTechs = showAllTechs ? visibleTechs : defaultCollapsedList;
  const hiddenCount = Math.max(0, visibleTechs.length - displayedTechs.length);
  const selectedOption = station.practice.options.find(
    (opt) => opt.id === selectedPracticeOptionId,
  );

  const sources = station.sourceIds
    .map((id) => SOURCE_BY_ID.get(id))
    .filter((s): s is NonNullable<typeof s> => s !== undefined);

  const showDuplicateMiniLab =
    activeGoal.id === 'goal-incident-duplicate-signup' && currentGoalStep !== undefined;

  return (
    <section className="panel detail-panel" aria-label={`${station.name} 상세 안내`}>
      {/* 헤더 */}
      <div className="detail-top">
        <div className="detail-badges">
          {line && (
            <span
              className="badge"
              style={{
                background: `${line.color}14`,
                color: line.color,
                borderColor: `${line.color}44`,
              }}
            >
              {line.shortName}
            </span>
          )}
          <span className={`badge badge-tier-${station.tier}`}>
            {TIER_META[station.tier].label}
          </span>
          <span className="badge badge-tool">12단계 중 {station.stageNumber}단계</span>
          {isCompleted && <span className="badge badge-done">완료 ✓</span>}
        </div>

        <div className="detail-header">
          <div>
            <h2 className="detail-title">{station.name}</h2>
            <div className="detail-en">{station.englishName}</div>
          </div>
          <div className="case-entry-actions">
            <button
              type="button"
              className="ontology-jump-pill"
              onClick={() => onOpenOntology(station.id)}
            >
              3D/4D 온톨로지에서 보기
            </button>
            <button
              type="button"
              className={`btn btn-sm${isCompleted ? '' : ' btn-primary'}`}
              onClick={() => onToggleComplete(station.id)}
            >
              {isCompleted ? '완료 해제' : '완료 표시'}
            </button>
          </div>
        </div>
      </div>

      {/* 최상단: 선택한 목표에서 지금 바로 할 일 */}
      {currentGoalStep && (
        <div
          className={`detail-goal-callout${activeGoal.direction === 'reverse' ? ' reverse' : ''}`}
        >
          <div className="detail-goal-eyebrow">
            {activeGoal.shortTitle} · {stepIndex + 1}/{activeGoal.steps.length}단계 지금 할 일
          </div>
          <strong className="detail-goal-title">{currentGoalStep.stepTitle}</strong>
          <p className="detail-goal-action">{renderRichText(currentGoalStep.action)}</p>
          <p className="detail-goal-origin">{renderRichText(currentGoalStep.originStageNote)}</p>
          <div className="detail-goal-nav">
            {prevStep && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onSelectStation(prevStep.stationId, null)}
              >
                ← 이전: {STATION_BY_ID.get(prevStep.stationId)?.name}
              </button>
            )}
            {nextStep && (
              <button
                type="button"
                className={`btn btn-sm${
                  activeGoal.direction === 'reverse' ? ' btn-reverse' : ' btn-primary'
                }`}
                onClick={() => onSelectStation(nextStep.stationId, null)}
              >
                다음: {STATION_BY_ID.get(nextStep.stationId)?.name} →
              </button>
            )}
          </div>
        </div>
      )}

      {/* 한 문장 쉬운 설명 (본문 ~16px) */}
      <p className="detail-summary">{station.plainSummary}</p>

      {/* 실전 사례 양방향 역링크 */}
      {relatedCaseAreas.length > 0 && (
        <div className="detail-case-links" aria-label="관련 실전 사례 영역">
          <span className="detail-case-label">실전 사례에서 보기 · gon-stock03</span>
          <div className="link-pills">
            {relatedCaseAreas.map(({ caseStudy, area }) => (
              <button
                key={`${caseStudy.id}-${area.id}`}
                type="button"
                className="case-backlink-pill"
                onClick={() => onOpenCaseArea(caseStudy.id, area.id)}
              >
                {area.order}. {area.title} →
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 중복 신청 사고 미니 실험 (역추적 시나리오에서 직접 결과 차이 체험) */}
      {showDuplicateMiniLab && (
        <DuplicateSignupMiniLab key={station.id} stationId={station.id} />
      )}

      {/* 만드는 것 & 예시 */}
      <div className="detail-section">
        <h3>무엇을 만들고 왜 다음이 필요한가</h3>
        <dl className="clean-dl">
          <div>
            <dt>만드는 결과물</dt>
            <dd>{renderRichText(station.deliverable)}</dd>
          </div>
          <div>
            <dt>다음 단계가 필요한 이유</dt>
            <dd>{renderRichText(station.whyNextMatters)}</dd>
          </div>
          <div>
            <dt>구체 예시 (가상 동네 행사 신청 앱)</dt>
            <dd>{renderRichText(station.concreteExample)}</dd>
          </div>
        </dl>
      </div>

      {/* 1문항 자가 실습 */}
      <div className="detail-section">
        <h3>짧은 실습과 성공 증거</h3>
        <div className="practice-box">
          <p className="practice-prompt">{station.practice.prompt}</p>
          <div className="practice-options" role="group" aria-label="실습 선택지">
            {station.practice.options.map((opt) => {
              const isPicked = selectedPracticeOptionId === opt.id;
              const cls = isPicked
                ? opt.isCorrect
                  ? 'practice-opt selected-correct'
                  : 'practice-opt selected-wrong'
                : 'practice-opt';
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={cls}
                  aria-pressed={isPicked}
                  onClick={() => onAnswerPractice(station.id, opt.id, opt.isCorrect)}
                >
                  {renderRichText(opt.label)}
                </button>
              );
            })}
          </div>
          <div role="status" aria-live="polite">
            {selectedOption && (
              <div
                className={`practice-feedback ${selectedOption.isCorrect ? 'correct' : 'wrong'}`}
              >
                <strong>{selectedOption.isCorrect ? '정답 · ' : '오답 · '}</strong>
                {renderRichText(selectedOption.feedback)}
              </div>
            )}
          </div>
          <div className="evidence-note">
            <strong>성공 증거:</strong> {renderRichText(station.practice.successEvidence)}
          </div>
        </div>
      </div>

      {/* 사람 판단 vs AI 위임 */}
      <div className="detail-section">
        <h3>사람의 판단 vs AI에게 맡길 일</h3>
        <div className="split-cols">
          <div className="role-box">
            <strong>사람이 판단·책임</strong>
            <ul>
              {station.humanJudgement.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="role-box">
            <strong>AI에게 위임·보조</strong>
            <ul>
              {station.aiDelegation.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* 연결된 개별 기술·도구 (밀도 유지: 대표 항목 우선, 나머지는 펼치기로 탐색) */}
      <div className="detail-section">
        <div className="section-head-row">
          <h3>
            연결된 기술 · 선택 도구 ({visibleTechs.length}개)
          </h3>
          {(hiddenCount > 0 || (showAllTechs && visibleTechs.length > defaultCollapsedList.length)) && (
            <button
              type="button"
              className="btn btn-sm"
              aria-expanded={showAllTechs}
              onClick={() => setShowAllTechs((v) => !v)}
            >
              {showAllTechs ? '핵심만 보기' : `나머지 ${hiddenCount}개 더 보기`}
            </button>
          )}
        </div>
        <p className="helper-copy">
          <strong>원리</strong>를 먼저 이해하고, <strong>선택 도구</strong>는 환경에 맞는 1~2개만
          고릅니다.
        </p>

        {visibleTechs.length === 0 ? (
          <p className="helper-copy">
            {tierFilter === 'all'
              ? '연결된 기술이 없습니다.'
              : `현재 중요도 필터(${TIER_META[tierFilter].label})에 해당하는 기술이 없습니다. 상단에서 ‘전체’를 눌러 보세요.`}
          </p>
        ) : (
          <div className="tech-list">
            {displayedTechs.map((tech) => {
              const otherStations = tech.stationIds.filter((id) => id !== station.id);
              const techSource = SOURCE_BY_ID.get(tech.sourceId);
              return (
                <div
                  key={tech.id}
                  className={`tech-item${highlightedTechId === tech.id ? ' highlighted' : ''}`}
                >
                  <div className="tech-item-head">
                    <span className="tech-name">{tech.name}</span>
                    <span
                      className={`badge ${
                        tech.kind === 'principle' ? 'badge-principle' : 'badge-tool'
                      }`}
                    >
                      {tech.kind === 'principle' ? '원리' : '선택 도구'}
                    </span>
                    <span className={`badge badge-tier-${tech.tier}`}>
                      {TIER_META[tech.tier].label}
                    </span>
                  </div>
                  <p className="tech-summary">{tech.summary}</p>
                  <p className="tech-when">
                    <strong>언제 쓰나:</strong> {tech.whenToUse}
                  </p>
                  <div className="tech-meta-row">
                    {techSource && (
                      <a
                        href={techSource.url}
                        target="_blank"
                        rel="noreferrer"
                        className="tech-src-link"
                        title={`${SOURCE_RELATION_META[tech.sourceRelation].label} · ${techSource.title} (${techSource.url})`}
                      >
                        [{SOURCE_RELATION_META[tech.sourceRelation].label}] {techSource.title}
                        {techSource.verificationStatus !== 'verified'
                          ? ` (${VERIFICATION_STATUS_META[techSource.verificationStatus].shortLabel})`
                          : ''}
                        <span className="sr-only"> (새 탭에서 열림)</span>
                      </a>
                    )}
                    {otherStations.map((otherId) => {
                      const target = STATION_BY_ID.get(otherId);
                      if (!target) return null;
                      return (
                        <button
                          key={otherId}
                          type="button"
                          className="station-jump-pill"
                          onClick={() => onSelectStation(otherId, tech.id)}
                        >
                          {target.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 선행 / 후속 관계 */}
      <div className="detail-section">
        <h3>앞뒤로 이어지는 분야</h3>
        <div className="link-pills">
          {station.prerequisites.map((id) => {
            const pre = STATION_BY_ID.get(id);
            if (!pre) return null;
            return (
              <button
                key={`pre-${id}`}
                type="button"
                className="station-jump-pill"
                onClick={() => onSelectStation(id, null)}
              >
                ← 선행: {pre.name}
              </button>
            );
          })}
          {station.nextStations.map((id) => {
            const nxt = STATION_BY_ID.get(id);
            if (!nxt) return null;
            return (
              <button
                key={`nxt-${id}`}
                type="button"
                className="station-jump-pill"
                onClick={() => onSelectStation(id, null)}
              >
                후속: {nxt.name} →
              </button>
            );
          })}
        </div>
      </div>

      {/* 공식 출처 */}
      <div className="detail-section">
        <h3>분야 대표 출처와 확인 상태</h3>
        <ul className="source-list">
          {sources.map((src) => (
            <li key={src.id} className="source-item">
              <a href={src.url} target="_blank" rel="noreferrer">
                {src.title}
                <span className="sr-only"> (새 탭에서 열림)</span>
              </a>
              <div className="source-meta">
                {src.organization} · {VERIFICATION_STATUS_META[src.verificationStatus].label}
                {src.lastVerifiedAt ? ` (${src.lastVerifiedAt})` : ''}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
