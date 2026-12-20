import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { calculateInclusiveDays, createId } from '../server/lib/ids.ts';
import { ApiError, mapDatabaseError } from '../server/lib/errors.ts';
import { formatINR, roleLabel } from '../src/lib/utils.ts';
import { createApiApp } from '../server/app.ts';

test('createId generates prefixed unique identifiers', () => {
  const a = createId('emp');
  const b = createId('emp');
  assert.match(a, /^emp_[0-9a-f]{16}$/);
  assert.notEqual(a, b);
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
  assert.equal(roleLabel('owner'), 'Company Owner');
  assert.equal(roleLabel('hr_admin'), 'HR / Admin');
  assert.equal(roleLabel('employee'), 'Employee');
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

test('Express API enforces auth, security headers, safe CORS, and clean 404s', async () => {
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

    // Protected endpoints require valid Bearer authentication
    const protectedRequests: Array<{ method: string; path: string }> = [
      { method: 'GET', path: '/api/auth/me' },
      { method: 'POST', path: '/api/auth/verify-role' },
      { method: 'GET', path: '/api/dashboard' },
      { method: 'GET', path: '/api/employees' },
      { method: 'POST', path: '/api/employees' },
      { method: 'GET', path: '/api/attendance' },
      { method: 'POST', path: '/api/attendance/check-in' },
      { method: 'GET', path: '/api/leaves' },
      { method: 'POST', path: '/api/leaves/apply' },
      { method: 'GET', path: '/api/recruitment/jobs' },
      { method: 'GET', path: '/api/recruitment/candidates' },
      { method: 'PATCH', path: '/api/recruitment/candidates/can_test' },
      { method: 'GET', path: '/api/salaries' },
      { method: 'GET', path: '/api/audit-logs' },
      { method: 'GET', path: '/api/consents/me' },
      { method: 'GET', path: '/api/notifications' },
    ];

    for (const req of protectedRequests) {
      const res = await fetch(`${baseUrl}${req.path}`, { method: req.method });
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${req.method} ${req.path}`);
    }
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});
