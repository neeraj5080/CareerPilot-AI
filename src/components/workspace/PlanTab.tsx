import { AlertCircle, ArrowRight, CheckCircle2, Clock, Loader2, SkipForward, XCircle } from 'lucide-react';
import type { AgentRunRecord, CoordinatorRunStatus, CoordinatorTraceEvent } from '../../types/career.ts';

function formatTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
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
      return 'text-emerald-700 dark:text-emerald-400';
    case 'partially_completed':
      return 'text-amber-700 dark:text-amber-400';
    case 'running':
    case 'queued':
      return 'text-teal-700 dark:text-teal-400';
    case 'failed':
    case 'cancelled':
      return 'text-rose-700 dark:text-rose-400';
  }
}

type StepExecStatus = 'completed' | 'running' | 'failed' | 'skipped' | 'pending' | 'not_started';

interface AgentCardData {
  name: string;
  title: string;
  responsibility: string;
  status: StepExecStatus;
  task: string;
  output: string;
  timestamp?: string;
}

const AGENT_CARDS = [
  {
    name: 'CareerCoordinatorAgent',
    title: 'Career Coordinator',
    responsibility: 'Retrieves candidate context, plans the workflow, and synthesizes verified specialist results.',
  },
  {
    name: 'HiringResearchAgent',
    title: 'Hiring Research Agent',
    responsibility: 'Analyzes job requirements and researches the target company with cited sources.',
  },
  {
    name: 'ResumeSpecialistAgent',
    title: 'Resume Specialist',
    responsibility: 'Checks evidence and skill alignment, then prepares a factual resume draft for review.',
  },
  {
    name: 'InterviewSpecialistAgent',
    title: 'Interview Specialist',
    responsibility: 'Creates role-specific practice questions, answer guidance, and an interview battlecard.',
  },
] as const;

function findLatestTrace(
  traces: CoordinatorTraceEvent[],
  predicate: (t: CoordinatorTraceEvent) => boolean
): CoordinatorTraceEvent | undefined {
  for (let i = traces.length - 1; i >= 0; i -= 1) {
    if (predicate(traces[i])) return traces[i];
  }
  return undefined;
}

function statusLabelForCard(status: StepExecStatus) {
  if (status === 'not_started') return 'Not Started';
  return status === 'pending' ? 'Pending' : status[0].toUpperCase() + status.slice(1);
}

function statusClassForCard(status: StepExecStatus) {
  return status === 'completed'
    ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30'
    : status === 'running'
      ? 'text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/30'
      : status === 'failed'
        ? 'text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30'
        : status === 'skipped'
          ? 'text-slate-500 dark:text-[#9CA3AF] bg-slate-100 dark:bg-[#181A1F]'
          : 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30';
}

