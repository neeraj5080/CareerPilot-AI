import type {
  AgentRunRecord,
  AgentThread,
  Battlecard,
  CandidateProfile,
  CompanyResearchReport,
  InterviewSession,
  JobAnalysis,
  ResearchSource,
  ResumeVersion,
} from '../types/career.ts';
import { computeProfileCompletion, sanitizeExternalUrl } from './validation.ts';

export type QuickActionKey =
  | 'research_company'
  | 'tailor_resume'
  | 'prepare_interview'
  | 'build_battlecard';

export interface QuickActionCardConfig {
  id: QuickActionKey;
  title: string;
  description: string;
  prompt: string;
}

export const QUICK_ACTION_CARDS: QuickActionCardConfig[] = [
  {
    id: 'research_company',
    title: 'Analyze Job Requirements',
    description: 'Extract role requirements and compare them with your profile; live company research is unavailable.',
    prompt: 'Analyze the supplied job description for a Software Engineer Intern role and identify required skills, responsibilities, keywords, and preparation priorities. Do not invent current company facts or sources.',
  },
  {
    id: 'tailor_resume',
    title: 'Tailor My Resume',
    description: 'Audit keyword alignment and build a factual side-by-side tailored draft.',
    prompt: 'Review my resume against Backend Engineer requirements, identify missing evidence, and produce a factual tailored resume draft.',
  },
  {
    id: 'prepare_interview',
    title: 'Prepare for an Interview',
    description: 'Generate Technical, Project, HR, Company, and STAR practice questions.',
    prompt: 'Prepare me for a technical and behavioral interview for a Full-Stack Software Engineer role, including project deep-dive questions and STAR prompts.',
  },
  {
    id: 'build_battlecard',
    title: 'Build a Battlecard',
    description: 'Compile a focused interview-day brief with talking points and checklist.',
    prompt: 'Build an interview-day battlecard for a Backend Software Engineer role at Datadog with matching project talking points and questions to ask.',
  },
];

export function buildQuickActionPrompt(
  cardId: QuickActionKey,
  opts?: {
    targetCompany?: string;
    targetRole?: string;
    profile?: CandidateProfile | null;
  }
): string {
  const company = opts?.targetCompany?.trim() || '';
  const role = opts?.targetRole?.trim() || opts?.profile?.targetRoles?.[0]?.trim() || '';

  switch (cardId) {
    case 'research_company': {
      const targetCo = company || 'Stripe';
      const targetRl = role || 'Software Engineer';
      return `Research ${targetCo} for a ${targetRl} role — summarize engineering stack, recent initiatives, and likely hiring priorities with cited sources.`;
    }
    case 'tailor_resume': {
      const targetRl = role || 'Backend Engineer';
      const coClause = company ? ` at ${company}` : '';
      return `Review my resume against ${targetRl}${coClause} requirements, identify missing evidence, and produce a factual tailored resume draft.`;
    }
    case 'prepare_interview': {
      const targetRl = role || 'Full-Stack Software Engineer';
      const coClause = company ? ` at ${company}` : '';
      return `Prepare me for a technical and behavioral interview for a ${targetRl}${coClause} role, including project deep-dive questions and STAR prompts.`;
    }
    case 'build_battlecard': {
      const targetCo = company || 'Datadog';
      const targetRl = role || 'Backend Software Engineer';
      return `Build an interview-day battlecard for a ${targetRl} role at ${targetCo} with matching project talking points and questions to ask.`;
    }
  }
}

export interface ProfileConnectionSummary {
  isConnected: boolean;
  isLoading: boolean;
  candidateName: string;
  compactSummary: string;
  completionPercentage: number;
}

