# PEOPLORA

**People. Purpose. Progress.**

A multi-tenant HR Management SaaS platform designed for small and medium-sized businesses in India (20–500 employees). Built with React, TypeScript, Vite, Tailwind CSS, Express.js, Supabase Authentication, and Supabase PostgreSQL with Row Level Security.

## Features

- **Public Landing Page**: Brand introduction, module overview, honest empty-state workspace preview, contact details, and links to legal policies.
- **Authentication & Onboarding**: Genuine Supabase Auth (Sign Up, Login, Logout, Forgot Password, Reset Password), show/hide password toggles, session persistence toggle, mandatory explicit Terms & Privacy consent recorded in `user_consents`, and atomic Company Workspace registration.
- **Legal Pages**: Separate versioned Terms & Conditions (`v1.0`) and Privacy Policy (`v1.0`, referencing India DPDP considerations) accessible from the landing page, login, signup, application footer, and account settings.
- **Light & Dark Themes**: Complete dual-theme system remembering user preference via `localStorage`, respecting system theme on first visit, and preventing flash on load.
- **Three Strict Roles**: `Company Owner`, `HR / Admin`, and `Employee` with role-aware dashboards and API + RLS authorization.
- **Six Core Modules**:
  1. **Dashboard** (distinct views for Owner/HR and Employee)
  2. **Employee Management**
  3. **Attendance Management** (duplicate check-in & invalid check-out protection)
  4. **Leave Management** (simple single-level HR approval & balance tracking)
  5. **Basic Recruitment** (job openings & candidate stage tracking)
  6. **Salary Management** (verified manual components + real downloadable PDF salary slips)
- **Company Setup & Account Settings**: Non-blocking workspace catalog setup (departments, designations, locations, holidays, working days, announcements) plus personal profile, password change, theme switch, and notification preferences.

## Database Migrations

Apply these five files sequentially in your Supabase SQL Editor:

1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_authentication.sql`
3. `supabase/migrations/0003_rls_policies.sql`
4. `supabase/migrations/0004_indexes_and_constraints.sql`
5. `supabase/migrations/0005_user_consents.sql`

> **No demo data** is seeded automatically. Newly registered workspaces start completely empty with clear empty states.

## Environment Variables

Copy `.env.example` to `.env` for local runs (never commit `.env` files):

- `VITE_SUPABASE_URL` / `SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` / `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` *(optional, server-only — used to send employee Auth invites)*
- `APP_URL`

## Scripts

```bash
npm run dev      # Start Express + Vite dev server on port 3000
npm run lint     # TypeScript type-check (tsc --noEmit)
npm run build    # Production Vite build
```

## Automated Tests

```bash
npx tsx --test tests/peoplora.test.ts
```

## Deployment

See `DEPLOYMENT.md` for full Supabase and Vercel deployment instructions (`vercel.json` is pre-configured for SPA + `/api/*` routing).
