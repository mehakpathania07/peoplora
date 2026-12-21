-- =============================================================================
-- PEOPLORA Migration 0010 — Explicit Least-Privilege Table & Function Grants
-- =============================================================================
-- Fixes PostgreSQL/PostgREST error:
--   42501: permission denied for table employees (and related workspace tables)
--
-- WHY THIS HAPPENS:
-- Migrations 0001–0009 enable Row Level Security (RLS) and create policies for
-- the `authenticated` role, but newer hardened Supabase PostgreSQL instances
-- do NOT automatically grant base table privileges to `authenticated` on tables
-- created via SQL migrations. PostgreSQL checks table GRANT privileges BEFORE
-- evaluating RLS policies, causing error 42501 until explicitly granted.
--
-- SECURITY:
-- - Grants ONLY the minimum required DML privileges to `authenticated`.
-- - Keeps RLS policies 100% enforced on every row (tenant isolation + 3 roles).
-- - Explicitly revokes ALL access from `anon` and `PUBLIC` on private HR tables.
-- - Keeps `audit_logs` and `user_consents` append-only (no UPDATE/DELETE).
-- - Safe and idempotent: does not drop tables, alter data, or weaken RLS.
-- =============================================================================

-- 1. Schema usage for authenticated users and server-side service_role
GRANT USAGE ON SCHEMA public TO authenticated, service_role;

-- 2. Revoke all direct access from unauthenticated roles on private PEOPLORA tables
DO $$
DECLARE
  tbl TEXT;
  all_tables TEXT[] := ARRAY[
    'companies',
    'departments',
    'designations',
    'locations',
    'shifts',
    'employees',
    'attendance_records',
    'leave_types',
    'leave_balances',
    'leave_requests',
    'holidays',
    'job_openings',
    'candidates',
    'salary_records',
    'announcements',
    'notifications',
    'audit_logs',
    'user_consents'
  ];
BEGIN
  FOREACH tbl IN ARRAY all_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon;', tbl);
      EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', tbl);
    END IF;
  END LOOP;
END;
$$;

-- 3. Grant least-privilege table permissions to `authenticated`
--    (Every query remains strictly filtered by RLS policies & company_id.)
DO $$
DECLARE
  grant_spec RECORD;
BEGIN
  FOR grant_spec IN
    SELECT * FROM (VALUES
      -- Tenant root: created exclusively via SECURITY DEFINER register_company_workspace()
      ('companies',          'SELECT, UPDATE'),
      -- Org catalogs & HR records
      ('departments',        'SELECT, INSERT, UPDATE, DELETE'),
      ('designations',       'SELECT, INSERT, UPDATE, DELETE'),
      ('locations',          'SELECT, INSERT, UPDATE, DELETE'),
      ('shifts',             'SELECT, INSERT, UPDATE, DELETE'),
      ('employees',          'SELECT, INSERT, UPDATE, DELETE'),
      ('attendance_records', 'SELECT, INSERT, UPDATE'),
      ('leave_types',        'SELECT, INSERT, UPDATE, DELETE'),
      ('leave_balances',     'SELECT, INSERT, UPDATE, DELETE'),
      ('leave_requests',     'SELECT, INSERT, UPDATE'),
      ('holidays',           'SELECT, INSERT, UPDATE, DELETE'),
      ('job_openings',       'SELECT, INSERT, UPDATE, DELETE'),
      ('candidates',         'SELECT, INSERT, UPDATE, DELETE'),
      ('salary_records',     'SELECT, INSERT, UPDATE, DELETE'),
      ('announcements',      'SELECT, INSERT, UPDATE, DELETE'),
      ('notifications',      'SELECT, INSERT, UPDATE'),
      -- Append-only logs (never UPDATE or DELETE by end users)
      ('audit_logs',         'SELECT, INSERT'),
      ('user_consents',      'SELECT, INSERT')
    ) AS t(table_name, privs)
  LOOP
    IF to_regclass(format('public.%I', grant_spec.table_name)) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated;', grant_spec.table_name);
      EXECUTE format('GRANT %s ON TABLE public.%I TO authenticated;', grant_spec.privs, grant_spec.table_name);
    END IF;
  END LOOP;
END;
$$;

-- 4. Grant EXECUTE on RLS helper functions & workspace registration RPC to `authenticated`
--    (Revoked from PUBLIC and anon so unauthenticated callers cannot invoke them.)
DO $$
DECLARE
  sig TEXT;
  fn_signatures TEXT[] := ARRAY[
    'public.is_email_verified()',
    'public.current_employee_id()',
    'public.current_company_id()',
    'public.current_user_role()',
    'public.is_company_owner()',
    'public.is_hr_or_owner()',
    'public.register_company_workspace(text,text,text,text,text,text,text,text,text,text)',
    'public.register_company_workspace(text,text,text,text,text,text,text,text,text,text,text)'
  ];
BEGIN
  FOREACH sig IN ARRAY fn_signatures LOOP
    IF to_regprocedure(sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon;', sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role;', sig);
    END IF;
  END LOOP;
END;
$$;

-- 5. Ask PostgREST to reload schema and permission cache immediately
NOTIFY pgrst, 'reload schema';
