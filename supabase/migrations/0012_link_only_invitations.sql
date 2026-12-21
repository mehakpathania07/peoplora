-- =============================================================================
-- PEOPLORA Migration 0012 — Link-Only Invitations & Invitee Email Verification
-- =============================================================================
-- Supports creating Employee and HR/Admin records WITHOUT entering an email
-- address up front. Invitees open a single-use link, verify their own Employee
-- ID, enter their own work email + password, and complete Supabase Auth email
-- verification before the backend links `employees.auth_user_id` and activates
-- the account with the inviter-assigned `company_id` and `role`.
--
-- Non-destructive and idempotent: preserves all existing rows, RLS policies,
-- and tenant isolation guarantees.
-- =============================================================================

-- 1. Allow `public.employees.email` to be NULL until the invitee verifies their email
ALTER TABLE public.employees
  ALTER COLUMN email DROP NOT NULL;

-- Drop any existing inline/named email CHECK constraint on public.employees and
-- re-add a NULL-safe email format check.
DO $$
DECLARE
  con RECORD;
BEGIN
  FOR con IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'employees'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%email%'
  LOOP
    EXECUTE format('ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS %I;', con.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.employees
  ADD CONSTRAINT employees_email_format_check
  CHECK (email IS NULL OR position('@' IN email) > 1);

-- Replace tenant email uniqueness index with a partial unique index ignoring NULLs
DROP INDEX IF EXISTS public.uq_employees_company_email;
CREATE UNIQUE INDEX IF NOT EXISTS uq_employees_company_email
  ON public.employees (company_id, lower(trim(email)))
  WHERE email IS NOT NULL;

-- 2. Update `public.invitations` for link-only claiming + awaiting_verification state
ALTER TABLE public.invitations
  ALTER COLUMN email DROP NOT NULL;

ALTER TABLE public.invitations
  ADD COLUMN IF NOT EXISTS claimed_email TEXT,
  ADD COLUMN IF NOT EXISTS claimed_auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;

-- Drop and recreate the status CHECK constraint to include `awaiting_verification`
DO $$
DECLARE
  con RECORD;
BEGIN
  FOR con IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'invitations'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.invitations DROP CONSTRAINT IF EXISTS %I;', con.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.invitations
  ADD CONSTRAINT invitations_status_check
  CHECK (status IN ('pending', 'awaiting_verification', 'accepted', 'expired', 'revoked'));

-- Enforce at most one active (pending or awaiting_verification) invitation per employee
DROP INDEX IF EXISTS public.idx_invitations_one_pending_per_employee;
CREATE UNIQUE INDEX IF NOT EXISTS idx_invitations_one_active_per_employee
  ON public.invitations (employee_id)
  WHERE status IN ('pending', 'awaiting_verification');

-- Prevent two simultaneous awaiting_verification claims using the same email address
CREATE UNIQUE INDEX IF NOT EXISTS idx_invitations_unique_claimed_email_awaiting
  ON public.invitations (lower(claimed_email))
  WHERE status = 'awaiting_verification' AND claimed_email IS NOT NULL;

-- Add NULL-safe format check on claimed_email
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'invitations_claimed_email_format_check'
  ) THEN
    ALTER TABLE public.invitations
      ADD CONSTRAINT invitations_claimed_email_format_check
      CHECK (claimed_email IS NULL OR position('@' IN claimed_email) > 1);
  END IF;
END;
$$;

-- Ensure grants remain least-privilege (no PUBLIC / anon access)
REVOKE ALL ON TABLE public.invitations FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.invitations TO authenticated;
GRANT ALL ON TABLE public.invitations TO service_role;

-- Reload PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
