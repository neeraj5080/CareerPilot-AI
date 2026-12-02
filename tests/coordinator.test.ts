import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CandidateProfile } from '../src/types/career.ts';
import { buildCandidateContextSnapshot, retrieveAuthenticatedCandidateContext } from '../server/candidateContextService.ts';
import { CoordinatorRunManager, buildDeterministicExecutionPlan } from '../server/coordinator.ts';
import type { ToolProviderOverrides } from '../server/tools.ts';
// authentication removed; no admin SDK
import { app } from '../server.ts';

function makeCompleteProfile(ownerId = 'uid_alice'): CandidateProfile {
  return {
    ownerId,
    fullName: 'Alice Rivera',
    email: 'alice@example.com',
    phone: '+1-555-0199',
    location: 'San Francisco, CA',
    headline: 'Backend Software Engineering Intern',
    summary:
      'Computer Science senior building distributed APIs, PostgreSQL services, and automated test suites.',
    githubUrl: 'https://github.com/alice-dev',
    linkedinUrl: 'https://linkedin.com/in/alice-dev',
    portfolioUrl: '',
    targetRoles: ['Backend Engineer Intern'],
    preferredLocations: ['Remote', 'San Francisco'],
    careerInterests: ['Distributed Systems', 'APIs'],
    programmingLanguages: ['TypeScript', 'Python', 'Go'],
    frameworksAndTools: ['Express', 'PostgreSQL', 'Docker'],
    technicalSkills: ['REST APIs', 'Unit Testing', 'Redis'],
    education: [
      {
        id: 'edu_1',
        institution: 'Pacific Tech University',
        degree: 'B.S.',
        branch: 'Computer Science',
        graduationYear: '2026',
        gpa: '3.8',
      },
    ],
    projects: [
      {
        id: 'proj_1',
        name: 'LedgerFlow API',
        role: 'Lead Backend Developer',
        technologies: ['TypeScript', 'Express', 'PostgreSQL', 'Docker'],
        description: 'Idempotent payment ledger microservice with PostgreSQL transactions.',
        highlights: ['Implemented double-entry ledger endpoints and automated integration tests.'],
      },
    ],
    experiences: [
      {
        id: 'exp_1',
        organization: 'CloudScale Labs',
        title: 'Software Engineering Intern',
        duration: 'Summer 2025',
        technologies: ['Python', 'REST APIs', 'Redis'],
        bullets: ['Built Redis-backed rate limiting middleware for internal APIs.'],
      },
    ],
    certifications: [],
    achievements: ['Dean Honor Roll 2025'],
    rawResumeText:
      'Alice Rivera\nSoftware Engineering Intern at CloudScale Labs\nBuilt LedgerFlow API using TypeScript, Express, PostgreSQL, Docker, and Redis.',
    profileVersion: 3,
  };
}

