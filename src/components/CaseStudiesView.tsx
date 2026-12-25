import { useEffect, useMemo, useRef, useState } from 'react';
import { STATION_BY_ID, TECH_BY_ID } from '../data';
import type { CaseStudy } from '../types/atlas';
import { loadCaseChecklist, resetCaseChecklist, saveCaseChecklist } from '../utils/storage';

interface CaseStudiesViewProps {
  caseStudy: CaseStudy;
  activeAreaId?: string;
  onSelectArea: (areaId: string | undefined) => void;
  onSelectStation: (stationId: string) => void;
  onSelectTech: (techId: string) => void;
  onOpenOntology: (nodeId: string) => void;
}

/** 클립보드 API 우선 복사 + 미지원·제한 환경 textarea fallback */
async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback 진행
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function CaseStudiesView({
  caseStudy,
  activeAreaId,
  onSelectArea,
  onSelectStation,
  onSelectTech,
  onOpenOntology,
}: CaseStudiesViewProps) {
  const [expandedAreaIds, setExpandedAreaIds] = useState<string[]>(() =>
    activeAreaId ? [activeAreaId] : [],
  );
  const [activeTemplateId, setActiveTemplateId] = useState<string>(
    () => caseStudy.adoptionKit.templates[0]?.id ?? '',
  );

  const initialChecklist = useMemo(() => loadCaseChecklist(caseStudy.id), [caseStudy.id]);
  const [checkedIds, setCheckedIds] = useState<string[]>(initialChecklist.checkedIds);
  const [checklistStorageNotice, setChecklistStorageNotice] = useState<string | null>(() =>
    initialChecklist.incompatibleVersion
      ? '상위 버전 체크리스트 데이터가 감지되어 기존 저장본을 덮어쓰지 않습니다.'
      : !initialChecklist.storageAvailable
        ? '브라우저 저장소가 제한되어 체크 상태가 이 화면에만 임시 유지됩니다.'
        : null,
  );
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const loaded = loadCaseChecklist(caseStudy.id);
    setCheckedIds(loaded.checkedIds);
    setActiveTemplateId(caseStudy.adoptionKit.templates[0]?.id ?? '');
  }, [caseStudy.id, caseStudy.adoptionKit.templates]);

  useEffect(() => {
    if (!activeAreaId) return;
    setExpandedAreaIds((prev) => (prev.includes(activeAreaId) ? prev : [...prev, activeAreaId]));
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`case-area-${activeAreaId}`);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 40);
    return () => window.clearTimeout(timer);
  }, [activeAreaId]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const showCopyFeedback = (message: string) => {
    setCopyStatus(message);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus(null);
      copyTimerRef.current = null;
    }, 4000);
  };

  const allExpanded = expandedAreaIds.length === caseStudy.areas.length;

  const handleToggleAllAreas = () => {
    if (allExpanded) {
      setExpandedAreaIds([]);
      onSelectArea(undefined);
    } else {
      setExpandedAreaIds(caseStudy.areas.map((a) => a.id));
    }
  };

  const handleToggleArea = (areaId: string) => {
    setExpandedAreaIds((prev) => {
      const isOpen = prev.includes(areaId);
      if (isOpen) {
        if (activeAreaId === areaId) onSelectArea(undefined);
        return prev.filter((id) => id !== areaId);
      }
      onSelectArea(areaId);
      return [...prev, areaId];
    });
  };

  const handleJumpAreaChip = (areaId: string) => {
    setExpandedAreaIds((prev) => (prev.includes(areaId) ? prev : [...prev, areaId]));
    onSelectArea(areaId);
    const el = document.getElementById(`case-area-${areaId}`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);
  const totalChecklistCount = caseStudy.adoptionKit.checklist.length;
  const completedChecklistCount = checkedIds.length;
  const progressPct =
    totalChecklistCount > 0 ? Math.round((completedChecklistCount / totalChecklistCount) * 100) : 0;

  const checklistByPhase = useMemo(() => {
    const groups: Array<{ phase: string; items: typeof caseStudy.adoptionKit.checklist }> = [];
    const byPhase = new Map<string, typeof caseStudy.adoptionKit.checklist>();
    for (const item of caseStudy.adoptionKit.checklist) {
      const list = byPhase.get(item.phase);
      if (list) {
        list.push(item);
      } else {
        const nextList = [item];
        byPhase.set(item.phase, nextList);
        groups.push({ phase: item.phase, items: nextList });
      }
    }
    return groups;
  }, [caseStudy.adoptionKit.checklist]);

  const handleToggleChecklistItem = (itemId: string) => {
    setCheckedIds((prev) => {
      const next = prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId];
      if (!initialChecklist.incompatibleVersion) {
        const ok = saveCaseChecklist(caseStudy.id, next);
        if (!ok) {
          setChecklistStorageNotice(
            '브라우저 저장소가 제한되어 체크 상태가 이 화면에만 임시 유지됩니다.',
          );
        }
      }
      return next;
    });
  };

  const handleResetChecklist = () => {
    setCheckedIds([]);
    if (!initialChecklist.incompatibleVersion) {
      resetCaseChecklist(caseStudy.id);
    }
    showCopyFeedback('적용 키트 체크리스트를 초기화했습니다.');
  };

  const handleCopyChecklistMarkdown = async () => {
    const lines: string[] = [
      `# 내 프로젝트 적용 체크리스트 (${caseStudy.id} 기반 · 도구 중립)`,
      '',
      `진행률: ${completedChecklistCount} / ${totalChecklistCount} 완료`,
      '',
    ];
    for (const group of checklistByPhase) {
      lines.push(`## ${group.phase}`);
      for (const item of group.items) {
        const mark = checkedSet.has(item.id) ? 'x' : ' ';
        lines.push(`- [${mark}] **${item.title}** — ${item.detail}`);
      }
      lines.push('');
    }
    const ok = await copyTextWithFallback(lines.join('\n'));
    showCopyFeedback(
      ok
        ? '체크리스트 마크다운을 클립보드에 복사했습니다.'
        : '자동 복사가 제한되어 있습니다. 브라우저 권한을 확인하거나 내용을 직접 선택해 복사하세요.',
    );
  };

  const activeTemplate =
    caseStudy.adoptionKit.templates.find((t) => t.id === activeTemplateId) ??
    caseStudy.adoptionKit.templates[0];

  const handleCopyTemplate = async () => {
    if (!activeTemplate) return;
    const ok = await copyTextWithFallback(activeTemplate.content);
    showCopyFeedback(
      ok
        ? `‘${activeTemplate.title}’(${activeTemplate.filename}) 템플릿을 복사했습니다.`
        : `자동 복사에 실패했습니다. ‘${activeTemplate.filename}’ 코드 영역을 직접 선택해 복사하세요.`,
    );
  };

  return (
    <section className="full-view case-study-view" aria-label="실전 프로젝트 사례 및 적용 키트">
      {/* 상단 스냅샷 히어로 배너 */}
      <div className="panel case-hero">
        <div className="case-hero-top">
          <div className="detail-badges">
            <span className="badge badge-principle">실전 사례 · 기준일 {caseStudy.snapshotDate}</span>
            <span className="badge badge-tier-essential">모의투자 전용 · 실거래 영구 잠금</span>
            <span className="badge badge-tool">도구 중립적 적용 키트 포함</span>
          </div>
          <a
            href={caseStudy.repoUrl}
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm"
          >
            공개 저장소 보기 ↗
            <span className="sr-only"> (새 탭에서 열림)</span>
          </a>
        </div>

        <h2 className="case-hero-title">{caseStudy.title}</h2>
        <p className="body-lead">{caseStudy.subtitle}</p>

        <div className="case-disclaimer" role="note">
          <strong>정적 스냅샷 · 안전 경계 안내:</strong> {caseStudy.snapshotDisclaimer}
        </div>

        <div className="case-metrics-grid" aria-label="프로젝트 정량 스냅샷">
          {caseStudy.metrics.map((metric) => (
            <div key={metric.label} className="case-metric-card">
              <div className="case-metric-label">{metric.label}</div>
              <div className="case-metric-value">{metric.value}</div>
              <div className="case-metric-detail">{metric.detail}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 현재 서비스·운영 구조 & 정직한 검증 사례 */}
      <div className="panel case-arch-panel">
        <div className="section-head-row">
          <h3 className="case-section-title">현재 서비스 · 4평면 물리 분리 · 2단계 Docker 24/7 운영 구조</h3>
          <button
            type="button"
            className="ontology-jump-pill"
            onClick={() => onOpenOntology('plane:P')}
          >
            3D/4D 온톨로지에서 4평면 보기 →
          </button>
        </div>
        <p className="body-lead">{caseStudy.liveStatus.summary}</p>

        <div className="case-planes-grid" aria-label="4평면 물리 분리 구조">
          {caseStudy.architecturePlanes.map((plane) => (
            <div
              key={plane.code}
              className={`case-plane-card${plane.code === 'Plane L' ? ' locked' : ''}`}
            >
              <div className="case-plane-head">
                <span className="case-plane-code">{plane.code}</span>
                <span className="case-plane-status">{plane.status}</span>
              </div>
              <strong className="case-plane-name">{plane.name}</strong>
              <p className="case-plane-desc">{plane.purpose}</p>
              <div className="case-plane-boundary">
                <strong>격리 경계:</strong> {plane.boundary}
              </div>
            </div>
          ))}
        </div>

        <div className="case-ops-split">
          <div className="case-ops-box">
            <h4>2단계 Docker 24/7 루프백 운영 통제</h4>
            <p className="case-ops-lead">{caseStudy.liveStatus.deploymentModel}</p>
            <ul className="case-bullet-list">
              {caseStudy.liveStatus.securityControls.map((ctrl) => (
                <li key={ctrl}>{ctrl}</li>
              ))}
            </ul>
          </div>

          <div className="case-honest-box">
            <h4>정직한 검증 사례 (실패를 숨기지 않은 Gate 1)</h4>
            <p>{caseStudy.liveStatus.honestValidation}</p>
            <p className="case-ops-disclaimer">{caseStudy.liveStatus.disclaimer}</p>
          </div>
        </div>
      </div>

      {/* 9개 영역 실전 분석 */}
      <div className="panel case-areas-header">
        <div className="section-head-row">
          <div>
            <h3 className="case-section-title">9개 영역별 기술 선택 근거 · 대안 비교 · 실전 교훈</h3>
            <p className="helper-copy">
              기본 화면은 <strong>입문자용 3줄 요약</strong>으로 간결하게 보여주고, 각 영역의{' '}
              <strong>심화 펼치기</strong>에서 실무 대안 비교·트레이드오프·실제 장애 교훈과 AI Dev
              Atlas 노선도/기술 사전 연결을 확인할 수 있습니다.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            aria-pressed={allExpanded}
            onClick={handleToggleAllAreas}
          >
            {allExpanded ? '심화 모두 접기' : '심화 전체 펼치기'}
          </button>
        </div>

        <nav className="case-area-nav" aria-label="9개 영역 빠른 이동">
          {caseStudy.areas.map((area) => {
            const isSelected = activeAreaId === area.id;
            return (
              <button
                key={area.id}
                type="button"
                className={`case-area-chip${isSelected ? ' active' : ''}`}
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => handleJumpAreaChip(area.id)}
              >
                <span className="case-area-chip-num">{area.order}</span>
                <span>{area.title}</span>
              </button>
            );
          })}
          <a href="#adoption-kit" className="case-area-chip kit-jump">
            ↓ 내 프로젝트 적용 키트
          </a>
        </nav>
      </div>

      <div className="case-areas-list">
        {caseStudy.areas.map((area) => {
          const isExpanded = expandedAreaIds.includes(area.id);
          const isHighlighted = activeAreaId === area.id;
          const detailId = `case-area-detail-${area.id}`;

          return (
            <article
              key={area.id}
              id={`case-area-${area.id}`}
              className={`panel case-area-card${isHighlighted ? ' highlighted' : ''}`}
            >
              <div className="case-area-head">
                <div className="case-area-title-group">
                  <div className="detail-badges">
                    <span className="case-area-order">
                      {String(area.order).padStart(2, '0')}
                    </span>
                    <span className="badge badge-tool">{area.stageLabel}</span>
                    {isHighlighted && <span className="badge badge-principle">선택된 영역</span>}
                  </div>
                  <h4 className="case-area-title">{area.title}</h4>
                </div>
                <div className="case-entry-actions">
                  <button
                    type="button"
                    className="ontology-jump-pill"
                    onClick={() => onOpenOntology(`case:${area.id}`)}
                  >
                    3D/4D 온톨로지에서 보기
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm${isExpanded ? '' : ' btn-primary'}`}
                    aria-expanded={isExpanded}
                    aria-controls={detailId}
                    onClick={() => handleToggleArea(area.id)}
                  >
                    {isExpanded ? '심화 접기 ▲' : '아키텍처·대안 비교·실전 교훈 펼치기 ▼'}
                  </button>
                </div>
              </div>

              {/* 입문자용 상단 요약 (기본 노출) */}
              <div className="case-easy-block">
                <ul className="case-easy-list">
                  {area.easySummary.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>

                <div className="case-why-short">
                  <strong>왜 이 조합인가:</strong> {area.whyShort}
                </div>

                <div className="case-stack-badges" aria-label="핵심 사용 기술">
                  {area.stackBadges.map((item) => (
                    <span key={item.name} className="case-stack-pill">
                      <strong>{item.name}</strong>
                      <span className="case-stack-role">{item.role}</span>
                    </span>
                  ))}
                </div>
              </div>

              {/* 실무자용 심화 펼치기 */}
              {isExpanded && (
                <div id={detailId} className="case-deep-block">
                  <div className="case-deep-section">
                    <h5>기술 선택 · 대안 비교 · 실제 감수한 트레이드오프</h5>
                    <div className="case-choices-grid">
                      {area.choices.map((choice) => (
                        <div key={choice.chosen} className="case-choice-card">
                          <div className="case-choice-chosen">
                            <span className="badge badge-principle">선택</span>
                            <strong>{choice.chosen}</strong>
                          </div>
                          <div className="case-choice-alts">
                            <strong>비교한 대안:</strong> {choice.alternatives.join(' · ')}
                          </div>
                          <p className="case-choice-rationale">
                            <strong>선택 근거:</strong> {choice.rationale}
                          </p>
                          <p className="case-choice-tradeoff">
                            <strong>감수한 트레이드오프:</strong> {choice.tradeoff}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="case-deep-section">
                    <h5>실제 겪은 장애 · 전환 교훈</h5>
                    <div className="case-lessons-list">
                      {area.lessons.map((lesson) => (
                        <div key={lesson.incident} className="case-lesson-item">
                          <div className="case-lesson-incident">
                            <span className="badge badge-tier-essential">실전 제약·장애</span>
                            <p>{lesson.incident}</p>
                          </div>
                          <div className="case-lesson-fix">
                            <span className="badge badge-done">해결·방어 장치</span>
                            <p>{lesson.fix}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="case-deep-section case-atlas-links">
                    <h5>AI Dev Atlas 연결 역 · 기술 사전 바로가기</h5>
                    <div className="case-jump-group">
                      <span className="case-jump-label">노선도 역</span>
                      <div className="link-pills">
                        {area.relatedStationIds.map((stationId) => {
                          const station = STATION_BY_ID.get(stationId);
                          if (!station) return null;
                          return (
                            <button
                              key={stationId}
                              type="button"
                              className="station-jump-pill"
                              onClick={() => onSelectStation(stationId)}
                            >
                              {station.order}. {station.name} →
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="case-jump-group">
                      <span className="case-jump-label">기술 사전</span>
                      <div className="link-pills">
                        {area.relatedTechIds.map((techId) => {
                          const tech = TECH_BY_ID.get(techId);
                          if (!tech) return null;
                          return (
                            <button
                              key={techId}
                              type="button"
                              className="case-tech-jump-pill"
                              onClick={() => onSelectTech(techId)}
                            >
                              {tech.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* 하단: 도구 중립적 내 프로젝트 적용 키트 */}
      <section id="adoption-kit" className="panel case-kit-panel" aria-label="내 프로젝트 적용 키트">
        <div className="case-kit-head">
          <div>
            <span className="badge badge-principle">도구 중립 · 바로 적용</span>
            <h3 className="case-section-title">내 프로젝트 적용 키트</h3>
            <p className="body-lead">{caseStudy.adoptionKit.intro}</p>
          </div>
        </div>

        {/* 복사·초기화 라이브 피드백 */}
        <div role="status" aria-live="polite" className="case-live-region">
          {copyStatus && <div className="share-toast">{copyStatus}</div>}
          {checklistStorageNotice && <div className="storage-warn">{checklistStorageNotice}</div>}
        </div>

        {/* 1) 7단계 14개 실행 체크리스트 */}
        <div className="case-kit-block">
          <div className="section-head-row">
            <div>
              <h4 className="case-kit-subtitle">
                1. 7단계 실행 체크리스트 ({completedChecklistCount} / {totalChecklistCount} 완료 ·{' '}
                {progressPct}%)
              </h4>
              <p className="helper-copy">
                체크 상태는 이 브라우저에 자동 저장됩니다. 현재 프로젝트에 적용하며 하나씩 점검해
                보세요.
              </p>
            </div>
            <div className="case-kit-actions">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={handleCopyChecklistMarkdown}
              >
                체크리스트 마크다운 복사
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={completedChecklistCount === 0}
                onClick={handleResetChecklist}
              >
                초기화
              </button>
            </div>
          </div>

          <div
            className="case-progress-bar"
            role="progressbar"
            aria-label="적용 체크리스트 진행률"
            aria-valuenow={completedChecklistCount}
            aria-valuemin={0}
            aria-valuemax={totalChecklistCount}
          >
            <div className="case-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>

          <div className="case-checklist-groups">
            {checklistByPhase.map((group) => (
              <div key={group.phase} className="case-checklist-phase">
                <h5 className="case-phase-heading">{group.phase}</h5>
                <div className="case-checklist-items">
                  {group.items.map((item) => {
                    const isChecked = checkedSet.has(item.id);
                    return (
                      <label
                        key={item.id}
                        className={`case-check-item${isChecked ? ' checked' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleChecklistItem(item.id)}
                        />
                        <span className="case-check-body">
                          <strong className="case-check-title">{item.title}</strong>
                          <span className="case-check-detail">{item.detail}</span>
                          <span className="case-check-why">이유: {item.why}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 2) 도구 중립적 복붙 스타터 템플릿 3종 */}
        <div className="case-kit-block">
          <h4 className="case-kit-subtitle">2. 복붙 스타터 템플릿 3종 (도구 중립)</h4>
          <p className="helper-copy">
            특정 에이전트나 플랫폼에 종속되지 않는 범용 마크다운 템플릿입니다. 저장소 루트에
            복사해 프로젝트 명령에 맞게 수정해 쓰세요.
          </p>

          <div className="case-template-tabs" role="tablist" aria-label="스타터 템플릿 선택">
            {caseStudy.adoptionKit.templates.map((tpl) => {
              const isSelected = tpl.id === activeTemplate?.id;
              return (
                <button
                  key={tpl.id}
                  id={`tab-${tpl.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`panel-${tpl.id}`}
                  className={`tab-btn case-template-tab${isSelected ? ' active' : ''}`}
                  onClick={() => setActiveTemplateId(tpl.id)}
                >
                  {tpl.title}
                </button>
              );
            })}
          </div>

          {activeTemplate && (
            <div
              id={`panel-${activeTemplate.id}`}
              role="tabpanel"
              aria-labelledby={`tab-${activeTemplate.id}`}
              className="case-template-panel"
            >
              <div className="case-template-head">
                <div>
                  <code className="inline-code">{activeTemplate.filename}</code>
                  <p className="helper-copy">{activeTemplate.summary}</p>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={handleCopyTemplate}
                >
                  템플릿 복사
                </button>
              </div>
              <pre className="case-template-code">
                <code>{activeTemplate.content}</code>
              </pre>
            </div>
          )}
        </div>

        {/* 3) 상황별 기술·워크플로우 대안 선택표 */}
        <div className="case-kit-block">
          <h4 className="case-kit-subtitle">3. 상황별 기술 · 워크플로우 대안 선택표</h4>
          <p className="helper-copy">
            gon-stock03의 선택은 <strong>1인 로컬·금융 모의투자</strong> 조건에 맞춘 결과이며
            만능이 아닙니다. 내 프로젝트 성격이 다르면 아래 대안을 우선 검토하세요.
          </p>

          <div className="case-matrix-grid" role="list" aria-label="상황별 기술 대안 비교">
            {caseStudy.adoptionKit.decisionMatrix.map((row) => (
              <div key={row.scenario} role="listitem" className="case-matrix-card">
                <div className="case-matrix-scenario">{row.scenario}</div>
                <dl className="case-matrix-dl">
                  <div>
                    <dt>gon-stock03 선택</dt>
                    <dd>{row.caseChoice}</dd>
                  </div>
                  <div>
                    <dt>상황별 권장 대안</dt>
                    <dd>{row.recommendedAlternative}</dd>
                  </div>
                  <div>
                    <dt>전환 판단 기준</dt>
                    <dd>{row.whenToSwitch}</dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        </div>
      </section>
    </section>
  );
}
