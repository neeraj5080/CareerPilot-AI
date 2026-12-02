import type { CandidateProfile } from '../src/types/career.ts';
import { computeProfileCompletion } from '../src/lib/validation.ts';
import { getFirestoreDocRest } from './firestoreRest.ts';
import type { CandidateContextSnapshot } from './schemas.ts';

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const val of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(val);
    }
  }
  return obj;
}

export interface RetrieveContextOptions {
  uid: string;
  idToken?: string;
  fallbackEmail?: string;
  fallbackName?: string;
  overrideProfileForTest?: CandidateProfile | null;
}

function normalizeStringArray(arr: unknown, max = 50): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim())
    .slice(0, max);
}

export function buildCandidateContextSnapshot(params: {
  uid: string;
  profile: CandidateProfile | null;
  source: CandidateContextSnapshot['source'];
  fallbackEmail?: string;
  fallbackName?: string;
}): CandidateContextSnapshot {
  const p = params.profile;
  const retrievedAt = new Date().toISOString();

  const normalizedProfile: Partial<CandidateProfile> | null = p
    ? {
        ownerId: params.uid,
        fullName: (p.fullName || params.fallbackName || '').trim(),
        email: (p.email || params.fallbackEmail || '').trim(),
        headline: (p.headline || '').trim(),
        summary: (p.summary || '').trim(),
        githubUrl: (p.githubUrl || '').trim(),
        linkedinUrl: (p.linkedinUrl || '').trim(),
        targetRoles: normalizeStringArray(p.targetRoles, 15),
        preferredLocations: normalizeStringArray(p.preferredLocations, 15),
        careerInterests: normalizeStringArray(p.careerInterests, 20),
        programmingLanguages: normalizeStringArray(p.programmingLanguages, 30),
        frameworksAndTools: normalizeStringArray(p.frameworksAndTools, 40),
        technicalSkills: normalizeStringArray(p.technicalSkills, 50),
        education: Array.isArray(p.education)
          ? p.education.slice(0, 10).map((e, i) => ({
              id: e.id || `edu_${i + 1}`,
              institution: (e.institution || '').trim(),
              degree: (e.degree || '').trim(),
              branch: (e.branch || '').trim(),
              graduationYear: (e.graduationYear || '').trim(),
              gpa: e.gpa ? String(e.gpa).trim() : '',
            }))
          : [],
        projects: Array.isArray(p.projects)
          ? p.projects.slice(0, 25).map((proj, i) => ({
              id: proj.id || `proj_${i + 1}`,
              name: (proj.name || '').trim(),
              role: (proj.role || '').trim(),
              technologies: normalizeStringArray(proj.technologies, 20),
              description: (proj.description || '').trim(),
              highlights: normalizeStringArray(proj.highlights, 15),
              repoUrl: proj.repoUrl ? String(proj.repoUrl).trim() : '',
              liveUrl: proj.liveUrl ? String(proj.liveUrl).trim() : '',
            }))
          : [],
        experiences: Array.isArray(p.experiences)
          ? p.experiences.slice(0, 20).map((exp, i) => ({
              id: exp.id || `exp_${i + 1}`,
              organization: (exp.organization || '').trim(),
              title: (exp.title || '').trim(),
              duration: (exp.duration || '').trim(),
              location: (exp.location || '').trim(),
              technologies: normalizeStringArray(exp.technologies, 20),
              bullets: normalizeStringArray(exp.bullets, 15),
            }))
          : [],
        certifications: Array.isArray(p.certifications)
          ? p.certifications.slice(0, 25).map((c, i) => ({
              id: c.id || `cert_${i + 1}`,
              name: (c.name || '').trim(),
              issuer: (c.issuer || '').trim(),
              year: (c.year || '').trim(),
              credentialUrl: c.credentialUrl ? String(c.credentialUrl).trim() : '',
            }))
          : [],
        achievements: normalizeStringArray(p.achievements, 25),
        rawResumeText: (p.rawResumeText || '').trim().slice(0, 40000),
      }
    : null;

  const completion = computeProfileCompletion(normalizedProfile);
  const rawResumeText = normalizedProfile?.rawResumeText || '';
  const hasResumeText = rawResumeText.length >= 30;

  const missingFields = [...completion.missingSections];
  if (!hasResumeText && !missingFields.includes('Uploaded / Saved Resume Text')) {
    missingFields.push('Uploaded / Saved Resume Text');
  }
  if ((normalizedProfile?.experiences?.length || 0) === 0) {
    missingFields.push('Internship / Work Experience (optional if student)');
  }

  const profileVersion =
    p && typeof (p as { profileVersion?: unknown }).profileVersion === 'number'
      ? Number((p as { profileVersion?: number }).profileVersion)
      : p
        ? 1
        : 0;

  const snapshot: CandidateContextSnapshot = {
    ownerId: params.uid,
    profileVersion,
    retrievedAt,
    source: params.source,
    hasProfile: Boolean(p),
    hasResumeText,
    completenessPercentage: completion.percentage,
    completedSections: completion.completedSections,
    missingFields,
    fullName: normalizedProfile?.fullName || params.fallbackName || '',
    email: normalizedProfile?.email || params.fallbackEmail || '',
    headline: normalizedProfile?.headline || '',
    summary: normalizedProfile?.summary || '',
    githubUrl: normalizedProfile?.githubUrl || '',
    linkedinUrl: normalizedProfile?.linkedinUrl || '',
    targetRoles: normalizedProfile?.targetRoles || [],
    preferredLocations: normalizedProfile?.preferredLocations || [],
    careerInterests: normalizedProfile?.careerInterests || [],
    programmingLanguages: normalizedProfile?.programmingLanguages || [],
    frameworksAndTools: normalizedProfile?.frameworksAndTools || [],
    technicalSkills: normalizedProfile?.technicalSkills || [],
    education: normalizedProfile?.education || [],
    projects: normalizedProfile?.projects || [],
    experiences: normalizedProfile?.experiences || [],
    certifications: normalizedProfile?.certifications || [],
    achievements: normalizedProfile?.achievements || [],
    rawResumeText,
  };

  return deepFreeze(snapshot);
}

