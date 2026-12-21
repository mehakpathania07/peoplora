<div align="center">

<!-- Animated Liquid Glass Hero Banner (Native GitHub SMIL SVG — crisp at every resolution) -->
<a href="https://peoplora-three.vercel.app/">
  <img src="assets/readme/hero-banner.svg" alt="PEOPLORA — People. Purpose. Progress. Multi-Tenant HR Management SaaS Platform" width="100%" />
</a>

<br />
<br />

<!-- Primary Action Badges -->
<p>
  <a href="https://peoplora-three.vercel.app/">
    <img src="https://img.shields.io/badge/Live%20Demo-peoplora--three.vercel.app-FF2D95?style=for-the-badge&logo=vercel&logoColor=white&labelColor=29101F" alt="Live Demo" />
  </a>
  <a href="https://github.com/mehakpathania07/peoplora">
    <img src="https://img.shields.io/badge/Repository-GitHub-C964A3?style=for-the-badge&logo=github&logoColor=white&labelColor=190B17" alt="GitHub Repository" />
  </a>
  <a href="DEPLOYMENT.md">
    <img src="https://img.shields.io/badge/Setup%20Guide-DEPLOYMENT.md-8B2D8A?style=for-the-badge&logo=supabase&logoColor=white&labelColor=190B17" alt="Deployment Guide" />
  </a>
</p>

<!-- Verified Core Stack Badges -->
<p>
  <img src="https://img.shields.io/badge/React-19-F2C9D8?style=flat-square&logo=react&logoColor=190B17&labelColor=29101F" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7.0-F2C9D8?style=flat-square&logo=typescript&logoColor=190B17&labelColor=29101F" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8.3-F2C9D8?style=flat-square&logo=vite&logoColor=190B17&labelColor=29101F" alt="Vite" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-v4-F2C9D8?style=flat-square&logo=tailwindcss&logoColor=190B17&labelColor=29101F" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Express-4.21-F2C9D8?style=flat-square&logo=express&logoColor=white&labelColor=29101F" alt="Express" />
  <img src="https://img.shields.io/badge/Supabase-Auth%20%2B%20RLS-FF59AC?style=flat-square&logo=supabase&logoColor=white&labelColor=190B17" alt="Supabase Auth and RLS" />
  <img src="https://img.shields.io/badge/PostgreSQL-Multi--Tenant-C964A3?style=flat-square&logo=postgresql&logoColor=white&labelColor=190B17" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/PWA-Installable-FF2D95?style=flat-square&logo=pwa&logoColor=white&labelColor=190B17" alt="PWA Ready" />
</p>

<p>
  <a href="#about-peoplora">About</a> &nbsp;·&nbsp;
  <a href="#features-showcase">Features</a> &nbsp;·&nbsp;
  <a href="#technology-stack">Tech Stack</a> &nbsp;·&nbsp;
  <a href="#product-preview">Preview</a> &nbsp;·&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;·&nbsp;
  <a href="#user-roles">Roles</a> &nbsp;·&nbsp;
  <a href="#installation--local-setup">Setup</a> &nbsp;·&nbsp;
  <a href="#security--privacy">Security</a> &nbsp;·&nbsp;
  <a href="#project-roadmap">Roadmap</a>
</p>

</div>

<img src="assets/readme/divider.svg" alt="" width="100%" />

## About PEOPLORA

**PEOPLORA** is a modern HR management platform designed to simplify how organizations manage their people, processes and workplace operations. From employee management and attendance to leave tracking, recruitment and payroll summaries, PEOPLORA brings essential HR workflows together in one organized workspace.

Engineered specifically for small and medium-sized teams, PEOPLORA combines an Apple-inspired Liquid Glass interface (with full Light and Dark themes plus per-company Brand Accent customization) with strict multi-tenant data isolation powered by **Supabase Authentication**, **Express API guards**, and **PostgreSQL Row Level Security**.

<img src="assets/readme/divider.svg" alt="" width="100%" />

## Features Showcase

Every capability below has been verified directly against the current repository source code. Items depending on manual SQL execution or future work are clearly marked.

<table>
  <tr>
    <td width="50%" valign="top">

#### Employee Management
Full directory with department, designation, location, shift, and manager assignments. Includes tabbed Employee Details (Profile, Attendance, Leave, Payroll with role-aware PII restriction), Edit, Deactivate / Reactivate, and safe soft-archiving instead of destructive deletes.

</td>
    <td width="50%" valign="top">