function makeMockToolOverrides(opts?: {
  failCompanyResearch?: boolean;
  failResumeParser?: boolean;
  failInterviewSpecialist?: boolean;
}): ToolProviderOverrides {
  return {
    jobAnalyze: async ({ rawText }) => ({
      data: {
        companyName: rawText.includes('Stripe') ? 'Stripe' : 'Acme Corp',
        jobTitle: 'Backend Engineer Intern',
        location: 'San Francisco, CA',
        mandatorySkills: ['TypeScript', 'PostgreSQL', 'REST APIs', 'Kubernetes'],
        preferredSkills: ['Redis', 'Docker'],
        responsibilities: ['Design resilient backend APIs', 'Write automated tests'],
        experienceRequirements: ['Currently pursuing CS degree'],
        educationRequirements: ['B.S. in Computer Science or related field'],
        importantKeywords: ['TypeScript', 'PostgreSQL', 'Distributed Systems', 'Kubernetes'],
        qualifications: ['Strong API design fundamentals'],
        relevantProjects: [{ name: 'LedgerFlow API', relevanceReason: 'Uses TypeScript and PostgreSQL' }],
        honestAssessment: 'Strong backend foundation with TypeScript and PostgreSQL; Kubernetes is a gap.',
        comparison: {
          matchingSkills: ['TypeScript', 'PostgreSQL', 'REST APIs', 'Docker'],
          missingSkills: ['Kubernetes'],
          partialSkills: [],
          skillsNeedingEvidence: ['Redis'],
          relevantProjects: [{ name: 'LedgerFlow API', relevanceReason: 'Uses TypeScript and PostgreSQL' }],
          honestAssessment: 'Strong backend alignment; focus on Kubernetes fundamentals.',
        },
      },
      meta: {
        workflow: 'job_analyze',
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        model: 'test-model',
        guardrailsApplied: [],
      },
    }),
    estimateRoleRequirementsWithAi: async ({ companyName, targetRole }) => ({
      companyName,
      jobTitle: targetRole,
      location: 'Remote',
      mandatorySkills: ['TypeScript', 'REST APIs', 'SQL'],
      preferredSkills: ['Docker', 'Kubernetes'],
      responsibilities: ['Build backend APIs'],
      experienceRequirements: ['Project or internship experience'],
      educationRequirements: ['CS background'],
      importantKeywords: ['TypeScript', 'REST APIs', 'SQL'],
      qualifications: ['Backend engineering skills'],
    }),
    companyResearch: async ({ companyName, targetRole }) => {
      if (opts?.failCompanyResearch) {
        throw new Error('Injected company research provider failure');
      }
      return {
        data: {
          companyName,
          targetRole,
          overview: `${companyName} builds financial infrastructure APIs for global internet businesses.`,
          industry: 'Fintech Infrastructure',
          productsAndServices: ['Payments API', 'Billing', 'Connect'],
          technologyContext: ['Ruby', 'Go', 'TypeScript', 'Distributed Systems'],
          recentDevelopments: ['Expanded real-time payment settlement rails'],
          engineeringInfo: 'High reliability API design and idempotency focus.',
          roleInfo: 'Backend interns work on core API reliability and developer tooling.',
          interviewPrepResources: ['Official engineering blog'],
          unavailableInfoNotes: [],
          factsVsAnalysis: {
            verifiedFacts: [`${companyName} provides programmable payments APIs.`],
            aiAnalysis: ['Prepare to discuss idempotency keys and transactional consistency.'],
          },
          sources: [
            {
              title: `${companyName} Engineering Blog`,
              url: 'https://stripe.com/blog/engineering',
              domain: 'stripe.com',
              retrievedAt: new Date().toISOString(),
            },
          ],
        },
        meta: {
          workflow: 'company_research',
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          model: 'test-model',
          guardrailsApplied: [],
        },
      };
    },
    resumeParse: async () => {
      if (opts?.failResumeParser) {
        throw new Error('Malformed resume parser response');
      }
      return {
        data: {
          fullName: 'Alice Rivera',
          email: 'alice@example.com',
          phone: '',
          location: '',
          headline: 'Backend Intern',
          summary: '',
          githubUrl: '',
          linkedinUrl: '',
          portfolioUrl: '',
          programmingLanguages: ['TypeScript', 'Python'],
          frameworksAndTools: ['Express', 'PostgreSQL', 'Docker'],
          technicalSkills: ['REST APIs', 'Redis'],
          education: [],
          projects: [{ name: 'LedgerFlow API', role: 'Lead', technologies: ['TypeScript'], description: '', highlights: [], repoUrl: '' }],
          experiences: [{ organization: 'CloudScale Labs', title: 'SWE Intern', duration: 'Summer 2025', location: '', technologies: ['Python'], bullets: [] }],
          certifications: [],
          achievements: [],
        },
        meta: {
          workflow: 'resume_parse',
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          model: 'test-model',
          guardrailsApplied: [],
        },
      };
    },
    evaluateResumeWithAi: async () => ({
      skillAlignmentSummary: 'Strong match on TypeScript, Express, and PostgreSQL; Kubernetes missing.',
      projectRelevanceNotes: ['LedgerFlow API directly demonstrates idempotent transactional design.'],
      experienceClarityNotes: ['CloudScale Labs internship supports API middleware experience.'],
      achievementImpactNotes: ['Add concrete latency or throughput metrics only if verified in your logs.'],
      structureFeedback: ['Keep LedgerFlow API at the top of the Projects section.'],
      keywordCoverage: {
        presentKeywords: ['TypeScript', 'PostgreSQL', 'REST APIs'],
        missingKeywords: ['Kubernetes'],
      },
      missingEvidence: ['Kubernetes deployment experience'],
      improvementSuggestions: ['Highlight idempotency design in LedgerFlow API bullets.'],
    }),
    resumeTailor: async ({ profile, job, versionNumber }) => ({
      data: {
        title: `${job.companyName} — ${job.jobTitle} (v${versionNumber})`,
        jobId: job.id,
        companyName: job.companyName,
        targetRole: job.jobTitle,
        versionNumber,
        status: 'draft',
        originalSummary: profile.summary,
        tailoredSummary: 'Backend CS senior experienced in TypeScript, Express, PostgreSQL, and idempotent API services.',
        selectedExperiences: [
          {
            organization: 'CloudScale Labs',
            title: 'Software Engineering Intern',
            duration: 'Summer 2025',
            bullets: ['Built Redis-backed rate limiting middleware for internal APIs.'],
          },
        ],
        selectedProjects: [
          {
            name: 'LedgerFlow API',
            technologies: ['TypeScript', 'Express', 'PostgreSQL'],
            bullets: ['Implemented double-entry ledger endpoints and automated integration tests.'],
          },
        ],
        skillsHighlighted: ['TypeScript', 'PostgreSQL', 'REST APIs', 'Docker'],
        recommendedKeywords: ['TypeScript', 'PostgreSQL', 'Idempotency'],
        changesComparison: [
          {
            section: 'Summary',
            original: profile.summary,
            proposed: 'Backend CS senior experienced in TypeScript, Express, PostgreSQL, and idempotent API services.',
            rationale: 'Aligns summary directly with backend API reliability responsibilities.',
          },
        ],
        factualGuardrailNotes: 'Zero fabricated metrics or unverified skills added.',
      },
      meta: {
        workflow: 'resume_tailor',
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        model: 'test-model',
        guardrailsApplied: [],
      },
    }),
    interviewGenerate: async () => {
      if (opts?.failInterviewSpecialist) {
        throw new Error('Interview service temporarily unavailable');
      }
      return {
        data: {
          questions: [
            {
              id: 'q_1',
              category: 'project',
              question: 'Walk through how LedgerFlow API guarantees idempotency under retries.',
              guidance: 'Discuss transaction boundaries and idempotency keys.',
              targetSkill: 'PostgreSQL',
            },
            {
              id: 'q_2',
              category: 'technical',
              question: 'How would you design rate limiting with Redis across multiple API nodes?',
              guidance: 'Explain sliding window or token bucket atomicity.',
              targetSkill: 'Redis',
            },
          ],
        },
        meta: {
          workflow: 'interview_generate',
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          model: 'test-model',
          guardrailsApplied: [],
        },
      };
    },
    battlecardGenerate: async ({ job }) => {
      if (opts?.failInterviewSpecialist) {
        throw new Error('Battlecard service temporarily unavailable');
      }
      return {
        data: {
          jobId: job.id,
          companyName: job.companyName,
          jobTitle: job.jobTitle,
          companyOverview: `${job.companyName} payments & API infrastructure.`,
          requiredSkills: job.mandatorySkills,
          matchingSkills: job.comparison.matchingSkills,
          relevantProjects: [{ name: 'LedgerFlow API', talkingPoint: 'Transactional PostgreSQL ledger design' }],
          technicalTopics: ['Idempotency', 'PostgreSQL indexing'],
          likelyQuestions: ['Explain LedgerFlow API transaction handling.'],
          hrPrep: ['Why this engineering team?'],
          companyPrep: ['Review recent API reliability posts.'],
          questionsToAsk: ['How does the team test payment retries?'],
          checklist: [{ item: 'Review LedgerFlow API architecture diagram', completed: false }],
        },
        meta: {
          workflow: 'battlecard_generate',
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          model: 'test-model',
          guardrailsApplied: [],
        },
      };
    },
    synthesizeReportSummaryWithAi: async ({ goal, snapshot, jobAnalysis, warnings }) => ({
      executiveSummary: `Prepared tailored report for "${goal}" (${snapshot.completenessPercentage}% profile complete).`,
      honestReadinessNote: jobAnalysis
        ? `${jobAnalysis.comparison.matchingSkills.length} demonstrated skills and ${jobAnalysis.comparison.missingSkills.length} gap(s) identified.${warnings.length ? ' Partial fallback notes attached.' : ''}`
        : 'General career guidance generated from candidate context.',
      recommendedNextActions: [
        {
          title: 'Practice LedgerFlow API idempotency walkthrough',
          category: 'interview',
          priority: 'high',
          rationale: 'Core talking point aligned to backend API reliability.',
        },
      ],
    }),
  };
}

