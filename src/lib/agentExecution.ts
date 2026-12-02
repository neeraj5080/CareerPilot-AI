import { useCallback, useRef, useState } from 'react';
import { apiStreamAgent } from './apiClient.ts';
import type { AgentExecutionState, AgentStepEvent } from '../types/career.ts';

export interface RunAgentWorkflowOptions<T> {
  workflowName: string;
  inputSummary: string;
  endpoint: string;
  body: Record<string, unknown>;
  initialSteps: Array<{ id: string; label: string }>;
  onPersist?: (result: T, addStep: (step: AgentStepEvent) => void) => Promise<string | void>;
}

export function useAgentExecution() {
  const [execution, setExecution] = useState<AgentExecutionState | null>(null);
  const lastRunRef = useRef<(() => Promise<unknown>) | null>(null);

  const upsertStep = useCallback((incoming: AgentStepEvent) => {
    setExecution((prev) => {
      if (!prev) return prev;
      const idx = prev.steps.findIndex((s) => s.id === incoming.id);
      const nextSteps = [...prev.steps];
      if (idx >= 0) {
        nextSteps[idx] = incoming;
      } else {
        // Insert before trailing 'persist' step if present so persistence remains final step
        const persistIdx = nextSteps.findIndex((s) => s.id === 'persist');
        if (persistIdx >= 0) {
          nextSteps.splice(persistIdx, 0, incoming);
        } else {
          nextSteps.push(incoming);
        }
      }
      return { ...prev, steps: nextSteps };
    });
  }, []);

  const runWorkflow = useCallback(
    async <T,>(opts: RunAgentWorkflowOptions<T>): Promise<T> => {
      const execute = async (): Promise<T> => {
        const now = new Date().toISOString();
        setExecution({
          workflowName: opts.workflowName,
          inputSummary: opts.inputSummary,
          status: 'running',
          steps: opts.initialSteps.map((s) => ({
            id: s.id,
            label: s.label,
            status: 'pending',
            timestamp: '',
          })),
          error: null,
          resultSummary: null,
        });

        try {
          const result = await apiStreamAgent<T>(opts.endpoint, opts.body, upsertStep);

          let summaryText = 'Workflow completed.';
          if (opts.onPersist) {
            upsertStep({
              id: 'persist',
              label: 'Save verified output to workspace database',
              status: 'running',
              timestamp: new Date().toISOString(),
            });
            const customSummary = await opts.onPersist(result, upsertStep);
            if (customSummary) summaryText = customSummary;
            upsertStep({
              id: 'persist',
              label: 'Save verified output to workspace database',
              status: 'completed',
              detail: summaryText,
              timestamp: new Date().toISOString(),
            });
          } else {
            summaryText = `Completed at ${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
          }

          setExecution((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'success',
                  resultSummary: summaryText,
                }
              : prev
          );
          return result;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Workflow execution failed.';
          setExecution((prev) => {
            if (!prev) return prev;
            const failedSteps = prev.steps.map((s) =>
              s.status === 'running'
                ? { ...s, status: 'failed' as const, detail: message, timestamp: new Date().toISOString() }
                : s
            );
            return {
              ...prev,
              status: 'error',
              steps: failedSteps,
              error: message,
            };
          });
          throw err;
        }
      };

      lastRunRef.current = execute;
      return execute();
    },
    [upsertStep]
  );

  const retry = useCallback(async () => {
    if (!lastRunRef.current) return;
    try {
      await lastRunRef.current();
    } catch {
      // Error state already reflected in AgentExecutionPanel
    }
  }, []);

  const dismiss = useCallback(() => {
    setExecution(null);
  }, []);

  return {
    execution,
    isRunning: execution?.status === 'running',
    runWorkflow,
    retry,
    dismiss,
  };
}
