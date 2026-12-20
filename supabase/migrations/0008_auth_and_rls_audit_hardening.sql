-- =============================================================================
-- PEOPLORA Migration 0008 — Auth Verification & RLS Audit Hardening
-- =============================================================================
-- NON-DESTRUCTIVE: Does NOT drop tables, delete rows, weaken RLS, or rename
-- existing role values.
-- Run this migration in the Supabase SQL Editor AFTER migrations 0001–0007.
--
-- ROLE NAMING NOTE:
-- Migrations 0001–0007 define the live canonical database roles as:
--   ('owner', 'hr_admin', 'employee')
-- This migration intentionally preserves those exact values so existing
-- Owner accounts and server/client checks keep working without interruption.
-- If you later decide to rename 'owner' -> 'company_owner', coordinate that
-- SQL update (documented in 0007_security_hardening.sql) together with
-- updating server/ and src/ in the same deployment window.
-- =============================================================================

-- 1. Database-level verified-email helper (defense-in-depth alongside API checks)
CREATE OR REPLACE FUNCTION public.is_email_verified()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND (u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL)
  );
$$;

-- 2. Require verified email inside all tenant & role RLS helper functions
CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.id
  FROM public.employees e
  WHERE e.auth_user_id = auth.uid()
    AND e.employment_status = 'active'
    AND public.is_email_verified()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_company_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.company_id
  FROM public.employees e
  WHERE e.auth_user_id = auth.uid()
    AND e.employment_status = 'active'
    AND public.is_email_verified()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.role
  FROM public.employees e
  WHERE e.auth_user_id = auth.uid()
    AND e.employment_status = 'active'
    AND public.is_email_verified()
  LIMIT 1;
$$;

-- 3. Prevent self role changes (including accidental Owner self-demotion)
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

    IF OLD.role = 'owner' THEN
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

-- 4. Require verified email inside atomic company workspace registration RPC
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
  p_owner_phone TEXT DEFAULT ''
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
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create a company workspace.';
  END IF;

  IF NOT public.is_email_verified() THEN
    RAISE EXCEPTION 'Please verify your email address before creating a company workspace.';
  END IF;

  SELECT id INTO v_existing
  FROM public.employees
  WHERE auth_user_id = v_uid
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RAISE EXCEPTION 'An employee workspace profile already exists for this account.';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

  INSERT INTO public.companies (
    id, name, email, industry, company_size, country, timezone, currency, created_by, setup_completed
  ) VALUES (
    p_company_id,
    trim(p_company_name),
    lower(trim(p_company_email)),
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
    trim(p_owner_name),
    lower(coalesce(NULLIF(v_email, ''), trim(p_company_email))),
    coalesce(trim(p_owner_phone), ''),
    'owner',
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
    'Created company workspace ' || trim(p_company_name)
  );

  RETURN jsonb_build_object(
    'company_id', p_company_id,
    'employee_id', p_employee_id,
    'role', 'owner'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.register_company_workspace(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_company_workspace(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 5. Prevent employees from rewriting finalized attendance records or forging on_leave status
CREATE OR REPLACE FUNCTION public.guard_attendance_self_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_hr_or_owner() THEN
    IF NEW.company_id IS DISTINCT FROM OLD.company_id
      OR NEW.employee_id IS DISTINCT FROM OLD.employee_id
      OR NEW.attendance_date IS DISTINCT FROM OLD.attendance_date
    THEN
      RAISE EXCEPTION 'Employees cannot modify attendance identity or date.';
    END IF;

    IF OLD.check_out IS NOT NULL THEN
      RAISE EXCEPTION 'Finalized attendance records cannot be modified by employees.';
    END IF;

    IF NEW.status = 'on_leave' AND OLD.status IS DISTINCT FROM 'on_leave' THEN
      RAISE EXCEPTION 'Employees cannot mark themselves as on leave.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
