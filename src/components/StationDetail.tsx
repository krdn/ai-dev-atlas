import type { ReactNode } from 'react';
import {
  getStationTechnologies,
  LINE_BY_ID,
  SOURCE_BY_ID,
  STATION_BY_ID,
  TIER_META,
} from '../data';
import type { GoalPath, ImportanceTier, Station } from '../types/atlas';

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
}: StationDetailProps) {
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
  const principleTechs = visibleTechs.filter((t) => t.kind === 'principle');
  const toolTechs = visibleTechs.filter((t) => t.kind === 'tool');

  const selectedOption = station.practice.options.find(
    (opt) => opt.id === selectedPracticeOptionId,
  );

  const sources = station.sourceIds
    .map((id) => SOURCE_BY_ID.get(id))
    .filter((s) => s !== undefined);

  return (
    <section className="panel detail-panel" aria-label={`${station.name} 역 상세 안내`}>
      <div>
        <div className="detail-badges">
          {line && (
            <span
              className="badge"
              style={{
                background: `${line.color}18`,
                color: line.color,
                borderColor: `${line.color}55`,
              }}
            >
              {line.shortName} · {line.symbolLabel}
            </span>
          )}
          <span className={`badge badge-tier-${station.tier}`}>
            {TIER_META[station.tier].label}
          </span>
          <span className="badge badge-tool">12단계 중 {station.stageNumber}단계</span>
          {isCompleted && <span className="badge badge-done">학습 완료 ✓</span>}
        </div>

        <div className="detail-header">
          <div>
            <h2 className="detail-title">
              {station.order}. {station.name}
            </h2>
            <div className="detail-en">{station.englishName}</div>
          </div>
          <button
            type="button"
            className={`btn btn-sm${isCompleted ? '' : ' btn-primary'}`}
            onClick={() => onToggleComplete(station.id)}
          >
            {isCompleted ? '완료 해제' : '완료 표시'}
          </button>
        </div>
      </div>

      {/* 현재 목표 경로 내 역할 (정방향 / 역방향 복구 맥락) */}
      {currentGoalStep && (
        <div
          className={`detail-goal-callout${activeGoal.direction === 'reverse' ? ' reverse' : ''}`}
        >
          <strong>
            [{activeGoal.shortTitle} · {stepIndex + 1}/{activeGoal.steps.length}단계]{' '}
            {currentGoalStep.stepTitle}
          </strong>
          <p style={{ margin: '0.3rem 0 0' }}>{renderRichText(currentGoalStep.action)}</p>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
            {renderRichText(currentGoalStep.originStageNote)}
          </p>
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

      {/* 쉬운 한 문장 */}
      <p className="detail-summary">{station.plainSummary}</p>

      {/* 무엇을 만들고 다음이 왜 필요한지 + 구체 예시 */}
      <div className="detail-section">
        <h3>무엇을 만들고 다음 단계가 왜 필요한가</h3>
        <div className="kv-grid">
          <div className="kv-box">
            <span className="kv-label">이 역에서 만드는 산출물</span>
            {renderRichText(station.deliverable)}
          </div>
          <div className="kv-box">
            <span className="kv-label">다음 단계가 필요한 이유</span>
            {renderRichText(station.whyNextMatters)}
          </div>
          <div className="kv-box">
            <span className="kv-label">구체 예시 (가상 동네 행사 신청 앱)</span>
            {renderRichText(station.concreteExample)}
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

      {/* 1문항 자가 실습과 성공 증거·오답 피드백 */}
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
            <strong>성공 증거 기준:</strong> {renderRichText(station.practice.successEvidence)}
          </div>
        </div>
      </div>

      {/* 연결된 개별 기술(원리)과 선택지 도구 분리 */}
      <div className="detail-section">
        <h3>
          연결된 기술과 선택지 도구 ({visibleTechs.length}/{allTechs.length})
        </h3>
        <p style={{ margin: 0, fontSize: '0.79rem', color: 'var(--ink-muted)' }}>
          <strong>핵심 원리</strong>를 먼저 익히고, <strong>선택지 도구</strong>는 팀·환경에 맞는
          1~2개만 골라 써도 충분합니다.
        </p>

        {visibleTechs.length === 0 && (
          <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
            현재 중요도 필터({TIER_META[tierFilter as ImportanceTier]?.label})에 해당하는 기술이
            없습니다. 상단에서 ‘전체’를 선택해 보세요.
          </p>
        )}

        {[
          { heading: '핵심 원리', list: principleTechs },
          { heading: '선택지 도구 (전부 학습 불필요)', list: toolTechs },
        ].map(({ heading, list }) =>
          list.length > 0 ? (
            <div key={heading} className="tech-list">
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--ink-secondary)' }}>
                {heading}
              </div>
              {list.map((tech) => {
                const otherStations = tech.stationIds.filter((id) => id !== station.id);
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
                        {tech.kind === 'principle' ? '원리' : '선택지'}
                      </span>
                      <span className={`badge badge-tier-${tech.tier}`}>
                        {TIER_META[tech.tier].label}
                      </span>
                    </div>
                    <p className="tech-summary">{tech.summary}</p>
                    <p className="tech-selection-note">{tech.selectionNote}</p>
                    {otherStations.length > 0 && (
                      <div className="link-pills">
                        <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                          함께 연결된 역:
                        </span>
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
                              {target.order}. {target.name}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null,
        )}
      </div>

      {/* 선행 / 후속 관계 */}
      <div className="detail-section">
        <h3>선행 역 · 후속 역 이동</h3>
        <div className="kv-box">
          <span className="kv-label">선행 역 (먼저 알면 좋은 곳)</span>
          <div className="link-pills">
            {station.prerequisites.length === 0 ? (
              <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                가장 첫 출발 역입니다.
              </span>
            ) : (
              station.prerequisites.map((id) => {
                const pre = STATION_BY_ID.get(id);
                if (!pre) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    className="station-jump-pill"
                    onClick={() => onSelectStation(id, null)}
                  >
                    ← {pre.order}. {pre.name}
                  </button>
                );
              })
            )}
          </div>
          <span className="kv-label" style={{ marginTop: '0.6rem' }}>
            후속 역 (다음으로 이어지는 곳)
          </span>
          <div className="link-pills">
            {station.nextStations.map((id) => {
              const nxt = STATION_BY_ID.get(id);
              if (!nxt) return null;
              return (
                <button
                  key={id}
                  type="button"
                  className="station-jump-pill"
                  onClick={() => onSelectStation(id, null)}
                >
                  {nxt.order}. {nxt.name} →
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 공식 출처 및 최종 확인일 */}
      <div className="detail-section">
        <h3>공식 출처와 확인일</h3>
        <ul className="source-list">
          {sources.map((src) => (
            <li key={src.id} className="source-item">
              <a href={src.url} target="_blank" rel="noreferrer">
                {src.title}
                <span className="sr-only"> (새 탭에서 열림)</span>
              </a>
              <div className="source-meta">
                {src.organization} · 최종 확인일: {src.lastVerifiedAt}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
