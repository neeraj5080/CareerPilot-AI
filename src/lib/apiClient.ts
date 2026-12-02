import type {
  AgentRunRecord,
  AgentStepEvent,
  CoordinatorContextSnapshot,
  CoordinatorExecutionPlan,
  CoordinatorRunStatus,
  CoordinatorTraceEvent,
} from '../types/career.ts';

async function getAuthHeaders(accept = 'application/json'): Promise<Record<string, string>> {
  return {
    'Content-Type': 'application/json',
    Accept: accept,
  };
}

export async function apiGet<T>(endpoint: string): Promise<T> {
  const headers = await getAuthHeaders('application/json');
  const res = await fetch(endpoint, {
    method: 'GET',
    headers,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((payload as { error?: string }).error || `Request failed (${res.status})`);
  }
  return payload as T;
}

export async function apiPost<T>(endpoint: string, body: Record<string, unknown>): Promise<T> {
  const headers = await getAuthHeaders('application/json');
  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((payload as { error?: string }).error || `Request failed (${res.status})`);
  }
  return payload as T;
}

export async function apiStreamAgent<T>(
  endpoint: string,
  body: Record<string, unknown>,
  onStep: (step: AgentStepEvent) => void
): Promise<T> {
  const headers = await getAuthHeaders('text/event-stream');
  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new Error((payload as { error?: string }).error || `Request failed (${res.status})`);
  }

  if (!contentType.includes('text/event-stream') || !res.body) {
    const payload = await res.json().catch(() => ({}));
    return payload as T;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let resultPayload: T | null = null;

  const processFrame = (frame: string) => {
    const lines = frame.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (line.startsWith('event:')) {
        eventName = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice('data:'.length).trim());
      }
    }

    if (dataLines.length === 0) return;
    const parsed = JSON.parse(dataLines.join('\n')) as unknown;

    if (eventName === 'step') {
      onStep(parsed as AgentStepEvent);
    } else if (eventName === 'result') {
      resultPayload = parsed as T;
    } else if (eventName === 'error') {
      const errObj = parsed as { error?: string };
      throw new Error(errObj?.error || 'Workflow execution failed.');
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (value) {
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop() || '';
      for (const frame of parts) {
        if (frame.trim()) {
          processFrame(frame);
        }
      }
    }
    if (done) break;
  }

  if (buffer.trim()) {
    processFrame(buffer);
  }

  if (resultPayload === null) {
    throw new Error('Workflow ended before returning a final result.');
  }

  return resultPayload;
}

export interface CoordinatorStreamHandlers {
  onInit?: (payload: { run: AgentRunRecord; deduplicated?: boolean }) => void;
  onTrace?: (event: CoordinatorTraceEvent) => void;
  onStatus?: (payload: {
    status: CoordinatorRunStatus;
    currentPhase: string;
    executionPlan?: CoordinatorExecutionPlan;
    contextSnapshot?: CoordinatorContextSnapshot;
  }) => void;
  onComplete?: (run: AgentRunRecord) => void;
  onError?: (message: string) => void;
}

async function consumeCoordinatorSse(res: Response, handlers: CoordinatorStreamHandlers) {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const processFrame = (frame: string) => {
    const lines = frame.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (line.startsWith('event:')) {
        eventName = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice('data:'.length).trim());
      }
    }
    if (!dataLines.length) return;
    const parsed = JSON.parse(dataLines.join('\n')) as unknown;

    if (eventName === 'init') {
      handlers.onInit?.(parsed as { run: AgentRunRecord; deduplicated?: boolean });
    } else if (eventName === 'trace') {
      handlers.onTrace?.(parsed as CoordinatorTraceEvent);
    } else if (eventName === 'status') {
      handlers.onStatus?.(
        parsed as {
          status: CoordinatorRunStatus;
          currentPhase: string;
          executionPlan?: CoordinatorExecutionPlan;
          contextSnapshot?: CoordinatorContextSnapshot;
        }
      );
    } else if (eventName === 'complete') {
      handlers.onComplete?.(parsed as AgentRunRecord);
    } else if (eventName === 'error') {
      const errObj = parsed as { error?: string };
      handlers.onError?.(errObj?.error || 'Coordinator execution error.');
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (value) {
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop() || '';
      for (const frame of parts) {
        if (frame.trim()) processFrame(frame);
      }
    }
    if (done) break;
  }

  if (buffer.trim()) {
    processFrame(buffer);
  }
}

export async function apiLaunchCoordinatorStream(
  body: Record<string, unknown>,
  handlers: CoordinatorStreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const headers = await getAuthHeaders('text/event-stream');
  const res = await fetch('/api/coordinator/runs', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new Error((payload as { error?: string }).error || `Request failed (${res.status})`);
  }

  await consumeCoordinatorSse(res, handlers);
}

export async function apiReconnectCoordinatorStream(
  runId: string,
  handlers: CoordinatorStreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const headers = await getAuthHeaders('text/event-stream');
  const res = await fetch(`/api/coordinator/runs/${encodeURIComponent(runId)}/stream`, {
    method: 'GET',
    headers,
    signal,
  });

  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new Error((payload as { error?: string }).error || `Request failed (${res.status})`);
  }

  await consumeCoordinatorSse(res, handlers);
}

export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}
