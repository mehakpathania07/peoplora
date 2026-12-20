-- PEOPLORA Database Migration 0006: Safe Additive Enhancements
-- Target: Supabase PostgreSQL 15+
-- Non-destructive: Does NOT drop, reset, or overwrite any existing tables or rows.
-- Run after 0001_initial_schema.sql through 0005_user_consents.sql.

-- 1. Optional employee profile photo URL
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS photo_url TEXT NOT NULL DEFAULT '';

-- 2. Support 'late' status on attendance_records
ALTER TABLE public.attendance_records
  DROP CONSTRAINT IF EXISTS attendance_records_status_check;

ALTER TABLE public.attendance_records
  ADD CONSTRAINT attendance_records_status_check
  CHECK (status IN ('present', 'late', 'half_day', 'absent', 'on_leave'));

-- 3. Optional bonus field on salary_records
-- Adds bonus column safely without altering existing generated gross/net formulas unless absent.
ALTER TABLE public.salary_records
  ADD COLUMN IF NOT EXISTS bonus NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (bonus >= 0);

-- 4. Guard employee self-update trigger also allows updating photo_url? (Restricted to HR/Owner by default.)
-- No changes required to existing role constraint: employees.role remains ('owner', 'hr_admin', 'employee').
-- Note: In UI copy, 'owner' is labeled "Company Owner", 'hr_admin' is "HR / Admin", and 'employee' is "Employee".
