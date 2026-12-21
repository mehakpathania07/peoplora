import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { calculateInclusiveDays, createId, createWorkspaceSlug } from '../server/lib/ids.ts';
import { ApiError, mapDatabaseError } from '../server/lib/errors.ts';
import { buildServerAuthRedirectUrl, getCanonicalAppUrl } from '../server/lib/env.ts';
import {
  assertNoForbiddenSelfUpdateFields,
  assertNoForbiddenTenantOverride,
  assertVerifiedUserAndRole,
  normalizeStoredRole,
  requireRole,
  requireWorkspaceMember,
  ROLE_MISMATCH_MESSAGE,
  sanitizeEmployeeForViewer,
} from '../server/middleware/auth.ts';
import type { Request, Response } from 'express';
import {
  buildAuthRedirectUrl,
  mapAuthCallbackError,
  parseAuthCallbackParams,
  resolveAuthBaseUrl,
} from '../src/lib/authRedirect.ts';
import { formatINR, roleLabel } from '../src/lib/utils.ts';
import {
  assertCanInviteRole,
  buildAcceptInviteUrl,
  computeInvitationExpiry,
  deriveInvitationStatus,
  generateInvitationToken,
  getRequestPublicHost,
  hashInvitationToken,
  isValidInvitationTokenFormat,
  maskEmail,
  normalizeEmployeeCode,
} from '../server/lib/invitations.ts';
import {
  buildWhatsAppInviteShareUrl,
  extractInvitationTokenFromUrl,
  hasValidInviteTokenInUrl,
  isSafeHttpUrl,
} from '../src/lib/inviteShare.ts';
import {
  BRAND_ACCENT_PRESETS,
  DEFAULT_BRAND_ACCENT,
  applyBrandAccent,
  computeBrandAccentPalette,
  getContrastRatio,
  isValidHexColor,
  normalizeBrandAccent,
  pickReadableForeground,
} from '../src/lib/brandAccent.ts';
import ExcelJS from 'exceljs';
import {
  buildMonthlyReport,
  countInclusiveOverlapDays,
  countWorkingDaysInRange,
  getLatestCompletedMonth,
  sanitizeSpreadsheetCell,
} from '../server/lib/monthlyReport.ts';
import { buildMonthlyReportExcelBuffer } from '../server/lib/monthlyReportExcel.ts';
import { createApiApp } from '../server/app.ts';
import {
  assertCanArchiveOrDeleteEmployee,
  assertCanCancelLeaveRequest,
  assertCanChangeEmployeeRole,
  assertCanDeleteJobOpening,
  assertCanDeleteSalaryRecord,
  assertCanEditLeaveRequest,
} from '../server/lib/recordGuards.ts';
import type { Company, Employee, UserRole } from '../src/types/index.ts';

function runMiddleware(
  mw: (req: Request, res: Response, next: (err?: unknown) => void) => void,
  req: Partial<Request>
): unknown {
  let captured: unknown = undefined;
  mw(req as Request, {} as Response, (err?: unknown) => {
    captured = err ?? null;
  });
  return captured;
}

function makeCompany(id = 'cmp_test'): Company {
  return {
    id,
    name: 'Test Corp',
    email: 'hr@testcorp.in',
    industry: 'Information Technology',
    company_size: '20-50',
    country: 'India',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    working_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    brand_color: '#FF2D95',
    setup_completed: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };
}

