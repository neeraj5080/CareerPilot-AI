import { z } from 'zod';

export const AgentRunStatusSchema = z.enum([
  'queued',
  'running',
  'completed',
  'partially_completed',
  'failed',
  'cancelled',
]);
export type AgentRunStatus = z.infer<typeof AgentRunStatusSchema>;

export const TraceEventTypeSchema = z.enum([
  'planning',
  'tool_call',
  'observation',
  'decision',
  'delegation',
  'completion',
  'failure',
]);
export type TraceEventType = z.infer<typeof TraceEventTypeSchema>;

export const TraceEventStatusSchema = z.enum([
  'pending',
  'running',
  'completed',
  'failed',
  'skipped',
]);
export type TraceEventStatus = z.infer<typeof TraceEventStatusSchema>;

export const AgentTraceEventSchema = z.object({
  id: z.string().min(1).max(120),
  timestamp: z.string().min(1).max(64),
  type: TraceEventTypeSchema,
  agentName: z.string().min(1).max(120),
  toolName: z.string().max(120).optional(),
  summary: z.string().min(1).max(600),
  status: TraceEventStatusSchema,
  detail: z.string().max(1000).optional(),
});
export type AgentTraceEvent = z.infer<typeof AgentTraceEventSchema>;

export const CoordinatorGoalInputSchema = z.object({
  goal: z.string().trim().min(5, 'Please enter a career preparation goal (at least 5 characters).').max(3000),
  targetCompany: z.string().trim().max(160).optional().default(''),
  targetRole: z.string().trim().max(160).optional().default(''),
  jobDescription: z.string().trim().max(40000).optional().default(''),
  jobSourceUrl: z.string().trim().max(500).optional().default(''),
  deadline: z.string().trim().max(120).optional().default(''),
  resumeText: z.string().trim().max(40000).optional().default(''),
  uploadedResumeBase64: z.string().max(7_000_000).optional(),
  uploadedResumeFileName: z.string().max(160).optional(),
  uploadedResumeMimeType: z.string().max(120).optional(),
  forceNew: z.boolean().optional().default(false),
});
export type CoordinatorGoalInput = z.infer<typeof CoordinatorGoalInputSchema>;

export const CandidateContextSnapshotSchema = z.object({
  ownerId: z.string().min(1),
  profileVersion: z.number().int().min(0),
  retrievedAt: z.string(),
  source: z.enum(['firestore_profile', 'authenticated_account_empty', 'injected_test_context']),
  hasProfile: z.boolean(),
  hasResumeText: z.boolean(),
  completenessPercentage: z.number().int().min(0).max(100),
  completedSections: z.array(z.string()),
  missingFields: z.array(z.string()),
  fullName: z.string(),
  email: z.string(),
  headline: z.string(),
  summary: z.string(),
  githubUrl: z.string(),
  linkedinUrl: z.string(),
  targetRoles: z.array(z.string()),
  preferredLocations: z.array(z.string()),
  careerInterests: z.array(z.string()),
  programmingLanguages: z.array(z.string()),
  frameworksAndTools: z.array(z.string()),
  technicalSkills: z.array(z.string()),
  education: z.array(
    z.object({
      id: z.string(),
      institution: z.string(),
      degree: z.string(),
      branch: z.string(),
      graduationYear: z.string(),
      gpa: z.string().optional(),
    })
  ),
  projects: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      role: z.string().optional(),
      technologies: z.array(z.string()),
      description: z.string(),
      highlights: z.array(z.string()),
      repoUrl: z.string().optional(),
      liveUrl: z.string().optional(),
    })
  ),
  experiences: z.array(
    z.object({
      id: z.string(),
      organization: z.string(),
      title: z.string(),
      duration: z.string(),
      location: z.string().optional(),
      technologies: z.array(z.string()),
      bullets: z.array(z.string()),
    })
  ),
  certifications: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      issuer: z.string(),
      year: z.string(),
      credentialUrl: z.string().optional(),
    })
  ),
  achievements: z.array(z.string()),
  rawResumeText: z.string(),
});
export type CandidateContextSnapshot = z.infer<typeof CandidateContextSnapshotSchema>;

// Tool 1: Candidate Profile Retrieval
export const ToolProfileRetrievalInputSchema = z.object({
  uid: z.string().min(1),
  overrideResumeText: z.string().optional(),
});

// Tool 2: Job Description Analyzer
export const ToolJobAnalyzerInputSchema = z.object({
  companyName: z.string().max(160).optional().default(''),
  targetRole: z.string().max(160).optional().default(''),
  jobDescription: z.string().max(40000).optional().default(''),
  jobSourceUrl: z.string().max(500).optional().default(''),
});

