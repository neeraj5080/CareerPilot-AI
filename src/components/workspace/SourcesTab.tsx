import { ExternalLink, Globe } from 'lucide-react';
import type { AgentRunRecord, CompanyResearchReport, JobAnalysis } from '../../types/career.ts';
import { deriveWorkspaceSources } from '../../lib/workspaceHelpers.ts';

function formatSourceDate(iso?: string): string {
  if (!iso) return 'Recorded in workspace';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recorded in workspace';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SourcesTab({
  activeRun,
  researchReports,
  jobs,
}: {
  activeRun: AgentRunRecord | null;
  researchReports: CompanyResearchReport[];
  jobs: JobAnalysis[];
}) {
  const sources = deriveWorkspaceSources({ activeRun, researchReports, jobs });

  return (
    <div className="p-4 sm:p-5 space-y-4 text-xs min-w-0">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6]">
            Retrieved Sources &amp; Job Links
          </h3>
          <p className="text-slate-500 dark:text-[#9CA3AF] mt-0.5">
            Verified URLs retrieved by HiringResearchAgent or submitted via job postings. No fabricated citations.
          </p>
        </div>
        <span className="font-mono text-[11px] text-slate-400 dark:text-[#9CA3AF] tabular-nums shrink-0">
          {sources.length} sources
        </span>
      </div>

      {sources.length === 0 ? (
        <div className="py-12 px-4 rounded-xl border border-dashed border-slate-200 dark:border-[#2A2D36] text-center space-y-1.5">
          <Globe className="w-6 h-6 text-slate-400 dark:text-[#9CA3AF] mx-auto" />
          <p className="text-xs font-medium text-slate-700 dark:text-[#F3F4F6]">
            No verified sources yet
          </p>
          <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF] max-w-sm mx-auto leading-relaxed">
            Verified company research and job posting sources will appear here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-[#2A2D36] border border-slate-200 dark:border-[#2A2D36] rounded-xl bg-white dark:bg-[#20232A] overflow-hidden">
          {sources.map((src) => (
            <div
              key={src.url}
              className="p-3.5 flex items-start justify-between gap-3 hover:bg-slate-50 dark:hover:bg-[#181A1F]/70 transition-colors"
            >
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-[#F3F4F6] truncate">
                  {src.title}
                </p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-500 dark:text-[#9CA3AF] tabular-nums">
                  <span>{src.domain}</span>
                  <span aria-hidden="true">·</span>
                  <span>{src.origin}</span>
                  {src.retrievedAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{formatSourceDate(src.retrievedAt)}</span>
                    </>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 dark:text-[#9CA3AF]/75 truncate">
                  {src.url}
                </p>
              </div>
              <a
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#2A2D36] text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/30 shrink-0 whitespace-nowrap"
              >
                <span>Open</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
