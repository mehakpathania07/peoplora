import type { Request, Response, NextFunction } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Company, Employee, UserRole } from '../../src/types/index.ts';
import { createAnonSupabaseClient, createUserSupabaseClient } from '../lib/supabase.ts';
import { ApiError } from '../lib/errors.ts';

export interface AuthenticatedContext {
  userId: string;
  email: string;
  emailVerified: boolean;
  accessToken: string;
  supabase: SupabaseClient;
  employee: Employee | null;
  company: Company | null;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedContext;
    }
  }
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new ApiError(401, 'Authentication required. Please sign in again.', 'UNAUTHORIZED');
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    throw new ApiError(401, 'Authentication token is missing.', 'UNAUTHORIZED');
  }
  return token;
}

export const ROLE_MISMATCH_MESSAGE =
  'Your account does not have access to this role. Please select your registered role.';

export const FORBIDDEN_EMPLOYEE_SELF_FIELDS = [
  'role',
  'company_id',
  'auth_user_id',
  'employee_code',
  'email',
  'department_id',
  'designation_id',
  'location_id',
  'shift_id',
  'manager_id',
  'joining_date',
  'employment_type',
  'employment_status',
] as const;

export function getRoleMismatchMessage(_expectedRole: UserRole): string {
  return ROLE_MISMATCH_MESSAGE;
}

/**
 * Rejects any request that explicitly supplies a company_id in body or query
 * that differs from the authenticated user's verified database company_id.
 */
export function assertNoForbiddenTenantOverride(
  req: { body?: unknown; query?: Record<string, unknown> },
  authenticatedCompanyId: string
): void {
  const queryCompany =
    typeof req.query?.company_id === 'string' ? req.query.company_id.trim() : '';
  if (queryCompany && queryCompany !== authenticatedCompanyId) {
    throw new ApiError(403, 'You do not have access to another company workspace.', 'TENANT_MISMATCH');
  }
  if (req.body && typeof req.body === 'object' && 'company_id' in req.body) {
    const rawBodyCompany = (req.body as { company_id?: unknown }).company_id;
    if (
      rawBodyCompany !== undefined &&
      rawBodyCompany !== null &&
      String(rawBodyCompany).trim() !== '' &&
      String(rawBodyCompany).trim() !== authenticatedCompanyId
    ) {
      throw new ApiError(403, 'You do not have access to another company workspace.', 'TENANT_MISMATCH');
    }
  }
}

/**
 * Explicitly rejects employees attempting to modify role, tenant, or HR-controlled fields.
 */
export function assertNoForbiddenSelfUpdateFields(body: unknown): void {
  if (!body || typeof body !== 'object') return;
  const record = body as Record<string, unknown>;
  for (const field of FORBIDDEN_EMPLOYEE_SELF_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(record, field)) {
      throw new ApiError(
        403,
        'Employees cannot modify protected profile fields or account roles.',
        'FORBIDDEN_FIELD'
      );
    }
  }
}

/**
 * Normalizes a role read from the database so pre-migration-0009 rows stored as
 * 'owner' map cleanly to the canonical 'company_owner' role without breaking live
 * accounts. Never used to accept untrusted role overrides from frontend payloads.
 */
export function normalizeStoredRole(rawRole: unknown): UserRole {
  if (rawRole === 'company_owner' || rawRole === 'owner') return 'company_owner';
  if (rawRole === 'hr_admin') return 'hr_admin';
  return 'employee';
}

/**
 * Strips private personal contact fields from other employees' records when viewed by a regular employee.
 */
export function sanitizeEmployeeForViewer<T extends { id: string }>(
  record: T,
  viewerRole: UserRole,
  viewerEmployeeId: string
): T {
  if (viewerRole === 'company_owner' || viewerRole === 'hr_admin' || record.id === viewerEmployeeId) {
    return record;
  }
  const clone = { ...record } as Record<string, unknown>;
  delete clone.phone;
  delete clone.address;
  delete clone.emergency_contact;
  delete clone.auth_user_id;
  return clone as T;
}

