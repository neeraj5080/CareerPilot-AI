import React, { useEffect, useState } from 'react';
import { MessageSquare, Plus, Send, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { AgentExecutionPanel } from '../components/AgentExecutionPanel.tsx';
import { useAgentExecution } from '../lib/agentExecution.ts';
import {
  addMentorMessage,
  createMentorThread,
  createPreparationTask,
  deleteOwnedDoc,
  subscribeMentorMessages,
} from '../lib/firestoreRepo.ts';
import type { MentorMessage, MentorStructuredAdvice } from '../types/career.ts';

const QUICK_PROMPTS = [
  'What should I prioritize this week based on my latest job analysis?',
  'Which required job skills am I missing and how can I build proof for them?',
  'How should I explain my best project in an interview?',
  'How can I improve my resume for my target backend role?',
];

export function MentorPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const {
    profile,
    jobs,
    researchReports,
    resumes,
    interviews,
    mentorThreads,
  } = useWorkspace();
  const { execution, isRunning: sending, runWorkflow, retry, dismiss } = useAgentExecution();

  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MentorMessage[]>([]);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [taskNotice, setTaskNotice] = useState<string | null>(null);

  const effectiveThreadId = activeThreadId || mentorThreads[0]?.id || null;

  useEffect(() => {
    if (!user || !effectiveThreadId) {
      setMessages([]);
      return;
    }
    const unsub = subscribeMentorMessages(user.uid, effectiveThreadId, setMessages, (msg) =>
      setError(msg)
    );
    return unsub;
  }, [user, effectiveThreadId]);

  const handleNewThread = async () => {
    if (!user) return;
    const id = await createMentorThread(user.uid, `Career Guidance · ${new Date().toLocaleDateString()}`);
    setActiveThreadId(id);
  };

  const handleSend = async (e?: React.FormEvent, customQuestion?: string) => {
    e?.preventDefault();
    if (!user) return;
    const question = (customQuestion ?? input).trim();
    if (!question) return;

    setError(null);
    setTaskNotice(null);

    try {
      let threadId = effectiveThreadId;
      if (!threadId) {
        threadId = await createMentorThread(user.uid, question.slice(0, 80));
        setActiveThreadId(threadId);
      }

      if (!customQuestion) setInput('');
      await addMentorMessage(user.uid, threadId, 'user', question);

      // Build scoped context summary rather than sending raw full DB
      const scopedContext = {
        profile,
        recentJobs: jobs.slice(0, 3).map((j) => ({
          companyName: j.companyName,
          jobTitle: j.jobTitle,
          mandatorySkills: j.mandatorySkills,
          missingSkills: j.comparison.missingSkills,
        })),
        recentResearch: researchReports.slice(0, 2).map((r) => ({
          companyName: r.companyName,
          targetRole: r.targetRole,
          industry: r.industry,
        })),
        recentResumes: resumes.slice(0, 3).map((r) => ({
          title: r.title,
          status: r.status,
          targetRole: r.targetRole,
        })),
        recentInterviews: interviews.slice(0, 3).map((i) => ({
          companyName: i.companyName,
          jobTitle: i.jobTitle,
          answeredCount: i.answers.length,
        })),
      };

      const resolvedThreadId = threadId;
      await runWorkflow<{
        data: { reply: string; structuredAdvice: MentorStructuredAdvice };
      }>({
        workflowName: 'AI Career Mentor Agent',
        inputSummary: question.slice(0, 90),
        endpoint: '/api/agents/mentor',
        body: {
          question,
          history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          scopedContext,
        },
        initialSteps: [
          { id: 'scope', label: 'Inspect candidate records & preparation context' },
          { id: 'mentor', label: 'Generate grounded facts, inferences & action plan' },
          { id: 'persist', label: 'Save verified output to workspace database' },
        ],
        onPersist: async (res) => {
          await addMentorMessage(
            user.uid,
            resolvedThreadId,
            'mentor',
            res.data.reply,
            res.data.structuredAdvice
          );
          return `${res.data.structuredAdvice.factsReferenced.length} facts cited · ${res.data.structuredAdvice.nextActions.length} next actions`;
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Career mentor request failed.';
      setError(msg);
      showToast(msg, 'error');
    }
  };

  const handleAddActionTask = async (actionTitle: string) => {
    if (!user) return;
    await createPreparationTask(user.uid, {
      title: actionTitle.slice(0, 240),
      category: 'job_prep',
      status: 'pending',
    });
    setTaskNotice(`Saved "${actionTitle}" to Preparation Tasks.`);
    showToast('Action item added to Preparation Tasks.', 'success');
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6 min-h-[600px]">
      {/* Thread Sidebar */}
      <div className="lg:col-span-4 space-y-3">
        <button
          type="button"
          onClick={handleNewThread}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> New Mentor Conversation
        </button>

        <div className="space-y-2">
          {mentorThreads.map((t) => (
            <div
              key={t.id}
              className={`p-3.5 rounded-xl border flex items-start justify-between gap-2 ${
                effectiveThreadId === t.id ? 'bg-white border-blue-600' : 'bg-white border-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={() => setActiveThreadId(t.id)}
                className="text-left min-w-0 flex-1 cursor-pointer"
              >
                <p className="text-sm font-semibold text-slate-900 truncate">{t.title}</p>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {t.lastMessagePreview || 'Empty thread'}
                </p>
              </button>
              <button
                type="button"
                onClick={() => user && void deleteOwnedDoc(user.uid, 'mentorThreads', t.id)}
                className="p-1 text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Main Conversation Area */}
      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            AI Career Mentor
          </h2>
          <p className="text-xs text-slate-500">
            Retrieves your saved profile, projects, job analyses, company research, and interview progress—separating facts from recommendations.
          </p>
        </div>

        {execution && execution.status !== 'idle' && (
          <div className="p-4 border-b border-slate-100 bg-slate-50">
            <AgentExecutionPanel execution={execution} onRetry={retry} onDismiss={dismiss} />
          </div>
        )}

        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[520px]">
          {messages.length === 0 ? (
            <div className="py-8 space-y-4">
              <div className="text-center">
                <MessageSquare className="w-7 h-7 text-slate-400 mx-auto" />
                <p className="mt-2 text-sm text-slate-600">
                  Ask a question grounded in your preparation workspace
                </p>
              </div>
              <div className="grid sm:grid-cols-2 gap-2.5 max-w-xl mx-auto">
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    disabled={sending}
                    onClick={() => void handleSend(undefined, qp)}
                    className="p-3 text-left text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    {qp}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`p-4 rounded-xl text-sm ${
                  m.role === 'user'
                    ? 'bg-slate-900 text-white ml-8'
                    : 'bg-slate-50 border border-slate-200 text-slate-800 mr-4'
                }`}
              >
                <p className="text-[11px] font-semibold opacity-70 mb-1">
                  {m.role === 'user' ? 'You' : 'Career Mentor'}
                </p>
                <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>

                {m.structuredAdvice && (
                  <div className="mt-4 pt-3 border-t border-slate-200 space-y-3 text-xs">
                    {m.structuredAdvice.factsReferenced.length > 0 && (
                      <div>
                        <p className="font-semibold text-slate-900">Facts Referenced from Your Profile</p>
                        <ul className="mt-1 list-disc pl-4 space-y-0.5 text-slate-600">
                          {m.structuredAdvice.factsReferenced.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {m.structuredAdvice.inferences.length > 0 && (
                      <div>
                        <p className="font-semibold text-slate-900">Diagnostic Inferences</p>
                        <ul className="mt-1 list-disc pl-4 space-y-0.5 text-slate-600">
                          {m.structuredAdvice.inferences.map((inf, i) => (
                            <li key={i}>{inf}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {m.structuredAdvice.nextActions.length > 0 && (
                      <div>
                        <p className="font-semibold text-slate-900 mb-1.5">Suggested Next Tasks</p>
                        <div className="flex flex-wrap gap-2">
                          {m.structuredAdvice.nextActions.map((act, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => void handleAddActionTask(act)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-200 text-slate-800 rounded-md hover:bg-slate-100 cursor-pointer"
                            >
                              <Plus className="w-3 h-3 text-blue-700" /> {act}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {error && <p className="px-5 py-2 text-xs text-red-600">{error}</p>}
        {taskNotice && <p className="px-5 py-2 text-xs text-emerald-700">{taskNotice}</p>}

        <form onSubmit={(e) => void handleSend(e)} className="p-4 border-t border-slate-200 flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about target roles, missing job requirements, projects, or study plans..."
            className="flex-1 px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-500 disabled:opacity-60 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{sending ? 'Thinking...' : 'Ask'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