function makeEmployee(
  role: Employee['role'],
  status: Employee['employment_status'] = 'active',
  overrides: Partial<Employee> = {}
): Employee {
  return {
    id: `emp_${role}`,
    company_id: 'cmp_test',
    auth_user_id: 'usr_test',
    employee_code: 'EMP-001',
    full_name: 'Test User',
    email: 'user@testcorp.in',
    phone: '+91 98765 43210',
    role,
    department_id: null,
    designation_id: null,
    location_id: null,
    shift_id: null,
    manager_id: null,
    joining_date: '2026-01-01',
    employment_type: 'full_time',
    employment_status: status,
    address: '123 Private Street, Mumbai',
    emergency_contact: 'Family +91 99999 00000',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

test('createId generates prefixed unique identifiers', () => {
  const a = createId('emp');
  const b = createId('emp');
  assert.match(a, /^emp_[0-9a-f]{16}$/);
  assert.notEqual(a, b);
});

test('createWorkspaceSlug generates unique URL-safe slugs for any company name', () => {
  const randomSuffix = Math.floor(100000 + Math.random() * 900000);
  const arbitraryName = `NovaOrbit Labs ${randomSuffix} Pvt. Ltd.`;
  const slugA = createWorkspaceSlug(arbitraryName);
  const slugB = createWorkspaceSlug(arbitraryName);
  assert.match(slugA, /^novaorbit-labs-\d{6}-pvt-ltd-[0-9a-f]{6}$/);
  assert.notEqual(slugA, slugB);

  const symbolSlug = createWorkspaceSlug('!!!');
  assert.match(symbolSlug, /^workspace-[0-9a-f]{6}$/);
});

test('normalizeStoredRole maps pre-0009 owner rows cleanly to company_owner', () => {
  assert.equal(normalizeStoredRole('company_owner'), 'company_owner');
  assert.equal(normalizeStoredRole('owner'), 'company_owner');
  assert.equal(normalizeStoredRole('hr_admin'), 'hr_admin');
  assert.equal(normalizeStoredRole('employee'), 'employee');
  assert.equal(normalizeStoredRole('unknown_value'), 'employee');
});

test('mapDatabaseError maps safe P0001 workspace exceptions cleanly', () => {
  const dup = mapDatabaseError(
    { code: 'P0001', message: 'WORKSPACE_EXISTS: An employee workspace profile already exists for this account.' },
    'Fallback'
  );
  assert.equal(dup.statusCode, 409);
  assert.equal(dup.code, 'WORKSPACE_EXISTS');

  const unverified = mapDatabaseError(
    { code: 'P0001', message: 'Please verify your email address before creating a company workspace.' },
    'Fallback'
  );
  assert.equal(unverified.statusCode, 403);
  assert.equal(unverified.code, 'EMAIL_NOT_VERIFIED');

  const internal = mapDatabaseError(
    { code: 'P0001', message: 'internal debug secret table info' },
    'Safe fallback message.'
  );
  assert.equal(internal.statusCode, 400);
  assert.equal(internal.message, 'Safe fallback message.');
});

test('calculateInclusiveDays computes inclusive calendar days and rejects invalid ranges', () => {
  assert.equal(calculateInclusiveDays('2026-12-01', '2026-12-01'), 1);
  assert.equal(calculateInclusiveDays('2026-12-01', '2026-12-05'), 5);
  assert.equal(calculateInclusiveDays('2026-12-10', '2026-12-05'), 0);
});

test('formatINR formats Indian rupee currency strings cleanly', () => {
  assert.equal(formatINR(50000), '₹50,000');
  assert.equal(formatINR(125000), '₹1,25,000');
});

test('roleLabel returns exact human-readable labels for the 3 roles', () => {
  assert.equal(roleLabel('company_owner'), 'Company Owner');
  assert.equal(roleLabel('owner'), 'Company Owner');
  assert.equal(roleLabel('hr_admin'), 'HR / Admin');
  assert.equal(roleLabel('employee'), 'Employee');
});

test('full 3x3 role impersonation matrix, email verification, and session refresh checks', () => {
  const company = makeCompany();
  const verifiedUser = { email_confirmed_at: '2026-12-01T10:00:00Z' };
  const unverifiedUser = { email_confirmed_at: null, confirmed_at: null };
  const roles: UserRole[] = ['company_owner', 'hr_admin', 'employee'];

  // Scenarios 1–7: Exhaustive 3x3 role matrix
  for (const actualRole of roles) {
    for (const selectedRole of roles) {
      if (actualRole === selectedRole) {
        const ok = assertVerifiedUserAndRole(
          verifiedUser,
          makeEmployee(actualRole),
          company,
          selectedRole
        );
        assert.deepEqual(ok, { verified: true, workspace_exists: true, role: actualRole });
      } else {
        assert.throws(
          () =>
            assertVerifiedUserAndRole(
              verifiedUser,
              makeEmployee(actualRole),
              company,
              selectedRole
            ),
          (err: unknown) =>
            err instanceof ApiError &&
            err.statusCode === 403 &&
            err.code === 'ROLE_MISMATCH' &&
            err.message === ROLE_MISMATCH_MESSAGE,
          `Expected rejection for actual=${actualRole}, selected=${selectedRole}`
        );
      }
    }
  }

  // Scenario 12: Unverified email attempting protected access
  assert.throws(
    () =>
      assertVerifiedUserAndRole(
        unverifiedUser,
        makeEmployee('company_owner'),
        company,
        'company_owner'
      ),
    (err: unknown) =>
      err instanceof ApiError && err.statusCode === 403 && err.code === 'EMAIL_NOT_VERIFIED'
  );
  const unverifiedMemberErr = runMiddleware(requireWorkspaceMember, {
    auth: {
      userId: 'usr_1',
      email: 'u@test.in',
      emailVerified: false,
      accessToken: 'tok',
      supabase: {} as never,
      employee: makeEmployee('company_owner'),
      company,
    },
  });
  assert.ok(unverifiedMemberErr instanceof ApiError);
  assert.equal(unverifiedMemberErr.statusCode, 403);
  assert.equal(unverifiedMemberErr.code, 'EMAIL_NOT_VERIFIED');

  // Inactive employee rejected
  assert.throws(
    () =>
      assertVerifiedUserAndRole(
        verifiedUser,
        makeEmployee('employee', 'inactive'),
        company,
        'employee'
      ),
    (err: unknown) =>
      err instanceof ApiError && err.statusCode === 403 && err.code === 'ACCOUNT_INACTIVE'
  );

  // Scenario 13: Session refresh after DB role demotion or deactivation rejects stale privilege
  const demotedEmployee = makeEmployee('employee');
  assert.throws(
    () => assertVerifiedUserAndRole(verifiedUser, demotedEmployee, company, 'company_owner'),
    (err: unknown) => err instanceof ApiError && err.statusCode === 403
  );
  const ownerOnlyErr = runMiddleware(requireRole('company_owner'), {
    auth: {
      userId: 'usr_1',
      email: 'u@test.in',
      emailVerified: true,
      accessToken: 'tok',
      supabase: {} as never,
      employee: demotedEmployee,
      company,
    },
  });
  assert.ok(ownerOnlyErr instanceof ApiError);
  assert.equal(ownerOnlyErr.statusCode, 403);

  // HR/Admin cannot invoke Owner-only middleware
  const hrOwnerErr = runMiddleware(requireRole('company_owner'), {
    auth: {
      userId: 'usr_hr',
      email: 'hr@test.in',
      emailVerified: true,
      accessToken: 'tok',
      supabase: {} as never,
      employee: makeEmployee('hr_admin'),
      company,
    },
  });
  assert.ok(hrOwnerErr instanceof ApiError);
  assert.equal(hrOwnerErr.statusCode, 403);

  // Pre-0009 DB role 'owner' matches selected 'company_owner' seamlessly
  const legacyOwnerRow = { ...makeEmployee('company_owner'), role: 'owner' as unknown as UserRole };
  const legacyOwnerResult = assertVerifiedUserAndRole(
    verifiedUser,
    legacyOwnerRow,
    company,
    'company_owner'
  );
  assert.deepEqual(legacyOwnerResult, {
    verified: true,
    workspace_exists: true,
    role: 'company_owner',
  });

  // First-company-owner onboarding without existing employee record -> allowed only for company_owner
  const onboardingOwner = assertVerifiedUserAndRole(verifiedUser, null, null, 'company_owner');
  assert.deepEqual(onboardingOwner, { verified: true, workspace_exists: false, role: null });
  for (const nonOwnerRole of ['employee', 'hr_admin'] as const) {
    assert.throws(
      () => assertVerifiedUserAndRole(verifiedUser, null, null, nonOwnerRole),
      (err: unknown) =>
        err instanceof ApiError &&
        err.statusCode === 403 &&
        err.code === 'WORKSPACE_REQUIRED' &&
        err.message === ROLE_MISMATCH_MESSAGE
    );
  }
});

test('tenant override, forged role, self-role-change, and colleague PII guards enforce isolation', () => {
  // Scenario 9: Direct API request with another company's ID (query or body)
  assert.doesNotThrow(() =>
    assertNoForbiddenTenantOverride({ query: { company_id: 'cmp_A' }, body: {} }, 'cmp_A')
  );
  assert.throws(
    () => assertNoForbiddenTenantOverride({ query: { company_id: 'cmp_B' } }, 'cmp_A'),
    (err: unknown) =>
      err instanceof ApiError && err.statusCode === 403 && err.code === 'TENANT_MISMATCH'
  );
  assert.throws(
    () => assertNoForbiddenTenantOverride({ body: { company_id: 'cmp_B' } }, 'cmp_A'),
    (err: unknown) =>
      err instanceof ApiError && err.statusCode === 403 && err.code === 'TENANT_MISMATCH'
  );

  // Scenario 8 & 11: Employee attempting to modify their own role or protected fields
  assert.doesNotThrow(() =>
    assertNoForbiddenSelfUpdateFields({ phone: '+91 90000 00000', address: 'New Address' })
  );
  for (const payload of [
    { role: 'company_owner' },
    { role: 'hr_admin' },
    { company_id: 'cmp_other' },
    { auth_user_id: 'usr_other' },
    { employment_status: 'active' },
  ]) {
    assert.throws(
      () => assertNoForbiddenSelfUpdateFields(payload),
      (err: unknown) =>
        err instanceof ApiError && err.statusCode === 403 && err.code === 'FORBIDDEN_FIELD'
    );
  }

  // Scenario 10: Colleague private contact info stripped for employees, retained for self & HR/Owner
  const colleague = makeEmployee('employee', 'active', { id: 'emp_colleague' });
  const viewByOtherEmployee = sanitizeEmployeeForViewer(
    colleague,
    'employee',
    'emp_me'
  ) as unknown as Record<string, unknown>;
  assert.equal('phone' in viewByOtherEmployee, false);
  assert.equal('address' in viewByOtherEmployee, false);
  assert.equal('emergency_contact' in viewByOtherEmployee, false);
  assert.equal('auth_user_id' in viewByOtherEmployee, false);
  assert.equal(viewByOtherEmployee.full_name, colleague.full_name);

  const viewOwn = sanitizeEmployeeForViewer(colleague, 'employee', 'emp_colleague');
  assert.equal(viewOwn.phone, colleague.phone);
  assert.equal(viewOwn.address, colleague.address);

  const viewByHr = sanitizeEmployeeForViewer(colleague, 'hr_admin', 'emp_hr');
  assert.equal(viewByHr.phone, colleague.phone);
});

test('email verification and reset redirect URLs never leak localhost in production', () => {
  const baseEnv = {
    PORT: 3000,
    SUPABASE_URL: '',
    SUPABASE_ANON_KEY: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
    INVITE_EXPIRY_HOURS: 72,
  };

  // Production with valid APP_URL
  assert.equal(
    getCanonicalAppUrl({ ...baseEnv, NODE_ENV: 'production', APP_URL: 'https://peoplora.example.com/some/path' }),
    'https://peoplora.example.com'
  );
  assert.equal(
    buildServerAuthRedirectUrl('/auth/callback?type=invite', {
      ...baseEnv,
      NODE_ENV: 'production',
      APP_URL: 'https://peoplora.example.com',
    }),
    'https://peoplora.example.com/auth/callback?type=invite'
  );

  // Production with accidentally configured localhost APP_URL must ignore localhost
  assert.equal(
    getCanonicalAppUrl({ ...baseEnv, NODE_ENV: 'production', APP_URL: 'http://localhost:3000' }),
    ''
  );
  assert.equal(
    buildServerAuthRedirectUrl('/auth/callback?type=invite', {
      ...baseEnv,
      NODE_ENV: 'production',
      APP_URL: 'http://localhost:3000',
    }),
    undefined
  );

  // Development fallback uses localhost:3000
  assert.equal(
    buildServerAuthRedirectUrl('/auth/callback?type=invite', {
      ...baseEnv,
      NODE_ENV: 'development',
      APP_URL: '',
    }),
    'http://localhost:3000/auth/callback?type=invite'
  );

  // Client redirect helper blocks localhost APP_URL on production hostnames
  assert.equal(
    resolveAuthBaseUrl({
      configuredAppUrl: 'http://localhost:3000',
      windowOrigin: 'https://peoplora.example.com',
      windowHostname: 'peoplora.example.com',
    }),
    'https://peoplora.example.com'
  );
  assert.equal(
    buildAuthRedirectUrl(
      '/auth/callback',
      { type: 'signup' },
      {
        configuredAppUrl: 'https://peoplora.example.com',
        windowOrigin: 'https://peoplora.example.com',
        windowHostname: 'peoplora.example.com',
      }
    ),
    'https://peoplora.example.com/auth/callback?type=signup'
  );
  assert.equal(
    buildAuthRedirectUrl(
      '/auth/callback',
      { type: 'recovery' },
      {
        configuredAppUrl: '',
        windowOrigin: 'http://localhost:3000',
        windowHostname: 'localhost',
      }
    ),
    'http://localhost:3000/auth/callback?type=recovery'
  );
});

test('parseAuthCallbackParams and mapAuthCallbackError handle valid, expired, and invalid links', () => {
  const pkce = parseAuthCallbackParams('https://peoplora.example.com/auth/callback?code=abc123&type=signup');
  assert.equal(pkce.isCallbackPath, true);
  assert.equal(pkce.hasAuthParams, true);
  assert.equal(pkce.code, 'abc123');
  assert.equal(pkce.type, 'signup');

  const tokenHash = parseAuthCallbackParams(
    'https://peoplora.example.com/auth/callback?token_hash=xyz789&type=recovery'
  );
  assert.equal(tokenHash.tokenHash, 'xyz789');
  assert.equal(tokenHash.type, 'recovery');

  const expiredHash = parseAuthCallbackParams(
    'https://peoplora.example.com/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
  );
  assert.equal(expiredHash.hasAuthParams, true);
  assert.equal(expiredHash.errorCode, 'otp_expired');
  assert.match(mapAuthCallbackError(expiredHash.errorCode, expiredHash.errorDescription), /expired/i);

  assert.match(mapAuthCallbackError('invalid_token', 'Invalid link'), /invalid/i);
  assert.match(mapAuthCallbackError('', 'Token has already been used'), /already been used/i);
});

test('mapDatabaseError never leaks raw internal PostgreSQL error messages', () => {
  const mapped = mapDatabaseError(
    { code: '42P01', message: 'relation "secret_internal_table" does not exist' },
    'Safe user message.'
  );
  assert.ok(mapped instanceof ApiError);
  assert.equal(mapped.message, 'Safe user message.');
  assert.equal(mapped.message.includes('secret_internal_table'), false);

  assert.equal(mapDatabaseError({ code: '23505', message: 'dup key' }, 'fallback').statusCode, 409);
  assert.equal(mapDatabaseError({ code: '42501', message: 'denied' }, 'fallback').statusCode, 403);
  assert.equal(mapDatabaseError({ code: 'PGRST116', message: 'none' }, 'fallback').statusCode, 404);
});

test('Express API enforces auth after logout, security headers, safe CORS, and clean 404s', async () => {
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const statusRes = await fetch(`${baseUrl}/api/config/status`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(statusRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    const allowOrigin = statusRes.headers.get('access-control-allow-origin');
    assert.notEqual(allowOrigin, '*');
    assert.equal(allowOrigin, null);

    // Malformed X-Forwarded-Host must never be reflected into CORS
    const spoofRes = await fetch(`${baseUrl}/api/config/status`, {
      headers: {
        Origin: 'https://attacker.example',
        'X-Forwarded-Host': 'attacker.example/evil',
      },
    });
    assert.equal(spoofRes.headers.get('access-control-allow-origin'), null);

    const statusJson = (await statusRes.json()) as Record<string, unknown>;
    assert.equal(typeof statusJson.supabaseConfigured, 'boolean');
    assert.equal(typeof statusJson.appUrl, 'string');
    assert.equal('serviceRoleKey' in statusJson, false);
    assert.equal('SUPABASE_SERVICE_ROLE_KEY' in statusJson, false);

    // Unknown API route returns clean JSON 404
    const notFoundRes = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(notFoundRes.status, 404);
    const notFoundJson = (await notFoundRes.json()) as Record<string, unknown>;
    assert.equal(notFoundJson.code, 'NOT_FOUND');

    // Malformed JSON returns 400 rather than leaking stack traces
    const badJsonRes = await fetch(`${baseUrl}/api/workspace/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(badJsonRes.status, 400);

    // Scenario 14: Protected endpoints require valid Bearer authentication (401 after logout)
    const protectedRequests: Array<{ method: string; path: string }> = [
      { method: 'GET', path: '/api/auth/me' },
      { method: 'POST', path: '/api/auth/verify-role' },
      { method: 'GET', path: '/api/dashboard' },
      { method: 'GET', path: '/api/employees' },
      { method: 'POST', path: '/api/employees' },
      { method: 'PATCH', path: '/api/employees/emp_self' },
      { method: 'GET', path: '/api/attendance' },
      { method: 'POST', path: '/api/attendance/check-in' },
      { method: 'GET', path: '/api/leaves' },
      { method: 'POST', path: '/api/leaves/apply' },
      { method: 'GET', path: '/api/recruitment/jobs' },
      { method: 'GET', path: '/api/recruitment/candidates' },
      { method: 'PATCH', path: '/api/recruitment/candidates/can_test' },
      { method: 'GET', path: '/api/salaries' },
      { method: 'GET', path: '/api/salaries?employee_id=emp_other' },
      { method: 'GET', path: '/api/audit-logs' },
      { method: 'GET', path: '/api/consents/me' },
      { method: 'GET', path: '/api/notifications' },
      { method: 'GET', path: '/api/invitations' },
      { method: 'POST', path: '/api/invitations' },
      { method: 'POST', path: '/api/invitations/inv_test/revoke' },
      { method: 'POST', path: '/api/invitations/complete' },
      { method: 'PATCH', path: '/api/workspace' },
      { method: 'GET', path: '/api/reports/monthly' },
      { method: 'GET', path: '/api/reports/monthly?month=11&year=2026' },
      { method: 'GET', path: '/api/reports/monthly/export/excel?month=11&year=2026' },
      { method: 'GET', path: '/api/employees/emp_test/details' },
      { method: 'POST', path: '/api/employees/emp_test/archive' },
      { method: 'DELETE', path: '/api/employees/emp_test' },
      { method: 'PATCH', path: '/api/workspace/departments/dept_test' },
      { method: 'GET', path: '/api/workspace/departments/dept_test/dependencies' },
      { method: 'DELETE', path: '/api/recruitment/jobs/job_test' },
      { method: 'DELETE', path: '/api/recruitment/candidates/can_test' },
      { method: 'PATCH', path: '/api/leaves/lr_test' },
      { method: 'DELETE', path: '/api/notifications/ntf_test' },
      { method: 'DELETE', path: '/api/notifications/read' },
    ];

    for (const req of protectedRequests) {
      const res = await fetch(`${baseUrl}${req.path}`, { method: req.method });
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${req.method} ${req.path}`);
    }

    // Config status must not expose removed Resend fields or server secrets
    assert.equal('inviteEmailConfigured' in statusJson, false);
    assert.equal('RESEND_API_KEY' in statusJson, false);
    assert.equal('INVITE_FROM_EMAIL' in statusJson, false);
    assert.equal('resendApiKey' in statusJson, false);

    // Public invitation verify rejects missing or malformed tokens cleanly
    const verifyMissingRes = await fetch(`${baseUrl}/api/invitations/verify`);
    assert.equal(verifyMissingRes.status, 400);
    const verifyShortRes = await fetch(`${baseUrl}/api/invitations/verify?token=abc`);
    assert.equal(verifyShortRes.status, 400);

    // Public invitation claim rejects missing employee_code, weak password, mismatched confirmation, and malformed token
    const claimMissingCodeRes = await fetch(`${baseUrl}/api/invitations/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: generateInvitationToken(),
        email: 'user@company.in',
        password: 'StrongPassword123',
        confirm_password: 'StrongPassword123',
      }),
    });
    assert.equal(claimMissingCodeRes.status, 400);

    const claimWeakRes = await fetch(`${baseUrl}/api/invitations/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: generateInvitationToken(),
        employee_code: 'EMP-002',
        email: 'user@company.in',
        password: '123',
        confirm_password: '123',
      }),
    });
    assert.equal(claimWeakRes.status, 400);

    const claimMismatchRes = await fetch(`${baseUrl}/api/invitations/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: generateInvitationToken(),
        employee_code: 'EMP-002',
        email: 'user@company.in',
        password: 'StrongPassword123',
        confirm_password: 'DifferentPassword123',
      }),
    });
    assert.equal(claimMismatchRes.status, 400);

    const claimBadTokenRes = await fetch(`${baseUrl}/api/invitations/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: 'short-bad-token',
        employee_code: 'EMP-002',
        email: 'user@company.in',
        password: 'StrongPassword123',
        confirm_password: 'StrongPassword123',
      }),
    });
    assert.equal(claimBadTokenRes.status, 400);

    // Empty Bearer token must also fail with 401
    const emptyBearerRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer ' },
    });
    assert.equal(emptyBearerRes.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test('invitation tokens are CSPRNG, hashed with SHA-256, and enforce strict expiry statuses', () => {
  const tokA = generateInvitationToken();
  const tokB = generateInvitationToken();
  assert.notEqual(tokA, tokB);
  assert.equal(isValidInvitationTokenFormat(tokA), true);
  assert.equal(isValidInvitationTokenFormat('short'), false);
  assert.equal(isValidInvitationTokenFormat(`${tokA}!$%`), false);

  const hashA = hashInvitationToken(tokA);
  const hashB = hashInvitationToken(tokB);
  assert.match(hashA, /^[0-9a-f]{64}$/);
  assert.notEqual(hashA, tokA);
  assert.notEqual(hashA, hashB);
  assert.equal(hashInvitationToken(tokA), hashA);

  const now = Date.parse('2026-12-21T10:00:00Z');
  const futureIso = computeInvitationExpiry(24, now);
  assert.equal(Date.parse(futureIso) - now, 24 * 3_600_000);
  // Out-of-range expiry safely falls back to 72 hours
  const clampedIso = computeInvitationExpiry(9999, now);
  assert.equal(Date.parse(clampedIso) - now, 72 * 3_600_000);

  assert.equal(deriveInvitationStatus({ status: 'pending', expires_at: futureIso }, now), 'pending');
  assert.equal(
    deriveInvitationStatus({ status: 'awaiting_verification', expires_at: futureIso }, now),
    'awaiting_verification'
  );
  assert.equal(
    deriveInvitationStatus({ status: 'awaiting_verification', expires_at: '2026-12-21T09:59:59Z' }, now),
    'expired'
  );
  assert.equal(
    deriveInvitationStatus({ status: 'pending', expires_at: '2026-12-21T09:59:59Z' }, now),
    'expired'
  );
  assert.equal(deriveInvitationStatus({ status: 'accepted', expires_at: futureIso }, now), 'accepted');
  assert.equal(deriveInvitationStatus({ status: 'revoked', expires_at: futureIso }, now), 'revoked');

  assert.equal(normalizeEmployeeCode('  emp-002 '), 'EMP-002');
  assert.equal(normalizeEmployeeCode('Hr-10'), 'HR-10');
});

test('invitation role hierarchy strictly blocks company_owner invites and privilege escalation', () => {
  // Company Owner can invite hr_admin or employee, NEVER company_owner
  assert.equal(assertCanInviteRole('company_owner', 'hr_admin'), 'hr_admin');
  assert.equal(assertCanInviteRole('company_owner', 'employee'), 'employee');
  assert.equal(assertCanInviteRole('owner', 'hr_admin'), 'hr_admin');

  for (const forbiddenTarget of ['company_owner', 'owner']) {
    assert.throws(
      () => assertCanInviteRole('company_owner', forbiddenTarget),
      (err: unknown) =>
        err instanceof ApiError && err.statusCode === 403 && err.code === 'FORBIDDEN_INVITE_ROLE'
    );
  }

  // HR/Admin can invite employee only — never hr_admin or company_owner
  assert.equal(assertCanInviteRole('hr_admin', 'employee'), 'employee');
  for (const forbiddenTarget of ['hr_admin', 'company_owner', 'owner']) {
    assert.throws(
      () => assertCanInviteRole('hr_admin', forbiddenTarget),
      (err: unknown) =>
        err instanceof ApiError && err.statusCode === 403 && err.code === 'FORBIDDEN_INVITE_ROLE'
    );
  }

  // Regular Employee cannot invite anyone and is blocked from HR/Owner middleware
  assert.throws(
    () => assertCanInviteRole('employee', 'employee'),
    (err: unknown) => err instanceof ApiError && err.statusCode === 403
  );
  const empBlockedErr = runMiddleware(requireRole('company_owner', 'hr_admin'), {
    auth: {
      userId: 'usr_emp',
      email: 'emp@test.in',
      emailVerified: true,
      accessToken: 'tok',
      supabase: {} as never,
      employee: makeEmployee('employee'),
      company: makeCompany(),
    },
  });
  assert.ok(empBlockedErr instanceof ApiError);
  assert.equal(empBlockedErr.statusCode, 403);
});

test('invitation email masking and link builder avoid PII leaks and unsafe hosts', () => {
  assert.equal(maskEmail('mehak@company.in'), 'm***k@company.in');
  assert.equal(maskEmail('ab@company.in'), 'a***@company.in');
  assert.equal(maskEmail('invalid'), '***');

  const tok = generateInvitationToken();
  const validUrl = buildAcceptInviteUrl(tok, 'app.peoplora.in');
  assert.ok(validUrl && validUrl.includes('/accept-invite?token='));
  assert.equal(buildAcceptInviteUrl(tok, 'evil.com/path?x=1'), validUrl);
});

test('WhatsApp invitation share URLs encode HR/Admin and Employee links safely and reject unsafe or tokenless URLs', () => {
  const token = generateInvitationToken();
  const inviteUrl = `https://peoplora.example.com/accept-invite?token=${token}`;
  assert.equal(isSafeHttpUrl(inviteUrl), true);
  assert.equal(hasValidInviteTokenInUrl(inviteUrl), true);
  assert.equal(hasValidInviteTokenInUrl('https://peoplora.example.com/accept-invite'), false);
  assert.equal(hasValidInviteTokenInUrl('https://peoplora.example.com/accept-invite?token=short'), false);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl(''), false);

  const hrShare = buildWhatsAppInviteShareUrl({
    employeeName: 'Ananya Sharma',
    companyName: 'Acme Corp',
    roleLabelText: 'HR / Admin',
    inviteUrl,
    expiresDate: '24 Dec 2026',
  });
  assert.ok(hrShare && hrShare.startsWith('https://wa.me/?text='));
  const decodedHr = decodeURIComponent(hrShare.replace('https://wa.me/?text=', ''));
  assert.match(decodedHr, /Ananya Sharma/);
  assert.match(decodedHr, /Acme Corp/);
  assert.match(decodedHr, /HR \/ Admin/);
  assert.match(decodedHr, /single-use link/i);
  assert.match(decodedHr, /Employee ID/i);
  assert.match(decodedHr, /shared separately/i);
  assert.equal(/EMP-\d+/i.test(decodedHr), false);
  assert.ok(decodedHr.includes(inviteUrl));
  assert.equal(extractInvitationTokenFromUrl(inviteUrl), token);

  const empShare = buildWhatsAppInviteShareUrl({
    employeeName: 'Rohan Verma',
    companyName: 'Acme Corp',
    roleLabelText: 'Employee',
    inviteUrl,
  });
  assert.ok(empShare && empShare.startsWith('https://wa.me/?text='));
  const decodedEmp = decodeURIComponent(empShare.replace('https://wa.me/?text=', ''));
  assert.match(decodedEmp, /Employee/);
  assert.equal(/EMP-\d+/i.test(decodedEmp), false);
  assert.ok(decodedEmp.includes(inviteUrl));

  // Bare URL without security token must never produce a broken WhatsApp link
  assert.equal(
    buildWhatsAppInviteShareUrl({
      employeeName: 'Missing Token',
      roleLabelText: 'Employee',
      inviteUrl: 'https://peoplora.example.com/accept-invite',
    }),
    null
  );

  assert.equal(
    buildWhatsAppInviteShareUrl({
      employeeName: 'Bad',
      roleLabelText: 'Employee',
      inviteUrl: 'javascript:alert(1)',
    }),
    null
  );
});

