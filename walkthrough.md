# Security Summary

This document summarizes the security review and hardening updates completed on **PEOPLORA** across backend API routes, middleware, frontend state management, and database access policies.

## Reviewed Files
- Backend core & middleware: `server/lib/errors.ts`, `server/middleware/security.ts`, `server/middleware/auth.ts`, `server/routes/health.ts`
- Backend API routes: `server/routes/workspace.ts`, `server/routes/employees.ts`, `server/routes/attendance.ts`, `server/routes/leaves.ts`, `server/routes/recruitment.ts`, `server/routes/salaries.ts`, `server/routes/consents.ts`, `server/routes/dashboard.ts`
- Frontend core & modules: `src/lib/api.ts`, `src/hooks/useAuth.tsx`, `src/App.tsx`, `src/components/ui/error-boundary.tsx`, `src/pages/LeavesPage.tsx`, `src/pages/RecruitmentPage.tsx`
- Database migrations: `supabase/migrations/0002_authentication.sql`, `supabase/migrations/0003_rls_policies.sql`, `supabase/migrations/0005_user_consents.sql`, `supabase/migrations/0007_security_hardening.sql` (staged, not auto-executed)
- Automated checks: `tests/peoplora.test.ts`

## Issues Resolved

| Area | Issue Identified | Resolution |
| --- | --- | --- |
| Error Handling (`server/lib/errors.ts`) | Unmapped database errors returned raw internal messages directly to API clients. | Logged details server-side and returned the sanitized fallback message to callers. |
| Origin Validation (`server/middleware/security.ts`) | Forwarded host headers were added to the allowed origin list without format checks. | Restricted host matching to a strict hostname/port pattern and prioritized `APP_URL` and `Host` when configured. |
| Session & Workspace Lookup (`server/middleware/auth.ts`, `src/hooks/useAuth.tsx`, `src/App.tsx`) | Database lookup errors during session verification could be treated as a missing workspace, potentially routing existing members to company registration. | Returned `503 DATABASE_UNAVAILABLE` on lookup errors, distinguished `401` from transient failures on the client, and rendered a retryable recovery view. |
| Role Management (`server/routes/employees.ts`, `0007_security_hardening.sql`) | `hr_admin` accounts could create or manage elevated `hr_admin` accounts, and invite creation happened before duplicate checks without rollback. | Restricted `hr_admin` and `owner` role assignment and modification to Company Owner only, checked duplicates before sending invites, and deleted newly created auth invites if the employee insert failed. |
| Leave Approval Integrity (`server/routes/leaves.ts`, `src/pages/LeavesPage.tsx`, `0007_security_hardening.sql`) | Reviewers could approve their own leave requests, and concurrent review calls lacked a pending-status guard. | Blocked self-review server-side and in the UI, enabled self-cancellation for all roles, added an atomic `status = 'pending'` update guard returning `409`, scoped `leave_types` lookups by `company_id`, validated `year` bounds, and recorded audit logs. |
| Workspace Reference Integrity (`attendance.ts`, `salaries.ts`, `recruitment.ts`, `employees.ts`, `workspace.ts`) | Foreign-key references (`employee_id`, `job_opening_id`, `department_id`, `designation_id`, `location_id`, `shift_id`, `manager_id`) were not all pre-validated against the active company before database writes. | Verified every referenced ID belongs to the authenticated user's company before writes; locked `employee_id`, `pay_month`, and `pay_year` on salary updates; added candidate editing (`PATCH /api/recruitment/candidates/:id`) with `http(s)` URL checks. |
| Legal Consent Timestamps (`server/routes/consents.ts`) | Server accepted client-provided `consented_at` values when recording Terms/Privacy consent. | Replaced client timestamps with server-generated ISO timestamps. |
| Router Middleware Scoping (`server/routes/recruitment.ts`) | Unscoped `router.use(...)` restricted downstream `/api/salaries`, `/api/notifications`, `/api/consents`, and unknown `/api/*` routes to HR/Admin & Owner only, breaking employee access and returning `401` instead of `404`. | Scoped the middleware strictly to `/recruitment` so employee routes and clean `404` handling work as intended. |
| Dashboard Scoping & Accuracy (`server/routes/dashboard.ts`) | Employee dashboards showed company-wide pending leave counts, and payroll card record counts reflected all historical periods instead of the latest period. | Scoped pending leave count to the signed-in employee when not HR/Owner, and filtered payroll record count to the latest pay period. |
| Resilience & Audit Logging (`src/lib/api.ts`, `error-boundary.tsx`, `salaries.ts`, `attendance.ts`, `workspace.ts`, `0007_security_hardening.sql`) | Client requests lacked timeouts, React lacked a root error boundary, and several mutating routes skipped audit logging. | Added a 20-second `AbortController` timeout, wrapped the app in `ErrorBoundary`, logged mutations to `audit_logs`, and staged `0007_security_hardening.sql` to restrict audit log reads to Owners and tie inserts to the active actor. |

