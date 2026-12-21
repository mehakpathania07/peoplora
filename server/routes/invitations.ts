import { Router } from 'express';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError, asyncHandler, mapDatabaseError } from '../lib/errors.ts';
import { createId } from '../lib/ids.ts';
import { createAdminSupabaseClient } from '../lib/supabase.ts';
import {
  assertCanInviteRole,
  buildAcceptInviteUrl,
  computeInvitationExpiry,
  deriveInvitationStatus,
  generateInvitationToken,
  getRequestPublicHost,
  hashInvitationToken,
  isValidInvitationTokenFormat,
  normalizeEmployeeCode,
  type InvitableRole,
} from '../lib/invitations.ts';
import { createRateLimiter } from '../middleware/security.ts';
import {
  assertNoForbiddenTenantOverride,
  requireRole,
  requireSupabaseUser,
  requireWorkspaceMember,
} from '../middleware/auth.ts';

const router = Router();

function unwrapRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function mapInvitationDbError(
  err: { code?: string; message?: string } | null | undefined,
  fallbackMessage: string
): ApiError {
  if (err && (err.code === '42P01' || err.code === 'PGRST205')) {
    return new ApiError(
      503,
      'Invitation database setup is pending. Please run migrations 0011 and 0012 in Supabase.',
      'MIGRATION_PENDING'
    );
  }
  if (err && err.code === '42703') {
    return new ApiError(
      503,
      'Invitation database update is pending. Please run migration 0012_link_only_invitations.sql in Supabase.',
      'MIGRATION_PENDING'
    );
  }
  return mapDatabaseError(err, fallbackMessage);
}

const verifyRateLimiter = createRateLimiter({ windowMs: 15 * 60_000, maxRequests: 30 });
const claimRateLimiter = createRateLimiter({ windowMs: 15 * 60_000, maxRequests: 20 });

const createInvitationSchema = z.object({
  employee_id: z.string().trim().min(3).max(64),
});