test('invitation token URL builder and parser preserve tokens across proxies, trailing slashes, and encoding', () => {
  const token = generateInvitationToken();
  const baseEnv = {
    PORT: 3000,
    SUPABASE_URL: '',
    SUPABASE_ANON_KEY: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
    INVITE_EXPIRY_HOURS: 72,
  };

  // Invalid or empty tokens must never produce an /accept-invite URL
  assert.equal(buildAcceptInviteUrl('', 'app.peoplora.in', { ...baseEnv, NODE_ENV: 'production', APP_URL: 'https://app.peoplora.in' }), null);
  assert.equal(buildAcceptInviteUrl('short', 'app.peoplora.in', { ...baseEnv, NODE_ENV: 'production', APP_URL: 'https://app.peoplora.in' }), null);

  // Unset APP_URL uses validated request host rather than leaking localhost:3000
  assert.equal(
    buildAcceptInviteUrl(token, 'preview.peoplora.in', { ...baseEnv, NODE_ENV: 'development', APP_URL: '' }),
    `https://preview.peoplora.in/accept-invite?token=${encodeURIComponent(token)}`
  );

  // Localhost APP_URL in dev yields to non-local request host when present
  assert.equal(
    buildAcceptInviteUrl(token, 'preview.peoplora.in', { ...baseEnv, NODE_ENV: 'development', APP_URL: 'http://localhost:3000' }),
    `https://preview.peoplora.in/accept-invite?token=${encodeURIComponent(token)}`
  );

  // Production APP_URL takes precedence over Host header (prevents Host-header poisoning)
  assert.equal(
    buildAcceptInviteUrl(token, 'evil.example.com', { ...baseEnv, NODE_ENV: 'production', APP_URL: 'https://app.peoplora.in' }),
    `https://app.peoplora.in/accept-invite?token=${encodeURIComponent(token)}`
  );

  // getRequestPublicHost prefers valid x-forwarded-host and rejects malformed hosts
  assert.equal(
    getRequestPublicHost({
      'x-forwarded-host': 'ais-pre.example.com, proxy.internal',
      host: '127.0.0.1:3000',
    }),
    'ais-pre.example.com'
  );
  assert.equal(
    getRequestPublicHost({
      'x-forwarded-host': 'evil.com/path?x=1',
      host: 'app.peoplora.in',
    }),
    'app.peoplora.in'
  );

  // extractInvitationTokenFromUrl handles standard, trailing slash, encoded, punctuation, and hash variants
  assert.equal(extractInvitationTokenFromUrl(`https://app.peoplora.in/accept-invite?token=${token}`), token);
  assert.equal(extractInvitationTokenFromUrl(`https://app.peoplora.in/accept-invite/?token=${token}`), token);
  assert.equal(extractInvitationTokenFromUrl(`https://app.peoplora.in/accept-invite?token=${encodeURIComponent(encodeURIComponent(token))}`), token);
  assert.equal(extractInvitationTokenFromUrl(`https://app.peoplora.in/accept-invite?token=${token}.`), token);
  assert.equal(extractInvitationTokenFromUrl(`https://app.peoplora.in/accept-invite#?token=${token}`), token);
  assert.equal(extractInvitationTokenFromUrl('https://app.peoplora.in/accept-invite'), '');
  assert.equal(extractInvitationTokenFromUrl('https://app.peoplora.in/accept-invite?token=too-short'), '');
});

