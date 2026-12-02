import React, { useEffect, useState } from 'react';
import {
  Check,
  History,
  Menu,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Plus,
  Settings,
  Sun,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext.tsx';

interface TopHeaderProps {
  conversationTitle: string;
  canRenameThread: boolean;
  onRenameThread: (newTitle: string) => Promise<void>;
  onNewThread: () => void;
  onToggleHistory: () => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  profileConnected: boolean;
  profileLoading?: boolean;
  profileName?: string;
  profileSummary?: string;
  userEmail?: string | null;
  userPhotoUrl?: string | null;
  workspaceCollapsed: boolean;
  onToggleWorkspaceCollapsed: () => void;
  onNavigateLanding: () => void;
}

export function TopHeader({
  conversationTitle,
  canRenameThread,
  onRenameThread,
  onNewThread,
  onToggleHistory,
  onOpenProfile,
  onOpenSettings,
  profileConnected,
  profileLoading = false,
  profileName,
  profileSummary,
  userEmail,
  userPhotoUrl,
  workspaceCollapsed,
  onToggleWorkspaceCollapsed,
  onNavigateLanding,
}: TopHeaderProps) {
  const { theme, toggleTheme } = useTheme();
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(conversationTitle);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setTitleDraft(conversationTitle);
  }, [conversationTitle]);

  const submitRename = async () => {
    const trimmed = titleDraft.trim();
    setEditingTitle(false);
    if (trimmed && trimmed !== conversationTitle) {
      await onRenameThread(trimmed);
    } else {
      setTitleDraft(conversationTitle);
    }
  };

  return (
    <header className="h-14 shrink-0 border-b border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#181A1F] px-3 sm:px-4 flex items-center justify-between gap-3 z-30 overflow-hidden">
      {/* Left Zone: History Toggle + Brand + Editable Conversation Title + Active Agent */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <button
          type="button"
          onClick={onToggleHistory}
          aria-label="Toggle conversation history"
          title="Conversation history"
          className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6] dark:hover:bg-[#20232A] transition-colors shrink-0 cursor-pointer"
        >
          <History className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onNavigateLanding}
          className="flex items-center gap-2 text-left whitespace-nowrap shrink-0 cursor-pointer group"
        >
          <span className="w-7 h-7 rounded-lg bg-teal-600 text-white font-display font-bold text-xs flex items-center justify-center tracking-tight">
            NR
          </span>
          <span className="font-display text-sm font-bold tracking-tight text-slate-900 dark:text-[#F3F4F6] hidden sm:inline">
            NextRole AI
          </span>
        </button>

        <span className="text-slate-300 dark:text-[#2A2D36] hidden sm:inline shrink-0" aria-hidden="true">
          /
        </span>

        {/* Editable Conversation Title */}
        <div className="min-w-0 flex items-center gap-1.5 max-w-[260px] md:max-w-sm">
          {editingTitle ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitRename();
              }}
              className="flex items-center gap-1 min-w-0"
            >
              <input
                type="text"
                autoFocus
                value={titleDraft}
                maxLength={200}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={() => void submitRename()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setTitleDraft(conversationTitle);
                    setEditingTitle(false);
                  }
                }}
                aria-label="Conversation title"
                className="px-2 py-1 text-xs font-medium bg-slate-50 dark:bg-[#20232A] border border-teal-600 rounded text-slate-900 dark:text-[#F3F4F6] focus:outline-none min-w-[140px]"
              />
              <button
                type="submit"
                aria-label="Save title"
                className="p-1 text-teal-600 hover:text-teal-500 cursor-pointer shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              disabled={!canRenameThread}
              onClick={() => canRenameThread && setEditingTitle(true)}
              title={canRenameThread ? 'Click to rename conversation' : 'New conversation'}
              className={`group flex items-center gap-1.5 min-w-0 text-left ${
                canRenameThread ? 'cursor-pointer hover:text-teal-600 dark:hover:text-teal-400' : 'cursor-default'
              }`}
            >
              <span className="text-xs sm:text-sm font-medium text-slate-800 dark:text-[#F3F4F6] truncate">
                {conversationTitle}
              </span>
              {canRenameThread && (
                <Pencil className="w-3 h-3 text-slate-400 opacity-0 group-hover:opacity-100 shrink-0 transition-opacity" />
              )}
            </button>
          )}
        </div>

        <span
          className="hidden md:inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#9CA3AF] pl-2 border-l border-slate-200 dark:border-[#2A2D36] whitespace-nowrap shrink-0"
          title="Active Coordinator Agent"
        >
          <span className="font-mono text-[11px] uppercase tracking-wider text-teal-700 dark:text-teal-400 font-semibold">
            Career Agent
          </span>
        </span>
      </div>

      {/* Right Zone: Profile Context + New Thread + Workspace Toggle + Theme + Settings + User Menu */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenProfile}
          className={`hidden sm:inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            profileConnected
              ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-300 hover:border-emerald-500/70'
              : profileLoading
                ? 'border-slate-200 dark:border-[#2A2D36] bg-slate-50 dark:bg-[#20232A] text-slate-600 dark:text-[#9CA3AF]'
                : 'border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:border-amber-500'
          }`}
          title={
            profileConnected
              ? `${profileName ? `${profileName} — ` : ''}${profileSummary || 'Saved candidate profile connected'}`
              : profileLoading
                ? 'Loading saved candidate profile'
                : 'Complete your Candidate Profile'
          }
        >
          {profileConnected ? (
            <>
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
              <span>Profile Connected</span>
            </>
          ) : profileLoading ? (
            <span>Loading Profile...</span>
          ) : (
            <>
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>Complete Your Profile</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onNewThread}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">New Thread</span>
        </button>

        <button
          type="button"
          onClick={onToggleWorkspaceCollapsed}
          aria-label={workspaceCollapsed ? 'Show Workspace panel' : 'Collapse Workspace panel'}
          title={workspaceCollapsed ? 'Show Workspace panel' : 'Collapse Workspace panel'}
          className="hidden lg:inline-flex p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6] dark:hover:bg-[#20232A] transition-colors shrink-0 cursor-pointer"
        >
          {workspaceCollapsed ? (
            <PanelRightOpen className="w-4 h-4" />
          ) : (
            <PanelRightClose className="w-4 h-4" />
          )}
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6] dark:hover:bg-[#20232A] transition-colors shrink-0 cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open Settings"
          title="Settings"
          className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6] dark:hover:bg-[#20232A] transition-colors shrink-0 cursor-pointer"
        >
          <Settings className="w-4 h-4" />
        </button>

        {/* User Avatar / Dropdown */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Account menu"
            className="flex items-center gap-1.5 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-[#20232A] transition-colors cursor-pointer"
          >
            {userPhotoUrl ? (
              <img
                src={userPhotoUrl}
                alt={profileName || userEmail || 'Account'}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-[#2A2D36]"
              />
            ) : (
              <span className="w-7 h-7 rounded-full bg-slate-200 dark:bg-[#20232A] border border-slate-300 dark:border-[#2A2D36] text-xs font-semibold text-slate-800 dark:text-[#F3F4F6] flex items-center justify-center">
                {(profileName || userEmail || 'U').charAt(0).toUpperCase()}
              </span>
            )}
            <Menu className="w-3.5 h-3.5 text-slate-500 dark:text-[#9CA3AF] sm:hidden" />
          </button>

          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setMenuOpen(false)}
                aria-hidden="true"
              />
              <div className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#181A1F] shadow-xl p-2 z-50 text-xs">
                <div className="px-2.5 py-2 border-b border-slate-100 dark:border-[#2A2D36]">
                  <p className="font-semibold text-slate-900 dark:text-[#F3F4F6] truncate">
                    {profileName || userEmail || 'Account'}
                  </p>
                  {userEmail && profileName && (
                    <p className="text-slate-500 dark:text-[#9CA3AF] truncate mt-0.5">{userEmail}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenProfile();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 mt-1 rounded-lg text-left text-slate-700 dark:text-[#F3F4F6] hover:bg-slate-100 dark:hover:bg-[#20232A] cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>{profileConnected ? 'Candidate Profile' : 'Complete Your Profile'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-slate-700 dark:text-[#F3F4F6] hover:bg-slate-100 dark:hover:bg-[#20232A] cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Account &amp; Export Settings</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