const claimInvitationSchema = z.object({
  token: z.string().trim().min(1).max(160),
  employee_code: z.string().trim().min(1, 'Enter your assigned Employee ID.').max(32),
  email: z.string().trim().email('Enter a valid work email address.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .max(128, 'Password must be at most 128 characters long.'),
  confirm_password: z.string().optional(),
});

const releaseInvitationSchema = z.object({
  token: z.string().trim().min(1).max(160),
  email: z.string().trim().email(),
});

export interface IssuedInvitationPayload {
  invitation: {
    id: string;
    company_id: string;
    employee_id: string;
    role: InvitableRole;
    status: 'pending';
    expires_at: string;
    created_at: string;
  };
  invite_url: string | null;
}

export async function issueEmployeeInvitation(params: {
  supabase: SupabaseClient;
  companyId: string;
  actorId: string;
  actorRole: string;
  employee: {
    id: string;
    full_name: string;
    role: string;
    auth_user_id: string | null;
    employment_status: string;
  };
  reqHost?: string | null;
}): Promise<IssuedInvitationPayload> {
  const { supabase, companyId, actorId, actorRole, employee, reqHost } = params;

  const targetRole = assertCanInviteRole(actorRole, employee.role);

  if (employee.auth_user_id) {
    throw new ApiError(
      409,
      'This team member has already activated their account.',
      'ALREADY_ACCEPTED'
    );
  }

  if (employee.employment_status !== 'active') {
    throw new ApiError(
      400,
      'Only active team members can be invited. Reactivate this record first.',
      'ACCOUNT_INACTIVE'
    );
  }

  const adminClient = createAdminSupabaseClient();
  if (!adminClient) {
    throw new ApiError(
      503,
      'Server-side invitations require SUPABASE_SERVICE_ROLE_KEY to be configured.',
      'INVITE_NOT_CONFIGURED'
    );
  }

  const rawToken = generateInvitationToken();
  const inviteUrl = buildAcceptInviteUrl(rawToken, reqHost);
  if (!inviteUrl) {
    throw new ApiError(
      500,
      'Could not construct a valid invitation link. Verify that APP_URL is configured correctly.',
      'INVITE_URL_UNAVAILABLE'
    );
  }

  // Revoke any previous pending or awaiting_verification invite for this employee
  await supabase
    .from('invitations')
    .update({ status: 'revoked' })
    .eq('company_id', companyId)
    .eq('employee_id', employee.id)
    .in('status', ['pending', 'awaiting_verification']);

  const tokenHash = hashInvitationToken(rawToken);
  const expiresAt = computeInvitationExpiry();
  const inviteId = createId('inv');

  const { data: inserted, error: insertError } = await supabase
    .from('invitations')
    .insert({
      id: inviteId,
      company_id: companyId,
      employee_id: employee.id,
      email: null,
      role: targetRole,
      token_hash: tokenHash,
      invited_by: actorId,
      status: 'pending',
      expires_at: expiresAt,
    })
    .select('id, company_id, employee_id, role, status, expires_at, created_at')
    .single();

  if (insertError) {
    throw mapInvitationDbError(insertError, 'Failed to create invitation link.');
  }

  await supabase.from('audit_logs').insert({
    id: createId('aud'),
    company_id: companyId,
    actor_employee_id: actorId,
    action: 'invitation.created',
    entity_type: 'invitation',
    entity_id: inviteId,
    summary: `Generated single-use ${targetRole} invitation link for ${employee.full_name}`,
  });

  return {
    invitation: {
      id: inserted.id,
      company_id: inserted.company_id,
      employee_id: inserted.employee_id,
      role: inserted.role as InvitableRole,
      status: 'pending',
      expires_at: inserted.expires_at,
      created_at: inserted.created_at,
    },
    invite_url: inviteUrl,
  };
}

// Public preview endpoint: verifies token validity without exposing employee_code, IDs, or email
router.get(
  '/invitations/verify',
  verifyRateLimiter,
  asyncHandler(async (req, res) => {
    const rawToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (!isValidInvitationTokenFormat(rawToken)) {
      throw new ApiError(400, 'This invitation link is invalid or incomplete.', 'INVALID_INVITATION_TOKEN');
    }

    const adminClient = createAdminSupabaseClient();
    if (!adminClient) {
      throw new ApiError(
        503,
        'Invitation verification is temporarily unavailable. Contact your administrator.',
        'SERVICE_UNAVAILABLE'
      );
    }

    const tokenHash = hashInvitationToken(rawToken);
    const { data: row, error } = await adminClient
      .from('invitations')
      .select(`
        id,
        role,
        status,
        expires_at,
        company:companies(name),
        employee:employees!invitations_employee_id_fkey(employment_status, auth_user_id)
      `)
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (error) {
      throw mapInvitationDbError(error, 'Could not verify this invitation link.');
    }

    if (!row) {
      throw new ApiError(
        404,
        'This invitation link is invalid or does not exist.',
        'INVITATION_NOT_FOUND'
      );
    }

    if (row.role === 'company_owner') {
      throw new ApiError(
        403,
        'Company Owner accounts cannot be activated via invitation.',
        'FORBIDDEN_INVITE_ROLE'
      );
    }

    let status = deriveInvitationStatus(row);
    if (status === 'expired' && (row.status === 'pending' || row.status === 'awaiting_verification')) {
      await adminClient
        .from('invitations')
        .update({ status: 'expired' })
        .eq('id', row.id)
        .in('status', ['pending', 'awaiting_verification']);
    }

    const employeeInfo = unwrapRelation(
      row.employee as
        | { employment_status?: string; auth_user_id?: string | null }
        | Array<{ employment_status?: string; auth_user_id?: string | null }>
        | null
    );
    const companyInfo = unwrapRelation(
      row.company as { name?: string } | Array<{ name?: string }> | null
    );

    if ((status === 'pending' || status === 'awaiting_verification') && employeeInfo?.auth_user_id) {
      status = 'accepted';
    }

    res.json({
      status,
      company_name: companyInfo?.name || 'PEOPLORA Workspace',
      role: row.role,
      expires_at: row.expires_at,
    });
  })
);

// Public claim endpoint: verifies token + Employee ID safeguard, locks invitation to claimed_email
// in awaiting_verification status so frontend can trigger Supabase Auth signUp + email verification.
router.post(
  '/invitations/claim',
  claimRateLimiter,
  asyncHandler(async (req, res) => {
    const parsed = claimInvitationSchema.parse(req.body);
    if (parsed.confirm_password !== undefined && parsed.password !== parsed.confirm_password) {
      throw new ApiError(400, 'Passwords do not match.', 'PASSWORD_MISMATCH');
    }
    if (!isValidInvitationTokenFormat(parsed.token)) {
      throw new ApiError(400, 'This invitation link is invalid or incomplete.', 'INVALID_INVITATION_TOKEN');
    }

    const adminClient = createAdminSupabaseClient();
    if (!adminClient) {
      throw new ApiError(
        503,
        'Invitation registration is temporarily unavailable. Contact your administrator.',
        'SERVICE_UNAVAILABLE'
      );
    }

    const tokenHash = hashInvitationToken(parsed.token);
    const { data: invitation, error: fetchError } = await adminClient
      .from('invitations')
      .select(`
        id,
        company_id,
        employee_id,
        role,
        status,
        expires_at,
        company:companies(name),
        employee:employees!invitations_employee_id_fkey(id, company_id, employee_code, full_name, auth_user_id, employment_status)
      `)
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (fetchError) {
      throw mapInvitationDbError(fetchError, 'Unable to verify invitation.');
    }

    if (!invitation) {
      throw new ApiError(404, 'This invitation link is invalid.', 'INVITATION_NOT_FOUND');
    }

    if (invitation.role !== 'hr_admin' && invitation.role !== 'employee') {
      throw new ApiError(
        403,
        'Company Owner accounts cannot be created via invitation.',
        'FORBIDDEN_INVITE_ROLE'
      );
    }

    const effectiveStatus = deriveInvitationStatus(invitation);
    if (effectiveStatus === 'accepted') {
      throw new ApiError(
        409,
        'This invitation has already been accepted. Please sign in with your work email and password.',
        'INVITATION_ALREADY_ACCEPTED'
      );
    }
    if (effectiveStatus === 'awaiting_verification') {
      throw new ApiError(
        409,
        'This invitation has already been claimed and is awaiting email verification. Check your inbox or ask your administrator for a new link.',
        'INVITATION_AWAITING_VERIFICATION'
      );
    }
    if (effectiveStatus === 'revoked') {
      throw new ApiError(
        410,
        'This invitation has been revoked. Please ask your administrator for a new link.',
        'INVITATION_REVOKED'
      );
    }
    if (effectiveStatus === 'expired') {
      if (invitation.status === 'pending' || invitation.status === 'awaiting_verification') {
        await adminClient
          .from('invitations')
          .update({ status: 'expired' })
          .eq('id', invitation.id)
          .in('status', ['pending', 'awaiting_verification']);
      }
      throw new ApiError(
        410,
        'This invitation link has expired. Please ask your administrator for a new invitation.',
        'INVITATION_EXPIRED'
      );
    }

    const employee = unwrapRelation(
      invitation.employee as
        | {
            id: string;
            company_id: string;
            employee_code: string;
            full_name: string;
            auth_user_id: string | null;
            employment_status: string;
          }
        | Array<{
            id: string;
            company_id: string;
            employee_code: string;
            full_name: string;
            auth_user_id: string | null;
            employment_status: string;
          }>
        | null
    );

    if (!employee || employee.company_id !== invitation.company_id) {
      throw new ApiError(404, 'Associated employee profile was not found.', 'NOT_FOUND');
    }

    if (employee.auth_user_id) {
      throw new ApiError(
        409,
        'This employee account has already been activated. Please sign in instead.',
        'ALREADY_ACCEPTED'
      );
    }

    if (employee.employment_status !== 'active') {
      throw new ApiError(
        403,
        'This employee record is inactive. Contact your administrator.',
        'ACCOUNT_INACTIVE'
      );
    }

    // Forwarded/leaked link safeguard: invitee must confirm the Employee ID shared separately
    if (normalizeEmployeeCode(parsed.employee_code) !== normalizeEmployeeCode(employee.employee_code)) {
      throw new ApiError(
        403,
        'Employee ID does not match this invitation. Confirm your Employee ID with your Company Owner or HR administrator.',
        'EMPLOYEE_CODE_MISMATCH'
      );
    }

    const submittedEmail = parsed.email.toLowerCase();

    // Ensure email is not already assigned to another employee in this company
    const { data: dupEmp } = await adminClient
      .from('employees')
      .select('id')
      .eq('company_id', invitation.company_id)
      .ilike('email', submittedEmail)
      .maybeSingle();

    if (dupEmp && dupEmp.id !== employee.id) {
      throw new ApiError(
        409,
        'This work email address is already linked to another employee in this workspace.',
        'EMAIL_IN_USE'
      );
    }

    // Atomically lock invitation to this single email address until email verification completes
    const nowIso = new Date().toISOString();
    const { data: claimed, error: claimError } = await adminClient
      .from('invitations')
      .update({
        status: 'awaiting_verification',
        claimed_email: submittedEmail,
        email: submittedEmail,
        claimed_at: nowIso,
      })
      .eq('id', invitation.id)
      .eq('status', 'pending')
      .gt('expires_at', nowIso)
      .select('id')
      .maybeSingle();

    if (claimError) {
      if (claimError.code === '23505') {
        throw new ApiError(
          409,
          'This email address already has a pending invitation verification.',
          'CLAIM_EMAIL_CONFLICT'
        );
      }
      throw mapInvitationDbError(claimError, 'Could not reserve this invitation.');
    }

    if (!claimed) {
      throw new ApiError(
        409,
        'This invitation has already been claimed or expired.',
        'INVITATION_UNAVAILABLE'
      );
    }

    const companyInfo = unwrapRelation(
      invitation.company as { name?: string } | Array<{ name?: string }> | null
    );

    res.status(200).json({
      ok: true,
      claimed_email: submittedEmail,
      employee_name: employee.full_name,
      company_name: companyInfo?.name || 'PEOPLORA Workspace',
      role: invitation.role,
    });
  })
);

// Public rollback endpoint: if Supabase Auth signUp fails after claiming, safely revert
// ONLY if still unlinked (claimed_auth_user_id IS NULL) and email matches.
router.post(
  '/invitations/release',
  claimRateLimiter,
  asyncHandler(async (req, res) => {
    const parsed = releaseInvitationSchema.parse(req.body);
    if (!isValidInvitationTokenFormat(parsed.token)) {
      throw new ApiError(400, 'Invalid invitation token.', 'INVALID_INVITATION_TOKEN');
    }

    const adminClient = createAdminSupabaseClient();
    if (!adminClient) {
      res.json({ ok: false });
      return;
    }

    const tokenHash = hashInvitationToken(parsed.token);
    await adminClient
      .from('invitations')
      .update({
        status: 'pending',
        claimed_email: null,
        email: null,
        claimed_at: null,
      })
      .eq('token_hash', tokenHash)
      .eq('status', 'awaiting_verification')
      .is('claimed_auth_user_id', null)
      .eq('claimed_email', parsed.email.toLowerCase());

    res.json({ ok: true });
  })
);

// Authenticated completion endpoint: invoked after the invitee clicks Supabase's email
// verification link. Strictly trusts verified JWT email + DB invitation row ONLY.
router.post(
  '/invitations/complete',
  requireSupabaseUser,
  asyncHandler(async (req, res) => {
    const { userId, email, emailVerified } = req.auth!;
    if (!emailVerified) {
      throw new ApiError(
        403,
        'Please verify your email address before activating your account.',
        'EMAIL_NOT_VERIFIED'
      );
    }

    const adminClient = createAdminSupabaseClient();
    if (!adminClient) {
      throw new ApiError(
        503,
        'Account activation is temporarily unavailable. Contact your administrator.',
        'SERVICE_UNAVAILABLE'
      );
    }

    const verifiedEmail = email.trim().toLowerCase();

    // Prevent duplicate linking of an Auth account to multiple employees/companies
    const { data: existingProfile } = await adminClient
      .from('employees')
      .select('id, role, company_id')
      .eq('auth_user_id', userId)
      .maybeSingle();

    if (existingProfile) {
      throw new ApiError(
        409,
        'Your account is already linked to a workspace.',
        'ALREADY_LINKED'
      );
    }

    const { data: invitation, error: fetchError } = await adminClient
      .from('invitations')
      .select(`
        id,
        company_id,
        employee_id,
        role,
        status,
        expires_at,
        claimed_email,
        company:companies(name),
        employee:employees!invitations_employee_id_fkey(id, company_id, full_name, auth_user_id, employment_status)
      `)
      .eq('claimed_email', verifiedEmail)
      .eq('status', 'awaiting_verification')
      .maybeSingle();

    if (fetchError) {
      throw mapInvitationDbError(fetchError, 'Unable to check invitation activation.');
    }

    if (!invitation) {
      throw new ApiError(
        404,
        'No pending invitation awaiting verification was found for this email address.',
        'NO_PENDING_INVITATION'
      );
    }

    if (invitation.role !== 'hr_admin' && invitation.role !== 'employee') {
      throw new ApiError(
        403,
        'Company Owner accounts cannot be activated via invitation.',
        'FORBIDDEN_INVITE_ROLE'
      );
    }

    if (deriveInvitationStatus(invitation) === 'expired') {
      await adminClient
        .from('invitations')
        .update({ status: 'expired' })
        .eq('id', invitation.id)
        .eq('status', 'awaiting_verification');
      throw new ApiError(
        410,
        'This invitation has expired. Please ask your administrator for a new invitation link.',
        'INVITATION_EXPIRED'
      );
    }

    const employee = unwrapRelation(
      invitation.employee as
        | {
            id: string;
            company_id: string;
            full_name: string;
            auth_user_id: string | null;
            employment_status: string;
          }
        | Array<{
            id: string;
            company_id: string;
            full_name: string;
            auth_user_id: string | null;
            employment_status: string;
          }>
        | null
    );

    if (!employee || employee.company_id !== invitation.company_id) {
      throw new ApiError(404, 'Associated employee profile was not found.', 'NOT_FOUND');
    }
    if (employee.auth_user_id) {
      throw new ApiError(409, 'This employee account has already been activated.', 'ALREADY_ACCEPTED');
    }
    if (employee.employment_status !== 'active') {
      throw new ApiError(403, 'This employee record is inactive.', 'ACCOUNT_INACTIVE');
    }

    // Atomically mark invitation accepted before binding employee row
    const nowIso = new Date().toISOString();
    const { data: acceptedInvite, error: acceptError } = await adminClient
      .from('invitations')
      .update({
        status: 'accepted',
        accepted_at: nowIso,
        claimed_auth_user_id: userId,
      })
      .eq('id', invitation.id)
      .eq('status', 'awaiting_verification')
      .eq('claimed_email', verifiedEmail)
      .gt('expires_at', nowIso)
      .select('id')
      .maybeSingle();

    if (acceptError) {
      throw mapInvitationDbError(acceptError, 'Failed to finalize invitation acceptance.');
    }
    if (!acceptedInvite) {
      throw new ApiError(
        409,
        'This invitation has already been accepted or expired.',
        'INVITATION_UNAVAILABLE'
      );
    }

    // Bind authenticated user to the pre-created employee record with backend-assigned role & company
    const { data: linkedEmployee, error: linkError } = await adminClient
      .from('employees')
      .update({
        auth_user_id: userId,
        email: verifiedEmail,
        role: invitation.role,
      })
      .eq('id', employee.id)
      .eq('company_id', invitation.company_id)
      .is('auth_user_id', null)
      .select('id, role')
      .maybeSingle();

    if (linkError || !linkedEmployee) {
      await adminClient
        .from('invitations')
        .update({
          status: 'awaiting_verification',
          accepted_at: null,
          claimed_auth_user_id: null,
        })
        .eq('id', invitation.id)
        .eq('status', 'accepted');
      if (linkError) {
        throw mapInvitationDbError(linkError, 'Failed to link your account to the workspace.');
      }
      throw new ApiError(409, 'This employee account has already been activated.', 'ALREADY_ACCEPTED');
    }

    await adminClient
      .from('audit_logs')
      .insert({
        id: createId('aud'),
        company_id: invitation.company_id,
        actor_employee_id: employee.id,
        action: 'invitation.accepted',
        entity_type: 'invitation',
        entity_id: invitation.id,
        summary: `${employee.full_name} verified email and activated ${invitation.role} account`,
      })
      .then(() => undefined, () => undefined);

    const companyInfo = unwrapRelation(
      invitation.company as { name?: string } | Array<{ name?: string }> | null
    );

    res.status(200).json({
      ok: true,
      role: invitation.role,
      company_name: companyInfo?.name || 'PEOPLORA Workspace',
      employee_name: employee.full_name,
    });
  })
);

// Authenticated listing of company invitations (Owner & HR/Admin only; never returns token_hash)
router.get(
  '/invitations',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);

    const { data, error } = await supabase
      .from('invitations')
      .select(`
        id,
        company_id,
        employee_id,
        email,
        role,
        invited_by,
        status,
        expires_at,
        accepted_at,
        created_at,
        employee:employees!invitations_employee_id_fkey(full_name, employee_code, auth_user_id)
      `)
      .eq('company_id', company!.id)
      .order('created_at', { ascending: false });

    if (error) {
      throw mapInvitationDbError(error, 'Failed to load invitations.');
    }

    const invitations = (data || []).map((row) => {
      const emp = unwrapRelation(
        row.employee as
          | {
              full_name?: string;
              employee_code?: string;
              auth_user_id?: string | null;
            }
          | Array<{
              full_name?: string;
              employee_code?: string;
              auth_user_id?: string | null;
            }>
          | null
      );
      return {
        id: row.id,
        company_id: row.company_id,
        employee_id: row.employee_id,
        email: row.email,
        role: row.role,
        invited_by: row.invited_by,
        status: deriveInvitationStatus(row),
        expires_at: row.expires_at,
        accepted_at: row.accepted_at,
        created_at: row.created_at,
        employee_name: emp?.full_name || null,
        employee_code: emp?.employee_code || null,
      };
    });

    res.json({ invitations });
  })
);

