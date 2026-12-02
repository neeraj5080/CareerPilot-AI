import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
// Authentication has been removed. All requests operate as a single local user
// against the temporary in-memory database.
const LOCAL_USER_ID = 'local-user';
const LOCAL_USER_EMAIL = 'local@localhost';
const LOCAL_USER_NAME = 'Local User';
import { tempDb, SERVER_TIMESTAMP } from './server/tempDb.ts';
import { extractTextFromFileUpload, fetchJobPostingFromUrl } from './server/documentParser.ts';
import { fetchGithubProjectEvidence } from './server/github.ts';
import { coordinatorManager } from './server/coordinator.ts';
import { CoordinatorGoalInputSchema } from './server/schemas.ts';
import { isValidDocId } from './src/lib/validation.ts';
import {
  runBattlecardAgent,
  runCareerMentorAgent,
  runCompanyResearchAgent,
  runInterviewEvaluateAgent,
  runInterviewGenerateAgent,
  runJobAnalyzeAgent,
  runResumeParseAgent,
  runResumeTailorAgent,
  type AgentStepEmitter,
} from './server/orchestrator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '8mb' }));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please wait a moment before trying again.' },
});

app.use('/api', apiLimiter);

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'nextrole-ai',
    timestamp: new Date().toISOString(),
  });
});

// GitHub public repository inspection
app.post('/api/integrations/github', async (req: Request, res: Response) => {
  try {
    const { githubInput } = req.body as { githubInput?: string };
    if (!githubInput || typeof githubInput !== 'string') {
      res.status(400).json({ error: 'Please provide a GitHub username or profile URL.' });
      return;
    }
    const evidence = await fetchGithubProjectEvidence(githubInput);
    res.json({ evidence });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to retrieve GitHub evidence.';
    res.status(400).json({ error: msg });
  }
});

// 1. Resume Parser Agent
app.post('/api/agents/parse-resume', async (req: Request, res: Response) => {
  const { rawText, fileName, mimeType, base64Data } = req.body as {
    rawText?: string;
    fileName?: string;
    mimeType?: string;
    base64Data?: string;
  };

  if (!rawText?.trim() && !base64Data) {
    res.status(400).json({ error: 'Please upload a valid resume document or paste resume text.' });
    return;
  }

  await runAgentHttpOrSse(req, res, 'Failed to parse resume', async (onStep) => {
    let extractedText = (rawText || '').trim();
    if (!extractedText && base64Data) {
      onStep({
        id: 'read_doc',
        label: `Read uploaded file (${fileName || 'resume'})`,
        status: 'running',
        timestamp: new Date().toISOString(),
      });
      extractedText = await extractTextFromFileUpload({
        fileName: fileName || 'resume',
        mimeType: mimeType || 'application/octet-stream',
        base64Data,
      });
      onStep({
        id: 'read_doc',
        label: `Read uploaded file (${fileName || 'resume'})`,
        status: 'completed',
        detail: `${extractedText.length} characters extracted`,
        timestamp: new Date().toISOString(),
      });
    }

    if (!extractedText || extractedText.length < 30) {
      throw new HttpClientError(400, 'Please upload a valid resume document or paste at least 30 characters of resume text.');
    }

    const result = await runResumeParseAgent(extractedText, onStep);
    return { ...result, extractedText };
  });
});