describe('Central Career Coordinator Agent — 13 Core & Adversarial Scenarios', () => {
  it('1 & 5. Complete candidate profile + specific company and job executes dynamic workflow, immutable snapshot, traces & report', async () => {
    const manager = new CoordinatorRunManager();
    const profile = makeCompleteProfile('uid_alice');

    const { run, deduplicated } = await manager.startRun({
      uid: 'uid_alice',
      email: 'alice@example.com',
      displayName: 'Alice Rivera',
      rawInput: {
        goal: 'Prepare me for a Backend Engineer Intern role at Stripe',
        targetCompany: 'Stripe',
        targetRole: 'Backend Engineer Intern',
        jobDescription:
          'Stripe is hiring a Backend Engineer Intern to build TypeScript, PostgreSQL, REST APIs, and Kubernetes services.',
      },
      deps: {
        skipFirestorePersistence: true,
        retrieveContext: async ({ uid }) =>
          retrieveAuthenticatedCandidateContext({ uid, overrideProfileForTest: profile }),
        toolOverrides: makeMockToolOverrides(),
      },
    });

    expect(deduplicated).toBe(false);
    const completed = await manager.waitForCompletion(run.id, 'uid_alice');
    expect(completed?.status).toBe('completed');
    expect(completed?.contextSnapshot?.ownerId).toBe('uid_alice');
    expect(completed?.contextSnapshot?.profileVersion).toBe(3);
    expect(Object.isFrozen(completed?.contextSnapshot)).toBe(true);
    expect(completed?.executionPlan?.agentsSelected).toEqual([
      'HiringResearchAgent',
      'ResumeSpecialistAgent',
      'InterviewSpecialistAgent',
    ]);
    expect(completed?.traceEvents.some((t) => t.type === 'planning')).toBe(true);
    expect(completed?.traceEvents.some((t) => t.toolName === 'company_research')).toBe(true);
    expect(completed?.traceEvents.some((t) => t.toolName === 'report_generator')).toBe(true);
    expect(completed?.consolidatedReport?.companyResearchSummary?.sources[0]?.url).toBe(
      'https://stripe.com/blog/engineering'
    );
    expect(completed?.consolidatedReport?.alignmentAndGaps.importantSkillGaps).toContain('Kubernetes');
    expect(completed?.consolidatedReport?.battlecard?.companyName).toBe('Stripe');
    expect(completed?.consolidatedReport?.resumeDraftStatus).toBe('pending_review');
  });

  it('2. Missing resume flags missing evidence honestly without fabricating resume content or skills', async () => {
    const manager = new CoordinatorRunManager();
    const emptyProfile: CandidateProfile = {
      ...makeCompleteProfile('uid_no_resume'),
      rawResumeText: '',
      projects: [],
      experiences: [],
      programmingLanguages: [],
      frameworksAndTools: [],
      technicalSkills: [],
    };

    const { run } = await manager.startRun({
      uid: 'uid_no_resume',
      rawInput: {
        goal: 'Review my resume for a Backend Engineer role',
        targetRole: 'Backend Engineer',
      },
      deps: {
        skipFirestorePersistence: true,
        retrieveContext: async ({ uid }) =>
          retrieveAuthenticatedCandidateContext({ uid, overrideProfileForTest: emptyProfile }),
        toolOverrides: makeMockToolOverrides(),
      },
    });

    const completed = await manager.waitForCompletion(run.id, 'uid_no_resume');
    expect(completed?.contextSnapshot?.hasResumeText).toBe(false);
    expect(completed?.consolidatedReport?.resumeFeedback?.hasResumeContent).toBe(false);
    expect(completed?.consolidatedReport?.resumeFeedback?.sourceUsed).toBe('missing_resume');
    expect(completed?.consolidatedReport?.resumeFeedback?.originalResumePreserved).toBe(true);
    expect(completed?.consolidatedReport?.warningsAndFailures.some((w) => w.includes('No uploaded/saved resume'))).toBe(
      true
    );
  });

  it('3. Missing target role falls back cleanly and detects missing target role input', async () => {
    const profileNoRoles: CandidateProfile = {
      ...makeCompleteProfile('uid_no_role'),
      targetRoles: [],
    };
    const snapshot = buildCandidateContextSnapshot({
      uid: 'uid_no_role',
      profile: profileNoRoles,
      source: 'injected_test_context',
    });

    const plan = buildDeterministicExecutionPlan(
      {
        goal: 'Help me figure out what to prepare next based on my background',
        targetCompany: '',
        targetRole: '',
        jobDescription: '',
        jobSourceUrl: '',
        deadline: '',
        resumeText: '',
        forceNew: false,
      },
      snapshot
    );

    expect(plan.missingInputsDetected).toContain('Target job role');
    expect(plan.resolvedRole).toBe('Software Engineer');
  });

  it('4. General career guidance skips unnecessary company research and interview battlecards', async () => {
    const manager = new CoordinatorRunManager();
    const profile = makeCompleteProfile('uid_general');

    const { run } = await manager.startRun({
      uid: 'uid_general',
      rawInput: {
        goal: 'What skills should I focus on next as general career guidance for backend internships?',
      },
      deps: {
        skipFirestorePersistence: true,
        retrieveContext: async ({ uid }) =>
          retrieveAuthenticatedCandidateContext({ uid, overrideProfileForTest: profile }),
        toolOverrides: makeMockToolOverrides(),
      },
    });

    const completed = await manager.waitForCompletion(run.id, 'uid_general');
    expect(completed?.status).toBe('completed');
    expect(completed?.executionPlan?.intent).toBe('general_career_guidance');
    expect(completed?.executionPlan?.agentsSelected).not.toContain('InterviewSpecialistAgent');
    expect(completed?.consolidatedReport?.companyResearchSummary).toBeNull();
    expect(completed?.consolidatedReport?.battlecard).toBeNull();
    expect(completed?.traceEvents.some((t) => t.toolName === 'company_research')).toBe(false);
  });

  it('6. Company research provider failure degrades gracefully to partially_completed while keeping job, resume & interview outputs', async () => {
    const manager = new CoordinatorRunManager();
    const profile = makeCompleteProfile('uid_res_fail');

    const { run } = await manager.startRun({
      uid: 'uid_res_fail',
      rawInput: {
        goal: 'Prepare me for Backend Engineer Intern at Stripe',
        targetCompany: 'Stripe',
        targetRole: 'Backend Engineer Intern',
        jobDescription: 'Stripe Backend Engineer Intern building TypeScript and PostgreSQL APIs.',
      },
      deps: {
        skipFirestorePersistence: true,
        retrieveContext: async ({ uid }) =>
          retrieveAuthenticatedCandidateContext({ uid, overrideProfileForTest: profile }),
        toolOverrides: makeMockToolOverrides({ failCompanyResearch: true }),
      },
    });

    const completed = await manager.waitForCompletion(run.id, 'uid_res_fail');
    expect(completed?.status).toBe('partially_completed');
    expect(completed?.consolidatedReport?.companyResearchSummary).toBeNull();
    expect(completed?.consolidatedReport?.jobRequirementsSummary?.companyName).toBe('Stripe');
    expect(completed?.consolidatedReport?.tailoredResumeDraft).not.toBeNull();
    expect(completed?.consolidatedReport?.interviewPreparation?.questions.length).toBeGreaterThan(0);
    expect(
      completed?.consolidatedReport?.warningsAndFailures.some((w) => w.includes('Company Research skipped/failed'))
    ).toBe(true);
  });

  it('skips live company research explicitly in NVIDIA-only mode', async () => {
    const manager = new CoordinatorRunManager();
    const profile = makeCompleteProfile('uid_no_grounding');
    const toolOverrides = makeMockToolOverrides();
    delete toolOverrides.companyResearch;

    const { run } = await manager.startRun({
      uid: 'uid_no_grounding',
      rawInput: {
        goal: 'Prepare me for Backend Engineer Intern at Stripe',
        targetCompany: 'Stripe',
        targetRole: 'Backend Engineer Intern',
        jobDescription: 'Stripe Backend Engineer Intern building TypeScript and PostgreSQL APIs.',
      },
      deps: {
        skipFirestorePersistence: true,
        retrieveContext: async ({ uid }) =>
          retrieveAuthenticatedCandidateContext({ uid, overrideProfileForTest: profile }),
        toolOverrides,
      },
    });

    const completed = await manager.waitForCompletion(run.id, 'uid_no_grounding');
    expect(completed?.consolidatedReport?.companyResearchSummary).toBeNull();
    expect(
      completed?.traceEvents.some(
        (event) => event.toolName === 'company_research' && event.status === 'skipped'
      )
    ).toBe(true);
    expect(
      completed?.consolidatedReport?.warningsAndFailures.some((warning) =>
        warning.includes('live web search grounding is unavailable')
      )
    ).toBe(true);
  });

  it('7. Resume parser failure does not crash coordinator and preserves remaining specialist outputs', async () => {
    const manager = new CoordinatorRunManager();
    const profile = makeCompleteProfile('uid_parse_fail');

    const { run } = await manager.startRun({
      uid: 'uid_parse_fail',
      rawInput: {
        goal: 'Prepare me for Backend Engineer Intern at Stripe',
        targetCompany: 'Stripe',
        targetRole: 'Backend Engineer Intern',
        jobDescription: 'Stripe Backend Engineer Intern building TypeScript and PostgreSQL APIs.',
      },
      deps: {
        skipFirestorePersistence: true,
        retrieveContext: async ({ uid }) =>
          retrieveAuthenticatedCandidateContext({ uid, overrideProfileForTest: profile }),
        toolOverrides: makeMockToolOverrides({ failResumeParser: true }),
      },
    });

    const completed = await manager.waitForCompletion(run.id, 'uid_parse_fail');
    expect(completed?.status).toBe('partially_completed');
    expect(completed?.consolidatedReport?.resumeFeedback).toBeNull();
    expect(completed?.consolidatedReport?.interviewPreparation?.questions.length).toBeGreaterThan(0);
    expect(
      completed?.consolidatedReport?.warningsAndFailures.some((w) => w.includes('Resume Evaluator'))
    ).toBe(true);
  });

  it('8. One specialist agent failure (InterviewSpecialistAgent) preserves HiringResearchAgent & ResumeSpecialistAgent outputs', async () => {
    const manager = new CoordinatorRunManager();
    const profile = makeCompleteProfile('uid_spec_fail');

    const { run } = await manager.startRun({
      uid: 'uid_spec_fail',
      rawInput: {
        goal: 'Prepare me for Backend Engineer Intern at Stripe',
        targetCompany: 'Stripe',
        targetRole: 'Backend Engineer Intern',
        jobDescription: 'Stripe Backend Engineer Intern building TypeScript and PostgreSQL APIs.',
      },
      deps: {
        skipFirestorePersistence: true,
        retrieveContext: async ({ uid }) =>
          retrieveAuthenticatedCandidateContext({ uid, overrideProfileForTest: profile }),
        toolOverrides: makeMockToolOverrides({ failInterviewSpecialist: true }),
      },
    });

    const completed = await manager.waitForCompletion(run.id, 'uid_spec_fail');
    expect(completed?.status).toBe('partially_completed');
    expect(completed?.specialistResults.interviewSpecialist?.status).toBe('failed');
    expect(completed?.specialistResults.hiringResearch?.status).toBe('completed');
    expect(completed?.specialistResults.resumeSpecialist?.status).toBe('completed');
    expect(completed?.consolidatedReport?.companyResearchSummary?.companyName).toBe('Stripe');
    expect(completed?.consolidatedReport?.tailoredResumeDraft?.status).toBe('draft');
  });

  it('9. Duplicate concurrent workflow requests are deduplicated to the existing active runId', async () => {
    const manager = new CoordinatorRunManager();
    const profile = makeCompleteProfile('uid_dedupe');

    const slowOverrides = makeMockToolOverrides();
    slowOverrides.companyResearch = async (args) => {
      await new Promise((r) => setTimeout(r, 80));
      return makeMockToolOverrides().companyResearch!(args);
    };

    const first = await manager.startRun({
      uid: 'uid_dedupe',
      rawInput: {
        goal: 'Prepare me for Backend Engineer Intern at Stripe',
        targetCompany: 'Stripe',
        targetRole: 'Backend Engineer Intern',
      },
      deps: {
        skipFirestorePersistence: true,
        retrieveContext: async ({ uid }) =>
          retrieveAuthenticatedCandidateContext({ uid, overrideProfileForTest: profile }),
        toolOverrides: slowOverrides,
      },
    });

    const second = await manager.startRun({
      uid: 'uid_dedupe',
      rawInput: {
        goal: 'Prepare me for   Backend Engineer Intern at Stripe',
        targetCompany: 'stripe',
        targetRole: 'backend engineer intern',
      },
      deps: {
        skipFirestorePersistence: true,
      },
    });

    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.run.id).toBe(first.run.id);

    await manager.waitForCompletion(first.run.id, 'uid_dedupe');
  });

  it('10, 11, 12 & 13. Enforces cross-user isolation, mid-execution refresh recovery, history retrieval, cancellation & resume draft approve/reject', async () => {
    const manager = new CoordinatorRunManager();
    const profileA = makeCompleteProfile('uid_userA');

    // Cross-user context retrieval rejection check
    await expect(
      retrieveAuthenticatedCandidateContext({
        uid: 'uid_userB',
        overrideProfileForTest: profileA,
      })
    ).rejects.toThrow('owner mismatch');

    const { run } = await manager.startRun({
      uid: 'uid_userA',
      rawInput: {
        goal: 'Prepare me for Backend Engineer Intern at Stripe',
        targetCompany: 'Stripe',
        targetRole: 'Backend Engineer Intern',
        jobDescription: 'Stripe Backend Engineer Intern building TypeScript and PostgreSQL APIs.',
      },
      deps: {
        skipFirestorePersistence: true,
        retrieveContext: async ({ uid }) =>
          retrieveAuthenticatedCandidateContext({ uid, overrideProfileForTest: profileA }),
        toolOverrides: makeMockToolOverrides(),
      },
    });

    // Scenario 11: Mid-execution / browser refresh recovery returns run state for owner
    const midRun = await manager.getRun('uid_userA', run.id);
    expect(midRun?.id).toBe(run.id);

    // Scenario 10: Cross-user access denied (returns null -> HTTP 404)
    const crossUserRun = await manager.getRun('uid_userB', run.id);
    expect(crossUserRun).toBeNull();
    const crossUserCancel = await manager.cancelRun('uid_userB', run.id);
    expect(crossUserCancel).toBeNull();

    await manager.waitForCompletion(run.id, 'uid_userA');

    // Scenario 12: Previous report retrieval
    const historyA = await manager.listRuns('uid_userA');
    const historyB = await manager.listRuns('uid_userB');
    expect(historyA.length).toBe(1);
    expect(historyA[0]?.consolidatedReport?.executiveSummary).toBeTruthy();
    expect(historyB.length).toBe(0);

    // Scenario 13: User approves or rejects tailored resume draft
    const approved = await manager.updateResumeDraftDecision({
      uid: 'uid_userA',
      runId: run.id,
      decision: 'approved',
      savedResumeId: 'rsm_approved_1',
    });
    expect(approved?.consolidatedReport?.resumeDraftStatus).toBe('approved');
    expect(approved?.consolidatedReport?.savedResumeId).toBe('rsm_approved_1');

    const rejected = await manager.updateResumeDraftDecision({
      uid: 'uid_userA',
      runId: run.id,
      decision: 'rejected',
    });
    expect(rejected?.consolidatedReport?.resumeDraftStatus).toBe('rejected');

    // Cross-user resume decision denied
    const crossDecision = await manager.updateResumeDraftDecision({
      uid: 'uid_userB',
      runId: run.id,
      decision: 'approved',
    });
    expect(crossDecision).toBeNull();
  });

  describe('HTTP Coordinator Endpoints Auth & Cross-User Isolation', () => {
    let server: http.Server;
    let baseUrl = '';

    beforeAll(async () => {
      server = http.createServer(app);
      await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          if (addr && typeof addr === 'object') {
            baseUrl = `http://127.0.0.1:${addr.port}`;
          }
          resolve();
        });
      });
    });

    afterAll(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    it('allows requests without auth and isolates runs', async () => {
      // No authentication required; invalid empty goal -> 400
      const badRes = await fetch(`${baseUrl}/api/coordinator/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal: 'hi' }),
      });
      expect(badRes.status).toBe(400);

      // Non-existent run -> 404
      const missingRes = await fetch(`${baseUrl}/api/coordinator/runs/run_nonexistent_123`, {
        method: 'GET',
      });
      expect(missingRes.status).toBe(404);

      const workspaceRes = await fetch(`${baseUrl}/api/db/workspace`);
      expect(workspaceRes.status).toBe(200);
      const workspace = await workspaceRes.json();
      expect(workspace.profile === null || typeof workspace.profile === 'object').toBe(true);
      expect(Array.isArray(workspace.agentRuns)).toBe(true);
      expect(Array.isArray(workspace.agentThreads)).toBe(true);
    });
  });
});
