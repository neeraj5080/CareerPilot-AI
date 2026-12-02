import crypto from 'node:crypto';
import { ThinkingLevel, Type, generateStructuredJson, isNvidiaApiKeyConfigured } from './nvidia.ts';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import {
  retrieveAuthenticatedCandidateContext,
  type RetrieveContextOptions,
} from './candidateContextService.ts';
import { commitFirestoreDocRest, getFirestoreDocRest, listFirestoreDocsRest } from './firestoreRest.ts';
import {
  AgentRunStatusSchema,
  CoordinatorGoalInputSchema,
  ExecutionPlanSchema,
  type AgentRunRecord,
  type AgentRunStatus,
  type AgentTraceEvent,
  type CandidateContextSnapshot,
  type ConsolidatedReport,
  type CoordinatorGoalInput,
  type ExecutionPlan,
  type SpecialistOutcome,
  type ToolBattlecardOutput,
  type ToolCompanyResearchOutput,
  type ToolInterviewPrepOutput,
  type ToolJobAnalyzerOutput,
  type ToolResumeEvaluatorOutput,
  type ToolResumeTailorOutput,
} from './schemas.ts';
import {
  runHiringResearchSpecialist,
  runInterviewSpecialist,
  runResumeSpecialist,
} from './specialists.ts';
import {
  throwIfAborted,
  toolReportGenerator,
  type ToolProviderOverrides,
} from './tools.ts';
import { makeSafeDocId } from '../src/lib/validation.ts';

const MAX_GRAPH_STEPS = 12;
const MAX_TRACE_EVENTS = 80;

export interface CoordinatorDependencies {
  retrieveContext?: (opts: RetrieveContextOptions) => Promise<CandidateContextSnapshot>;
  planWithAi?: (params: {
    input: CoordinatorGoalInput;
    snapshot: CandidateContextSnapshot;
  }) => Promise<ExecutionPlan>;
  toolOverrides?: ToolProviderOverrides;
  skipFirestorePersistence?: boolean;
}

type RunSubscriber = (payload: { event: 'trace' | 'status' | 'complete' | 'error'; data: unknown }) => void;

interface ActiveRunEntry {
  record: AgentRunRecord;
  controller: AbortController;
  subscribers: Set<RunSubscriber>;
  idToken?: string;
  persistChain: Promise<void>;
}

const CoordinatorAnnotation = Annotation.Root({
  runId: Annotation<string>(),
  uid: Annotation<string>(),
  input: Annotation<CoordinatorGoalInput>(),
  snapshot: Annotation<CandidateContextSnapshot | null>(),
  plan: Annotation<ExecutionPlan | null>(),
  hiringOutcome: Annotation<
    SpecialistOutcome<{
      jobAnalysis: ToolJobAnalyzerOutput | null;
      companyResearch: ToolCompanyResearchOutput | null;
    }> | null
  >(),
  resumeOutcome: Annotation<
    SpecialistOutcome<{
      evaluation: ToolResumeEvaluatorOutput | null;
      tailoredDraft: ToolResumeTailorOutput | null;
    }> | null
  >(),
  interviewOutcome: Annotation<
    SpecialistOutcome<{
      interviewPrep: ToolInterviewPrepOutput | null;
      battlecard: ToolBattlecardOutput | null;
    }> | null
  >(),
  consolidatedReport: Annotation<ConsolidatedReport | null>(),
  stepCount: Annotation<number>(),
  finalStatus: Annotation<AgentRunStatus>(),
  errorMessage: Annotation<string>(),
});

type CoordinatorStateType = typeof CoordinatorAnnotation.State;

export function computeRequestHash(uid: string, input: CoordinatorGoalInput): string {
  const normalized = JSON.stringify({
    uid,
    goal: input.goal.trim().toLowerCase().replace(/\s+/g, ' '),
    targetCompany: (input.targetCompany || '').trim().toLowerCase(),
    targetRole: (input.targetRole || '').trim().toLowerCase(),
    jobDescription: (input.jobDescription || '').trim().slice(0, 4000).toLowerCase(),
    jobSourceUrl: (input.jobSourceUrl || '').trim().toLowerCase(),
    deadline: (input.deadline || '').trim().toLowerCase(),
    hasUpload: Boolean(input.uploadedResumeBase64),
    resumeTextHash: input.resumeText ? input.resumeText.trim().slice(0, 500) : '',
  });
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 48);
}

