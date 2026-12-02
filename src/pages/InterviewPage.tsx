import React, { useState } from 'react';
import { CheckCircle2, Compass, Send, Sparkles, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { AgentExecutionPanel } from '../components/AgentExecutionPanel.tsx';
import { useAgentExecution } from '../lib/agentExecution.ts';
import {
  createInterviewSession,
  deleteOwnedDoc,
  updateInterviewSession,
} from '../lib/firestoreRepo.ts';
import type {
  AnswerEvaluation,
  InterviewAnswerRecord,
  InterviewQuestion,
  InterviewQuestionCategory,
} from '../types/career.ts';

export function InterviewPage({
  selectedSessionId,
  navigate,
}: {
  selectedSessionId?: string;
  navigate: (path: string) => void;
}) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { profile, jobs, researchReports, interviews } = useWorkspace();
  const { execution, isRunning: generating, runWorkflow, retry, dismiss } = useAgentExecution();

  const [selectedJobId, setSelectedJobId] = useState(jobs[0]?.id || '');
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | InterviewQuestionCategory>('all');
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const activeSession = selectedSessionId
    ? interviews.find((s) => s.id === selectedSessionId) || interviews[0]
    : interviews[0];

  const handleGenerateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!profile) {
      setError('Complete your candidate profile first.');
      return;
    }
    const job = jobs.find((j) => j.id === selectedJobId) || jobs[0];
    if (!job) {
      setError('Analyze a target job description first.');
      return;
    }

    setError(null);
    try {
      const research = researchReports.find((r) => r.jobId === job.id || r.companyName === job.companyName) || null;

      await runWorkflow<{ data: { questions: InterviewQuestion[] } }>({
        workflowName: 'Interview Question Generator Agent',
        inputSummary: `${job.jobTitle} at ${job.companyName}`,
        endpoint: '/api/agents/interview-generate',
        body: { profile, job, research },
        initialSteps: [
          { id: 'generate', label: 'Generate 5-category role & project questions via AI' },
          { id: 'persist', label: 'Save verified output to workspace database' },
        ],
        onPersist: async (res) => {
          const id = await createInterviewSession(user.uid, {
            jobId: job.id,
            companyName: job.companyName,
            jobTitle: job.jobTitle,
            status: 'in_progress',
            questions: res.data.questions,
            answers: [],
          });
          navigate(`/interview/${id}`);
          return `${res.data.questions.length} practice questions ready`;
        },
      });
      showToast('Interview practice session created.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create interview session.';
      setError(msg);
      showToast(msg, 'error');
    }
  };

  const handleEvaluateAnswer = async (question: InterviewQuestion) => {
    if (!user || !activeSession) return;
    const existingRecord = activeSession.answers.find((a) => a.questionId === question.id);
    const text = (draftAnswers[question.id] ?? existingRecord?.answerText ?? '').trim();
    if (text.length < 15) {
      setError('Write at least a couple of sentences before submitting for evaluation.');
      return;
    }

    setEvaluatingId(question.id);
    setError(null);
    try {
      const linkedJob = jobs.find((j) => j.id === activeSession.jobId) || null;
      await runWorkflow<{ data: AnswerEvaluation }>({
        workflowName: 'Interview Answer Rubric Evaluator',
        inputSummary: `${question.category.toUpperCase()}: ${question.question.slice(0, 75)}`,
        endpoint: '/api/agents/interview-evaluate',
        body: {
          question,
          answerText: text,
          job: linkedJob,
          profile,
        },
        initialSteps: [
          { id: 'evaluate', label: 'Score answer across 1-5 multi-criteria rubric' },
          { id: 'persist', label: 'Save verified output to workspace database' },
        ],
        onPersist: async (res) => {
          const nextAnswers: InterviewAnswerRecord[] = [
            ...activeSession.answers.filter((a) => a.questionId !== question.id),
            {
              questionId: question.id,
              answerText: text,
              evaluation: res.data,
            },
          ];
          await updateInterviewSession(user.uid, activeSession.id, {
            answers: nextAnswers,
          });
          return `Rubric Band: ${res.data.overallBand}`;
        },
      });
      showToast('Answer evaluated and feedback saved.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Evaluation failed.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setEvaluatingId(null);
    }
  };

  const handleCompleteSession = async () => {
    if (!user || !activeSession) return;
    await updateInterviewSession(user.uid, activeSession.id, {
      answers: activeSession.answers,
      status: 'completed',
    });
    showToast('Interview session marked completed.', 'success');
  };

  const filteredQuestions = activeSession
    ? activeSession.questions.filter((q) => categoryFilter === 'all' || q.category === categoryFilter)
    : [];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Interview Coach Agent
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Generates Technical, Project, HR, Company, and STAR Behavioral questions and evaluates practice answers against explicit rubric criteria.
        </p>

        <form onSubmit={handleGenerateSession} className="mt-4 flex flex-col sm:flex-row sm:items-end gap-4">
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
            <span>{generating ? 'Preparing Questions...' : 'Start Practice Session'}</span>
          </button>
        </form>

        {error && (
          <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {error}
          </div>
        )}
      </div>

      <AgentExecutionPanel execution={execution} onRetry={retry} onDismiss={dismiss} />

      {interviews.length > 0 && activeSession ? (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 px-1">
              Practice Sessions ({interviews.length})
            </h3>
            {interviews.map((sess) => (
              <div
                key={sess.id}
                className={`p-3.5 rounded-xl border flex items-start justify-between gap-2 ${
                  activeSession.id === sess.id ? 'bg-white border-blue-600' : 'bg-white border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => navigate(`/interview/${sess.id}`)}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-sm font-semibold text-slate-900 truncate">{sess.jobTitle}</p>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                    {sess.companyName} · {sess.answers.length}/{sess.questions.length} answered
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => user && void deleteOwnedDoc(user.uid, 'interviews', sess.id)}
                  className="p-1 text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="lg:col-span-8 space-y-4">
            {/* Session Header + Category Filter */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {activeSession.jobTitle} — {activeSession.companyName}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {activeSession.answers.length} of {activeSession.questions.length} evaluated ·{' '}
                  {activeSession.status === 'completed' ? 'Completed' : 'In Progress'}
                </p>
              </div>
              {activeSession.status !== 'completed' && (
                <button
                  type="button"
                  onClick={handleCompleteSession}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 shrink-0 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Mark Session Complete
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-lg">
              {(['all', 'technical', 'project', 'hr', 'company', 'behavioral'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize cursor-pointer whitespace-nowrap ${
                    categoryFilter === cat ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat === 'all' ? 'All Categories' : cat === 'hr' ? 'HR' : cat}
                </button>
              ))}
            </div>

            {/* Question Cards */}
            <div className="space-y-4">
              {filteredQuestions.map((q) => {
                const saved = activeSession.answers.find((a) => a.questionId === q.id);
                const answerVal = draftAnswers[q.id] ?? saved?.answerText ?? '';
                const isEvaluating = evaluatingId === q.id;

                return (
                  <div key={q.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-blue-700 uppercase tracking-wide">
                        {q.category === 'hr' ? 'HR' : q.category}
                        {q.targetSkill ? ` · ${q.targetSkill}` : ''}
                      </span>
                      <span className="font-mono tabular-nums">{q.id.toUpperCase()}</span>
                    </div>

                    <p className="font-display text-base font-semibold text-slate-900">{q.question}</p>
                    <p className="text-xs text-slate-500">Guidance: {q.guidance}</p>

                    <textarea
                      rows={4}
                      disabled={activeSession.status === 'completed'}
                      value={answerVal}
                      onChange={(e) => setDraftAnswers({ ...draftAnswers, [q.id]: e.target.value })}
                      placeholder="Write your practice answer here (use STAR structure for behavioral questions)..."
                      className="w-full p-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                    />

                    {activeSession.status !== 'completed' && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={isEvaluating}
                          onClick={() => void handleEvaluateAnswer(q)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{isEvaluating ? 'Evaluating...' : saved?.evaluation ? 'Re-evaluate Answer' : 'Evaluate Answer'}</span>
                        </button>
                      </div>
                    )}

                    {/* Rubric Feedback */}
                    {saved?.evaluation && (
                      <div className="mt-3 pt-4 border-t border-slate-100 space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            Rubric Assessment: {saved.evaluation.overallBand}
                          </span>
                          <div className="flex flex-wrap gap-3 font-mono text-slate-600 tabular-nums">
                            <span>Tech {saved.evaluation.rubricScores.technicalCorrectness}/5</span>
                            <span>Clarity {saved.evaluation.rubricScores.clarity}/5</span>
                            <span>Relevance {saved.evaluation.rubricScores.relevance}/5</span>
                            <span>Structure {saved.evaluation.rubricScores.structure}/5</span>
                            <span>Complete {saved.evaluation.rubricScores.completeness}/5</span>
                          </div>
                        </div>

                        <p className="text-slate-700 leading-relaxed">{saved.evaluation.criteriaNotes}</p>

                        <div className="grid sm:grid-cols-2 gap-3">
                          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg">
                            <p className="font-semibold text-rose-900">Mistakes / Gaps</p>
                            <ul className="mt-1 list-disc pl-4 space-y-1 text-rose-800">
                              {[...saved.evaluation.mistakes, ...saved.evaluation.missingConcepts].map((m, i) => (
                                <li key={i}>{m}</li>
                              ))}
                              {saved.evaluation.mistakes.length === 0 &&
                                saved.evaluation.missingConcepts.length === 0 && <li>None flagged</li>}
                            </ul>
                          </div>
                          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                            <p className="font-semibold text-slate-900">Likely Follow-Up Questions</p>
                            <ul className="mt-1 list-disc pl-4 space-y-1 text-slate-700">
                              {saved.evaluation.followUpQuestions.map((fq, i) => (
                                <li key={i}>{fq}</li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        <div className="p-3 bg-blue-50/60 border border-blue-200 rounded-lg">
                          <p className="font-semibold text-slate-900">Suggested Improved Framing</p>
                          <p className="mt-1 text-slate-700 leading-relaxed">
                            {saved.evaluation.improvedSuggestion}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Compass className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="mt-2 text-sm text-slate-600">
            No interview sessions yet. Start preparing for your next interview.
          </p>
        </div>
      )}
    </div>
  );
}
