import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  FileText,
  History,
  Loader2,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import {
  apiGet,
  apiLaunchCoordinatorStream,
  apiPost,
  apiReconnectCoordinatorStream,
  readFileAsBase64,
} from '../lib/apiClient.ts';
import {
  createBattlecard,
  createPreparationTask,
  createResumeVersion,
  deleteOwnedDoc,
} from '../lib/firestoreRepo.ts';
import { exportBattlecardToPdf } from '../lib/pdfExport.ts';
import { computeProfileCompletion, sanitizeExternalUrl } from '../lib/validation.ts';
import type {
  AgentRunRecord,
  CoordinatorRunStatus,
  CoordinatorTraceEvent,
} from '../types/career.ts';

type ReportTab = 'overview' | 'research' | 'resume' | 'interview' | 'actions';
type HistoryFilter = 'all' | 'completed' | 'partially_completed' | 'running' | 'failed';

const ACTIVE_RUN_STORAGE_KEY = 'nextrole_active_coordinator_run_id';

const GOAL_PRESETS = [
  {
    label: 'Full Company + Role Prep',
    goal: 'Prepare me end-to-end for a Software Engineer Intern role at Stripe. Evaluate my readiness, research the company, review my resume, and build interview prep plus an interview-day battlecard.',
    company: 'Stripe',
    role: 'Software Engineer Intern',
  },
  {
    label: 'Resume Review & Tailoring',
    goal: 'Review my current resume against Backend Engineer requirements, highlight missing evidence, and prepare a factual tailored resume draft.',
    company: '',
    role: 'Backend Engineer',
  },
  {
    label: 'Interview & Battlecard Focus',
    goal: 'Prepare me for a technical and behavioral interview for a Full-Stack Developer role, including project-based questions and a day-of battlecard.',
    company: '',
    role: 'Full-Stack Developer',
  },
  {
    label: 'General Career Guidance',
    goal: 'Based on my current profile and projects, what engineering skills should I prioritize next to become ready for backend internships?',
    company: '',
    role: 'Backend Developer Intern',
  },
];

function formatTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusLabel(status: CoordinatorRunStatus): string {
  switch (status) {
    case 'queued':
      return 'Queued';
    case 'running':
      return 'Running';
    case 'completed':
      return 'Completed';
    case 'partially_completed':
      return 'Partially Completed';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
  }
}

function statusTextClass(status: CoordinatorRunStatus): string {
  switch (status) {
    case 'completed':
      return 'text-emerald-700';
    case 'partially_completed':
      return 'text-amber-700';
    case 'running':
    case 'queued':
      return 'text-blue-700';
    case 'failed':
    case 'cancelled':
      return 'text-rose-700';
  }
}

