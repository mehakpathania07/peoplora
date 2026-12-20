-- PEOPLORA Database Migration 0004: Unique Constraints & Performance Indexes
-- Target: Supabase PostgreSQL 15+

-- Uniqueness within each company tenant
CREATE UNIQUE INDEX IF NOT EXISTS uq_departments_company_name
  ON public.departments (company_id, lower(trim(name)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_designations_company_title
  ON public.designations (company_id, lower(trim(title)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_locations_company_name
  ON public.locations (company_id, lower(trim(name)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_employees_company_code
  ON public.employees (company_id, upper(trim(employee_code)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_employees_company_email
  ON public.employees (company_id, lower(trim(email)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_employee_date
  ON public.attendance_records (company_id, employee_id, attendance_date);

CREATE UNIQUE INDEX IF NOT EXISTS uq_leave_types_company_code
  ON public.leave_types (company_id, upper(trim(code)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_leave_balances_employee_type_year
  ON public.leave_balances (company_id, employee_id, leave_type_id, year);

CREATE UNIQUE INDEX IF NOT EXISTS uq_salary_employee_month_year
  ON public.salary_records (company_id, employee_id, pay_month, pay_year);

-- Query performance indexes
CREATE INDEX IF NOT EXISTS idx_employees_company_status
  ON public.employees (company_id, employment_status);

CREATE INDEX IF NOT EXISTS idx_employees_company_department
  ON public.employees (company_id, department_id);

CREATE INDEX IF NOT EXISTS idx_employees_auth_user_id
  ON public.employees (auth_user_id);

CREATE INDEX IF NOT EXISTS idx_attendance_company_date
  ON public.attendance_records (company_id, attendance_date DESC);

CREATE INDEX IF NOT EXISTS idx_attendance_employee_date
  ON public.attendance_records (employee_id, attendance_date DESC);

CREATE INDEX IF NOT EXISTS idx_leave_requests_company_status
  ON public.leave_requests (company_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_leave_requests_employee
  ON public.leave_requests (employee_id, start_date DESC);

CREATE INDEX IF NOT EXISTS idx_holidays_company_date
  ON public.holidays (company_id, holiday_date ASC);

CREATE INDEX IF NOT EXISTS idx_job_openings_company_status
  ON public.job_openings (company_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_candidates_company_job_status
  ON public.candidates (company_id, job_opening_id, status);

CREATE INDEX IF NOT EXISTS idx_salary_records_company_period
  ON public.salary_records (company_id, pay_year DESC, pay_month DESC);

CREATE INDEX IF NOT EXISTS idx_announcements_company_created
  ON public.announcements (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_employee_unread
  ON public.notifications (employee_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_company_created
  ON public.audit_logs (company_id, created_at DESC);