#### Attendance Management
Daily check-in / check-out workflow with duplicate check-in protection, invalid check-out validation, work-minute calculation, shift grace-period awareness, HR manual marking/editing, and employee-level history filtering. Historical attendance rows are protected from accidental deletion.

</td>
  </tr>
  <tr>
    <td width="50%" valign="top">

#### Leave Management
Annual leave types and balances, overlap checking, automatic inclusive day calculation, single-level HR / Owner approve & reject flow, requester editing on `pending` requests, and cancel support for both requesters and authorized HR / Owners with notifications and audit logs.

</td>
    <td width="50%" valign="top">

#### Recruitment
Manage job openings (open, paused, closed, archived) and track candidates across hiring stages (`applied` → `screening` → `interview` → `offered` → `hired` / `rejected`). Blocks deleting job openings while linked candidate records exist.

</td>
  </tr>
  <tr>
    <td width="50%" valign="top">

#### Salary Management
Manual salary component records (`basic_salary`, `hra`, `other_allowances`, `deductions`) with database-computed `gross_salary` and `net_salary`, payment statuses (`draft`, `verified`, `paid`), real downloadable **PDF salary slips** (`jsPDF`), and audit locking that prevents deleting finalized `paid` records.

</td>
    <td width="50%" valign="top">

#### Role-Based Dashboards
Distinct workspace views for **Company Owner / HR** and **Employee**, surfacing relevant KPIs, pending actions, company announcements (View / Edit / Delete with confirmation dialogs), and quick workflows without exposing restricted payroll or colleague records.

</td>
  </tr>
  <tr>
    <td width="50%" valign="top">

#### Multi-Company Workspaces
Self-serve onboarding for a new **Company Owner** atomically creates an isolated workspace with a unique slug, default General Shift, starter leave types (CL, SL, EL), owner profile, and audit log entry via `register_company_workspace()`.

</td>
    <td width="50%" valign="top">

#### Invitation-Based Onboarding
**Link-only** invitation system — zero Resend, SMTP, or paid email API required. Authorized users generate single-use, expiring links (CSPRNG token, SHA-256 hashed in DB) with one-click **Copy Link** and **Share via WhatsApp** controls. Invited users verify their own email and set their password on `/accept-invite`.

</td>
  </tr>
  <tr>
    <td width="50%" valign="top">

#### Monthly Reports & Analytics
Dedicated **Reports & Analytics** module defaulting to the latest completed month with Attendance, Leave, Employee, and permission-gated Salary Summary reports, Recharts visualizations, **PDF export** (`jsPDF`), and formula-sanitized multi-sheet **Excel export** (`ExcelJS`).

</td>
    <td width="50%" valign="top">

#### PWA Installability
Configured with `vite-plugin-pwa` and Workbox: installable manifest, maskable icons, branded `offline.html` fallback, and strict `NetworkOnly` rules so `/api/*`, Supabase endpoints, and auth/invite callbacks are **never** cached offline.

</td>
  </tr>
  <tr>
    <td width="50%" valign="top">

#### Dark & Light Themes
Full dual-theme experience persisted in `localStorage`, honoring system color-scheme preference on first visit and preventing theme flicker on load.

</td>
    <td width="50%" valign="top">

#### Organization Brand Accent
Company Owners pick a workspace accent color (8 curated presets or custom hex). Stored per company in PostgreSQL and applied dynamically across buttons, active navigation, tabs, focus rings, charts, badges, and subtle glass highlights with contrast-safe foreground calculation.

</td>
  </tr>
</table>

<details>
<summary><strong>Implementation Status Verification</strong> (Implemented vs. Manual DB Step / Planned)</summary>

<br />

| Area | Status | Notes |
| :--- | :---: | :--- |
| Core HR modules (Employees, Attendance, Leaves, Recruitment, Salaries, Setup) | Implemented | Full API + UI + validation + action menus |
| Role-Based Dashboards, Announcements & Notifications (mark read / delete / clear read) | Implemented | Scoped per company and authenticated user |
| Link-Only Invitation Onboarding (Copy Link + WhatsApp Share) | Implemented | Requires `0011` + `0012` applied in Supabase SQL Editor |
| Monthly Reports & Analytics (PDF + Excel export) | Implemented | Salary Summary gated to Owner & HR/Admin |
| Record Management Hardening (soft-archive, owner protection, dependency checks) | Code Complete | DB columns, last-owner trigger & RLS require running `0013_record_management_hardening.sql` |
| Dual Theme, Organization Brand Accent & PWA Installability | Implemented | Zero sensitive HR data cached in Service Worker |
| Multi-step Owner Ownership Transfer UI & Automated Bank/UPI Payroll Payouts | Planned | Not yet implemented |
| Automated CI/CD Pipeline & End-to-End Browser Test Suite | Planned | Currently verified via `tsc --noEmit` & Node test runner (`tests/peoplora.test.ts`) |

