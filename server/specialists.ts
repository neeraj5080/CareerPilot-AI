import type {
  AgentTraceEvent,
  CandidateContextSnapshot,
  CoordinatorGoalInput,
  SpecialistOutcome,
  ToolBattlecardOutput,
  ToolCompanyResearchOutput,
  ToolInterviewPrepOutput,
  ToolJobAnalyzerOutput,
  ToolResumeEvaluatorOutput,
  ToolResumeTailorOutput,
} from './schemas.ts';
import {
  toolBattlecardGenerator,
  toolCandidateProfileRetrieval,
  toolCompanyResearch,
  toolInterviewPreparation,
  toolJobDescriptionAnalyzer,
  toolResumeParserAndEvaluator,
  toolResumeTailor,
  type ToolExecutionContext,
  type ToolProviderOverrides,
} from './tools.ts';

export type TraceEmitter = (event: Omit<AgentTraceEvent, 'id' | 'timestamp'> & { id?: string }) => void;

// SPECIALIST 1: Hiring & Company Research Agent (Job Analyzer + Company Research)
export async function runHiringResearchSpecialist(
  params: {
    snapshot: CandidateContextSnapshot;
    input: CoordinatorGoalInput;
    resolvedCompany: string;
    resolvedRole: string;
    includeCompanyResearch: boolean;
    includeJobAnalysis: boolean;
    ctx?: ToolExecutionContext;
    emitTrace: TraceEmitter;
    overrides?: ToolProviderOverrides;
  }
): Promise<
  SpecialistOutcome<{
    jobAnalysis: ToolJobAnalyzerOutput | null;
    companyResearch: ToolCompanyResearchOutput | null;
  }>