// Authenticated create / regenerate invitation link for an unlinked employee in the same company
router.post(
  '/invitations',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee: actor } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    const { employee_id } = createInvitationSchema.parse(req.body);

    const { data: targetEmployee, error: fetchError } = await supabase
      .from('employees')
      .select('id, full_name, role, auth_user_id, employment_status')
      .eq('company_id', company!.id)
      .eq('id', employee_id)
      .maybeSingle();

    if (fetchError) {
      throw mapDatabaseError(fetchError, 'Failed to locate employee record.');
    }
    if (!targetEmployee) {
      throw new ApiError(404, 'Employee not found in this workspace.', 'NOT_FOUND');
    }

    const issued = await issueEmployeeInvitation({
      supabase,
      companyId: company!.id,
      actorId: actor!.id,
      actorRole: actor!.role,
      employee: targetEmployee,
      reqHost: getRequestPublicHost(req.headers),
    });

    res.status(201).json(issued);
  })
);

// Authenticated revoke pending or awaiting_verification invitation
router.post(
  '/invitations/:id/revoke',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee: actor } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);

    const { data: existing, error: fetchError } = await supabase
      .from('invitations')
      .select('id, role, status')
      .eq('company_id', company!.id)
      .eq('id', req.params.id)
      .maybeSingle();

    if (fetchError) {
      throw mapDatabaseError(fetchError, 'Failed to locate invitation.');
    }
    if (!existing) {
      throw new ApiError(404, 'Invitation not found.', 'NOT_FOUND');
    }

    assertCanInviteRole(actor!.role, existing.role);

    if (existing.status !== 'pending' && existing.status !== 'awaiting_verification') {
      throw new ApiError(409, 'Only active invitations can be revoked.', 'INVALID_STATUS');
    }

    const { error: updateError } = await supabase
      .from('invitations')
      .update({ status: 'revoked' })
      .eq('company_id', company!.id)
      .eq('id', existing.id)
      .in('status', ['pending', 'awaiting_verification']);

    if (updateError) {
      throw mapDatabaseError(updateError, 'Failed to revoke invitation.');
    }

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: actor!.id,
      action: 'invitation.revoked',
      entity_type: 'invitation',
      entity_id: existing.id,
      summary: `Revoked ${existing.role} invitation`,
    });

    res.json({ ok: true, id: existing.id, status: 'revoked' });
  })
);

export default router;
