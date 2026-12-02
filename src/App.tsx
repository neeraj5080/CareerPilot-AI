/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ToastProvider } from './contexts/ToastContext.tsx';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { WorkspaceProvider } from './contexts/WorkspaceContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
// authentication removed
import { CareerWorkspacePage } from './pages/CareerWorkspacePage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';

function StandaloneSubShell({
  title,
  navigate,
  children,
}: {
  title: string;
  navigate: (path: string) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#111215] text-slate-900 dark:text-[#F3F4F6]">
      <header className="h-14 border-b border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#181A1F] px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/workspace')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-[#9CA3AF] hover:text-teal-600 dark:hover:text-teal-400 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Workspace</span>
          </button>
          <span className="text-slate-300 dark:text-[#2A2D36]" aria-hidden="true">
            /
          </span>
          <h1 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6]">
            {title}
          </h1>
        </div>
      </header>
      <main className="max-w-4xl mx-auto p-6">{children}</main>
    </div>
  );
}

function RouterView() {
  const { user, loading } = useAuth();
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');

  const navigate = useCallback((nextPath: string) => {
    if (nextPath !== window.location.pathname) {
      window.history.pushState({}, '', nextPath);
    }
    setPath(nextPath);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname || '/');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Public routes
  if (path === '/') {
    return <LandingPage navigate={navigate} />;
  }
  if (path === '/login' || path === '/register') {
    return <CareerWorkspacePage navigate={navigate} />;
  }

  // Protected workspace routes
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#111215] flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-3" role="status" aria-label="Loading NextRole AI">
          <div className="h-5 w-36 bg-slate-200 dark:bg-[#20232A] rounded animate-pulse mx-auto" />
          <div className="h-24 bg-white dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }


  // Primary Unified Career Agent Workspace routes
  if (path === '/workspace' || path === '/dashboard' || path === '/agent') {
    return <CareerWorkspacePage navigate={navigate} />;
  }

  if (path.startsWith('/workspace/')) {
    const threadId = path.slice('/workspace/'.length).trim() || undefined;
    return <CareerWorkspacePage selectedThreadId={threadId} navigate={navigate} />;
  }

  if (path.startsWith('/agent/')) {
    const runId = path.slice('/agent/'.length).trim() || undefined;
    return <CareerWorkspacePage selectedRunId={runId} initialWorkspaceTab="plan" navigate={navigate} />;
  }

  // Direct links mapped cleanly into the unified Workspace tabs
  if (path === '/jobs' || path.startsWith('/jobs/') || path === '/research') {
    return (
      <CareerWorkspacePage
        initialWorkspaceTab="results"
        initialResultsSubTab="research"
        navigate={navigate}
      />
    );
  }

  if (path === '/resume' || path.startsWith('/resume/')) {
    return (
      <CareerWorkspacePage
        initialWorkspaceTab="results"
        initialResultsSubTab="resume"
        navigate={navigate}
      />
    );
  }

  if (path === '/interview' || path.startsWith('/interview/') || path === '/battlecard') {
    return (
      <CareerWorkspacePage
        initialWorkspaceTab="results"
        initialResultsSubTab="interview"
        navigate={navigate}
      />
    );
  }

  if (path === '/mentor' || path === '/history') {
    return <CareerWorkspacePage navigate={navigate} />;
  }

  if (path === '/profile') {
    return (
      <StandaloneSubShell title="Candidate Profile" navigate={navigate}>
        <ProfilePage />
      </StandaloneSubShell>
    );
  }

  if (path === '/settings') {
    return (
      <StandaloneSubShell title="Settings" navigate={navigate}>
        <SettingsPage />
      </StandaloneSubShell>
    );
  }

  // Explicit 404 for unknown routes
  return (
    <StandaloneSubShell title="Page Not Found" navigate={navigate}>
      <div className="bg-white dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-xl p-10 text-center max-w-lg mx-auto my-8 space-y-3">
        <p className="font-mono text-xs font-semibold text-slate-400 dark:text-[#9CA3AF]">
          404 · NOT FOUND
        </p>
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-[#F3F4F6]">
          This workspace route does not exist
        </h2>
        <p className="text-sm text-slate-600 dark:text-[#9CA3AF]">
          The requested page ({path}) is unavailable.
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={() => navigate('/workspace')}
            className="px-4 py-2 text-xs font-semibold bg-teal-600 text-white rounded-lg hover:bg-teal-500 cursor-pointer"
          >
            Return to Career Workspace
          </button>
        </div>
      </div>
    </StandaloneSubShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <WorkspaceProvider>
              <RouterView />
            </WorkspaceProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
