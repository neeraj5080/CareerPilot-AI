import React, { useState } from 'react';
import { ArrowRight, Briefcase, Globe, Link2, Sparkles, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { AgentExecutionPanel } from '../components/AgentExecutionPanel.tsx';
import { useAgentExecution } from '../lib/agentExecution.ts';
import { readFileAsBase64 } from '../lib/apiClient.ts';
import { createJobAnalysis, deleteOwnedDoc } from '../lib/firestoreRepo.ts';
import type { JobAnalysis } from '../types/career.ts';

export function JobsPage({
  selectedJobId,
  navigate,
}: {
  selectedJobId?: string;
  navigate: (path: string) => void;
}) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { profile, jobs } = useWorkspace();
  const { execution, isRunning: analyzing, runWorkflow, retry, dismiss } = useAgentExecution();

  const [inputMode, setInputMode] = useState<'paste' | 'upload' | 'url'>('paste');
  const [rawText, setRawText] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeJob = selectedJobId ? jobs.find((j) => j.id === selectedJobId) || jobs[0] : jobs[0];

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);

    try {
      const payload: Record<string, unknown> = {
        sourceType: inputMode,
        profile,
      };
      let inputSummary = '';

      if (inputMode === 'paste') {
        if (rawText.trim().length < 40) {
          throw new Error('Please paste at least 40 characters of the job description.');
        }
        payload.rawText = rawText.trim();
        inputSummary = `Pasted job posting (${rawText.trim().length} characters)`;
      } else if (inputMode === 'url') {
        if (!sourceUrl.trim()) {
          throw new Error('Please enter a job posting URL.');
        }
        payload.sourceUrl = sourceUrl.trim();
        inputSummary = `URL: ${sourceUrl.trim()}`;
      } else if (inputMode === 'upload') {
        if (!selectedFile) {
          throw new Error('Please choose a PDF, DOCX, TXT, or MD file.');
        }
        payload.fileName = selectedFile.name;
        payload.mimeType = selectedFile.type;
        payload.base64Data = await readFileAsBase64(selectedFile);
        inputSummary = `Uploaded document: ${selectedFile.name}`;
      }

      const initialSteps = [
        ...(inputMode !== 'paste'
          ? [{ id: 'ingest', label: inputMode === 'url' ? 'Fetch & sanitize public job posting URL' : 'Parse uploaded job document' }]
          : []),
        { id: 'extract', label: 'Extract structured job requirements via AI' },
        { id: 'baseline', label: 'Compare job requirements against candidate evidence' },
        { id: 'persist', label: 'Save verified output to workspace database' },
      ];

      await runWorkflow<{
        data: Omit<JobAnalysis, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
        rawText: string;
        sourceUrl: string;
      }>({
        workflowName: 'Job Description Analyzer Agent',
        inputSummary,
        endpoint: '/api/agents/analyze-job',
        body: payload,
        initialSteps,
        onPersist: async (res) => {
          const newId = await createJobAnalysis(user.uid, {
            ...res.data,
            sourceType: inputMode,
            sourceUrl: res.sourceUrl || sourceUrl,
            rawText: res.rawText,
          });
          setRawText('');
          setSourceUrl('');
          setSelectedFile(null);
          navigate(`/jobs/${newId}`);
          return `${res.data.jobTitle} at ${res.data.companyName} saved`;
        },
      });
      showToast('Job description analyzed and saved.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to analyze job description.';
      setError(msg);
      showToast(msg, 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Input Form */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Analyze Target Job Description
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Extract structured requirements and compare honestly against your candidate profile
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {(['paste', 'upload', 'url'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setInputMode(mode)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors capitalize cursor-pointer whitespace-nowrap ${
                  inputMode === mode ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode === 'url' ? 'Job URL' : mode === 'upload' ? 'Document' : 'Paste Text'}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleAnalyze} className="space-y-4">
          {inputMode === 'paste' && (
            <div className="space-y-2">
              <textarea
                rows={7}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Paste the complete job posting text here..."
                className="w-full p-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}

          {inputMode === 'upload' && (
            <div className="border border-dashed border-slate-300 rounded-lg p-6 text-center">
              <Upload className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="mt-2 text-xs text-slate-600">
                {selectedFile ? `Selected: ${selectedFile.name}` : 'Upload PDF, DOCX, TXT, or Markdown job posting'}
              </p>
              <label className="mt-3 inline-block px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer">
                Choose File
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="sr-only"
                />
              </label>
            </div>
          )}

          {inputMode === 'url' && (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Public Job Posting URL (https://)
              </label>
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://company.com/careers/backend-intern"
                  className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                Note: Some JavaScript-heavy job boards block automated fetching; if blocked, paste the posting text directly.
              </p>
            </div>
          )}

          {error && (
            <div role="alert" className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={analyzing}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-500 disabled:opacity-60 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{analyzing ? 'Analyzing Requirements...' : 'Analyze Job Description'}</span>
            </button>
          </div>
        </form>
      </div>

      <AgentExecutionPanel execution={execution} onRetry={retry} onDismiss={dismiss} />

      {/* Saved Job Selector + Detailed View */}
      {jobs.length > 0 ? (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 px-1">
              Saved Job Analyses ({jobs.length})
            </h3>
            <div className="space-y-2">
              {jobs.map((job) => {
                const active = activeJob?.id === job.id;
                return (
                  <div
                    key={job.id}
                    className={`p-3.5 rounded-xl border transition-colors flex items-start justify-between gap-2 ${
                      active ? 'bg-white border-blue-600' : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/jobs/${job.id}`)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <p className="text-sm font-semibold text-slate-900 truncate">{job.jobTitle}</p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {job.companyName} · {job.location || 'Unspecified'}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        user &&
                        void deleteOwnedDoc(user.uid, 'jobs', job.id).then(() =>
                          showToast('Job analysis deleted.', 'info')
                        )
                      }
                      className="p-1 text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer"
                      aria-label="Delete job analysis"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {activeJob && (
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    {activeJob.jobTitle}
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {activeJob.companyName} · {activeJob.location}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('/research')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5" /> Research Company
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/resume')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Tailor Resume
                  </button>
                </div>
              </div>

              {/* 5 Structured Requirement Categories */}
              <div className="grid sm:grid-cols-2 gap-5">
                <ListSection title="1. Mandatory Skills" items={activeJob.mandatorySkills} />
                <ListSection title="2. Preferred Skills" items={activeJob.preferredSkills} />
                <ListSection title="3. Technical Responsibilities" items={activeJob.responsibilities} />
                <div className="space-y-4">
                  <ListSection title="4. Experience Requirements" items={activeJob.experienceRequirements} />
                  <ListSection title="5. Education Requirements" items={activeJob.educationRequirements} />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900">Important Keywords</h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  {activeJob.importantKeywords.join(' · ') || 'None extracted'}
                </p>
              </div>

              {/* Honest Profile Comparison */}
              <div className="pt-4 border-t border-slate-100 space-y-4">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Candidate Evidence Comparison
                </h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {activeJob.comparison.honestAssessment}
                </p>

                <div className="grid sm:grid-cols-3 gap-4 text-xs">
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg">
                    <p className="font-semibold text-emerald-900">Demonstrated in Projects</p>
                    <p className="mt-1.5 text-emerald-800">
                      {activeJob.comparison.matchingSkills.join(', ') || 'None proven yet'}
                    </p>
                  </div>
                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg">
                    <p className="font-semibold text-amber-900">Listed (Needs Evidence)</p>
                    <p className="mt-1.5 text-amber-800">
                      {activeJob.comparison.skillsNeedingEvidence.join(', ') || 'None'}
                    </p>
                  </div>
                  <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg">
                    <p className="font-semibold text-rose-900">Missing from Profile</p>
                    <p className="mt-1.5 text-rose-800">
                      {activeJob.comparison.missingSkills.join(', ') || 'None'}
                    </p>
                  </div>
                </div>

                {activeJob.comparison.relevantProjects.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-slate-700 mb-2">Relevant Candidate Projects</p>
                    <div className="space-y-2">
                      {activeJob.comparison.relevantProjects.map((rp) => (
                        <div key={rp.name} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                          <span className="font-semibold text-slate-900">{rp.name}:</span>{' '}
                          <span className="text-slate-600">{rp.relevanceReason}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => navigate('/interview')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    Proceed to Interview Preparation <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Briefcase className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="mt-2 text-sm text-slate-600">
            No jobs analyzed yet. Analyze your first job description.
          </p>
        </div>
      )}
    </div>
  );
}

function ListSection({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="text-xs font-semibold text-slate-800 mb-2">{title}</h3>
      {items && items.length > 0 ? (
        <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
          {items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-slate-400">Not explicitly specified in posting</p>
      )}
    </div>
  );
}
