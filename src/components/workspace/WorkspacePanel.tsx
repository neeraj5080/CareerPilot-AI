import { FileText, Globe, Layers, ListChecks } from 'lucide-react';
import { PlanTab } from './PlanTab.tsx';
import { FilesTab } from './FilesTab.tsx';
import { SourcesTab } from './SourcesTab.tsx';
import { ResultsTab, type ResultsSubTab } from './ResultsTab.tsx';
import { deriveWorkspaceFiles, deriveWorkspaceSources } from '../../lib/workspaceHelpers.ts';
import type {
  AgentRunRecord,
  Battlecard,
  CandidateProfile,
  CompanyResearchReport,
  InterviewSession,
  JobAnalysis,
  PreparationTask,
  ResumeVersion,
  WorkspaceTab,
} from '../../types/career.ts';

interface WorkspacePanelProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  resultsSubTab: ResultsSubTab;
  onResultsSubTabChange: (sub: ResultsSubTab) => void;
  activeRun: AgentRunRecord | null;
  isLaunching?: boolean;
  onRunUpdated: (run: AgentRunRecord) => void;
  profile: CandidateProfile | null;
  jobs: JobAnalysis[];
  researchReports: CompanyResearchReport[];
  resumes: ResumeVersion[];
  interviews: InterviewSession[];
  battlecards: Battlecard[];
  tasks: PreparationTask[];
  attachedResumeName?: string;
  onAttachResumeToChat: (payload: {
    fileName: string;
    mimeType: string;
    base64Data: string;
    extractedText?: string;
  }) => void;
}

export function WorkspacePanel({
  activeTab,
  onTabChange,
  resultsSubTab,
  onResultsSubTabChange,
  activeRun,
  isLaunching = false,
  onRunUpdated,
  profile,
  jobs,
  researchReports,
  resumes,
  interviews,
  battlecards,
  tasks,
  attachedResumeName,
  onAttachResumeToChat,
}: WorkspacePanelProps) {
  const fileCount = deriveWorkspaceFiles({
    profile,
    resumes,
    researchReports,
    jobs,
    interviews,
    battlecards,
    activeRun,
    attachedResumeName,
  }).length;

  const sourceCount = deriveWorkspaceSources({
    activeRun,
    researchReports,
    jobs,
  }).length;

  const tabs: Array<{ id: WorkspaceTab; label: string; icon: typeof ListChecks; count?: number }> = [
    { id: 'plan', label: 'Plan', icon: ListChecks },
    { id: 'files', label: 'Files', icon: FileText, count: fileCount },
    { id: 'sources', label: 'Sources', icon: Globe, count: sourceCount },
    { id: 'results', label: 'Results', icon: Layers },
  ];

  return (
    <section
      aria-label="Agent Workspace"
      className="h-full w-full flex flex-col bg-slate-50 dark:bg-[#181A1F] min-h-0 min-w-0 overflow-hidden"
    >
      {/* Workspace Header & Tab Bar */}
      <div className="shrink-0 px-4 sm:px-5 pt-3.5 pb-0 border-b border-slate-200 dark:border-[#2A2D36] bg-white dark:bg-[#181A1F]">
        <div className="flex items-baseline justify-between gap-2 pb-3 min-w-0">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6]">
              Workspace
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
              Plan, files, sources, and deliverables
            </p>
          </div>
          {activeRun && (
            <span className="font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF] tabular-nums shrink-0">
              {activeRun.traceEvents?.length || 0} trace events
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 overflow-x-auto overflow-y-hidden" role="tablist">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selected
                    ? 'border-teal-600 dark:border-teal-400 text-teal-700 dark:text-teal-400'
                    : 'border-transparent text-slate-500 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-[#F3F4F6]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.count !== undefined && tab.count > 0 && (
                  <span className="font-mono text-[10px] opacity-75 tabular-nums">
                    ({tab.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Workspace Content */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden workspace-scroll">
        {activeTab === 'plan' && (
          <PlanTab
            activeRun={activeRun}
            isLaunching={isLaunching}
            onOpenResults={() => onTabChange('results')}
          />
        )}
        {activeTab === 'files' && (
          <FilesTab
            profile={profile}
            resumes={resumes}
            researchReports={researchReports}
            jobs={jobs}
            interviews={interviews}
            battlecards={battlecards}
            activeRun={activeRun}
            attachedResumeName={attachedResumeName}
            onAttachResumeToChat={onAttachResumeToChat}
            onJumpToResult={(sub) => {
              onResultsSubTabChange(sub);
              onTabChange('results');
            }}
          />
        )}
        {activeTab === 'sources' && (
          <SourcesTab
            activeRun={activeRun}
            researchReports={researchReports}
            jobs={jobs}
          />
        )}
        {activeTab === 'results' && (
          <ResultsTab
            activeRun={activeRun}
            onRunUpdated={onRunUpdated}
            profile={profile}
            jobs={jobs}
            researchReports={researchReports}
            resumes={resumes}
            interviews={interviews}
            battlecards={battlecards}
            tasks={tasks}
            subTab={resultsSubTab}
            onSubTabChange={onResultsSubTabChange}
          />
        )}
      </div>
    </section>
  );
}
