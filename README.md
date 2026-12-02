# NextRole AI — Intelligent AI Career Preparation Platform

NextRole AI connects a candidate's verified profile and project evidence with job description analysis, evidence-based skill gap diagnostics, factual resume tailoring, rubric-based interview coaching, interview-day battlecards, and a context-aware career mentor. NVIDIA-only mode does not provide live company web research; that section is explicitly skipped rather than generated without sources.

## Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite, jsPDF (client-side PDF export for tailored resumes and battlecards).
- **Backend**: Node.js + Express (`server.ts`) with rate limiting, SSRF validation, local document extraction (`mammoth` for DOCX, `pdf-parse` for text-based PDF), NVIDIA NIM API integration, GitHub REST API evidence lookup, and a LangGraph Career Coordinator that plans and delegates to hiring research, resume, and interview specialists.
- **Local workspace**: Authentication is disabled. The app uses a single local user and an in-memory workspace database; saved data is available while the server is running and is cleared when it restarts. This mode is intended for local development, not multi-user or public deployment.

## Environment Variables

Configure via `.env` or runtime Secrets (see `.env.example`):

- `NVIDIA_API_KEY`: NVIDIA API key used strictly on the server for AI workflows. The UI can be opened without it, but AI-powered agent tasks require it. Create a `.env` file in the project root and set this value there.
- `NVIDIA_MODEL` (optional): Override the default NVIDIA NIM model (`nvidia/nemotron-3.5-bolt-e4b`).
- `APP_URL`: Hosted application URL.
- `GITHUB_TOKEN` (optional): Increases GitHub API rate limits when inspecting candidate repositories.

Company research requiring live search grounding is unavailable in NVIDIA-only mode. The report identifies this limitation and does not invent company facts or source URLs. PDF uploads are text-extracted locally; image-only PDFs need OCR and cannot be parsed here.

## Commands

- Install dependencies: `npm install`
- Run full-stack development server (port 3000): `npm run dev`
- Type check: `npm run lint`
- Run unit tests: `npm test`
- Build production bundle: `npm run build`
- Start production server: `npm start`
