import { useEffect, useMemo, useRef, useState } from 'react';
import { Layers, MessageSquare } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { TopHeader } from '../components/workspace/TopHeader.tsx';
import { ThreadHistoryDrawer } from '../components/workspace/ThreadHistoryDrawer.tsx';
import { ChatPanel } from '../components/workspace/ChatPanel.tsx';
import { WorkspacePanel } from '../components/workspace/WorkspacePanel.tsx';
import { ProfileDrawer } from '../components/workspace/ProfileDrawer.tsx';
import { SettingsDrawer } from '../components/workspace/SettingsDrawer.tsx';
import type { ResultsSubTab } from '../components/workspace/ResultsTab.tsx';
import {
  apiGet,
  apiLaunchCoordinatorStream,
  apiPost,
  apiReconnectCoordinatorStream,
  readFileAsBase64,
} from '../lib/apiClient.ts';
import {
  addAgentThreadMessage,
  createAgentThread,
  deleteAgentThread,
  subscribeAgentThreadMessages,
  updateAgentThread,
} from '../lib/firestoreRepo.ts';
import {
  buildQuickActionPrompt,
  deriveProfileConnectionState,
  extractChatContext,
  type QuickActionKey,
} from '../lib/workspaceHelpers.ts';
import type {
  AgentRunRecord,
  AgentThreadMessage,
  CoordinatorTraceEvent,
  MentorStructuredAdvice,
  WorkspaceTab,
} from '../types/career.ts';

const ACTIVE_RUN_STORAGE_KEY = 'nextrole_active_coordinator_run_id';
const ACTIVE_THREAD_STORAGE_KEY = 'nextrole_active_thread_id';