test('brand accent engine validates hex colors safely and normalizes to uppercase', () => {
  assert.equal(isValidHexColor('#007ba7'), true);
  assert.equal(isValidHexColor('  #ff2d95  '), true);
  assert.equal(isValidHexColor('#FFF'), false);
  assert.equal(isValidHexColor('007BA7'), false);
  assert.equal(isValidHexColor('red; background:url(javascript:alert(1))'), false);
  assert.equal(isValidHexColor('var(--evil)'), false);
  assert.equal(isValidHexColor(null), false);

  assert.equal(normalizeBrandAccent(' #007ba7 '), '#007BA7');
  assert.equal(normalizeBrandAccent('#zzzzzz'), DEFAULT_BRAND_ACCENT);
  assert.equal(normalizeBrandAccent('red; color: blue'), DEFAULT_BRAND_ACCENT);
  assert.equal(normalizeBrandAccent(undefined), DEFAULT_BRAND_ACCENT);
});

test('brand accent palette guarantees accessible contrast across presets and edge colors', () => {
  const testColors = [
    ...BRAND_ACCENT_PRESETS.map((p) => p.hex),
    '#FACC15', // bright yellow
    '#FAFAFA', // near-white
    '#1E1B4B', // deep navy
    '#000000', // pure black
  ];

  for (const hex of testColors) {
    const palette = computeBrandAccentPalette(hex);
    assert.equal(palette.hex, hex);
    assert.ok(
      getContrastRatio(palette.textLight, '#F6F1F3') >= 4.5,
      `Expected >=4.5:1 light-surface text contrast for ${hex}, got ${getContrastRatio(palette.textLight, '#F6F1F3').toFixed(2)}`
    );
    assert.ok(
      getContrastRatio(palette.textDark, '#1A101D') >= 4.5,
      `Expected >=4.5:1 dark-surface text contrast for ${hex}, got ${getContrastRatio(palette.textDark, '#1A101D').toFixed(2)}`
    );
    assert.ok(
      getContrastRatio(palette.onAccent, palette.hex) >= 3.0,
      `Expected readable foreground contrast on ${hex}`
    );
  }

  assert.equal(pickReadableForeground('#FACC15'), '#100B13');
  assert.equal(pickReadableForeground('#1E1B4B'), '#FFFFFF');
  assert.equal(pickReadableForeground('#007BA7'), '#FFFFFF');
  assert.equal(pickReadableForeground('#059669'), '#100B13');
  assert.ok(getContrastRatio('#100B13', '#059669') > getContrastRatio('#FFFFFF', '#059669'));
});

