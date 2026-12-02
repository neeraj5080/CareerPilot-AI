import { X } from 'lucide-react';
import { ProfilePage } from '../../pages/ProfilePage.tsx';

export function ProfileDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        aria-label="Candidate Profile"
        className="relative w-full max-w-3xl h-full bg-slate-50 dark:bg-[#111215] border-l border-slate-200 dark:border-[#2A2D36] flex flex-col z-10 shadow-2xl"
      >
        <div className="h-14 shrink-0 px-5 border-b border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#181A1F] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6]">
              Candidate Profile &amp; Evidence
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
              Shared context powering the Career Agent and all specialist tools
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Candidate Profile"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6] hover:bg-slate-100 dark:hover:bg-[#20232A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto workspace-scroll p-5">
          <ProfilePage />
        </div>
      </aside>
    </div>
  );
}
