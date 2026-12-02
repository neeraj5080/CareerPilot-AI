export interface EducationEntry {
  id: string;
  institution: string;
  degree: string;
  branch: string;
  graduationYear: string;
  gpa?: string;
}

export interface ProjectEntry {
  id: string;
  name: string;
  role?: string;
  technologies: string[];
  description: string;
  highlights: string[];
  repoUrl?: string;
  liveUrl?: string;
}

export interface ExperienceEntry {
  id: string;
  organization: string;
  title: string;
  duration: string;
  location?: string;
  technologies: string[];
  bullets: string[];
}

export interface CertificationEntry {
  id: string;
  name: string;
  issuer: string;
  year: string;
  credentialUrl?: string;
}

export interface CandidateProfile {
  id?: string;
  ownerId: string;
  fullName: string;
  email: string;
  phone: string;
  location: string;
  headline: string;
  summary: string;
  githubUrl: string;
  linkedinUrl: string;
  portfolioUrl: string;
  targetRoles: string[];
  preferredLocations: string[];
  careerInterests: string[];
  programmingLanguages: string[];
  frameworksAndTools: string[];
  technicalSkills: string[];
  education: EducationEntry[];
  projects: ProjectEntry[];
  experiences: ExperienceEntry[];
  certifications: CertificationEntry[];
  achievements: string[];
  rawResumeText: string;
  profileVersion?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JobComparisonSummary {
  matchingSkills: string[];
  missingSkills: string[];
  partialSkills: string[];
  skillsNeedingEvidence: string[];
  relevantProjects: { name: string; relevanceReason: string }[];
  honestAssessment: string;
}

export interface JobAnalysis {
  id: string;
  ownerId: string;
  companyName: string;
  jobTitle: string;
  location: string;
  sourceType: 'paste' | 'upload' | 'url';
  sourceUrl?: string;
  rawText: string;
  mandatorySkills: string[];
  preferredSkills: string[];
  responsibilities: string[];
  experienceRequirements: string[];
  educationRequirements: string[];
  importantKeywords: string[];
  qualifications: string[];
  comparison: JobComparisonSummary;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ResearchSource {
  title: string;
  url: string;
  domain: string;
  retrievedAt: string;
}

export interface CompanyResearchReport {
  id: string;
  ownerId: string;
  companyName: string;
  targetRole: string;
  jobId?: string;
  overview: string;
  industry: string;
  productsAndServices: string[];
  technologyContext: string[];
  recentDevelopments: string[];
  engineeringInfo: string;
  roleInfo: string;
  interviewPrepResources: string[];
  unavailableInfoNotes: string[];
  factsVsAnalysis: {
    verifiedFacts: string[];
    aiAnalysis: string[];
  };
  sources: ResearchSource[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ResumeChangeItem {
  section: string;
  original: string;
  proposed: string;
  rationale: string;
}

export interface ResumeProjectSection {
  name: string;
  technologies: string[];
  bullets: string[];
}

export interface ResumeExperienceSection {
  organization: string;
  title: string;
  duration: string;
  bullets: string[];
}

export interface ResumeVersion {
  id: string;
  ownerId: string;
  title: string;
  jobId?: string;
  companyName?: string;
  targetRole: string;
  versionNumber: number;
  status: 'draft' | 'approved';
  originalSummary: string;
  tailoredSummary: string;
  selectedExperiences: ResumeExperienceSection[];
  selectedProjects: ResumeProjectSection[];
  skillsHighlighted: string[];
  recommendedKeywords: string[];
  changesComparison: ResumeChangeItem[];
  factualGuardrailNotes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type InterviewQuestionCategory = 'technical' | 'hr' | 'project' | 'company' | 'behavioral';

export interface InterviewQuestion {
  id: string;
  category: InterviewQuestionCategory;
  question: string;
  guidance: string;
  targetSkill?: string;
}

export interface AnswerEvaluation {
  rubricScores: {
    technicalCorrectness: number;
    clarity: number;
    relevance: number;
    structure: number;
    completeness: number;
  };
  overallBand: string;
  criteriaNotes: string;
  mistakes: string[];
  missingConcepts: string[];
  improvedSuggestion: string;
  followUpQuestions: string[];
}

export interface InterviewAnswerRecord {
  questionId: string;
  answerText: string;
  evaluation?: AnswerEvaluation;
}

export interface InterviewSession {
  id: string;
  ownerId: string;
  jobId?: string;
  companyName: string;
  jobTitle: string;
  status: 'in_progress' | 'completed';
  questions: InterviewQuestion[];
  answers: InterviewAnswerRecord[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Battlecard {
  id: string;
  ownerId: string;
  jobId?: string;
  companyName: string;
  jobTitle: string;
  companyOverview: string;
  requiredSkills: string[];
  matchingSkills: string[];
  relevantProjects: { name: string; talkingPoint: string }[];
  technicalTopics: string[];
  likelyQuestions: string[];
  hrPrep: string[];
  companyPrep: string[];
  questionsToAsk: string[];
  checklist: { item: string; completed: boolean }[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MentorStructuredAdvice {
  factsReferenced: string[];
  inferences: string[];
  recommendations: string[];
  nextActions: string[];
}

export interface MentorThread {
  id: string;
  ownerId: string;
  title: string;
  lastMessagePreview?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MentorMessage {
  id: string;
  ownerId: string;
  threadId: string;
  role: 'user' | 'mentor';
  content: string;
  structuredAdvice?: MentorStructuredAdvice;
  createdAt?: unknown;
}

export interface PreparationTask {
  id: string;
  ownerId: string;
  title: string;
  category: 'job_prep' | 'resume' | 'research' | 'interview' | 'profile';
  jobId?: string;
  status: 'pending' | 'in_progress' | 'completed';
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AgentStepStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface AgentStepEvent {
  id: string;
  label: string;
  status: AgentStepStatus;
  detail?: string;
  timestamp: string;
}

export interface AgentExecutionState {
  workflowName: string;
  inputSummary: string;
  status: 'idle' | 'running' | 'success' | 'error';
  steps: AgentStepEvent[];
  error?: string | null;
  resultSummary?: string | null;
}

export type CoordinatorRunStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'partially_completed'
  | 'failed'
  | 'cancelled';

export type CoordinatorTraceType =
  | 'planning'
  | 'tool_call'
  | 'observation'
  | 'decision'
  | 'delegation'
  | 'completion'
  | 'failure';

export interface CoordinatorTraceEvent {
  id: string;
  timestamp: string;
  type: CoordinatorTraceType;
  agentName: string;
  toolName?: string;
  summary: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  detail?: string;
}

export interface CoordinatorExecutionPlan {
  intent:
    | 'full_job_prep'
    | 'resume_focus'
    | 'interview_focus'
    | 'company_research_focus'
    | 'general_career_guidance';
  resolvedCompany: string;
  resolvedRole: string;
  agentsSelected: Array<'HiringResearchAgent' | 'ResumeSpecialistAgent' | 'InterviewSpecialistAgent'>;
  stepsPlanned: Array<{
    id: string;
    agentName: string;
    toolNames: string[];
    reason: string;
  }>;
  skippedModules: Array<{
    module: string;
    reason: string;
  }>;
  missingInputsDetected: string[];
  planningSummary: string;
}

export interface CoordinatorContextSnapshot {
  ownerId: string;
  profileVersion: number;
  retrievedAt: string;
  source: 'firestore_profile' | 'authenticated_account_empty' | 'injected_test_context';
  hasProfile: boolean;
  hasResumeText: boolean;
  completenessPercentage: number;
  completedSections: string[];
  missingFields: string[];
  fullName: string;
  email: string;
  headline: string;
  summary: string;
  targetRoles: string[];
  programmingLanguages: string[];
  frameworksAndTools: string[];
  technicalSkills: string[];
}

export interface CoordinatorJobRequirementsSummary {
  companyName: string;
  jobTitle: string;
  location: string;
  isEstimatedRequirements: boolean;
  estimationDisclaimer?: string;
  mandatorySkills: string[];
  preferredSkills: string[];
  responsibilities: string[];
  experienceRequirements: string[];
  educationRequirements: string[];
  importantKeywords: string[];
  qualifications: string[];
  comparison: JobComparisonSummary;
}

export interface CoordinatorResumeEvaluation {
  hasResumeContent: boolean;
  sourceUsed: 'uploaded_or_pasted_resume' | 'saved_profile_resume_text' | 'structured_profile_only' | 'missing_resume';
  extractedSignals: {
    skillsFound: string[];
    projectsFound: string[];
    experiencesFound: string[];
  };
  evaluation: {
    skillAlignmentSummary: string;
    projectRelevanceNotes: string[];
    experienceClarityNotes: string[];
    achievementImpactNotes: string[];
    structureFeedback: string[];
    keywordCoverage: {
      presentKeywords: string[];
      missingKeywords: string[];
    };
    missingEvidence: string[];
    improvementSuggestions: string[];
  };
  originalResumePreserved: true;
}

export interface CoordinatorTailoredResumeDraft {
  title: string;
  companyName: string;
  targetRole: string;
  versionNumber: number;
  status: 'draft';
  originalSummary: string;
  tailoredSummary: string;
  selectedExperiences: ResumeExperienceSection[];
  selectedProjects: ResumeProjectSection[];
  skillsHighlighted: string[];
  recommendedKeywords: string[];
  changesComparison: ResumeChangeItem[];
  factualGuardrailNotes: string;
}

export interface CoordinatorInterviewPrep {
  questions: InterviewQuestion[];
  focusTopics: string[];
  starStoryPrompts: string[];
}

export interface CoordinatorBattlecardData {
  companyName: string;
  jobTitle: string;
  companyOverview: string;
  requiredSkills: string[];
  matchingSkills: string[];
  relevantProjects: { name: string; talkingPoint: string }[];
  technicalTopics: string[];
  likelyQuestions: string[];
  hrPrep: string[];
  companyPrep: string[];
  questionsToAsk: string[];
  checklist: { item: string; completed: boolean }[];
}

export interface CoordinatorConsolidatedReport {
  generatedAt: string;
  executiveSummary: string;
  candidateSummary: {
    fullName: string;
    headline: string;
    profileCompletion: number;
    hasResumeText: boolean;
    keyStrengths: string[];
    missingProfileFields: string[];
  };
  jobRequirementsSummary: CoordinatorJobRequirementsSummary | null;
  companyResearchSummary: Omit<CompanyResearchReport, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> | null;
  alignmentAndGaps: {
    demonstratedSkills: string[];
    skillsNeedingEvidence: string[];
    importantSkillGaps: string[];
    relevantProjects: { name: string; relevanceReason: string }[];
    honestReadinessNote: string;
  };
  resumeFeedback: CoordinatorResumeEvaluation | null;
  tailoredResumeDraft: CoordinatorTailoredResumeDraft | null;
  resumeDraftStatus: 'pending_review' | 'approved' | 'rejected' | 'not_generated';
  savedResumeId?: string;
  interviewPreparation: CoordinatorInterviewPrep | null;
  battlecard: CoordinatorBattlecardData | null;
  savedBattlecardId?: string;
  recommendedNextActions: Array<{
    title: string;
    category: 'job_prep' | 'resume' | 'research' | 'interview' | 'profile';
    priority: 'high' | 'medium' | 'low';
    rationale: string;
  }>;
  warningsAndFailures: string[];
}

export interface AgentRunRecord {
  id: string;
  ownerId: string;
  requestHash?: string;
  goal: string;
  targetCompany?: string;
  targetRole?: string;
  deadline?: string;
  status: CoordinatorRunStatus;
  currentPhase?: string;
  executionPlan?: CoordinatorExecutionPlan | null;
  contextSnapshot?: CoordinatorContextSnapshot | null;
  traceEvents?: CoordinatorTraceEvent[];
  specialistResults?: Record<string, unknown>;
  consolidatedReport?: CoordinatorConsolidatedReport | null;
  error?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type WorkspaceTab = 'plan' | 'files' | 'sources' | 'results';

export interface AgentThread {
  id: string;
  ownerId: string;
  title: string;
  activeRunId?: string;
  runIds?: string[];
  targetCompany?: string;
  targetRole?: string;
  attachedResumeName?: string;
  lastMessagePreview?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AgentThreadMessageSummary {
  resolvedCompany?: string;
  resolvedRole?: string;
  planSummary?: string;
  warnings?: string[];
  linkedTabs?: WorkspaceTab[];
  factsReferenced?: string[];
  nextActions?: string[];
  runStatus?: CoordinatorRunStatus;
}

export interface AgentThreadMessage {
  id: string;
  ownerId: string;
  threadId: string;
  role: 'user' | 'assistant';
  content: string;
  runId?: string;
  attachmentName?: string;
  sourceUrl?: string;
  structuredSummary?: AgentThreadMessageSummary;
  createdAt?: unknown;
}