export const ToolJobAnalyzerOutputSchema = z.object({
  companyName: z.string(),
  jobTitle: z.string(),
  location: z.string(),
  isEstimatedRequirements: z.boolean(),
  estimationDisclaimer: z.string().optional(),
  mandatorySkills: z.array(z.string()),
  preferredSkills: z.array(z.string()),
  responsibilities: z.array(z.string()),
  experienceRequirements: z.array(z.string()),
  educationRequirements: z.array(z.string()),
  importantKeywords: z.array(z.string()),
  qualifications: z.array(z.string()),
  comparison: z.object({
    matchingSkills: z.array(z.string()),
    missingSkills: z.array(z.string()),
    partialSkills: z.array(z.string()),
    skillsNeedingEvidence: z.array(z.string()),
    relevantProjects: z.array(z.object({ name: z.string(), relevanceReason: z.string() })),
    honestAssessment: z.string(),
  }),
  rawTextUsed: z.string(),
});
export type ToolJobAnalyzerOutput = z.infer<typeof ToolJobAnalyzerOutputSchema>;

// Tool 3: Company Research
export const ToolCompanyResearchInputSchema = z.object({
  companyName: z.string().min(1),
  targetRole: z.string().default('Software Engineer'),
  jobDescription: z.string().optional(),
});

export const ToolCompanyResearchOutputSchema = z.object({
  companyName: z.string(),
  targetRole: z.string(),
  overview: z.string(),
  industry: z.string(),
  productsAndServices: z.array(z.string()),
  technologyContext: z.array(z.string()),
  recentDevelopments: z.array(z.string()),
  engineeringInfo: z.string(),
  roleInfo: z.string(),
  interviewPrepResources: z.array(z.string()),
  unavailableInfoNotes: z.array(z.string()),
  factsVsAnalysis: z.object({
    verifiedFacts: z.array(z.string()),
    aiAnalysis: z.array(z.string()),
  }),
  sources: z.array(
    z.object({
      title: z.string(),
      url: z.string(),
      domain: z.string(),
      retrievedAt: z.string(),
    })
  ),
});
export type ToolCompanyResearchOutput = z.infer<typeof ToolCompanyResearchOutputSchema>;

// Tool 4: Resume Parser & Evaluator
export const ToolResumeEvaluatorInputSchema = z.object({
  resumeText: z.string().optional().default(''),
  targetRole: z.string().optional().default(''),
  companyName: z.string().optional().default(''),
  mandatorySkills: z.array(z.string()).optional().default([]),
  preferredSkills: z.array(z.string()).optional().default([]),
  importantKeywords: z.array(z.string()).optional().default([]),
});

export const ToolResumeEvaluatorOutputSchema = z.object({
  hasResumeContent: z.boolean(),
  sourceUsed: z.enum(['uploaded_or_pasted_resume', 'saved_profile_resume_text', 'structured_profile_only', 'missing_resume']),
  extractedSignals: z.object({
    skillsFound: z.array(z.string()),
    projectsFound: z.array(z.string()),
    experiencesFound: z.array(z.string()),
  }),
  evaluation: z.object({
    skillAlignmentSummary: z.string(),
    projectRelevanceNotes: z.array(z.string()),
    experienceClarityNotes: z.array(z.string()),
    achievementImpactNotes: z.array(z.string()),
    structureFeedback: z.array(z.string()),
    keywordCoverage: z.object({
      presentKeywords: z.array(z.string()),
      missingKeywords: z.array(z.string()),
    }),
    missingEvidence: z.array(z.string()),
    improvementSuggestions: z.array(z.string()),
  }),
  originalResumePreserved: z.literal(true),
});
export type ToolResumeEvaluatorOutput = z.infer<typeof ToolResumeEvaluatorOutputSchema>;

// Tool 5: Resume Tailor
export const ToolResumeTailorOutputSchema = z.object({
  title: z.string(),
  companyName: z.string(),
  targetRole: z.string(),
  versionNumber: z.number(),
  status: z.literal('draft'),
  originalSummary: z.string(),
  tailoredSummary: z.string(),
  selectedExperiences: z.array(
    z.object({
      organization: z.string(),
      title: z.string(),
      duration: z.string(),
      bullets: z.array(z.string()),
    })
  ),
  selectedProjects: z.array(
    z.object({
      name: z.string(),
      technologies: z.array(z.string()),
      bullets: z.array(z.string()),
    })
  ),
  skillsHighlighted: z.array(z.string()),
  recommendedKeywords: z.array(z.string()),
  changesComparison: z.array(
    z.object({
      section: z.string(),
      original: z.string(),
      proposed: z.string(),
      rationale: z.string(),
    })
  ),
  factualGuardrailNotes: z.string(),
});
export type ToolResumeTailorOutput = z.infer<typeof ToolResumeTailorOutputSchema>;

// Tool 6: Interview Preparation
export const ToolInterviewPrepOutputSchema = z.object({
  questions: z.array(
    z.object({
      id: z.string(),
      category: z.enum(['technical', 'hr', 'project', 'company', 'behavioral']),
      question: z.string(),
      guidance: z.string(),
      targetSkill: z.string().optional(),
    })
  ),
  focusTopics: z.array(z.string()),
  starStoryPrompts: z.array(z.string()),
});
export type ToolInterviewPrepOutput = z.infer<typeof ToolInterviewPrepOutputSchema>;

