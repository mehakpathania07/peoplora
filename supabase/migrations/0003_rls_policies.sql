-- PEOPLORA Database Migration 0003: Row Level Security (RLS) Policies
-- Strict multi-tenant isolation by company_id and 3-role RBAC (owner, hr_admin, employee).

-- Enable RLS on all 17 company-related tables
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.designations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_openings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- COMPANIES
CREATE POLICY companies_select_own ON public.companies
  FOR SELECT TO authenticated
  USING (id = public.current_company_id());

CREATE POLICY companies_update_owner ON public.companies
  FOR UPDATE TO authenticated
  USING (id = public.current_company_id() AND public.is_company_owner())
  WITH CHECK (id = public.current_company_id() AND public.is_company_owner());

-- DEPARTMENTS
CREATE POLICY departments_select_company ON public.departments
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());

CREATE POLICY departments_manage_hr_owner ON public.departments
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND public.is_hr_or_owner())
  WITH CHECK (company_id = public.current_company_id() AND public.is_hr_or_owner());

-- DESIGNATIONS
CREATE POLICY designations_select_company ON public.designations
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());

CREATE POLICY designations_manage_hr_owner ON public.designations
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND public.is_hr_or_owner())
  WITH CHECK (company_id = public.current_company_id() AND public.is_hr_or_owner());

-- LOCATIONS
CREATE POLICY locations_select_company ON public.locations
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());

CREATE POLICY locations_manage_hr_owner ON public.locations
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND public.is_hr_or_owner())
  WITH CHECK (company_id = public.current_company_id() AND public.is_hr_or_owner());

-- SHIFTS
CREATE POLICY shifts_select_company ON public.shifts
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());

CREATE POLICY shifts_manage_hr_owner ON public.shifts
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND public.is_hr_or_owner())
  WITH CHECK (company_id = public.current_company_id() AND public.is_hr_or_owner());

-- EMPLOYEES
CREATE POLICY employees_select_company ON public.employees
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());

CREATE POLICY employees_insert_hr_owner ON public.employees
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = public.current_company_id()
    AND public.is_hr_or_owner()
    AND (role <> 'owner' OR public.is_company_owner())
  );

CREATE POLICY employees_update_self_or_hr ON public.employees
  FOR UPDATE TO authenticated
  USING (
    company_id = public.current_company_id()
    AND (id = public.current_employee_id() OR public.is_hr_or_owner())
  )
  WITH CHECK (
    company_id = public.current_company_id()
    AND (id = public.current_employee_id() OR public.is_hr_or_owner())
  );

CREATE POLICY employees_delete_owner ON public.employees
  FOR DELETE TO authenticated
  USING (
    company_id = public.current_company_id()
    AND public.is_company_owner()
    AND id <> public.current_employee_id()
  );

-- ATTENDANCE RECORDS
CREATE POLICY attendance_select_own_or_hr ON public.attendance_records
  FOR SELECT TO authenticated
  USING (
    company_id = public.current_company_id()
    AND (employee_id = public.current_employee_id() OR public.is_hr_or_owner())
  );

CREATE POLICY attendance_insert_own_or_hr ON public.attendance_records
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = public.current_company_id()
    AND (employee_id = public.current_employee_id() OR public.is_hr_or_owner())
  );

CREATE POLICY attendance_update_own_or_hr ON public.attendance_records
  FOR UPDATE TO authenticated
  USING (
    company_id = public.current_company_id()
    AND (employee_id = public.current_employee_id() OR public.is_hr_or_owner())
  )
  WITH CHECK (
    company_id = public.current_company_id()
    AND (employee_id = public.current_employee_id() OR public.is_hr_or_owner())
  );

-- LEAVE TYPES
CREATE POLICY leave_types_select_company ON public.leave_types
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());

CREATE POLICY leave_types_manage_hr_owner ON public.leave_types
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND public.is_hr_or_owner())
  WITH CHECK (company_id = public.current_company_id() AND public.is_hr_or_owner());

