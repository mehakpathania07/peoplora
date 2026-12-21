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
  hashInvitationToken,
  isValidInvitationTokenFormat,
  maskEmail,
  sendInvitationEmail,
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
      'Invitation database setup is pending. Please run migration 0011_invitations.sql in Supabase.',
      'MIGRATION_PENDING'
    );
  }
  return mapDatabaseError(err, fallbackMessage);
}

const verifyRateLimiter = createRateLimiter({ windowMs: 15 * 60_000, maxRequests: 30 });
const acceptRateLimiter = createRateLimiter({ windowMs: 15 * 60_000, maxRequests: 20 });

const createInvitationSchema = z.object({
  employee_id: z.string().trim().min(3).max(64),
});

const acceptInvitationSchema = z.object({
  token: z.string().trim().min(1).max(160),
  email: z.string().trim().email('Enter a valid work email address.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .max(128, 'Password must be at most 128 characters long.'),
  confirm_password: z.string().optional(),
});

export interface IssuedInvitationPayload {
  invitation: {
    id: string;
    company_id: string;
    employee_id: string;
    email: string;
    role: InvitableRole;
    status: 'pending';
    expires_at: string;
    created_at: string;
  };
  invite_url: string | null;
  email_sent: boolean;
  email_provider: 'resend' | 'none';
  email_reason?: string;
}

export async function issueEmployeeInvitation(params: {
  supabase: SupabaseClient;
  companyId: string;
  companyName: string;
  actorId: string;
  actorRole: string;
  employee: {
    id: string;
    full_name: string;
    email: string;
    role: string;
    auth_user_id: string | null;
    employment_status: string;
  };
  reqHost?: string | null;
}): Promise<IssuedInvitationPayload> {
  const { supabase, companyId, companyName, actorId, actorRole, employee, reqHost } = params;

  const targetRole = assertCanInviteRole(actorRole, employee.role);

  if (employee.auth_user_id) {
    throw new ApiError(
      409,
      'This team member has already accepted their invitation and activated an account.',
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

  // Revoke any previously pending invitations for this employee before issuing a new single-use token
  await supabase
    .from('invitations')
    .update({ status: 'revoked' })
    .eq('company_id', companyId)
    .eq('employee_id', employee.id)
    .eq('status', 'pending');

  const rawToken = generateInvitationToken();
  const tokenHash = hashInvitationToken(rawToken);
  const expiresAt = computeInvitationExpiry();
  const normalizedEmail = employee.email.toLowerCase();
  const inviteId = createId('inv');

  const { data: inserted, error: insertError } = await supabase
    .from('invitations')
    .insert({
      id: inviteId,
      company_id: companyId,
      employee_id: employee.id,
      email: normalizedEmail,
      role: targetRole,
      token_hash: tokenHash,
      invited_by: actorId,
      status: 'pending',
      expires_at: expiresAt,
    })
    .select('id, company_id, employee_id, email, role, status, expires_at, created_at')
    .single();

  if (insertError) {
    throw mapInvitationDbError(insertError, 'Failed to create invitation record.');
  }

  const inviteUrl = buildAcceptInviteUrl(rawToken, reqHost);
  const emailResult = inviteUrl
    ? await sendInvitationEmail({
        toEmail: normalizedEmail,
        employeeName: employee.full_name,
        companyName,
        role: targetRole,
        inviteUrl,
        expiresAt,
      })
    : {
        sent: false,
        provider: 'none' as const,
        reason: 'Set APP_URL to generate invitation links.',
      };

  await supabase.from('audit_logs').insert({
    id: createId('aud'),
    company_id: companyId,
    actor_employee_id: actorId,
    action: 'invitation.created',
    entity_type: 'invitation',
    entity_id: inviteId,
    summary: `Issued ${targetRole} invitation for ${employee.full_name} (${normalizedEmail})`,
  });

  return {
    invitation: {
      id: inserted.id,
      company_id: inserted.company_id,
      employee_id: inserted.employee_id,
      email: inserted.email,
      role: inserted.role as InvitableRole,
      status: 'pending',
      expires_at: inserted.expires_at,
      created_at: inserted.created_at,
    },
    invite_url: inviteUrl,
    email_sent: emailResult.sent,
    email_provider: emailResult.provider,
    email_reason: emailResult.reason,
  };
}

// Public preview endpoint: verifies token validity without exposing sensitive IDs or PII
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
        email,
        role,
        status,
        expires_at,
        company:companies(name),
        employee:employees!invitations_employee_id_fkey(full_name, employment_status, auth_user_id)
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
    if (status === 'expired' && row.status === 'pending') {
      await adminClient
        .from('invitations')
        .update({ status: 'expired' })
        .eq('id', row.id)
        .eq('status', 'pending');
    }

    const employeeInfo = unwrapRelation(
      row.employee as
        | {
            full_name?: string;
            employment_status?: string;
            auth_user_id?: string | null;
          }
        | Array<{
            full_name?: string;
            employment_status?: string;
            auth_user_id?: string | null;
          }>
        | null
    );
    const companyInfo = unwrapRelation(
      row.company as { name?: string } | Array<{ name?: string }> | null
    );

    if (status === 'pending' && employeeInfo?.auth_user_id) {
      status = 'accepted';
    }

    res.json({
      status,
      company_name: companyInfo?.name || 'PEOPLORA Workspace',
      employee_name: employeeInfo?.full_name || 'Team Member',
      masked_email: maskEmail(row.email),
      role: row.role,
      expires_at: row.expires_at,
    });
  })
);

