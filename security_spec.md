# NextRole AI — Security Specification & Threat Model

## 1. Data Invariants

1. **Strict Ownership Boundary**: Every candidate profile, job analysis, company research report, resume version, interview session, battlecard, mentor thread, mentor message, preparation task, and coordinator `agentRuns` record belongs strictly to a single authenticated, email-verified user (`request.auth.uid`). Cross-user read or write access is denied at both Firestore security rules and Express API middleware (`403`/`404`).
2. **No PII Enumeration**: Collection listing on `/users` is permanently disabled (`allow list: if false`). Individual user documents are readable only by `request.auth.uid == userId`.
3. **Immutable Audit & Ownership Fields**: `ownerId` and `createdAt` are immutable after document creation. Server timestamps (`request.time`) are mandatory on creation and updates. Coordinator runs also freeze an immutable `contextSnapshot` per run and store only bounded, non-CoT structured trace events.
4. **Master Gate for Subcollections**: Mentor messages under `/users/{userId}/mentorThreads/{threadId}/messages/{messageId}` require the parent `mentorThreads/{threadId}` document to exist and belong to `request.auth.uid`.
5. **Untrusted External Input Isolation**: Job descriptions, uploaded resumes (PDF/DOCX/TXT), URLs, and web search results are treated strictly as untrusted data, sanitized, size-bounded, SSRF-checked (for URL fetches), and delimited before LLM prompt assembly.
6. **Factual Integrity & Human Approval**: Tailored resumes start in `status: "draft"` and require explicit user approval to transition to `status: "approved"` (both in Resume Tailor and inside Coordinator reports).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)

1. **Cross-Tenant Read**: User B attempts `getDoc('/users/userA/profiles/main')`.
2. **Cross-Tenant List**: User B attempts `getDocs('/users/userA/jobs')` or queries without `ownerId == userB`.
3. **Identity Spoofing on Create**: User A creates `/users/userA/jobs/j1` with `ownerId: "userB"`.
4. **Shadow Field Injection**: User A creates `/users/userA/resumes/r1` with an undeclared field `isVerifiedAdmin: true`.
5. **Path ID Poisoning**: User A writes to `/users/userA/jobs/invalid$id/../admin` or a 500-char ID.
6. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create a profile.
7. **Client Timestamp Forgery**: User A creates a document with a backdated `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()`.
8. **Immutable Field Mutation**: User A updates `/users/userA/jobs/j1` changing `ownerId` or `createdAt`.
9. **Oversized Payload (Denial of Wallet)**: User A submits `rawText` exceeding 40,000 characters or >50 items in `technicalSkills`.
10. **Orphaned Mentor Message**: User A writes a message under a non-existent `threadId` in `mentorThreads`.
11. **Terminal State Bypass**: User A modifies `status` on an approved resume back to arbitrary non-enum value `"hacked"`.
12. **User Enumeration**: Any user attempts `list` on `/users`.
