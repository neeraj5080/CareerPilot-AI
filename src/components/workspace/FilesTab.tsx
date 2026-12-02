import React, { useState } from 'react';
import {
  Check,
  Download,
  Eye,
  FileCode2,
  FileText,
  Pencil,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { apiPost, readFileAsBase64 } from '../../lib/apiClient.ts';
import { deleteOwnedDoc, saveCandidateProfile, updateResumeDraft } from '../../lib/firestoreRepo.ts';
import { exportBattlecardToPdf, exportResumeToPdf } from '../../lib/pdfExport.ts';
import {
  deriveWorkspaceFiles,
  type WorkspaceFileItem,
  type WorkspaceFileKind,
} from '../../lib/workspaceHelpers.ts';
import { makeSafeDocId } from '../../lib/validation.ts';
import type {
  AgentRunRecord,
  Battlecard,
  CandidateProfile,
  CompanyResearchReport,
  InterviewSession,
  JobAnalysis,
  ResumeVersion,
  WorkspaceTab,
} from '../../types/career.ts';

interface FilesTabProps {
  profile: CandidateProfile | null;
  resumes: ResumeVersion[];
  researchReports: CompanyResearchReport[];
  jobs: JobAnalysis[];
  interviews: InterviewSession[];
  battlecards: Battlecard[];
  activeRun: AgentRunRecord | null;
  attachedResumeName?: string;
  onAttachResumeToChat: (payload: {
    fileName: string;
    mimeType: string;
    base64Data: string;
    extractedText?: string;
  }) => void;
  onJumpToResult: (subTab: 'overview' | 'research' | 'resume' | 'interview') => void;
}

function kindLabel(kind: WorkspaceFileKind): string {
  switch (kind) {
    case 'uploaded_resume':
      return 'Uploaded Resume';
    case 'candidate_profile':
      return 'Candidate Profile';
    case 'tailored_resume':
      return 'Tailored Resume';
    case 'company_research':
      return 'Company Research';
    case 'job_analysis':
      return 'Job Analysis';
    case 'interview_prep':
      return 'Interview Prep';
    case 'battlecard':
      return 'Battlecard';
  }
}

export function FilesTab({
  profile,
  resumes,
  researchReports,
  jobs,
  interviews,
  battlecards,
  activeRun,
  attachedResumeName,
  onAttachResumeToChat,
  onJumpToResult,
}: FilesTabProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [uploading, setUploading] = useState(false);
  const [previewItem, setPreviewItem] = useState<WorkspaceFileItem | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const files = deriveWorkspaceFiles({
    profile,
    resumes,
    researchReports,
    jobs,
    interviews,
    battlecards,
    activeRun,
    attachedResumeName,
  });

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('File must be smaller than 5 MB.', 'error');
      e.target.value = '';
      return;
    }

    setUploading(true);
    try {
      const base64Data = await readFileAsBase64(file);
      const parsed = await apiPost<{
        data: Partial<CandidateProfile>;
        extractedText: string;
      }>('/api/agents/parse-resume', {
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        base64Data,
      });

      onAttachResumeToChat({
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        base64Data,
        extractedText: parsed.extractedText,
      });

      // If user has no saved profile yet, initialize their profile from parsed resume safely
      if (!profile || !profile.rawResumeText) {
        await saveCandidateProfile(user.uid, {
          ...profile,
          fullName: parsed.data.fullName || profile?.fullName || user.displayName || 'Candidate',
          email: parsed.data.email || profile?.email || user.email || '',
          phone: parsed.data.phone || profile?.phone || '',
          location: parsed.data.location || profile?.location || '',
          headline: parsed.data.headline || profile?.headline || '',
          summary: parsed.data.summary || profile?.summary || '',
          githubUrl: parsed.data.githubUrl || profile?.githubUrl || '',
          linkedinUrl: parsed.data.linkedinUrl || profile?.linkedinUrl || '',
          portfolioUrl: parsed.data.portfolioUrl || profile?.portfolioUrl || '',
          programmingLanguages:
            parsed.data.programmingLanguages?.length
              ? parsed.data.programmingLanguages
              : profile?.programmingLanguages || [],
          frameworksAndTools:
            parsed.data.frameworksAndTools?.length
              ? parsed.data.frameworksAndTools
              : profile?.frameworksAndTools || [],
          technicalSkills:
            parsed.data.technicalSkills?.length
              ? parsed.data.technicalSkills
              : profile?.technicalSkills || [],
          education: (parsed.data.education || profile?.education || []).map((ed) => ({
            ...ed,
            id: ed.id || makeSafeDocId('edu'),
          })),
          projects: (parsed.data.projects || profile?.projects || []).map((pr) => ({
            ...pr,
            id: pr.id || makeSafeDocId('proj'),
          })),
          experiences: (parsed.data.experiences || profile?.experiences || []).map((ex) => ({
            ...ex,
            id: ex.id || makeSafeDocId('exp'),
          })),
          rawResumeText: parsed.extractedText,
        });
        showToast(`Parsed ${file.name} and connected to Candidate Profile.`, 'success');
      } else {
        showToast(`Parsed and attached ${file.name} to current conversation.`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to upload file.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDownload = (item: WorkspaceFileItem) => {
    if (item.kind === 'tailored_resume') {
      const p = item.payload as ResumeVersion;
      exportResumeToPdf(
        {
          ...p,
          id: p.id || item.id,
          ownerId: p.ownerId || user?.uid || '',
          versionNumber: p.versionNumber || 1,
          status: p.status || 'draft',
        },
        profile
      );
      return;
    }

    if (item.kind === 'battlecard') {
      const b = item.payload as Battlecard;
      exportBattlecardToPdf({
        ...b,
        id: b.id || item.id,
        ownerId: b.ownerId || user?.uid || '',
      });
      return;
    }

    const blob = new Blob([JSON.stringify(item.payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${item.title.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRenameSubmit = async (item: WorkspaceFileItem) => {
    if (!user || !item.docId || item.storageCollection !== 'resumes') {
      setRenamingId(null);
      return;
    }
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    try {
      await updateResumeDraft(user.uid, item.docId, { title: trimmed });
      showToast('Document renamed.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Rename failed.', 'error');
    } finally {
      setRenamingId(null);
    }
  };

  const handleDelete = async (item: WorkspaceFileItem) => {
    if (!user || !item.storageCollection || !item.docId) return;
    try {
      await deleteOwnedDoc(user.uid, item.storageCollection, item.docId);
      if (previewItem?.id === item.id) setPreviewItem(null);
      setConfirmDeleteId(null);
      showToast('Document deleted.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete document.', 'error');
    }
  };

  return (
    <div className="p-4 sm:p-5 space-y-4 text-xs min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6]">
            Workspace Files &amp; Documents ({files.length})
          </h3>
          <p className="text-slate-500 dark:text-[#9CA3AF] mt-0.5">
            Resumes, candidate records, company research, interview preps, and battlecards.
          </p>
        </div>

        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white cursor-pointer whitespace-nowrap shrink-0">
          <Upload className="w-3.5 h-3.5" />
          <span>{uploading ? 'Parsing...' : 'Upload Resume'}</span>
          <input
            type="file"
            accept=".pdf,.docx,.doc,.txt,.md"
            disabled={uploading}
            onChange={handleUploadFile}
            className="sr-only"
          />
        </label>
      </div>

      {files.length === 0 ? (
        <div className="py-12 px-4 rounded-xl border border-dashed border-slate-200 dark:border-[#2A2D36] text-center space-y-1.5">
          <FileText className="w-6 h-6 text-slate-400 dark:text-[#9CA3AF] mx-auto" />
          <p className="text-xs font-medium text-slate-700 dark:text-[#F3F4F6]">
            No files in workspace yet
          </p>
          <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF] max-w-sm mx-auto leading-relaxed">
            Uploaded resumes and generated documents will appear here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-[#2A2D36] border border-slate-200 dark:border-[#2A2D36] rounded-xl bg-white dark:bg-[#20232A] overflow-hidden">
          {files.map((item) => {
            const isRenaming = renamingId === item.id;
            const isConfirming = confirmDeleteId === item.id;

            return (
              <div key={item.id} className="p-3.5 space-y-2 hover:bg-slate-50/70 dark:hover:bg-[#181A1F]/60">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <span className="mt-0.5 text-teal-600 dark:text-teal-400 shrink-0">
                      {item.kind === 'battlecard' ? (
                        <ShieldCheck className="w-4 h-4" />
                      ) : item.kind === 'candidate_profile' ? (
                        <FileCode2 className="w-4 h-4" />
                      ) : (
                        <FileText className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleRenameSubmit(item);
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            maxLength={200}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            className="flex-1 min-w-0 px-2 py-1 text-xs bg-white dark:bg-[#111215] border border-teal-600 rounded text-slate-900 dark:text-[#F3F4F6] focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="p-1 text-teal-600 hover:text-teal-500 cursor-pointer"
                            aria-label="Save name"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-[#F3F4F6] cursor-pointer"
                            aria-label="Cancel rename"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <p className="text-xs font-semibold text-slate-900 dark:text-[#F3F4F6] truncate">
                            {item.title}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 dark:text-[#9CA3AF] tabular-nums mt-0.5">
                            {kindLabel(item.kind)} · {item.subtitle} · {item.updatedAtLabel}
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      title="Preview"
                      aria-label={`Preview ${item.title}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-teal-600 dark:text-[#9CA3AF] dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-[#111215] cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(item)}
                      title={item.canExportPdf ? 'Download PDF' : 'Download JSON'}
                      aria-label={`Download ${item.title}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-teal-600 dark:text-[#9CA3AF] dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-[#111215] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    {item.canRename && (
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(item.id);
                          setRenameDraft(item.title);
                        }}
                        title="Rename"
                        aria-label={`Rename ${item.title}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6] hover:bg-slate-100 dark:hover:bg-[#111215] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {item.canDelete && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(isConfirming ? null : item.id)}
                        title="Delete"
                        aria-label={`Delete ${item.title}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-500 dark:text-[#9CA3AF] dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-[#111215] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {isConfirming && (
                  <div className="pt-2 border-t border-slate-200 dark:border-[#2A2D36] flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-rose-600 dark:text-rose-400 font-medium">
                      Permanently delete this document?
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        className="px-2.5 py-1 rounded bg-rose-600 text-white font-semibold hover:bg-rose-500 cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1 rounded border border-slate-200 dark:border-[#2A2D36] text-slate-600 dark:text-[#9CA3AF] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Clean Preview Panel */}
      {previewItem && (
        <div className="rounded-xl border border-teal-600/50 bg-white dark:bg-[#20232A] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-[#2A2D36] pb-3">
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-wider text-teal-700 dark:text-teal-400 font-semibold">
                {kindLabel(previewItem.kind)} Preview
              </p>
              <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F3F4F6] truncate mt-0.5">
                {previewItem.title}
              </h4>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {(previewItem.kind === 'tailored_resume' ||
                previewItem.kind === 'company_research' ||
                previewItem.kind === 'interview_prep' ||
                previewItem.kind === 'battlecard') && (
                <button
                  type="button"
                  onClick={() => {
                    if (previewItem.kind === 'tailored_resume') onJumpToResult('resume');
                    else if (previewItem.kind === 'company_research') onJumpToResult('research');
                    else onJumpToResult('interview');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-teal-600 text-white text-[11px] font-semibold hover:bg-teal-500 cursor-pointer whitespace-nowrap"
                >
                  Open in Results
                </button>
              )}
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-[#F3F4F6] cursor-pointer"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <pre className="max-h-64 overflow-y-auto workspace-scroll text-[11px] font-mono text-slate-700 dark:text-[#D1D5DB] whitespace-pre-wrap break-words bg-slate-50 dark:bg-[#181A1F] p-3 rounded-lg border border-slate-200 dark:border-[#2A2D36]">
            {JSON.stringify(previewItem.payload, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