export function deriveProfileConnectionState(
  profile: CandidateProfile | null,
  loadingData: boolean
): ProfileConnectionSummary {
  const isLoading = loadingData && !profile;
  if (!profile) {
    return {
      isConnected: false,
      isLoading,
      candidateName: '',
      compactSummary: '',
      completionPercentage: 0,
    };
  }

  const totalSkills =
    (profile.programmingLanguages?.length || 0) +
    (profile.frameworksAndTools?.length || 0) +
    (profile.technicalSkills?.length || 0);
  const projectCount = profile.projects?.length || 0;
  const experienceCount = profile.experiences?.length || 0;

  const hasValidProfile = Boolean(
    profile.fullName?.trim() ||
      profile.headline?.trim() ||
      profile.rawResumeText?.trim() ||
      projectCount > 0 ||
      experienceCount > 0 ||
      totalSkills > 0
  );

  if (!hasValidProfile) {
    return {
      isConnected: false,
      isLoading,
      candidateName: '',
      compactSummary: '',
      completionPercentage: 0,
    };
  }

  const completion = computeProfileCompletion(profile);
  const parts: string[] = [];
  if (profile.headline?.trim()) {
    parts.push(profile.headline.trim());
  } else if (profile.targetRoles?.[0]?.trim()) {
    parts.push(`Target: ${profile.targetRoles[0].trim()}`);
  }
  if (totalSkills > 0) parts.push(`${totalSkills} skills`);
  if (projectCount > 0) parts.push(`${projectCount} project${projectCount === 1 ? '' : 's'}`);
  if (experienceCount > 0) parts.push(`${experienceCount} exp`);
  parts.push(`${completion.percentage}% complete`);

  return {
    isConnected: true,
    isLoading: false,
    candidateName: profile.fullName?.trim() || '',
    compactSummary: parts.join(' · '),
    completionPercentage: completion.percentage,
  };
}

export interface ExtractedChatHints {
  cleanMessage: string;
  detectedUrl: string;
  inferredCompany: string;
  inferredRole: string;
  isFollowUpQuestion: boolean;
}

const URL_REGEX = /https?:\/\/[^\s<>"')]+/i;

export function extractChatContext(
  message: string,
  activeThread?: AgentThread | null,
  activeRun?: AgentRunRecord | null
): ExtractedChatHints {
  const cleanMessage = message.trim();
  const urlMatch = cleanMessage.match(URL_REGEX);
  const detectedUrl = urlMatch ? sanitizeExternalUrl(urlMatch[0]) || '' : '';

  // Heuristic company extraction ("at <Company>", "for <Company>", or "Research <Company>")
  let inferredCompany = activeThread?.targetCompany || activeRun?.executionPlan?.resolvedCompany || activeRun?.targetCompany || '';
  const atCompanyMatch = cleanMessage.match(
    /\b(?:at|for|research|about)\s+([A-Z][A-Za-z0-9.&-]*(?:\s+[A-Z][A-Za-z0-9.&-]*){0,2})(?=\s+(?:for|role|position|interview|team|with|on|next|in|,|\.)|$)/i
  );
  if (
    atCompanyMatch?.[1] &&
    !['Software', 'Backend', 'Frontend', 'Full', 'Engineer', 'Intern', 'Developer', 'My', 'An', 'The', 'A', 'Company'].includes(
      atCompanyMatch[1]
    )
  ) {
    inferredCompany = atCompanyMatch[1].trim();
  }

  let inferredRole = activeThread?.targetRole || activeRun?.executionPlan?.resolvedRole || activeRun?.targetRole || '';
  const roleMatch = cleanMessage.match(
    /\b((?:Senior|Junior|Staff|Principal|Backend|Frontend|Full[-\s]?Stack|Software|Platform|Data|ML|AI|Cloud|DevOps|Systems|Product)\s+(?:Engineer|Developer|Architect|Intern|Scientist|Analyst)(?:\s+Intern)?)\b/i
  );
  if (roleMatch?.[1]) {
    inferredRole = roleMatch[1].trim();
  }

  // Detect purely conversational follow-ups when an active run already exists and no new URL / file / major workflow command is supplied
  const lower = cleanMessage.toLowerCase();
  const isWorkflowTrigger =
    Boolean(detectedUrl) ||
    /\b(research|tailor|analyze|analysis|generate|build|prepare|battlecard|create|evaluate|run|review my resume)\b/i.test(
      lower
    ) ||
    cleanMessage.length > 220;

  const isFollowUpQuestion =
    Boolean(activeRun?.consolidatedReport) &&
    !isWorkflowTrigger &&
    (cleanMessage.endsWith('?') ||
      /^(what|why|how|which|when|should|can|could|would|explain|clarify|compare|tell me)\b/i.test(lower));

  return {
    cleanMessage,
    detectedUrl,
    inferredCompany,
    inferredRole,
    isFollowUpQuestion,
  };
}

export type WorkspaceFileKind =
  | 'uploaded_resume'
  | 'candidate_profile'
  | 'tailored_resume'
  | 'company_research'
  | 'job_analysis'
  | 'interview_prep'
  | 'battlecard';

export interface WorkspaceFileItem {
  id: string;
  kind: WorkspaceFileKind;
  title: string;
  subtitle: string;
  updatedAtLabel: string;
  storageCollection?: 'resumes' | 'research' | 'jobs' | 'interviews' | 'battlecards';
  docId?: string;
  canRename?: boolean;
  canDelete?: boolean;
  canExportPdf?: boolean;
  payload: unknown;
}

function formatAnyTimestamp(ts: unknown): string {
  if (!ts) return 'Recent';
  if (typeof ts === 'string') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? 'Recent' : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
    const sec = Number((ts as { seconds: number }).seconds);
    if (!Number.isNaN(sec)) {
      return new Date(sec * 1000).toLocaleDateString([], { month: 'short', day: 'numeric' });
    }
  }
  return 'Recent';
}

