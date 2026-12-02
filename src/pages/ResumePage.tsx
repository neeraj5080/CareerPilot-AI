import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, FileText, Lock, Sparkles, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { AgentExecutionPanel } from '../components/AgentExecutionPanel.tsx';
import { useAgentExecution } from '../lib/agentExecution.ts';
import {
  createResumeVersion,
  deleteOwnedDoc,
  updateResumeDraft,
} from '../lib/firestoreRepo.ts';
import { exportResumeToPdf } from '../lib/pdfExport.ts';
import type { ResumeVersion } from '../types/career.ts';

export function ResumePage({
  selectedResumeId,
  navigate,
}: {
  selectedResumeId?: string;
  navigate: (path: string) => void;
}) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { profile, jobs, resumes } = useWorkspace();
  const { execution, isRunning: generating, runWorkflow, retry, dismiss } = useAgentExecution();

  const [selectedJobId, setSelectedJobId] = useState(jobs[0]?.id || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const activeResume = selectedResumeId
    ? resumes.find((r) => r.id === selectedResumeId) || resumes[0]
    : resumes[0];

  const [draftSummary, setDraftSummary] = useState('');
  const [draftTitle, setDraftTitle] = useState('');

  useEffect(() => {
    if (activeResume) {
      setDraftSummary(activeResume.tailoredSummary);
      setDraftTitle(activeResume.title);
    }
  }, [activeResume]);

  const handleGenerateResume = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!profile) {
      setError('Please complete your candidate profile before tailoring a resume.');
      return;
    }
    const job = jobs.find((j) => j.id === selectedJobId) || jobs[0];
    if (!job) {
      setError('Please analyze a target job description first.');
      return;
    }

    setError(null);
    setNotice(null);
    try {
      const nextVersion =
        resumes.filter((r) => r.jobId === job.id).reduce((max, r) => Math.max(max, r.versionNumber), 0) + 1;

      await runWorkflow<{
        data: Omit<ResumeVersion, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
      }>({
        workflowName: 'Factual Resume Tailor Agent',
        inputSummary: `${job.jobTitle} at ${job.companyName} (v${nextVersion})`,
        endpoint: '/api/agents/tailor-resume',
        body: {
          profile,
          job,
          versionNumber: nextVersion,
        },
        initialSteps: [
          { id: 'tailor', label: 'Draft job-aligned summary & bullet revisions via AI' },
          { id: 'guardrail', label: 'Enforce candidate skill allowlist & factual guardrails' },
          { id: 'persist', label: 'Save verified output to workspace database' },
        ],
        onPersist: async (res) => {
          const id = await createResumeVersion(user.uid, res.data);
          navigate(`/resume/${id}`);
          return `Created tailored draft v${nextVersion} for ${job.companyName}`;
        },
      });
      setNotice('Draft tailored resume created. Review proposed changes below and approve when ready.');
      showToast('Tailored resume draft created.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to tailor resume.';
      setError(msg);
      showToast(msg, 'error');
    }
  };

  const handleSaveDraft = async () => {
    if (!user || !activeResume || activeResume.status === 'approved') return;
    setSaving(true);
    setError(null);
    try {
      await updateResumeDraft(user.uid, activeResume.id, {
        title: draftTitle,
        tailoredSummary: draftSummary,
      });
      setNotice('Draft edits saved.');
      showToast('Resume draft saved.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save draft.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleApproveVersion = async () => {
    if (!user || !activeResume || activeResume.status === 'approved') return;
    setSaving(true);
    setError(null);
    try {
      await updateResumeDraft(user.uid, activeResume.id, {
        title: draftTitle,
        tailoredSummary: draftSummary,
        status: 'approved',
      });
      setNotice('Resume version approved and locked for export.');
      showToast('Resume version approved for export.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to approve resume.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Factual Resume Tailor Agent
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Generates job-specific resume drafts using strictly verified experience and projects — never invents roles, numbers, or missing skills.
        </p>

        <form onSubmit={handleGenerateResume} className="mt-4 flex flex-col sm:flex-row sm:items-end gap-4">
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Target Job Posting
            </label>
            <select
              value={selectedJobId || jobs[0]?.id || ''}
              onChange={(e) => setSelectedJobId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {jobs.length === 0 ? (
                <option value="">No analyzed jobs yet</option>
              ) : (
                jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.jobTitle} — {j.companyName}
                  </option>
                ))
              )}
            </select>
          </div>

          <button
            type="submit"
            disabled={generating || jobs.length === 0}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-500 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            <span>{generating ? 'Tailoring Resume...' : 'Generate Tailored Draft'}</span>
          </button>
        </form>

        {error && (
          <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-3 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
            {notice}
          </div>
        )}
      </div>

      <AgentExecutionPanel execution={execution} onRetry={retry} onDismiss={dismiss} />

      {resumes.length > 0 && activeResume ? (
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Version History Sidebar */}
          <div className="lg:col-span-4 space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 px-1">
              Resume Versions ({resumes.length})
            </h3>
            {resumes.map((r) => (
              <div
                key={r.id}
                className={`p-3.5 rounded-xl border flex items-start justify-between gap-2 ${
                  activeResume.id === r.id ? 'bg-white border-blue-600' : 'bg-white border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => navigate(`/resume/${r.id}`)}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-sm font-semibold text-slate-900 truncate">{r.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                    v{r.versionNumber} · {r.status === 'approved' ? 'Approved' : 'Draft (Needs Review)'}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => user && void deleteOwnedDoc(user.uid, 'resumes', r.id)}
                  className="p-1 text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Resume Editor & Diff Review */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-mono text-slate-500 tabular-nums">
                  <span>Version {activeResume.versionNumber}</span>
                  <span aria-hidden="true">·</span>
                  <span className={activeResume.status === 'approved' ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                    {activeResume.status === 'approved' ? 'Approved & Locked' : 'Draft — Awaiting User Approval'}
                  </span>
                </div>
                <input
                  type="text"
                  value={draftTitle}
                  disabled={activeResume.status === 'approved'}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  className="mt-1 font-display text-lg font-bold text-slate-900 bg-transparent border-b border-transparent focus:border-slate-300 focus:outline-none w-full"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activeResume.status === 'draft' ? (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSaveDraft}
                      className="px-3.5 py-2 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleApproveVersion}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve Version
                    </button>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500 px-2">
                    <Lock className="w-3.5 h-3.5" /> Finalized
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => exportResumeToPdf({ ...activeResume, tailoredSummary: draftSummary }, profile)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export PDF
                </button>
              </div>
            </div>

            {activeResume.factualGuardrailNotes && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
                <span className="font-semibold text-slate-900">Factual Integrity Note: </span>
                {activeResume.factualGuardrailNotes}
              </div>
            )}

            {/* Tailored Summary */}
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                Tailored Professional Summary
              </label>
              <textarea
                rows={4}
                disabled={activeResume.status === 'approved'}
                value={draftSummary}
                onChange={(e) => setDraftSummary(e.target.value)}
                className="w-full p-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              />
            </div>

            {/* Side-by-Side Original vs Proposed Changes */}
            {activeResume.changesComparison.length > 0 && (
              <div className="space-y-3">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Original vs. Proposed Changes Review
                </h3>
                <div className="space-y-3">
                  {activeResume.changesComparison.map((ch, idx) => (
                    <div key={idx} className="border border-slate-200 rounded-lg p-4 text-xs space-y-2">
                      <p className="font-semibold text-slate-900">{ch.section}</p>
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div className="p-2.5 bg-slate-50 rounded border border-slate-200">
                          <p className="text-[11px] font-semibold text-slate-500">Original</p>
                          <p className="mt-1 text-slate-700">{ch.original || '—'}</p>
                        </div>
                        <div className="p-2.5 bg-blue-50/50 rounded border border-blue-200">
                          <p className="text-[11px] font-semibold text-blue-800">Proposed</p>
                          <p className="mt-1 text-slate-800">{ch.proposed}</p>
                        </div>
                      </div>
                      <p className="text-slate-500">Rationale: {ch.rationale}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tailored Projects & Experiences Preview */}
            <div className="grid sm:grid-cols-2 gap-4 text-xs pt-2 border-t border-slate-100">
              <div>
                <h4 className="font-semibold text-slate-900 mb-2">Highlighted Factual Skills</h4>
                <p className="text-slate-700 leading-relaxed">
                  {activeResume.skillsHighlighted.join(' · ') || 'None'}
                </p>
              </div>
              <div>
                <h4 className="font-semibold text-slate-900 mb-2">Recommended Job Keywords</h4>
                <p className="text-slate-700 leading-relaxed">
                  {activeResume.recommendedKeywords.join(' · ') || 'None'}
                </p>
              </div>
            </div>

            {activeResume.selectedProjects.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <h4 className="text-xs font-semibold text-slate-900">Selected Relevant Projects</h4>
                {activeResume.selectedProjects.map((proj, i) => (
                  <div key={i} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                    <p className="font-semibold text-slate-900">{proj.name}</p>
                    <p className="text-slate-500 mt-0.5">{proj.technologies.join(', ')}</p>
                    <ul className="mt-1.5 list-disc pl-4 space-y-1 text-slate-700">
                      {proj.bullets.map((b, bi) => (
                        <li key={bi}>{b}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <FileText className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="mt-2 text-sm text-slate-600">
            No resumes generated yet. Create your first tailored resume.
          </p>
        </div>
      )}
    </div>
  );
}