// Tool 8: Battlecard Generator
export const ToolBattlecardOutputSchema = z.object({
  companyName: z.string(),
  jobTitle: z.string(),
  companyOverview: z.string(),
  requiredSkills: z.array(z.string()),
  matchingSkills: z.array(z.string()),
  relevantProjects: z.array(z.object({ name: z.string(), talkingPoint: z.string() })),
  technicalTopics: z.array(z.string()),
  likelyQuestions: z.array(z.string()),
  hrPrep: z.array(z.string()),
  companyPrep: z.array(z.string()),
  questionsToAsk: z.array(z.string()),
  checklist: z.array(z.object({ item: z.string(), completed: z.boolean() })),
});
export type ToolBattlecardOutput = z.infer<typeof ToolBattlecardOutputSchema>;

// Execution Plan
export const ExecutionPlanSchema = z.object({
  intent: z.enum([
    'full_job_prep',
    'resume_focus',
    'interview_focus',
    'company_research_focus',
    'general_career_guidance',
  ]),
  resolvedCompany: z.string(),
  resolvedRole: z.string(),
  agentsSelected: z.array(
    z.enum(['HiringResearchAgent', 'ResumeSpecialistAgent', 'InterviewSpecialistAgent'])
  ),
  stepsPlanned: z.array(
    z.object({
      id: z.string(),
      agentName: z.string(),
      toolNames: z.array(z.string()),
      reason: z.string(),
    })
  ),
  skippedModules: z.array(
    z.object({
      module: z.string(),
      reason: z.string(),
    })
  ),
  missingInputsDetected: z.array(z.string()),
  planningSummary: z.string(),
});
export type ExecutionPlan = z.infer<typeof ExecutionPlanSchema>;

// Specialist result wrapper
export interface SpecialistOutcome<T> {
  agentName: 'HiringResearchAgent' | 'ResumeSpecialistAgent' | 'InterviewSpecialistAgent';
  status: 'completed' | 'partially_completed' | 'failed' | 'skipped';
  data: T | null;
  errors: string[];
  warnings: string[];
}

// Tool 7: Consolidated Report
export const ConsolidatedReportSchema = z.object({
  generatedAt: z.string(),
  executiveSummary: z.string(),
  candidateSummary: z.object({
    fullName: z.string(),
    headline: z.string(),
    profileCompletion: z.number(),
    hasResumeText: z.boolean(),
    keyStrengths: z.array(z.string()),
    missingProfileFields: z.array(z.string()),
  }),
  jobRequirementsSummary: ToolJobAnalyzerOutputSchema.nullable(),
  companyResearchSummary: ToolCompanyResearchOutputSchema.nullable(),
  alignmentAndGaps: z.object({
    demonstratedSkills: z.array(z.string()),
    skillsNeedingEvidence: z.array(z.string()),
    importantSkillGaps: z.array(z.string()),
    relevantProjects: z.array(z.object({ name: z.string(), relevanceReason: z.string() })),
    honestReadinessNote: z.string(),
  }),
  resumeFeedback: ToolResumeEvaluatorOutputSchema.nullable(),
  tailoredResumeDraft: ToolResumeTailorOutputSchema.nullable(),
  resumeDraftStatus: z.enum(['pending_review', 'approved', 'rejected', 'not_generated']),
  savedResumeId: z.string().optional(),
  interviewPreparation: ToolInterviewPrepOutputSchema.nullable(),
  battlecard: ToolBattlecardOutputSchema.nullable(),
  savedBattlecardId: z.string().optional(),
  recommendedNextActions: z.array(
    z.object({
      title: z.string(),
      category: z.enum(['job_prep', 'resume', 'research', 'interview', 'profile']),
      priority: z.enum(['high', 'medium', 'low']),
      rationale: z.string(),
    })
  ),
  warningsAndFailures: z.array(z.string()),
});
export type ConsolidatedReport = z.infer<typeof ConsolidatedReportSchema>;

export interface AgentRunRecord {
  id: string;
  ownerId: string;
  requestHash: string;
  goal: string;
  targetCompany: string;
  targetRole: string;
  deadline: string;
  status: AgentRunStatus;
  currentPhase: string;
  executionPlan: ExecutionPlan | null;
  contextSnapshot: CandidateContextSnapshot | null;
  traceEvents: AgentTraceEvent[];
  specialistResults: {
    hiringResearch?: SpecialistOutcome<{
      jobAnalysis: ToolJobAnalyzerOutput | null;
      companyResearch: ToolCompanyResearchOutput | null;
    }>;
    resumeSpecialist?: SpecialistOutcome<{
      evaluation: ToolResumeEvaluatorOutput | null;
      tailoredDraft: ToolResumeTailorOutput | null;
    }>;
    interviewSpecialist?: SpecialistOutcome<{
      interviewPrep: ToolInterviewPrepOutput | null;
      battlecard: ToolBattlecardOutput | null;
    }>;
  };
  consolidatedReport: ConsolidatedReport | null;
  error?: string;
  startedAt: string;
  completedAt?: string;
}
