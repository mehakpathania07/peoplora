-- =============================================================================
-- PEOPLORA Migration 0009 — Workspace Slug, Atomic Registration & company_owner
-- =============================================================================
-- NON-DESTRUCTIVE: Preserves all existing companies, employees, and records.
-- Does NOT drop tables, truncate rows, reset the database, or weaken RLS.
-- Run this migration in the Supabase SQL Editor AFTER migrations 0001–0008.
--
-- What this migration does:
-- 1. Adds a unique workspace `slug` column to public.companies and safely
--    backfills any existing rows without a slug.
-- 2. Transitions the canonical Owner role from 'owner' -> 'company_owner'
--    atomically (updating existing rows and check constraint together).
-- 3. Updates helper functions (is_company_owner, is_hr_or_owner,
--    guard_employee_self_update) to use 'company_owner'.
-- 4. Updates register_company_workspace() to:
--    - Require verified Supabase auth user (email_confirmed_at / confirmed_at)
--    - Never require company name to pre-exist in the database
--    - Generate a unique workspace slug even if two companies share a name
--    - Atomically create company, default shift, leave types, owner employee
--      profile (role = 'company_owner', linked via auth_user_id), and audit log
--    - Reject duplicate workspaces for the same auth user cleanly
-- =============================================================================

-- 1. Add unique workspace slug to companies (non-destructive)
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS slug TEXT;

-- Backfill any existing companies that do not yet have a slug
UPDATE public.companies
SET slug = lower(
  COALESCE(
    NULLIF(trim(BOTH '-' FROM regexp_replace(trim(name), '[^a-zA-Z0-9]+', '-', 'g')), ''),
    'workspace'
  )
) || '-' || substr(replace(id, 'cmp_', ''), 1, 6)
WHERE slug IS NULL OR trim(slug) = '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_companies_slug
  ON public.companies (lower(trim(slug)))
  WHERE slug IS NOT NULL;

-- 2. Transition existing 'owner' role rows -> 'company_owner' safely
ALTER TABLE public.employees
  DROP CONSTRAINT IF EXISTS employees_role_check;

UPDATE public.employees
SET role = 'company_owner'
WHERE role = 'owner';

ALTER TABLE public.employees
  ADD CONSTRAINT employees_role_check
  CHECK (role IN ('company_owner', 'hr_admin', 'employee'));

-- 3. Update role helper functions to canonical 'company_owner'
CREATE OR REPLACE FUNCTION public.is_company_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() = 'company_owner', FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_hr_or_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('company_owner', 'hr_admin'), FALSE);
$$;

-- 4. Update employee update guard trigger for 'company_owner'
CREATE OR REPLACE FUNCTION public.guard_employee_self_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_hr_or_owner() THEN
    IF NEW.company_id IS DISTINCT FROM OLD.company_id
      OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
      OR NEW.employee_code IS DISTINCT FROM OLD.employee_code
      OR NEW.role IS DISTINCT FROM OLD.role
      OR NEW.department_id IS DISTINCT FROM OLD.department_id
      OR NEW.designation_id IS DISTINCT FROM OLD.designation_id
      OR NEW.location_id IS DISTINCT FROM OLD.location_id
      OR NEW.shift_id IS DISTINCT FROM OLD.shift_id
      OR NEW.manager_id IS DISTINCT FROM OLD.manager_id
      OR NEW.joining_date IS DISTINCT FROM OLD.joining_date
      OR NEW.employment_type IS DISTINCT FROM OLD.employment_type
      OR NEW.employment_status IS DISTINCT FROM OLD.employment_status
      OR NEW.email IS DISTINCT FROM OLD.email
    THEN
      RAISE EXCEPTION 'Employees may only update personal contact fields.';
    END IF;
  END IF;

  IF auth.uid() IS NOT NULL
    AND OLD.id = public.current_employee_id()
    AND NEW.role IS DISTINCT FROM OLD.role
  THEN
    RAISE EXCEPTION 'Users cannot change their own account role.';
  END IF;

  IF auth.uid() IS NOT NULL AND public.current_user_role() = 'hr_admin' THEN
    IF NEW.company_id IS DISTINCT FROM OLD.company_id
      OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
    THEN
      RAISE EXCEPTION 'HR/Admin cannot reassign tenant or auth identity.';
    END IF;

    IF OLD.role = 'company_owner' THEN
      RAISE EXCEPTION 'Only Company Owner can modify the Owner profile.';
    END IF;

    IF OLD.role = 'hr_admin' AND OLD.id <> public.current_employee_id() THEN
      RAISE EXCEPTION 'Only Company Owner can modify another HR/Admin profile.';
    END IF;

    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Only Company Owner can change user roles.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 5. Atomic company workspace registration with unique slug & 'company_owner'
--    Drop the old 10-arg overload cleanly so there is no ambiguity in PostgREST.
DROP FUNCTION IF EXISTS public.register_company_workspace(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT
);