> {
  const errors: string[] = [];
  const warnings: string[] = [];
  let jobAnalysis: ToolJobAnalyzerOutput | null = null;
  let companyResearch: ToolCompanyResearchOutput | null = null;

  params.emitTrace({
    type: 'delegation',
    agentName: 'HiringResearchAgent',
    summary: `Hiring Research Agent started (${params.includeJobAnalysis ? 'Job Analysis' : 'No JD'}${params.includeCompanyResearch ? ' + Company Research' : ''}).`,
    status: 'running',
  });

  // Step 1: Job Description Analyzer (runs first so company/role can be refined if JD reveals them)
  if (params.includeJobAnalysis) {
    params.emitTrace({
      type: 'tool_call',
      agentName: 'HiringResearchAgent',
      toolName: 'job_description_analyzer',
      summary: params.input.jobDescription
        ? 'Analyzing supplied job description against candidate evidence.'
        : `Benchmarking typical requirements for "${params.resolvedRole}" (no official JD supplied).`,
      status: 'running',
    });

    try {
      jobAnalysis = await toolJobDescriptionAnalyzer(
        {
          companyName: params.resolvedCompany,
          targetRole: params.resolvedRole,
          jobDescription: params.input.jobDescription,
          jobSourceUrl: params.input.jobSourceUrl,
        },
        params.snapshot,
        params.ctx,
        params.overrides
      );

      params.emitTrace({
        type: 'observation',
        agentName: 'HiringResearchAgent',
        toolName: 'job_description_analyzer',
        summary: jobAnalysis.isEstimatedRequirements
          ? `Benchmarked estimated requirements for ${jobAnalysis.jobTitle} (${jobAnalysis.mandatorySkills.length} core skills, ${jobAnalysis.comparison.missingSkills.length} gaps).`
          : `Parsed ${jobAnalysis.jobTitle} at ${jobAnalysis.companyName}: ${jobAnalysis.comparison.matchingSkills.length} matched, ${jobAnalysis.comparison.missingSkills.length} gaps.`,
        status: 'completed',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Job description analysis failed.';
      errors.push(`Job Analyzer: ${msg}`);
      params.emitTrace({
        type: 'failure',
        agentName: 'HiringResearchAgent',
        toolName: 'job_description_analyzer',
        summary: `Job description analysis failed: ${msg}`,
        status: 'failed',
      });
      if (msg.includes('cancelled')) {
        throw err;
      }
    }
  }

  // NVIDIA chat completions do not provide live web grounding.
  const effectiveCompany =
    (jobAnalysis?.companyName && !jobAnalysis.companyName.includes('Unspecified')
      ? jobAnalysis.companyName
      : params.resolvedCompany) || '';

  if (
    params.includeCompanyResearch &&
    effectiveCompany &&
    !effectiveCompany.includes('Unspecified') &&
    params.overrides?.companyResearch
  ) {
    params.emitTrace({
      type: 'tool_call',
      agentName: 'HiringResearchAgent',
      toolName: 'company_research',
      summary: `Searching public company intelligence & engineering context for ${effectiveCompany}.`,
      status: 'running',
    });

    try {
      companyResearch = await toolCompanyResearch(
        {
          companyName: effectiveCompany,
          targetRole: jobAnalysis?.jobTitle || params.resolvedRole || 'Software Engineer',
          jobDescription: params.input.jobDescription,
        },
        params.ctx,
        params.overrides
      );

      params.emitTrace({
        type: 'observation',
        agentName: 'HiringResearchAgent',
        toolName: 'company_research',
        summary: `Retrieved ${companyResearch.sources.length} cited web sources for ${companyResearch.companyName}.`,
        status: 'completed',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Company research unavailable.';
      warnings.push(`Company Research skipped/failed (${msg}). Proceeding with available job & profile data.`);
      params.emitTrace({
        type: 'failure',
        agentName: 'HiringResearchAgent',
        toolName: 'company_research',
        summary: `Company research unavailable (${msg}). Continuing workflow with fallback notice.`,
        status: 'failed',
      });
      if (msg.includes('cancelled')) {
        throw err;
      }
    }
  } else if (params.includeCompanyResearch) {
    const reason =
      !effectiveCompany || effectiveCompany.includes('Unspecified')
        ? 'no target company was specified'
        : 'live web search grounding is unavailable with the NVIDIA-only provider';
    warnings.push(`Company research skipped because ${reason}.`);
    params.emitTrace({
      type: 'observation',
      agentName: 'HiringResearchAgent',
      toolName: 'company_research',
      summary: `Skipped company research: ${reason}.`,
      status: 'skipped',
    });
  }

  const status: SpecialistOutcome<unknown>['status'] =
    errors.length > 0 && !jobAnalysis && !companyResearch
      ? 'failed'
      : errors.length > 0 || warnings.length > 0
        ? 'partially_completed'
        : 'completed';

  params.emitTrace({
    type: status === 'failed' ? 'failure' : 'completion',
    agentName: 'HiringResearchAgent',
    summary: `Hiring Research Agent finished (${status.replace('_', ' ')}).`,
    status: status === 'failed' ? 'failed' : 'completed',
  });

  return {
    agentName: 'HiringResearchAgent',
    status,
    data: { jobAnalysis, companyResearch },
    errors,
    warnings,
  };
}

// SPECIALIST 2: Resume Specialist Agent (Profile Retrieval + Resume Evaluator + Resume Tailor)
export async function runResumeSpecialist(
  params: {
    snapshot: CandidateContextSnapshot;
    input: CoordinatorGoalInput;
    jobAnalysis: ToolJobAnalyzerOutput | null;
    resolvedCompany: string;
    resolvedRole: string;
    generateTailoredDraft: boolean;
    ctx?: ToolExecutionContext;
    emitTrace: TraceEmitter;
    overrides?: ToolProviderOverrides;
  }
): Promise<
  SpecialistOutcome<{
    evaluation: ToolResumeEvaluatorOutput | null;
    tailoredDraft: ToolResumeTailorOutput | null;
  }>
> {
  const errors: string[] = [];
  const warnings: string[] = [];
  let evaluation: ToolResumeEvaluatorOutput | null = null;
  let tailoredDraft: ToolResumeTailorOutput | null = null;

  params.emitTrace({
    type: 'delegation',
    agentName: 'ResumeSpecialistAgent',
    summary: 'Resume Specialist Agent started to evaluate alignment and prepare factual improvements.',
    status: 'running',
  });

  // Step 1: Retrieve resume text from uploaded/pasted input or immutable snapshot
  params.emitTrace({
    type: 'tool_call',
    agentName: 'ResumeSpecialistAgent',
    toolName: 'candidate_profile_retrieval',
    summary: 'Inspecting saved profile resume text and any newly provided resume document.',
    status: 'running',
  });

  let effectiveResumeText = '';
  let resumeSource: ToolResumeEvaluatorOutput['sourceUsed'] = 'missing_resume';

  try {
    const retrieval = await toolCandidateProfileRetrieval(
      {
        snapshot: params.snapshot,
        uploadedResumeBase64: params.input.uploadedResumeBase64,
        uploadedResumeFileName: params.input.uploadedResumeFileName,
        uploadedResumeMimeType: params.input.uploadedResumeMimeType,
        pastedResumeText: params.input.resumeText,
      },
      params.ctx
    );
    effectiveResumeText = retrieval.effectiveResumeText;
    resumeSource = retrieval.resumeSource;

    params.emitTrace({
      type: 'observation',
      agentName: 'ResumeSpecialistAgent',
      toolName: 'candidate_profile_retrieval',
      summary:
        resumeSource === 'missing_resume'
          ? 'No resume document or structured project background found in candidate context.'
          : `Resolved candidate resume source (${resumeSource.replace(/_/g, ' ')}).`,
      status: 'completed',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to extract uploaded resume.';
    errors.push(`Resume Extraction: ${msg}`);
    params.emitTrace({
      type: 'failure',
      agentName: 'ResumeSpecialistAgent',
      toolName: 'candidate_profile_retrieval',
      summary: `Resume extraction failed: ${msg}`,
      status: 'failed',
    });
    if (msg.includes('cancelled')) throw err;
  }

  // Step 2: Evaluate resume (never overwrites original resume)
  params.emitTrace({
    type: 'tool_call',
    agentName: 'ResumeSpecialistAgent',
    toolName: 'resume_parser_and_evaluator',
    summary: 'Evaluating resume evidence, structure, keywords, and missing gaps.',
    status: 'running',
  });

  try {
    evaluation = await toolResumeParserAndEvaluator(
      {
        resumeText: effectiveResumeText,
        targetRole: params.jobAnalysis?.jobTitle || params.resolvedRole,
        companyName: params.jobAnalysis?.companyName || params.resolvedCompany,
        mandatorySkills: params.jobAnalysis?.mandatorySkills || [],
        preferredSkills: params.jobAnalysis?.preferredSkills || [],
        importantKeywords: params.jobAnalysis?.importantKeywords || [],
      },
      params.snapshot,
      resumeSource,
      params.ctx,
      params.overrides
    );

    if (!evaluation.hasResumeContent) {
      warnings.push('No uploaded/saved resume text was available; provided actionable setup recommendations.');
    }

    params.emitTrace({
      type: 'observation',
      agentName: 'ResumeSpecialistAgent',
      toolName: 'resume_parser_and_evaluator',
      summary: evaluation.hasResumeContent
        ? `Evaluated resume (${evaluation.evaluation.keywordCoverage.presentKeywords.length} matched keywords, ${evaluation.evaluation.improvementSuggestions.length} suggestions).`
        : 'Resume missing: flagged actionable guidance without fabricating content.',
      status: 'completed',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Resume parser/evaluator failed.';
    errors.push(`Resume Evaluator: ${msg}`);
    params.emitTrace({
      type: 'failure',
      agentName: 'ResumeSpecialistAgent',
      toolName: 'resume_parser_and_evaluator',
      summary: `Resume evaluation failed: ${msg}`,
      status: 'failed',
    });
    if (msg.includes('cancelled')) throw err;
  }

  // Step 3: Tailor resume draft (strictly factual, draft status requiring approval)
  if (
    params.generateTailoredDraft &&
    params.jobAnalysis &&
    (params.snapshot.hasProfile || effectiveResumeText.length >= 30)
  ) {
    params.emitTrace({
      type: 'tool_call',
      agentName: 'ResumeSpecialistAgent',
      toolName: 'resume_tailor',
      summary: `Drafting factual tailored resume revisions for ${params.jobAnalysis.jobTitle} (requires user approval).`,
      status: 'running',
    });

    try {
      tailoredDraft = await toolResumeTailor(
        {
          snapshot: params.snapshot,
          jobAnalysis: params.jobAnalysis,
          versionNumber: 1,
        },
        params.ctx,
        params.overrides
      );

      params.emitTrace({
        type: 'observation',
        agentName: 'ResumeSpecialistAgent',
        toolName: 'resume_tailor',
        summary: `Generated factual resume draft with ${tailoredDraft.changesComparison.length} proposed edits (status: draft).`,
        status: 'completed',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Resume tailoring failed.';
      warnings.push(`Tailored resume draft could not be generated: ${msg}`);
      params.emitTrace({
        type: 'failure',
        agentName: 'ResumeSpecialistAgent',
        toolName: 'resume_tailor',
        summary: `Resume tailoring failed: ${msg}`,
        status: 'failed',
      });
      if (msg.includes('cancelled')) throw err;
    }
  } else if (params.generateTailoredDraft) {
    warnings.push(
      'Tailored resume draft skipped because candidate profile/resume or target job requirements were insufficient.'
    );
  }

  const status: SpecialistOutcome<unknown>['status'] =
    errors.length > 0 && !evaluation && !tailoredDraft
      ? 'failed'
      : errors.length > 0 || warnings.length > 0
        ? 'partially_completed'
        : 'completed';

  params.emitTrace({
    type: status === 'failed' ? 'failure' : 'completion',
    agentName: 'ResumeSpecialistAgent',
    summary: `Resume Specialist Agent finished (${status.replace('_', ' ')}).`,
    status: status === 'failed' ? 'failed' : 'completed',
  });

  return {
    agentName: 'ResumeSpecialistAgent',
    status,
    data: { evaluation, tailoredDraft },
    errors,
    warnings,
  };
}

// SPECIALIST 3: Interview Specialist Agent (Interview Preparation + Battlecard Generator)
export async function runInterviewSpecialist(
  params: {
    snapshot: CandidateContextSnapshot;
    jobAnalysis: ToolJobAnalyzerOutput;
    companyResearch: ToolCompanyResearchOutput | null;
    includeBattlecard: boolean;
    ctx?: ToolExecutionContext;
    emitTrace: TraceEmitter;
    overrides?: ToolProviderOverrides;
  }
): Promise<
  SpecialistOutcome<{
    interviewPrep: ToolInterviewPrepOutput | null;
    battlecard: ToolBattlecardOutput | null;
  }>
> {
  const errors: string[] = [];
  const warnings: string[] = [];
  let interviewPrep: ToolInterviewPrepOutput | null = null;
  let battlecard: ToolBattlecardOutput | null = null;

  params.emitTrace({
    type: 'delegation',
    agentName: 'InterviewSpecialistAgent',
    summary: `Interview Specialist Agent started for ${params.jobAnalysis.jobTitle}.`,
    status: 'running',
  });

  // Step 1: Interview Preparation
  params.emitTrace({
    type: 'tool_call',
    agentName: 'InterviewSpecialistAgent',
    toolName: 'interview_preparation',
    summary: 'Generating technical, project-based, HR, and STAR behavioral questions.',
    status: 'running',
  });

  try {
    interviewPrep = await toolInterviewPreparation(
      {
        snapshot: params.snapshot,
        jobAnalysis: params.jobAnalysis,
        companyResearch: params.companyResearch,
      },
      params.ctx,
      params.overrides
    );

    params.emitTrace({
      type: 'observation',
      agentName: 'InterviewSpecialistAgent',
      toolName: 'interview_preparation',
      summary: `Prepared ${interviewPrep.questions.length} personalized questions and ${interviewPrep.focusTopics.length} study topics.`,
      status: 'completed',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Interview preparation failed.';
    errors.push(`Interview Prep: ${msg}`);
    params.emitTrace({
      type: 'failure',
      agentName: 'InterviewSpecialistAgent',
      toolName: 'interview_preparation',
      summary: `Interview preparation failed: ${msg}`,
      status: 'failed',
    });
    if (msg.includes('cancelled')) throw err;
  }

  // Step 2: Battlecard Generator
  if (params.includeBattlecard) {
    params.emitTrace({
      type: 'tool_call',
      agentName: 'InterviewSpecialistAgent',
      toolName: 'battlecard_generator',
      summary: `Compiling compact interview-day battlecard for ${params.jobAnalysis.companyName}.`,
      status: 'running',
    });

    try {
      battlecard = await toolBattlecardGenerator(
        {
          snapshot: params.snapshot,
          jobAnalysis: params.jobAnalysis,
          companyResearch: params.companyResearch,
        },
        params.ctx,
        params.overrides
      );

      params.emitTrace({
        type: 'observation',
        agentName: 'InterviewSpecialistAgent',
        toolName: 'battlecard_generator',
        summary: `Compiled interview battlecard with ${battlecard.relevantProjects.length} project talking points and ${battlecard.checklist.length} checklist items.`,
        status: 'completed',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Battlecard generation failed.';
      warnings.push(`Interview Battlecard generation failed (${msg}).`);
      params.emitTrace({
        type: 'failure',
        agentName: 'InterviewSpecialistAgent',
        toolName: 'battlecard_generator',
        summary: `Battlecard generation failed: ${msg}`,
        status: 'failed',
      });
      if (msg.includes('cancelled')) throw err;
    }
  }

  const status: SpecialistOutcome<unknown>['status'] =
    errors.length > 0 && !interviewPrep && !battlecard
      ? 'failed'
      : errors.length > 0 || warnings.length > 0
        ? 'partially_completed'
        : 'completed';

  params.emitTrace({
    type: status === 'failed' ? 'failure' : 'completion',
    agentName: 'InterviewSpecialistAgent',
    summary: `Interview Specialist Agent finished (${status.replace('_', ' ')}).`,
    status: status === 'failed' ? 'failed' : 'completed',
  });

  return {
    agentName: 'InterviewSpecialistAgent',
    status,
    data: { interviewPrep, battlecard },
    errors,
    warnings,
  };
}