test('applyBrandAccent writes all centralized CSS custom properties and ignores unsafe input', () => {
  const vars = new Map<string, string>();
  const mockTarget = {
    style: {
      setProperty(name: string, value: string) {
        vars.set(name, value);
      },
    },
  } as unknown as HTMLElement;

  const applied = applyBrandAccent('#0d9488', { targetEl: mockTarget });
  assert.equal(applied.hex, '#0D9488');
  assert.equal(vars.get('--brand-accent'), '#0D9488');
  assert.equal(vars.get('--brand-accent-rgb'), '13, 148, 136');
  assert.ok(vars.has('--brand-accent-light'));
  assert.ok(vars.has('--brand-accent-dark'));
  assert.ok(vars.has('--brand-accent-hover'));
  assert.ok(vars.has('--brand-accent-on'));
  assert.ok(vars.has('--brand-accent-text-light'));
  assert.ok(vars.has('--brand-accent-text-dark'));
  assert.ok(vars.has('--brand-accent-soft'));
  assert.ok(vars.has('--brand-accent-soft-dark'));
  assert.ok(vars.has('--brand-accent-border'));
  assert.ok(vars.has('--brand-accent-border-strong'));
  assert.ok(vars.has('--brand-accent-ring'));
  assert.ok(vars.has('--brand-accent-glow'));
  assert.equal(vars.size, 14);

  applyBrandAccent('not-a-color; injection', { targetEl: mockTarget });
  assert.equal(vars.get('--brand-accent'), DEFAULT_BRAND_ACCENT);
});