export function buildDeterministicExecutionPlan(
  input: CoordinatorGoalInput,
  snapshot: CandidateContextSnapshot
): ExecutionPlan {
  const goalLower = input.goal.toLowerCase();
  const hasJD = Boolean(input.jobDescription && input.jobDescription.trim().length >= 40) || Boolean(input.jobSourceUrl?.trim());
  const hasExplicitCompany = Boolean(input.targetCompany?.trim());
  const hasExplicitRole = Boolean(input.targetRole?.trim());

  const mentionsInterview = /\b(interview|mock|behavioral|star|battlecard|prep sheet|question)\b/.test(goalLower);
  const mentionsResume = /\b(resume|cv|tailor|bullet|ats|review my profile)\b/.test(goalLower);
  const mentionsResearch = /\b(company|research|culture|product|tech stack|news|about )\b/.test(goalLower);
  const isGeneralGuidance =
    /\b(general|guidance|roadmap|advice|what skills|where should i start|how do i break into|career path|what next)\b/.test(
      goalLower
    ) &&
    !hasJD &&
    !hasExplicitCompany;

  // Attempt lightweight extraction of "at <Company>", "for <Company>", or "Research <Company>" if not explicitly provided
  let resolvedCompany = input.targetCompany.trim();
  if (!resolvedCompany && !isGeneralGuidance) {
    const atMatch = input.goal.match(
      /\b(?:[Aa]t|[Ff]or|[Rr]esearch|[Aa]bout)\s+([A-Z][A-Za-z0-9.&-]*(?:\s+[A-Z][A-Za-z0-9.&-]*){0,2})(?=\s+(?:for|role|position|internship|job|interview|requirements|team|with|on|next|in|,|\.|—)|$)/
    );
    if (atMatch?.[1]) {
      const candidateCo = atMatch[1].trim();
      if (candidateCo.length >= 2 && !/^(software|backend|frontend|fullstack|data|ml|ai)$/i.test(candidateCo)) {
        resolvedCompany = candidateCo;
      }
    }
  }

  let resolvedRole = input.targetRole.trim();
  if (!resolvedRole) {
    if (/backend/.test(goalLower)) resolvedRole = 'Backend Engineer';
    else if (/frontend/.test(goalLower)) resolvedRole = 'Frontend Engineer';
    else if (/full[- ]?stack/.test(goalLower)) resolvedRole = 'Full-Stack Engineer';
    else if (/data\s*(scientist|engineer|analyst)/.test(goalLower)) resolvedRole = 'Data / ML Engineer';
    else if (/software|swe|sde|developer|intern/.test(goalLower)) resolvedRole = 'Software Engineer';
    else if (snapshot.targetRoles[0]) resolvedRole = snapshot.targetRoles[0];
  }

  let intent: ExecutionPlan['intent'] = 'full_job_prep';
  if (isGeneralGuidance) {
    intent = 'general_career_guidance';
  } else if (mentionsResume && !mentionsInterview && !mentionsResearch && !hasJD) {
    intent = 'resume_focus';
  } else if (mentionsInterview && !mentionsResume) {
    intent = 'interview_focus';
  } else if (mentionsResearch && !mentionsResume && !mentionsInterview && !hasJD) {
    intent = 'company_research_focus';
  }

  const agentsSelected: ExecutionPlan['agentsSelected'] = [];
  const stepsPlanned: ExecutionPlan['stepsPlanned'] = [];
  const skippedModules: ExecutionPlan['skippedModules'] = [];

  const needHiringResearch =
    hasJD ||
    Boolean(resolvedCompany) ||
    Boolean(resolvedRole) ||
    intent === 'full_job_prep' ||
    intent === 'company_research_focus' ||
    intent === 'interview_focus';

  if (needHiringResearch) {
    agentsSelected.push('HiringResearchAgent');
    const toolNames: string[] = [];
    if (hasJD || resolvedRole) toolNames.push('job_description_analyzer');
    if (resolvedCompany && intent !== 'general_career_guidance' && intent !== 'resume_focus') {
      toolNames.push('company_research');
    } else if (!resolvedCompany) {
      skippedModules.push({
        module: 'Company Research',
        reason: 'No target company specified; focusing on role expectations and candidate readiness.',
      });
    } else {
      skippedModules.push({
        module: 'Company Research',
        reason: `Skipped for ${intent.replace(/_/g, ' ')} intent.`,
      });
    }
    stepsPlanned.push({
      id: 'hiring_research',
      agentName: 'HiringResearchAgent',
      toolNames,
      reason: hasJD
        ? 'Extract job requirements and benchmark against candidate evidence.'
        : `Assess general expectations for ${resolvedRole || 'target role'}${resolvedCompany ? ` and research ${resolvedCompany}` : ''}.`,
    });
  }

  const needResume =
    intent === 'full_job_prep' ||
    intent === 'resume_focus' ||
    intent === 'general_career_guidance' ||
    mentionsResume;

  if (needResume) {
    agentsSelected.push('ResumeSpecialistAgent');
    const toolNames = ['candidate_profile_retrieval', 'resume_parser_and_evaluator'];
    if (intent !== 'general_career_guidance' && (hasJD || resolvedRole)) {
      toolNames.push('resume_tailor');
    } else {
      skippedModules.push({
        module: 'Resume Tailoring Draft',
        reason: 'General guidance request does not require generating a job-specific tailored resume draft.',
      });
    }
    stepsPlanned.push({
      id: 'resume_specialist',
      agentName: 'ResumeSpecialistAgent',
      toolNames,
      reason: 'Evaluate candidate resume/projects against target role and draft factual improvements.',
    });
  } else {
    skippedModules.push({
      module: 'Resume Specialist',
      reason: 'User goal focuses on company/interview preparation rather than resume editing.',
    });
  }

  const needInterview =
    intent === 'full_job_prep' ||
    intent === 'interview_focus' ||
    mentionsInterview;

  if (needInterview) {
    agentsSelected.push('InterviewSpecialistAgent');
    const toolNames = ['interview_preparation'];
    if (intent === 'full_job_prep' || intent === 'interview_focus') {
      toolNames.push('battlecard_generator');
    }
    stepsPlanned.push({
      id: 'interview_specialist',
      agentName: 'InterviewSpecialistAgent',
      toolNames,
      reason: 'Prepare targeted technical/project/STAR questions and an interview-day battlecard.',
    });
  } else {
    skippedModules.push({
      module: 'Interview Preparation & Battlecard',
      reason:
        intent === 'general_career_guidance'
          ? 'Skipped interview battlecard for general career guidance request.'
          : 'Not requested in this focused workflow.',
    });
  }

  const missingInputsDetected: string[] = [];
  if (!snapshot.hasResumeText && !input.resumeText?.trim() && !input.uploadedResumeBase64) {
    missingInputsDetected.push('Resume document or raw resume text');
  }
  if (!hasExplicitRole && !snapshot.targetRoles.length && !resolvedRole) {
    missingInputsDetected.push('Target job role');
  }
  if (!hasJD) {
    missingInputsDetected.push('Full job description (using general role benchmarks where applicable)');
  }
  if (!resolvedCompany) {
    missingInputsDetected.push('Target company name');
  }

  return ExecutionPlanSchema.parse({
    intent,
    resolvedCompany,
    resolvedRole: resolvedRole || 'Software Engineer',
    agentsSelected,
    stepsPlanned,
    skippedModules,
    missingInputsDetected,
    planningSummary: `Planned ${agentsSelected.length} specialist agent(s) (${agentsSelected.join(', ')}) for "${intent.replace(/_/g, ' ')}"${resolvedCompany ? ` targeting ${resolvedCompany}` : ''}.`,
  });
}

