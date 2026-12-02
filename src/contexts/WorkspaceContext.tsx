import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext.tsx';
import { subscribeWorkspaceSnapshot } from '../lib/firestoreRepo.ts';
import type {
  AgentRunRecord,
  AgentThread,
  Battlecard,
  CandidateProfile,
  CompanyResearchReport,
  InterviewSession,
  JobAnalysis,
  MentorThread,
  PreparationTask,
  ResumeVersion,
} from '../types/career.ts';

interface WorkspaceContextValue {
  profile: CandidateProfile | null;
  jobs: JobAnalysis[];
  researchReports: CompanyResearchReport[];
  resumes: ResumeVersion[];
  interviews: InterviewSession[];
  battlecards: Battlecard[];
  mentorThreads: MentorThread[];
  tasks: PreparationTask[];
  agentRuns: AgentRunRecord[];
  agentThreads: AgentThread[];
  loadingData: boolean;
  dataError: string | null;
  retrySync: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [jobs, setJobs] = useState<JobAnalysis[]>([]);
  const [researchReports, setResearchReports] = useState<CompanyResearchReport[]>([]);
  const [resumes, setResumes] = useState<ResumeVersion[]>([]);
  const [interviews, setInterviews] = useState<InterviewSession[]>([]);
  const [battlecards, setBattlecards] = useState<Battlecard[]>([]);
  const [mentorThreads, setMentorThreads] = useState<MentorThread[]>([]);
  const [tasks, setTasks] = useState<PreparationTask[]>([]);
  const [agentRuns, setAgentRuns] = useState<AgentRunRecord[]>([]);
  const [agentThreads, setAgentThreads] = useState<AgentThread[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [syncVersion, setSyncVersion] = useState(0);

  const resetAllCollections = useCallback(() => {
    setProfile(null);
    setJobs([]);
    setResearchReports([]);
    setResumes([]);
    setInterviews([]);
    setBattlecards([]);
    setMentorThreads([]);
    setTasks([]);
    setAgentRuns([]);
    setAgentThreads([]);
  }, []);

  useEffect(() => {
    resetAllCollections();

    if (!user) {
      setLoadingData(false);
      setDataError(null);
      return;
    }

    setLoadingData(true);
    setDataError(null);
    let settled = false;

    const handleSubError = (msg: string) => {
      setDataError(msg || 'Unable to synchronize workspace data.');
      setLoadingData(false);
    };

    const unsubscribe = subscribeWorkspaceSnapshot(
      user.uid,
      (snapshot) => {
        setProfile(snapshot.profile);
        setJobs(snapshot.jobs);
        setResearchReports(snapshot.researchReports);
        setResumes(snapshot.resumes);
        setInterviews(snapshot.interviews);
        setBattlecards(snapshot.battlecards);
        setMentorThreads(snapshot.mentorThreads);
        setTasks(snapshot.tasks);
        setAgentRuns(snapshot.agentRuns);
        setAgentThreads(snapshot.agentThreads);
        setDataError(null);
        if (!settled) {
          settled = true;
          setLoadingData(false);
        }
      },
      handleSubError
    );

    return () => {
      unsubscribe();
    };
  }, [user?.uid, syncVersion, resetAllCollections]);

  const retrySync = () => {
    setSyncVersion((v) => v + 1);
  };

  return (
    <WorkspaceContext.Provider
      value={{
        profile,
        jobs,
        researchReports,
        resumes,
        interviews,
        battlecards,
        mentorThreads,
        tasks,
        agentRuns,
        agentThreads,
        loadingData,
        dataError,
        retrySync,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