test('monthly report helpers handle year boundaries, working days, holidays, and leave clamping', () => {
  assert.deepEqual(getLatestCompletedMonth('2026-01-15'), { month: 12, year: 2025 });
  assert.deepEqual(getLatestCompletedMonth('2026-12-21'), { month: 11, year: 2026 });

  // Nov 2026 has 21 Mon-Fri days; excluding 1 weekday holiday gives 20
  const holidays = new Set(['2026-11-12']);
  assert.equal(
    countWorkingDaysInRange('2026-11-01', '2026-11-30', ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], holidays),
    20
  );

  // Multi-month leave (Nov 28 - Dec 3) clamps cleanly to each month without double-counting
  assert.equal(countInclusiveOverlapDays('2026-11-28', '2026-12-03', '2026-11-01', '2026-11-30'), 3);
  assert.equal(countInclusiveOverlapDays('2026-11-28', '2026-12-03', '2026-12-01', '2026-12-31'), 3);

  // Spreadsheet formula injection neutralization
  assert.equal(sanitizeSpreadsheetCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(sanitizeSpreadsheetCell('+1+1'), "'+1+1");
  assert.equal(sanitizeSpreadsheetCell('@evil'), "'@evil");
  assert.equal(sanitizeSpreadsheetCell('Engineering'), 'Engineering');
});

test('buildMonthlyReport calculates accurate deduplicated metrics and distinguishes missing data from zero', () => {
  const baseCompany = {
    id: 'cmp_rpt',
    name: '=Apex Corp',
    country: 'India',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    working_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    brand_color: '#007BA7',
  };

  // Empty period must report null rates/payroll (never fake 0%)
  const emptyReport = buildMonthlyReport({
    company: baseCompany,
    month: 11,
    year: 2026,
    canViewSalary: true,
    employees: [],
    attendanceCurrent: [],
    attendancePrevious: [],
    leavesRange: [],
    holidaysCurrent: [],
    holidaysPrevious: [],
    salariesRange: [],
    generatedAt: '2026-12-21T10:00:00Z',
  });
  assert.equal(emptyReport.attendance.has_data, false);
  assert.equal(emptyReport.attendance.attendance_pct, null);
  assert.equal(emptyReport.overview.average_attendance_pct, null);
  assert.equal(emptyReport.salary?.has_data, false);
  assert.equal(emptyReport.salary?.total_net, null);
  assert.equal(emptyReport.salary?.payroll_status, 'missing');

  // Populated report with duplicate attendance, late arrival, half day, cross-month leave, and invalid salary row
  const report = buildMonthlyReport({
    company: baseCompany,
    month: 11,
    year: 2026,
    canViewSalary: true,
    employees: [
      {
        id: 'emp_1',
        employee_code: 'EMP-001',
        full_name: 'Aarav Rao',
        department_id: 'd1',
        department_name: 'Engineering',
        employment_type: 'full_time',
        employment_status: 'active',
        joining_date: '2026-01-10',
        updated_at: '2026-01-10T00:00:00Z',
      },
      {
        id: 'emp_2',
        employee_code: 'EMP-002',
        full_name: 'Meera Nair',
        department_id: 'd2',
        department_name: 'People Ops',
        employment_type: 'contract',
        employment_status: 'active',
        joining_date: '2026-11-16', // mid-month joiner
        updated_at: '2026-11-16T00:00:00Z',
      },
    ],
    attendanceCurrent: [
      // Duplicate record for emp_1 on same day -> latest updated_at wins ('late')
      { id: 'a1', employee_id: 'emp_1', attendance_date: '2026-11-02', status: 'absent', updated_at: '2026-11-02T09:00:00Z' },
      { id: 'a2', employee_id: 'emp_1', attendance_date: '2026-11-02', status: 'late', updated_at: '2026-11-02T10:00:00Z' },
      { id: 'a3', employee_id: 'emp_1', attendance_date: '2026-11-03', status: 'present', updated_at: '2026-11-03T09:00:00Z' },
      { id: 'a4', employee_id: 'emp_1', attendance_date: '2026-11-04', status: 'half_day', updated_at: '2026-11-04T09:00:00Z' },
      { id: 'a5', employee_id: 'emp_1', attendance_date: '2026-11-05', status: 'absent', updated_at: '2026-11-05T09:00:00Z' },
    ],
    attendancePrevious: [
      { id: 'p1', employee_id: 'emp_1', attendance_date: '2026-10-05', status: 'present' },
    ],
    leavesRange: [
      {
        id: 'lr_1',
        employee_id: 'emp_1',
        leave_type_id: 'lt_1',
        leave_type_name: 'Casual Leave',
        leave_type_code: 'CL',
        start_date: '2026-11-29',
        end_date: '2026-12-02',
        total_days: 4,
        status: 'approved',
      },
      // Duplicate leave id should not double-count
      {
        id: 'lr_1',
        employee_id: 'emp_1',
        leave_type_id: 'lt_1',
        leave_type_name: 'Casual Leave',
        leave_type_code: 'CL',
        start_date: '2026-11-29',
        end_date: '2026-12-02',
        total_days: 4,
        status: 'approved',
      },
    ],
    holidaysCurrent: [
      { id: 'h1', name: 'Company Day', holiday_date: '2026-11-12', holiday_type: 'company' },
      { id: 'h2', name: 'Optional Festival', holiday_date: '2026-11-13', holiday_type: 'optional' },
    ],
    holidaysPrevious: [],
    salariesRange: [
      {
        id: 's1',
        employee_id: 'emp_1',
        pay_month: 11,
        pay_year: 2026,
        basic_salary: 60000,
        hra: 20000,
        other_allowances: 10000,
        deductions: 5000,
        gross_salary: 90000,
        net_salary: 85000,
        payment_status: 'paid',
      },
      // Invalid negative net salary must be ignored
      {
        id: 's_bad',
        employee_id: 'emp_2',
        pay_month: 11,
        pay_year: 2026,
        basic_salary: 1000,
        hra: 0,
        other_allowances: 0,
        deductions: 5000,
        gross_salary: 1000,
        net_salary: -4000,
        payment_status: 'draft',
      },
      {
        id: 's_prev',
        employee_id: 'emp_1',
        pay_month: 10,
        pay_year: 2026,
        basic_salary: 55000,
        hra: 20000,
        other_allowances: 5000,
        deductions: 5000,
        gross_salary: 80000,
        net_salary: 75000,
        payment_status: 'paid',
      },
    ],
    generatedAt: '2026-12-21T10:00:00Z',
  });

  // Working days: Nov 2026 has 21 Mon-Fri days minus 1 mandatory holiday (optional excluded) = 20
  assert.equal(report.period.total_working_days, 20);
  assert.equal(report.attendance.records_count, 4);
  assert.equal(report.attendance.late_arrivals, 1);
  assert.equal(report.attendance.present_days, 2); // on-time + late
  assert.equal(report.attendance.half_days, 1);
  assert.equal(report.attendance.absent_days, 1);
  // Weighted present = 2 + 0.5 = 2.5 out of 4 logged = 62.5%
  assert.equal(report.attendance.attendance_pct, 62.5);
  assert.equal(report.overview.comparisons.attendance_pct_delta, -37.5);

  // Mid-month joiner should have fewer expected working days than full-month employee
  const emp1Att = report.attendance.employees.find((e) => e.employee_id === 'emp_1');
  const emp2Att = report.attendance.employees.find((e) => e.employee_id === 'emp_2');
  assert.equal(emp1Att?.expected_working_days, 20);
  assert.ok((emp2Att?.expected_working_days ?? 99) < 20);

  // Leave clamped strictly to Nov 29-30 = 2 days, deduplicated to 1 request
  assert.equal(report.leave.total_requests, 1);
  assert.equal(report.leave.approved_days_in_month, 2);

  // Employee headcount & new joiner
  assert.equal(report.employees.total_active_employees, 2);
  assert.equal(report.employees.new_joiners_count, 1);

  // Salary excludes invalid negative row, matches previous month comparison
  assert.equal(report.salary?.records_count, 1);
  assert.equal(report.salary?.total_net, 85000);
  assert.equal(report.salary?.payroll_status, 'paid');
  assert.equal(report.overview.comparisons.payroll_net_delta, 10000);

  // Employee permission gate hides salary completely
  const noSalaryReport = buildMonthlyReport({
    company: baseCompany,
    month: 11,
    year: 2026,
    canViewSalary: false,
    employees: [],
    attendanceCurrent: [],
    attendancePrevious: [],
    leavesRange: [],
    holidaysCurrent: [],
    holidaysPrevious: [],
    salariesRange: [
      {
        id: 's1',
        employee_id: 'emp_1',
        pay_month: 11,
        pay_year: 2026,
        basic_salary: 60000,
        hra: 0,
        other_allowances: 0,
        deductions: 0,
        gross_salary: 60000,
        net_salary: 60000,
        payment_status: 'paid',
      },
    ],
  });
  assert.equal(noSalaryReport.permissions.can_view_salary, false);
  assert.equal(noSalaryReport.salary, null);
  assert.equal(noSalaryReport.overview.total_net_payroll, null);
});

