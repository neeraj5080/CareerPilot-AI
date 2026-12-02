import type {
  AgentRunRecord,
  AgentThread,
  AgentThreadMessage,
  AgentThreadMessageSummary,
  Battlecard,
  CandidateProfile,
  InterviewSession,
  JobAnalysis,
  MentorMessage,
  MentorStructuredAdvice,
  MentorThread,
  PreparationTask,
  ResumeVersion,
  CompanyResearchReport,
} from '../types/career.ts';

type Unsubscribe = () => void;

export interface LocalWorkspaceSnapshot {
  profile: CandidateProfile | null;
  jobs: JobAnalysis[];
  researchReports: CompanyResearchReport[];
  resumes: ResumeVersion[];
  interviews: InterviewSession[];
  battlecards: Battlecard[];
  mentorThreads: MentorThread[];
  tasks: PreparationTask[];
  agentRuns: AgentRunRecord[];
  agentThreads: AgentThread[];
}

export function subscribeWorkspaceSnapshot(
  uid: string,
  onData: (snapshot: LocalWorkspaceSnapshot) => void,
  onError?: (message: string) => void
): Unsubscribe {
  if (uid !== 'local-user') {
    onError?.('Unknown local workspace user.');
    return () => {};
  }
  let stopped = false;
  const load = async () => {
    try {
      const res = await fetch('/api/db/workspace');
      if (!res.ok) throw new Error(`Failed to load local workspace (${res.status}).`);
      const snapshot = (await res.json()) as LocalWorkspaceSnapshot;
      if (!stopped) onData(snapshot);
    } catch (error) {
      if (!stopped) {
        onError?.(error instanceof Error ? error.message : 'Failed to load local workspace.');
      }
    }
  };
  void load();
  const timer = window.setInterval(() => void load(), 3000);
  return () => {
    stopped = true;
    window.clearInterval(timer);
  };
}

async function dbGetDoc(path: string): Promise<Record<string, unknown> | null> {
  const res = await fetch(`/api/db/doc?path=${encodeURIComponent(path)}`);
  if (!res.ok) throw new Error(`Failed to read ${path}`);
  const payload = await res.json();
  return (payload.doc as Record<string, unknown> | null) ?? null;
}

async function dbListCollection(
  path: string,
  options: { ownerId?: string; orderBy?: string; orderDir?: 'asc' | 'desc'; limit?: number } = {}
): Promise<Record<string, unknown>[] | null> {
  const params = new URLSearchParams({ path });
  if (options.ownerId) params.set('ownerId', options.ownerId);
  if (options.orderBy) params.set('orderBy', options.orderBy);
  if (options.orderDir) params.set('orderDir', options.orderDir);
  if (options.limit) params.set('limit', String(options.limit));
  const res = await fetch(`/api/db/collection?${params.toString()}`);
  if (!res.ok) throw new Error(`Failed to list ${path}`);
  const payload = await res.json();
  return (payload.docs as Record<string, unknown>[]) ?? [];
}

