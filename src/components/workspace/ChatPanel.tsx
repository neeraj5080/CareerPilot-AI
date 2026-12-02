import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Briefcase,
  Building2,
  CheckCircle2,
  FileCheck2,
  FileText,
  Link2,
  Loader2,
  Paperclip,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import {
  QUICK_ACTION_CARDS,
  type ProfileConnectionSummary,
  type QuickActionCardConfig,
  type QuickActionKey,
} from '../../lib/workspaceHelpers.ts';
import type {
  AgentRunRecord,
  AgentThreadMessage,
  WorkspaceTab,
} from '../../types/career.ts';

interface ChatPanelProps {
  messages: AgentThreadMessage[];
  activeRun: AgentRunRecord | null;
  isRunning: boolean;
  isCancelling: boolean;
  profileConnection: ProfileConnectionSummary;
  onOpenProfile: () => void;
  attachedResumeName: string;
  targetCompany: string;
  targetRole: string;
  onTargetCompanyChange: (val: string) => void;
  onTargetRoleChange: (val: string) => void;
  onAttachFile: (file: File) => Promise<void>;
  onClearAttachment: () => void;
  onSendMessage: (message: string) => Promise<void>;
  onTriggerQuickAction: (cardId: QuickActionKey) => Promise<void>;
  onCancelRun: () => Promise<void>;
  onJumpToWorkspaceTab: (tab: WorkspaceTab) => void;
  error: string | null;
  onDismissError: () => void;
}

function quickActionIcon(id: QuickActionCardConfig['id']) {
  switch (id) {
    case 'research_company':
      return Building2;
    case 'tailor_resume':
      return FileCheck2;
    case 'prepare_interview':
      return Briefcase;
    case 'build_battlecard':
      return ShieldCheck;
  }
}