export function deriveWorkspaceFiles(input: {
  profile: CandidateProfile | null;
  resumes: ResumeVersion[];
  researchReports: CompanyResearchReport[];
  jobs: JobAnalysis[];
  interviews: InterviewSession[];
  battlecards: Battlecard[];
  activeRun: AgentRunRecord | null;
  attachedResumeName?: string;
}): WorkspaceFileItem[] {
  const items: WorkspaceFileItem[] = [];

  if (input.attachedResumeName) {
    items.push({
      id: `uploaded_${input.attachedResumeName}`,
      kind: 'uploaded_resume',
      title: input.attachedResumeName,
      subtitle: 'Attached to active conversation',
      updatedAtLabel: 'Active session',
      payload: { fileName: input.attachedResumeName },
    });
  }

  const profileConn = deriveProfileConnectionState(input.profile, false);
  if (input.profile && profileConn.isConnected) {
    items.push({
      id: 'candidate_profile_main',
      kind: 'candidate_profile',
      title: `${input.profile.fullName || 'Candidate'} — Profile & Resume`,
      subtitle: `${input.profile.projects?.length || 0} projects · v${input.profile.profileVersion || 1}`,
      updatedAtLabel: formatAnyTimestamp(input.profile.updatedAt),
      payload: input.profile,
    });
  }

  // Run-generated tailored resume draft (if not already saved/duplicated)
  const report = input.activeRun?.consolidatedReport;
  if (report?.tailoredResumeDraft && !report.savedResumeId) {
    items.push({
      id: `run_resume_${input.activeRun!.id}`,
      kind: 'tailored_resume',
      title: report.tailoredResumeDraft.title || 'Tailored Resume Draft',
      subtitle: `${report.resumeDraftStatus.replace('_', ' ')} · From active run`,
      updatedAtLabel: formatAnyTimestamp(report.generatedAt),
      canExportPdf: true,
      payload: report.tailoredResumeDraft,
    });
  }

  for (const r of input.resumes) {
    items.push({
      id: r.id,
      kind: 'tailored_resume',
      title: r.title,
      subtitle: `v${r.versionNumber} · ${r.status === 'approved' ? 'Approved' : 'Draft'}`,
      updatedAtLabel: formatAnyTimestamp(r.updatedAt || r.createdAt),
      storageCollection: 'resumes',
      docId: r.id,
      canRename: true,
      canDelete: true,
      canExportPdf: true,
      payload: r,
    });
  }

  if (report?.battlecard && !report.savedBattlecardId) {
    items.push({
      id: `run_battlecard_${input.activeRun!.id}`,
      kind: 'battlecard',
      title: `${report.battlecard.companyName} — Interview Battlecard`,
      subtitle: `${report.battlecard.jobTitle} · Run output`,
      updatedAtLabel: formatAnyTimestamp(report.generatedAt),
      canExportPdf: true,
      payload: report.battlecard,
    });
  }

  for (const bc of input.battlecards) {
    items.push({
      id: bc.id,
      kind: 'battlecard',
      title: `${bc.companyName} — Battlecard`,
      subtitle: bc.jobTitle,
      updatedAtLabel: formatAnyTimestamp(bc.updatedAt || bc.createdAt),
      storageCollection: 'battlecards',
      docId: bc.id,
      canDelete: true,
      canExportPdf: true,
      payload: bc,
    });
  }

  if (report?.interviewPreparation) {
    items.push({
      id: `run_interview_${input.activeRun!.id}`,
      kind: 'interview_prep',
      title: `Interview Prep — ${report.jobRequirementsSummary?.companyName || input.activeRun?.targetCompany || 'Target Role'}`,
      subtitle: `${report.interviewPreparation.questions.length} tailored questions`,
      updatedAtLabel: formatAnyTimestamp(report.generatedAt),
      payload: report.interviewPreparation,
    });
  }

  for (const intv of input.interviews) {
    items.push({
      id: intv.id,
      kind: 'interview_prep',
      title: `Practice: ${intv.jobTitle} (${intv.companyName})`,
      subtitle: `${intv.answers.length}/${intv.questions.length} evaluated`,
      updatedAtLabel: formatAnyTimestamp(intv.updatedAt || intv.createdAt),
      storageCollection: 'interviews',
      docId: intv.id,
      canDelete: true,
      payload: intv,
    });
  }

  if (report?.companyResearchSummary) {
    items.push({
      id: `run_research_${input.activeRun!.id}`,
      kind: 'company_research',
      title: `${report.companyResearchSummary.companyName} — Research Report`,
      subtitle: `${report.companyResearchSummary.sources.length} cited sources`,
      updatedAtLabel: formatAnyTimestamp(report.generatedAt),
      payload: report.companyResearchSummary,
    });
  }

  for (const res of input.researchReports) {
    items.push({
      id: res.id,
      kind: 'company_research',
      title: `${res.companyName} — Research`,
      subtitle: res.targetRole,
      updatedAtLabel: formatAnyTimestamp(res.updatedAt || res.createdAt),
      storageCollection: 'research',
      docId: res.id,
      canDelete: true,
      payload: res,
    });
  }

  if (report?.jobRequirementsSummary) {
    items.push({
      id: `run_job_${input.activeRun!.id}`,
      kind: 'job_analysis',
      title: `${report.jobRequirementsSummary.jobTitle} — ${report.jobRequirementsSummary.companyName}`,
      subtitle: `${report.jobRequirementsSummary.mandatorySkills.length} mandatory skills · Run output`,
      updatedAtLabel: formatAnyTimestamp(report.generatedAt),
      payload: report.jobRequirementsSummary,
    });
  }

  for (const job of input.jobs) {
    items.push({
      id: job.id,
      kind: 'job_analysis',
      title: `${job.jobTitle} — ${job.companyName}`,
      subtitle: `${job.mandatorySkills.length} mandatory skills`,
      updatedAtLabel: formatAnyTimestamp(job.updatedAt || job.createdAt),
      storageCollection: 'jobs',
      docId: job.id,
      canDelete: true,
      payload: job,
    });
  }

  return items;
}