async function dbSetDoc(path: string, data: Record<string, unknown>, merge = false): Promise<void> {
  const res = await fetch(`/api/db/doc?path=${encodeURIComponent(path)}&merge=${merge}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`Failed to save ${path}`);
}

async function dbUpdateDoc(path: string, data: Record<string, unknown>): Promise<void> {
  const res = await fetch(`/api/db/doc?path=${encodeURIComponent(path)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`Failed to update ${path}`);
}

async function dbDeleteDoc(path: string): Promise<void> {
  const res = await fetch(`/api/db/doc?path=${encodeURIComponent(path)}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Failed to delete ${path}`);
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function pollCollection<T>(
  load: () => Promise<T[]>,
  onData: (items: T[]) => void,
  onError?: (message: string) => void
): Unsubscribe {
  const run = async () => {
    try {
      onData(await load());
    } catch (error) {
      onError?.(error instanceof Error ? error.message : 'Failed to load workspace data.');
    }
  };
  void run();
  const timer = window.setInterval(() => void run(), 5000);
  return () => {
    window.clearInterval(timer);
  };
}

export async function ensureUserAccount(uid: string, email: string, displayName: string, photoURL?: string | null) {
  await dbSetDoc(`users/${uid}`, { uid, email, displayName, ...(photoURL ? { photoURL } : {}) }, true);
}

export async function saveCandidateProfile(uid: string, profile: Partial<CandidateProfile>) {
  const path = `users/${uid}/profiles/main`;
  const existing = await dbGetDoc(path);
  await dbSetDoc(
    path,
    { ...profile, ownerId: uid, profileVersion: Number(existing?.profileVersion || 0) + 1 },
    true
  );
}

export function subscribeCandidateProfile(
  uid: string,
  onData: (profile: CandidateProfile | null) => void,
  onError?: (message: string) => void
): Unsubscribe {
  let stopped = false;
  const run = async () => {
    try {
      const doc = await dbGetDoc(`users/${uid}/profiles/main`);
      if (!stopped) onData((doc as CandidateProfile | null) || null);
    } catch (error) {
      onError?.(error instanceof Error ? error.message : 'Failed to load candidate profile.');
    }
  };
  void run();
  const timer = window.setInterval(() => void run(), 1500);
  return () => {
    stopped = true;
    window.clearInterval(timer);
  };
}

export function subscribeOwnedCollection<T>(
  uid: string,
  subcollection: string,
  onData: (items: T[]) => void,
  orderField: string = 'createdAt',
  onError?: (message: string) => void
): Unsubscribe {
  return pollCollection(
    async () => {
      const docs = await dbListCollection(`users/${uid}/${subcollection}`, {
        ownerId: uid,
        orderBy: orderField,
        orderDir: 'desc',
      });
      return (docs || []) as T[];
    },
    onData,
    onError
  );
}

export async function createJobAnalysis(uid: string, data: Omit<JobAnalysis, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const id = makeId('job');
  await dbSetDoc(`users/${uid}/jobs/${id}`, { ...data, id, ownerId: uid });
  return id;
}

export async function createCompanyResearch(
  uid: string,
  data: Omit<CompanyResearchReport, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('res');
  await dbSetDoc(`users/${uid}/research/${id}`, { ...data, id, ownerId: uid });
  return id;
}

export async function createResumeVersion(
  uid: string,
  data: Omit<ResumeVersion, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('rsm');
  await dbSetDoc(`users/${uid}/resumes/${id}`, { ...data, id, ownerId: uid });
  return id;
}

export async function updateResumeDraft(uid: string, resumeId: string, updates: Partial<ResumeVersion>) {
  await dbUpdateDoc(`users/${uid}/resumes/${resumeId}`, updates as Record<string, unknown>);
}

export async function createInterviewSession(
  uid: string,
  data: Omit<InterviewSession, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('int');
  await dbSetDoc(`users/${uid}/interviews/${id}`, { ...data, id, ownerId: uid });
  return id;
}

export async function updateInterviewSession(
  uid: string,
  sessionId: string,
  updates: Pick<InterviewSession, 'answers'> & { status?: 'in_progress' | 'completed' }
) {
  await dbUpdateDoc(`users/${uid}/interviews/${sessionId}`, updates as Record<string, unknown>);
}

export async function createBattlecard(
  uid: string,
  data: Omit<Battlecard, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('bc');
  await dbSetDoc(`users/${uid}/battlecards/${id}`, { ...data, id, ownerId: uid });
  return id;
}

export async function updateBattlecard(uid: string, cardId: string, updates: Partial<Battlecard>) {
  await dbUpdateDoc(`users/${uid}/battlecards/${cardId}`, updates as Record<string, unknown>);
}

export async function createMentorThread(uid: string, title: string): Promise<string> {
  const id = makeId('thr');
  await dbSetDoc(`users/${uid}/mentorThreads/${id}`, {
    id,
    ownerId: uid,
    title,
    lastMessagePreview: '',
  });
  return id;
}

export async function addMentorMessage(
  uid: string,
  threadId: string,
  role: 'user' | 'mentor',
  content: string,
  structuredAdvice?: MentorStructuredAdvice
): Promise<string> {
  const msgId = makeId('msg');
  await dbSetDoc(`users/${uid}/mentorThreads/${threadId}/messages/${msgId}`, {
    id: msgId,
    ownerId: uid,
    threadId,
    role,
    content,
    ...(structuredAdvice ? { structuredAdvice } : {}),
  });
  await dbUpdateDoc(`users/${uid}/mentorThreads/${threadId}`, { lastMessagePreview: content.slice(0, 300) });
  return msgId;
}

export function subscribeMentorMessages(
  uid: string,
  threadId: string,
  onData: (messages: MentorMessage[]) => void,
  onError?: (message: string) => void
): Unsubscribe {
  return pollCollection(
    async () => {
      const docs = await dbListCollection(`users/${uid}/mentorThreads/${threadId}/messages`, {
        ownerId: uid,
        orderBy: 'createdAt',
        orderDir: 'asc',
      });
      return (docs || []) as unknown as MentorMessage[];
    },
    onData,
    onError
  );
}

export async function createPreparationTask(
  uid: string,
  data: Omit<PreparationTask, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('tsk');
  await dbSetDoc(`users/${uid}/tasks/${id}`, { ...data, id, ownerId: uid });
  return id;
}

export async function updatePreparationTask(
  uid: string,
  taskId: string,
  updates: Partial<Pick<PreparationTask, 'title' | 'category' | 'status' | 'notes'>>
) {
  await dbUpdateDoc(`users/${uid}/tasks/${taskId}`, updates as Record<string, unknown>);
}

export async function deleteOwnedDoc(uid: string, subcollection: string, docId: string) {
  await dbDeleteDoc(`users/${uid}/${subcollection}/${docId}`);
}

export async function createAgentThread(
  uid: string,
  data: {
    title: string;
    activeRunId?: string;
    runIds?: string[];
    targetCompany?: string;
    targetRole?: string;
    attachedResumeName?: string;
    lastMessagePreview?: string;
  }
): Promise<string> {
  const id = makeId('ath');
  await dbSetDoc(`users/${uid}/agentThreads/${id}`, {
    id,
    ownerId: uid,
    title: data.title.trim() || 'New Career Prep Thread',
    activeRunId: data.activeRunId,
    runIds: data.runIds || [],
    targetCompany: data.targetCompany,
    targetRole: data.targetRole,
    attachedResumeName: data.attachedResumeName,
    lastMessagePreview: data.lastMessagePreview || '',
  });
  return id;
}

export async function updateAgentThread(
  uid: string,
  threadId: string,
  updates: Partial<{
    title: string;
    activeRunId: string;
    runIds: string[];
    targetCompany: string;
    targetRole: string;
    attachedResumeName: string;
    lastMessagePreview: string;
  }>
) {
  await dbUpdateDoc(`users/${uid}/agentThreads/${threadId}`, updates as Record<string, unknown>);
}

export async function deleteAgentThread(uid: string, threadId: string) {
  const messages = await dbListCollection(`users/${uid}/agentThreads/${threadId}/messages`);
  for (const message of messages || []) {
    await dbDeleteDoc(`users/${uid}/agentThreads/${threadId}/messages/${String(message.id)}`);
  }
  await dbDeleteDoc(`users/${uid}/agentThreads/${threadId}`);
}

export async function addAgentThreadMessage(
  uid: string,
  threadId: string,
  data: {
    role: 'user' | 'assistant';
    content: string;
    runId?: string;
    attachmentName?: string;
    sourceUrl?: string;
    structuredSummary?: AgentThreadMessageSummary;
  }
): Promise<string> {
  const msgId = makeId('amsg');
  await dbSetDoc(`users/${uid}/agentThreads/${threadId}/messages/${msgId}`, {
    id: msgId,
    ownerId: uid,
    threadId,
    role: data.role,
    content: data.content.trim() || ' ',
    ...(data.runId ? { runId: data.runId } : {}),
    ...(data.attachmentName ? { attachmentName: data.attachmentName } : {}),
    ...(data.sourceUrl ? { sourceUrl: data.sourceUrl } : {}),
    ...(data.structuredSummary ? { structuredSummary: data.structuredSummary } : {}),
  });
  await dbUpdateDoc(`users/${uid}/agentThreads/${threadId}`, {
    lastMessagePreview: (data.content.trim() || ' ').slice(0, 300),
  });
  return msgId;
}

export function subscribeAgentThreadMessages(
  uid: string,
  threadId: string,
  onData: (messages: AgentThreadMessage[]) => void,
  onError?: (message: string) => void
): Unsubscribe {
  return pollCollection(
    async () => {
      const docs = await dbListCollection(`users/${uid}/agentThreads/${threadId}/messages`, {
        ownerId: uid,
        orderBy: 'createdAt',
        orderDir: 'asc',
      });
      return (docs || []) as unknown as AgentThreadMessage[];
    },
    onData,
    onError
  );
}

export async function exportAllUserData(uid: string) {
  const collections = [
    'profiles',
    'jobs',
    'research',
    'resumes',
    'interviews',
    'battlecards',
    'mentorThreads',
    'tasks',
    'agentRuns',
    'agentThreads',
  ];
  const result: Record<string, unknown[]> = {};
  for (const collectionName of collections) {
    result[collectionName] = await dbListCollection(`users/${uid}/${collectionName}`, { ownerId: uid }) || [];
  }
  return result;
}