test('Excel report export creates expected sheets, gates Salary Summary, and sanitizes formulas', async () => {
  const mkReport = (canViewSalary: boolean) =>
    buildMonthlyReport({
      company: {
        id: 'cmp_xls',
        name: '=Malicious Corp',
        country: 'India',
        timezone: 'Asia/Kolkata',
        currency: 'INR',
        working_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        brand_color: '#8B2D8A',
      },
      month: 11,
      year: 2026,
      canViewSalary,
      employees: [
        {
          id: 'emp_1',
          employee_code: 'EMP-001',
          full_name: '+Formula User',
          department_id: 'd1',
          department_name: 'Engineering',
          employment_type: 'full_time',
          employment_status: 'active',
          joining_date: '2026-01-10',
          updated_at: '2026-01-10T00:00:00Z',
        },
      ],
      attendanceCurrent: [
        { id: 'a1', employee_id: 'emp_1', attendance_date: '2026-11-02', status: 'present' },
      ],
      attendancePrevious: [],
      leavesRange: [],
      holidaysCurrent: [],
      holidaysPrevious: [],
      salariesRange: [
        {
          id: 's1',
          employee_id: 'emp_1',
          pay_month: 11,
          pay_year: 2026,
          basic_salary: 50000,
          hra: 10000,
          other_allowances: 0,
          deductions: 2000,
          gross_salary: 60000,
          net_salary: 58000,
          payment_status: 'paid',
        },
      ],
      generatedAt: '2026-12-21T10:00:00Z',
    });

  // Authorized workbook includes Salary Summary (5 sheets)
  const bufFull = await buildMonthlyReportExcelBuffer(mkReport(true));
  const wbFull = new ExcelJS.Workbook();
  await wbFull.xlsx.load(bufFull as unknown as ExcelJS.Buffer);
  assert.deepEqual(
    wbFull.worksheets.map((ws) => ws.name),
    ['Monthly Overview', 'Attendance', 'Leave', 'Employees', 'Salary Summary']
  );
  // Formula-like company name is neutralized
  const titleVal = String(wbFull.getWorksheet('Monthly Overview')?.getCell('A1').value || '');
  assert.equal(titleVal.startsWith("'="), true);

  // Unauthorized workbook excludes Salary Summary (4 sheets)
  const bufNoSal = await buildMonthlyReportExcelBuffer(mkReport(false));
  const wbNoSal = new ExcelJS.Workbook();
  await wbNoSal.xlsx.load(bufNoSal as unknown as ExcelJS.Buffer);
  assert.deepEqual(
    wbNoSal.worksheets.map((ws) => ws.name),
    ['Monthly Overview', 'Attendance', 'Leave', 'Employees']
  );
});

test('Reports API middleware blocks employee role from company-wide reports and prevents cross-company override', () => {
  const empErr = runMiddleware(requireRole('company_owner', 'hr_admin'), {
    auth: {
      userId: 'usr_emp',
      email: 'emp@test.in',
      emailVerified: true,
      accessToken: 'tok',
      supabase: {} as never,
      employee: makeEmployee('employee'),
      company: makeCompany('cmp_A'),
    },
  });
  assert.ok(empErr instanceof ApiError);
  assert.equal(empErr.statusCode, 403);

  assert.throws(
    () => assertNoForbiddenTenantOverride({ query: { company_id: 'cmp_B' } }, 'cmp_A'),
    (err: unknown) =>
      err instanceof ApiError && err.statusCode === 403 && err.code === 'TENANT_MISMATCH'
  );
});