async function planExecutionWithCoordinator(
  input: CoordinatorGoalInput,
  snapshot: CandidateContextSnapshot,
  deps?: CoordinatorDependencies
): Promise<ExecutionPlan> {
  if (deps?.planWithAi) {
    return deps.planWithAi({ input, snapshot });
  }

  // Deterministic baseline first guarantees fast, valid routing rules
  const heuristicPlan = buildDeterministicExecutionPlan(input, snapshot);

  // Enhance planning resolution with NVIDIA when its API key is available, while preserving safe bounds
  if (!isNvidiaApiKeyConfigured()) {
    return heuristicPlan;
  }

  try {
    const aiPlan = await generateStructuredJson<{
      intent: ExecutionPlan['intent'];
      resolvedCompany: string;
      resolvedRole: string;
      includeCompanyResearch: boolean;
      includeResumeSpecialist: boolean;
      includeResumeTailor: boolean;
      includeInterviewSpecialist: boolean;
      includeBattlecard: boolean;
      planningSummary: string;
    }>({
      systemInstruction: `You are the Central Career Coordinator Planner. Given the user's career goal, inputs, and candidate profile metadata, choose ONLY the necessary specialists and tools.
Rules:
- For general career guidance without a company or job posting, set includeCompanyResearch=false and includeBattlecard=false.
- For resume-only review requests without interview request, set includeInterviewSpecialist=false and includeBattlecard=false.
- For full job/company preparation, enable the relevant specialists.
- Never invent a company name if none is mentioned in the goal or inputs.`,
      contents: JSON.stringify({
        goal: input.goal,
        explicitCompany: input.targetCompany,
        explicitRole: input.targetRole,
        hasJobDescription: Boolean(input.jobDescription && input.jobDescription.length >= 40) || Boolean(input.jobSourceUrl),
        hasResumeProvided: Boolean(input.resumeText || input.uploadedResumeBase64 || snapshot.hasResumeText),
        candidateTargetRoles: snapshot.targetRoles,
        candidateCompleteness: snapshot.completenessPercentage,
      }),
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          intent: { type: Type.STRING },
          resolvedCompany: { type: Type.STRING },
          resolvedRole: { type: Type.STRING },
          includeCompanyResearch: { type: Type.BOOLEAN },
          includeResumeSpecialist: { type: Type.BOOLEAN },
          includeResumeTailor: { type: Type.BOOLEAN },
          includeInterviewSpecialist: { type: Type.BOOLEAN },
          includeBattlecard: { type: Type.BOOLEAN },
          planningSummary: { type: Type.STRING },
        },
        required: [
          'intent',
          'resolvedCompany',
          'resolvedRole',
          'includeCompanyResearch',
          'includeResumeSpecialist',
          'includeResumeTailor',
          'includeInterviewSpecialist',
          'includeBattlecard',
          'planningSummary',
        ],
      },
      thinkingLevel: ThinkingLevel.LOW,
    });

    const validIntents = new Set([
      'full_job_prep',
      'resume_focus',
      'interview_focus',
      'company_research_focus',
      'general_career_guidance',
    ]);
    const intent = validIntents.has(aiPlan.intent) ? aiPlan.intent : heuristicPlan.intent;
    const resolvedCompany = (input.targetCompany || aiPlan.resolvedCompany || heuristicPlan.resolvedCompany || '').trim();
    const resolvedRole = (input.targetRole || aiPlan.resolvedRole || heuristicPlan.resolvedRole || 'Software Engineer').trim();

    const agentsSelected: ExecutionPlan['agentsSelected'] = [];
    const stepsPlanned: ExecutionPlan['stepsPlanned'] = [];
    const skippedModules: ExecutionPlan['skippedModules'] = [];

    const hasJD = Boolean(input.jobDescription && input.jobDescription.trim().length >= 40) || Boolean(input.jobSourceUrl?.trim());
    const runCompanyResearch =
      Boolean(resolvedCompany) &&
      intent !== 'general_career_guidance' &&
      (aiPlan.includeCompanyResearch || intent === 'company_research_focus' || intent === 'full_job_prep' || intent === 'interview_focus');

    if (hasJD || resolvedRole || runCompanyResearch) {
      agentsSelected.push('HiringResearchAgent');
      const tools = ['job_description_analyzer'];
      if (runCompanyResearch) tools.push('company_research');
      else {
        skippedModules.push({
          module: 'Company Research',
          reason: resolvedCompany
            ? `Not required for ${intent.replace(/_/g, ' ')}.`
            : 'No target company specified.',
        });
      }
      stepsPlanned.push({
        id: 'hiring_research',
        agentName: 'HiringResearchAgent',
        toolNames: tools,
        reason: hasJD
          ? 'Analyze supplied job posting and align with candidate profile.'
          : `Benchmark ${resolvedRole}${resolvedCompany ? ` and research ${resolvedCompany}` : ''}.`,
      });
    }

    if (aiPlan.includeResumeSpecialist || intent === 'resume_focus' || intent === 'full_job_prep' || intent === 'general_career_guidance') {
      agentsSelected.push('ResumeSpecialistAgent');
      const tools = ['candidate_profile_retrieval', 'resume_parser_and_evaluator'];
      const shouldTailor = (aiPlan.includeResumeTailor || intent === 'resume_focus' || intent === 'full_job_prep') && intent !== 'general_career_guidance';
      if (shouldTailor) tools.push('resume_tailor');
      else {
        skippedModules.push({
          module: 'Resume Tailoring Draft',
          reason: 'Skipped tailoring draft for general career guidance.',
        });
      }
      stepsPlanned.push({
        id: 'resume_specialist',
        agentName: 'ResumeSpecialistAgent',
        toolNames: tools,
        reason: 'Evaluate candidate resume and generate factual improvement guidance.',
      });
    } else {
      skippedModules.push({
        module: 'Resume Specialist',
        reason: 'Skipped because goal focuses on company research or interview prep.',
      });
    }

    if ((aiPlan.includeInterviewSpecialist || intent === 'interview_focus' || intent === 'full_job_prep') && intent !== 'general_career_guidance') {
      agentsSelected.push('InterviewSpecialistAgent');
      const tools = ['interview_preparation'];
      if (aiPlan.includeBattlecard || intent === 'full_job_prep' || intent === 'interview_focus') {
        tools.push('battlecard_generator');
      }
      stepsPlanned.push({
        id: 'interview_specialist',
        agentName: 'InterviewSpecialistAgent',
        toolNames: tools,
        reason: 'Generate tailored interview preparation and compact interview-day battlecard.',
      });
    } else {
      skippedModules.push({
        module: 'Interview Preparation & Battlecard',
        reason: 'Skipped because goal does not require interview preparation.',
      });
    }

    return ExecutionPlanSchema.parse({
      intent,
      resolvedCompany,
      resolvedRole,
      agentsSelected,
      stepsPlanned,
      skippedModules,
      missingInputsDetected: heuristicPlan.missingInputsDetected,
      planningSummary: aiPlan.planningSummary || heuristicPlan.planningSummary,
    });
  } catch {
    return heuristicPlan;
  }
}

