-- 0013_record_management_hardening.sql
-- Non-destructive, idempotent record-management hardening:
-- 1. Soft-delete / archive metadata columns on employees and job_openings
-- 2. Database-level trigger preventing deletion, demotion, or deactivation of the last active company_owner
-- 3. Stricter employees RLS policies aligned with canonical 'company_owner' role & history preservation
-- 4. Own-notification delete policy so users can safely clear their personal notifications

BEGIN;

-- 1. Optional archive metadata columns (nullable, zero impact on existing rows)
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS archived_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS archived_by text NULL REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS archive_reason text NULL;

ALTER TABLE public.job_openings
  ADD COLUMN IF NOT EXISTS archived_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS idx_employees_company_role_status
  ON public.employees (company_id, role, employment_status);

-- 2. Trigger: always keep at least one active company_owner per company
CREATE OR REPLACE FUNCTION public.guard_last_company_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  remaining_owners integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.role = 'company_owner' AND OLD.employment_status = 'active' THEN
      SELECT count(*)
        INTO remaining_owners
        FROM public.employees
       WHERE company_id = OLD.company_id
         AND id <> OLD.id
         AND role = 'company_owner'
         AND employment_status = 'active';

      IF remaining_owners = 0 THEN
        RAISE EXCEPTION 'Cannot delete the last active Company Owner. Transfer ownership first.'
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.role = 'company_owner'
       AND OLD.employment_status = 'active'
       AND (NEW.role <> 'company_owner' OR NEW.employment_status <> 'active') THEN
      SELECT count(*)
        INTO remaining_owners
        FROM public.employees
       WHERE company_id = OLD.company_id
         AND id <> OLD.id
         AND role = 'company_owner'
         AND employment_status = 'active';

      IF remaining_owners = 0 THEN
        RAISE EXCEPTION 'Cannot deactivate or demote the last active Company Owner. Transfer ownership first.'
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_last_company_owner ON public.employees;
CREATE TRIGGER trg_guard_last_company_owner
  BEFORE UPDATE OR DELETE ON public.employees
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_last_company_owner();

-- 3. Align employees INSERT/DELETE RLS policies with canonical 'company_owner' and preserve HR history
DROP POLICY IF EXISTS employees_insert_hr_owner ON public.employees;
CREATE POLICY employees_insert_hr_owner ON public.employees
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = public.current_company_id()
    AND (
      public.current_user_role() = 'company_owner'
      OR (
        public.current_user_role() = 'hr_admin'
        AND role = 'employee'
      )
    )
  );

DROP POLICY IF EXISTS employees_delete_owner ON public.employees;
CREATE POLICY employees_delete_owner ON public.employees
  FOR DELETE TO authenticated
  USING (
    company_id = public.current_company_id()
    AND public.current_user_role() = 'company_owner'
    AND role <> 'company_owner'
    AND NOT EXISTS (
      SELECT 1 FROM public.attendance_records ar WHERE ar.employee_id = employees.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.leave_requests lr WHERE lr.employee_id = employees.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.salary_records sr WHERE sr.employee_id = employees.id
    )
  );

-- 4. Allow users to delete ONLY their own notifications (never other users or audit logs)
GRANT DELETE ON TABLE public.notifications TO authenticated;

DROP POLICY IF EXISTS notifications_delete_own ON public.notifications;
CREATE POLICY notifications_delete_own ON public.notifications
  FOR DELETE TO authenticated
  USING (
    company_id = public.current_company_id()
    AND employee_id = public.current_employee_id()
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
