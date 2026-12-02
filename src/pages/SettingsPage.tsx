import { useState } from 'react';
import { Download } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { exportAllUserData } from '../lib/firestoreRepo.ts';

export function SettingsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { profile } = useWorkspace();
  const [exporting, setExporting] = useState(false);

  const handleExportJson = async () => {
    if (!user) return;
    setExporting(true);
    try {
      const data = await exportAllUserData(user.uid);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nextrole_ai_export_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Workspace JSON exported.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to export workspace data.', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <div className="bg-white dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-xl p-6 space-y-3">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F3F4F6]">
          Account
        </h2>
        <div className="text-sm text-slate-700 dark:text-[#D1D5DB] space-y-1.5">
          <p>
            <span className="text-slate-500 dark:text-[#9CA3AF]">Account Name:</span>{' '}
            {user?.displayName || user?.email?.split('@')[0] || 'Candidate'}
          </p>
          <p>
            <span className="text-slate-500 dark:text-[#9CA3AF]">Email:</span> {user?.email}
          </p>
          <p>
            <span className="text-slate-500 dark:text-[#9CA3AF]">Saved Candidate Profile:</span>{' '}
            {profile ? profile.fullName || user?.email : 'Not configured yet'}
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-xl p-6 space-y-3">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F3F4F6]">
          Data Portability
        </h2>
        <p className="text-xs text-slate-600 dark:text-[#9CA3AF] leading-relaxed">
          Download a complete JSON copy of your candidate profile, conversation threads, coordinator runs, job analyses, research reports, resumes, interview sessions, battlecards, and tasks.
        </p>
        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleExportJson()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white rounded-lg cursor-pointer disabled:opacity-60"
        >
          <Download className="w-3.5 h-3.5" />
          {exporting ? 'Preparing Export...' : 'Export Workspace JSON'}
        </button>
      </div>
    </div>
  );
}
