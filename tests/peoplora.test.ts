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
  hashInvitationToken,
  isValidInvitationTokenFormat,
  maskEmail,
} from '../server/lib/invitations.ts';
import { buildWhatsAppInviteShareUrl, isSafeHttpUrl } from '../src/lib/inviteShare.ts';
import { createApiApp } from '../server/app.ts';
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
    RESEND_API_KEY: '',
    INVITE_FROM_EMAIL: '',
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
    ];

    for (const req of protectedRequests) {
      const res = await fetch(`${baseUrl}${req.path}`, { method: req.method });
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${req.method} ${req.path}`);
    }

    // Config status exposes boolean inviteEmailConfigured without leaking email/server secrets
    assert.equal(typeof statusJson.inviteEmailConfigured, 'boolean');
    assert.equal('RESEND_API_KEY' in statusJson, false);
    assert.equal('resendApiKey' in statusJson, false);

    // Public invitation verify rejects missing or malformed tokens cleanly
    const verifyMissingRes = await fetch(`${baseUrl}/api/invitations/verify`);
    assert.equal(verifyMissingRes.status, 400);
    const verifyShortRes = await fetch(`${baseUrl}/api/invitations/verify?token=abc`);
    assert.equal(verifyShortRes.status, 400);

    // Public invitation accept rejects weak password, mismatched confirmation, and malformed token
    const acceptWeakRes = await fetch(`${baseUrl}/api/invitations/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: generateInvitationToken(),
        email: 'user@company.in',
        password: '123',
        confirm_password: '123',
      }),
    });
    assert.equal(acceptWeakRes.status, 400);

    const acceptMismatchRes = await fetch(`${baseUrl}/api/invitations/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: generateInvitationToken(),
        email: 'user@company.in',
        password: 'StrongPassword123',
        confirm_password: 'DifferentPassword123',
      }),
    });
    assert.equal(acceptMismatchRes.status, 400);

    const acceptBadTokenRes = await fetch(`${baseUrl}/api/invitations/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: 'short-bad-token',
        email: 'user@company.in',
        password: 'StrongPassword123',
        confirm_password: 'StrongPassword123',
      }),
    });
    assert.equal(acceptBadTokenRes.status, 400);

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
    deriveInvitationStatus({ status: 'pending', expires_at: '2026-12-21T09:59:59Z' }, now),
    'expired'
  );
  assert.equal(deriveInvitationStatus({ status: 'accepted', expires_at: futureIso }, now), 'accepted');
  assert.equal(deriveInvitationStatus({ status: 'revoked', expires_at: futureIso }, now), 'revoked');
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

test('WhatsApp invitation share URLs encode HR/Admin and Employee links safely and reject unsafe protocols', () => {
  const inviteUrl = 'https://peoplora.example.com/accept-invite?token=abc_123';
  assert.equal(isSafeHttpUrl(inviteUrl), true);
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
  assert.ok(decodedHr.includes(inviteUrl));

  const empShare = buildWhatsAppInviteShareUrl({
    employeeName: 'Rohan Verma',
    companyName: 'Acme Corp',
    roleLabelText: 'Employee',
    inviteUrl,
  });
  assert.ok(empShare && empShare.startsWith('https://wa.me/?text='));
  assert.match(decodeURIComponent(empShare.replace('https://wa.me/?text=', '')), /Employee/);

  assert.equal(
    buildWhatsAppInviteShareUrl({
      employeeName: 'Bad',
      roleLabelText: 'Employee',
      inviteUrl: 'javascript:alert(1)',
    }),
    null
  );
});