export class CoordinatorRunManager {
  private activeRuns = new Map<string, ActiveRunEntry>();
  private inFlightHashes = new Map<string, string>();

  async startRun(params: {
    uid: string;
    idToken?: string;
    email?: string;
    displayName?: string;
    rawInput: unknown;
    deps?: CoordinatorDependencies;
  }): Promise<{ run: AgentRunRecord; deduplicated: boolean }> {
    const input = CoordinatorGoalInputSchema.parse(params.rawInput);
    const requestHash = computeRequestHash(params.uid, input);

    // Duplicate concurrent workflow protection
    if (!input.forceNew) {
      const existingRunId = this.inFlightHashes.get(requestHash);
      if (existingRunId) {
        const existingEntry = this.activeRuns.get(existingRunId);
        if (existingEntry && (existingEntry.record.status === 'queued' || existingEntry.record.status === 'running')) {
          return { run: existingEntry.record, deduplicated: true };
        }
      }
    }

    const runId = makeSafeDocId('run');
    const startedAt = new Date().toISOString();
    const initialRecord: AgentRunRecord = {
      id: runId,
      ownerId: params.uid,
      requestHash,
      goal: input.goal,
      targetCompany: input.targetCompany,
      targetRole: input.targetRole,
      deadline: input.deadline,
      status: 'queued',
      currentPhase: 'Queued for Career Coordinator',
      executionPlan: null,
      contextSnapshot: null,
      traceEvents: [],
      specialistResults: {},
      consolidatedReport: null,
      startedAt,
    };

    const entry: ActiveRunEntry = {
      record: initialRecord,
      controller: new AbortController(),
      subscribers: new Set(),
      idToken: params.idToken,
      persistChain: Promise.resolve(),
    };

    this.activeRuns.set(runId, entry);
    this.inFlightHashes.set(requestHash, runId);

    // Persist initial queued run BEFORE launching background execution
    if (!params.deps?.skipFirestorePersistence) {
      await commitFirestoreDocRest(
        '',
        `users/${params.uid}/agentRuns/${runId}`,
        this.toFirestorePayload(initialRecord),
        { isCreate: true }
      );
    }

    // Launch LangGraph coordinator asynchronously so caller gets runId / SSE stream immediately
    void this.executeCoordinatorGraph(entry, {
      uid: params.uid,
      idToken: params.idToken,
      email: params.email,
      displayName: params.displayName,
      input,
      deps: params.deps,
    });

    return { run: initialRecord, deduplicated: false };
  }

  subscribe(runId: string, uid: string, subscriber: RunSubscriber): (() => void) | null {
    const entry = this.activeRuns.get(runId);
    if (!entry || entry.record.ownerId !== uid) {
      return null;
    }
    entry.subscribers.add(subscriber);
    return () => {
      entry.subscribers.delete(subscriber);
    };
  }

  async waitForCompletion(runId: string, uid: string): Promise<AgentRunRecord | null> {
    const entry = this.activeRuns.get(runId);
    if (!entry || entry.record.ownerId !== uid) return null;
    if (!['queued', 'running'].includes(entry.record.status)) {
      await entry.persistChain;
      return entry.record;
    }
    return new Promise((resolve) => {
      const unsub = this.subscribe(runId, uid, (msg) => {
        if (msg.event === 'complete' || msg.event === 'error') {
          unsub?.();
          void entry.persistChain.then(() => resolve(entry.record));
        }
      });
    });
  }

