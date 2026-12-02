import { useState } from 'react';
import { Check, MessageSquare, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { AgentThread } from '../../types/career.ts';

interface ThreadHistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  threads: AgentThread[];
  activeThreadId: string | null;
  onSelectThread: (threadId: string) => void;
  onNewThread: () => void;
  onRenameThread: (threadId: string, newTitle: string) => Promise<void>;
  onDeleteThread: (threadId: string) => Promise<void>;
}

function formatThreadTime(ts: unknown): string {
  if (!ts) return '';
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
    const sec = Number((ts as { seconds: number }).seconds);
    if (!Number.isNaN(sec)) {
      return new Date(sec * 1000).toLocaleDateString([], { month: 'short', day: 'numeric' });
    }
  }
  if (typeof ts === 'string') {
    const d = new Date(ts);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    }
  }
  return '';
}

export function ThreadHistoryDrawer({
  open,
  onClose,
  threads,
  activeThreadId,
  onSelectThread,
  onNewThread,
  onRenameThread,
  onDeleteThread,
}: ThreadHistoryDrawerProps) {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!open) return null;

  const q = search.trim().toLowerCase();
  const filtered = threads.filter(
    (t) =>
      !q ||
      t.title.toLowerCase().includes(q) ||
      (t.targetCompany || '').toLowerCase().includes(q) ||
      (t.targetRole || '').toLowerCase().includes(q) ||
      (t.lastMessagePreview || '').toLowerCase().includes(q)
  );

  const handleRenameSubmit = async (threadId: string) => {
    const trimmed = editTitle.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    setBusyId(threadId);
    try {
      await onRenameThread(threadId, trimmed);
    } finally {
      setBusyId(null);
      setEditingId(null);
    }
  };

  const handleDeleteConfirm = async (threadId: string) => {
    setBusyId(threadId);
    try {
      await onDeleteThread(threadId);
    } finally {
      setBusyId(null);
      setConfirmDeleteId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        aria-label="Conversation history"
        className="relative w-80 max-w-[88vw] h-full bg-white dark:bg-[#181A1F] border-r border-slate-200 dark:border-[#2A2D36] flex flex-col z-10 shadow-2xl"
      >
        <div className="p-4 border-b border-slate-200 dark:border-[#2A2D36] flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6]">
              Conversations
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF] font-mono tabular-nums">
              {threads.length} saved threads
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close conversation history"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6] hover:bg-slate-100 dark:hover:bg-[#20232A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 space-y-2.5 border-b border-slate-200 dark:border-[#2A2D36]">
          <button
            type="button"
            onClick={() => {
              onNewThread();
              onClose();
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Thread</span>
          </button>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-[#9CA3AF] absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter conversations..."
              aria-label="Filter conversations"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-[#20232A] border border-slate-200 dark:border-[#2A2D36] rounded-lg text-slate-900 dark:text-[#F3F4F6] placeholder:text-slate-400 dark:placeholder:text-[#9CA3AF]/70 focus:outline-none focus:ring-1 focus:ring-teal-600"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto workspace-scroll p-2.5 space-y-1.5">
          {filtered.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-1.5">
              <MessageSquare className="w-6 h-6 text-slate-400 dark:text-[#9CA3AF] mx-auto" />
              <p className="text-xs font-medium text-slate-700 dark:text-[#F3F4F6]">
                {threads.length === 0 ? 'No saved conversations yet' : 'No matching conversations'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                Start typing a career goal or click New Thread to begin.
              </p>
            </div>
          ) : (
            filtered.map((thread) => {
              const isActive = thread.id === activeThreadId;
              const isEditing = editingId === thread.id;
              const isConfirming = confirmDeleteId === thread.id;

              return (
                <div
                  key={thread.id}
                  className={`rounded-lg border p-2.5 transition-colors ${
                    isActive
                      ? 'bg-teal-50/70 dark:bg-[#20232A] border-teal-600/70'
                      : 'bg-transparent border-transparent hover:bg-slate-50 dark:hover:bg-[#20232A]/70 hover:border-slate-200 dark:hover:border-[#2A2D36]'
                  }`}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleRenameSubmit(thread.id);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={editTitle}
                        maxLength={200}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="flex-1 min-w-0 px-2 py-1 text-xs bg-white dark:bg-[#111215] border border-teal-600 rounded text-slate-900 dark:text-[#F3F4F6] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={busyId === thread.id}
                        className="p-1 text-teal-600 hover:text-teal-500 cursor-pointer"
                        aria-label="Confirm rename"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-[#F3F4F6] cursor-pointer"
                        aria-label="Cancel rename"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectThread(thread.id);
                            onClose();
                          }}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <p className="text-xs font-semibold text-slate-900 dark:text-[#F3F4F6] truncate">
                            {thread.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF] truncate mt-0.5">
                            {thread.lastMessagePreview || 'Empty conversation'}
                          </p>
                          <div className="flex items-center gap-1.5 mt-1 text-[10px] font-mono text-slate-400 dark:text-[#9CA3AF]/80 tabular-nums">
                            {thread.targetCompany && (
                              <>
                                <span className="truncate max-w-[110px]">{thread.targetCompany}</span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            <span>{formatThreadTime(thread.updatedAt || thread.createdAt)}</span>
                          </div>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(thread.id);
                              setEditTitle(thread.title);
                              setConfirmDeleteId(null);
                            }}
                            aria-label={`Rename ${thread.title}`}
                            className="p-1 rounded text-slate-400 hover:text-slate-800 dark:hover:text-[#F3F4F6] cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(isConfirming ? null : thread.id)}
                            aria-label={`Delete ${thread.title}`}
                            className="p-1 rounded text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {isConfirming && (
                        <div className="mt-2 pt-2 border-t border-slate-200 dark:border-[#2A2D36] flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-rose-600 dark:text-rose-400 font-medium">
                            Delete thread?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === thread.id}
                              onClick={() => void handleDeleteConfirm(thread.id)}
                              className="px-2 py-0.5 rounded bg-rose-600 text-white font-semibold hover:bg-rose-500 cursor-pointer disabled:opacity-50"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-0.5 rounded border border-slate-200 dark:border-[#2A2D36] text-slate-600 dark:text-[#9CA3AF] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