// 2. Job Description Analysis Agent
app.post('/api/agents/analyze-job', async (req: Request, res: Response) => {
  const { sourceType, rawText, sourceUrl, fileName, mimeType, base64Data, profile } = req.body as {
    sourceType: 'paste' | 'upload' | 'url';
    rawText?: string;
    sourceUrl?: string;
    fileName?: string;
    mimeType?: string;
    base64Data?: string;
    profile?: unknown;
  };

  await runAgentHttpOrSse(req, res, 'Failed to analyze job description', async (onStep) => {
    let jobText = (rawText || '').trim();
    let resolvedUrl = sourceUrl || '';

    if (sourceType === 'upload' && base64Data) {
      onStep({
        id: 'ingest',
        label: `Parse uploaded job document (${fileName || 'document'})`,
        status: 'running',
        timestamp: new Date().toISOString(),
      });
      jobText = await extractTextFromFileUpload({
        fileName: fileName || 'job_description',
        mimeType: mimeType || 'application/octet-stream',
        base64Data,
      });
      onStep({
        id: 'ingest',
        label: `Parse uploaded job document (${fileName || 'document'})`,
        status: 'completed',
        detail: `${jobText.length} characters read`,
        timestamp: new Date().toISOString(),
      });
    } else if (sourceType === 'url' && sourceUrl) {
      onStep({
        id: 'ingest',
        label: 'Fetch & sanitize public job posting URL',
        status: 'running',
        timestamp: new Date().toISOString(),
      });
      const fetched = await fetchJobPostingFromUrl(sourceUrl);
      jobText = fetched.text;
      resolvedUrl = fetched.url;
      onStep({
        id: 'ingest',
        label: 'Fetch & sanitize public job posting URL',
        status: 'completed',
        detail: `${jobText.length} characters retrieved`,
        timestamp: new Date().toISOString(),
      });
    }

    if (!jobText || jobText.length < 40) {
      throw new HttpClientError(400, 'Job description content is too short or unreadable.');
    }

    const result = await runJobAnalyzeAgent(
      {
        rawText: jobText,
        profile: (profile as any) || null,
      },
      onStep
    );

    return {
      ...result,
      rawText: jobText.slice(0, 40000),
      sourceUrl: resolvedUrl,
    };
  });
});

// 3. Hiring Research Agent (unavailable without web-search grounding)
app.post('/api/agents/company-research', async (req: Request, res: Response) => {
  const { companyName, targetRole, jobDescription } = req.body as {
    companyName?: string;
    targetRole?: string;
    jobDescription?: string;
  };

  if (!companyName?.trim() || !targetRole?.trim()) {
    res.status(400).json({ error: 'Both company name and target role are required.' });
    return;
  }

  await runAgentHttpOrSse(req, res, 'Failed to complete company research', (onStep) =>
    runCompanyResearchAgent(
      {
        companyName: companyName.trim(),
        targetRole: targetRole.trim(),
        jobDescription: jobDescription?.trim(),
      },
      onStep
    )
  );
});

// 4. Resume Tailor Agent
app.post('/api/agents/tailor-resume', async (req: Request, res: Response) => {
  const { profile, job, versionNumber } = req.body as {
    profile?: any;
    job?: any;
    versionNumber?: number;
  };

  if (!profile || !job) {
    res.status(400).json({ error: 'Candidate profile and target job analysis are required.' });
    return;
  }

  await runAgentHttpOrSse(req, res, 'Failed to tailor resume', (onStep) =>
    runResumeTailorAgent(
      {
        profile,
        job,
        versionNumber: Number(versionNumber) || 1,
      },
      onStep
    )
  );
});

// 5A. Interview Question Generator Agent
app.post('/api/agents/interview-generate', async (req: Request, res: Response) => {
  const { profile, job, research } = req.body as {
    profile?: any;
    job?: any;
    research?: any;
  };

  if (!profile || !job) {
    res.status(400).json({ error: 'Candidate profile and target job are required.' });
    return;
  }

  await runAgentHttpOrSse(req, res, 'Failed to generate interview questions', (onStep) =>
    runInterviewGenerateAgent(
      {
        profile,
        job,
        research: research || null,
      },
      onStep
    )
  );
});

