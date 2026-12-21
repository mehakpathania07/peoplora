# PEOPLORA Deployment & Supabase Setup Guide

**PEOPLORA** (*People. Purpose. Progress.*) is built for small and medium-sized businesses in India using React, TypeScript, Vite, Tailwind CSS, Express.js, and Supabase (PostgreSQL + Authentication + Row Level Security).

## 1. Create a Supabase Project

1. Create a new project in [Supabase](https://supabase.com/dashboard).
2. In **Project Settings → API**, copy:
   - **Project URL** (`SUPABASE_URL` / `VITE_SUPABASE_URL`)
   - **anon public key** (`SUPABASE_ANON_KEY` / `VITE_SUPABASE_ANON_KEY`)
   - **service_role secret key** (`SUPABASE_SERVICE_ROLE_KEY` — server-only, required for single-use link invitations and account activation)

## 2. Apply Database Migrations (In Order)

Open **SQL Editor** in your Supabase dashboard and run each migration file in exact numerical order:

1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_authentication.sql`
3. `supabase/migrations/0003_rls_policies.sql`
4. `supabase/migrations/0004_indexes_and_constraints.sql`
5. `supabase/migrations/0005_user_consents.sql`
6. `supabase/migrations/0006_schema_enhancements.sql`
7. `supabase/migrations/0007_security_hardening.sql`
8. `supabase/migrations/0008_auth_and_rls_audit_hardening.sql`
9. `supabase/migrations/0009_workspace_registration_and_company_owner.sql`
10. `supabase/migrations/0010_grant_table_privileges.sql`
11. `supabase/migrations/0011_invitations.sql`
12. `supabase/migrations/0012_link_only_invitations.sql`

Alternatively, with the Supabase CLI installed locally:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

> **Note:** These migration files are created in the repository but are **not** executed automatically until you run them against your Supabase project.

## 3. Configure Supabase Authentication

In **Authentication → URL Configuration**:

- Set **Site URL** to your **production** domain (e.g., `https://your-app.vercel.app`) — **never** leave it set to `http://localhost:3000` in production, otherwise email confirmation links fall back to localhost.
- Add **Redirect URLs** for both production and local development:
  - `https://your-app.vercel.app/auth/callback`
  - `https://your-app.vercel.app/auth/callback*`
  - `https://your-app.vercel.app/`
  - `http://localhost:3000/auth/callback`
  - `http://localhost:3000/auth/callback*`
  - `http://localhost:3000/`
  - *(If using a preview domain, add `https://<your-preview-domain>/auth/callback*` too.)*

In **Authentication → Providers → Email**:

- Ensure **Email** sign-in provider is enabled.
- Enable **Confirm email** so unverified accounts (including invited employees and HR/Admins) cannot access protected routes until they verify their email address.
- Invitations are **link-only** (Copy Link or Share via WhatsApp); no Resend API key or SMTP service is needed to issue invitations.

## 4. Environment Variables

Set these variables in `.env` (for local development), AI Studio Secrets, and Vercel Project Settings:

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Frontend | Your Supabase Project URL |
| `VITE_SUPABASE_ANON_KEY` | Frontend | Your Supabase public anon key |
| `VITE_APP_URL` | Frontend (optional) | Public site origin override for email confirmation & password reset redirects |
| `SUPABASE_URL` | Backend | Your Supabase Project URL |
| `SUPABASE_ANON_KEY` | Backend | Your Supabase public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Backend only (required for invites) | Enables server-side invitation verification, claim locking, activation, and account linking. Never prefix with `VITE_`. |
| `APP_URL` | Backend | Public site URL used for CORS, email verification, invite, and password-reset redirects |
| `INVITE_EXPIRY_HOURS` | Backend only (optional) | Single-use invitation expiration window in hours (default `72`, range `1`–`720`) |

## 5. Local Development & Verification

```bash
npm install
npm run lint
npm run build
npm run dev
```

The application serves both the frontend and `/api/*` endpoints at `http://localhost:3000`.

## 6. Deploying to Vercel

1. Push your repository to GitHub (confirm `.env` is ignored by `.gitignore`).
2. Import the repository into Vercel.
3. Add all environment variables from Section 4 in **Settings → Environment Variables**.
4. Deploy. `vercel.json` routes `/api/*` requests to the Express API handler and all other routes to the SPA `index.html`.
