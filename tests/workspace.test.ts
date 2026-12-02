import { describe, expect, it } from 'vitest';
import {
  QUICK_ACTION_CARDS,
  buildQuickActionPrompt,
  deriveProfileConnectionState,
  deriveWorkspaceFiles,
  deriveWorkspaceSources,
  extractChatContext,
} from '../src/lib/workspaceHelpers.ts';
import { buildCandidateContextSnapshot } from '../server/candidateContextService.ts';
import { buildDeterministicExecutionPlan } from '../server/coordinator.ts';
import { CoordinatorGoalInputSchema, type CoordinatorGoalInput } from '../server/schemas.ts';
import type {
  AgentRunRecord,
  AgentThread,
  Battlecard,
  CandidateProfile,
  CompanyResearchReport,
  InterviewSession,
  JobAnalysis,
  ResumeVersion,
} from '../src/types/career.ts';

function makeProfile(): CandidateProfile {
  return {
    ownerId: 'uid_1',
    fullName: 'Maya Patel',
    email: 'maya@example.com',
    phone: '',
    location: 'Austin, TX',
    headline: 'Backend Software Engineer',
    summary: 'Builds resilient APIs and distributed data pipelines.',
    githubUrl: 'https://github.com/mayapatel',
    linkedinUrl: '',
    portfolioUrl: '',
    targetRoles: ['Backend Engineer'],
    preferredLocations: ['Remote'],
    careerInterests: ['Distributed Systems'],
    programmingLanguages: ['TypeScript', 'Go', 'SQL'],
    frameworksAndTools: ['Node.js', 'PostgreSQL', 'Docker'],
    technicalSkills: ['REST APIs'],
    education: [],
    projects: [
      {
        id: 'proj_1',
        name: 'Queue Engine',
        technologies: ['Go', 'PostgreSQL'],
        description: 'Transactional job queue',
        highlights: ['Processed 10k jobs/min'],
      },
    ],
    experiences: [],
    certifications: [],
    achievements: [],
    rawResumeText: '',
    profileVersion: 2,
    updatedAt: '2026-12-01T10:00:00.000Z',
  };
}

