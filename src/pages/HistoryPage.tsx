import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';

type FilterType = 'all' | 'agent' | 'jobs' | 'research' | 'resumes' | 'interviews' | 'battlecards';

export function HistoryPage({ navigate }: { navigate: (path: string) => void }) {
  const { agentRuns, jobs, researchReports, resumes, interviews, battlecards } = useWorkspace();
  const [filter, setFilter] = useState<FilterType>('all');

  const records = [
    ...agentRuns.map((run) => ({
      id: run.id,
      type: 'agent' as const,
      label: 'AI Career Agent Run',
      title: run.goal,
      meta: `${run.status.replace('_', ' ')} · ${run.traceEvents?.length || 0} trace events`,
      path: `/agent/${run.id}`,
    })),
    ...jobs.map((j) => ({
      id: j.id,
      type: 'jobs' as const,
      label: 'Job Analysis',
      title: `${j.jobTitle} — ${j.companyName}`,
      meta: `${j.mandatorySkills.length} mandatory skills · ${j.comparison.matchingSkills.length} matched`,
      path: `/jobs/${j.id}`,
    })),
    ...researchReports.map((r) => ({
      id: r.id,
      type: 'research' as const,
      label: 'Company Research',
      title: `${r.companyName} (${r.targetRole})`,
      meta: `${r.sources.length} cited sources`,
      path: '/research',
    })),
    ...resumes.map((r) => ({
      id: r.id,
      type: 'resumes' as const,
      label: 'Tailored Resume',
      title: r.title,
      meta: `Version ${r.versionNumber} · ${r.status}`,
      path: `/resume/${r.id}`,
    })),
    ...interviews.map((i) => ({
      id: i.id,
      type: 'interviews' as const,
      label: 'Interview Session',
      title: `${i.jobTitle} — ${i.companyName}`,
      meta: `${i.answers.length}/${i.questions.length} answered · ${i.status}`,
      path: `/interview/${i.id}`,
    })),
    ...battlecards.map((b) => ({
      id: b.id,
      type: 'battlecards' as const,
      label: 'Interview Battlecard',
      title: `${b.companyName} — ${b.jobTitle}`,
      meta: `${b.checklist.filter((c) => c.completed).length}/${b.checklist.length} checklist items`,
      path: '/battlecard',
    })),
  ].filter((rec) => filter === 'all' || rec.type === filter);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-lg self-start w-fit">
        {(
          [
            ['all', 'All Records'],
            ['agent', 'Agent Runs'],
            ['jobs', 'Jobs'],
            ['research', 'Research'],
            ['resumes', 'Resumes'],
            ['interviews', 'Interviews'],
            ['battlecards', 'Battlecards'],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setFilter(val)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              filter === val ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {records.length > 0 ? (
          records.map((rec) => (
            <div key={`${rec.type}_${rec.id}`} className="p-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-blue-700">{rec.label}</p>
                <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">{rec.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">{rec.meta}</p>
              </div>
              <button
                type="button"
                onClick={() => navigate(rec.path)}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 shrink-0 cursor-pointer"
              >
                Open <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))
        ) : (
          <p className="p-8 text-center text-sm text-slate-500">
            No preparation history matching this filter yet.
          </p>
        )}
      </div>
    </div>
  );
}