</details>

<img src="assets/readme/divider.svg" alt="" width="100%" />

## Technology Stack

Verified directly from `package.json`, `vite.config.ts`, `vercel.json`, and `server/`:

| Layer | Technologies | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React `19`, TypeScript `7`, Vite `8.3` | Modular SPA architecture with strict static typing |
| **Styling & Motion** | Tailwind CSS `v4` (`@tailwindcss/vite`), Framer Motion `15`, Lucide React | Liquid Glass aesthetic, dual themes, Brand Accent tokens, smooth transitions |
| **Charts & Exports** | Recharts `3`, jsPDF `4`, ExcelJS `4` | Analytics visuals, downloadable PDF salary slips & reports, multi-sheet `.xlsx` workbooks |
| **Backend API** | Node.js, Express `4.21`, Zod `4`, `tsx` | 12 REST route modules under `/api/*`, validation, CORS, rate limiting, security headers |
| **Auth & Database** | Supabase (`@supabase/supabase-js` `2`), PostgreSQL | Email verification, PKCE auth callbacks, JWT sessions, RLS multi-tenancy, 13 SQL migrations |
| **PWA** | `vite-plugin-pwa` `2` (Workbox) | Standalone installability, offline static fallback, `NetworkOnly` API/auth bypass |
| **Deployment** | Vercel (`vercel.json` + `api/index.ts`) | Serverless Express API routing and SPA fallback with strict SW cache headers |

<img src="assets/readme/divider.svg" alt="" width="100%" />

## Product Preview

To keep this showcase completely authentic, **no fabricated screenshots or mock dashboard data** are included in this repository.

<div align="center">
  <img src="assets/readme/screenshots-showcase.svg" alt="PEOPLORA Product Preview Gallery — Pending Live Screenshots" width="100%" />
</div>

<details>
<summary><strong>Screenshot Checklist</strong> — How to plug in live captures</summary>

<br />