test('recordGuards enforce employee archive, owner protection, and role-change rules', () => {
  // Employees cannot deactivate, archive, or delete anyone
  const empAttempt = assertCanArchiveOrDeleteEmployee({
    actorRole: 'employee',
    actorId: 'emp_1',
    targetRole: 'employee',
    targetId: 'emp_2',
    activeOwnerCount: 1,
    action: 'archive',
  });
  assert.equal(empAttempt.allowed, false);
  assert.equal(empAttempt.status, 403);
  assert.equal(empAttempt.code, 'FORBIDDEN');

  // HR/Admin cannot manage hr_admin or company_owner accounts
  for (const targetRole of ['hr_admin', 'company_owner'] as const) {
    const res = assertCanArchiveOrDeleteEmployee({
      actorRole: 'hr_admin',
      actorId: 'hr_1',
      targetRole,
      targetId: 'target_1',
      activeOwnerCount: 2,
      action: 'archive',
    });
    assert.equal(res.allowed, false);
    assert.equal(res.status, 403);
  }

  // HR/Admin CAN archive a regular employee
  assert.equal(
    assertCanArchiveOrDeleteEmployee({
      actorRole: 'hr_admin',
      actorId: 'hr_1',
      targetRole: 'employee',
      targetId: 'emp_2',
      activeOwnerCount: 1,
      action: 'archive',
    }).allowed,
    true
  );

  // Self-action blocked for HR (400) and requires owner process for Owner (403)
  const hrSelf = assertCanArchiveOrDeleteEmployee({
    actorRole: 'hr_admin',
    actorId: 'hr_1',
    targetRole: 'hr_admin',
    targetId: 'hr_1',
    activeOwnerCount: 1,
    action: 'deactivate',
  });
  assert.equal(hrSelf.allowed, false);
  assert.equal(hrSelf.status, 400);
  assert.equal(hrSelf.code, 'SELF_ACTION_BLOCKED');

  const ownerSelf = assertCanArchiveOrDeleteEmployee({
    actorRole: 'company_owner',
    actorId: 'own_1',
    targetRole: 'company_owner',
    targetId: 'own_1',
    activeOwnerCount: 2,
    action: 'delete',
  });
  assert.equal(ownerSelf.allowed, false);
  assert.equal(ownerSelf.status, 403);
  assert.equal(ownerSelf.code, 'OWNER_DELETE_PROCESS_REQUIRED');

  // Last active company_owner cannot be deactivated, archived, or deleted
  const lastOwner = assertCanArchiveOrDeleteEmployee({
    actorRole: 'company_owner',
    actorId: 'own_actor',
    targetRole: 'company_owner',
    targetId: 'own_last',
    activeOwnerCount: 1,
    action: 'archive',
  });
  assert.equal(lastOwner.allowed, false);
  assert.equal(lastOwner.status, 409);
  assert.equal(lastOwner.code, 'LAST_COMPANY_OWNER');

  // Direct delete of another owner requires separate secure ownership transfer process
  const deleteOtherOwner = assertCanArchiveOrDeleteEmployee({
    actorRole: 'company_owner',
    actorId: 'own_1',
    targetRole: 'company_owner',
    targetId: 'own_2',
    activeOwnerCount: 2,
    action: 'delete',
  });
  assert.equal(deleteOtherOwner.allowed, false);
  assert.equal(deleteOtherOwner.status, 403);
  assert.equal(deleteOtherOwner.code, 'OWNER_DELETE_PROCESS_REQUIRED');

  // Company Owner CAN archive hr_admin or employee
  assert.equal(
    assertCanArchiveOrDeleteEmployee({
      actorRole: 'company_owner',
      actorId: 'own_1',
      targetRole: 'hr_admin',
      targetId: 'hr_1',
      activeOwnerCount: 1,
      action: 'archive',
    }).allowed,
    true
  );

  // Role change guards: non-owner blocked, self-demotion blocked, last-owner demotion blocked
  assert.equal(
    assertCanChangeEmployeeRole({
      actorRole: 'hr_admin',
      actorId: 'hr_1',
      targetRole: 'employee',
      targetId: 'emp_2',
      nextRole: 'hr_admin',
      activeOwnerCount: 1,
    }).status,
    403
  );
  assert.equal(
    assertCanChangeEmployeeRole({
      actorRole: 'company_owner',
      actorId: 'own_1',
      targetRole: 'company_owner',
      targetId: 'own_1',
      nextRole: 'hr_admin',
      activeOwnerCount: 2,
    }).code,
    'SELF_ROLE_CHANGE_BLOCKED'
  );
  const demoteLast = assertCanChangeEmployeeRole({
    actorRole: 'company_owner',
    actorId: 'own_1',
    targetRole: 'company_owner',
    targetId: 'own_2',
    nextRole: 'hr_admin',
    activeOwnerCount: 1,
  });
  assert.equal(demoteLast.allowed, false);
  assert.equal(demoteLast.status, 409);
  assert.equal(demoteLast.code, 'LAST_COMPANY_OWNER');
});

test('recordGuards protect job openings with candidates, paid salaries, and non-pending leaves', () => {
  // Job opening deletion blocked when linked candidates exist
  assert.equal(assertCanDeleteJobOpening(0).allowed, true);
  const jobWithCandidates = assertCanDeleteJobOpening(3);
  assert.equal(jobWithCandidates.allowed, false);
  assert.equal(jobWithCandidates.status, 409);
  assert.equal(jobWithCandidates.code, 'HAS_DEPENDENCIES');

  // Salary deletion: Owner only, and paid records are audit-locked
  assert.equal(assertCanDeleteSalaryRecord('draft', 'hr_admin').status, 403);
  assert.equal(assertCanDeleteSalaryRecord('draft', 'employee').status, 403);
  const paidLock = assertCanDeleteSalaryRecord('paid', 'company_owner');
  assert.equal(paidLock.allowed, false);
  assert.equal(paidLock.status, 409);
  assert.equal(paidLock.code, 'PAID_RECORD_LOCKED');
  assert.equal(assertCanDeleteSalaryRecord('draft', 'company_owner').allowed, true);
  assert.equal(assertCanDeleteSalaryRecord('verified', 'company_owner').allowed, true);

  // Leave edit: requester only, pending only
  assert.equal(
    assertCanEditLeaveRequest({
      actorRole: 'employee',
      actorEmployeeId: 'emp_1',
      leaveEmployeeId: 'emp_1',
      status: 'pending',
    }).allowed,
    true
  );
  assert.equal(
    assertCanEditLeaveRequest({
      actorRole: 'employee',
      actorEmployeeId: 'emp_1',
      leaveEmployeeId: 'emp_1',
      status: 'approved',
    }).status,
    409
  );
  assert.equal(
    assertCanEditLeaveRequest({
      actorRole: 'hr_admin',
      actorEmployeeId: 'hr_1',
      leaveEmployeeId: 'emp_1',
      status: 'pending',
    }).status,
    403
  );

  // Leave cancel: pending only, requester or HR/Owner
  assert.equal(
    assertCanCancelLeaveRequest({
      actorRole: 'employee',
      actorEmployeeId: 'emp_1',
      leaveEmployeeId: 'emp_1',
      status: 'pending',
    }).allowed,
    true
  );
  assert.equal(
    assertCanCancelLeaveRequest({
      actorRole: 'hr_admin',
      actorEmployeeId: 'hr_1',
      leaveEmployeeId: 'emp_1',
      status: 'pending',
    }).allowed,
    true
  );
  assert.equal(
    assertCanCancelLeaveRequest({
      actorRole: 'employee',
      actorEmployeeId: 'emp_2',
      leaveEmployeeId: 'emp_1',
      status: 'pending',
    }).status,
    403
  );
  assert.equal(
    assertCanCancelLeaveRequest({
      actorRole: 'company_owner',
      actorEmployeeId: 'own_1',
      leaveEmployeeId: 'emp_1',
      status: 'approved',
    }).status,
    409
  );
});
