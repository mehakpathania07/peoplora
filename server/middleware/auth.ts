import type { Request, Response, NextFunction } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Company, Employee, UserRole } from '../../src/types/index.ts';
import { createAnonSupabaseClient, createUserSupabaseClient } from '../lib/supabase.ts';
import { ApiError } from '../lib/errors.ts';

export interface AuthenticatedContext {
  userId: string;
  email: string;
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

export async function requireSupabaseUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req);
    const anonClient = createAnonSupabaseClient();
    const { data, error } = await anonClient.auth.getUser(token);

    if (error || !data.user) {
      throw new ApiError(401, 'Your session has expired or is invalid. Please sign in again.', 'INVALID_SESSION');
    }

    const userClient = createUserSupabaseClient(token);
    const { data: employeeRow, error: empError } = await userClient
      .from('employees')
      .select('*')
      .eq('auth_user_id', data.user.id)
      .maybeSingle();

    if (empError) {
      console.error('[PEOPLORA Auth Lookup Error - employee]', empError.code, empError.message);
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
        throw new ApiError(503, 'Unable to load your company workspace right now. Please try again.', 'DATABASE_UNAVAILABLE');
      }
      companyRow = (companyData as Company | null) ?? null;
    }

    req.auth = {
      userId: data.user.id,
      email: (data.user.email || '').toLowerCase(),
      accessToken: token,
      supabase: userClient,
      employee: (employeeRow as Employee | null) ?? null,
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