Save genuine screenshots from [peoplora-three.vercel.app](https://peoplora-three.vercel.app/) into `assets/readme/screenshots/` using these exact filenames, then swap the placeholder image above with your markdown grid:

| # | View | Target File | Suggested Capture Focus |
| :---: | :--- | :--- | :--- |
| 01 | **Login Page** | `assets/readme/screenshots/01-login.png` | Desktop split Liquid Glass branding card + login form |
| 02 | **Company Setup** | `assets/readme/screenshots/02-company-setup.png` | Workspace details, catalogs, and Brand Accent picker |
| 03 | **Owner Dashboard** | `assets/readme/screenshots/03-owner-dashboard.png` | KPI summary cards, quick actions, and announcements |
| 04 | **Employee Management** | `assets/readme/screenshots/04-employees.png` | Directory table, action menu, and tabbed Details modal |
| 05 | **Attendance** | `assets/readme/screenshots/05-attendance.png` | Daily check-in / check-out card and team logs |
| 06 | **Leave Management** | `assets/readme/screenshots/06-leaves.png` | Leave balance cards, requests list, and approval controls |
| 07 | **Reports & Analytics** | `assets/readme/screenshots/07-reports.png` | Monthly selector, charts, and PDF / Excel export actions |
| 08 | **Mobile PWA** | `assets/readme/screenshots/08-mobile-pwa.png` | Installed standalone mobile layout and bottom navigation |

</details>

<img src="assets/readme/divider.svg" alt="" width="100%" />

## Architecture

PEOPLORA runs as a single full-stack repository serving a React SPA and a hardened Express API (`/api/*`) backed by Supabase Authentication and PostgreSQL with Row Level Security.

<div align="center">
  <img src="assets/readme/architecture.svg" alt="PEOPLORA End-to-End Architecture Diagram" width="100%" />
</div>

| Hop | Responsibility | Entry Point |
| :--- | :--- | :--- |
| **User → Frontend** | Authenticated desktop/mobile web app or installed PWA with theme & company accent tokens | `src/App.tsx`, `src/pages/` |
| **Frontend → Backend API** | Sends Supabase JWT via `Authorization: Bearer <token>` to `/api/*` (proxied locally by `server.ts`, routed on Vercel by `api/index.ts`) | `server/app.ts`, `server/routes/` |
| **Backend API → Supabase Auth** | Verifies JWT, confirms email verification status, and validates canonical role against database row | `server/middleware/auth.ts` |
| **Backend API → PostgreSQL** | Queries tenant-scoped tables through Supabase client (enforcing RLS) plus server-only `service_role` strictly for single-use invitation verification & activation | `supabase/migrations/0001`–`0013` |

<img src="assets/readme/divider.svg" alt="" width="100%" />

## User Roles

PEOPLORA enforces **exactly three canonical roles** (`company_owner`, `hr_admin`, `employee`) across both Express API middleware (`server/middleware/auth.ts`, `server/lib/recordGuards.ts`, `server/lib/invitations.ts`) and PostgreSQL RLS policies.

<div align="center">
  <img src="assets/readme/roles-matrix.svg" alt="PEOPLORA Three-Role RBAC Permissions" width="100%" />
</div>

| Capability | Company Owner (`company_owner`) | HR / Admin (`hr_admin`) | Employee (`employee`) |
| :--- | :---: | :---: | :---: |
| Create new company workspace | Yes (signup) | No | No |
| Update company profile, setup catalogs & Brand Accent | Yes | Catalogs | No |
| Invite `hr_admin` accounts | Yes | No | No |
| Invite `employee` accounts | Yes | Yes | No |
| Edit, deactivate, or archive Employee accounts | Yes | Yes | No |
| Manage HR/Admin accounts & access roles | Yes | No | No |
| Delete last active `company_owner` | Blocked (DB + API) | Blocked | Blocked |
| Attendance check-in / out (own) | Yes | Yes | Yes |
| Edit company attendance records | Yes | Yes | No |
| Apply, edit, or cancel own `pending` leave | Yes | Yes | Yes |
| Approve / reject colleagues' leave requests | Yes | Yes | No |
| Manage job openings & candidates | Yes | Yes | No |
| View / download own PDF salary slips | Yes | Yes | Yes |
| Create / edit salary records | Yes | Yes | No |
| Delete unpaid (`draft` / `verified`) salary records | Yes | No | No |
| Delete `paid` salary records | Blocked (audit lock) | Blocked | Blocked |
| View Monthly Reports (Attendance / Leave / Employees) | Yes | Yes | No |
| View Monthly Salary Summary report & Excel sheet | Yes | Yes | No |
| View workspace `audit_logs` | Yes | No | No |

<img src="assets/readme/divider.svg" alt="" width="100%" />

## Installation & Local Setup

### Prerequisites
- **Node.js** 18+ (recommended 20 LTS) and **npm**
- A **Supabase** project (for Auth and PostgreSQL)

### 1. Clone the Repository

```bash
git clone https://github.com/mehakpathania07/peoplora.git
cd peoplora
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your own project values. **Never commit `.env` or expose `SUPABASE_SERVICE_ROLE_KEY` in client code.**

```env
# Public frontend configuration (safe to expose to browser via VITE_ prefix)
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-supabase-anon-key>
VITE_APP_URL=http://localhost:3000

# Backend server configuration (never prefix secret keys with VITE_)
SUPABASE_URL=https://<your-project-ref>.supabase.co
SUPABASE_ANON_KEY=<your-supabase-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<your-supabase-service-role-key>
APP_URL=http://localhost:3000

# Optional single-use invitation lifetime in hours (default: 72, range: 1-720)
INVITE_EXPIRY_HOURS=72
```

> **Note:** `GEMINI_API_KEY` appears in `.env.example` from the workspace starter template and is **not** required to run PEOPLORA's HR workflows.

### 4. Apply Supabase Migrations

Run the SQL files inside `supabase/migrations/` **in exact numerical order** in your Supabase **SQL Editor**:
`0001_initial_schema.sql` through `0013_record_management_hardening.sql`.

For detailed Supabase Auth redirect URLs and Vercel setup, see [`DEPLOYMENT.md`](DEPLOYMENT.md).

### 5. Run, Lint, Build & Test

```bash
# Start full-stack dev server (Vite + Express API) at http://localhost:3000
npm run dev

# Type-check the entire project (TypeScript --noEmit)
npm run lint

# Run automated unit & API security tests
npx tsx --test tests/peoplora.test.ts

# Build production frontend bundle into dist/
npm run build

# Start production Node server (after build)
npm run start
```

| Script | Command | Description |
| :--- | :--- | :--- |
| `dev` | `tsx server.ts` | Runs Express API + Vite dev middleware on port `3000` |
| `build` | `vite build` | Produces production static bundle and PWA assets in `dist/` |
| `start` | `node server.ts` | Starts the Node.js server entrypoint |
| `preview` | `vite preview` | Previews the built `dist/` bundle |
| `lint` | `tsc --noEmit` | Runs TypeScript static type-checking |
| `clean` | `rm -rf dist server.js` | Removes build output artifacts |

<img src="assets/readme/divider.svg" alt="" width="100%" />

## Security & Privacy

<div align="center">
  <img src="assets/readme/security-layers.svg" alt="PEOPLORA Defense-in-Depth Security Layers" width="100%" />
</div>

- **Verified Authentication**: Protected routes require a valid Supabase Bearer JWT (`401` on missing/empty/invalid tokens). Unverified email accounts cannot create workspaces or access protected endpoints.
- **Role-Based Access & Impersonation Prevention**: Backend checks validate the user's actual stored role (`company_owner`, `hr_admin`, `employee`) and reject mismatched role selections, self-role escalation, and forbidden field updates (`role`, `company_id`, `auth_user_id`, `employment_status`).
- **Multi-Tenant Data Isolation**: Tenant override attempts via query or body `company_id` are rejected with `403 TENANT_MISMATCH`. Database Row Level Security isolates every table by `public.current_company_id()` with least-privilege table grants (`0010_grant_table_privileges.sql`).
- **Colleague PII Protection**: Regular employees viewing colleagues receive sanitized records with `phone`, `address`, `emergency_contact`, and `auth_user_id` stripped server-side.
- **Secure Link-Only Invitations**: 32-byte CSPRNG tokens (`base64url`) are hashed with **SHA-256** before database storage, enforce configurable expiration (`INVITE_EXPIRY_HOURS`), remain single-use, and never allow inviting `company_owner`.
- **Safe API & Browser Posture**: Security response headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-DNS-Prefetch-Control: off`), origin-validated CORS (preventing spoofed `X-Forwarded-Host` reflection), rate limiting, spreadsheet formula neutralization in Excel exports, and `NetworkOnly` Service Worker rules for all API/Supabase/auth routes.
- **Data Integrity & Consent**: Explicit versioned Terms & Privacy consent recorded in `user_consents`, append-only `audit_logs`, soft-archiving for employees, `paid` payroll record locking, and database trigger protection against removing the last active `company_owner` (via `0013_record_management_hardening.sql`).
- **Protected Environment Variables**: Private keys (such as `SUPABASE_SERVICE_ROLE_KEY`) remain strictly server-side and are never prefixed with `VITE_` or exposed through `/api/config/status`.

