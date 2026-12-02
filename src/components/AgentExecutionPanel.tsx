import { AlertCircle, CheckCircle2, Clock, Loader2, RotateCcw, X } from 'lucide-react';
import type { AgentExecutionState } from '../types/career.ts';

export function AgentExecutionPanel({
  execution,
  onRetry,
  onDismiss,
}: {
  execution: AgentExecutionState | null;
  onRetry?: () => void;
  onDismiss?: () => void;
}) {
  if (!execution || execution.status === 'idle') {
    return null;
  }

  const completedCount = execution.steps.filter((s) => s.status === 'completed').length;

  return (
    <section
      aria-label="Agent workflow execution status"
      className="bg-white dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#2A2D36]">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium">
            {execution.status === 'running' && (
              <span className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Running Workflow
              </span>
            )}
            {execution.status === 'success' && (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Completed
              </span>
            )}
            {execution.status === 'error' && (
              <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-400">
                <AlertCircle className="w-3.5 h-3.5" />
                Execution Failed
              </span>
            )}
            <span className="text-slate-300 dark:text-[#3A3F4B]" aria-hidden="true">·</span>
            <span className="font-mono text-slate-500 dark:text-[#9CA3AF] tabular-nums">
              {completedCount} / {execution.steps.length} steps
            </span>
          </div>
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6] mt-1">
            {execution.workflowName}
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#9CA3AF] mt-0.5 truncate">{execution.inputSummary}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {execution.status === 'error' && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-teal-600 text-white rounded-lg hover:bg-teal-500 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry
            </button>
          )}
          {execution.status !== 'running' && onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss execution status"
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-[#F3F4F6] rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Real backend steps */}
      <ol className="space-y-2.5">
        {execution.steps.map((step, index) => (
          <li key={step.id} className="flex items-start justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="mt-0.5 shrink-0">
                {step.status === 'completed' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : step.status === 'running' ? (
                  <Loader2 className="w-4 h-4 text-teal-600 dark:text-teal-400 animate-spin" />
                ) : step.status === 'failed' ? (
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                ) : (
                  <Clock className="w-4 h-4 text-slate-300 dark:text-[#4B5563]" />
                )}
              </span>
              <div className="min-w-0">
                <p
                  className={`font-medium ${
                    step.status === 'pending'
                      ? 'text-slate-400 dark:text-[#6B7280]'
                      : step.status === 'failed'
                        ? 'text-rose-800 dark:text-rose-300'
                        : 'text-slate-800 dark:text-[#E5E7EB]'
                  }`}
                >
                  {index + 1}. {step.label}
                </p>
                {step.detail && (
                  <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF] mt-0.5 break-words">{step.detail}</p>
                )}
              </div>
            </div>
            {step.timestamp && (
              <span className="font-mono text-[11px] text-slate-400 dark:text-[#6B7280] tabular-nums shrink-0">
                {new Date(step.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
          </li>
        ))}
      </ol>

      {execution.status === 'error' && execution.error && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-lg text-xs text-rose-800 dark:text-rose-300">
          {execution.error}
        </div>
      )}

      {execution.status === 'success' && execution.resultSummary && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-lg text-xs text-emerald-900 dark:text-emerald-300">
          <span className="font-semibold">Result: </span>
          {execution.resultSummary}
        </div>
      )}
    </section>
  );
}