CREATE OR REPLACE FUNCTION public.register_company_workspace(
  p_company_id TEXT,
  p_employee_id TEXT,
  p_company_name TEXT,
  p_company_email TEXT,
  p_industry TEXT,
  p_company_size TEXT,
  p_country TEXT,
  p_timezone TEXT,
  p_owner_name TEXT,
  p_owner_phone TEXT DEFAULT '',
  p_slug TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
  v_existing TEXT;
  v_default_shift_id TEXT;
  v_clean_name TEXT := trim(COALESCE(p_company_name, ''));
  v_clean_email TEXT := lower(trim(COALESCE(p_company_email, '')));
  v_clean_owner TEXT := trim(COALESCE(p_owner_name, ''));
  v_slug_base TEXT;
  v_slug TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create a company workspace.';
  END IF;

  IF NOT public.is_email_verified() THEN
    RAISE EXCEPTION 'Please verify your email address before creating a company workspace.';
  END IF;

  IF char_length(v_clean_name) < 2 THEN
    RAISE EXCEPTION 'Please enter a valid company name (at least 2 characters).';
  END IF;

  IF position('@' IN v_clean_email) <= 1 THEN
    RAISE EXCEPTION 'Please enter a valid company email address.';
  END IF;

  IF char_length(v_clean_owner) < 2 THEN
    RAISE EXCEPTION 'Please enter a valid owner full name (at least 2 characters).';
  END IF;

  -- Prevent duplicate workspace creation for the same authenticated user
  SELECT id INTO v_existing
  FROM public.employees
  WHERE auth_user_id = v_uid
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RAISE EXCEPTION 'WORKSPACE_EXISTS: An employee workspace profile already exists for this account.';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

  -- Build a guaranteed unique slug regardless of whether another company shares this name
  v_slug_base := lower(trim(BOTH '-' FROM regexp_replace(
    COALESCE(NULLIF(trim(p_slug), ''), v_clean_name),
    '[^a-zA-Z0-9]+',
    '-',
    'g'
  )));
  IF v_slug_base = '' THEN
    v_slug_base := 'workspace';
  END IF;
  v_slug_base := left(v_slug_base, 48);

  IF p_slug IS NOT NULL AND trim(p_slug) <> '' AND NOT EXISTS (
    SELECT 1 FROM public.companies WHERE lower(trim(slug)) = v_slug_base
  ) THEN
    v_slug := v_slug_base;
  ELSE
    v_slug := v_slug_base || '-' || substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 6);
  END IF;

  -- Atomic insert: company -> default shift -> leave types -> owner employee -> audit log
  INSERT INTO public.companies (
    id, slug, name, email, industry, company_size, country, timezone, currency, created_by, setup_completed
  ) VALUES (
    p_company_id,
    v_slug,
    v_clean_name,
    v_clean_email,
    coalesce(trim(p_industry), ''),
    coalesce(NULLIF(trim(p_company_size), ''), '20-50'),
    coalesce(NULLIF(trim(p_country), ''), 'India'),
    coalesce(NULLIF(trim(p_timezone), ''), 'Asia/Kolkata'),
    'INR',
    v_uid,
    FALSE
  );

  v_default_shift_id := 'shf_' || substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 16);

  INSERT INTO public.shifts (id, company_id, name, start_time, end_time, grace_minutes, is_default)
  VALUES (v_default_shift_id, p_company_id, 'General Shift', '09:30', '18:30', 15, TRUE);

  INSERT INTO public.leave_types (id, company_id, name, code, annual_quota, is_paid) VALUES
    ('lt_' || substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 16), p_company_id, 'Casual Leave', 'CL', 12, TRUE),
    ('lt_' || substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 16), p_company_id, 'Sick Leave', 'SL', 10, TRUE),
    ('lt_' || substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 16), p_company_id, 'Earned Leave', 'EL', 15, TRUE);

  INSERT INTO public.employees (
    id, company_id, auth_user_id, employee_code, full_name, email, phone, role, shift_id, joining_date, employment_type, employment_status
  ) VALUES (
    p_employee_id,
    p_company_id,
    v_uid,
    'EMP-001',
    v_clean_owner,
    lower(coalesce(NULLIF(v_email, ''), v_clean_email)),
    coalesce(trim(p_owner_phone), ''),
    'company_owner',
    v_default_shift_id,
    CURRENT_DATE,
    'full_time',
    'active'
  );

  INSERT INTO public.audit_logs (id, company_id, actor_employee_id, action, entity_type, entity_id, summary)
  VALUES (
    'aud_' || substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 16),
    p_company_id,
    p_employee_id,
    'company.created',
    'company',
    p_company_id,
    'Created company workspace ' || v_clean_name
  );

  RETURN jsonb_build_object(
    'company_id', p_company_id,
    'slug', v_slug,
    'employee_id', p_employee_id,
    'role', 'company_owner'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.register_company_workspace(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_company_workspace(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