## Safeguards Verified

| Safeguard | Verification Basis |
| --- | --- |
| Secret isolation | `/api/config/status` returns only public browser Supabase URL/anon key and booleans; verified no `service_role` key is exposed in responses or client bundles. |
| Authentication on API routes | Automated tests confirm all protected `/api/*` endpoints return `401` without a valid Bearer token. |
| Security response headers & origin checks | Automated tests verify `X-Content-Type-Options: nosniff`, `Referrer-Policy`, no wildcard `*` origin header, and rejection of malformed `X-Forwarded-Host` values. |
| Safe error responses | Unit test verifies unmapped database errors never expose internal table/schema details, and malformed JSON bodies return `400`. |
| Candidate URL validation | Both client and server restrict candidate resume links to `http://` or `https://`. |

## PoC Verification

Each patched issue was verified by tracing the request path and validating with targeted tests:

1. **Database error sanitization (`mapDatabaseError`)**: Called `mapDatabaseError({ code: '42P01', message: 'relation "secret_internal_table" does not exist' }, 'Safe user message.')` in `tests/peoplora.test.ts`. Confirmed output equals `'Safe user message.'` and excludes internal table names.
2. **Malformed forwarded host origin rejection (`apiCors`)**: Sent `GET /api/config/status` with `Origin: https://attacker.example` and `X-Forwarded-Host: attacker.example/evil`. Confirmed `Access-Control-Allow-Origin` is omitted (not reflected and not `*`).
3. **Unauthenticated route protection**: Issued unauthenticated requests to 15 protected routes covering auth profile, dashboard, employees (`GET`/`POST`), attendance, leaves, recruitment (`jobs`/`candidates`/edit), salaries, audit logs, consents, and notifications. Confirmed every route returned `401`.
4. **HR/Admin role escalation & invite orphan prevention (`server/routes/employees.ts`)**: Verified code paths reject `input.role !== 'employee'` when `actor.role !== 'owner'` (`403`), reject modifying `owner` or another `hr_admin` profile (`403`), reject deactivating `owner`/`hr_admin` accounts (`403`), check duplicate `employee_code`/`email` prior to `inviteUserByEmail`, and call `adminClient.auth.admin.deleteUser(authUserId)` if employee insertion fails. Matching database-level guards are staged in `supabase/migrations/0007_security_hardening.sql`.
5. **Leave self-approval & double-approval race (`server/routes/leaves.ts`, `src/pages/LeavesPage.tsx`)**: Verified `PATCH /api/leaves/:id/review` returns `403 SELF_REVIEW` when `requestRow.employee_id === reviewer.id`, filters the update with `.eq('status', 'pending')` and returns `409 ALREADY_REVIEWED` when zero rows update, and hides Approve/Reject buttons on a reviewer's own request while showing Cancel. Matching RLS policy is staged in `0007_security_hardening.sql`.
6. **Cross-tenant foreign key ownership**: Verified `POST`/`PATCH` handlers in `employees.ts`, `attendance.ts`, `salaries.ts`, `recruitment.ts`, and `workspace.ts` query each supplied foreign-key ID scoped by `.eq('company_id', company.id)` before writing.
7. **Consent timestamp integrity (`server/routes/consents.ts`)**: Verified `POST /api/consents` unconditionally writes `new Date().toISOString()` instead of trusting client-supplied `consented_at`.
8. **Dashboard scoping & payroll period count (`server/routes/dashboard.ts`)**: Verified `pending_leave_requests` applies `.eq('employee_id', employee.id)` for non-HR/Owner roles and `salary_overview.records_count` counts only rows matching `(latestMonth, latestYear)`.

*Note: Authenticated live multi-user tests against two separate workspaces (Company A vs Company B) and database execution of migrations `0006` and `0007` require running the staged SQL in Supabase and testing with real user accounts; they are marked as pending manual verification.*