  async getRun(uid: string, runId: string, idToken?: string): Promise<AgentRunRecord | null> {
    const active = this.activeRuns.get(runId);
    if (active) {
      if (active.record.ownerId !== uid) {
        return null;
      }
      return active.record;
    }

    const doc = await getFirestoreDocRest<AgentRunRecord>('', `users/${uid}/agentRuns/${runId}`);
    if (!doc || doc.ownerId !== uid) {
      return null;
    }
    return doc;
  }

  async listRuns(uid: string, idToken?: string): Promise<AgentRunRecord[]> {
    const map = new Map<string, AgentRunRecord>();
    {
      const docs = await listFirestoreDocsRest<AgentRunRecord>('', `users/${uid}/agentRuns`, 30);
      for (const d of docs) {
        if (d.ownerId === uid) {
          map.set(d.id, d);
        }
      }
    }
    for (const entry of this.activeRuns.values()) {
      if (entry.record.ownerId === uid) {
        map.set(entry.record.id, entry.record);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      String(b.startedAt || '').localeCompare(String(a.startedAt || ''))
    );
  }

  async cancelRun(uid: string, runId: string, idToken?: string): Promise<AgentRunRecord | null> {
    const entry = this.activeRuns.get(runId);
    if (!entry) {
      const existing = await this.getRun(uid, runId, idToken);
      return existing;
    }
    if (entry.record.ownerId !== uid) {
      return null;
    }
    if (entry.record.status === 'queued' || entry.record.status === 'running') {
      entry.controller.abort();
      entry.record.status = 'cancelled';
      entry.record.currentPhase = 'Cancelled by user';
      entry.record.completedAt = new Date().toISOString();
      this.appendTrace(entry, {
        type: 'failure',
        agentName: 'CareerCoordinatorAgent',
        summary: 'Execution cancelled by user.',
        status: 'failed',
      });
      this.inFlightHashes.delete(entry.record.requestHash);
      this.broadcast(entry, 'status', {
        status: entry.record.status,
        currentPhase: entry.record.currentPhase,
      });
      this.broadcast(entry, 'complete', entry.record);
      await this.persistRunUpdate(entry, idToken || entry.idToken);
    }
    return entry.record;
  }

  async updateResumeDraftDecision(params: {
    uid: string;
    runId: string;
    decision: 'approved' | 'rejected';
    savedResumeId?: string;
    idToken?: string;
  }): Promise<AgentRunRecord | null> {
    const run = await this.getRun(params.uid, params.runId, params.idToken);
    if (!run || run.ownerId !== params.uid || !run.consolidatedReport) {
      return null;
    }

    const updatedReport: ConsolidatedReport = {
      ...run.consolidatedReport,
      resumeDraftStatus: params.decision,
      ...(params.savedResumeId ? { savedResumeId: params.savedResumeId } : {}),
    };
    run.consolidatedReport = updatedReport;

    const entry = this.activeRuns.get(params.runId);
    if (entry && entry.record.ownerId === params.uid) {
      entry.record.consolidatedReport = updatedReport;
    }

    await commitFirestoreDocRest(
      '',
      `users/${params.uid}/agentRuns/${params.runId}`,
      {
        ownerId: params.uid,
        goal: run.goal,
        status: run.status,
        consolidatedReport: updatedReport,
      },
      {
        isCreate: false,
        updateMaskFields: ['consolidatedReport'],
      }
    );

    return run;
  }

  private appendTrace(
    entry: ActiveRunEntry,
    event: Omit<AgentTraceEvent, 'id' | 'timestamp'> & { id?: string }
  ) {
    if (entry.record.traceEvents.length >= MAX_TRACE_EVENTS) return;
    const full: AgentTraceEvent = {
      id: event.id || makeSafeDocId('trc'),
      timestamp: new Date().toISOString(),
      type: event.type,
      agentName: event.agentName,
      ...(event.toolName ? { toolName: event.toolName } : {}),
      summary: event.summary.slice(0, 600),
      status: event.status,
      ...(event.detail ? { detail: event.detail.slice(0, 1000) } : {}),
    };
    entry.record.traceEvents = [...entry.record.traceEvents, full];
    this.broadcast(entry, 'trace', full);
  }

  private broadcast(
    entry: ActiveRunEntry,
    event: 'trace' | 'status' | 'complete' | 'error',
    data: unknown
  ) {
    for (const sub of entry.subscribers) {
      try {
        sub({ event, data });
      } catch {
        // Ignore disconnected stream errors
      }
    }
  }

  private toFirestorePayload(record: AgentRunRecord): Record<string, unknown> {
    return {
      ownerId: record.ownerId,
      requestHash: record.requestHash,
      goal: record.goal.slice(0, 3000),
      targetCompany: record.targetCompany.slice(0, 160),
      targetRole: record.targetRole.slice(0, 160),
      deadline: record.deadline.slice(0, 120),
      status: AgentRunStatusSchema.parse(record.status),
      currentPhase: record.currentPhase.slice(0, 120),
      ...(record.executionPlan ? { executionPlan: record.executionPlan } : {}),
      ...(record.contextSnapshot ? { contextSnapshot: record.contextSnapshot } : {}),
      traceEvents: record.traceEvents.slice(0, MAX_TRACE_EVENTS),
      specialistResults: record.specialistResults,
      ...(record.consolidatedReport ? { consolidatedReport: record.consolidatedReport } : {}),
      ...(record.error ? { error: record.error.slice(0, 2000) } : {}),
      startedAt: record.startedAt,
      ...(record.completedAt ? { completedAt: record.completedAt } : {}),
    };
  }

  private persistRunUpdate(entry: ActiveRunEntry, idToken?: string, skip?: boolean): Promise<void> {
    if (skip) return Promise.resolve();
    const recordSnapshot = structuredClone(entry.record);
    entry.persistChain = entry.persistChain
      .then(async () => {
        const updateMaskFields = [
          'status',
          'currentPhase',
          'traceEvents',
          'specialistResults',
          ...(recordSnapshot.executionPlan ? ['executionPlan'] : []),
          ...(recordSnapshot.contextSnapshot ? ['contextSnapshot'] : []),
          ...(recordSnapshot.consolidatedReport ? ['consolidatedReport'] : []),
          ...(recordSnapshot.error ? ['error'] : []),
          ...(recordSnapshot.completedAt ? ['completedAt'] : []),
        ];
        await commitFirestoreDocRest(
          '',
          `users/${recordSnapshot.ownerId}/agentRuns/${recordSnapshot.id}`,
          this.toFirestorePayload(recordSnapshot),
          {
            isCreate: false,
            updateMaskFields,
          }
        );
      })
      .catch((err) => {
        console.error('Failed to persist agent run update:', err);
      });
    return entry.persistChain;
  }

  private async executeCoordinatorGraph(
    entry: ActiveRunEntry,
    ctx: {
      uid: string;
      idToken?: string;
      email?: string;
      displayName?: string;
      input: CoordinatorGoalInput;
      deps?: CoordinatorDependencies;
    }
  ) {
    const signal = entry.controller.signal;
    const skipFs = Boolean(ctx.deps?.skipFirestorePersistence);
    const emitTrace = (ev: Omit<AgentTraceEvent, 'id' | 'timestamp'> & { id?: string }) => {
      if (signal.aborted && ev.summary !== 'Execution cancelled by user.') return;
      this.appendTrace(entry, ev);
    };

    const setPhase = (phase: string, status: AgentRunStatus = 'running') => {
      if (signal.aborted) return;
      entry.record.status = status;
      entry.record.currentPhase = phase;
      this.broadcast(entry, 'status', { status, currentPhase: phase });
    };

    const checkStepLimit = (state: CoordinatorStateType) => {
      if (state.stepCount >= MAX_GRAPH_STEPS) {
        throw new Error(`Coordinator reached maximum bounded step limit (${MAX_GRAPH_STEPS}).`);
      }
      throwIfAborted(signal);
    };

    try {
      setPhase('Retrieving authenticated candidate profile context', 'running');
      void this.persistRunUpdate(entry, ctx.idToken, skipFs);

      const graph = new StateGraph(CoordinatorAnnotation)
        .addNode('understand_and_retrieve', async (state) => {
          checkStepLimit(state);
          emitTrace({
            type: 'tool_call',
            agentName: 'CareerCoordinatorAgent',
            toolName: 'candidate_profile_retrieval',
            summary: 'Retrieving authenticated candidate profile and normalizing shared context snapshot.',
            status: 'running',
          });

          const retrieveFn = ctx.deps?.retrieveContext || retrieveAuthenticatedCandidateContext;
          const snapshot = await retrieveFn({
            uid: state.uid,
            idToken: ctx.idToken,
            fallbackEmail: ctx.email,
            fallbackName: ctx.displayName,
          });

          entry.record.contextSnapshot = snapshot;
          this.broadcast(entry, 'status', {
            status: entry.record.status,
            currentPhase: entry.record.currentPhase,
            contextSnapshot: snapshot,
          });
          emitTrace({
            type: 'observation',
            agentName: 'CareerCoordinatorAgent',
            toolName: 'candidate_profile_retrieval',
            summary: snapshot.hasProfile
              ? `Loaded profile snapshot v${snapshot.profileVersion} (${snapshot.completenessPercentage}% complete, ${snapshot.projects.length} projects, ${snapshot.hasResumeText ? 'resume text present' : 'no resume text'}).`
              : 'No saved candidate profile found yet; missing fields flagged.',
            status: 'completed',
          });

          return {
            snapshot,
            stepCount: state.stepCount + 1,
          };
        })
        .addNode('plan_execution', async (state) => {
          checkStepLimit(state);
          setPhase('Planning dynamic specialist workflow');
          const snapshot = state.snapshot!;

          emitTrace({
            type: 'planning',
            agentName: 'CareerCoordinatorAgent',
            summary: 'Evaluating goal intent, available inputs, and missing context to select specialists.',
            status: 'running',
          });

          const plan = await planExecutionWithCoordinator(state.input, snapshot, ctx.deps);
          entry.record.executionPlan = plan;
          this.broadcast(entry, 'status', {
            status: entry.record.status,
            currentPhase: entry.record.currentPhase,
            executionPlan: plan,
          });

          emitTrace({
            type: 'decision',
            agentName: 'CareerCoordinatorAgent',
            summary: plan.planningSummary,
            status: 'completed',
            detail:
              plan.skippedModules.length > 0
                ? `Skipped: ${plan.skippedModules.map((s) => `${s.module} (${s.reason})`).join(' | ')}`
                : undefined,
          });

          void this.persistRunUpdate(entry, ctx.idToken, skipFs);
          return {
            plan,
            stepCount: state.stepCount + 1,
          };
        })
        .addNode('delegate_hiring_research', async (state) => {
          checkStepLimit(state);
          const plan = state.plan!;
          const snapshot = state.snapshot!;
          setPhase('Delegating to Hiring Research Agent');

          const hiringStep = plan.stepsPlanned.find((s) => s.agentName === 'HiringResearchAgent');
          const includeCompanyResearch = Boolean(hiringStep?.toolNames.includes('company_research'));
          const includeJobAnalysis = Boolean(hiringStep?.toolNames.includes('job_description_analyzer'));

          const outcome = await runHiringResearchSpecialist({
            snapshot,
            input: state.input,
            resolvedCompany: plan.resolvedCompany,
            resolvedRole: plan.resolvedRole,
            includeCompanyResearch,
            includeJobAnalysis,
            ctx: { signal },
            emitTrace,
            overrides: ctx.deps?.toolOverrides,
          });

          entry.record.specialistResults.hiringResearch = outcome;
          void this.persistRunUpdate(entry, ctx.idToken, skipFs);

          return {
            hiringOutcome: outcome,
            stepCount: state.stepCount + 1,
          };
        })
        .addNode('observe_and_adapt', async (state) => {
          checkStepLimit(state);
          const plan = state.plan!;
          const hiring = state.hiringOutcome;
          const job = hiring?.data?.jobAnalysis;

          let nextPlan = plan;
          if (job) {
            const refinedCompany =
              job.companyName && !job.companyName.includes('Unspecified')
                ? job.companyName
                : plan.resolvedCompany;
            const refinedRole = job.jobTitle || plan.resolvedRole;
            if (refinedCompany !== plan.resolvedCompany || refinedRole !== plan.resolvedRole) {
              nextPlan = {
                ...plan,
                resolvedCompany: refinedCompany,
                resolvedRole: refinedRole,
              };
              entry.record.executionPlan = nextPlan;
              this.broadcast(entry, 'status', {
                status: entry.record.status,
                currentPhase: entry.record.currentPhase,
                executionPlan: nextPlan,
              });
            }
          }

          const notes: string[] = [];
          if (job) {
            notes.push(
              `${job.comparison.matchingSkills.length} demonstrated skills, ${job.comparison.missingSkills.length} gaps`
            );
          }
          if (hiring?.warnings.length) {
            notes.push(hiring.warnings.join('; '));
          }

          emitTrace({
            type: 'decision',
            agentName: 'CareerCoordinatorAgent',
            summary: `Observed hiring context (${notes.join(' · ') || 'ready'}). Dispatching downstream specialist(s).`,
            status: 'completed',
          });

          return {
            plan: nextPlan,
            stepCount: state.stepCount + 1,
          };
        })
        .addNode('delegate_parallel_specialists', async (state) => {
          checkStepLimit(state);
          const plan = state.plan!;
          const snapshot = state.snapshot!;
          const jobAnalysis = state.hiringOutcome?.data?.jobAnalysis || null;
          const companyResearch = state.hiringOutcome?.data?.companyResearch || null;

          const runResume = plan.agentsSelected.includes('ResumeSpecialistAgent');
          const runInterview =
            plan.agentsSelected.includes('InterviewSpecialistAgent') && Boolean(jobAnalysis);

          if (!runResume && !runInterview) {
            return { stepCount: state.stepCount + 1 };
          }

          const activeNames = [
            ...(runResume ? ['ResumeSpecialistAgent'] : []),
            ...(runInterview ? ['InterviewSpecialistAgent'] : []),
          ];
          setPhase(`Running ${activeNames.join(' & ')} concurrently`);

          const resumeStep = plan.stepsPlanned.find((s) => s.agentName === 'ResumeSpecialistAgent');
          const interviewStep = plan.stepsPlanned.find((s) => s.agentName === 'InterviewSpecialistAgent');

          const [resumeSettled, interviewSettled] = await Promise.allSettled([
            runResume
              ? runResumeSpecialist({
                  snapshot,
                  input: state.input,
                  jobAnalysis,
                  resolvedCompany: plan.resolvedCompany,
                  resolvedRole: plan.resolvedRole,
                  generateTailoredDraft: Boolean(resumeStep?.toolNames.includes('resume_tailor')),
                  ctx: { signal },
                  emitTrace,
                  overrides: ctx.deps?.toolOverrides,
                })
              : Promise.resolve(null),
            runInterview && jobAnalysis
              ? runInterviewSpecialist({
                  snapshot,
                  jobAnalysis,
                  companyResearch,
                  includeBattlecard: Boolean(interviewStep?.toolNames.includes('battlecard_generator')),
                  ctx: { signal },
                  emitTrace,
                  overrides: ctx.deps?.toolOverrides,
                })
              : Promise.resolve(null),
          ]);

          throwIfAborted(signal);

          let resumeOutcome = state.resumeOutcome;
          if (resumeSettled.status === 'fulfilled' && resumeSettled.value) {
            resumeOutcome = resumeSettled.value;
          } else if (resumeSettled.status === 'rejected') {
            const msg = resumeSettled.reason instanceof Error ? resumeSettled.reason.message : 'Resume specialist crashed.';
            emitTrace({
              type: 'failure',
              agentName: 'ResumeSpecialistAgent',
              summary: `Resume Specialist failed (${msg}); preserving other specialists' results.`,
              status: 'failed',
            });
            resumeOutcome = {
              agentName: 'ResumeSpecialistAgent',
              status: 'failed',
              data: { evaluation: null, tailoredDraft: null },
              errors: [msg],
              warnings: [],
            };
          }

          let interviewOutcome = state.interviewOutcome;
          if (interviewSettled.status === 'fulfilled' && interviewSettled.value) {
            interviewOutcome = interviewSettled.value;
          } else if (interviewSettled.status === 'rejected') {
            const msg = interviewSettled.reason instanceof Error ? interviewSettled.reason.message : 'Interview specialist crashed.';
            emitTrace({
              type: 'failure',
              agentName: 'InterviewSpecialistAgent',
              summary: `Interview Specialist failed (${msg}); preserving other specialists' results.`,
              status: 'failed',
            });
            interviewOutcome = {
              agentName: 'InterviewSpecialistAgent',
              status: 'failed',
              data: { interviewPrep: null, battlecard: null },
              errors: [msg],
              warnings: [],
            };
          }

          if (resumeOutcome) entry.record.specialistResults.resumeSpecialist = resumeOutcome;
          if (interviewOutcome) entry.record.specialistResults.interviewSpecialist = interviewOutcome;
          void this.persistRunUpdate(entry, ctx.idToken, skipFs);

          return {
            resumeOutcome,
            interviewOutcome,
            stepCount: state.stepCount + 1,
          };
        })
        .addNode('generate_report_and_persist', async (state) => {
          checkStepLimit(state);
          setPhase('Synthesizing consolidated career preparation report');

          emitTrace({
            type: 'tool_call',
            agentName: 'CareerCoordinatorAgent',
            toolName: 'report_generator',
            summary: 'Synthesizing specialist outputs into consolidated preparation report.',
            status: 'running',
          });

          const warnings = [
            ...(state.hiringOutcome?.warnings || []),
            ...(state.hiringOutcome?.errors || []),
            ...(state.resumeOutcome?.warnings || []),
            ...(state.resumeOutcome?.errors || []),
            ...(state.interviewOutcome?.warnings || []),
            ...(state.interviewOutcome?.errors || []),
          ];

          const report = await toolReportGenerator(
            {
              goal: state.input.goal,
              plan: state.plan!,
              snapshot: state.snapshot!,
              jobAnalysis: state.hiringOutcome?.data?.jobAnalysis || null,
              companyResearch: state.hiringOutcome?.data?.companyResearch || null,
              resumeFeedback: state.resumeOutcome?.data?.evaluation || null,
              tailoredResumeDraft: state.resumeOutcome?.data?.tailoredDraft || null,
              interviewPreparation: state.interviewOutcome?.data?.interviewPrep || null,
              battlecard: state.interviewOutcome?.data?.battlecard || null,
              warnings,
            },
            { signal },
            ctx.deps?.toolOverrides
          );

          const outcomes = [state.hiringOutcome, state.resumeOutcome, state.interviewOutcome].filter(
            Boolean
          ) as SpecialistOutcome<unknown>[];
          const allFailed = outcomes.length > 0 && outcomes.every((o) => o.status === 'failed');
          const anyDegraded = outcomes.some(
            (o) => o.status === 'failed' || o.status === 'partially_completed' || o.errors.length > 0 || o.warnings.length > 0
          );

          const finalStatus: AgentRunStatus = allFailed
            ? 'failed'
            : anyDegraded
              ? 'partially_completed'
              : 'completed';

          entry.record.consolidatedReport = report;
          entry.record.status = finalStatus;
          entry.record.currentPhase =
            finalStatus === 'completed'
              ? 'Completed'
              : finalStatus === 'partially_completed'
                ? 'Partially Completed'
                : 'Failed';
          entry.record.completedAt = new Date().toISOString();

          // Persist BEFORE emitting completion event!
          await this.persistRunUpdate(entry, ctx.idToken, skipFs);

          emitTrace({
            type: 'observation',
            agentName: 'CareerCoordinatorAgent',
            toolName: 'report_generator',
            summary: `Consolidated report persisted (${report.recommendedNextActions.length} next actions).`,
            status: 'completed',
          });

          emitTrace({
            type: finalStatus === 'failed' ? 'failure' : 'completion',
            agentName: 'CareerCoordinatorAgent',
            summary: `Career Coordinator finished with status: ${finalStatus.replace('_', ' ')}.`,
            status: finalStatus === 'failed' ? 'failed' : 'completed',
          });

          return {
            consolidatedReport: report,
            finalStatus,
            stepCount: state.stepCount + 1,
          };
        })
        .addEdge(START, 'understand_and_retrieve')
        .addEdge('understand_and_retrieve', 'plan_execution')
        .addConditionalEdges('plan_execution', (state) => {
          if (state.plan?.agentsSelected.includes('HiringResearchAgent')) {
            return 'delegate_hiring_research';
          }
          return 'delegate_parallel_specialists';
        })
        .addEdge('delegate_hiring_research', 'observe_and_adapt')
        .addEdge('observe_and_adapt', 'delegate_parallel_specialists')
        .addEdge('delegate_parallel_specialists', 'generate_report_and_persist')
        .addEdge('generate_report_and_persist', END)
        .compile();

      await graph.invoke({
        runId: entry.record.id,
        uid: ctx.uid,
        input: ctx.input,
        snapshot: null,
        plan: null,
        hiringOutcome: null,
        resumeOutcome: null,
        interviewOutcome: null,
        consolidatedReport: null,
        stepCount: 0,
        finalStatus: 'running',
        errorMessage: '',
      });

      this.broadcast(entry, 'status', {
        status: entry.record.status,
        currentPhase: entry.record.currentPhase,
      });
      this.broadcast(entry, 'complete', entry.record);
    } catch (err) {
      if (signal.aborted || (err instanceof Error && err.message.includes('cancelled'))) {
        entry.record.status = 'cancelled';
        entry.record.currentPhase = 'Cancelled by user';
        entry.record.completedAt = entry.record.completedAt || new Date().toISOString();
      } else {
        const msg = err instanceof Error ? err.message : 'Coordinator workflow failed unexpectedly.';
        entry.record.status = 'failed';
        entry.record.currentPhase = 'Failed';
        entry.record.error = msg;
        entry.record.completedAt = new Date().toISOString();
        this.appendTrace(entry, {
          type: 'failure',
          agentName: 'CareerCoordinatorAgent',
          summary: msg,
          status: 'failed',
        });
        this.broadcast(entry, 'error', { error: msg });
      }
      await this.persistRunUpdate(entry, ctx.idToken, skipFs);
      this.broadcast(entry, 'complete', entry.record);
    } finally {
      this.inFlightHashes.delete(entry.record.requestHash);
    }
  }
}

export const coordinatorManager = new CoordinatorRunManager();