export function assertVerifiedUserAndRole(
  user: { email_confirmed_at?: string | null; confirmed_at?: string | null },
  employee: Employee | null,
  company: Company | null,
  expectedRole: UserRole
): { verified: true; workspace_exists: boolean; role: UserRole | null } {
  const isVerified = Boolean(user.email_confirmed_at || user.confirmed_at);
  if (!isVerified) {
    throw new ApiError(
      403,
      'Please verify your email address before signing in.',
      'EMAIL_NOT_VERIFIED'
    );
  }

  if (!employee || !company) {
    if (expectedRole !== 'company_owner') {
      throw new ApiError(403, ROLE_MISMATCH_MESSAGE, 'WORKSPACE_REQUIRED');
    }
    return {
      verified: true,
      workspace_exists: false,
      role: null,
    };
  }

  if (employee.employment_status !== 'active') {
    throw new ApiError(
      403,
      'Your employee account is inactive. Please contact HR.',
      'ACCOUNT_INACTIVE'
    );
  }

  const actualRole = normalizeStoredRole(employee.role);
  if (actualRole !== expectedRole) {
    throw new ApiError(403, ROLE_MISMATCH_MESSAGE, 'ROLE_MISMATCH');
  }

  return {
    verified: true,
    workspace_exists: true,
    role: actualRole,
  };
}

export async function requireSupabaseUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req);
    const anonClient = createAnonSupabaseClient();
    const { data, error } = await anonClient.auth.getUser(token);

    if (error || !data.user) {
      throw new ApiError(401, 'Your session has expired or is invalid. Please sign in again.', 'INVALID_SESSION');
    }

    const emailVerified = Boolean(data.user.email_confirmed_at || data.user.confirmed_at);
    if (!emailVerified) {
      throw new ApiError(
        403,
        'Please verify your email address before accessing your workspace.',
        'EMAIL_NOT_VERIFIED'
      );
    }

    const userClient = createUserSupabaseClient(token);
    const { data: employeeRow, error: empError } = await userClient
      .from('employees')
      .select('*')
      .eq('auth_user_id', data.user.id)
      .maybeSingle();

    if (empError) {
      console.error('[PEOPLORA Auth Lookup Error - employee]', empError.code, empError.message);
      if (empError.code === '42501') {
        throw new ApiError(
          503,
          'Workspace database permissions are missing. Please run migration 0010_grant_table_privileges.sql in your Supabase SQL Editor and try again.',
          'DATABASE_PERMISSION_ERROR'
        );
      }
      throw new ApiError(503, 'Unable to verify your workspace right now. Please try again.', 'DATABASE_UNAVAILABLE');
    }

    let companyRow: Company | null = null;
    if (employeeRow) {
      const { data: companyData, error: cmpError } = await userClient
        .from('companies')
        .select('*')
        .eq('id', employeeRow.company_id)
        .maybeSingle();
      if (cmpError) {
        console.error('[PEOPLORA Auth Lookup Error - company]', cmpError.code, cmpError.message);
        if (cmpError.code === '42501') {
          throw new ApiError(
            503,
            'Workspace database permissions are missing. Please run migration 0010_grant_table_privileges.sql in your Supabase SQL Editor and try again.',
            'DATABASE_PERMISSION_ERROR'
          );
        }
        throw new ApiError(503, 'Unable to load your company workspace right now. Please try again.', 'DATABASE_UNAVAILABLE');
      }
      companyRow = (companyData as Company | null) ?? null;
    }

    const normalizedEmployee = employeeRow
      ? ({ ...(employeeRow as Employee), role: normalizeStoredRole(employeeRow.role) } as Employee)
      : null;

    req.auth = {
      userId: data.user.id,
      email: (data.user.email || '').toLowerCase(),
      emailVerified,
      accessToken: token,
      supabase: userClient,
      employee: normalizedEmployee,
      company: companyRow,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireWorkspaceMember(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    next(new ApiError(401, 'Authentication required.', 'UNAUTHORIZED'));
    return;
  }
  if (!req.auth.emailVerified) {
    next(new ApiError(403, 'Please verify your email address before accessing your workspace.', 'EMAIL_NOT_VERIFIED'));
    return;
  }
  if (!req.auth.employee || !req.auth.company) {
    next(new ApiError(403, 'Please complete company workspace registration first.', 'WORKSPACE_REQUIRED'));
    return;
  }
  if (req.auth.employee.employment_status !== 'active') {
    next(new ApiError(403, 'Your employee account is inactive. Please contact HR.', 'ACCOUNT_INACTIVE'));
    return;
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth?.employee) {
      next(new ApiError(401, 'Authentication required.', 'UNAUTHORIZED'));
      return;
    }
    if (!allowedRoles.includes(req.auth.employee.role)) {
      next(new ApiError(403, 'You do not have permission to perform this action.', 'FORBIDDEN'));
      return;
    }
    next();
  };
}
