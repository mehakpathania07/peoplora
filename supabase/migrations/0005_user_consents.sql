-- PEOPLORA Database Migration 0005: User Consents & Notification Preferences
-- Target: Supabase PostgreSQL 15+
-- Run after 0001_initial_schema.sql through 0004_indexes_and_constraints.sql

-- 1. Record explicit Terms & Conditions and Privacy Policy acceptance
CREATE TABLE IF NOT EXISTS public.user_consents (
  id TEXT PRIMARY KEY,
  auth_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  terms_version TEXT NOT NULL CHECK (char_length(trim(terms_version)) BETWEEN 1 AND 32),
  privacy_version TEXT NOT NULL CHECK (char_length(trim(privacy_version)) BETWEEN 1 AND 32),
  consented_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_consents_user_versions
  ON public.user_consents (auth_user_id, terms_version, privacy_version);

CREATE INDEX IF NOT EXISTS idx_user_consents_auth_user
  ON public.user_consents (auth_user_id, consented_at DESC);

ALTER TABLE public.user_consents ENABLE ROW LEVEL SECURITY;

-- Users can read only their own consent history
DROP POLICY IF EXISTS user_consents_select_own ON public.user_consents;
CREATE POLICY user_consents_select_own ON public.user_consents
  FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid());

-- Users can insert only their own consent record
DROP POLICY IF EXISTS user_consents_insert_own ON public.user_consents;
CREATE POLICY user_consents_insert_own ON public.user_consents
  FOR INSERT TO authenticated
  WITH CHECK (auth_user_id = auth.uid());

-- 2. Optional notification preference on employee profile
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS email_notifications BOOLEAN NOT NULL DEFAULT TRUE;

-- 3. Update self-update guard trigger to allow employees to toggle their own email_notifications preference
-- (Already permitted since guard_employee_self_update only restricts protected identity/role/org columns.)
