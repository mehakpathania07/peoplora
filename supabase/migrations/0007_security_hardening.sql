-- =============================================================================
-- PEOPLORA Migration 0007 — Security & RLS Hardening
-- =============================================================================
-- NOTE: This migration has NOT been automatically executed against the live
-- Supabase database. Review and run it in the Supabase SQL Editor AFTER
-- verifying migrations 0001–0006 are applied.
-- It is non-destructive (no tables dropped, no data deleted, no role values
-- altered).
-- =============================================================================

-- 1. Tighten employee creation policy: only Company Owner may create Owner or HR/Admin rows
DROP POLICY IF EXISTS employees_insert_hr_owner ON public.employees;
CREATE POLICY employees_insert_hr_owner ON public.employees
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = public.current_company_id()
    AND public.is_hr_or_owner()
    AND (role = 'employee' OR public.is_company_owner())
  );

-- 2. Harden employee update trigger: block HR/Admin from promoting anyone to hr_admin/owner,
--    and block HR/Admin from modifying any column on an existing owner row or another hr_admin row.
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

-- 3. Harden leave_requests update policy: prevent self-approval while keeping self-cancel working
DROP POLICY IF EXISTS leave_requests_update_hr_or_cancel_own ON public.leave_requests;
CREATE POLICY leave_requests_update_hr_or_cancel_own ON public.leave_requests
  FOR UPDATE TO authenticated
  USING (
    company_id = public.current_company_id()
    AND (
      (public.is_hr_or_owner() AND employee_id <> public.current_employee_id())
      OR (employee_id = public.current_employee_id() AND status = 'pending')
    )
  )
  WITH CHECK (
    company_id = public.current_company_id()
    AND (
      (public.is_hr_or_owner() AND employee_id <> public.current_employee_id())
      OR (employee_id = public.current_employee_id() AND status = 'cancelled')
    )
  );

-- 4. Restrict audit_logs reads to Company Owner only (matching GET /api/audit-logs)
DROP POLICY IF EXISTS audit_logs_select_hr_owner ON public.audit_logs;
CREATE POLICY audit_logs_select_hr_owner ON public.audit_logs
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id() AND public.is_company_owner());

-- 5. Prevent forging audit_logs actor_employee_id on direct inserts
DROP POLICY IF EXISTS audit_logs_insert_company ON public.audit_logs;
CREATE POLICY audit_logs_insert_company ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = public.current_company_id()
    AND actor_employee_id = public.current_employee_id()
  );

-- 6. Prevent direct employee tampering with historical attendance dates/identity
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
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_attendance_self_update ON public.attendance_records;
CREATE TRIGGER trg_guard_attendance_self_update
  BEFORE UPDATE ON public.attendance_records
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_attendance_self_update();

-- =============================================================================
-- OPTIONAL FUTURE NOTE: Role Naming ('owner' vs 'company_owner')
-- -----------------------------------------------------------------------------
-- The live database schema (0001–0005) uses role values:
--   ('owner', 'hr_admin', 'employee')
-- To avoid breaking existing Owner accounts, this migration intentionally keeps
-- 'owner'. If you later decide to rename 'owner' -> 'company_owner', coordinate
-- the SQL migration below TOGETHER with updating server/ and src/ role checks
-- in the same deployment window:
--
--   -- UPDATE public.employees SET role = 'company_owner' WHERE role = 'owner';
--   -- ALTER TABLE public.employees DROP CONSTRAINT employees_role_check;
--   -- ALTER TABLE public.employees ADD CONSTRAINT employees_role_check
--   --   CHECK (role IN ('company_owner', 'hr_admin', 'employee'));
--   -- (Also update is_company_owner(), is_hr_or_owner(), guard_employee_self_update(),
--   --  and register_company_workspace() to reference 'company_owner'.)
-- =============================================================================