<img src="assets/readme/divider.svg" alt="" width="100%" />

## Project Roadmap

| Phase | Milestone | Status |
| :--- | :--- | :---: |
| **Foundation** | Multi-tenant schema, Supabase Auth, PKCE verification, Consent tracking & Legal pages | Completed |
| **Core HR** | Employees, Attendance, Leave Requests, Recruitment, Salary Management & PDF Slips | Completed |
| **Experience** | Liquid Glass redesign, Dual Light/Dark Themes, Organization Brand Accent & PWA | Completed |
| **Onboarding** | Link-only invitations (Copy Link + WhatsApp Share) with SHA-256 token verification | Completed |
| **Analytics** | Monthly Reports & Analytics with Recharts, PDF & multi-sheet Excel exports | Completed |
| **Hardening** | Consistent View/Edit/Archive/Delete actions, dependency checks & `recordGuards` | Code Complete |
| **DB Rollout** | Execute `0012_link_only_invitations.sql` & `0013_record_management_hardening.sql` in Supabase | Pending Manual Run |
| **Next Up** | Live screenshot gallery, guided Company Owner transfer flow & automated E2E tests | Planned |

<img src="assets/readme/divider.svg" alt="" width="100%" />

<div align="center">

<a href="https://peoplora-three.vercel.app/">
  <img src="assets/readme/footer-banner.svg" alt="People. Purpose. Progress. — Built to make people management simpler." width="100%" />
</a>

<br />
<br />

<a href="https://peoplora-three.vercel.app/">
  <img src="https://img.shields.io/badge/Visit%20Live%20App-peoplora--three.vercel.app-FF2D95?style=flat-square&labelColor=29101F" alt="Live Website" />
</a>
&nbsp;
<a href="https://github.com/mehakpathania07/peoplora">
  <img src="https://img.shields.io/badge/Source%20Code-mehakpathania07%2Fpeoplora-C964A3?style=flat-square&labelColor=190B17" alt="GitHub Repository" />
</a>
&nbsp;
<a href="https://github.com/mehakpathania07/peoplora/issues">
  <img src="https://img.shields.io/badge/Issues-Feedback-8B2D8A?style=flat-square&labelColor=190B17" alt="Report an Issue" />
</a>

</div>