-- LEAVE BALANCES
CREATE POLICY leave_balances_select_own_or_hr ON public.leave_balances
  FOR SELECT TO authenticated
  USING (
    company_id = public.current_company_id()
    AND (employee_id = public.current_employee_id() OR public.is_hr_or_owner())
  );

CREATE POLICY leave_balances_manage_hr_owner ON public.leave_balances
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND public.is_hr_or_owner())
  WITH CHECK (company_id = public.current_company_id() AND public.is_hr_or_owner());

-- LEAVE REQUESTS
CREATE POLICY leave_requests_select_own_or_hr ON public.leave_requests
  FOR SELECT TO authenticated
  USING (
    company_id = public.current_company_id()
    AND (employee_id = public.current_employee_id() OR public.is_hr_or_owner())
  );

CREATE POLICY leave_requests_insert_self ON public.leave_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = public.current_company_id()
    AND employee_id = public.current_employee_id()
    AND status = 'pending'
  );

CREATE POLICY leave_requests_update_hr_or_cancel_own ON public.leave_requests
  FOR UPDATE TO authenticated
  USING (
    company_id = public.current_company_id()
    AND (public.is_hr_or_owner() OR (employee_id = public.current_employee_id() AND status = 'pending'))
  )
  WITH CHECK (
    company_id = public.current_company_id()
    AND (public.is_hr_or_owner() OR (employee_id = public.current_employee_id() AND status = 'cancelled'))
  );

-- HOLIDAYS
CREATE POLICY holidays_select_company ON public.holidays
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());

CREATE POLICY holidays_manage_hr_owner ON public.holidays
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND public.is_hr_or_owner())
  WITH CHECK (company_id = public.current_company_id() AND public.is_hr_or_owner());

-- JOB OPENINGS (HR/Admin & Owner only)
CREATE POLICY job_openings_manage_hr_owner ON public.job_openings
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND public.is_hr_or_owner())
  WITH CHECK (company_id = public.current_company_id() AND public.is_hr_or_owner());

-- CANDIDATES (HR/Admin & Owner only)
CREATE POLICY candidates_manage_hr_owner ON public.candidates
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND public.is_hr_or_owner())
  WITH CHECK (company_id = public.current_company_id() AND public.is_hr_or_owner());

-- SALARY RECORDS (Employees view own only; HR/Admin & Owner manage all in company)
CREATE POLICY salary_records_select_own_or_hr ON public.salary_records
  FOR SELECT TO authenticated
  USING (
    company_id = public.current_company_id()
    AND (employee_id = public.current_employee_id() OR public.is_hr_or_owner())
  );

CREATE POLICY salary_records_manage_hr_owner ON public.salary_records
  FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id() AND public.is_hr_or_owner());

CREATE POLICY salary_records_update_hr_owner ON public.salary_records
  FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id() AND public.is_hr_or_owner())
  WITH CHECK (company_id = public.current_company_id() AND public.is_hr_or_owner());

CREATE POLICY salary_records_delete_owner ON public.salary_records
  FOR DELETE TO authenticated
  USING (company_id = public.current_company_id() AND public.is_company_owner());

-- ANNOUNCEMENTS
CREATE POLICY announcements_select_company ON public.announcements
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());

CREATE POLICY announcements_manage_hr_owner ON public.announcements
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND public.is_hr_or_owner())
  WITH CHECK (company_id = public.current_company_id() AND public.is_hr_or_owner());

-- NOTIFICATIONS
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated
  USING (
    company_id = public.current_company_id()
    AND employee_id = public.current_employee_id()
  );

CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (
    company_id = public.current_company_id()
    AND employee_id = public.current_employee_id()
  )
  WITH CHECK (
    company_id = public.current_company_id()
    AND employee_id = public.current_employee_id()
  );

CREATE POLICY notifications_insert_company ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id() AND public.is_hr_or_owner());

-- AUDIT LOGS (Owner & HR read; system/API writes scoped to company)
CREATE POLICY audit_logs_select_hr_owner ON public.audit_logs
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id() AND public.is_hr_or_owner());

CREATE POLICY audit_logs_insert_company ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id());
