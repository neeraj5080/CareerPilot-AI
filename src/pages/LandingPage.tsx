import { ArrowRight, CheckCircle2, FileText, Globe, MessageSquare, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';

export function LandingPage({ navigate }: { navigate: (path: string) => void }) {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Bar */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            NextRole AI
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#workflow" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#agents" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              AI Agents
            </a>
            <a href="#guardrails" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Accuracy Rules
            </a>
            <a
              href="/workspace"
              onClick={(e) => {
                e.preventDefault();
                navigate('/workspace');
              }}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Workspace
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => navigate('/workspace')}
              className="px-4 py-2 text-sm font-medium bg-[#0F172A] text-white rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Workspace
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="bg-[#0B1220] text-white">
        <div className="max-w-6xl mx-auto px-6 py-16 lg:py-20 grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-blue-300 tracking-wide mb-3">
              Your Intelligent AI Career Preparation Platform
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight leading-[1.1] text-balance">
              Prepare for roles with evidence, not guesswork.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
              NextRole AI connects your candidate profile, project history, target job descriptions,
              sourced company research, factual resume tailoring, and rubric-based interview coaching
              in one unified workspace.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => navigate('/workspace')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold bg-teal-600 text-white rounded-lg hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Open Career Workspace</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#workflow"
                className="px-4 py-3 text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Inspect workflow
              </a>
            </div>
            <div className="mt-8 pt-6 border-t border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
              <span>Grounded Google Search Citations</span>
              <span aria-hidden="true">·</span>
              <span>Zero-Fabrication Resume Guardrails</span>
              <span aria-hidden="true">·</span>
              <span>PDF Resume &amp; Battlecard Export</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[280px] rounded-xl overflow-hidden border border-slate-800 bg-slate-900">
              <img
                src="/src/assets/images/hero_career_workspace_1796144006859.jpg"
                alt="Software engineer workstation preparing technical architecture and career materials"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Connected Workflow */}
      <section id="workflow" className="max-w-6xl mx-auto px-6 py-16 lg:py-20">
        <div className="max-w-2xl">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
            One shared candidate profile across six coordinated modules
          </h2>
          <p className="mt-3 text-slate-600 leading-relaxed">
            Every analysis reads from your verified profile and project evidence so recommendations remain consistent from job discovery through interview day.
          </p>
        </div>

        <div className="mt-10 grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[
            {
              num: '01.',
              title: 'Candidate Profile & Resume Extraction',
              desc: 'Upload PDF, DOCX, or TXT resumes, verify extracted education and projects, and cross-check public GitHub repositories.',
            },
            {
              num: '02.',
              title: 'Job Description Analyzer',
              desc: 'Parse pasted postings, documents, or job URLs into mandatory skills, preferred skills, responsibilities, and education requirements.',
            },
            {
              num: '03.',
              title: 'Sourced Hiring Research',
              desc: 'Company research is marked unavailable in NVIDIA-only mode rather than generated without verified sources.',
            },
            {
              num: '04.',
              title: 'Factual Resume Tailoring',
              desc: 'Compare original vs. proposed edits side-by-side, enforce strict anti-fabrication checks, approve drafts, and export PDF.',
            },
            {
              num: '05.',
              title: 'Interview Coach & Battlecards',
              desc: 'Practice Technical, HR, Project, Company, and STAR questions with rubric feedback, then export an interview-day PDF battlecard.',
            },
            {
              num: '06.',
              title: 'Grounded AI Career Mentor',
              desc: 'Receive prioritized guidance backed by your stored profile, analyzed postings, and practice progress—with one-click prep tasks.',
            },
          ].map((step) => (
            <div
              key={step.num}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
            >
              <div>
                <p className="font-mono text-xs font-semibold text-blue-700 tabular-nums">{step.num}</p>
                <h3 className="mt-2 font-display text-lg font-semibold text-slate-900">{step.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{step.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Guardrails & Visual Proof */}
      <section id="guardrails" className="bg-slate-50 border-y border-slate-200">
        <div className="max-w-6xl mx-auto px-6 py-16 lg:py-20 grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-5">
            <div className="h-full min-h-[260px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
              <img
                src="/src/assets/images/interview_prep_desk_1796144009126.jpg"
                alt="Structured career preparation documents, technical architecture diagrams, and notebook"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div id="agents" className="lg:col-span-7 flex flex-col justify-center">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Built for factual accuracy, not generic chatbot answers
            </h2>
            <p className="mt-3 text-slate-600 leading-relaxed">
              Every specialized AI workflow validates inputs, distinguishes observed facts from recommendations, and keeps you in control of final outputs.
            </p>

            <div className="mt-6 space-y-4">
              {[
                {
                  icon: ShieldCheck,
                  title: 'Strict Resume Integrity',
                  body: 'Never fabricates employment, dates, metrics, or unused technologies. Missing skills are flagged for preparation rather than disguised as experience.',
                },
                {
                  icon: Globe,
                  title: 'Citation-Backed Company Intelligence',
                  body: 'Company reports preserve web search source URLs and retrieval timestamps, separating verifiable facts from preparation analysis.',
                },
                {
                  icon: MessageSquare,
                  title: 'Project-Grounded Requirement Comparison',
                  body: 'Job analyses compare mandatory and preferred requirements directly against your documented projects and experience.',
                },
                {
                  icon: FileText,
                  title: 'Transparent Interview Evaluation',
                  body: 'Practice answers receive a 1–5 criteria breakdown across technical correctness, clarity, relevance, structure, and completeness.',
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="flex items-start gap-3">
                    <Icon className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                      <p className="text-sm text-slate-600 mt-0.5">{item.body}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="max-w-6xl mx-auto px-6 py-16 text-center">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
          Ready to organize your next internship or engineering role?
        </h2>
        <p className="mt-2 text-slate-600 max-w-xl mx-auto">
          Build your career preparation workspace - your profile, job analyses, resumes, and interview prep, kept in a private local workspace.
        </p>
        <div className="mt-6 flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => navigate('/workspace')}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[#0F172A] text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Open Career Workspace</span>
          </button>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="mt-auto border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>NextRole AI · Career Preparation Platform</span>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => navigate('/workspace')} className="hover:text-slate-900 cursor-pointer">
              Open Workspace
            </button>
            <span aria-hidden="true">·</span>
            <button type="button" onClick={() => navigate('/workspace')} className="hover:text-slate-900 cursor-pointer">
              Create Workspace
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