function makeActiveRun(withReport = true): AgentRunRecord {
  return {
    id: 'run_1',
    ownerId: 'uid_1',
    goal: 'Prepare for Backend Engineer at Stripe',
    targetCompany: 'Stripe',
    targetRole: 'Backend Engineer',
    status: 'completed',
    executionPlan: {
      intent: 'full_job_prep',
      resolvedCompany: 'Stripe',
      resolvedRole: 'Backend Engineer',
      agentsSelected: ['HiringResearchAgent', 'ResumeSpecialistAgent', 'InterviewSpecialistAgent'],
      stepsPlanned: [],
      skippedModules: [],
      missingInputsDetected: [],
      planningSummary: 'Prepare candidate for Backend Engineer at Stripe',
    },
    consolidatedReport: withReport
      ? {
          executiveSummary: 'Ready for Stripe Backend Engineer loop.',
          generatedAt: '2026-12-01T10:05:00.000Z',
          candidateSummary: {
            fullName: 'Maya Patel',
            headline: 'Backend Software Engineer',
            profileCompletion: 85,
            hasResumeText: true,
            keyStrengths: ['Go', 'PostgreSQL'],
            missingProfileFields: [],
          },
          jobRequirementsSummary: {
            companyName: 'Stripe',
            jobTitle: 'Backend Engineer',
            location: 'San Francisco, CA',
            isEstimatedRequirements: false,
            mandatorySkills: ['Go', 'SQL'],
            preferredSkills: ['Distributed Systems'],
            responsibilities: ['Build payment APIs'],
            experienceRequirements: ['2+ years backend'],
            educationRequirements: ['BS in CS'],
            importantKeywords: ['Idempotency'],
            qualifications: ['Backend experience'],
            comparison: {
              matchingSkills: ['Go', 'SQL'],
              missingSkills: [],
              partialSkills: [],
              skillsNeedingEvidence: [],
              relevantProjects: [{ name: 'Queue Engine', relevanceReason: 'Uses Go and PostgreSQL' }],
              honestAssessment: 'Strong backend alignment.',
            },
          },
          companyResearchSummary: {
            companyName: 'Stripe',
            targetRole: 'Backend Engineer',
            overview: 'Payments infrastructure platform.',
            industry: 'FinTech',
            productsAndServices: ['Billing', 'Connect'],
            technologyContext: ['Go', 'Ruby', 'Kafka'],
            recentDevelopments: ['Billing v3'],
            engineeringInfo: 'High reliability API teams.',
            roleInfo: 'Backend payments core.',
            interviewPrepResources: ['API design guide'],
            unavailableInfoNotes: [],
            factsVsAnalysis: {
              verifiedFacts: ['Operates global payments APIs'],
              aiAnalysis: ['Values idempotency'],
            },
            sources: [
              {
                title: 'Stripe Engineering Blog',
                url: 'https://stripe.com/blog/engineering',
                domain: 'stripe.com',
                retrievedAt: '2026-12-01T10:01:00.000Z',
              },
              {
                title: 'Unsafe Link',
                url: 'javascript:alert(1)',
                domain: 'evil.example',
                retrievedAt: '2026-12-01T10:01:00.000Z',
              },
            ],
          },
          alignmentAndGaps: {
            demonstratedSkills: ['Go', 'PostgreSQL'],
            skillsNeedingEvidence: [],
            importantSkillGaps: [],
            relevantProjects: [{ name: 'Queue Engine', relevanceReason: 'Transactional worker pool' }],
            honestReadinessNote: 'Well aligned for backend systems round.',
          },
          resumeFeedback: null,
          resumeDraftStatus: 'pending_review',
          tailoredResumeDraft: {
            title: 'Maya Patel — Stripe Backend Engineer',
            companyName: 'Stripe',
            targetRole: 'Backend Engineer',
            versionNumber: 1,
            status: 'draft',
            originalSummary: 'Builds resilient APIs.',
            tailoredSummary: 'Tailored summary',
            selectedExperiences: [],
            selectedProjects: [],
            skillsHighlighted: ['Go', 'TypeScript', 'PostgreSQL'],
            recommendedKeywords: ['Idempotency'],
            changesComparison: [],
            factualGuardrailNotes: 'No fabricated facts.',
          },
          interviewPreparation: {
            questions: [
              {
                id: 'q1',
                category: 'technical',
                question: 'How do you design an idempotent payment API?',
                guidance: 'Use idempotency keys and database uniqueness.',
              },
            ],
            focusTopics: ['API Idempotency'],
            starStoryPrompts: ['Tell me about Queue Engine reliability trade-offs.'],
          },
          battlecard: {
            companyName: 'Stripe',
            jobTitle: 'Backend Engineer',
            companyOverview: 'Payments infrastructure platform.',
            requiredSkills: ['Go', 'SQL'],
            matchingSkills: ['Go', 'SQL'],
            relevantProjects: [{ name: 'Queue Engine', talkingPoint: 'Processed 10k jobs/min' }],
            technicalTopics: ['Idempotent APIs'],
            likelyQuestions: ['How do you prevent duplicate charges?'],
            hrPrep: ['Explain fintech motivation'],
            companyPrep: ['Review Stripe API versioning'],
            questionsToAsk: ['How are ledger migrations tested?'],
            checklist: [{ item: 'Review Queue Engine trade-offs', completed: false }],
          },
          recommendedNextActions: [],
          warningsAndFailures: [],
        }
      : null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:05:00.000Z',
  };
}

