# FlowPilot AI — Autonomous Business Workflow Intelligence Platform

> **From Business Intent to Intelligent Execution.**

FlowPilot AI is a full-stack enterprise workflow automation platform built for **TechNova Solutions** (mock demonstration organisation). It transforms natural-language employee requests into structured, policy-compliant, executable DAG workflows with human-in-the-loop approvals, simulated departmental integrations, immutable execution audit trails, and evidence-based process intelligence.

## Architecture
- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4 (light/dark mode), React Router, Framer Motion, Recharts, React Flow (`@xyflow/react`), Lucide React, Axios.
- **Backend**: Express (`server.ts`) mounting Vite middleware in development and exposing server-side AI orchestration endpoints powered by the `@google/genai` Interactions API (`gemini-helium`).
- **Persistence & Auth**: Firebase Authentication (Google Sign-In) and Cloud Firestore with hardened role-based security rules (`firestore.rules`) and schema blueprint (`firebase-blueprint.json`).
- **Deterministic Governance**: Policy evaluation (`POL-001`–`POL-007`), approval chain gating, workflow DAG dependency unlocking, idempotent Purchase Order issuance, and SLA bottleneck detection run deterministically and cannot be bypassed by AI outputs.

## Key Modules
1. **Overview Dashboard** — Live KPIs, status distribution, department throughput, pending approvals, bottleneck alerts, and activity feed computed strictly from database records.
2. **Request Centre** — Natural-language AI extraction (`gemini-helium` structured JSON), clarification questions for missing details, live RAG policy assessment preview, structured form, and searchable/sortable requests table.
3. **Workflow Centre** — Interactive React Flow dependency graph with parallel branches, clickable task inspector, human approval gates, simulated Finance/Procurement task execution, quotation comparison, PO register, and timeline.
4. **My Tasks** — Role-scoped actionable task queue with direct execution.
5. **Approval Centre** — Mandatory human sign-off (Approve / Request Info / Reject) with audit comments and strict role verification.
6. **Department Operations** — Departmental budget ledgers (Allocated / Reserved / Spent / Available) and task workloads across Development, Finance, Procurement, HR, IT, and Administration.
7. **Policy Centre** — Manage `POL-001`–`POL-007` and custom policies, version snapshots, PDF attachment metadata, evaluation history, and RAG retrieval tester.
8. **Vendor Management** — Mock vendor registry with verification controls (`POL-004`) and simulated purchase order ledger.
9. **Execution History** — Immutable chronological audit trail with action and department filters.
10. **Process Intelligence** — Rule-based SLA bottleneck scanner, expected vs actual charts, and Gemini Monitoring Agent evidence-based recommendations.
11. **Reports & Analytics** — Request trends and downloadable CSV exports.
12. **User Management** — Role-based access control directory.
13. **System Settings** — Organisation defaults, workflow templates, theme switcher, and demo data loader.

## Environment Variables
See `.env.example`:
- `GEMINI_API_KEY`: Injected server-side for `@google/genai` Interactions API calls. Never exposed to the browser.
- `APP_URL`: Runtime service URL.
- `MYSQL_HOST`, `MYSQL_PORT` (default `3306`), `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`, `MYSQL_SSL` (default `false`): Optional environment-based connection layer for self-hosting with your own MySQL 8+ server. Zero credentials are hardcoded.

### Self-Hosting with MySQL
1. Export the project and copy `.env.example` to `.env` (never commit `.env`).
2. Create an empty database in MySQL (`CREATE DATABASE flowpilot CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`).
3. Fill in `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_DATABASE` privately in your `.env`.
4. Import the schema with `mysql -u "$MYSQL_USER" -p "$MYSQL_DATABASE" < mysql/schema.sql` (or call `POST /api/database/mysql/init-schema` as an authenticated administrator).
5. Check connectivity via `GET /api/database/mysql/status` and optionally copy local records using `POST /api/database/mysql/sync-from-local` as an administrator.


## Quick Verification Scenario
1. Sign in with Google.
2. From **Overview** (as Administrator), click **Load TechNova Demo Data** to populate 20 sample requests, 7 policies (`POL-001`–`POL-007`), 6 departments, 6 vendors, and execution history.
3. Open **Request Centre** → **Load laptop procurement scenario** → **Analyze Request**.
4. Review the extracted structured JSON and RAG policy assessment, then click **Confirm & Generate Workflow**.
5. Progress through the interactive **Workflow Centre** DAG:
   - Approve **Department Manager Approval** (unlocks **Budget Verification** and **Vendor Eligibility Check** in parallel).
   - Execute **Budget Verification**, **Vendor Eligibility Check** (simulates realistic delay for bottleneck detection), and **Quotation Collection & Comparison**.
   - Approve **Finance Authorisation** and **Director Final Authorisation** (`POL-003`).
   - Execute **Generate Simulated Purchase Order** (`POL-006` + idempotency key) and **Fulfilment & Closure**.
6. Open **Process Intelligence** → **Run Bottleneck Scan** and **Generate AI Recommendations** to inspect evidence-based insights from the completed workflow.
