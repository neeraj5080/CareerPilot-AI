import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CheckSquare,
  Download,
  ExternalLink,
  Lock,
  Plus,
  Send,
  Square,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { apiPost } from '../../lib/apiClient.ts';
import {
  createBattlecard,
  createInterviewSession,
  createPreparationTask,
  createResumeVersion,
  updateBattlecard,
  updateInterviewSession,
  updatePreparationTask,
  updateResumeDraft,
} from '../../lib/firestoreRepo.ts';
import { exportBattlecardToPdf, exportResumeToPdf } from '../../lib/pdfExport.ts';
import { sanitizeExternalUrl } from '../../lib/validation.ts';
import type {
  AgentRunRecord,
  AnswerEvaluation,
  Battlecard,
  CandidateProfile,
  CompanyResearchReport,
  InterviewAnswerRecord,
  InterviewQuestion,
  InterviewSession,
  JobAnalysis,
  PreparationTask,
  ResumeVersion,
} from '../../types/career.ts';

export type ResultsSubTab = 'overview' | 'research' | 'resume' | 'interview';

interface ResultsTabProps {
  activeRun: AgentRunRecord | null;
  onRunUpdated: (run: AgentRunRecord) => void;
  profile: CandidateProfile | null;
  jobs: JobAnalysis[];
  researchReports: CompanyResearchReport[];
  resumes: ResumeVersion[];
  interviews: InterviewSession[];
  battlecards: Battlecard[];
  tasks: PreparationTask[];
  subTab: ResultsSubTab;
  onSubTabChange: (tab: ResultsSubTab) => void;
}