describe('Unified Workspace Helpers', () => {
  it('defines all four starter quick-action cards with non-empty prompts', () => {
    expect(QUICK_ACTION_CARDS).toHaveLength(4);
    expect(QUICK_ACTION_CARDS.map((c) => c.id)).toEqual([
      'research_company',
      'tailor_resume',
      'prepare_interview',
      'build_battlecard',
    ]);
    for (const card of QUICK_ACTION_CARDS) {
      expect(card.title.trim().length).toBeGreaterThan(0);
      expect(card.prompt.trim().length).toBeGreaterThan(20);
    }
  });

  it('extracts URLs, company/role hints, and distinguishes follow-up questions from workflow launches', () => {
    const launchHints = extractChatContext(
      'Research Stripe for a Backend Engineer role using https://stripe.com/jobs/123?ref=abc',
      null,
      null
    );
    expect(launchHints.detectedUrl).toBe('https://stripe.com/jobs/123?ref=abc');
    expect(launchHints.inferredCompany).toBe('Stripe');
    expect(launchHints.inferredRole.toLowerCase()).toBe('backend engineer');
    expect(launchHints.isFollowUpQuestion).toBe(false);

    // Unsafe URLs must not be returned as detectedUrl
    const unsafeHints = extractChatContext('Analyze javascript:alert(1) for Stripe', null, null);
    expect(unsafeHints.detectedUrl).toBe('');

    const activeThread: AgentThread = {
      id: 'thread_1',
      ownerId: 'uid_1',
      title: 'Stripe Prep',
      targetCompany: 'Stripe',
      targetRole: 'Backend Engineer',
      activeRunId: 'run_1',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:05:00.000Z',
    };
    const activeRun = makeActiveRun(true);

    // Clarifying question against existing report -> follow-up route
    const followUp = extractChatContext(
      'Why did you highlight Queue Engine in the talking points?',
      activeThread,
      activeRun
    );
    expect(followUp.isFollowUpQuestion).toBe(true);
    expect(followUp.inferredCompany).toBe('Stripe');

    // Explicit workflow verb even when report exists -> launches coordinator run
    const reRun = extractChatContext(
      'Rebuild the battlecard and tailor my resume for Staff Engineer at Datadog',
      activeThread,
      activeRun
    );
    expect(reRun.isFollowUpQuestion).toBe(false);
    expect(reRun.inferredCompany).toBe('Datadog');
    expect(reRun.inferredRole.toLowerCase()).toBe('staff engineer');
  });

  it('derives workspace files without duplicating saved run outputs', () => {
    const profile = makeProfile();
    const activeRun = makeActiveRun(true);

    const savedResume: ResumeVersion = {
      id: 'res_saved_1',
      ownerId: 'uid_1',
      title: 'Saved Stripe Resume',
      companyName: 'Stripe',
      targetRole: 'Backend Engineer',
      versionNumber: 1,
      status: 'approved',
      originalSummary: 'Original summary',
      tailoredSummary: 'Summary',
      selectedExperiences: [],
      selectedProjects: [],
      skillsHighlighted: ['Go'],
      recommendedKeywords: [],
      changesComparison: [],
      factualGuardrailNotes: 'Verified',
      createdAt: '2026-12-01T10:06:00.000Z',
    };

    const savedBattlecard: Battlecard = {
      id: 'bc_saved_1',
      ownerId: 'uid_1',
      companyName: 'Datadog',
      jobTitle: 'Backend Engineer',
      companyOverview: 'Observability pipelines',
      requiredSkills: ['Go'],
      matchingSkills: ['Go'],
      relevantProjects: [],
      technicalTopics: [],
      likelyQuestions: [],
      hrPrep: [],
      companyPrep: [],
      questionsToAsk: [],
      checklist: [],
      createdAt: '2026-12-01T10:07:00.000Z',
    };

    const researchReports: CompanyResearchReport[] = [
      {
        id: 'rep_1',
        ownerId: 'uid_1',
        companyName: 'Datadog',
        targetRole: 'Backend Engineer',
        overview: 'Monitoring platform',
        industry: 'Observability',
        productsAndServices: ['APM'],
        technologyContext: ['Go'],
        recentDevelopments: [],
        engineeringInfo: 'Distributed tracing teams',
        roleInfo: 'Backend Engineer',
        interviewPrepResources: [],
        unavailableInfoNotes: [],
        factsVsAnalysis: { verifiedFacts: [], aiAnalysis: [] },
        sources: [],
        createdAt: '2026-12-01T09:00:00.000Z',
      },
    ];

    const jobs: JobAnalysis[] = [
      {
        id: 'job_1',
        ownerId: 'uid_1',
        companyName: 'Datadog',
        jobTitle: 'Backend Engineer',
        location: 'New York, NY',
        sourceType: 'url',
        sourceUrl: 'https://datadoghq.com/jobs/1',
        rawText: 'Go backend systems',
        mandatorySkills: ['Go'],
        preferredSkills: ['Kafka'],
        responsibilities: [],
        experienceRequirements: [],
        educationRequirements: [],
        importantKeywords: ['Observability'],
        qualifications: [],
        comparison: {
          matchingSkills: ['Go'],
          missingSkills: [],
          partialSkills: [],
          skillsNeedingEvidence: [],
          relevantProjects: [],
          honestAssessment: 'Good fit.',
        },
        createdAt: '2026-12-01T09:00:00.000Z',
      },
    ];

    const interviews: InterviewSession[] = [
      {
        id: 'int_1',
        ownerId: 'uid_1',
        companyName: 'Datadog',
        jobTitle: 'Backend Engineer',
        status: 'in_progress',
        questions: [
          {
            id: 'iq_1',
            category: 'technical',
            question: 'Explain trace sampling.',
            guidance: 'Discuss head vs tail sampling.',
          },
        ],
        answers: [],
        createdAt: '2026-12-01T09:00:00.000Z',
      },
    ];

    const files = deriveWorkspaceFiles({
      profile,
      resumes: [savedResume],
      researchReports,
      jobs,
      interviews,
      battlecards: [savedBattlecard],
      activeRun,
      attachedResumeName: 'maya_resume.pdf',
    });

    expect(files.some((f) => f.kind === 'uploaded_resume' && f.title === 'maya_resume.pdf')).toBe(true);
    expect(files.some((f) => f.kind === 'candidate_profile')).toBe(true);
    expect(files.some((f) => f.id === 'run_resume_run_1')).toBe(true);
    expect(files.some((f) => f.id === 'res_saved_1' && f.canRename && f.canDelete && f.canExportPdf)).toBe(true);
    expect(files.some((f) => f.id === 'run_battlecard_run_1')).toBe(true);
    expect(files.some((f) => f.id === 'run_interview_run_1')).toBe(true);
    expect(files.some((f) => f.id === 'run_research_run_1')).toBe(true);

    // When activeRun already references savedResumeId and savedBattlecardId, run duplicates are suppressed
    const dedupedRun: AgentRunRecord = {
      ...activeRun,
      consolidatedReport: {
        ...activeRun.consolidatedReport!,
        savedResumeId: 'res_saved_1',
        savedBattlecardId: 'bc_saved_1',
      },
    };
    const dedupedFiles = deriveWorkspaceFiles({
      profile,
      resumes: [savedResume],
      researchReports: [],
      jobs: [],
      interviews: [],
      battlecards: [savedBattlecard],
      activeRun: dedupedRun,
    });
    expect(dedupedFiles.some((f) => f.id === 'run_resume_run_1')).toBe(false);
    expect(dedupedFiles.some((f) => f.id === 'run_battlecard_run_1')).toBe(false);
  });

  it('derives deduplicated, sanitized workspace sources across active run, research reports, and job URLs', () => {
    const activeRun = makeActiveRun(true);
    const researchReports: CompanyResearchReport[] = [
      {
        id: 'rep_1',
        ownerId: 'uid_1',
        companyName: 'Stripe',
        targetRole: 'Backend Engineer',
        overview: 'Payments',
        industry: 'FinTech',
        productsAndServices: [],
        technologyContext: [],
        recentDevelopments: [],
        engineeringInfo: '',
        roleInfo: '',
        interviewPrepResources: [],
        unavailableInfoNotes: [],
        factsVsAnalysis: { verifiedFacts: [], aiAnalysis: [] },
        sources: [
          // Duplicate of activeRun source -> deduplicated
          {
            title: 'Stripe Engineering Blog',
            url: 'https://stripe.com/blog/engineering',
            domain: 'stripe.com',
            retrievedAt: '2026-12-01T10:01:00.000Z',
          },
          {
            title: 'Stripe Docs',
            url: 'https://docs.stripe.com/api',
            domain: 'docs.stripe.com',
            retrievedAt: '2026-12-01T10:02:00.000Z',
          },
        ],
        createdAt: '2026-12-01T10:00:00.000Z',
      },
    ];
    const jobs: JobAnalysis[] = [
      {
        id: 'job_1',
        ownerId: 'uid_1',
        companyName: 'Stripe',
        jobTitle: 'Backend Engineer',
        location: 'Remote',
        sourceType: 'url',
        sourceUrl: 'https://stripe.com/jobs/listing/backend/123',
        rawText: 'Go and Ruby',
        mandatorySkills: ['Go'],
        preferredSkills: [],
        responsibilities: [],
        experienceRequirements: [],
        educationRequirements: [],
        importantKeywords: [],
        qualifications: [],
        comparison: {
          matchingSkills: ['Go'],
          missingSkills: [],
          partialSkills: [],
          skillsNeedingEvidence: [],
          relevantProjects: [],
          honestAssessment: 'Good fit.',
        },
        createdAt: '2026-12-01T10:00:00.000Z',
      },
    ];

    const sources = deriveWorkspaceSources({ activeRun, researchReports, jobs });
    expect(sources.map((s) => s.url)).toEqual([
      'https://stripe.com/blog/engineering',
      'https://docs.stripe.com/api',
      'https://stripe.com/jobs/listing/backend/123',
    ]);
    expect(sources.some((s) => s.url.startsWith('javascript:'))).toBe(false);
  });

  it('derives accurate profile connection states without hardcoded defaults', () => {
    expect(deriveProfileConnectionState(null, true)).toEqual({
      isConnected: false,
      isLoading: true,
      candidateName: '',
      compactSummary: '',
      completionPercentage: 0,
    });

    expect(deriveProfileConnectionState(null, false)).toEqual({
      isConnected: false,
      isLoading: false,
      candidateName: '',
      compactSummary: '',
      completionPercentage: 0,
    });

    const profile = makeProfile();
    const connected = deriveProfileConnectionState(profile, false);
    expect(connected.isConnected).toBe(true);
    expect(connected.isLoading).toBe(false);
    expect(connected.candidateName).toBe('Maya Patel');
    expect(connected.compactSummary).toContain('Backend Software Engineer');
    expect(connected.compactSummary).toContain('1 project');
    expect(connected.completionPercentage).toBeGreaterThan(0);

    // When no profile and no saved docs exist, deriveWorkspaceFiles returns empty so empty state displays cleanly
    expect(
      deriveWorkspaceFiles({
        profile: null,
        resumes: [],
        researchReports: [],
        jobs: [],
        interviews: [],
        battlecards: [],
        activeRun: null,
      })
    ).toEqual([]);
  });

  it('surfaces live hiringResearch specialist sources before consolidatedReport completes', () => {
    const runningRun: AgentRunRecord = {
      ...makeActiveRun(false),
      status: 'running',
      specialistResults: {
        hiringResearch: {
          data: {
            companyResearch: {
              sources: [
                {
                  title: 'Live Datadog Tech Blog',
                  url: 'https://www.datadoghq.com/blog/engineering/',
                  domain: 'datadoghq.com',
                  retrievedAt: '2026-12-01T10:02:00.000Z',
                },
              ],
            },
          },
        },
      },
    };
    const sources = deriveWorkspaceSources({ activeRun: runningRun, researchReports: [], jobs: [] });
    expect(sources).toHaveLength(1);
    expect(sources[0].url).toBe('https://www.datadoghq.com/blog/engineering/');
    expect(sources[0].origin).toBe('Active Run Research');
  });

  it('builds tailored quick action prompts and routes each quick action to the expected coordinator agents', () => {
    const profile = makeProfile();
    const snapshot = buildCandidateContextSnapshot({
      uid: 'uid_1',
      profile,
      source: 'injected_test_context',
    });

    const makeInput = (goal: string, targetCompany = '', targetRole = ''): CoordinatorGoalInput =>
      CoordinatorGoalInputSchema.parse({
        goal,
        targetCompany,
        targetRole,
      });

    const researchPrompt = buildQuickActionPrompt('research_company', {
      targetCompany: 'Cloudflare',
      profile,
    });
    expect(researchPrompt).toContain('Cloudflare');
    expect(researchPrompt).toContain('Backend Engineer');
    const researchPlan = buildDeterministicExecutionPlan(makeInput(researchPrompt), snapshot);
    expect(researchPlan.intent).toBe('company_research_focus');
    expect(researchPlan.resolvedCompany).toBe('Cloudflare');
    expect(researchPlan.agentsSelected).toContain('HiringResearchAgent');

    const resumePrompt = buildQuickActionPrompt('tailor_resume', { profile });
    const resumePlan = buildDeterministicExecutionPlan(makeInput(resumePrompt), snapshot);
    expect(resumePlan.intent).toBe('resume_focus');
    expect(resumePlan.agentsSelected).toEqual(['HiringResearchAgent', 'ResumeSpecialistAgent']);
    expect(
      resumePlan.stepsPlanned.find((s) => s.agentName === 'ResumeSpecialistAgent')?.toolNames
    ).toContain('resume_tailor');

    const interviewPrompt = buildQuickActionPrompt('prepare_interview', { profile });
    const interviewPlan = buildDeterministicExecutionPlan(makeInput(interviewPrompt), snapshot);
    expect(interviewPlan.intent).toBe('interview_focus');
    expect(interviewPlan.agentsSelected).toContain('InterviewSpecialistAgent');

    const battlecardPrompt = buildQuickActionPrompt('build_battlecard', {
      targetCompany: 'Datadog',
      profile,
    });
    const battlecardPlan = buildDeterministicExecutionPlan(makeInput(battlecardPrompt), snapshot);
    expect(battlecardPlan.intent).toBe('interview_focus');
    expect(battlecardPlan.resolvedCompany).toBe('Datadog');
    expect(battlecardPlan.agentsSelected).toContain('HiringResearchAgent');
    expect(battlecardPlan.agentsSelected).toContain('InterviewSpecialistAgent');
  });
});
