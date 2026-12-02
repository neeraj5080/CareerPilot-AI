import React, { useEffect, useState } from 'react';
import { Check, Github, Plus, Save, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { AgentExecutionPanel } from '../components/AgentExecutionPanel.tsx';
import { useAgentExecution } from '../lib/agentExecution.ts';
import { apiPost, readFileAsBase64 } from '../lib/apiClient.ts';
import { saveCandidateProfile } from '../lib/firestoreRepo.ts';
import { makeSafeDocId } from '../lib/validation.ts';
import type { CandidateProfile, ProjectEntry } from '../types/career.ts';

interface GithubEvidence {
  username: string;
  profileUrl: string;
  publicReposCount: number;
  detectedLanguages: string[];
  repositories: Array<{
    name: string;
    description: string;
    language: string;
    stars: number;
    updatedAt: string;
    url: string;
  }>;
  retrievedAt: string;
}

const emptyProfile = (uid: string, email: string, fullName = ''): CandidateProfile => ({
  ownerId: uid,
  fullName,
  email,
  phone: '',
  location: '',
  headline: '',
  summary: '',
  githubUrl: '',
  linkedinUrl: '',
  portfolioUrl: '',
  targetRoles: [],
  preferredLocations: [],
  careerInterests: [],
  programmingLanguages: [],
  frameworksAndTools: [],
  technicalSkills: [],
  education: [],
  projects: [],
  experiences: [],
  certifications: [],
  achievements: [],
  rawResumeText: '',
});

export function ProfilePage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { profile } = useWorkspace();
  const { execution, isRunning: parsingResume, runWorkflow, retry, dismiss } = useAgentExecution();

  const [form, setForm] = useState<CandidateProfile>(() =>
    emptyProfile(user?.uid || '', user?.email || '', user?.displayName || '')
  );
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Resume upload + review state
  const [pasteResumeText, setPasteResumeText] = useState('');
  const [extractedPreview, setExtractedPreview] = useState<Partial<CandidateProfile> | null>(null);

  // GitHub evidence
  const [githubLoading, setGithubLoading] = useState(false);
  const [githubEvidence, setGithubEvidence] = useState<GithubEvidence | null>(null);

  useEffect(() => {
    if (profile) {
      setForm(profile);
    } else if (user) {
      setForm(emptyProfile(user.uid, user.email || '', user.displayName || ''));
    }
  }, [profile, user]);

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!user) return;
    if (!form.fullName.trim()) {
      setError('Full name is required before saving your profile.');
      return;
    }
    setSaving(true);
    setError(null);
    setSaveMessage(null);
    try {
      await saveCandidateProfile(user.uid, form);
      setSaveMessage('Candidate profile saved.');
      showToast('Candidate profile saved.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save profile.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const base64Data = await readFileAsBase64(file);
      const res = await runWorkflow<{ data: Partial<CandidateProfile>; extractedText: string }>({
        workflowName: 'Resume Parser Agent',
        inputSummary: `File: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`,
        endpoint: '/api/agents/parse-resume',
        body: {
          fileName: file.name,
          mimeType: file.type,
          base64Data,
        },
        initialSteps: [
          { id: 'read_doc', label: `Read uploaded file (${file.name})` },
          { id: 'isolate', label: 'Isolate & sanitize resume document' },
          { id: 'extract', label: 'Extract structured profile fields via AI' },
        ],
      });
      setExtractedPreview({ ...res.data, rawResumeText: res.extractedText });
      showToast('Resume extracted. Review fields below before saving.', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to parse uploaded resume.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleParsePastedResume = async () => {
    if (pasteResumeText.trim().length < 30) {
      setError('Please paste at least 30 characters of resume text.');
      return;
    }
    setError(null);
    try {
      const res = await runWorkflow<{ data: Partial<CandidateProfile>; extractedText: string }>({
        workflowName: 'Resume Parser Agent',
        inputSummary: `Pasted resume (${pasteResumeText.trim().length} characters)`,
        endpoint: '/api/agents/parse-resume',
        body: { rawText: pasteResumeText.trim() },
        initialSteps: [
          { id: 'isolate', label: 'Isolate & sanitize resume document' },
          { id: 'extract', label: 'Extract structured profile fields via AI' },
        ],
      });
      setExtractedPreview({ ...res.data, rawResumeText: res.extractedText });
      showToast('Resume text extracted. Review fields below before saving.', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to extract resume text.';
      setError(msg);
      showToast(msg, 'error');
    }
  };

  const applyExtractedReview = () => {
    if (!extractedPreview) return;
    setForm((prev) => ({
      ...prev,
      fullName: extractedPreview.fullName || prev.fullName,
      email: extractedPreview.email || prev.email,
      phone: extractedPreview.phone || prev.phone,
      location: extractedPreview.location || prev.location,
      headline: extractedPreview.headline || prev.headline,
      summary: extractedPreview.summary || prev.summary,
      githubUrl: extractedPreview.githubUrl || prev.githubUrl,
      linkedinUrl: extractedPreview.linkedinUrl || prev.linkedinUrl,
      portfolioUrl: extractedPreview.portfolioUrl || prev.portfolioUrl,
      programmingLanguages: extractedPreview.programmingLanguages?.length
        ? extractedPreview.programmingLanguages
        : prev.programmingLanguages,
      frameworksAndTools: extractedPreview.frameworksAndTools?.length
        ? extractedPreview.frameworksAndTools
        : prev.frameworksAndTools,
      technicalSkills: extractedPreview.technicalSkills?.length
        ? extractedPreview.technicalSkills
        : prev.technicalSkills,
      education: (extractedPreview.education || []).map((ed) => ({
        ...ed,
        id: ed.id || makeSafeDocId('edu'),
      })),
      projects: (extractedPreview.projects || []).map((pr) => ({
        ...pr,
        id: pr.id || makeSafeDocId('proj'),
      })),
      experiences: (extractedPreview.experiences || []).map((ex) => ({
        ...ex,
        id: ex.id || makeSafeDocId('exp'),
      })),
      certifications: (extractedPreview.certifications || []).map((c) => ({
        ...c,
        id: c.id || makeSafeDocId('cert'),
      })),
      achievements: extractedPreview.achievements || prev.achievements,
      rawResumeText: extractedPreview.rawResumeText || prev.rawResumeText,
    }));
    setExtractedPreview(null);
    setSaveMessage('Extracted resume fields applied to the editor. Review and click Save Profile to persist.');
  };

  const handleInspectGithub = async () => {
    if (!form.githubUrl.trim()) {
      setError('Enter your GitHub URL or username first.');
      return;
    }
    setGithubLoading(true);
    setError(null);
    try {
      const res = await apiPost<{ evidence: GithubEvidence }>('/api/integrations/github', {
        githubInput: form.githubUrl.trim(),
      });
      setGithubEvidence(res.evidence);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'GitHub lookup failed.');
    } finally {
      setGithubLoading(false);
    }
  };

  const importRepoAsProject = (repo: GithubEvidence['repositories'][number]) => {
    const exists = form.projects.some((p) => p.name.toLowerCase() === repo.name.toLowerCase());
    if (exists) return;
    const newProj: ProjectEntry = {
      id: makeSafeDocId('proj'),
      name: repo.name,
      role: 'Developer',
      technologies: repo.language && repo.language !== 'Unknown' ? [repo.language] : [],
      description: repo.description || `Public GitHub repository (${repo.url})`,
      highlights: [`Verified public GitHub repository with ${repo.stars} stars.`],
      repoUrl: repo.url,
    };
    setForm((prev) => ({ ...prev, projects: [...prev.projects, newProj] }));
  };

  return (
    <div className="space-y-6">

      {/* Top Action Strip */}
      <div className="bg-white dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F3F4F6]">
            Import from Resume Document
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#9CA3AF] mt-0.5">
            Supports PDF, DOCX, TXT, or Markdown (max 5 MB). Extracted fields appear for review before saving.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-600 text-white rounded-lg hover:bg-teal-500 cursor-pointer whitespace-nowrap shrink-0">
            <Upload className="w-3.5 h-3.5" />
            <span>{parsingResume ? 'Extracting...' : 'Upload Resume'}</span>
            <input
              type="file"
              accept=".pdf,.docx,.txt,.md"
              onChange={handleFileUpload}
              disabled={parsingResume}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      <AgentExecutionPanel execution={execution} onRetry={retry} onDismiss={dismiss} />

      {/* Paste Resume Fallback */}
      <details className="bg-white dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-xl p-5">
        <summary className="text-xs font-semibold text-slate-700 dark:text-[#D1D5DB] cursor-pointer">
          Or paste plain resume text for extraction
        </summary>
        <div className="mt-3 space-y-3">
          <textarea
            rows={4}
            value={pasteResumeText}
            onChange={(e) => setPasteResumeText(e.target.value)}
            placeholder="Paste your resume text here..."
            className="w-full p-3 text-sm bg-white dark:bg-[#20232A] text-slate-900 dark:text-[#F3F4F6] border border-slate-200 dark:border-[#2A2D36] rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
          <button
            type="button"
            disabled={parsingResume}
            onClick={handleParsePastedResume}
            className="px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-[#20232A] dark:border dark:border-[#2A2D36] text-white rounded-lg hover:bg-slate-800 dark:hover:bg-[#2A2D36] cursor-pointer whitespace-nowrap shrink-0"
          >
            {parsingResume ? 'Extracting...' : 'Extract Profile Fields'}
          </button>
        </div>
      </details>

      {/* Review Extracted Resume Data Modal / Card */}
      {extractedPreview && (
        <div className="bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/50 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F3F4F6]">
                Review Extracted Resume Data
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#9CA3AF] mt-0.5">
                Verify extracted details before merging into your profile editor. Nothing is invented.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={applyExtractedReview}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-teal-600 text-white rounded-lg hover:bg-teal-500 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                Apply to Editor
              </button>
              <button
                type="button"
                onClick={() => setExtractedPreview(null)}
                className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-[#F3F4F6] cursor-pointer whitespace-nowrap shrink-0"
              >
                Discard
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 text-xs bg-white dark:bg-[#181A1F] border border-teal-100 dark:border-teal-900/50 rounded-lg p-4">
            <div>
              <p className="font-semibold text-slate-700 dark:text-[#D1D5DB]">Identity &amp; Summary</p>
              <p className="mt-1 text-slate-600 dark:text-[#9CA3AF]">Name: {extractedPreview.fullName || 'Not found'}</p>
              <p className="text-slate-600 dark:text-[#9CA3AF]">Email: {extractedPreview.email || 'Not found'}</p>
              <p className="text-slate-600 dark:text-[#9CA3AF]">Education entries: {extractedPreview.education?.length || 0}</p>
              <p className="text-slate-600 dark:text-[#9CA3AF]">Projects extracted: {extractedPreview.projects?.length || 0}</p>
            </div>
            <div>
              <p className="font-semibold text-slate-700 dark:text-[#D1D5DB]">Detected Skills</p>
              <p className="mt-1 text-slate-600 dark:text-[#9CA3AF]">
                Languages: {extractedPreview.programmingLanguages?.join(', ') || 'None'}
              </p>
              <p className="text-slate-600 dark:text-[#9CA3AF]">
                Frameworks/Tools: {extractedPreview.frameworksAndTools?.join(', ') || 'None'}
              </p>
              <p className="text-slate-600 dark:text-[#9CA3AF]">
                Experiences: {extractedPreview.experiences?.length || 0}
              </p>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {saveMessage && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-lg text-xs text-emerald-800 dark:text-emerald-300">
          {saveMessage}
        </div>
      )}

      {/* Main Profile Form */}
      <form onSubmit={handleSave} className="space-y-6">
        {/* Identity & Links */}
        <section className="bg-white dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-xl p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F3F4F6]">
            Personal &amp; Career Identity
          </h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <FieldInput
              label="Full Name *"
              value={form.fullName}
              onChange={(v) => setForm({ ...form, fullName: v })}
              required
            />
            <FieldInput
              label="Email"
              type="email"
              value={form.email}
              onChange={(v) => setForm({ ...form, email: v })}
            />
            <FieldInput
              label="Phone"
              value={form.phone}
              onChange={(v) => setForm({ ...form, phone: v })}
            />
            <FieldInput
              label="Location"
              value={form.location}
              onChange={(v) => setForm({ ...form, location: v })}
            />
          </div>

          <FieldInput
            label="Headline"
            placeholder="e.g. B.Tech Computer Science Student · Backend Systems"
            value={form.headline}
            onChange={(v) => setForm({ ...form, headline: v })}
          />

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-[#D1D5DB] mb-1">
              Professional Summary
            </label>
            <textarea
              rows={3}
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              className="w-full p-2.5 text-sm bg-white dark:bg-[#20232A] text-slate-900 dark:text-[#F3F4F6] border border-slate-200 dark:border-[#2A2D36] rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="grid sm:grid-cols-3 gap-4 items-end">
            <FieldInput
              label="GitHub URL or Username"
              placeholder="https://github.com/username"
              value={form.githubUrl}
              onChange={(v) => setForm({ ...form, githubUrl: v })}
            />
            <FieldInput
              label="LinkedIn URL"
              placeholder="https://linkedin.com/in/..."
              value={form.linkedinUrl}
              onChange={(v) => setForm({ ...form, linkedinUrl: v })}
            />
            <button
              type="button"
              disabled={githubLoading}
              onClick={handleInspectGithub}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-slate-900 dark:bg-[#20232A] dark:border dark:border-[#2A2D36] text-white rounded-lg hover:bg-slate-800 dark:hover:bg-[#2A2D36] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Github className="w-4 h-4" />
              {githubLoading ? 'Fetching Repos...' : 'Verify GitHub Evidence'}
            </button>
          </div>

          {githubEvidence && (
            <div className="mt-3 p-4 bg-slate-50 dark:bg-[#20232A] border border-slate-200 dark:border-[#2A2D36] rounded-lg space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-[#F3F4F6]">
                  GitHub: @{githubEvidence.username} ({githubEvidence.publicReposCount} public repos)
                </span>
                <span className="text-slate-500 dark:text-[#9CA3AF]">
                  Languages: {githubEvidence.detectedLanguages.join(', ') || 'None detected'}
                </span>
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                {githubEvidence.repositories.slice(0, 6).map((repo) => (
                  <div key={repo.name} className="p-2.5 bg-white dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-lg flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-[#F3F4F6] truncate">{repo.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF] truncate">
                        {repo.language} · ★ {repo.stars}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => importRepoAsProject(repo)}
                      className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline shrink-0 cursor-pointer"
                    >
                      + Add Project
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Career Preferences & Skills */}
        <section className="bg-white dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-xl p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F3F4F6]">
            Skills &amp; Career Targets (comma-separated)
          </h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <CsvField
              label="Target Roles"
              placeholder="Backend Developer Intern, SWE Intern"
              values={form.targetRoles}
              onChange={(arr) => setForm({ ...form, targetRoles: arr })}
            />
            <CsvField
              label="Preferred Locations"
              placeholder="Bengaluru, Remote"
              values={form.preferredLocations}
              onChange={(arr) => setForm({ ...form, preferredLocations: arr })}
            />
            <CsvField
              label="Career Interests"
              placeholder="Distributed Systems, APIs"
              values={form.careerInterests}
              onChange={(arr) => setForm({ ...form, careerInterests: arr })}
            />
            <CsvField
              label="Programming Languages"
              placeholder="Java, Python, TypeScript, SQL"
              values={form.programmingLanguages}
              onChange={(arr) => setForm({ ...form, programmingLanguages: arr })}
            />
            <CsvField
              label="Frameworks & Tools"
              placeholder="Spring Boot, PostgreSQL, Git, Docker"
              values={form.frameworksAndTools}
              onChange={(arr) => setForm({ ...form, frameworksAndTools: arr })}
            />
            <CsvField
              label="Technical Concepts & Skills"
              placeholder="REST APIs, Unit Testing, System Design"
              values={form.technicalSkills}
              onChange={(arr) => setForm({ ...form, technicalSkills: arr })}
            />
          </div>
        </section>

        {/* Education */}
        <section className="bg-white dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F3F4F6]">Education</h3>
            <button
              type="button"
              onClick={() =>
                setForm({
                  ...form,
                  education: [
                    ...form.education,
                    { id: makeSafeDocId('edu'), institution: '', degree: '', branch: '', graduationYear: '', gpa: '' },
                  ],
                })
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Education
            </button>
          </div>
          {form.education.map((edu, idx) => (
            <div key={edu.id} className="p-4 border border-slate-200 dark:border-[#2A2D36] rounded-lg space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-xs font-semibold text-slate-600 dark:text-[#9CA3AF]">Entry #{idx + 1}</span>
                <button
                  type="button"
                  onClick={() =>
                    setForm({ ...form, education: form.education.filter((e) => e.id !== edu.id) })
                  }
                  className="text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <FieldInput
                  label="University / Institution"
                  value={edu.institution}
                  onChange={(v) => updateItem(form.education, edu.id, { institution: v }, (education) => setForm({ ...form, education }))}
                />
                <FieldInput
                  label="Degree"
                  value={edu.degree}
                  onChange={(v) => updateItem(form.education, edu.id, { degree: v }, (education) => setForm({ ...form, education }))}
                />
                <FieldInput
                  label="Branch / Major"
                  value={edu.branch}
                  onChange={(v) => updateItem(form.education, edu.id, { branch: v }, (education) => setForm({ ...form, education }))}
                />
                <div className="grid grid-cols-2 gap-3">
                  <FieldInput
                    label="Graduation Year"
                    value={edu.graduationYear}
                    onChange={(v) => updateItem(form.education, edu.id, { graduationYear: v }, (education) => setForm({ ...form, education }))}
                  />
                  <FieldInput
                    label="GPA (Optional)"
                    value={edu.gpa || ''}
                    onChange={(v) => updateItem(form.education, edu.id, { gpa: v }, (education) => setForm({ ...form, education }))}
                  />
                </div>
              </div>
            </div>
          ))}
        </section>

        {/* Projects */}
        <section className="bg-white dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F3F4F6]">Projects Evidence</h3>
              <p className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                Projects prove practical use of skills during Job Analysis, Resume Tailoring, and Interview preparation.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setForm({
                  ...form,
                  projects: [
                    ...form.projects,
                    { id: makeSafeDocId('proj'), name: '', role: '', technologies: [], description: '', highlights: [] },
                  ],
                })
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Project
            </button>
          </div>
          {form.projects.map((proj, idx) => (
            <div key={proj.id} className="p-4 border border-slate-200 dark:border-[#2A2D36] rounded-lg space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-xs font-semibold text-slate-600 dark:text-[#9CA3AF]">Project #{idx + 1}</span>
                <button
                  type="button"
                  onClick={() =>
                    setForm({ ...form, projects: form.projects.filter((p) => p.id !== proj.id) })
                  }
                  className="text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <FieldInput
                  label="Project Name"
                  value={proj.name}
                  onChange={(v) => updateItem(form.projects, proj.id, { name: v }, (projects) => setForm({ ...form, projects }))}
                />
                <CsvField
                  label="Technologies Used"
                  values={proj.technologies}
                  onChange={(arr) => updateItem(form.projects, proj.id, { technologies: arr }, (projects) => setForm({ ...form, projects }))}
                />
              </div>
              <FieldInput
                label="Description"
                value={proj.description}
                onChange={(v) => updateItem(form.projects, proj.id, { description: v }, (projects) => setForm({ ...form, projects }))}
              />
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#D1D5DB] mb-1">
                  Key Highlights (one per line)
                </label>
                <textarea
                  rows={2}
                  value={(proj.highlights || []).join('\n')}
                  onChange={(e) =>
                    updateItem(
                      form.projects,
                      proj.id,
                      { highlights: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) },
                      (projects) => setForm({ ...form, projects })
                    )
                  }
                  className="w-full p-2.5 text-sm bg-white dark:bg-[#20232A] text-slate-900 dark:text-[#F3F4F6] border border-slate-200 dark:border-[#2A2D36] rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>
          ))}
        </section>

        {/* Internships / Experience */}
        <section className="bg-white dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F3F4F6]">
              Internship &amp; Work Experience
            </h3>
            <button
              type="button"
              onClick={() =>
                setForm({
                  ...form,
                  experiences: [
                    ...form.experiences,
                    { id: makeSafeDocId('exp'), organization: '', title: '', duration: '', technologies: [], bullets: [] },
                  ],
                })
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Experience
            </button>
          </div>
          {form.experiences.map((exp, idx) => (
            <div key={exp.id} className="p-4 border border-slate-200 dark:border-[#2A2D36] rounded-lg space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-xs font-semibold text-slate-600 dark:text-[#9CA3AF]">Experience #{idx + 1}</span>
                <button
                  type="button"
                  onClick={() =>
                    setForm({ ...form, experiences: form.experiences.filter((x) => x.id !== exp.id) })
                  }
                  className="text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <FieldInput
                  label="Organization"
                  value={exp.organization}
                  onChange={(v) => updateItem(form.experiences, exp.id, { organization: v }, (experiences) => setForm({ ...form, experiences }))}
                />
                <FieldInput
                  label="Role Title"
                  value={exp.title}
                  onChange={(v) => updateItem(form.experiences, exp.id, { title: v }, (experiences) => setForm({ ...form, experiences }))}
                />
                <FieldInput
                  label="Duration"
                  value={exp.duration}
                  onChange={(v) => updateItem(form.experiences, exp.id, { duration: v }, (experiences) => setForm({ ...form, experiences }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#D1D5DB] mb-1">
                  Experience Bullets (one per line)
                </label>
                <textarea
                  rows={2}
                  value={(exp.bullets || []).join('\n')}
                  onChange={(e) =>
                    updateItem(
                      form.experiences,
                      exp.id,
                      { bullets: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) },
                      (experiences) => setForm({ ...form, experiences })
                    )
                  }
                  className="w-full p-2.5 text-sm bg-white dark:bg-[#20232A] text-slate-900 dark:text-[#F3F4F6] border border-slate-200 dark:border-[#2A2D36] rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>
          ))}
        </section>

        {/* Certifications & Achievements */}
        <section className="bg-white dark:bg-[#181A1F] border border-slate-200 dark:border-[#2A2D36] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F3F4F6]">
              Certifications &amp; Achievements
            </h3>
            <button
              type="button"
              onClick={() =>
                setForm({
                  ...form,
                  certifications: [
                    ...form.certifications,
                    { id: makeSafeDocId('cert'), name: '', issuer: '', year: '' },
                  ],
                })
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Certification
            </button>
          </div>
          {form.certifications.map((cert) => (
            <div key={cert.id} className="grid sm:grid-cols-4 gap-3 items-end">
              <FieldInput
                label="Certification Name"
                value={cert.name}
                onChange={(v) => updateItem(form.certifications, cert.id, { name: v }, (certifications) => setForm({ ...form, certifications }))}
              />
              <FieldInput
                label="Issuer"
                value={cert.issuer}
                onChange={(v) => updateItem(form.certifications, cert.id, { issuer: v }, (certifications) => setForm({ ...form, certifications }))}
              />
              <FieldInput
                label="Year"
                value={cert.year}
                onChange={(v) => updateItem(form.certifications, cert.id, { year: v }, (certifications) => setForm({ ...form, certifications }))}
              />
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    certifications: form.certifications.filter((c) => c.id !== cert.id),
                  })
                }
                className="px-3 py-2 text-xs text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/50 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
              >
                Remove
              </button>
            </div>
          ))}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-[#D1D5DB] mb-1">
              Achievements &amp; Awards (one per line)
            </label>
            <textarea
              rows={2}
              value={(form.achievements || []).join('\n')}
              onChange={(e) =>
                setForm({
                  ...form,
                  achievements: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean),
                })
              }
              className="w-full p-2.5 text-sm bg-white dark:bg-[#20232A] text-slate-900 dark:text-[#F3F4F6] border border-slate-200 dark:border-[#2A2D36] rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold bg-teal-600 text-white rounded-lg hover:bg-teal-500 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving Profile...' : 'Save Candidate Profile'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

function updateItem<T extends { id: string }>(
  list: T[],
  id: string,
  patch: Partial<T>,
  setter: (next: T[]) => void
) {
  setter(list.map((item) => (item.id === id ? { ...item, ...patch } : item)));
}

function FieldInput({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  required,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  type?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-700 dark:text-[#D1D5DB] mb-1">{label}</label>
      <input
        type={type}
        value={value}
        required={required}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#20232A] text-slate-900 dark:text-[#F3F4F6] border border-slate-200 dark:border-[#2A2D36] rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
      />
    </div>
  );
}

function CsvField({
  label,
  values,
  onChange,
  placeholder,
}: {
  label: string;
  values: string[];
  onChange: (arr: string[]) => void;
  placeholder?: string;
}) {
  const [text, setText] = useState((values || []).join(', '));

  useEffect(() => {
    setText((values || []).join(', '));
  }, [values]);

  return (
    <div>
      <label className="block text-xs font-medium text-slate-700 dark:text-[#D1D5DB] mb-1">{label}</label>
      <input
        type="text"
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          onChange(
            e.target.value
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          );
        }}
        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#20232A] text-slate-900 dark:text-[#F3F4F6] border border-slate-200 dark:border-[#2A2D36] rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
      />
    </div>
  );
}