export function ChatPanel({
  messages,
  activeRun,
  isRunning,
  isCancelling,
  profileConnection,
  onOpenProfile,
  attachedResumeName,
  targetCompany,
  targetRole,
  onTargetCompanyChange,
  onTargetRoleChange,
  onAttachFile,
  onClearAttachment,
  onSendMessage,
  onTriggerQuickAction,
  onCancelRun,
  onJumpToWorkspaceTab,
  error,
  onDismissError,
}: ChatPanelProps) {
  const [input, setInput] = useState('');
  const [showTargetOverrides, setShowTargetOverrides] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isRunning, activeRun?.traceEvents?.length]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isRunning) return;
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    await onSendMessage(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await onAttachFile(file);
    e.target.value = '';
  };

  const isHeroEmpty = messages.length === 0 && !activeRun;

  return (
    <div className="h-full w-full flex flex-col bg-white dark:bg-[#111215] min-h-0 min-w-0 overflow-hidden">
      {/* Compact Candidate Profile Status Strip */}
      <div className="shrink-0 border-b border-slate-200 dark:border-[#2A2D36] bg-slate-50/70 dark:bg-[#181A1F] px-4 sm:px-6 py-2 flex items-center justify-between gap-3 min-w-0">
        {profileConnection.isConnected ? (
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
              Profile Connected
            </span>
            {profileConnection.candidateName && (
              <>
                <span className="text-slate-300 dark:text-[#3A3F4B] shrink-0" aria-hidden="true">·</span>
                <span className="text-xs font-medium text-slate-900 dark:text-[#F3F4F6] truncate max-w-[160px] shrink-0">
                  {profileConnection.candidateName}
                </span>
              </>
            )}
            {profileConnection.compactSummary && (
              <span className="hidden sm:inline text-[11px] text-slate-500 dark:text-[#9CA3AF] truncate min-w-0">
                — {profileConnection.compactSummary}
              </span>
            )}
          </div>
        ) : profileConnection.isLoading ? (
          <div className="flex items-center gap-2 min-w-0 flex-1 text-xs text-slate-500 dark:text-[#9CA3AF]">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span className="truncate">Loading saved candidate profile...</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 min-w-0 flex-1 text-xs text-amber-800 dark:text-amber-300">
            <span className="font-semibold whitespace-nowrap shrink-0">Complete Your Profile</span>
            <span className="hidden sm:inline text-[11px] text-slate-500 dark:text-[#9CA3AF] truncate">
              Add your skills, projects, or resume for personalized outputs
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenProfile}
          className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          {profileConnection.isConnected ? 'Edit Profile' : 'Complete Your Profile'}
        </button>
      </div>

      {/* Scrollable Conversation Area */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden workspace-scroll px-4 sm:px-6 py-6">
        {isHeroEmpty ? (
          <div className="max-w-xl mx-auto min-h-full flex flex-col justify-center py-4 space-y-7">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-teal-600/15 dark:bg-teal-500/15 border border-teal-600/30 flex items-center justify-center text-teal-600 dark:text-teal-400 font-display font-bold text-sm">
                NR
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F3F4F6]">
                Land your next role, faster.
              </h1>
              <p className="text-sm text-slate-600 dark:text-[#9CA3AF] leading-relaxed">
                Add your resume and a job post. NextRole analyzes requirements, tailors your application, and prepares you for interviews. Live company research is unavailable in NVIDIA-only mode.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              {QUICK_ACTION_CARDS.map((card) => {
                const Icon = quickActionIcon(card.id);
                return (
                  <button
                    key={card.id}
                    type="button"
                    disabled={isRunning}
                    onClick={() => void onTriggerQuickAction(card.id)}
                    className="group text-left p-4 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-slate-50/70 dark:bg-[#181A1F] hover:border-teal-600/60 dark:hover:border-teal-500/60 hover:bg-white dark:hover:bg-[#20232A] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <div className="flex items-center gap-2 text-teal-700 dark:text-teal-400 mb-1.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="font-display text-xs font-semibold text-slate-900 dark:text-[#F3F4F6] group-hover:text-teal-700 dark:group-hover:text-teal-400 transition-colors">
                        {card.title}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-[#9CA3AF] leading-relaxed">
                      {card.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="max-w-2xl mx-auto space-y-5">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      isUser
                        ? 'bg-slate-900 text-white dark:bg-[#20232A] dark:text-[#F3F4F6] border border-transparent dark:border-[#2A2D36]'
                        : 'bg-slate-50 dark:bg-[#181A1F] text-slate-800 dark:text-[#F3F4F6] border border-slate-200 dark:border-[#2A2D36] w-full'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 mb-1 text-[11px] font-mono text-slate-400 dark:text-[#9CA3AF]">
                      <span>{isUser ? 'You' : 'Career Agent'}</span>
                      {msg.structuredSummary?.resolvedCompany && (
                        <span>
                          {msg.structuredSummary.resolvedCompany}
                          {msg.structuredSummary.resolvedRole
                            ? ` · ${msg.structuredSummary.resolvedRole}`
                            : ''}
                        </span>
                      )}
                    </div>

                    {(msg.attachmentName || msg.sourceUrl) && (
                      <div className="flex flex-wrap gap-2 mb-2 text-[11px] font-mono text-teal-300 dark:text-teal-400">
                        {msg.attachmentName && (
                          <span className="inline-flex items-center gap-1">
                            <FileText className="w-3 h-3" /> {msg.attachmentName}
                          </span>
                        )}
                        {msg.sourceUrl && (
                          <span className="inline-flex items-center gap-1 truncate max-w-xs">
                            <Link2 className="w-3 h-3" /> {msg.sourceUrl}
                          </span>
                        )}
                      </div>
                    )}

                    <p className="whitespace-pre-wrap break-words">{msg.content}</p>

                    {!isUser && msg.structuredSummary && (
                      <div className="mt-3 pt-3 border-t border-slate-200 dark:border-[#2A2D36] space-y-2.5 text-xs">
                        {msg.structuredSummary.planSummary && (
                          <p className="text-slate-600 dark:text-[#9CA3AF]">
                            <strong className="text-slate-800 dark:text-[#F3F4F6]">Workflow: </strong>
                            {msg.structuredSummary.planSummary}
                          </p>
                        )}

                        {msg.structuredSummary.factsReferenced &&
                          msg.structuredSummary.factsReferenced.length > 0 && (
                            <div>
                              <p className="font-semibold text-slate-800 dark:text-[#F3F4F6] mb-1">
                                Grounded Profile Facts
                              </p>
                              <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-[#9CA3AF]">
                                {msg.structuredSummary.factsReferenced.slice(0, 4).map((f, i) => (
                                  <li key={i}>{f}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                        {msg.structuredSummary.warnings &&
                          msg.structuredSummary.warnings.length > 0 && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-400">
                              Note: {msg.structuredSummary.warnings[0]}
                            </p>
                          )}

                        {msg.structuredSummary.linkedTabs &&
                          msg.structuredSummary.linkedTabs.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {msg.structuredSummary.linkedTabs.map((tab) => (
                                <button
                                  key={tab}
                                  type="button"
                                  onClick={() => onJumpToWorkspaceTab(tab)}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#20232A] text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:border-teal-600/60 cursor-pointer capitalize"
                                >
                                  Open {tab}
                                </button>
                              ))}
                            </div>
                          )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Live Active Coordinator Stream Card */}
            {isRunning && activeRun && (
              <div className="rounded-2xl border border-teal-600/40 bg-teal-50/40 dark:bg-[#181A1F] p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-teal-700 dark:text-teal-400 font-semibold">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>{activeRun.currentPhase || 'Career Agent executing plan...'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJumpToWorkspaceTab('plan')}
                    className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Inspect Plan
                  </button>
                </div>

                {(activeRun.traceEvents || []).slice(-3).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-[#9CA3AF]"
                  >
                    <span className="mt-0.5 shrink-0">
                      {ev.status === 'completed' ? (
                        <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      ) : ev.status === 'running' ? (
                        <Loader2 className="w-3 h-3 text-teal-600 dark:text-teal-400 animate-spin" />
                      ) : (
                        <AlertCircle className="w-3 h-3 text-slate-400" />
                      )}
                    </span>
                    <span className="min-w-0 break-words">
                      <strong className="font-mono text-slate-800 dark:text-[#F3F4F6]">
                        {ev.agentName}
                        {ev.toolName ? ` (${ev.toolName})` : ''}:
                      </strong>{' '}
                      {ev.summary}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Error Banner */}
      {error && (
        <div
          role="alert"
          className="mx-4 sm:mx-6 mb-2 p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-800 dark:text-rose-300 flex items-start justify-between gap-2"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss error"
            className="text-rose-600 dark:text-rose-400 hover:opacity-75 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Persistent Bottom Chat Composer */}
      <div className="shrink-0 border-t border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#111215] px-4 sm:px-6 py-3">
        <form onSubmit={(e) => void handleSubmit(e)} className="max-w-2xl mx-auto space-y-2">
          {/* Optional Target Overrides Drawer inside Composer */}
          {showTargetOverrides && (
            <div className="grid grid-cols-2 gap-2 pb-1">
              <input
                type="text"
                value={targetCompany}
                onChange={(e) => onTargetCompanyChange(e.target.value)}
                placeholder="Target company (optional)"
                maxLength={160}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#20232A] border border-slate-200 dark:border-[#2A2D36] rounded-lg text-slate-900 dark:text-[#F3F4F6] placeholder:text-slate-400 dark:placeholder:text-[#9CA3AF]/70 focus:outline-none focus:ring-1 focus:ring-teal-600"
              />
              <input
                type="text"
                value={targetRole}
                onChange={(e) => onTargetRoleChange(e.target.value)}
                placeholder="Target role (optional)"
                maxLength={160}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#20232A] border border-slate-200 dark:border-[#2A2D36] rounded-lg text-slate-900 dark:text-[#F3F4F6] placeholder:text-slate-400 dark:placeholder:text-[#9CA3AF]/70 focus:outline-none focus:ring-1 focus:ring-teal-600"
              />
            </div>
          )}

          {/* Attached File Indicator */}
          {attachedResumeName && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#20232A] border border-slate-200 dark:border-[#2A2D36] text-xs">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-teal-700 dark:text-teal-400 truncate">
                <FileText className="w-3.5 h-3.5 shrink-0" />
                Attached: {attachedResumeName}
              </span>
              <button
                type="button"
                onClick={onClearAttachment}
                aria-label="Remove attached file"
                className="text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="rounded-xl border border-slate-300 dark:border-[#2A2D36] bg-slate-50 dark:bg-[#20232A] focus-within:border-teal-600 dark:focus-within:border-teal-500 transition-colors p-2">
            <textarea
              ref={textareaRef}
              rows={2}
              value={input}
              onChange={handleTextareaChange}
              onKeyDown={handleKeyDown}
              placeholder="Message NextRole — paste a job link, or describe the role..."
              className="w-full resize-none bg-transparent px-2 py-1 text-sm text-slate-900 dark:text-[#F3F4F6] placeholder:text-slate-400 dark:placeholder:text-[#9CA3AF] focus:outline-none max-h-40"
            />

            <div className="flex items-center justify-between gap-2 pt-1.5 px-1">
              <div className="flex items-center gap-1.5">
                <label
                  title="Attach resume (PDF, DOCX, DOC, TXT, MD)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-[#F3F4F6] hover:bg-slate-200/70 dark:hover:bg-[#181A1F] cursor-pointer whitespace-nowrap"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Attach Resume</span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.doc,.txt,.md"
                    onChange={(e) => void handleFileInput(e)}
                    className="sr-only"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setShowTargetOverrides((v) => !v)}
                  title="Specify target company & role"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    showTargetOverrides || targetCompany || targetRole
                      ? 'text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/30'
                      : 'text-slate-500 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-[#F3F4F6] hover:bg-slate-200/70 dark:hover:bg-[#181A1F]'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Target Role</span>
                </button>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isRunning && activeRun ? (
                  <button
                    type="button"
                    disabled={isCancelling}
                    onClick={() => void onCancelRun()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <Square className="w-3 h-3" />
                    <span>{isCancelling ? 'Stopping...' : 'Stop'}</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    aria-label="Send message"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-teal-600 hover:bg-teal-500 text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