// 6B. Interview Answer Evaluator Agent
app.post('/api/agents/interview-evaluate', async (req: Request, res: Response) => {
  const { question, answerText, job, profile } = req.body as {
    question?: any;
    answerText?: string;
    job?: any;
    profile?: any;
  };

  if (!question || !answerText?.trim()) {
    res.status(400).json({ error: 'Question and answer text are required for evaluation.' });
    return;
  }

  await runAgentHttpOrSse(req, res, 'Failed to evaluate interview answer', (onStep) =>
    runInterviewEvaluateAgent(
      {
        question,
        answerText: answerText.trim(),
        job: job || null,
        profile: profile || null,
      },
      onStep
    )
  );
});

// 6. Interview Battlecard Agent
app.post('/api/agents/battlecard', async (req: Request, res: Response) => {
  const { profile, job, research } = req.body as {
    profile?: any;
    job?: any;
    research?: any;
  };

  if (!profile || !job) {
    res.status(400).json({ error: 'Candidate profile and target job are required.' });
    return;
  }

  await runAgentHttpOrSse(req, res, 'Failed to generate battlecard', (onStep) =>
    runBattlecardAgent(
      {
        profile,
        job,
        research: research || null,
      },
      onStep
    )
  );
});

// 7. AI Career Mentor Agent
app.post('/api/agents/mentor', async (req: Request, res: Response) => {
  const { question, history, scopedContext } = req.body as {
    question?: string;
    history?: Array<{ role: 'user' | 'mentor'; content: string }>;
    scopedContext?: any;
  };

  if (!question?.trim()) {
    res.status(400).json({ error: 'Please enter a question for the career mentor.' });
    return;
  }

  await runAgentHttpOrSse(req, res, 'Failed to get career mentor response', (onStep) =>
    runCareerMentorAgent(
      {
        question: question.trim(),
        history: Array.isArray(history) ? history : [],
        scopedContext: scopedContext || {
          profile: null,
          recentJobs: [],
          recentResearch: [],
          recentResumes: [],
          recentInterviews: [],
        },
      },
      onStep
    )
  );
});

// 8. Central Career Coordinator Agent (LangGraph Multi-Agent Orchestrator)
app.post('/api/coordinator/runs', async (req: Request, res: Response) => {
  try {
    const parsed = CoordinatorGoalInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid coordinator request input.' });
      return;
    }

    const { run, deduplicated } = await coordinatorManager.startRun({
      uid: LOCAL_USER_ID,
      idToken: '',
      email: LOCAL_USER_EMAIL,
      displayName: LOCAL_USER_NAME,
      rawInput: parsed.data,
    });

    const wantsSse = Boolean(req.headers.accept?.includes('text/event-stream'));
    if (!wantsSse) {
      res.status(202).json({ run, deduplicated });
      return;
    }

    streamCoordinatorRun(req, res, run.id, LOCAL_USER_ID, deduplicated, run);
  } catch (error: unknown) {
    handleAgentError(res, error, 'Failed to launch Career Coordinator workflow');
  }
});

app.get('/api/coordinator/runs', async (req: Request, res: Response) => {
  try {
    const runs = await coordinatorManager.listRuns(LOCAL_USER_ID, '');
    res.json({ runs });
  } catch (error: unknown) {
    handleAgentError(res, error, 'Failed to load Career Coordinator runs');
  }
});

app.get('/api/coordinator/runs/:runId', async (req: Request, res: Response) => {
  const { runId } = req.params;
  if (!isValidDocId(runId)) {
    res.status(400).json({ error: 'Invalid run identifier.' });
    return;
  }
  try {
    const run = await coordinatorManager.getRun(LOCAL_USER_ID, runId, '');
    if (!run) {
      res.status(404).json({ error: 'Coordinator run not found.' });
      return;
    }
    res.json({ run });
  } catch (error: unknown) {
    handleAgentError(res, error, 'Failed to retrieve Coordinator run');
  }
});

