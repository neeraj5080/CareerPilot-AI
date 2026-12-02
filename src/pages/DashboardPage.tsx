import React, { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Briefcase,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  FileText,
  Globe,
  MessageSquare,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { AgentExecutionPanel } from '../components/AgentExecutionPanel.tsx';
import { useAgentExecution } from '../lib/agentExecution.ts';
import { computeDashboardMetrics } from '../lib/validation.ts';
import {
  createCompanyResearch,
  createPreparationTask,
  deleteOwnedDoc,
  updatePreparationTask,
} from '../lib/firestoreRepo.ts';
import type {
  CompanyResearchReport,
  PreparationTask,
} from '../types/career.ts';

export function DashboardPage({ navigate }: { navigate: (path: string) => void }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const {
    profile,
    jobs,
    researchReports,
    resumes,
    interviews,
    battlecards,
    mentorThreads,
    tasks,
    agentRuns,
    loadingData,
  } = useWorkspace();

  const { execution, isRunning, runWorkflow, retry, dismiss } = useAgentExecution();

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskCategory, setNewTaskCategory] = useState<PreparationTask['category']>('job_prep');
  const [taskFilter, setTaskFilter] = useState<'all' | PreparationTask['status']>('all');
  const [taskError, setTaskError] = useState<string | null>(null);
  const [addingTask, setAddingTask] = useState(false);

  const metrics = computeDashboardMetrics({
    profile,
    jobsCount: jobs.length,
    researchCount: researchReports.length,
    resumes,
    interviews,
    battlecardsCount: battlecards.length,
    mentorThreadsCount: mentorThreads.length,
    tasks,
  });

  const completion = metrics.profileCompletion;
  const latestJob = jobs[0] || null;
  const authDisplayName = user?.displayName || user?.email?.split('@')[0] || 'Candidate';

  const filteredTasks = tasks.filter((t) => taskFilter === 'all' || t.status === taskFilter);

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!newTaskTitle.trim()) {
      setTaskError('Enter a short action title first.');
      return;
    }
    setAddingTask(true);
    setTaskError(null);
    try {
      await createPreparationTask(user.uid, {
        title: newTaskTitle.trim(),
        category: newTaskCategory,
        status: 'pending',
      });
      setNewTaskTitle('');
      showToast('Preparation task added.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create task';
      setTaskError(msg);
      showToast(msg, 'error');
    } finally {
      setAddingTask(false);
    }
  };

  const handleCycleTaskStatus = async (task: PreparationTask) => {
    if (!user) return;
    const nextStatus: PreparationTask['status'] =
      task.status === 'pending'
        ? 'in_progress'
        : task.status === 'in_progress'
          ? 'completed'
          : 'pending';
    const normalizedCategory =
      (task.category as string) === 'skill_gap' ? 'job_prep' : task.category;
    try {
      await updatePreparationTask(user.uid, task.id, {
        status: nextStatus,
        ...(normalizedCategory !== task.category ? { category: normalizedCategory } : {}),
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update task.', 'error');
    }
  };

  const handleQuickResearch = async () => {
    if (!user || !latestJob) return;
    try {
      await runWorkflow<{
        data: Omit<CompanyResearchReport, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
      }>({
        workflowName: 'Hiring Research Agent (Web Grounded)',
        inputSummary: `${latestJob.companyName} · ${latestJob.jobTitle}`,
        endpoint: '/api/agents/company-research',
        body: {
          companyName: latestJob.companyName,
          targetRole: latestJob.jobTitle,
          jobDescription: latestJob.rawText,
        },
        initialSteps: [
          { id: 'search', label: `Query live web sources for ${latestJob.companyName}` },
          { id: 'synthesize', label: 'Separate verified public facts from AI analysis' },
          { id: 'persist', label: 'Save verified output to workspace database' },
        ],
        onPersist: async (res) => {
          await createCompanyResearch(user.uid, { ...res.data, jobId: latestJob.id });
          return `Saved research report with ${res.data.sources.length} cited sources`;
        },
      });
      showToast(`Company research saved for ${latestJob.companyName}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Company research workflow failed.', 'error');
    }
  };

  if (loadingData) {
    return (
      <div className="space-y-6" role="status" aria-label="Loading dashboard">
        <div className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="lg:col-span-5 h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* New User Onboarding Banner */}
      {!profile && (
        <div className="bg-[#0B1220] text-white rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <p className="text-xs font-medium text-blue-300">
              Signed in as {authDisplayName} · {user?.email}
            </p>
            <h2 className="font-display text-lg font-semibold">
              Welcome to NextRole AI — start by setting up your candidate profile
            </h2>
            <p className="text-sm text-slate-300 max-w-2xl">
              Step 1: Upload your resume (PDF/DOCX) or add your projects and skills. Step 2: Analyze a target job description. Step 3: Research the company, tailor your resume, and practice interviews grounded in your experience.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="px-4 py-2.5 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-500 transition-colors cursor-pointer whitespace-nowrap"
            >
              Set Up My Profile
            </button>
            <button
              type="button"
              onClick={() => navigate('/jobs')}
              className="px-4 py-2.5 text-sm font-medium bg-slate-800 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              Analyze a Job
            </button>
          </div>
        </div>
      )}

      {/* Live Workflow Execution Panel */}
      <AgentExecutionPanel execution={execution} onRetry={retry} onDismiss={dismiss} />

      {/* Real Activity Overview Row (4 KPI Sections) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">1. Profile Completion</p>
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                {profile ? 'Update' : 'Start'}
              </button>
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {completion.percentage}%
            </p>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 rounded-full transition-all"
                style={{ width: `${completion.percentage}%` }}
              />
            </div>
            <p className="text-xs text-slate-500 tabular-nums">
              {completion.completedSections.length} of 6 required sections complete
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">2. Analyzed Jobs</p>
              <button
                type="button"
                onClick={() => navigate('/jobs')}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Add Job
              </button>
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {metrics.analyzedJobsCount}
            </p>
          </div>
          <p className="mt-3 text-xs text-slate-500 tabular-nums">
            {metrics.companyResearchCount} company reports tracked
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">3. Resume Versions</p>
              <button
                type="button"
                onClick={() => navigate('/resume')}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Tailor
              </button>
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {metrics.resumesTotal}
            </p>
          </div>
          <p className="mt-3 text-xs text-slate-500 tabular-nums">
            {metrics.resumesApproved} approved · {metrics.resumesDraft} awaiting review
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">4. Interview Preparation</p>
              <button
                type="button"
                onClick={() => navigate('/interview')}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Practice
              </button>
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {metrics.interviewsTotal}
            </p>
          </div>
          <p className="mt-3 text-xs text-slate-500 tabular-nums">
            {metrics.questionsAnswered} answers evaluated · {metrics.battlecardsTotal} battlecards
          </p>
        </div>
      </div>

      {/* Main Two-Column Grid */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left Column: Candidate Context & Recent Job Analyses */}
        <div className="lg:col-span-7 space-y-6">
          {/* Candidate Context */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Candidate Context
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Authenticated account: {user?.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
              >
                {profile ? 'Edit Profile' : 'Create Profile'}
              </button>
            </div>

            {profile ? (
              <div className="mt-4 space-y-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {profile.fullName || authDisplayName}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {profile.headline || 'No headline set yet'}
                  </p>
                </div>

                <div className="text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
                  <span>Target Roles: {profile.targetRoles?.join(', ') || 'None specified'}</span>
                  <span aria-hidden="true">·</span>
                  <span>Projects: {profile.projects?.length ?? 0}</span>
                  <span aria-hidden="true">·</span>
                  <span>Experiences: {profile.experiences?.length ?? 0}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Skills Listed:{' '}
                    {(profile.programmingLanguages?.length ?? 0) +
                      (profile.frameworksAndTools?.length ?? 0) +
                      (profile.technicalSkills?.length ?? 0)}
                  </span>
                </div>

                {completion.missingSections.length > 0 && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    Next to complete: {completion.missingSections.join(', ')}
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-4 p-4 bg-slate-50 border border-dashed border-slate-200 rounded-lg space-y-2">
                <p className="text-sm font-medium text-slate-800">
                  No candidate profile saved for {authDisplayName} yet
                </p>
                <p className="text-xs text-slate-600">
                  Every AI workflow (Job Analyzer, Resume Tailor, Interview Coach, Mentor) grounds itself in your saved education, projects, and skills.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/profile')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  Upload Resume or Add Details <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </section>

          {/* Recent Job Analyses */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Recent Job Analyses
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Structured role requirements &amp; evidence comparisons
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/jobs')}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
              >
                Analyze New Job
              </button>
            </div>

            {jobs.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {jobs.slice(0, 5).map((job) => (
                  <div key={job.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{job.jobTitle}</p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                        {job.companyName} · {job.mandatorySkills.length} mandatory ·{' '}
                        {job.comparison.matchingSkills.length} matched ·{' '}
                        {job.comparison.missingSkills.length} missing
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/jobs/${job.id}`)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline shrink-0 cursor-pointer"
                    >
                      View <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-6 px-4 text-center border border-dashed border-slate-200 rounded-lg space-y-2">
                <Briefcase className="w-6 h-6 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-700">
                  No jobs analyzed yet. Analyze your first job description.
                </p>
                <p className="text-xs text-slate-500">
                  Paste a posting, upload a PDF/DOCX, or fetch a public career page URL.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/jobs')}
                  className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  Open Job Analyzer <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Preparation Tasks & Launch AI Agent Workflow */}
        <div className="lg:col-span-5 space-y-6">
          {/* Preparation Tasks */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Preparation Tasks
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {metrics.tasksPending} pending · {metrics.tasksInProgress} in progress · {metrics.tasksCompleted} done
                </p>
              </div>
            </div>

            <form onSubmit={handleAddTask} className="mt-4 flex gap-2">
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Add study or prep action..."
                maxLength={240}
                aria-label="New preparation task title"
                className="flex-1 min-w-0 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <select
                value={newTaskCategory}
                aria-label="Task category"
                onChange={(e) => setNewTaskCategory(e.target.value as PreparationTask['category'])}
                className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="job_prep">Job Prep</option>
                <option value="resume">Resume</option>
                <option value="research">Research</option>
                <option value="interview">Interview</option>
                <option value="profile">Profile</option>
              </select>
              <button
                type="submit"
                disabled={addingTask}
                className="p-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 shrink-0 cursor-pointer"
                aria-label="Add task"
              >
                <Plus className="w-4 h-4" />
              </button>
            </form>

            {taskError && <p className="mt-2 text-xs text-rose-600">{taskError}</p>}

            <div className="mt-3 flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              {(['all', 'pending', 'in_progress', 'completed'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setTaskFilter(status)}
                  className={`flex-1 px-2 py-1 rounded-md font-medium capitalize cursor-pointer whitespace-nowrap ${
                    taskFilter === status ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status === 'in_progress' ? 'In Progress' : status}
                </button>
              ))}
            </div>

            <div className="mt-3 divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {filteredTasks.length > 0 ? (
                filteredTasks.map((task) => (
                  <div key={task.id} className="py-2.5 flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCycleTaskStatus(task)}
                      title="Click to cycle status: Pending -> In Progress -> Completed"
                      className="flex items-start gap-2.5 text-left min-w-0 cursor-pointer"
                    >
                      {task.status === 'completed' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : task.status === 'in_progress' ? (
                        <Clock className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p
                          className={`text-sm ${
                            task.status === 'completed' ? 'line-through text-slate-400' : 'text-slate-800'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-xs text-slate-400 capitalize">
                          {task.category.replace('_', ' ')} · {task.status.replace('_', ' ')}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        user &&
                        void deleteOwnedDoc(user.uid, 'tasks', task.id).then(() =>
                          showToast('Task removed.', 'info')
                        )
                      }
                      className="p-1 text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer"
                      aria-label="Delete task"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              ) : (
                <p className="py-6 text-center text-xs text-slate-500">
                  {tasks.length === 0
                    ? 'No preparation tasks yet. Add one above or export recommendations from Career Mentor.'
                    : 'No tasks match this filter.'}
                </p>
              )}
            </div>
          </section>

          {/* Launch AI Agent Workflow */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Launch AI Agent Workflow
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {latestJob
                    ? `Active target: ${latestJob.jobTitle} at ${latestJob.companyName}`
                    : 'Run the autonomous Career Coordinator or open any specialized workspace tool'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/agent')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-500 shrink-0 cursor-pointer whitespace-nowrap"
              >
                <Bot className="w-3.5 h-3.5" /> AI Career Agent
              </button>
            </div>

            {agentRuns[0] && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800 truncate">
                    Latest Coordinator Run · {agentRuns[0].status.replace('_', ' ')}
                  </p>
                  <p className="text-slate-500 truncate mt-0.5">{agentRuns[0].goal}</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/agent/${agentRuns[0].id}`)}
                  className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline shrink-0 cursor-pointer"
                >
                  Open <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {latestJob && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <p className="text-[11px] font-semibold text-slate-600">
                  Run Directly on Latest Job
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => void handleQuickResearch()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    <Globe className="w-3 h-3" /> Research {latestJob.companyName}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: 'AI Career Agent', path: '/agent', icon: Bot },
                { label: 'Analyze Job', path: '/jobs', icon: Briefcase },
                { label: 'Company Research', path: '/research', icon: Globe },
                { label: 'Tailor Resume', path: '/resume', icon: FileText },
                { label: 'Interview Coach', path: '/interview', icon: Compass },
                { label: 'Battlecards', path: '/battlecard', icon: Sparkles },
                { label: 'Career Mentor', path: '/mentor', icon: MessageSquare },
              ].map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.path}
                    type="button"
                    onClick={() => navigate(action.path)}
                    className="flex items-center gap-2.5 p-3 text-left text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                  >
                    <Icon className="w-4 h-4 text-blue-700 shrink-0" />
                    <span className="truncate">{action.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