export function CareerAgentPage({
  selectedRunId,
  navigate,
}: {
  selectedRunId?: string;
  navigate: (path: string) => void;
}) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { profile, resumes, agentRuns, loadingData } = useWorkspace();

  const [goal, setGoal] = useState('');
  const [targetCompany, setTargetCompany] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [deadline, setDeadline] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [jobSourceUrl, setJobSourceUrl] = useState('');
  const [resumeText, setResumeText] = useState('');
  const [uploadedResumeFileName, setUploadedResumeFileName] = useState('');
  const [uploadedResumeMimeType, setUploadedResumeMimeType] = useState('');
  const [uploadedResumeBase64, setUploadedResumeBase64] = useState('');
  const [showAdvancedInputs, setShowAdvancedInputs] = useState(false);

  const [activeRun, setActiveRun] = useState<AgentRunRecord | null>(null);
  const [isLaunching, setIsLaunching] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dedupeNotice, setDedupeNotice] = useState<string | null>(null);
  const [reportTab, setReportTab] = useState<ReportTab>('overview');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [savingActionId, setSavingActionId] = useState<string | null>(null);
  const [addedTaskTitles, setAddedTaskTitles] = useState<Set<string>>(new Set());

  const streamAbortRef = useRef<AbortController | null>(null);
  const reconnectedRunIdRef = useRef<string | null>(null);

  const completion = useMemo(() => computeProfileCompletion(profile), [profile]);

  // Sync selected run from URL / Firestore / localStorage recovery on mount or refresh
  useEffect(() => {
    const targetId = selectedRunId || window.localStorage.getItem(ACTIVE_RUN_STORAGE_KEY) || '';
    if (!targetId) {
      if (!activeRun && agentRuns.length > 0) {
        setActiveRun(agentRuns[0]);
      }
      return;
    }

    const fromWorkspace = agentRuns.find((r) => r.id === targetId);
    if (fromWorkspace) {
      setActiveRun((prev) => {
        if (!prev || prev.id !== fromWorkspace.id) return fromWorkspace;
        // Prefer richer/more up-to-date trace count or terminal consolidated report
        const prevTraces = prev.traceEvents?.length || 0;
        const fsTraces = fromWorkspace.traceEvents?.length || 0;
        if (fromWorkspace.consolidatedReport || fsTraces >= prevTraces) {
          return fromWorkspace;
        }
        return prev;
      });

      if (
        (fromWorkspace.status === 'queued' || fromWorkspace.status === 'running') &&
        reconnectedRunIdRef.current !== fromWorkspace.id
      ) {
        void reconnectToActiveRun(fromWorkspace.id);
      }
      if (!['queued', 'running'].includes(fromWorkspace.status)) {
        if (window.localStorage.getItem(ACTIVE_RUN_STORAGE_KEY) === fromWorkspace.id) {
          window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
        }
      }
      return;
    }

    // Fallback: fetch directly from backend API (handles refresh immediately before Firestore snapshot settles)
    if (user && (!activeRun || activeRun.id !== targetId)) {
      void apiGet<{ run: AgentRunRecord }>(`/api/coordinator/runs/${encodeURIComponent(targetId)}`)
        .then(({ run }) => {
          setActiveRun(run);
          if (
            (run.status === 'queued' || run.status === 'running') &&
            reconnectedRunIdRef.current !== run.id
          ) {
            void reconnectToActiveRun(run.id);
          }
        })
        .catch(() => {
          window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
        });
    }
  }, [selectedRunId, agentRuns, user?.uid]);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  const mergeTraceEvent = (incoming: CoordinatorTraceEvent) => {
    setActiveRun((prev) => {
      if (!prev) return prev;
      const existing = prev.traceEvents || [];
      const idx = existing.findIndex((t) => t.id === incoming.id);
      const nextTraces =
        idx >= 0
          ? existing.map((t, i) => (i === idx ? incoming : t))
          : [...existing, incoming];
      return { ...prev, traceEvents: nextTraces };
    });
  };

  const reconnectToActiveRun = async (runId: string) => {
    reconnectedRunIdRef.current = runId;
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    try {
      await apiReconnectCoordinatorStream(
        runId,
        {
          onInit: ({ run }) => {
            setActiveRun(run);
          },
          onTrace: (ev) => {
            mergeTraceEvent(ev);
          },
          onStatus: ({ status, currentPhase }) => {
            setActiveRun((prev) => (prev ? { ...prev, status, currentPhase } : prev));
          },
          onComplete: (completedRun) => {
            setActiveRun(completedRun);
            window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
          },
          onError: (msg) => {
            setError(msg);
          },
        },
        controller.signal
      );
    } catch {
      // Ignore abort errors on unmount; Firestore listener also continues syncing
    }
  };

  const handleResumeFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Resume file must be smaller than 5 MB.');
      return;
    }
    try {
      const b64 = await readFileAsBase64(file);
      setUploadedResumeFileName(file.name);
      setUploadedResumeMimeType(file.type || 'application/pdf');
      setUploadedResumeBase64(b64);
      setError(null);
      showToast(`Attached ${file.name} for this run (original profile unchanged).`, 'info');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read selected file.');
    }
  };

  const handleLaunchRun = async (e: React.FormEvent, forceNew = false) => {
    e.preventDefault();
    if (!user) return;
    if (goal.trim().length < 5) {
      setError('Please describe your career preparation goal (at least 5 characters).');
      return;
    }

    setError(null);
    setDedupeNotice(null);
    setIsLaunching(true);
    setReportTab('overview');
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    try {
      await apiLaunchCoordinatorStream(
        {
          goal: goal.trim(),
          targetCompany: targetCompany.trim(),
          targetRole: targetRole.trim(),
          deadline: deadline.trim(),
          jobDescription: jobDescription.trim(),
          jobSourceUrl: jobSourceUrl.trim(),
          resumeText: resumeText.trim(),
          ...(uploadedResumeBase64
            ? {
                uploadedResumeBase64,
                uploadedResumeFileName,
                uploadedResumeMimeType,
              }
            : {}),
          forceNew,
        },
        {
          onInit: ({ run, deduplicated }) => {
            setActiveRun(run);
            reconnectedRunIdRef.current = run.id;
            window.localStorage.setItem(ACTIVE_RUN_STORAGE_KEY, run.id);
            navigate(`/agent/${run.id}`);
            if (deduplicated) {
              setDedupeNotice(
                'An identical Career Coordinator workflow is already running for your account. Attached to the active execution stream.'
              );
              showToast('Attached to active workflow run (duplicate prevented).', 'info');
            }
          },
          onTrace: (ev) => {
            mergeTraceEvent(ev);
          },
          onStatus: ({ status, currentPhase }) => {
            setActiveRun((prev) => (prev ? { ...prev, status, currentPhase } : prev));
          },
          onComplete: (finalRun) => {
            setActiveRun(finalRun);
            window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
            if (finalRun.status === 'completed') {
              showToast('Career Coordinator completed your preparation report.', 'success');
            } else if (finalRun.status === 'partially_completed') {
              showToast('Coordinator completed with partial fallback warnings.', 'info');
            } else if (finalRun.status === 'failed') {
              setError(finalRun.error || 'Coordinator execution failed.');
            }
          },
          onError: (msg) => {
            setError(msg);
            showToast(msg, 'error');
          },
        },
        controller.signal
      );
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        const msg = err instanceof Error ? err.message : 'Failed to start Career Coordinator.';
        setError(msg);
        showToast(msg, 'error');
      }
    } finally {
      setIsLaunching(false);
    }
  };

  const handleCancelRun = async () => {
    if (!activeRun) return;
    setIsCancelling(true);
    try {
      const { run } = await apiPost<{ run: AgentRunRecord }>(
        `/api/coordinator/runs/${encodeURIComponent(activeRun.id)}/cancel`,
        {}
      );
      setActiveRun(run);
      window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
      showToast('Coordinator run cancelled.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to cancel run.', 'error');
    } finally {
      setIsCancelling(false);
    }
  };

  const handleResumeDecision = async (decision: 'approved' | 'rejected') => {
    if (!user || !activeRun?.consolidatedReport?.tailoredResumeDraft) return;
    const draft = activeRun.consolidatedReport.tailoredResumeDraft;
    setSavingActionId(`resume_${decision}`);
    try {
      let savedResumeId: string | undefined;
      if (decision === 'approved') {
        const nextVersion =
          resumes
            .filter((r) => r.targetRole.toLowerCase() === draft.targetRole.toLowerCase())
            .reduce((max, r) => Math.max(max, r.versionNumber), 0) + 1;

        savedResumeId = await createResumeVersion(user.uid, {
          title: draft.title || `${draft.companyName} — ${draft.targetRole} (v${nextVersion})`,
          companyName: draft.companyName,
          targetRole: draft.targetRole,
          versionNumber: nextVersion,
          status: 'approved',
          originalSummary: draft.originalSummary,
          tailoredSummary: draft.tailoredSummary,
          selectedExperiences: draft.selectedExperiences,
          selectedProjects: draft.selectedProjects,
          skillsHighlighted: draft.skillsHighlighted,
          recommendedKeywords: draft.recommendedKeywords,
          changesComparison: draft.changesComparison,
          factualGuardrailNotes: draft.factualGuardrailNotes,
        });
      }

      const { run } = await apiPost<{ run: AgentRunRecord }>(
        `/api/coordinator/runs/${encodeURIComponent(activeRun.id)}/resume-decision`,
        {
          decision,
          ...(savedResumeId ? { savedResumeId } : {}),
        }
      );
      setActiveRun(run);
      showToast(
        decision === 'approved'
          ? 'Tailored resume draft approved and saved to Resume Tailor.'
          : 'Tailored resume draft rejected. Original resume remains untouched.',
        decision === 'approved' ? 'success' : 'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update resume draft decision.', 'error');
    } finally {
      setSavingActionId(null);
    }
  };

  const handleSaveBattlecard = async () => {
    if (!user || !activeRun?.consolidatedReport?.battlecard) return;
    const bc = activeRun.consolidatedReport.battlecard;
    setSavingActionId('save_battlecard');
    try {
      await createBattlecard(user.uid, bc);
      showToast('Interview Battlecard saved to your Battlecards workspace.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save battlecard.', 'error');
    } finally {
      setSavingActionId(null);
    }
  };

  const handleAddPrepTask = async (
    title: string,
    category: 'job_prep' | 'resume' | 'research' | 'interview' | 'profile',
    notes?: string
  ) => {
    if (!user) return;
    setSavingActionId(`task_${title}`);
    try {
      await createPreparationTask(user.uid, {
        title,
        category,
        status: 'pending',
        notes: notes || '',
      });
      setAddedTaskTitles((prev) => new Set(prev).add(title));
      showToast('Added to Preparation Tasks.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create task.', 'error');
    } finally {
      setSavingActionId(null);
    }
  };

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return agentRuns.filter((r) => {
      const matchesFilter =
        historyFilter === 'all'
          ? true
          : historyFilter === 'running'
            ? r.status === 'running' || r.status === 'queued'
            : historyFilter === 'failed'
              ? r.status === 'failed' || r.status === 'cancelled'
              : r.status === historyFilter;

      const matchesSearch =
        !q ||
        r.goal.toLowerCase().includes(q) ||
        (r.targetCompany || '').toLowerCase().includes(q) ||
        (r.targetRole || '').toLowerCase().includes(q);

      return matchesFilter && matchesSearch;
    });
  }, [agentRuns, historyFilter, historySearch]);

  const isRunning =
    isLaunching ||
    activeRun?.status === 'queued' ||
    activeRun?.status === 'running';

  const report = activeRun?.consolidatedReport || null;
  const plan = activeRun?.executionPlan || null;
  const snapshot = activeRun?.contextSnapshot || null;
  const traces = activeRun?.traceEvents || [];

  return (
    <div className="space-y-6">
      {/* Section A + B: Goal Input & Execution Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-blue-700 shrink-0" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Central AI Career Coordinator
              </h2>
            </div>
            <p className="text-xs text-slate-600 mt-1 max-w-3xl">
              Describe your career goal. The Coordinator reads your authenticated Candidate Context, dynamically plans which specialist agents and tools are needed, delegates work transparently, and compiles an evidence-grounded preparation report.
            </p>
          </div>

          <div className="text-xs text-slate-600 lg:text-right shrink-0 tabular-nums">
            <p className="font-medium text-slate-800">
              {profile ? `${profile.fullName || 'Candidate'} · v${profile.profileVersion || 1}` : 'No Saved Profile Yet'}
            </p>
            <p className="text-slate-500 mt-0.5">
              {profile
                ? `${completion.percentage}% complete · ${profile.projects?.length || 0} projects · ${profile.rawResumeText ? 'Resume saved' : 'No resume text'}`
                : 'Coordinator will flag missing profile details'}
            </p>
          </div>
        </div>

        {/* Quick Goal Presets */}
        <div className="flex flex-wrap gap-2">
          {GOAL_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={isRunning}
              onClick={() => {
                setGoal(preset.goal);
                setTargetCompany(preset.company);
                setTargetRole(preset.role);
              }}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form onSubmit={(e) => void handleLaunchRun(e, false)} className="space-y-4">
          <div>
            <label htmlFor="coordinator-goal" className="block text-xs font-semibold text-slate-800 mb-1.5">
              Career Preparation Goal
            </label>
            <textarea
              id="coordinator-goal"
              rows={3}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              maxLength={3000}
              placeholder="Example: Prepare me for a Backend Software Engineer Intern interview at Stripe next week. Review my resume, identify gaps, and prepare an interview battlecard."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="coord-company" className="block text-xs font-medium text-slate-700 mb-1">
                Target Company (Optional)
              </label>
              <input
                id="coord-company"
                type="text"
                value={targetCompany}
                onChange={(e) => setTargetCompany(e.target.value)}
                maxLength={160}
                placeholder="e.g., Stripe, Datadog, Linear"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="coord-role" className="block text-xs font-medium text-slate-700 mb-1">
                Target Role (Optional)
              </label>
              <input
                id="coord-role"
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                maxLength={160}
                placeholder="e.g., Backend Engineer Intern"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="coord-deadline" className="block text-xs font-medium text-slate-700 mb-1">
                Target Timeline / Interview Date (Optional)
              </label>
              <input
                id="coord-deadline"
                type="text"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                maxLength={120}
                placeholder="e.g., In 5 days / Next Friday"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowAdvancedInputs((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
            >
              {showAdvancedInputs ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>
                {showAdvancedInputs
                  ? 'Hide Optional Job Description & Resume Inputs'
                  : 'Attach Job Description, Posting URL, or One-Off Resume'}
              </span>
            </button>

            {showAdvancedInputs && (
              <div className="mt-3 pt-4 border-t border-slate-100 grid lg:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div>
                    <label htmlFor="coord-jd" className="block text-xs font-medium text-slate-700 mb-1">
                      Job Description Text (Optional)
                    </label>
                    <textarea
                      id="coord-jd"
                      rows={4}
                      value={jobDescription}
                      onChange={(e) => setJobDescription(e.target.value)}
                      maxLength={40000}
                      placeholder="Paste full job description here for exact requirement matching..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="coord-jd-url" className="block text-xs font-medium text-slate-700 mb-1">
                      Or Public Job Posting URL (Optional)
                    </label>
                    <input
                      id="coord-jd-url"
                      type="url"
                      value={jobSourceUrl}
                      onChange={(e) => setJobSourceUrl(e.target.value)}
                      maxLength={500}
                      placeholder="https://company.com/careers/role"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label htmlFor="coord-resume-text" className="block text-xs font-medium text-slate-700 mb-1">
                      One-Off Resume Text Override (Optional — never overwrites saved profile)
                    </label>
                    <textarea
                      id="coord-resume-text"
                      rows={4}
                      value={resumeText}
                      onChange={(e) => setResumeText(e.target.value)}
                      maxLength={40000}
                      placeholder={
                        profile?.rawResumeText
                          ? 'Leave blank to use your saved profile resume text automatically, or paste another resume here.'
                          : 'Paste resume text here or upload a PDF/DOCX below...'
                      }
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Resume (PDF/DOCX/TXT)</span>
                      <input
                        type="file"
                        accept=".pdf,.docx,.txt,.md"
                        onChange={handleResumeFileSelect}
                        className="sr-only"
                      />
                    </label>
                    {uploadedResumeFileName && (
                      <span className="text-xs text-slate-600 font-mono">
                        Attached: {uploadedResumeFileName}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={isRunning}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-500 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Coordinator Running...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    <span>Run Career Coordinator</span>
                  </>
                )}
              </button>

              {isRunning && activeRun && (
                <button
                  type="button"
                  disabled={isCancelling}
                  onClick={() => void handleCancelRun()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>{isCancelling ? 'Cancelling...' : 'Cancel Execution'}</span>
                </button>
              )}
            </div>

            {activeRun && !isRunning && (
              <button
                type="button"
                onClick={(e) => void handleLaunchRun(e as unknown as React.FormEvent, true)}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
              >
                Force New Run
              </button>
            )}
          </div>
        </form>

        {error && (
          <div role="alert" className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {dedupeNotice && (
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">
            {dedupeNotice}
          </div>
        )}
      </section>

      {/* Section C + D: Active Run Workspace (Execution Trace + Consolidated Report) */}
      {activeRun && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left Column (5 cols): Live Execution Trace + Dynamic Plan + Snapshot */}
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="border-b border-slate-100 pb-3.5">
              <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <span className={`font-semibold ${statusTextClass(activeRun.status)}`}>
                  {statusLabel(activeRun.status)}
                </span>
                <span className="text-slate-400">
                  {activeRun.startedAt ? formatTime(activeRun.startedAt) : ''}
                </span>
              </div>
              <h3 className="font-display text-sm font-semibold text-slate-900 mt-1">
                Agent Execution Trace
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeRun.currentPhase || 'Initializing coordinator graph'}
              </p>
            </div>

            {/* Dynamic Execution Plan Summary */}
            {plan && (
              <div className="space-y-2 pb-4 border-b border-slate-100 text-xs">
                <p className="font-semibold text-slate-800">
                  Execution Plan · {plan.intent.replace(/_/g, ' ')}
                </p>
                <p className="text-slate-600">{plan.planningSummary}</p>
                <p className="text-slate-500 font-mono text-[11px]">
                  Specialists: {plan.agentsSelected.join(' · ') || 'None'}
                </p>
                {plan.skippedModules.length > 0 && (
                  <div className="pt-1 space-y-1">
                    <p className="text-[11px] font-semibold text-slate-500">Skipped Modules</p>
                    {plan.skippedModules.map((sk, idx) => (
                      <p key={idx} className="text-[11px] text-slate-500">
                        • {sk.module}: {sk.reason}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Context Snapshot Audit Metadata */}
            {snapshot && (
              <div className="pb-4 border-b border-slate-100 text-xs space-y-1">
                <p className="font-semibold text-slate-800">Shared Candidate Snapshot</p>
                <p className="text-slate-600 font-mono text-[11px] tabular-nums">
                  Profile v{snapshot.profileVersion} · {snapshot.completenessPercentage}% complete ·{' '}
                  {snapshot.hasResumeText ? 'Resume loaded' : 'No resume text'}
                </p>
                {snapshot.missingFields.length > 0 && (
                  <p className="text-[11px] text-amber-700">
                    Missing context: {snapshot.missingFields.slice(0, 3).join(', ')}
                    {snapshot.missingFields.length > 3 ? ` (+${snapshot.missingFields.length - 3} more)` : ''}
                  </p>
                )}
              </div>
            )}

            {/* Chronological Trace Events */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-semibold text-slate-800">
                  Trace Events
                </p>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {traces.length} events
                </span>
              </div>

              {traces.length > 0 ? (
                <ol className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                  {traces.map((ev) => (
                    <li key={ev.id} className="flex items-start gap-2.5 text-xs">
                      <span className="mt-0.5 shrink-0">
                        {ev.status === 'completed' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        ) : ev.status === 'running' ? (
                          <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin" />
                        ) : ev.status === 'failed' ? (
                          <XCircle className="w-3.5 h-3.5 text-rose-600" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-semibold text-slate-700 truncate">
                            {ev.type.toUpperCase()} · {ev.agentName}
                            {ev.toolName ? ` · ${ev.toolName}` : ''}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                            {formatTime(ev.timestamp)}
                          </span>
                        </div>
                        <p className="text-slate-700 mt-0.5 leading-snug">{ev.summary}</p>
                        {ev.detail && (
                          <p className="text-[11px] text-slate-500 mt-0.5 break-words">{ev.detail}</p>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-xs text-slate-500 py-4">
                  Waiting for coordinator execution trace...
                </p>
              )}
            </div>
          </section>

          {/* Right Column (7 cols): Final Consolidated Report */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Consolidated Career Preparation Report
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeRun.goal.slice(0, 110)}
                  {activeRun.goal.length > 110 ? '...' : ''}
                </p>
              </div>
              {report && (
                <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                  Generated {formatTime(report.generatedAt)}
                </span>
              )}
            </div>

            {!report ? (
              <div className="py-12 text-center space-y-2">
                {isRunning ? (
                  <>
                    <Loader2 className="w-6 h-6 text-blue-600 animate-spin mx-auto" />
                    <p className="text-sm font-medium text-slate-800">
                      Specialists are executing your plan...
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      You can monitor live progress in the Execution Trace. If you refresh the page, this run will automatically reconnect and resume.
                    </p>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-6 h-6 text-slate-400 mx-auto" />
                    <p className="text-sm font-medium text-slate-700">
                      No consolidated report available for this run ({statusLabel(activeRun.status)}).
                    </p>
                    {activeRun.error && (
                      <p className="text-xs text-rose-700 max-w-md mx-auto">{activeRun.error}</p>
                    )}
                  </>
                )}
              </div>
            ) : (
              <>
                {report.warningsAndFailures.length > 0 && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
                    <p className="font-semibold">Execution Warnings &amp; Partial Fallbacks</p>
                    {report.warningsAndFailures.map((w, i) => (
                      <p key={i}>• {w}</p>
                    ))}
                  </div>
                )}

                {/* Report Segmented Tabs */}
                <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                  {(
                    [
                      ['overview', 'Overview & Alignment'],
                      ['research', 'Company & Job'],
                      ['resume', 'Resume & Draft'],
                      ['interview', 'Interview & Battlecard'],
                      ['actions', 'Action Plan'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setReportTab(key)}
                      className={`flex-1 px-2.5 py-1.5 rounded-md font-medium cursor-pointer whitespace-nowrap ${
                        reportTab === key
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* TAB 1: Overview & Alignment */}
                {reportTab === 'overview' && (
                  <div className="space-y-5 text-sm">
                    <div className="space-y-1.5">
                      <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                        Executive Summary
                      </h4>
                      <p className="text-slate-800 leading-relaxed">{report.executiveSummary}</p>
                    </div>

                    <div className="pt-4 border-t border-slate-100 space-y-2">
                      <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                        Candidate Readiness &amp; Profile Summary
                      </h4>
                      <p className="text-xs text-slate-600 font-mono tabular-nums">
                        {report.candidateSummary.fullName} · {report.candidateSummary.profileCompletion}% profile complete ·{' '}
                        {report.candidateSummary.hasResumeText ? 'Resume text verified' : 'No resume text uploaded'}
                      </p>
                      <p className="text-sm text-slate-800 leading-relaxed">
                        {report.alignmentAndGaps.honestReadinessNote}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-slate-100 grid sm:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-1.5">
                        <p className="font-semibold text-emerald-800">
                          Demonstrated Skills ({report.alignmentAndGaps.demonstratedSkills.length})
                        </p>
                        <p className="text-slate-700 leading-relaxed">
                          {report.alignmentAndGaps.demonstratedSkills.join(' · ') || 'No direct project-evidenced overlap detected yet.'}
                        </p>
                      </div>
                      <div className="space-y-1.5">
                        <p className="font-semibold text-amber-800">
                          Skills Needing Project Evidence ({report.alignmentAndGaps.skillsNeedingEvidence.length})
                        </p>
                        <p className="text-slate-700 leading-relaxed">
                          {report.alignmentAndGaps.skillsNeedingEvidence.join(' · ') || 'None flagged'}
                        </p>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-100 space-y-2 text-xs">
                      <p className="font-semibold text-rose-800">
                        Important Skill Gaps ({report.alignmentAndGaps.importantSkillGaps.length})
                      </p>
                      <p className="text-slate-700 leading-relaxed">
                        {report.alignmentAndGaps.importantSkillGaps.join(' · ') || 'No major missing requirements detected for this target.'}
                      </p>
                    </div>

                    {report.alignmentAndGaps.relevantProjects.length > 0 && (
                      <div className="pt-4 border-t border-slate-100 space-y-2 text-xs">
                        <p className="font-semibold text-slate-900">Relevant Candidate Projects</p>
                        <ul className="space-y-1.5">
                          {report.alignmentAndGaps.relevantProjects.map((proj, idx) => (
                            <li key={idx} className="text-slate-700">
                              <span className="font-semibold text-slate-900">{proj.name}:</span>{' '}
                              {proj.relevanceReason}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: Company & Job */}
                {reportTab === 'research' && (
                  <div className="space-y-5 text-xs">
                    {report.jobRequirementsSummary ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="font-display text-sm font-semibold text-slate-900">
                            {report.jobRequirementsSummary.jobTitle} — {report.jobRequirementsSummary.companyName}
                          </h4>
                          <span className="font-mono text-[11px] text-slate-500">
                            {report.jobRequirementsSummary.isEstimatedRequirements
                              ? 'Estimated Role Benchmark'
                              : 'Parsed From Job Description'}
                          </span>
                        </div>

                        {report.jobRequirementsSummary.estimationDisclaimer && (
                          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900">
                            {report.jobRequirementsSummary.estimationDisclaimer}
                          </div>
                        )}

                        <div className="grid sm:grid-cols-2 gap-4">
                          <div>
                            <p className="font-semibold text-slate-800 mb-1">Mandatory Skills</p>
                            <p className="text-slate-700 leading-relaxed">
                              {report.jobRequirementsSummary.mandatorySkills.join(' · ') || 'None specified'}
                            </p>
                          </div>
                          <div>
                            <p className="font-semibold text-slate-800 mb-1">Preferred Skills</p>
                            <p className="text-slate-700 leading-relaxed">
                              {report.jobRequirementsSummary.preferredSkills.join(' · ') || 'None specified'}
                            </p>
                          </div>
                        </div>

                        {report.jobRequirementsSummary.responsibilities.length > 0 && (
                          <div>
                            <p className="font-semibold text-slate-800 mb-1">Key Responsibilities</p>
                            <ul className="list-disc pl-4 space-y-1 text-slate-700">
                              {report.jobRequirementsSummary.responsibilities.slice(0, 6).map((r, i) => (
                                <li key={i}>{r}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-slate-500">
                        Job description analysis was not executed in this workflow.
                      </p>
                    )}

                    <div className="pt-4 border-t border-slate-100 space-y-3">
                      <h4 className="font-display text-sm font-semibold text-slate-900">
                        Company Research Findings
                      </h4>
                      {report.companyResearchSummary ? (
                        <>
                          <p className="text-sm text-slate-700 leading-relaxed">
                            {report.companyResearchSummary.overview}
                          </p>
                          <div className="grid sm:grid-cols-2 gap-4">
                            <div>
                              <p className="font-semibold text-slate-800 mb-1">Verified Public Facts</p>
                              <ul className="list-disc pl-4 space-y-1 text-slate-700">
                                {report.companyResearchSummary.factsVsAnalysis.verifiedFacts.map((f, i) => (
                                  <li key={i}>{f}</li>
                                ))}
                              </ul>
                            </div>
                            <div>
                              <p className="font-semibold text-slate-800 mb-1">Preparation Analysis</p>
                              <ul className="list-disc pl-4 space-y-1 text-slate-700">
                                {report.companyResearchSummary.factsVsAnalysis.aiAnalysis.map((a, i) => (
                                  <li key={i}>{a}</li>
                                ))}
                              </ul>
                            </div>
                          </div>

                          {report.companyResearchSummary.sources.length > 0 && (
                            <div className="space-y-1.5 pt-2">
                              <p className="font-semibold text-slate-800">
                                Cited Sources ({report.companyResearchSummary.sources.length})
                              </p>
                              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                                {report.companyResearchSummary.sources.map((src, i) => {
                                  const safeUrl = sanitizeExternalUrl(src.url);
                                  return (
                                    <div key={i} className="px-3 py-2 flex items-center justify-between gap-3">
                                      <div className="min-w-0">
                                        <p className="font-medium text-slate-800 truncate">{src.title}</p>
                                        <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                                          {src.domain} · {formatDateTime(src.retrievedAt)}
                                        </p>
                                      </div>
                                      {safeUrl && (
                                        <a
                                          href={safeUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 text-blue-700 hover:underline shrink-0"
                                        >
                                          Source <ExternalLink className="w-3 h-3" />
                                        </a>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </>
                      ) : (
                        <p className="text-slate-500">
                          Company research was skipped or unavailable for this run.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 3: Resume Review & Draft */}
                {reportTab === 'resume' && (
                  <div className="space-y-5 text-xs">
                    {report.resumeFeedback ? (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="font-display text-sm font-semibold text-slate-900">
                            Resume Evaluation
                          </h4>
                          <span className="font-mono text-[11px] text-slate-500">
                            Original resume preserved · Source: {report.resumeFeedback.sourceUsed.replace(/_/g, ' ')}
                          </span>
                        </div>

                        <p className="text-sm text-slate-700 leading-relaxed">
                          {report.resumeFeedback.evaluation.skillAlignmentSummary}
                        </p>

                        <div className="grid sm:grid-cols-2 gap-4">
                          <div>
                            <p className="font-semibold text-slate-800 mb-1">Present Keywords</p>
                            <p className="text-slate-700">
                              {report.resumeFeedback.evaluation.keywordCoverage.presentKeywords.join(' · ') || 'None detected'}
                            </p>
                          </div>
                          <div>
                            <p className="font-semibold text-rose-800 mb-1">Missing Keywords / Evidence</p>
                            <p className="text-slate-700">
                              {report.resumeFeedback.evaluation.keywordCoverage.missingKeywords.join(' · ') || 'None'}
                            </p>
                          </div>
                        </div>

                        <div>
                          <p className="font-semibold text-slate-800 mb-1">Actionable Improvement Suggestions</p>
                          <ul className="list-disc pl-4 space-y-1 text-slate-700">
                            {report.resumeFeedback.evaluation.improvementSuggestions.map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    ) : (
                      <p className="text-slate-500">
                        Resume evaluation was not requested in this workflow.
                      </p>
                    )}

                    {/* Tailored Draft Approval Section */}
                    {report.tailoredResumeDraft && (
                      <div className="pt-5 border-t border-slate-100 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <h4 className="font-display text-sm font-semibold text-slate-900">
                              Tailored Resume Draft ({report.tailoredResumeDraft.title})
                            </h4>
                            <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                              Review Status:{' '}
                              <span
                                className={
                                  report.resumeDraftStatus === 'approved'
                                    ? 'text-emerald-700 font-semibold'
                                    : report.resumeDraftStatus === 'rejected'
                                      ? 'text-rose-700 font-semibold'
                                      : 'text-amber-700 font-semibold'
                                }
                              >
                                {report.resumeDraftStatus.replace('_', ' ')}
                              </span>
                            </p>
                          </div>

                          {report.resumeDraftStatus === 'pending_review' && (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={savingActionId !== null}
                                onClick={() => void handleResumeDecision('approved')}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 cursor-pointer disabled:opacity-60"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Save
                              </button>
                              <button
                                type="button"
                                disabled={savingActionId !== null}
                                onClick={() => void handleResumeDecision('rejected')}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 cursor-pointer disabled:opacity-60"
                              >
                                <XCircle className="w-3.5 h-3.5" /> Reject Draft
                              </button>
                            </div>
                          )}

                          {report.resumeDraftStatus === 'approved' && report.savedResumeId && (
                            <button
                              type="button"
                              onClick={() => navigate(`/resume/${report.savedResumeId}`)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                            >
                              Open in Resume Tailor <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-700">
                          <span className="font-semibold text-slate-900">Factual Guardrail: </span>
                          {report.tailoredResumeDraft.factualGuardrailNotes}
                        </div>

                        <div>
                          <p className="font-semibold text-slate-800 mb-1">Proposed Tailored Summary</p>
                          <p className="text-sm text-slate-800 leading-relaxed">
                            {report.tailoredResumeDraft.tailoredSummary}
                          </p>
                        </div>

                        {report.tailoredResumeDraft.changesComparison.length > 0 && (
                          <div className="space-y-2">
                            <p className="font-semibold text-slate-800">Proposed Section Changes</p>
                            {report.tailoredResumeDraft.changesComparison.map((ch, idx) => (
                              <div key={idx} className="p-3 border border-slate-200 rounded-lg space-y-1.5">
                                <p className="font-semibold text-slate-900">{ch.section}</p>
                                <p className="text-slate-500">Original: {ch.original || '—'}</p>
                                <p className="text-slate-800">Proposed: {ch.proposed}</p>
                                <p className="text-[11px] text-slate-500">Rationale: {ch.rationale}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 4: Interview & Battlecard */}
                {reportTab === 'interview' && (
                  <div className="space-y-5 text-xs">
                    {report.interviewPreparation ? (
                      <div className="space-y-4">
                        <div>
                          <h4 className="font-display text-sm font-semibold text-slate-900 mb-2">
                            Targeted Study Topics &amp; STAR Prompts
                          </h4>
                          <p className="text-slate-700 leading-relaxed">
                            {report.interviewPreparation.focusTopics.join(' · ')}
                          </p>
                          <ul className="mt-2 list-disc pl-4 space-y-1 text-slate-700">
                            {report.interviewPreparation.starStoryPrompts.map((p, i) => (
                              <li key={i}>{p}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="pt-3 border-t border-slate-100 space-y-2.5">
                          <h4 className="font-display text-sm font-semibold text-slate-900">
                            Personalized Interview Questions ({report.interviewPreparation.questions.length})
                          </h4>
                          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                            {report.interviewPreparation.questions.map((q) => (
                              <div key={q.id} className="p-3.5 space-y-1">
                                <p className="font-mono text-[11px] font-semibold text-blue-700 uppercase">
                                  {q.category} {q.targetSkill ? `· ${q.targetSkill}` : ''}
                                </p>
                                <p className="text-sm font-medium text-slate-900">{q.question}</p>
                                <p className="text-slate-600">{q.guidance}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="text-slate-500">
                        Interview preparation was skipped for this goal.
                      </p>
                    )}

                    {report.battlecard && (
                      <div className="pt-5 border-t border-slate-100 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="font-display text-sm font-semibold text-slate-900">
                            Interview-Day Battlecard
                          </h4>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={savingActionId === 'save_battlecard'}
                              onClick={() => void handleSaveBattlecard()}
                              className="px-3 py-1.5 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                            >
                              Save Battlecard
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                exportBattlecardToPdf({
                                  id: 'coord_bc',
                                  ownerId: activeRun.ownerId,
                                  ...report.battlecard!,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" /> Export PDF
                            </button>
                          </div>
                        </div>

                        <p className="text-slate-700">{report.battlecard.companyOverview}</p>
                        {report.battlecard.relevantProjects.length > 0 && (
                          <div>
                            <p className="font-semibold text-slate-800 mb-1">Project Talking Points</p>
                            <ul className="space-y-1 text-slate-700">
                              {report.battlecard.relevantProjects.map((p, i) => (
                                <li key={i}>
                                  <span className="font-semibold text-slate-900">{p.name}:</span> {p.talkingPoint}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <div>
                          <p className="font-semibold text-slate-800 mb-1">Questions to Ask Interviewers</p>
                          <ul className="list-disc pl-4 space-y-1 text-slate-700">
                            {report.battlecard.questionsToAsk.map((q, i) => (
                              <li key={i}>{q}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 5: Action Plan */}
                {reportTab === 'actions' && (
                  <div className="space-y-3 text-xs">
                    <h4 className="font-display text-sm font-semibold text-slate-900">
                      Recommended Next Actions
                    </h4>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {report.recommendedNextActions.map((act, idx) => {
                        const alreadyAdded = addedTaskTitles.has(act.title);
                        return (
                          <div key={idx} className="p-3.5 flex items-start justify-between gap-4">
                            <div className="min-w-0">
                              <p className="font-mono text-[11px] text-slate-500 uppercase tabular-nums">
                                {act.priority} priority · {act.category.replace('_', ' ')}
                              </p>
                              <p className="text-sm font-semibold text-slate-900 mt-0.5">{act.title}</p>
                              <p className="text-slate-600 mt-0.5">{act.rationale}</p>
                            </div>
                            <button
                              type="button"
                              disabled={alreadyAdded || savingActionId === `task_${act.title}`}
                              onClick={() => void handleAddPrepTask(act.title, act.category, act.rationale)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 shrink-0 cursor-pointer whitespace-nowrap"
                            >
                              {alreadyAdded ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Added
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
            )}
          </section>
        </div>
      )}

      {/* Section E: Execution History */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-500" />
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Coordinator Execution History ({agentRuns.length})
              </h3>
              <p className="text-xs text-slate-500">
                Reopen any past preparation run, execution trace, snapshot, or consolidated report.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search runs..."
                aria-label="Search coordinator runs"
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="flex gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              {(
                [
                  ['all', 'All'],
                  ['completed', 'Completed'],
                  ['partially_completed', 'Partial'],
                  ['running', 'Running'],
                  ['failed', 'Failed'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setHistoryFilter(k)}
                  className={`px-2 py-1 rounded font-medium cursor-pointer whitespace-nowrap ${
                    historyFilter === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loadingData ? (
          <div className="h-24 bg-slate-50 rounded-lg animate-pulse" />
        ) : filteredHistory.length > 0 ? (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {filteredHistory.map((run) => (
              <div
                key={run.id}
                className={`p-3.5 flex items-center justify-between gap-4 ${
                  activeRun?.id === run.id ? 'bg-slate-50' : 'bg-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveRun(run);
                    navigate(`/agent/${run.id}`);
                  }}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-x-2 text-xs font-mono tabular-nums">
                    <span className={`font-semibold ${statusTextClass(run.status)}`}>
                      {statusLabel(run.status)}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-slate-500">{formatDateTime(run.startedAt)}</span>
                    {run.executionPlan?.resolvedCompany && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-slate-600">{run.executionPlan.resolvedCompany}</span>
                      </>
                    )}
                    {run.executionPlan?.resolvedRole && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-slate-600">{run.executionPlan.resolvedRole}</span>
                      </>
                    )}
                  </div>
                  <p className="text-sm font-medium text-slate-900 truncate mt-0.5">{run.goal}</p>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRun(run);
                      navigate(`/agent/${run.id}`);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    Open <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete run"
                    onClick={() =>
                      user &&
                      void deleteOwnedDoc(user.uid, 'agentRuns', run.id).then(() => {
                        if (activeRun?.id === run.id) setActiveRun(null);
                        showToast('Run deleted.', 'info');
                      })
                    }
                    className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-8 text-center border border-dashed border-slate-200 rounded-lg space-y-1.5">
            <FileText className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-700">
              {agentRuns.length === 0
                ? 'No Career Coordinator runs yet.'
                : 'No runs match this filter.'}
            </p>
            <p className="text-xs text-slate-500">
              Enter your career goal above and launch your first multi-agent preparation workflow.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