app.get('/api/coordinator/runs/:runId/stream', async (req: Request, res: Response) => {
  const { runId } = req.params;
  if (!isValidDocId(runId)) {
    res.status(400).json({ error: 'Invalid run identifier.' });
    return;
  }
  try {
    const run = await coordinatorManager.getRun(LOCAL_USER_ID, runId, '');
    if (!run) {
      res.status(404).json({ error: 'Coordinator run not found.' });
      return;
    }
    streamCoordinatorRun(req, res, runId, LOCAL_USER_ID, false, run);
  } catch (error: unknown) {
    handleAgentError(res, error, 'Failed to stream Coordinator run');
  }
});

app.post('/api/coordinator/runs/:runId/cancel', async (req: Request, res: Response) => {
  const { runId } = req.params;
  if (!isValidDocId(runId)) {
    res.status(400).json({ error: 'Invalid run identifier.' });
    return;
  }
  try {
    const run = await coordinatorManager.cancelRun(LOCAL_USER_ID, runId, '');
    if (!run) {
      res.status(404).json({ error: 'Coordinator run not found.' });
      return;
    }
    res.json({ run });
  } catch (error: unknown) {
    handleAgentError(res, error, 'Failed to cancel Coordinator run');
  }
});

const ResumeDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  savedResumeId: z.string().max(128).optional(),
});

app.post('/api/coordinator/runs/:runId/resume-decision', async (req: Request, res: Response) => {
  const { runId } = req.params;
  if (!isValidDocId(runId)) {
    res.status(400).json({ error: 'Invalid run identifier.' });
    return;
  }
  const parsed = ResumeDecisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Decision must be either approved or rejected.' });
    return;
  }
  try {
    const run = await coordinatorManager.updateResumeDraftDecision({
      uid: LOCAL_USER_ID,
      runId,
      decision: parsed.data.decision,
      savedResumeId: parsed.data.savedResumeId,
      idToken: '',
    });
    if (!run) {
      res.status(404).json({ error: 'Coordinator run or resume draft not found.' });
      return;
    }
    res.json({ run });
  } catch (error: unknown) {
    handleAgentError(res, error, 'Failed to record resume draft decision');
  }
});