export async function retrieveAuthenticatedCandidateContext(
  opts: RetrieveContextOptions
): Promise<CandidateContextSnapshot> {
  // Explicitly enforce UID isolation: ignore any profile whose ownerId mismatches opts.uid
  if (opts.overrideProfileForTest !== undefined) {
    const p = opts.overrideProfileForTest;
    if (p && p.ownerId && p.ownerId !== opts.uid) {
      throw new Error('Forbidden: candidate profile owner mismatch.');
    }
    return buildCandidateContextSnapshot({
      uid: opts.uid,
      profile: p,
      source: 'injected_test_context',
      fallbackEmail: opts.fallbackEmail,
      fallbackName: opts.fallbackName,
    });
  }

  let profile: CandidateProfile | null = null;
  const fetched = await getFirestoreDocRest<CandidateProfile>(
    opts.idToken ?? '',
    `users/${opts.uid}/profiles/main`
  );
  if (fetched) {
    if (fetched.ownerId && fetched.ownerId !== opts.uid) {
      throw new Error('Forbidden: candidate profile owner mismatch.');
    }
    profile = fetched;
  }

  return buildCandidateContextSnapshot({
    uid: opts.uid,
    profile,
    source: profile ? 'firestore_profile' : 'authenticated_account_empty', // temporary db profile source
    fallbackEmail: opts.fallbackEmail,
    fallbackName: opts.fallbackName,
  });
}

export function snapshotToCandidateProfile(snapshot: CandidateContextSnapshot): CandidateProfile {
  return {
    ownerId: snapshot.ownerId,
    fullName: snapshot.fullName,
    email: snapshot.email,
    phone: '',
    location: '',
    headline: snapshot.headline,
    summary: snapshot.summary,
    githubUrl: snapshot.githubUrl,
    linkedinUrl: snapshot.linkedinUrl,
    portfolioUrl: '',
    targetRoles: [...snapshot.targetRoles],
    preferredLocations: [...snapshot.preferredLocations],
    careerInterests: [...snapshot.careerInterests],
    programmingLanguages: [...snapshot.programmingLanguages],
    frameworksAndTools: [...snapshot.frameworksAndTools],
    technicalSkills: [...snapshot.technicalSkills],
    education: snapshot.education.map((e) => ({ ...e })),
    projects: snapshot.projects.map((p) => ({
      ...p,
      technologies: [...p.technologies],
      highlights: [...p.highlights],
    })),
    experiences: snapshot.experiences.map((e) => ({
      ...e,
      technologies: [...e.technologies],
      bullets: [...e.bullets],
    })),
    certifications: snapshot.certifications.map((c) => ({ ...c })),
    achievements: [...snapshot.achievements],
    rawResumeText: snapshot.rawResumeText,
  };
}