function AgentExecutionStatusPanel({ agents }: { agents: AgentCardData[] }) {
  return (
    <section
      aria-label="Agent execution status"
      className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-3 min-w-0"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-[#F3F4F6]">
          Agent Execution
        </h3>
        <span className="text-[10px] text-slate-500 dark:text-[#9CA3AF]">Live backend status</span>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
        {agents.map((agent) => (
          <article
            key={agent.name}
            className="min-w-0 rounded-lg border border-slate-200 dark:border-[#2A2D36] bg-slate-50/70 dark:bg-[#181A1F] p-3 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="font-semibold text-slate-900 dark:text-[#F3F4F6]">{agent.title}</h4>
                <p className="mt-0.5 text-[10px] text-slate-500 dark:text-[#9CA3AF] leading-relaxed">
                  {agent.responsibility}
                </p>
              </div>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusClassForCard(agent.status)}`}>
                {statusLabelForCard(agent.status)}
              </span>
            </div>
            <div className="space-y-1 text-[11px]">
              <p className="text-slate-600 dark:text-[#D1D5DB] break-words">
                <span className="font-semibold">Current task: </span>{agent.task}
              </p>
              <p className="text-slate-600 dark:text-[#D1D5DB] break-words">
                <span className="font-semibold">Latest output: </span>{agent.output}
              </p>
              {agent.timestamp && (
                <p className="font-mono text-[10px] text-slate-400 dark:text-[#6B7280]">
                  Updated {formatTime(agent.timestamp)}
                </p>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function PlanTab({
  activeRun,
  isLaunching = false,
  onOpenResults,
}: {
  activeRun: AgentRunRecord | null;
  isLaunching?: boolean;
  onOpenResults?: () => void;
}) {
  if (!activeRun && isLaunching) {
    return (
      <div className="p-4 sm:p-5 space-y-5">
        <div className="py-8 flex flex-col items-center justify-center text-center space-y-2.5">
          <Loader2 className="w-5 h-5 text-teal-600 dark:text-teal-400 animate-spin" />
          <p className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6]">
            Starting Career Coordinator
          </p>
          <p className="text-xs text-slate-500 dark:text-[#9CA3AF] max-w-sm">
            Connecting to backend orchestration stream and retrieving your candidate context...
          </p>
        </div>
        <AgentExecutionStatusPanel
          agents={AGENT_CARDS.map((agent) => ({
            ...agent,
            status: agent.name === 'CareerCoordinatorAgent' ? 'running' : 'pending',
            task: agent.name === 'CareerCoordinatorAgent' ? 'Starting coordinator workflow' : 'Waiting for coordinator plan',
            output: 'No output yet.',
          }))}
        />
      </div>
    );
  }

  if (!activeRun) {
    return (
      <div className="p-4 sm:p-5 space-y-5">
        <div className="text-center space-y-2 py-8">
          <p className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6]">
            No active execution yet
          </p>
          <p className="text-xs text-slate-500 dark:text-[#9CA3AF] max-w-sm mx-auto leading-relaxed">
            Start a career task to generate your agent execution plan.
          </p>
        </div>
        <AgentExecutionStatusPanel
          agents={AGENT_CARDS.map((agent) => ({
            ...agent,
            status: 'not_started',
            task: 'Waiting for a career preparation goal.',
            output: 'No output yet.',
          }))}
        />
      </div>
    );
  }

  const plan = activeRun.executionPlan || null;
  const snapshot = activeRun.contextSnapshot || null;
  const traces = activeRun.traceEvents || [];
  const isRunTerminal = ['completed', 'partially_completed', 'failed', 'cancelled'].includes(
    activeRun.status
  );

  // Derive accurate status from the MOST RECENT trace event for each agent
  const getStepStatus = (agentName: string): StepExecStatus => {
    const latestAgentLifecycle = findLatestTrace(
      traces,
      (t) =>
        t.agentName === agentName &&
        (t.type === 'completion' || t.type === 'failure' || t.type === 'delegation')
    );
    if (latestAgentLifecycle) {
      if (latestAgentLifecycle.status === 'failed') return 'failed';
      if (latestAgentLifecycle.status === 'completed') return 'completed';
      if (latestAgentLifecycle.status === 'running') return isRunTerminal ? 'failed' : 'running';
    }

    const latestAny = findLatestTrace(traces, (t) => t.agentName === agentName);
    if (latestAny) {
      if (latestAny.status === 'failed') return 'failed';
      if (latestAny.status === 'running') return isRunTerminal ? 'failed' : 'running';
      if (latestAny.status === 'completed') return 'completed';
      if (latestAny.status === 'skipped') return 'skipped';
    }

    if (activeRun.status === 'completed') return 'completed';
    if (activeRun.status === 'cancelled') return 'skipped';
    return 'pending';
  };

  // Derive accurate status for an individual tool from its most recent trace event
  const getToolStatus = (agentName: string, toolName: string): StepExecStatus => {
    const latest = findLatestTrace(
      traces,
      (t) =>
        t.toolName === toolName &&
        (t.agentName === agentName || t.agentName === 'CareerCoordinatorAgent')
    );
    if (!latest) {
      if (activeRun.status === 'completed') return 'completed';
      return 'pending';
    }
    if (latest.status === 'running' && isRunTerminal) return 'failed';
    return latest.status;
  };

  const activeRunningTrace = !isRunTerminal
    ? findLatestTrace(traces, (t) => t.status === 'running')
    : undefined;

  const plannedSteps = plan?.stepsPlanned || [];
  const completedStepsCount = plannedSteps.filter((s) => getStepStatus(s.agentName) === 'completed').length;
  const failedStepsCount = plannedSteps.filter((s) => getStepStatus(s.agentName) === 'failed').length;

  const agentCards = AGENT_CARDS.map((agent) => {
    const latestTrace = findLatestTrace(traces, (trace) => trace.agentName === agent.name);
    const latestOutput = findLatestTrace(
      traces,
      (trace) =>
        trace.agentName === agent.name &&
        trace.status === 'completed' &&
        (trace.type === 'observation' || trace.type === 'completion')
    );
    const selected = agent.name === 'CareerCoordinatorAgent'
      || Boolean(plan?.agentsSelected.some((name) => name === agent.name));

    let status: StepExecStatus;
    if (agent.name === 'CareerCoordinatorAgent') {
      status =
        activeRun.status === 'completed' || activeRun.status === 'partially_completed'
          ? 'completed'
          : activeRun.status === 'failed' || activeRun.status === 'cancelled'
            ? activeRun.status === 'failed' ? 'failed' : 'skipped'
            : activeRun.status === 'queued' || activeRun.status === 'running'
              ? 'running'
              : 'pending';
    } else if (plan && !selected) {
      status = 'skipped';
    } else if (latestTrace?.status === 'failed') {
      status = 'failed';
    } else if (latestTrace?.status === 'running') {
      status = isRunTerminal ? 'failed' : 'running';
    } else if (latestTrace?.status === 'completed') {
      status = 'completed';
    } else if (latestTrace?.status === 'skipped') {
      status = 'skipped';
    } else if (isRunTerminal) {
      status = 'skipped';
    } else {
      status = 'pending';
    }

    const plannedTask = plan?.stepsPlanned.find((step) => step.agentName === agent.name);
    const task = latestTrace?.status === 'running'
      ? latestTrace.summary
      : plannedTask?.reason
        || (agent.name === 'CareerCoordinatorAgent'
          ? activeRun.currentPhase || 'Coordinating workflow'
          : plan
            ? 'Not selected for this goal.'
            : 'Awaiting coordinator plan.');
    const output = latestTrace?.status === 'failed'
      ? latestTrace.summary
      : latestOutput?.summary || (status === 'skipped' ? 'Not selected for this goal.' : 'No output yet.');

    return {
      ...agent,
      status,
      task,
      output,
      timestamp: latestTrace?.timestamp || activeRun.startedAt,
    };
  });

  return (
    <div className="p-4 sm:p-5 space-y-5 text-xs min-w-0">
      {/* Career Goal & Execution Status */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-2.5 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
          <div className="flex items-center gap-2">
            {!isRunTerminal && (
              <Loader2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 animate-spin shrink-0" />
            )}
            <span className={`font-semibold ${statusTextClass(activeRun.status)}`}>
              {statusLabel(activeRun.status)}
            </span>
            {plannedSteps.length > 0 && (
              <>
                <span className="text-slate-300 dark:text-[#3A3F4B]" aria-hidden="true">·</span>
                <span className="text-slate-500 dark:text-[#9CA3AF]">
                  {completedStepsCount}/{plannedSteps.length} steps completed
                  {failedStepsCount > 0 ? ` (${failedStepsCount} failed)` : ''}
                </span>
              </>
            )}
          </div>
          <span className="text-slate-400 dark:text-[#9CA3AF]">
            {activeRun.startedAt ? `Started ${formatTime(activeRun.startedAt)}` : ''}
          </span>
        </div>

        <p className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6] leading-snug break-words">
          {activeRun.goal}
        </p>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-[#9CA3AF]">
          <span>Phase: {activeRun.currentPhase || 'Initializing coordinator'}</span>
          {plan?.resolvedCompany && (
            <>
              <span aria-hidden="true">·</span>
              <span>Company: {plan.resolvedCompany}</span>
            </>
          )}
          {plan?.resolvedRole && (
            <>
              <span aria-hidden="true">·</span>
              <span>Role: {plan.resolvedRole}</span>
            </>
          )}
        </div>

        {activeRunningTrace && (
          <div className="p-2.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/25 border border-teal-200 dark:border-teal-800/50 text-teal-900 dark:text-teal-200 flex items-start gap-2">
            <Loader2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 animate-spin shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-semibold">
                Active Agent: {activeRunningTrace.agentName}
                {activeRunningTrace.toolName ? ` · Tool: ${activeRunningTrace.toolName}` : ''}
              </p>
              <p className="text-[11px] opacity-90 mt-0.5 break-words">{activeRunningTrace.summary}</p>
            </div>
          </div>
        )}

        {activeRun.consolidatedReport && onOpenResults && (
          <div className="pt-1 flex justify-end">
            <button
              type="button"
              onClick={onOpenResults}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-teal-600 hover:bg-teal-500 text-white cursor-pointer whitespace-nowrap"
            >
              <span>View Deliverables in Results</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {activeRun.error && (
          <div className="mt-2 p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-rose-800 dark:text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span className="break-words">{activeRun.error}</span>
          </div>
        )}
      </div>

      <AgentExecutionStatusPanel agents={agentCards} />

      {/* Dynamic Execution Plan & Specialists */}
      {plan && (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-[#F3F4F6]">
              Execution Plan · {plan.intent.replace(/_/g, ' ')}
            </h3>
            <span className="font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF] tabular-nums">
              {plan.stepsPlanned.length} planned · {plan.skippedModules.length} skipped
            </span>
          </div>

          <p className="text-slate-600 dark:text-[#9CA3AF] leading-relaxed break-words">
            {plan.planningSummary}
          </p>

          <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF] font-mono break-words">
            Specialists Selected: {plan.agentsSelected.join(' · ') || 'Coordinator Only'}
          </div>

          {plan.stepsPlanned.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-[#2A2D36] border border-slate-200 dark:border-[#2A2D36] rounded-lg overflow-hidden">
              {plan.stepsPlanned.map((step) => {
                const st = getStepStatus(step.agentName);
                return (
                  <div
                    key={step.id}
                    className="p-3 bg-slate-50/70 dark:bg-[#181A1F] flex items-start gap-2.5 min-w-0"
                  >
                    <span className="mt-0.5 shrink-0">
                      {st === 'completed' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : st === 'running' ? (
                        <Loader2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 animate-spin" />
                      ) : st === 'failed' ? (
                        <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                      ) : st === 'skipped' ? (
                        <SkipForward className="w-3.5 h-3.5 text-slate-400 dark:text-[#9CA3AF]" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-[#9CA3AF]" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-[#F3F4F6]">
                          {step.agentName}
                        </span>
                        <span
                          className={`font-mono text-[10px] uppercase ${
                            st === 'completed'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : st === 'running'
                                ? 'text-teal-700 dark:text-teal-400'
                                : st === 'failed'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-slate-500 dark:text-[#9CA3AF]'
                          }`}
                        >
                          {st}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-[#9CA3AF] break-words">{step.reason}</p>

                      {step.toolNames.length > 0 && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 font-mono text-[10px]">
                          {step.toolNames.map((toolName) => {
                            const toolStatus = getToolStatus(step.agentName, toolName);
                            return (
                              <span
                                key={toolName}
                                className={`inline-flex items-center gap-1 ${
                                  toolStatus === 'completed'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : toolStatus === 'running'
                                      ? 'text-teal-700 dark:text-teal-400'
                                      : toolStatus === 'failed'
                                        ? 'text-rose-700 dark:text-rose-400'
                                        : 'text-slate-500 dark:text-[#9CA3AF]'
                                }`}
                              >
                                {toolStatus === 'completed' ? (
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                ) : toolStatus === 'running' ? (
                                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                                ) : toolStatus === 'failed' ? (
                                  <XCircle className="w-3 h-3 shrink-0" />
                                ) : toolStatus === 'skipped' ? (
                                  <SkipForward className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Clock className="w-3 h-3 shrink-0" />
                                )}
                                <span>{toolName}</span>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {plan.skippedModules.length > 0 && (
            <div className="pt-1 space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-[#9CA3AF]">
                Skipped Modules
              </p>
              {plan.skippedModules.map((sk, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-[#9CA3AF]"
                >
                  <SkipForward className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span className="break-words">
                    <strong className="text-slate-700 dark:text-[#F3F4F6]">{sk.module}:</strong>{' '}
                    {sk.reason}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Candidate Context Snapshot */}
      {snapshot && (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-1.5 min-w-0">
          <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-[#F3F4F6]">
            Candidate Context Snapshot
          </h3>
          <p className="font-mono text-[11px] text-slate-600 dark:text-[#9CA3AF] tabular-nums break-words">
            {snapshot.fullName || 'Account Profile'} · Profile v{snapshot.profileVersion} ·{' '}
            {snapshot.completenessPercentage}% complete ·{' '}
            {snapshot.hasResumeText ? 'Resume loaded' : 'No resume text'}
          </p>
          {snapshot.missingFields.length > 0 && (
            <p className="text-[11px] text-amber-700 dark:text-amber-400 break-words">
              Missing profile details: {snapshot.missingFields.join(', ')}
            </p>
          )}
        </div>
      )}

      {/* Chronological Tool & Decision Trace */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] space-y-3 min-w-0">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-[#F3F4F6]">
            Live Execution Trace
          </h3>
          <span className="font-mono text-[11px] text-slate-400 dark:text-[#9CA3AF] tabular-nums">
            {traces.length} events
          </span>
        </div>

        {traces.length === 0 ? (
          <p className="text-slate-500 dark:text-[#9CA3AF] py-2">
            Waiting for coordinator trace events...
          </p>
        ) : (
          <ol className="space-y-3">
            {traces.map((ev) => (
              <li key={ev.id} className="flex items-start gap-2.5 min-w-0">
                <span className="mt-0.5 shrink-0">
                  {ev.status === 'completed' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : ev.status === 'running' ? (
                    <Loader2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 animate-spin" />
                  ) : ev.status === 'failed' ? (
                    <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-[#9CA3AF]" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-[#F3F4F6] truncate">
                      {ev.type.toUpperCase()} · {ev.agentName}
                      {ev.toolName ? ` · ${ev.toolName}` : ''}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 dark:text-[#9CA3AF] tabular-nums shrink-0">
                      {formatTime(ev.timestamp)}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-[#D1D5DB] mt-0.5 leading-snug break-words">
                    {ev.summary}
                  </p>
                  {ev.detail && (
                    <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF] mt-0.5 break-words">
                      {ev.detail}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