function streamCoordinatorRun(
  req: Request,
  res: Response,
  runId: string,
  uid: string,
  deduplicated: boolean,
  initialRun: unknown
) {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendSse = (event: string, data: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  sendSse('init', { run: initialRun, deduplicated });

  const runObj = initialRun as { status?: string };
  if (runObj.status && !['queued', 'running'].includes(runObj.status)) {
    sendSse('complete', initialRun);
    res.end();
    return;
  }

  const unsub = coordinatorManager.subscribe(runId, uid, (msg) => {
    sendSse(msg.event, msg.data);
    if (msg.event === 'complete') {
      unsub?.();
      if (!res.writableEnded) res.end();
    }
  });

  if (!unsub) {
    sendSse('complete', initialRun);
    res.end();
    return;
  }

  req.on('close', () => {
    unsub();
  });
}

// ---------------------------------------------------------------------------
// Temporary database REST API (replaces Firebase/Firestore; no authentication)
// ---------------------------------------------------------------------------
app.get('/api/db/doc', (req: Request, res: Response) => {
  const path = String(req.query.path ?? '');
  if (!path) { res.status(400).json({ error: 'path required' }); return; }
  res.json({ doc: tempDb.getDoc(path) });
});

app.get('/api/db/workspace', (_req: Request, res: Response) => {
  const userPath = `users/${LOCAL_USER_ID}`;
  const listOwned = (name: string, orderBy: string) =>
    tempDb.listCollection(`${userPath}/${name}`, {
      ownerId: LOCAL_USER_ID,
      orderBy,
      orderDir: 'desc',
      limit: 100,
    });

  res.json({
    profile: tempDb.getDoc(`${userPath}/profiles/main`),
    jobs: listOwned('jobs', 'createdAt'),
    researchReports: listOwned('research', 'createdAt'),
    resumes: listOwned('resumes', 'createdAt'),
    interviews: listOwned('interviews', 'createdAt'),
    battlecards: listOwned('battlecards', 'createdAt'),
    mentorThreads: listOwned('mentorThreads', 'updatedAt'),
    tasks: listOwned('tasks', 'createdAt'),
    agentRuns: listOwned('agentRuns', 'createdAt'),
    agentThreads: listOwned('agentThreads', 'updatedAt'),
  });
});

app.get('/api/db/collection', (req: Request, res: Response) => {
  const path = String(req.query.path ?? '');
  if (!path) { res.status(400).json({ error: 'path required' }); return; }
  const ownerId = req.query.ownerId !== undefined ? String(req.query.ownerId) : undefined;
  const orderBy = req.query.orderBy !== undefined ? String(req.query.orderBy) : undefined;
  const orderDir = req.query.orderDir === 'asc' ? 'asc' : 'desc';
  const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
  res.json({ docs: tempDb.listCollection(path, { ownerId, orderBy, orderDir, limit }) });
});

app.post('/api/db/doc', (req: Request, res: Response) => {
  const path = String(req.query.path ?? '');
  if (!path) { res.status(400).json({ error: 'path required' }); return; }
  const merge = req.query.merge === 'true';
  const data = (req.body ?? {}) as Record<string, unknown>;
  res.json({ doc: tempDb.setDoc(path, data, { merge }) });
});

app.patch('/api/db/doc', (req: Request, res: Response) => {
  const path = String(req.query.path ?? '');
  if (!path) { res.status(400).json({ error: 'path required' }); return; }
  const data = (req.body ?? {}) as Record<string, unknown>;
  res.json({ doc: tempDb.updateDoc(path, data) });
});

app.delete('/api/db/doc', (req: Request, res: Response) => {
  const path = String(req.query.path ?? '');
  if (!path) { res.status(400).json({ error: 'path required' }); return; }
  tempDb.deleteDoc(path);
  res.json({ ok: true });
});

app.get('/api/db/ping', (_req: Request, res: Response) => {
  res.json({ ok: true, serverTimestampToken: SERVER_TIMESTAMP, size: tempDb.size() });
});

// Return JSON 404 for unknown /api routes rather than falling through to SPA fallback
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

class HttpClientError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function runAgentHttpOrSse<T>(
  req: Request,
  res: Response,
  fallbackMessage: string,
  executor: (onStep: AgentStepEmitter) => Promise<T>
) {
  const wantsSse = Boolean(req.headers.accept?.includes('text/event-stream'));

  if (!wantsSse) {
    try {
      const payload = await executor(() => {});
      res.json(payload);
    } catch (error: unknown) {
      handleAgentError(res, error, fallbackMessage);
    }
    return;
  }

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendSse = (event: 'step' | 'result' | 'error', data: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const payload = await executor((step) => sendSse('step', step));
    sendSse('result', payload);
    res.end();
  } catch (error: unknown) {
    console.error(fallbackMessage, error);
    const { message, status } = resolveErrorDetails(error, fallbackMessage);
    sendSse('error', { error: message, status });
    res.end();
  }
}

function resolveErrorDetails(error: unknown, fallbackMessage: string) {
  if (error instanceof HttpClientError) {
    return { message: error.message, status: error.status };
  }
  const message = error instanceof Error ? error.message : fallbackMessage;
  const status =
    message.includes('NVIDIA_API_KEY') ||
    message.includes('unavailable with the NVIDIA-only provider')
    ? 503
    : message.includes('not permitted') || message.includes('Malformed URL') || message.includes('Unsupported')
      ? 400
      : 500;
  return { message, status };
}

function handleAgentError(res: Response, error: unknown, fallbackMessage: string) {
  console.error(fallbackMessage, error);
  const { message, status } = resolveErrorDetails(error, fallbackMessage);
  res.status(status).json({ error: message });
}

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`NextRole AI server running on http://0.0.0.0:${port}`);
  });
}

if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
  void startServer();
}