import type { CandidateProfile } from '../types/career.ts';

export interface ProfileCompletionResult {
  percentage: number;
  completedSections: string[];
  missingSections: string[];
}

export function computeProfileCompletion(profile: Partial<CandidateProfile> | null | undefined): ProfileCompletionResult {
  if (!profile) {
    return {
      percentage: 0,
      completedSections: [],
      missingSections: [
        'Basic Contact & Headline',
        'Education History',
        'Technical Skills',
        'Projects Evidence',
        'Target Roles & Career Interests',
        'Summary / Bio',
      ],
    };
  }

  const checks: { label: string; ok: boolean }[] = [
    {
      label: 'Basic Contact & Headline',
      ok: Boolean(profile.fullName?.trim() && profile.email?.trim() && profile.headline?.trim()),
    },
    {
      label: 'Education History',
      ok: Array.isArray(profile.education) && profile.education.length > 0 && Boolean(profile.education[0]?.institution?.trim()),
    },
    {
      label: 'Technical Skills',
      ok:
        (profile.programmingLanguages?.length ?? 0) +
          (profile.frameworksAndTools?.length ?? 0) +
          (profile.technicalSkills?.length ?? 0) >=
        3,
    },
    {
      label: 'Projects Evidence',
      ok: Array.isArray(profile.projects) && profile.projects.length > 0,
    },
    {
      label: 'Target Roles & Career Interests',
      ok: (profile.targetRoles?.length ?? 0) > 0,
    },
    {
      label: 'Summary / Bio',
      ok: Boolean(profile.summary?.trim() && profile.summary.trim().length >= 25),
    },
  ];

  const completedSections = checks.filter((c) => c.ok).map((c) => c.label);
  const missingSections = checks.filter((c) => !c.ok).map((c) => c.label);
  const percentage = Math.round((completedSections.length / checks.length) * 100);

  return { percentage, completedSections, missingSections };
}

export function sanitizeExternalUrl(url: string | undefined | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeSkillName(skill: string): string {
  return skill.trim().toLowerCase().replace(/[^a-z0-9+#.]/g, '');
}

function textMentionsSkill(text: string, skill: string): boolean {
  const escaped = skill.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!escaped) return false;
  const rx = new RegExp(`(^|[^a-z0-9+#.])${escaped}([^a-z0-9+#.]|$)`, 'i');
  return rx.test(text);
}

export function computeDeterministicSkillBaseline(
  profile: CandidateProfile | null,
  requiredSkills: string[],
  preferredSkills: string[]
) {
  const projectTechs = new Set<string>();
  const expTechs = new Set<string>();
  const listedSkills = new Set<string>();

  if (profile) {
    for (const p of profile.projects || []) {
      for (const t of p.technologies || []) projectTechs.add(normalizeSkillName(t));
      const text = `${p.name} ${p.description} ${(p.highlights || []).join(' ')}`;
      for (const skill of [...requiredSkills, ...preferredSkills]) {
        const norm = normalizeSkillName(skill);
        if (norm && textMentionsSkill(text, skill)) {
          projectTechs.add(norm);
        }
      }
    }

    for (const e of profile.experiences || []) {
      for (const t of e.technologies || []) expTechs.add(normalizeSkillName(t));
      const text = `${e.title} ${(e.bullets || []).join(' ')}`;
      for (const skill of [...requiredSkills, ...preferredSkills]) {
        const norm = normalizeSkillName(skill);
        if (norm && textMentionsSkill(text, skill)) {
          expTechs.add(norm);
        }
      }
    }

    for (const s of [
      ...(profile.programmingLanguages || []),
      ...(profile.frameworksAndTools || []),
      ...(profile.technicalSkills || []),
    ]) {
      listedSkills.add(normalizeSkillName(s));
    }
  }

  const demonstrated: string[] = [];
  const needsVerification: string[] = [];
  const missing: string[] = [];

  for (const rawSkill of [...requiredSkills, ...preferredSkills]) {
    const norm = normalizeSkillName(rawSkill);
    if (!norm) continue;
    if (projectTechs.has(norm) || expTechs.has(norm)) {
      demonstrated.push(rawSkill);
    } else if (listedSkills.has(norm)) {
      needsVerification.push(rawSkill);
    } else {
      missing.push(rawSkill);
    }
  }

  return { demonstrated, needsVerification, missing };
}

export function clampString(val: string | undefined | null, maxLen: number): string {
  if (!val || typeof val !== 'string') return '';
  return val.slice(0, maxLen);
}

export function clampStringArray(arr: string[] | undefined | null, maxItems: number, maxLen = 200): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .slice(0, maxItems)
    .map((item) => item.trim().slice(0, maxLen));
}

export function isValidDocId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function makeSafeDocId(prefix = 'doc'): string {
  const random = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
    : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`.slice(0, 120);
}

export interface DashboardMetrics {
  profileCompletion: ProfileCompletionResult;
  analyzedJobsCount: number;
  companyResearchCount: number;
  resumesTotal: number;
  resumesApproved: number;
  resumesDraft: number;
  interviewsTotal: number;
  interviewsCompleted: number;
  questionsAnswered: number;
  battlecardsTotal: number;
  mentorThreadsTotal: number;
  tasksPending: number;
  tasksInProgress: number;
  tasksCompleted: number;
}

export function computeDashboardMetrics(input: {
  profile: CandidateProfile | null;
  jobsCount: number;
  researchCount: number;
  resumes: Array<{ status: 'draft' | 'approved' }>;
  interviews: Array<{ status: 'in_progress' | 'completed'; answers?: unknown[] }>;
  battlecardsCount: number;
  mentorThreadsCount: number;
  tasks: Array<{ status: 'pending' | 'in_progress' | 'completed' }>;
}): DashboardMetrics {
  const resumesApproved = input.resumes.filter((r) => r.status === 'approved').length;
  const interviewsCompleted = input.interviews.filter((i) => i.status === 'completed').length;
  const questionsAnswered = input.interviews.reduce(
    (sum, i) => sum + (Array.isArray(i.answers) ? i.answers.length : 0),
    0
  );
  const tasksPending = input.tasks.filter((t) => t.status === 'pending').length;
  const tasksInProgress = input.tasks.filter((t) => t.status === 'in_progress').length;
  const tasksCompleted = input.tasks.filter((t) => t.status === 'completed').length;

  return {
    profileCompletion: computeProfileCompletion(input.profile),
    analyzedJobsCount: input.jobsCount,
    companyResearchCount: input.researchCount,
    resumesTotal: input.resumes.length,
    resumesApproved,
    resumesDraft: input.resumes.length - resumesApproved,
    interviewsTotal: input.interviews.length,
    interviewsCompleted,
    questionsAnswered,
    battlecardsTotal: input.battlecardsCount,
    mentorThreadsTotal: input.mentorThreadsCount,
    tasksPending,
    tasksInProgress,
    tasksCompleted,
  };
}