export function CareerWorkspacePage({
  selectedThreadId,
  selectedRunId,
  initialWorkspaceTab = 'plan',
  initialResultsSubTab = 'overview',
  navigate,
}: {
  selectedThreadId?: string;
  selectedRunId?: string;
  initialWorkspaceTab?: WorkspaceTab;
  initialResultsSubTab?: ResultsSubTab;
  navigate: (path: string) => void;
}) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const {
    profile,
    jobs,
    researchReports,
    resumes,
    interviews,
    battlecards,
    tasks,
    agentRuns,
    agentThreads,
    loadingData,
  } = useWorkspace();

  const [activeThreadId, setActiveThreadId] = useState<string | null>(() => {
    if (selectedThreadId) return selectedThreadId;
    try {
      return window.localStorage.getItem(ACTIVE_THREAD_STORAGE_KEY) || null;
    } catch {
      return null;
    }
  });
  const [messages, setMessages] = useState<AgentThreadMessage[]>([]);
  const [activeRun, setActiveRun] = useState<AgentRunRecord | null>(null);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>(initialWorkspaceTab);
  const [resultsSubTab, setResultsSubTab] = useState<ResultsSubTab>(initialResultsSubTab);
  const [workspaceCollapsed, setWorkspaceCollapsed] = useState(false);
  const [mobilePane, setMobilePane] = useState<'chat' | 'workspace'>('chat');

  const [historyOpen, setHistoryOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [isLaunching, setIsLaunching] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Composer session overrides / attachments
  const [targetCompany, setTargetCompany] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [attachedResumeName, setAttachedResumeName] = useState('');
  const [attachedResumeMimeType, setAttachedResumeMimeType] = useState('');
  const [attachedResumeBase64, setAttachedResumeBase64] = useState('');
  const [attachedResumeText, setAttachedResumeText] = useState('');

  const streamAbortRef = useRef<AbortController | null>(null);
  const reconnectedRunIdRef = useRef<string | null>(null);
  const assistantPostedRunsRef = useRef<Set<string>>(new Set());
  const activeQuickActionRef = useRef<QuickActionKey | null>(null);

  const profileConnection = useMemo(
    () => deriveProfileConnectionState(profile, loadingData),
    [profile, loadingData]
  );

  const activeThread = useMemo(
    () => agentThreads.find((t) => t.id === activeThreadId) || null,
    [agentThreads, activeThreadId]
  );

  // Sync URL prop selectedThreadId -> state
  useEffect(() => {
    if (selectedThreadId && selectedThreadId !== activeThreadId) {
      setActiveThreadId(selectedThreadId);
    }
  }, [selectedThreadId]);

  // Persist activeThreadId locally
  useEffect(() => {
    try {
      if (activeThreadId) {
        window.localStorage.setItem(ACTIVE_THREAD_STORAGE_KEY, activeThreadId);
      } else {
        window.localStorage.removeItem(ACTIVE_THREAD_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, [activeThreadId]);

  // Default to latest thread if none selected and user has threads (unless explicitly cleared via New Thread)
  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current) return;
    if (selectedThreadId || selectedRunId) {
      initializedRef.current = true;
      return;
    }
    if (!activeThreadId && agentThreads.length > 0) {
      initializedRef.current = true;
      setActiveThreadId(agentThreads[0].id);
    }
  }, [agentThreads.length, selectedThreadId, selectedRunId]);

  // Subscribe to messages for activeThreadId
  useEffect(() => {
    if (!user || !activeThreadId) {
      setMessages([]);
      return;
    }
    const unsub = subscribeAgentThreadMessages(
      user.uid,
      activeThreadId,
      setMessages,
      (msg) => setError(msg)
    );
    return unsub;
  }, [user?.uid, activeThreadId]);

  // Sync activeRun from selectedRunId, activeThread.activeRunId, or localStorage recovery
  useEffect(() => {
    const candidateRunId =
      selectedRunId ||
      activeThread?.activeRunId ||
      (() => {
        try {
          return window.localStorage.getItem(ACTIVE_RUN_STORAGE_KEY) || '';
        } catch {
          return '';
        }
      })();

    if (!candidateRunId) {
      if (activeThreadId && !activeThread?.activeRunId) {
        setActiveRun(null);
      }
      return;
    }

    const fromWorkspace = agentRuns.find((r) => r.id === candidateRunId);
    if (fromWorkspace) {
      setActiveRun((prev) => {
        if (!prev || prev.id !== fromWorkspace.id) return fromWorkspace;
        const prevTraces = prev.traceEvents?.length || 0;
        const fsTraces = fromWorkspace.traceEvents?.length || 0;
        if (fromWorkspace.consolidatedReport || fsTraces >= prevTraces) {
          return fromWorkspace;
        }
        return prev;
      });

      if (
        (fromWorkspace.status === 'queued' || fromWorkspace.status === 'running') &&
        reconnectedRunIdRef.current !== fromWorkspace.id
      ) {
        void reconnectToActiveRun(fromWorkspace.id);
      }
      if (!['queued', 'running'].includes(fromWorkspace.status)) {
        try {
          if (window.localStorage.getItem(ACTIVE_RUN_STORAGE_KEY) === fromWorkspace.id) {
            window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
          }
        } catch {
          // ignore
        }
      }
      return;
    }

    if (user && (!activeRun || activeRun.id !== candidateRunId)) {
      void apiGet<{ run: AgentRunRecord }>(
        `/api/coordinator/runs/${encodeURIComponent(candidateRunId)}`
      )
        .then(({ run }) => {
          setActiveRun(run);
          if (
            (run.status === 'queued' || run.status === 'running') &&
            reconnectedRunIdRef.current !== run.id
          ) {
            void reconnectToActiveRun(run.id);
          }
        })
        .catch(() => {
          try {
            window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
          } catch {
            // ignore
          }
        });
    }
  }, [selectedRunId, activeThread?.activeRunId, activeThreadId, agentRuns, user?.uid]);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  const mergeTraceEvent = (incoming: CoordinatorTraceEvent) => {
    setActiveRun((prev) => {
      if (!prev) return prev;
      const existing = prev.traceEvents || [];
      const idx = existing.findIndex((t) => t.id === incoming.id);
      const nextTraces =
        idx >= 0
          ? existing.map((t, i) => (i === idx ? incoming : t))
          : [...existing, incoming];
      return { ...prev, traceEvents: nextTraces };
    });
  };

  const postRunCompletionMessage = async (threadId: string, finalRun: AgentRunRecord) => {
    if (!user) return;
    const dedupeKey = `${threadId}:${finalRun.id}`;
    if (assistantPostedRunsRef.current.has(dedupeKey)) return;
    if (messages.some((m) => m.runId === finalRun.id && m.role === 'assistant')) {
      assistantPostedRunsRef.current.add(dedupeKey);
      return;
    }
    assistantPostedRunsRef.current.add(dedupeKey);

    const report = finalRun.consolidatedReport;
    const linkedTabs: WorkspaceTab[] = ['plan', 'files'];
    if (report?.companyResearchSummary?.sources?.length) linkedTabs.push('sources');
    if (report) linkedTabs.push('results');

    const content = report
      ? report.executiveSummary
      : finalRun.status === 'cancelled'
        ? 'Execution was stopped before completion. Partial trace details remain available in Plan.'
        : finalRun.error || 'The coordinator workflow did not produce a consolidated report.';

    await addAgentThreadMessage(user.uid, threadId, {
      role: 'assistant',
      content,
      runId: finalRun.id,
      structuredSummary: {
        resolvedCompany: finalRun.executionPlan?.resolvedCompany || finalRun.targetCompany,
        resolvedRole: finalRun.executionPlan?.resolvedRole || finalRun.targetRole,
        planSummary: finalRun.executionPlan?.planningSummary,
        warnings: report?.warningsAndFailures,
        linkedTabs,
        factsReferenced: report?.candidateSummary?.keyStrengths?.slice(0, 4),
        runStatus: finalRun.status,
      },
    });
  };

  const reconnectToActiveRun = async (runId: string) => {
    reconnectedRunIdRef.current = runId;
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    try {
      await apiReconnectCoordinatorStream(
        runId,
        {
          onInit: ({ run }) => setActiveRun(run),
          onTrace: (ev) => mergeTraceEvent(ev),
          onStatus: ({ status, currentPhase, executionPlan, contextSnapshot }) =>
            setActiveRun((prev) =>
              prev
                ? {
                    ...prev,
                    status,
                    currentPhase,
                    ...(executionPlan ? { executionPlan } : {}),
                    ...(contextSnapshot ? { contextSnapshot } : {}),
                  }
                : prev
            ),
          onComplete: (completedRun) => {
            setActiveRun(completedRun);
            try {
              window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
            } catch {
              // ignore
            }
            if (activeThreadId) {
              void postRunCompletionMessage(activeThreadId, completedRun);
            }
          },
          onError: (msg) => setError(msg),
        },
        controller.signal
      );
    } catch {
      // ignore abort on unmount
    }
  };

  const handleAttachFile = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      setError('Resume file must be smaller than 5 MB.');
      return;
    }
    try {
      const base64 = await readFileAsBase64(file);
      setAttachedResumeName(file.name);
      setAttachedResumeMimeType(file.type || 'application/pdf');
      setAttachedResumeBase64(base64);
      setAttachedResumeText('');
      setError(null);
      showToast(`Attached ${file.name} to conversation.`, 'info');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read selected file.');
    }
  };

  const handleClearAttachment = () => {
    setAttachedResumeName('');
    setAttachedResumeMimeType('');
    setAttachedResumeBase64('');
    setAttachedResumeText('');
  };

  const handleNewThread = () => {
    initializedRef.current = true;
    streamAbortRef.current?.abort();
    setActiveThreadId(null);
    setMessages([]);
    setActiveRun(null);
    setTargetCompany('');
    setTargetRole('');
    setError(null);
    setWorkspaceTab('plan');
    navigate('/workspace');
  };

  const handleSelectThread = (threadId: string) => {
    initializedRef.current = true;
    streamAbortRef.current?.abort();
    setActiveThreadId(threadId);
    setError(null);
    const thr = agentThreads.find((t) => t.id === threadId);
    if (thr?.targetCompany) setTargetCompany(thr.targetCompany);
    if (thr?.targetRole) setTargetRole(thr.targetRole);
    navigate(`/workspace/${threadId}`);
  };

  const handleRenameThread = async (threadId: string, newTitle: string) => {
    if (!user) return;
    try {
      await updateAgentThread(user.uid, threadId, { title: newTitle });
      showToast('Conversation renamed.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to rename thread.', 'error');
    }
  };

  const handleDeleteThread = async (threadId: string) => {
    if (!user) return;
    try {
      await deleteAgentThread(user.uid, threadId);
      if (activeThreadId === threadId) {
        handleNewThread();
      }
      showToast('Conversation deleted.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete conversation.', 'error');
    }
  };

  const handleTriggerQuickAction = async (cardId: QuickActionKey) => {
    activeQuickActionRef.current = cardId;
    const prompt = buildQuickActionPrompt(cardId, {
      targetCompany,
      targetRole,
      profile,
    });
    await handleSendMessage(prompt, cardId);
  };

  const handleSendMessage = async (rawMessage: string, quickActionId?: QuickActionKey) => {
    if (!user) return;
    const message = rawMessage.trim();
    if (!message) return;
    if (!quickActionId) {
      activeQuickActionRef.current = null;
    }

    setError(null);
    const hints = extractChatContext(message, activeThread, activeRun);
    const resolvedCompany = targetCompany.trim() || hints.inferredCompany;
    const resolvedRole = targetRole.trim() || hints.inferredRole;

    // Ensure conversation thread exists
    let threadId = activeThreadId;
    if (!threadId) {
      const initialTitle =
        resolvedCompany && resolvedRole
          ? `${resolvedCompany} — ${resolvedRole}`
          : resolvedCompany || resolvedRole || message.slice(0, 64);

      threadId = await createAgentThread(user.uid, {
        title: initialTitle,
        targetCompany: resolvedCompany,
        targetRole: resolvedRole,
        attachedResumeName,
        lastMessagePreview: message,
      });
      initializedRef.current = true;
      setActiveThreadId(threadId);
      navigate(`/workspace/${threadId}`);
    }

    await addAgentThreadMessage(user.uid, threadId, {
      role: 'user',
      content: message,
      ...(attachedResumeName ? { attachmentName: attachedResumeName } : {}),
      ...(hints.detectedUrl ? { sourceUrl: hints.detectedUrl } : {}),
    });

    // Follow-up conversational Q&A when a completed report already exists and user asks a clarifying question
    if (hints.isFollowUpQuestion && activeRun?.consolidatedReport) {
      setIsLaunching(true);
      try {
        const res = await apiPost<{
          data: { reply: string; structuredAdvice: MentorStructuredAdvice };
        }>('/api/agents/mentor', {
          question: message,
          history: messages
            .slice(-6)
            .map((m) => ({ role: m.role === 'assistant' ? 'mentor' : 'user', content: m.content })),
          scopedContext: {
            profile,
            recentJobs: jobs.slice(0, 3),
            recentResearch: researchReports.slice(0, 2),
            recentResumes: resumes.slice(0, 3),
            recentInterviews: interviews.slice(0, 3),
            activeReportSummary: activeRun.consolidatedReport.executiveSummary,
          },
        });

        await addAgentThreadMessage(user.uid, threadId, {
          role: 'assistant',
          content: res.data.reply,
          runId: activeRun.id,
          structuredSummary: {
            resolvedCompany,
            resolvedRole,
            factsReferenced: res.data.structuredAdvice.factsReferenced,
            nextActions: res.data.structuredAdvice.nextActions,
            linkedTabs: ['results', 'plan'],
          },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to answer follow-up question.';
        setError(msg);
        showToast(msg, 'error');
      } finally {
        setIsLaunching(false);
      }
      return;
    }

    // Launch real Career Coordinator workflow
    setIsLaunching(true);
    setActiveRun(null);
    setWorkspaceTab('plan');
    if (workspaceCollapsed) setWorkspaceCollapsed(false);
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    const currentThreadId = threadId;

    try {
      await apiLaunchCoordinatorStream(
        {
          goal: message,
          targetCompany: resolvedCompany,
          targetRole: resolvedRole,
          jobSourceUrl: hints.detectedUrl,
          resumeText: attachedResumeText,
          ...(attachedResumeBase64
            ? {
                uploadedResumeBase64: attachedResumeBase64,
                uploadedResumeFileName: attachedResumeName,
                uploadedResumeMimeType: attachedResumeMimeType,
              }
            : {}),
          forceNew: true,
        },
        {
          onInit: ({ run }) => {
            setActiveRun(run);
            reconnectedRunIdRef.current = run.id;
            try {
              window.localStorage.setItem(ACTIVE_RUN_STORAGE_KEY, run.id);
            } catch {
              // ignore
            }
            const nextRunIds = Array.from(new Set([...(activeThread?.runIds || []), run.id])).slice(-50);
            void updateAgentThread(user.uid, currentThreadId, {
              activeRunId: run.id,
              runIds: nextRunIds,
              ...(resolvedCompany ? { targetCompany: resolvedCompany } : {}),
              ...(resolvedRole ? { targetRole: resolvedRole } : {}),
              ...(attachedResumeName ? { attachedResumeName } : {}),
            });
          },
          onTrace: (ev) => mergeTraceEvent(ev),
          onStatus: ({ status, currentPhase, executionPlan, contextSnapshot }) =>
            setActiveRun((prev) =>
              prev
                ? {
                    ...prev,
                    status,
                    currentPhase,
                    ...(executionPlan ? { executionPlan } : {}),
                    ...(contextSnapshot ? { contextSnapshot } : {}),
                  }
                : prev
            ),
          onComplete: (finalRun) => {
            setActiveRun(finalRun);
            try {
              window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
            } catch {
              // ignore
            }
            void postRunCompletionMessage(currentThreadId, finalRun);
            const triggeredAction = quickActionId || activeQuickActionRef.current;
            if (finalRun.consolidatedReport) {
              if (triggeredAction === 'research_company') setResultsSubTab('research');
              else if (triggeredAction === 'tailor_resume') setResultsSubTab('resume');
              else if (
                triggeredAction === 'prepare_interview' ||
                triggeredAction === 'build_battlecard'
              ) {
                setResultsSubTab('interview');
              } else {
                const intent = finalRun.executionPlan?.intent;
                if (intent === 'company_research_focus') setResultsSubTab('research');
                else if (intent === 'resume_focus') setResultsSubTab('resume');
                else if (intent === 'interview_focus') setResultsSubTab('interview');
                else setResultsSubTab('overview');
              }
              if (finalRun.status === 'completed') {
                setWorkspaceTab('results');
              }
            }
            activeQuickActionRef.current = null;
            if (finalRun.status === 'completed') {
              showToast('Career preparation plan ready.', 'success');
            } else if (finalRun.status === 'partially_completed') {
              showToast('Completed with partial notes — inspect Plan & Results for details.', 'info');
            } else if (finalRun.status === 'failed') {
              setError(finalRun.error || 'Coordinator run failed.');
            }
          },
          onError: (msg) => {
            setError(msg);
            showToast(msg, 'error');
          },
        },
        controller.signal
      );
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        const msg = err instanceof Error ? err.message : 'Failed to start Career Agent.';
        setError(msg);
        showToast(msg, 'error');
      }
    } finally {
      setIsLaunching(false);
    }
  };

  const handleCancelRun = async () => {
    if (!activeRun) return;
    setIsCancelling(true);
    try {
      const { run } = await apiPost<{ run: AgentRunRecord }>(
        `/api/coordinator/runs/${encodeURIComponent(activeRun.id)}/cancel`,
        {}
      );
      setActiveRun(run);
      try {
        window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
      } catch {
        // ignore
      }
      showToast('Coordinator execution stopped.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to stop run.', 'error');
    } finally {
      setIsCancelling(false);
    }
  };

  const isRunning =
    isLaunching ||
    activeRun?.status === 'queued' ||
    activeRun?.status === 'running';

  const conversationTitle = activeThread?.title || 'New Career Prep';

  return (
    <div className="h-screen w-full flex flex-col overflow-hidden bg-slate-50 dark:bg-[#111215] text-slate-900 dark:text-[#F3F4F6]">
      <TopHeader
        conversationTitle={conversationTitle}
        canRenameThread={Boolean(activeThread)}
        onRenameThread={(title) =>
          activeThread ? handleRenameThread(activeThread.id, title) : Promise.resolve()
        }
        onNewThread={handleNewThread}
        onToggleHistory={() => setHistoryOpen((o) => !o)}
        onOpenProfile={() => setProfileOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        profileConnected={profileConnection.isConnected}
        profileLoading={profileConnection.isLoading}
        profileName={profileConnection.candidateName || user?.displayName || undefined}
        profileSummary={profileConnection.compactSummary}
        userEmail={user?.email}
        userPhotoUrl={user?.photoURL}
        workspaceCollapsed={workspaceCollapsed}
        onToggleWorkspaceCollapsed={() => setWorkspaceCollapsed((c) => !c)}
        onNavigateLanding={() => navigate('/')}
      />

      {/* Mobile View Switcher (< lg) */}
      <div className="lg:hidden shrink-0 flex border-b border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#181A1F] px-3 py-1.5 gap-2">
        <button
          type="button"
          onClick={() => setMobilePane('chat')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
            mobilePane === 'chat'
              ? 'bg-teal-600 text-white'
              : 'text-slate-600 dark:text-[#9CA3AF]'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" /> Conversation
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('workspace')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
            mobilePane === 'workspace'
              ? 'bg-teal-600 text-white'
              : 'text-slate-600 dark:text-[#9CA3AF]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" /> Workspace
        </button>
      </div>

      {/* Main Split Workspace (45% Chat / 55% Workspace on desktop) */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left: Chat Panel */}
        <div
          className={`min-h-0 min-w-0 overflow-hidden flex-1 ${
            mobilePane === 'chat' ? 'flex' : 'hidden lg:flex'
          } flex-col ${
            workspaceCollapsed ? 'lg:w-full' : 'lg:w-[45%] lg:flex-none'
          } border-r border-slate-200 dark:border-[#2A2D36]`}
        >
          <ChatPanel
            messages={messages}
            activeRun={activeRun}
            isRunning={isRunning}
            isCancelling={isCancelling}
            profileConnection={profileConnection}
            onOpenProfile={() => setProfileOpen(true)}
            attachedResumeName={attachedResumeName}
            targetCompany={targetCompany}
            targetRole={targetRole}
            onTargetCompanyChange={setTargetCompany}
            onTargetRoleChange={setTargetRole}
            onAttachFile={handleAttachFile}
            onClearAttachment={handleClearAttachment}
            onSendMessage={(msg) => handleSendMessage(msg)}
            onTriggerQuickAction={handleTriggerQuickAction}
            onCancelRun={handleCancelRun}
            onJumpToWorkspaceTab={(tab) => {
              setWorkspaceTab(tab);
              setWorkspaceCollapsed(false);
              setMobilePane('workspace');
            }}
            error={error}
            onDismissError={() => setError(null)}
          />
        </div>

        {/* Right: Workspace Panel */}
        {!workspaceCollapsed && (
          <div
            className={`min-h-0 min-w-0 overflow-hidden flex-1 ${
              mobilePane === 'workspace' ? 'flex' : 'hidden lg:flex'
            } flex-col lg:w-[55%] lg:flex-none`}
          >
            <WorkspacePanel
              activeTab={workspaceTab}
              onTabChange={setWorkspaceTab}
              resultsSubTab={resultsSubTab}
              onResultsSubTabChange={setResultsSubTab}
              activeRun={activeRun}
              isLaunching={isLaunching}
              onRunUpdated={(updated) => setActiveRun(updated)}
              profile={profile}
              jobs={jobs}
              researchReports={researchReports}
              resumes={resumes}
              interviews={interviews}
              battlecards={battlecards}
              tasks={tasks}
              attachedResumeName={attachedResumeName}
              onAttachResumeToChat={(payload) => {
                setAttachedResumeName(payload.fileName);
                setAttachedResumeMimeType(payload.mimeType);
                setAttachedResumeBase64(payload.base64Data);
                setAttachedResumeText(payload.extractedText || '');
              }}
            />
          </div>
        )}
      </main>

      <ThreadHistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        threads={agentThreads}
        activeThreadId={activeThreadId}
        onSelectThread={handleSelectThread}
        onNewThread={handleNewThread}
        onRenameThread={handleRenameThread}
        onDeleteThread={handleDeleteThread}
      />

      <ProfileDrawer open={profileOpen} onClose={() => setProfileOpen(false)} />
      <SettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