export function deriveWorkspaceSources(input: {
  activeRun: AgentRunRecord | null;
  researchReports: CompanyResearchReport[];
  jobs: JobAnalysis[];
}): Array<ResearchSource & { origin: string }> {
  const seen = new Set<string>();
  const list: Array<ResearchSource & { origin: string }> = [];

  const pushSource = (src: ResearchSource, origin: string) => {
    const safeUrl = sanitizeExternalUrl(src.url);
    if (!safeUrl || seen.has(safeUrl)) return;
    seen.add(safeUrl);
    list.push({
      title: src.title || src.domain || safeUrl,
      url: safeUrl,
      domain: src.domain || (() => { try { return new URL(safeUrl).hostname; } catch { return 'source'; } })(),
      retrievedAt: src.retrievedAt || '',
      origin,
    });
  };

  const runSources = input.activeRun?.consolidatedReport?.companyResearchSummary?.sources || [];
  for (const src of runSources) {
    pushSource(src, 'Active Run Research');
  }

  // Also check live specialistResults while a run is still executing
  const specialistHiring = input.activeRun?.specialistResults?.hiringResearch as
    | { data?: { companyResearch?: { sources?: ResearchSource[] } } }
    | undefined;
  for (const src of specialistHiring?.data?.companyResearch?.sources || []) {
    pushSource(src, 'Active Run Research');
  }

  for (const rep of input.researchReports) {
    for (const src of rep.sources || []) {
      pushSource(src, `${rep.companyName} Research`);
    }
  }

  for (const job of input.jobs) {
    if (job.sourceUrl) {
      pushSource(
        {
          title: `${job.jobTitle} at ${job.companyName}`,
          url: job.sourceUrl,
          domain: (() => {
            try {
              return new URL(job.sourceUrl!).hostname;
            } catch {
              return 'job-posting';
            }
          })(),
          retrievedAt: '',
        },
        'Job Posting URL'
      );
    }
  }

  return list;
}