export function ResultsTab({
  activeRun,
  onRunUpdated,
  profile,
  jobs,
  researchReports,
  resumes,
  interviews,
  battlecards,
  tasks,
  subTab,
  onSubTabChange,
}: ResultsTabProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const report = activeRun?.consolidatedReport || null;
  const [savingId, setSavingId] = useState<string | null>(null);
  const [addedTaskTitles, setAddedTaskTitles] = useState<Set<string>>(new Set());

  // Editable resume draft state (either from run draft or saved ResumeVersion)
  const [selectedSavedResumeId, setSelectedSavedResumeId] = useState<string>(resumes[0]?.id || '');
  const savedResume = resumes.find((r) => r.id === selectedSavedResumeId) || resumes[0] || null;
  const [draftTitleEdit, setDraftTitleEdit] = useState('');
  const [draftSummaryEdit, setDraftSummaryEdit] = useState('');

  // Interview interactive practice state
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [evaluatingQId, setEvaluatingQId] = useState<string | null>(null);
  const [adHocEvaluations, setAdHocEvaluations] = useState<Record<string, AnswerEvaluation>>({});
  const [activeSessionId, setActiveSessionId] = useState<string>(interviews[0]?.id || '');

  // Battlecard local checklist override before save
  const [localChecklist, setLocalChecklist] = useState<Array<{ item: string; completed: boolean }>>([]);

  useEffect(() => {
    if (report?.tailoredResumeDraft && report.resumeDraftStatus === 'pending_review') {
      setDraftTitleEdit(report.tailoredResumeDraft.title);
      setDraftSummaryEdit(report.tailoredResumeDraft.tailoredSummary);
    } else if (savedResume) {
      setDraftTitleEdit(savedResume.title);
      setDraftSummaryEdit(savedResume.tailoredSummary);
    }
  }, [activeRun?.id, report?.resumeDraftStatus, savedResume?.id]);

  useEffect(() => {
    if (report?.battlecard?.checklist) {
      setLocalChecklist(report.battlecard.checklist);
    } else if (battlecards[0]?.checklist) {
      setLocalChecklist(battlecards[0].checklist);
    }
  }, [activeRun?.id, report?.battlecard, battlecards[0]?.id]);

  const handleAddPrepTask = async (
    title: string,
    category: 'job_prep' | 'resume' | 'research' | 'interview' | 'profile',
    notes?: string
  ) => {
    if (!user) return;
    setSavingId(`task_${title}`);
    try {
      await createPreparationTask(user.uid, {
        title: title.slice(0, 240),
        category,
        status: 'pending',
        notes: notes || '',
      });
      setAddedTaskTitles((prev) => new Set(prev).add(title));
      showToast('Added to Preparation Tasks.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create task.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleTaskStatus = async (task: PreparationTask) => {
    if (!user) return;
    const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
    await updatePreparationTask(user.uid, task.id, { status: nextStatus });
  };

  const handleRunResumeDecision = async (decision: 'approved' | 'rejected') => {
    if (!user || !activeRun || !report?.tailoredResumeDraft) return;
    const draft = report.tailoredResumeDraft;
    setSavingId(`resume_${decision}`);
    try {
      let savedResumeId: string | undefined;
      if (decision === 'approved') {
        const nextVersion =
          resumes
            .filter((r) => r.targetRole.toLowerCase() === draft.targetRole.toLowerCase())
            .reduce((max, r) => Math.max(max, r.versionNumber), 0) + 1;

        savedResumeId = await createResumeVersion(user.uid, {
          title: draftTitleEdit.trim() || draft.title || `${draft.companyName} — ${draft.targetRole}`,
          companyName: draft.companyName,
          targetRole: draft.targetRole,
          versionNumber: nextVersion,
          status: 'approved',
          originalSummary: draft.originalSummary,
          tailoredSummary: draftSummaryEdit.trim() || draft.tailoredSummary,
          selectedExperiences: draft.selectedExperiences,
          selectedProjects: draft.selectedProjects,
          skillsHighlighted: draft.skillsHighlighted,
          recommendedKeywords: draft.recommendedKeywords,
          changesComparison: draft.changesComparison,
          factualGuardrailNotes: draft.factualGuardrailNotes,
        });
        setSelectedSavedResumeId(savedResumeId);
      }

      const { run } = await apiPost<{ run: AgentRunRecord }>(
        `/api/coordinator/runs/${encodeURIComponent(activeRun.id)}/resume-decision`,
        {
          decision,
          ...(savedResumeId ? { savedResumeId } : {}),
        }
      );
      onRunUpdated(run);
      showToast(
        decision === 'approved'
          ? 'Tailored resume approved and saved to Files.'
          : 'Tailored draft rejected. Original resume unchanged.',
        decision === 'approved' ? 'success' : 'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update resume decision.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveSavedResumeDraft = async (approve = false) => {
    if (!user || !savedResume || savedResume.status === 'approved') return;
    setSavingId('saved_resume');
    try {
      await updateResumeDraft(user.uid, savedResume.id, {
        title: draftTitleEdit,
        tailoredSummary: draftSummaryEdit,
        ...(approve ? { status: 'approved' } : {}),
      });
      showToast(approve ? 'Resume version approved.' : 'Draft edits saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save resume.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleEvaluatePracticeAnswer = async (q: InterviewQuestion) => {
    if (!user) return;
    const text = (draftAnswers[q.id] || '').trim();
    if (text.length < 15) {
      showToast('Write at least a couple of sentences before evaluating.', 'info');
      return;
    }
    setEvaluatingQId(q.id);
    try {
      const targetCompany =
        report?.jobRequirementsSummary?.companyName ||
        activeRun?.executionPlan?.resolvedCompany ||
        jobs[0]?.companyName ||
        'Target Company';
      const targetRole =
        report?.jobRequirementsSummary?.jobTitle ||
        activeRun?.executionPlan?.resolvedRole ||
        jobs[0]?.jobTitle ||
        'Software Engineer';

      const res = await apiPost<{ data: AnswerEvaluation }>('/api/agents/interview-evaluate', {
        question: q,
        answerText: text,
        job: jobs[0] || null,
        profile,
      });

      setAdHocEvaluations((prev) => ({ ...prev, [q.id]: res.data }));

      // Persist or update an InterviewSession in Firestore
      let session = interviews.find((s) => s.id === activeSessionId);
      if (!session && report?.interviewPreparation) {
        const newSessionId = await createInterviewSession(user.uid, {
          companyName: targetCompany,
          jobTitle: targetRole,
          status: 'in_progress',
          questions: report.interviewPreparation.questions,
          answers: [{ questionId: q.id, answerText: text, evaluation: res.data }],
        });
        setActiveSessionId(newSessionId);
      } else if (session) {
        const nextAnswers: InterviewAnswerRecord[] = [
          ...session.answers.filter((a) => a.questionId !== q.id),
          { questionId: q.id, answerText: text, evaluation: res.data },
        ];
        await updateInterviewSession(user.uid, session.id, { answers: nextAnswers });
      }
      showToast(`Answer evaluated · ${res.data.overallBand}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to evaluate answer.', 'error');
    } finally {
      setEvaluatingQId(null);
    }
  };

  const handleSaveBattlecard = async () => {
    const bc = report?.battlecard;
    if (!user || !bc) return;
    setSavingId('save_battlecard');
    try {
      await createBattlecard(user.uid, {
        ...bc,
        checklist: localChecklist.length ? localChecklist : bc.checklist,
      });
      showToast('Battlecard saved to Workspace Files.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save battlecard.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const activeBattlecard = report?.battlecard || battlecards[0] || null;
  const activeResearch = report?.companyResearchSummary || researchReports[0] || null;
  const activeQuestions =
    report?.interviewPreparation?.questions ||
    interviews.find((s) => s.id === activeSessionId)?.questions ||
    interviews[0]?.questions ||
    [];

  const hasAnyContent =
    Boolean(report) ||
    resumes.length > 0 ||
    researchReports.length > 0 ||
    interviews.length > 0 ||
    battlecards.length > 0;

  if (!hasAnyContent) {
    return (
      <div className="p-6 text-center space-y-2 py-14">
        <p className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6]">
          No preparation results yet
        </p>
        <p className="text-xs text-slate-500 dark:text-[#9CA3AF] max-w-sm mx-auto leading-relaxed">
          Your completed career analysis and preparation reports will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-5 space-y-5 text-xs min-w-0">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#20232A] border border-slate-200 dark:border-[#2A2D36]">
        {(
          [
            ['overview', 'Overview & Actions'],
            ['research', 'Company & Job'],
            ['resume', 'Resume & Draft'],
            ['interview', 'Interview & Battlecard'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => onSubTabChange(id)}
            className={`flex-1 px-2.5 py-1.5 rounded-md font-medium cursor-pointer whitespace-nowrap transition-colors ${
              subTab === id
                ? 'bg-white dark:bg-[#111215] text-slate-900 dark:text-[#F3F4F6] shadow-xs'
                : 'text-slate-600 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-[#F3F4F6]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Warnings */}
      {report && report.warningsAndFailures.length > 0 && (
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-amber-900 dark:text-amber-300 space-y-1">
          <p className="font-semibold">Execution Notes &amp; Partial Fallbacks</p>
          {report.warningsAndFailures.map((w, i) => (
            <p key={i}>• {w}</p>
          ))}
        </div>
      )}

      {/* SUBTAB 1: Overview & Actions */}
      {subTab === 'overview' && (
        <div className="space-y-5">
          {report ? (
            <>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-2">
                <h4 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#9CA3AF]">
                  Executive Summary
                </h4>
                <p className="text-sm text-slate-800 dark:text-[#F3F4F6] leading-relaxed">
                  {report.executiveSummary}
                </p>
                <p className="font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF] pt-1 tabular-nums">
                  {report.candidateSummary.fullName} · {report.candidateSummary.profileCompletion}% profile complete ·{' '}
                  {report.candidateSummary.hasResumeText ? 'Resume verified' : 'No resume text'}
                </p>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-3">
                <h4 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#9CA3AF]">
                  Alignment &amp; Evidence Gaps
                </h4>
                <p className="text-slate-700 dark:text-[#D1D5DB] leading-relaxed">
                  {report.alignmentAndGaps.honestReadinessNote}
                </p>
                <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-[#2A2D36]">
                  <div>
                    <p className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1">
                      Demonstrated Skills ({report.alignmentAndGaps.demonstratedSkills.length})
                    </p>
                    <p className="text-slate-600 dark:text-[#D1D5DB]">
                      {report.alignmentAndGaps.demonstratedSkills.join(' · ') || 'None detected yet'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-amber-700 dark:text-amber-400 mb-1">
                      Important Skill Gaps ({report.alignmentAndGaps.importantSkillGaps.length})
                    </p>
                    <p className="text-slate-600 dark:text-[#D1D5DB]">
                      {report.alignmentAndGaps.importantSkillGaps.join(' · ') || 'None flagged'}
                    </p>
                  </div>
                </div>
              </div>

              {report.recommendedNextActions.length > 0 && (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-3">
                  <h4 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#9CA3AF]">
                    Recommended Next Actions
                  </h4>
                  <div className="divide-y divide-slate-100 dark:divide-[#2A2D36] border border-slate-200 dark:border-[#2A2D36] rounded-lg">
                    {report.recommendedNextActions.map((act, idx) => {
                      const alreadyAdded =
                        addedTaskTitles.has(act.title) ||
                        tasks.some((t) => t.title.toLowerCase() === act.title.toLowerCase());
                      return (
                        <div key={idx} className="p-3 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-mono text-[10px] text-slate-500 dark:text-[#9CA3AF] uppercase tabular-nums">
                              {act.priority} priority · {act.category.replace('_', ' ')}
                            </p>
                            <p className="text-xs font-semibold text-slate-900 dark:text-[#F3F4F6] mt-0.5">
                              {act.title}
                            </p>
                            <p className="text-[11px] text-slate-600 dark:text-[#9CA3AF] mt-0.5">
                              {act.rationale}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={alreadyAdded || savingId === `task_${act.title}`}
                            onClick={() => void handleAddPrepTask(act.title, act.category, act.rationale)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-teal-600 hover:bg-teal-500 text-white rounded-lg disabled:opacity-50 shrink-0 cursor-pointer whitespace-nowrap"
                          >
                            {alreadyAdded ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" /> Saved
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5" /> Add Task
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A]">
              <p className="text-slate-600 dark:text-[#9CA3AF]">
                Run a Coordinator workflow in chat to view a consolidated summary, or inspect your saved documents across the Company &amp; Job, Resume, and Interview tabs.
              </p>
            </div>
          )}

          {/* Persistent Preparation Tasks */}
          {tasks.length > 0 && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#9CA3AF]">
                  Saved Preparation Tasks
                </h4>
                <span className="font-mono text-[11px] text-slate-400 dark:text-[#9CA3AF] tabular-nums">
                  {tasks.filter((t) => t.status === 'completed').length}/{tasks.length} done
                </span>
              </div>
              <div className="space-y-1.5">
                {tasks.slice(0, 8).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void handleToggleTaskStatus(t)}
                    className="w-full flex items-start gap-2 text-left py-1 text-slate-700 dark:text-[#D1D5DB] hover:text-slate-900 dark:hover:text-[#F3F4F6] cursor-pointer"
                  >
                    {t.status === 'completed' ? (
                      <CheckSquare className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 dark:text-[#9CA3AF] shrink-0 mt-0.5" />
                    )}
                    <span className={t.status === 'completed' ? 'line-through opacity-60' : ''}>
                      {t.title}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: Company & Job */}
      {subTab === 'research' && (
        <div className="space-y-5">
          {report?.jobRequirementsSummary ? (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6]">
                  {report.jobRequirementsSummary.jobTitle} — {report.jobRequirementsSummary.companyName}
                </h4>
                <span className="font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                  {report.jobRequirementsSummary.isEstimatedRequirements
                    ? 'Estimated Role Benchmark'
                    : 'Parsed From Job Posting'}
                </span>
              </div>
              {report.jobRequirementsSummary.estimationDisclaimer && (
                <p className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-amber-900 dark:text-amber-300">
                  {report.jobRequirementsSummary.estimationDisclaimer}
                </p>
              )}
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <p className="font-semibold text-slate-800 dark:text-[#F3F4F6] mb-1">Mandatory Skills</p>
                  <p className="text-slate-600 dark:text-[#D1D5DB]">
                    {report.jobRequirementsSummary.mandatorySkills.join(' · ') || 'None specified'}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-800 dark:text-[#F3F4F6] mb-1">Preferred Skills</p>
                  <p className="text-slate-600 dark:text-[#D1D5DB]">
                    {report.jobRequirementsSummary.preferredSkills.join(' · ') || 'None specified'}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {activeResearch ? (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-4">
              <div>
                <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6]">
                  {activeResearch.companyName} — Research Brief
                </h4>
                <p className="text-slate-500 dark:text-[#9CA3AF] mt-0.5">
                  Target Role: {activeResearch.targetRole}
                  {activeResearch.industry ? ` · ${activeResearch.industry}` : ''}
                </p>
              </div>

              <p className="text-sm text-slate-700 dark:text-[#D1D5DB] leading-relaxed">
                {activeResearch.overview}
              </p>

              <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-[#2A2D36]">
                <div>
                  <p className="font-semibold text-slate-800 dark:text-[#F3F4F6] mb-1.5">
                    Verified Public Facts
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-[#D1D5DB]">
                    {activeResearch.factsVsAnalysis.verifiedFacts.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-800 dark:text-[#F3F4F6] mb-1.5">
                    Preparation Analysis
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-[#D1D5DB]">
                    {activeResearch.factsVsAnalysis.aiAnalysis.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {activeResearch.sources.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-[#2A2D36] space-y-1.5">
                  <p className="font-semibold text-slate-800 dark:text-[#F3F4F6]">
                    Sources Cited ({activeResearch.sources.length})
                  </p>
                  <div className="space-y-1">
                    {activeResearch.sources.map((src, idx) => {
                      const safe = sanitizeExternalUrl(src.url);
                      return (
                        <div key={idx} className="flex items-center justify-between gap-2 text-[11px] min-w-0">
                          <span className="truncate text-slate-600 dark:text-[#D1D5DB]">
                            {src.title} ({src.domain})
                          </span>
                          {safe && (
                            <a
                              href={safe}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline shrink-0"
                            >
                              Open <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] text-slate-500 dark:text-[#9CA3AF]">
              No company research brief available yet. Ask NextRole to research a target company.
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 3: Resume & Draft */}
      {subTab === 'resume' && (
        <div className="space-y-5">
          {report?.resumeFeedback && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6]">
                  Resume Evaluation
                </h4>
                <span className="font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                  Original preserved · {report.resumeFeedback.sourceUsed.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="text-slate-700 dark:text-[#D1D5DB] leading-relaxed">
                {report.resumeFeedback.evaluation.skillAlignmentSummary}
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <p className="font-semibold text-slate-800 dark:text-[#F3F4F6] mb-1">Present Keywords</p>
                  <p className="text-slate-600 dark:text-[#D1D5DB]">
                    {report.resumeFeedback.evaluation.keywordCoverage.presentKeywords.join(' · ') || 'None detected'}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-rose-700 dark:text-rose-400 mb-1">Missing Keywords</p>
                  <p className="text-slate-600 dark:text-[#D1D5DB]">
                    {report.resumeFeedback.evaluation.keywordCoverage.missingKeywords.join(' · ') || 'None'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Active Coordinator Tailored Draft */}
          {report?.tailoredResumeDraft ? (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-[#2A2D36] pb-3">
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                    Tailored Draft · Status:{' '}
                    <span
                      className={
                        report.resumeDraftStatus === 'approved'
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : report.resumeDraftStatus === 'rejected'
                            ? 'text-rose-600 dark:text-rose-400 font-semibold'
                            : 'text-amber-600 dark:text-amber-400 font-semibold'
                      }
                    >
                      {report.resumeDraftStatus.replace('_', ' ')}
                    </span>
                  </p>
                  <input
                    type="text"
                    disabled={report.resumeDraftStatus !== 'pending_review'}
                    value={draftTitleEdit}
                    onChange={(e) => setDraftTitleEdit(e.target.value)}
                    className="mt-1 w-full font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6] bg-transparent border-b border-transparent focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {report.resumeDraftStatus === 'pending_review' && (
                    <>
                      <button
                        type="button"
                        disabled={savingId !== null}
                        onClick={() => void handleRunResumeDecision('approved')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white rounded-lg cursor-pointer disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Save
                      </button>
                      <button
                        type="button"
                        disabled={savingId !== null}
                        onClick={() => void handleRunResumeDecision('rejected')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800/50 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer disabled:opacity-60"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      exportResumeToPdf(
                        {
                          id: activeRun?.id || 'draft',
                          ownerId: user?.uid || '',
                          ...report.tailoredResumeDraft!,
                          title: draftTitleEdit || report.tailoredResumeDraft!.title,
                          tailoredSummary: draftSummaryEdit || report.tailoredResumeDraft!.tailoredSummary,
                        },
                        profile
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-[#2A2D36] text-slate-700 dark:text-[#F3F4F6] rounded-lg hover:bg-slate-50 dark:hover:bg-[#181A1F] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> PDF
                  </button>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] text-slate-600 dark:text-[#D1D5DB]">
                <strong className="text-slate-900 dark:text-[#F3F4F6]">Factual Guardrail: </strong>
                {report.tailoredResumeDraft.factualGuardrailNotes}
              </div>

              <div>
                <label className="block font-semibold text-slate-800 dark:text-[#F3F4F6] mb-1">
                  Tailored Summary
                </label>
                <textarea
                  rows={3}
                  disabled={report.resumeDraftStatus !== 'pending_review'}
                  value={draftSummaryEdit}
                  onChange={(e) => setDraftSummaryEdit(e.target.value)}
                  className="w-full p-2.5 text-xs bg-slate-50 dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-lg text-slate-900 dark:text-[#F3F4F6] focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
              </div>

              {report.tailoredResumeDraft.changesComparison.length > 0 && (
                <div className="space-y-2.5">
                  <p className="font-semibold text-slate-800 dark:text-[#F3F4F6]">
                    Side-by-Side Original vs. Proposed Diff
                  </p>
                  {report.tailoredResumeDraft.changesComparison.map((ch, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-lg border border-slate-200 dark:border-[#2A2D36] space-y-2"
                    >
                      <p className="font-semibold text-slate-900 dark:text-[#F3F4F6]">{ch.section}</p>
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        <div className="p-2.5 rounded bg-slate-50 dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36]">
                          <p className="text-[10px] font-mono uppercase text-slate-500 dark:text-[#9CA3AF]">
                            Original
                          </p>
                          <p className="mt-1 text-slate-700 dark:text-[#D1D5DB]">{ch.original || '—'}</p>
                        </div>
                        <div className="p-2.5 rounded bg-teal-50/60 dark:bg-teal-950/20 border border-teal-200 dark:border-teal-800/50">
                          <p className="text-[10px] font-mono uppercase text-teal-700 dark:text-teal-400">
                            Proposed
                          </p>
                          <p className="mt-1 text-slate-900 dark:text-[#F3F4F6]">{ch.proposed}</p>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                        Rationale: {ch.rationale}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : savedResume ? (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  value={savedResume.id}
                  onChange={(e) => setSelectedSavedResumeId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-lg text-slate-900 dark:text-[#F3F4F6] min-w-0 max-w-full"
                >
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title} (v{r.versionNumber})
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2">
                  {savedResume.status === 'draft' ? (
                    <>
                      <button
                        type="button"
                        disabled={savingId === 'saved_resume'}
                        onClick={() => void handleSaveSavedResumeDraft(false)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#2A2D36] text-slate-700 dark:text-[#F3F4F6] cursor-pointer"
                      >
                        Save Draft
                      </button>
                      <button
                        type="button"
                        disabled={savingId === 'saved_resume'}
                        onClick={() => void handleSaveSavedResumeDraft(true)}
                        className="px-2.5 py-1.5 rounded-lg bg-teal-600 text-white font-semibold cursor-pointer"
                      >
                        Approve
                      </button>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                      <Lock className="w-3 h-3" /> Approved
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      exportResumeToPdf({ ...savedResume, tailoredSummary: draftSummaryEdit }, profile)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-[#111215] text-white cursor-pointer"
                  >
                    <Download className="w-3 h-3" /> PDF
                  </button>
                </div>
              </div>
              <textarea
                rows={4}
                disabled={savedResume.status === 'approved'}
                value={draftSummaryEdit}
                onChange={(e) => setDraftSummaryEdit(e.target.value)}
                className="w-full p-2.5 text-xs bg-slate-50 dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-lg text-slate-900 dark:text-[#F3F4F6]"
              />
            </div>
          ) : (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] text-slate-500 dark:text-[#9CA3AF]">
              No tailored resume draft yet. Ask NextRole to review or tailor your resume.
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 4: Interview & Battlecard */}
      {subTab === 'interview' && (
        <div className="space-y-5">
          {/* Interactive Interview Questions */}
          {activeQuestions.length > 0 ? (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-4">
              <div>
                <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6]">
                  Interview Practice &amp; Rubric Evaluation ({activeQuestions.length})
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF] mt-0.5">
                  Write a response to any question and evaluate it against the 5-point interview rubric.
                </p>
              </div>

              <div className="space-y-3">
                {activeQuestions.map((q) => {
                  const sessionAnswer = interviews
                    .find((s) => s.id === activeSessionId)
                    ?.answers.find((a) => a.questionId === q.id);
                  const evaluation = adHocEvaluations[q.id] || sessionAnswer?.evaluation;
                  const answerText = draftAnswers[q.id] ?? sessionAnswer?.answerText ?? '';
                  const isEvaluating = evaluatingQId === q.id;

                  return (
                    <div
                      key={q.id}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-[#2A2D36] bg-slate-50/60 dark:bg-[#181A1F] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase text-teal-700 dark:text-teal-400">
                        <span>
                          {q.category} {q.targetSkill ? `· ${q.targetSkill}` : ''}
                        </span>
                        <span className="text-slate-400 dark:text-[#9CA3AF]">{q.id}</span>
                      </div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-[#F3F4F6]">
                        {q.question}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                        Guidance: {q.guidance}
                      </p>

                      <textarea
                        rows={2}
                        value={answerText}
                        onChange={(e) =>
                          setDraftAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder="Practice your answer here (STAR format for behavioral)..."
                        className="w-full p-2 text-xs bg-white dark:bg-[#111215] border border-slate-200 dark:border-[#2A2D36] rounded-lg text-slate-900 dark:text-[#F3F4F6] focus:outline-none focus:ring-1 focus:ring-teal-600"
                      />

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={isEvaluating}
                          onClick={() => void handleEvaluatePracticeAnswer(q)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-teal-600 hover:bg-teal-500 text-white disabled:opacity-60 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>{isEvaluating ? 'Evaluating...' : evaluation ? 'Re-evaluate' : 'Evaluate Answer'}</span>
                        </button>
                      </div>

                      {evaluation && (
                        <div className="pt-2.5 border-t border-slate-200 dark:border-[#2A2D36] space-y-2 text-[11px]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-[#F3F4F6]">
                              Rubric Band: {evaluation.overallBand}
                            </span>
                            <span className="font-mono text-slate-500 dark:text-[#9CA3AF] tabular-nums">
                              Tech {evaluation.rubricScores.technicalCorrectness}/5 · Clarity{' '}
                              {evaluation.rubricScores.clarity}/5 · Relevance{' '}
                              {evaluation.rubricScores.relevance}/5 · Structure{' '}
                              {evaluation.rubricScores.structure}/5
                            </span>
                          </div>
                          <p className="text-slate-700 dark:text-[#D1D5DB]">{evaluation.criteriaNotes}</p>
                          <p className="text-teal-800 dark:text-teal-300">
                            <strong>Suggested framing:</strong> {evaluation.improvedSuggestion}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Battlecard */}
          {activeBattlecard && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-[#2A2D36] pb-3">
                <div>
                  <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6]">
                    Interview-Day Battlecard · {activeBattlecard.companyName}
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                    {activeBattlecard.jobTitle}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {report?.battlecard && (
                    <button
                      type="button"
                      disabled={savingId === 'save_battlecard'}
                      onClick={() => void handleSaveBattlecard()}
                      className="px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-[#2A2D36] text-slate-700 dark:text-[#F3F4F6] rounded-lg hover:bg-slate-50 dark:hover:bg-[#181A1F] cursor-pointer"
                    >
                      Save to Files
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      exportBattlecardToPdf({
                        id: 'coord_bc',
                        ownerId: user?.uid || '',
                        ...activeBattlecard,
                        checklist: localChecklist.length ? localChecklist : activeBattlecard.checklist,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-teal-600 hover:bg-teal-500 text-white rounded-lg cursor-pointer"
                  >
                    <Download className="w-3 h-3" /> Export PDF
                  </button>
                </div>
              </div>

              <p className="text-slate-700 dark:text-[#D1D5DB] leading-relaxed">
                {activeBattlecard.companyOverview}
              </p>

              {activeBattlecard.relevantProjects.length > 0 && (
                <div>
                  <p className="font-semibold text-slate-800 dark:text-[#F3F4F6] mb-1.5">
                    Project Talking Points
                  </p>
                  <ul className="space-y-1 text-slate-600 dark:text-[#D1D5DB]">
                    {activeBattlecard.relevantProjects.map((rp, i) => (
                      <li key={i}>
                        <strong className="text-slate-900 dark:text-[#F3F4F6]">{rp.name}: </strong>
                        {rp.talkingPoint}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <p className="font-semibold text-slate-800 dark:text-[#F3F4F6] mb-1.5">
                  Questions to Ask Interviewers
                </p>
                <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-[#D1D5DB]">
                  {activeBattlecard.questionsToAsk.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>

              {localChecklist.length > 0 && (
                <div>
                  <p className="font-semibold text-slate-800 dark:text-[#F3F4F6] mb-1.5">
                    Interview-Day Checklist
                  </p>
                  <div className="space-y-1">
                    {localChecklist.map((item, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={async () => {
                          const next = localChecklist.map((it, i) =>
                            i === idx ? { ...it, completed: !it.completed } : it
                          );
                          setLocalChecklist(next);
                          if ('id' in activeBattlecard && typeof activeBattlecard.id === 'string' && activeBattlecard.id && user) {
                            await updateBattlecard(user.uid, activeBattlecard.id, { checklist: next });
                          }
                        }}
                        className="w-full flex items-center gap-2 text-left py-1 text-slate-700 dark:text-[#D1D5DB] hover:text-slate-900 dark:hover:text-[#F3F4F6] cursor-pointer"
                      >
                        {item.completed ? (
                          <CheckSquare className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 dark:text-[#9CA3AF] shrink-0" />
                        )}
                        <span className={item.completed ? 'line-through opacity-60' : ''}>
                          {item.item}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