// Public acceptance endpoint: verifies email match, atomically claims single-use token, creates Auth user & links profile
router.post(
  '/invitations/accept',
  acceptRateLimiter,
  asyncHandler(async (req, res) => {
    const parsed = acceptInvitationSchema.parse(req.body);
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
        'Invitation activation is temporarily unavailable. Contact your administrator.',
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
        email,
        role,
        status,
        expires_at,
        company:companies(name),
        employee:employees!invitations_employee_id_fkey(id, company_id, full_name, email, role, auth_user_id, employment_status)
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
        'This invitation has already been accepted. Please sign in with your email and password.',
        'INVITATION_ALREADY_ACCEPTED'
      );
    }
    if (effectiveStatus === 'revoked') {
      throw new ApiError(
        410,
        'This invitation has been revoked. Please ask your administrator for a new invite.',
        'INVITATION_REVOKED'
      );
    }
    if (effectiveStatus === 'expired') {
      if (invitation.status === 'pending') {
        await adminClient
          .from('invitations')
          .update({ status: 'expired' })
          .eq('id', invitation.id)
          .eq('status', 'pending');
      }
      throw new ApiError(
        410,
        'This invitation link has expired. Please ask your administrator to send a new invitation.',
        'INVITATION_EXPIRED'
      );
    }

    const submittedEmail = parsed.email.toLowerCase();
    const invitedEmail = invitation.email.toLowerCase();
    if (submittedEmail !== invitedEmail) {
      throw new ApiError(
        403,
        'Email address does not match this invitation.',
        'INVITE_EMAIL_MISMATCH'
      );
    }

    const employee = unwrapRelation(
      invitation.employee as
        | {
            id: string;
            company_id: string;
            full_name: string;
            email: string;
            role: string;
            auth_user_id: string | null;
            employment_status: string;
          }
        | Array<{
            id: string;
            company_id: string;
            full_name: string;
            email: string;
            role: string;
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
        'This account has already been activated. Please sign in instead.',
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

    // Atomically claim the single-use invitation BEFORE creating the Auth user to prevent race conditions
    const nowIso = new Date().toISOString();
    const { data: claimed, error: claimError } = await adminClient
      .from('invitations')
      .update({ status: 'accepted', accepted_at: nowIso })
      .eq('id', invitation.id)
      .eq('status', 'pending')
      .gt('expires_at', nowIso)
      .select('id')
      .maybeSingle();

    if (claimError) {
      throw mapDatabaseError(claimError, 'Could not accept invitation.');
    }

    if (!claimed) {
      throw new ApiError(
        409,
        'This invitation has already been used or expired.',
        'INVITATION_UNAVAILABLE'
      );
    }

    const revertInvitationClaim = async () => {
      await adminClient
        .from('invitations')
        .update({ status: 'pending', accepted_at: null })
        .eq('id', invitation.id)
        .eq('status', 'accepted');
    };

    const createAuthRes = await adminClient.auth.admin.createUser({
      email: invitedEmail,
      password: parsed.password,
      email_confirm: true,
      user_metadata: {
        full_name: employee.full_name,
      },
    });

    if (createAuthRes.error || !createAuthRes.data.user?.id) {
      await revertInvitationClaim().catch(() => undefined);
      const errMsg = (createAuthRes.error?.message || '').toLowerCase();
      if (errMsg.includes('already') || errMsg.includes('exists') || errMsg.includes('registered')) {
        throw new ApiError(
          409,
          'An account with this email already exists. Please sign in with your existing password or contact your administrator.',
          'ACCOUNT_EXISTS'
        );
      }
      console.error('[PEOPLORA Accept Invite Auth Error]', createAuthRes.error?.message || 'unknown');
      throw new ApiError(400, 'Could not create your login account. Please try again.', 'AUTH_CREATE_FAILED');
    }

    const authUserId = createAuthRes.data.user.id;

    // Bind the authenticated user strictly to the invited employee record and backend-enforced role
    const { data: linkedEmployee, error: linkError } = await adminClient
      .from('employees')
      .update({
        auth_user_id: authUserId,
        role: invitation.role,
      })
      .eq('id', employee.id)
      .eq('company_id', invitation.company_id)
      .is('auth_user_id', null)
      .select('id, role')
      .maybeSingle();

    if (linkError || !linkedEmployee) {
      await adminClient.auth.admin.deleteUser(authUserId).catch((cleanupErr) => {
        console.error('[PEOPLORA Accept Invite Cleanup Error]', cleanupErr);
      });
      await revertInvitationClaim().catch(() => undefined);
      if (linkError) {
        throw mapDatabaseError(linkError, 'Failed to link your account to the workspace.');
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
        summary: `${employee.full_name} accepted ${invitation.role} invitation (${invitedEmail})`,
      })
      .then(() => undefined, () => undefined);

    const companyInfo = unwrapRelation(
      invitation.company as { name?: string } | Array<{ name?: string }> | null
    );

    res.status(200).json({
      ok: true,
      role: invitation.role,
      email: invitedEmail,
      company_name: companyInfo?.name || 'PEOPLORA Workspace',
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

// Authenticated create / resend invitation for an unlinked employee in the same company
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
      .select('id, full_name, email, role, auth_user_id, employment_status')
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
      companyName: company!.name,
      actorId: actor!.id,
      actorRole: actor!.role,
      employee: targetEmployee,
      reqHost: req.headers.host || null,
    });

    res.status(201).json(issued);
  })
);

// Authenticated revoke pending invitation (HR cannot revoke HR/Admin invitations)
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
      .select('id, role, status, email')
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

    if (existing.status !== 'pending') {
      throw new ApiError(409, 'Only pending invitations can be revoked.', 'INVALID_STATUS');
    }

    const { error: updateError } = await supabase
      .from('invitations')
      .update({ status: 'revoked' })
      .eq('company_id', company!.id)
      .eq('id', existing.id)
      .eq('status', 'pending');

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
      summary: `Revoked ${existing.role} invitation for ${existing.email}`,
    });

    res.json({ ok: true, id: existing.id, status: 'revoked' });
  })
);

export default router;
