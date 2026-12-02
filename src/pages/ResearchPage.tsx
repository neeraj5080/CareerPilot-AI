import React, { useState } from 'react';
import { ExternalLink, Globe, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { AgentExecutionPanel } from '../components/AgentExecutionPanel.tsx';
import { useAgentExecution } from '../lib/agentExecution.ts';
import { createCompanyResearch, deleteOwnedDoc } from '../lib/firestoreRepo.ts';
import { sanitizeExternalUrl } from '../lib/validation.ts';
import type { CompanyResearchReport } from '../types/career.ts';

export function ResearchPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { jobs, researchReports } = useWorkspace();
  const { execution, isRunning: loading, runWorkflow, retry, dismiss } = useAgentExecution();

  const [companyName, setCompanyName] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [selectedJobId, setSelectedJobId] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeReport =
    researchReports.find((r) => r.id === activeId) || researchReports[0] || null;

  const handleSelectJob = (jobId: string) => {
    setSelectedJobId(jobId);
    const job = jobs.find((j) => j.id === jobId);
    if (job) {
      setCompanyName(job.companyName);
      setTargetRole(job.jobTitle);
    }
  };

  const handleRunResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !companyName.trim() || !targetRole.trim()) return;
    setError(null);
    const trimmedCompany = companyName.trim();
    const trimmedRole = targetRole.trim();
    try {
      const linkedJob = jobs.find((j) => j.id === selectedJobId);
      await runWorkflow<{
        data: Omit<CompanyResearchReport, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
      }>({
        workflowName: 'Hiring Research Agent (Google Search Grounded)',
        inputSummary: `${trimmedCompany} · Role: ${trimmedRole}`,
        endpoint: '/api/agents/company-research',
        body: {
          companyName: trimmedCompany,
          targetRole: trimmedRole,
          jobDescription: linkedJob?.rawText,
        },
        initialSteps: [
          { id: 'search', label: `Query live web sources for ${trimmedCompany}` },
          { id: 'synthesize', label: 'Separate verified public facts from AI analysis' },
          { id: 'persist', label: 'Save verified output to workspace database' },
        ],
        onPersist: async (res) => {
          const id = await createCompanyResearch(user.uid, {
            ...res.data,
            jobId: selectedJobId || undefined,
          });
          setActiveId(id);
          return `${res.data.sources.length} cited sources saved for ${trimmedCompany}`;
        },
      });
      showToast(`Company research report saved for ${trimmedCompany}.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Company research failed.';
      setError(msg);
      showToast(msg, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Hiring Research Agent
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Retrieves live web sources with URLs and timestamps, separating verified public facts from preparation analysis.
        </p>

        <form onSubmit={handleRunResearch} className="mt-4 space-y-4">
          {jobs.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Prefill from Analyzed Job (Optional)
              </label>
              <select
                value={selectedJobId}
                onChange={(e) => handleSelectJob(e.target.value)}
                className="w-full sm:w-96 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">Custom company &amp; role...</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.companyName} — {j.jobTitle}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Company Name *</label>
              <input
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. Razorpay, Stripe, Atlassian"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Role *</label>
              <input
                type="text"
                required
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g. Backend Developer Intern"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-500 disabled:opacity-60 cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>{loading ? 'Searching & Verifying Sources...' : 'Run Grounded Research'}</span>
            </button>
          </div>
        </form>
      </div>

      <AgentExecutionPanel execution={execution} onRetry={retry} onDismiss={dismiss} />

      {researchReports.length > 0 && activeReport ? (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 px-1">
              Research History ({researchReports.length})
            </h3>
            {researchReports.map((rep) => (
              <div
                key={rep.id}
                className={`p-3.5 rounded-xl border flex items-start justify-between gap-2 ${
                  activeReport.id === rep.id ? 'bg-white border-blue-600' : 'bg-white border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveId(rep.id)}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-sm font-semibold text-slate-900 truncate">{rep.companyName}</p>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    {rep.targetRole} · {rep.sources?.length || 0} sources
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => user && void deleteOwnedDoc(user.uid, 'research', rep.id)}
                  className="p-1 text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="font-display text-xl font-bold text-slate-900">
                {activeReport.companyName}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeReport.industry || 'Industry'} · Role Focus: {activeReport.targetRole}
              </p>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900">Company Overview</h3>
              <p className="mt-1.5 text-sm text-slate-700 leading-relaxed">{activeReport.overview}</p>
            </div>

            <div className="grid sm:grid-cols-2 gap-5 text-xs">
              <div>
                <h4 className="font-semibold text-slate-900 mb-1.5">Products &amp; Services</h4>
                <ul className="list-disc pl-4 space-y-1 text-slate-600">
                  {activeReport.productsAndServices.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="font-semibold text-slate-900 mb-1.5">Evidenced Technology Context</h4>
                {activeReport.technologyContext.length > 0 ? (
                  <ul className="list-disc pl-4 space-y-1 text-slate-600">
                    {activeReport.technologyContext.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-slate-500">No verified public engineering stack found.</p>
                )}
              </div>
            </div>

            {activeReport.recentDevelopments.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-1.5">Recent Developments</h3>
                <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600">
                  {activeReport.recentDevelopments.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <h4 className="font-semibold text-slate-900">Verified Public Facts</h4>
                <ul className="mt-2 list-disc pl-4 space-y-1 text-slate-700">
                  {activeReport.factsVsAnalysis.verifiedFacts.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </div>
              <div className="p-4 bg-blue-50/60 border border-blue-200 rounded-lg">
                <h4 className="font-semibold text-slate-900">AI Preparation Analysis</h4>
                <ul className="mt-2 list-disc pl-4 space-y-1 text-slate-700">
                  {activeReport.factsVsAnalysis.aiAnalysis.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
            </div>

            {activeReport.unavailableInfoNotes.length > 0 && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                <p className="font-semibold">Unavailable / Unverified Information</p>
                <ul className="mt-1 list-disc pl-4 space-y-1">
                  {activeReport.unavailableInfoNotes.map((note, i) => (
                    <li key={i}>{note}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Preserved Sources */}
            <div className="pt-4 border-t border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Retrieved Sources ({activeReport.sources.length})
              </h3>
              {activeReport.sources.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {activeReport.sources.map((src, i) => {
                    const safeUrl = sanitizeExternalUrl(src.url);
                    return (
                      <div key={i} className="py-2 flex items-center justify-between gap-4 text-xs">
                        <div className="min-w-0">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-medium text-blue-700 hover:underline inline-flex items-center gap-1 truncate max-w-full"
                            >
                              <span className="truncate">{src.title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ) : (
                            <span className="text-slate-700">{src.title}</span>
                          )}
                          <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                            {src.domain} · Retrieved {new Date(src.retrievedAt).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No external citations returned for this query.</p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Globe className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="mt-2 text-sm text-slate-600">
            No company research available yet. Research your target company.
          </p>
        </div>
      )}
    </div>
  );
}
