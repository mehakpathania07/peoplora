-- =============================================================================
-- PEOPLORA Migration 0011 — Secure Invitation-Based Onboarding System
-- =============================================================================
-- Creates `public.invitations` to support single-use, expiring, hashed-token
-- invitations for `hr_admin` and `employee` roles strictly scoped to a single
-- company workspace.
--
-- SECURITY GUARANTEES:
-- - `company_owner` accounts can NEVER be created via invitation (CHECK constraint).
-- - Raw invitation tokens are NEVER stored; only SHA-256 `token_hash` is persisted.
-- - Only one active `pending` invitation per employee at a time (partial unique index).
-- - Row Level Security strictly isolates reads/writes by `company_id` and role.
-- - Unauthenticated (`anon` / `PUBLIC`) roles have ZERO direct table access; token
--   verification & acceptance run exclusively via server-side API endpoints.
-- - Non-destructive and idempotent: safe to run on existing databases.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.invitations (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('hr_admin', 'employee')),
  token_hash TEXT NOT NULL UNIQUE,
  invited_by TEXT REFERENCES public.employees(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Lookup indexes for tenant listing and token verification
CREATE INDEX IF NOT EXISTS idx_invitations_company_status
  ON public.invitations (company_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_invitations_employee_id
  ON public.invitations (employee_id);

CREATE INDEX IF NOT EXISTS idx_invitations_company_email_lower
  ON public.invitations (company_id, lower(email));

-- Enforce at most one active pending invitation per employee record
CREATE UNIQUE INDEX IF NOT EXISTS idx_invitations_one_pending_per_employee
  ON public.invitations (employee_id)
  WHERE status = 'pending';

-- Keep `updated_at` current using existing helper trigger function
DO $$
BEGIN
  IF to_regprocedure('public.handle_updated_at()') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS set_invitations_updated_at ON public.invitations;
    CREATE TRIGGER set_invitations_updated_at
      BEFORE UPDATE ON public.invitations
      FOR EACH ROW
      EXECUTE FUNCTION public.handle_updated_at();
  END IF;
END;
$$;

-- Enable Row Level Security
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;

-- Drop and recreate idempotent policies
DROP POLICY IF EXISTS invitations_select_hr_owner ON public.invitations;
CREATE POLICY invitations_select_hr_owner
  ON public.invitations
  FOR SELECT
  TO authenticated
  USING (
    public.is_email_verified()
    AND company_id = public.current_company_id()
    AND public.is_hr_or_owner()
  );

DROP POLICY IF EXISTS invitations_insert_hr_owner ON public.invitations;
CREATE POLICY invitations_insert_hr_owner
  ON public.invitations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_email_verified()
    AND company_id = public.current_company_id()
    AND public.is_hr_or_owner()
    AND (
      role = 'employee'
      OR (role = 'hr_admin' AND public.is_company_owner())
    )
  );

DROP POLICY IF EXISTS invitations_update_hr_owner ON public.invitations;
CREATE POLICY invitations_update_hr_owner
  ON public.invitations
  FOR UPDATE
  TO authenticated
  USING (
    public.is_email_verified()
    AND company_id = public.current_company_id()
    AND public.is_hr_or_owner()
    AND (
      role = 'employee'
      OR (role = 'hr_admin' AND public.is_company_owner())
    )
  )
  WITH CHECK (
    public.is_email_verified()
    AND company_id = public.current_company_id()
    AND public.is_hr_or_owner()
    AND (
      role = 'employee'
      OR (role = 'hr_admin' AND public.is_company_owner())
    )
  );

-- Explicit least-privilege grants (mirrors 0010_grant_table_privileges.sql)
REVOKE ALL ON TABLE public.invitations FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.invitations FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.invitations TO authenticated;
GRANT ALL ON TABLE public.invitations TO service_role;

-- Reload PostgREST schema & permission cache immediately
NOTIFY pgrst, 'reload schema';
