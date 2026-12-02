import React, { useEffect, useState } from 'react';
import { CheckSquare, Download, Save, ShieldCheck, Sparkles, Square, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { AgentExecutionPanel } from '../components/AgentExecutionPanel.tsx';
import { useAgentExecution } from '../lib/agentExecution.ts';
import {
  createBattlecard,
  deleteOwnedDoc,
  updateBattlecard,
} from '../lib/firestoreRepo.ts';
import { exportBattlecardToPdf } from '../lib/pdfExport.ts';
import type { Battlecard } from '../types/career.ts';

export function BattlecardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { profile, jobs, researchReports, battlecards } = useWorkspace();
  const { execution, isRunning: generating, runWorkflow, retry, dismiss } = useAgentExecution();

  const [selectedJobId, setSelectedJobId] = useState(jobs[0]?.id || '');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const activeCard = battlecards.find((b) => b.id === activeId) || battlecards[0] || null;

  const [overviewEdit, setOverviewEdit] = useState('');
  const [questionsToAskEdit, setQuestionsToAskEdit] = useState('');

  useEffect(() => {
    if (activeCard) {
      setOverviewEdit(activeCard.companyOverview);
      setQuestionsToAskEdit(activeCard.questionsToAsk.join('\n'));
    }
  }, [activeCard]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!profile) {
      setError('Complete your candidate profile first.');
      return;
    }
    const job = jobs.find((j) => j.id === selectedJobId) || jobs[0];
    if (!job) {
      setError('Analyze a target job first.');
      return;
    }

    setError(null);
    setNotice(null);
    try {
      const research = researchReports.find((r) => r.jobId === job.id || r.companyName === job.companyName) || null;

      await runWorkflow<{
        data: Omit<Battlecard, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
      }>({
        workflowName: 'Interview Battlecard Generator Agent',
        inputSummary: `${job.companyName} · ${job.jobTitle}`,
        endpoint: '/api/agents/battlecard',
        body: {
          profile,
          job,
          research,
        },
        initialSteps: [
          { id: 'compile', label: 'Synthesize job, research & project talking points' },
          { id: 'persist', label: 'Save verified output to workspace database' },
        ],
        onPersist: async (res) => {
          const id = await createBattlecard(user.uid, res.data);
          setActiveId(id);
          return `Generated battlecard with ${res.data.relevantProjects.length} project talking points`;
        },
      });
      showToast(`Interview battlecard generated for ${job.companyName}.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate battlecard.';
      setError(msg);
      showToast(msg, 'error');
    }
  };

  const handleSaveEdits = async () => {
    if (!user || !activeCard) return;
    setSaving(true);
    setError(null);
    try {
      await updateBattlecard(user.uid, activeCard.id, {
        companyOverview: overviewEdit,
        questionsToAsk: questionsToAskEdit.split('\n').map((s) => s.trim()).filter(Boolean),
      });
      setNotice('Battlecard edits saved.');
      showToast('Battlecard edits saved.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update battlecard.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleChecklist = async (index: number) => {
    if (!user || !activeCard) return;
    const next = activeCard.checklist.map((item, idx) =>
      idx === index ? { ...item, completed: !item.completed } : item
    );
    await updateBattlecard(user.uid, activeCard.id, { checklist: next });
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Interview-Day Battlecard Generator
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Synthesizes company context, matching skills, project talking points, key topics, and an interactive final checklist into a compact PDF sheet.
        </p>

        <form onSubmit={handleGenerate} className="mt-4 flex flex-col sm:flex-row sm:items-end gap-4">
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">Target Job Posting</label>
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
            <span>{generating ? 'Synthesizing...' : 'Generate Battlecard'}</span>
          </button>
        </form>

        {error && <p className="mt-3 text-xs text-red-600">{error}</p>}
        {notice && <p className="mt-3 text-xs text-emerald-700">{notice}</p>}
      </div>

      <AgentExecutionPanel execution={execution} onRetry={retry} onDismiss={dismiss} />

      {battlecards.length > 0 && activeCard ? (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 px-1">
              Saved Battlecards ({battlecards.length})
            </h3>
            {battlecards.map((bc) => (
              <div
                key={bc.id}
                className={`p-3.5 rounded-xl border flex items-start justify-between gap-2 ${
                  activeCard.id === bc.id ? 'bg-white border-blue-600' : 'bg-white border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveId(bc.id)}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-sm font-semibold text-slate-900 truncate">{bc.companyName}</p>
                  <p className="text-xs text-slate-500 truncate mt-0.5">{bc.jobTitle}</p>
                </button>
                <button
                  type="button"
                  onClick={() => user && void deleteOwnedDoc(user.uid, 'battlecards', bc.id)}
                  className="p-1 text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="bg-[#0B1220] text-white rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold">{activeCard.companyName}</h2>
                <p className="text-xs text-blue-300 mt-0.5">{activeCard.jobTitle} · Interview Battlecard</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveEdits}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-800 text-white rounded-lg hover:bg-slate-700 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save Edits
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportBattlecardToPdf({
                      ...activeCard,
                      companyOverview: overviewEdit,
                      questionsToAsk: questionsToAskEdit.split('\n').map((s) => s.trim()).filter(Boolean),
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-500 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export PDF
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Company Overview (Editable)
              </label>
              <textarea
                rows={3}
                value={overviewEdit}
                onChange={(e) => setOverviewEdit(e.target.value)}
                className="w-full p-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="font-semibold text-slate-900">Required Role Skills</p>
                <p className="mt-1.5 text-slate-700">{activeCard.requiredSkills.join(' · ') || 'None'}</p>
              </div>
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg">
                <p className="font-semibold text-emerald-900">Your Matching Skills</p>
                <p className="mt-1.5 text-emerald-800">{activeCard.matchingSkills.join(' · ') || 'Review job match'}</p>
              </div>
            </div>

            {activeCard.relevantProjects.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-900">Relevant Project Talking Points</h3>
                {activeCard.relevantProjects.map((rp, i) => (
                  <div key={i} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                    <span className="font-semibold text-slate-900">{rp.name}: </span>
                    <span className="text-slate-700">{rp.talkingPoint}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-5 text-xs">
              <div>
                <h3 className="font-semibold text-slate-900 mb-1.5">Key Technical Topics</h3>
                <ul className="list-disc pl-4 space-y-1 text-slate-700">
                  {activeCard.technicalTopics.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 mb-1.5">Likely Interview Questions</h3>
                <ul className="list-disc pl-4 space-y-1 text-slate-700">
                  {activeCard.likelyQuestions.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-5 text-xs">
              <div>
                <h3 className="font-semibold text-slate-900 mb-1.5">HR Preparation</h3>
                <ul className="list-disc pl-4 space-y-1 text-slate-700">
                  {activeCard.hrPrep.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 mb-1.5">Company Preparation</h3>
                <ul className="list-disc pl-4 space-y-1 text-slate-700">
                  {activeCard.companyPrep.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Questions to Ask the Interviewer (one per line, editable)
              </label>
              <textarea
                rows={3}
                value={questionsToAskEdit}
                onChange={(e) => setQuestionsToAskEdit(e.target.value)}
                className="w-full p-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-900 mb-2">Final Interview-Day Checklist</h3>
              <div className="space-y-1.5">
                {activeCard.checklist.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => void handleToggleChecklist(idx)}
                    className="w-full flex items-center gap-2.5 text-left text-xs py-1 text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    {item.completed ? (
                      <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span className={item.completed ? 'line-through text-slate-400' : ''}>
                      {item.item}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <ShieldCheck className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="mt-2 text-sm text-slate-600">
            Generate an interview-day battlecard from any analyzed job posting.
          </p>
        </div>
      )}
    </div>
  );
}
