import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, ApiError, mapDatabaseError } from '../lib/errors.ts';
import { createId } from '../lib/ids.ts';
import {
  assertCanInviteRole,
  deriveInvitationStatus,
  type InvitationStatus,
} from '../lib/invitations.ts';
import { issueEmployeeInvitation } from './invitations.ts';
import {
  assertNoForbiddenSelfUpdateFields,
  assertNoForbiddenTenantOverride,
  requireRole,
  requireSupabaseUser,
  requireWorkspaceMember,
  sanitizeEmployeeForViewer,
} from '../middleware/auth.ts';
import type { SupabaseClient } from '@supabase/supabase-js';

const router = Router();

async function assertBelongsToCompany(
  supabase: SupabaseClient,
  table: 'departments' | 'designations' | 'locations' | 'shifts' | 'employees',
  id: string | null | undefined,
  companyId: string,
  label: string
): Promise<void> {
  if (!id) return;
  const { data } = await supabase
    .from(table)
    .select('id')
    .eq('company_id', companyId)
    .eq('id', id)
    .maybeSingle();
  if (!data) {
    throw new ApiError(400, `Selected ${label} does not belong to this workspace.`, 'INVALID_REFERENCE');
  }
}

const createEmployeeSchema = z.object({
  employee_code: z.string().trim().min(1).max(32),
  full_name: z.string().trim().min(2).max(120),
  // Email is optional at creation time; invitees enter & verify their own email when accepting the link
  email: z.string().trim().email().nullable().optional().default(null),
  phone: z.string().trim().max(30).optional().default(''),
  // Strictly forbid creating additional company_owner accounts via employee creation
  role: z.enum(['hr_admin', 'employee']).default('employee'),
  department_id: z.string().trim().nullable().optional().default(null),
  designation_id: z.string().trim().nullable().optional().default(null),
  location_id: z.string().trim().nullable().optional().default(null),
  shift_id: z.string().trim().nullable().optional().default(null),
  manager_id: z.string().trim().nullable().optional().default(null),
  joining_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  employment_type: z.enum(['full_time', 'part_time', 'contract', 'intern']).default('full_time'),
  employment_status: z.enum(['active', 'inactive']).default('active'),
  address: z.string().trim().max(300).optional().default(''),
  emergency_contact: z.string().trim().max(120).optional().default(''),
  send_invite: z.boolean().optional().default(false),
});

const hrUpdateEmployeeSchema = z.object({
  employee_code: z.string().trim().min(1).max(32).optional(),
  full_name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().nullable().optional(),
  phone: z.string().trim().max(30).optional(),
  role: z.enum(['hr_admin', 'employee']).optional(),
  department_id: z.string().trim().nullable().optional(),
  designation_id: z.string().trim().nullable().optional(),
  location_id: z.string().trim().nullable().optional(),
  shift_id: z.string().trim().nullable().optional(),
  manager_id: z.string().trim().nullable().optional(),
  joining_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  employment_type: z.enum(['full_time', 'part_time', 'contract', 'intern']).optional(),
  employment_status: z.enum(['active', 'inactive']).optional(),
  address: z.string().trim().max(300).optional(),
  emergency_contact: z.string().trim().max(120).optional(),
});

const selfUpdateEmployeeSchema = z.object({
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
  emergency_contact: z.string().trim().max(120).optional(),
});

router.get(
  '/employees',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee: viewer } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    const companyId = company!.id;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const departmentId = typeof req.query.department_id === 'string' ? req.query.department_id.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort.trim() : 'created_at';

    const orderColumn =
      sort === 'full_name' || sort === 'employee_code' || sort === 'joining_date' ? sort : 'created_at';
    const ascending = orderColumn === 'full_name' || orderColumn === 'employee_code';

    let query = supabase
      .from('employees')
      .select(`
        *,
        department:departments(name),
        designation:designations(title),
        location:locations(name),
        shift:shifts(name)
      `)
      .eq('company_id', companyId)
      .order(orderColumn, { ascending });

    if (departmentId && departmentId !== 'all') {
      query = query.eq('department_id', departmentId);
    }
    if (status === 'active' || status === 'inactive') {
      query = query.eq('employment_status', status);
    }

    const { data, error } = await query;
    if (error) throw mapDatabaseError(error, 'Failed to load employees.');

    const isHrOrOwner = viewer!.role === 'company_owner' || viewer!.role === 'hr_admin';
    const inviteByEmployee = new Map<
      string,
      { id: string; status: InvitationStatus; expires_at: string }
    >();

    if (isHrOrOwner) {
      const { data: inviteRows, error: inviteErr } = await supabase
        .from('invitations')
        .select('id, employee_id, status, expires_at, created_at')
        .eq('company_id', companyId)
        .order('created_at', { ascending: false });

      if (!inviteErr && inviteRows) {
        for (const inv of inviteRows) {
          if (!inviteByEmployee.has(inv.employee_id)) {
            inviteByEmployee.set(inv.employee_id, {
              id: inv.id,
              status: deriveInvitationStatus(inv),
              expires_at: inv.expires_at,
            });
          }
        }
      }
    }

    const nameMap = new Map<string, string>();
    for (const row of data || []) {
      nameMap.set(row.id, row.full_name);
    }

    let employees = (data || []).map((row) => {
      const latestInvite = isHrOrOwner ? inviteByEmployee.get(row.id) : undefined;
      const invitationStatus: InvitationStatus | null = isHrOrOwner
        ? row.auth_user_id
          ? 'accepted'
          : latestInvite?.status ?? null
        : null;
      return {
        ...row,
        department_name: (row as { department?: { name?: string } | null }).department?.name || null,
        designation_title: (row as { designation?: { title?: string } | null }).designation?.title || null,
        location_name: (row as { location?: { name?: string } | null }).location?.name || null,
        shift_name: (row as { shift?: { name?: string } | null }).shift?.name || null,
        manager_name: row.manager_id ? nameMap.get(row.manager_id) || null : null,
        ...(isHrOrOwner
          ? {
              invitation_status: invitationStatus,
              pending_invitation_id:
                !row.auth_user_id &&
                (latestInvite?.status === 'pending' || latestInvite?.status === 'awaiting_verification')
                  ? latestInvite.id
                  : null,
              invitation_expires_at:
                !row.auth_user_id && latestInvite ? latestInvite.expires_at : null,
            }
          : {}),
      };
    });

    if (search) {
      employees = employees.filter(
        (e) =>
          e.full_name.toLowerCase().includes(search) ||
          (e.email || '').toLowerCase().includes(search) ||
          e.employee_code.toLowerCase().includes(search)
      );
    }

    res.json({
      employees: employees.map((emp) =>
        sanitizeEmployeeForViewer(emp, viewer!.role, viewer!.id)
      ),
    });
  })
);

router.get(
  '/employees/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee: viewer } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    const { data, error } = await supabase
      .from('employees')
      .select(`
        *,
        department:departments(name),
        designation:designations(title),
        location:locations(name),
        shift:shifts(name)
      `)
      .eq('company_id', company!.id)
      .eq('id', req.params.id)
      .single();

    if (error) throw mapDatabaseError(error, 'Employee not found.');

    const employeeRecord = {
      ...data,
      department_name: (data as { department?: { name?: string } | null }).department?.name || null,
      designation_title: (data as { designation?: { title?: string } | null }).designation?.title || null,
      location_name: (data as { location?: { name?: string } | null }).location?.name || null,
      shift_name: (data as { shift?: { name?: string } | null }).shift?.name || null,
    };

    res.json({
      employee: sanitizeEmployeeForViewer(employeeRecord, viewer!.role, viewer!.id),
    });
  })
);

router.post(
  '/employees',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee: actor } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    if (req.body && typeof req.body === 'object' && 'auth_user_id' in req.body) {
      throw new ApiError(403, 'Cannot manually assign auth_user_id.', 'FORBIDDEN_FIELD');
    }
    if (req.body && typeof req.body === 'object' && 'role' in req.body) {
      const requestedRole = String((req.body as { role?: unknown }).role || '');
      if (requestedRole === 'company_owner' || requestedRole === 'owner') {
        throw new ApiError(
          403,
          'Company Owner accounts cannot be created via employee management.',
          'FORBIDDEN_INVITE_ROLE'
        );
      }
    }
    const input = createEmployeeSchema.parse(req.body);
    assertCanInviteRole(actor!.role, input.role);

    const normalizedCode = input.employee_code.toUpperCase();
    const normalizedEmail = input.email ? input.email.toLowerCase() : null;

    // Verify all foreign keys belong to the current workspace
    await Promise.all([
      assertBelongsToCompany(supabase, 'departments', input.department_id, company!.id, 'department'),
      assertBelongsToCompany(supabase, 'designations', input.designation_id, company!.id, 'designation'),
      assertBelongsToCompany(supabase, 'locations', input.location_id, company!.id, 'location'),
      assertBelongsToCompany(supabase, 'shifts', input.shift_id, company!.id, 'shift'),
      assertBelongsToCompany(supabase, 'employees', input.manager_id, company!.id, 'manager'),
    ]);

    const { data: dupCode } = await supabase
      .from('employees')
      .select('id')
      .eq('company_id', company!.id)
      .eq('employee_code', normalizedCode)
      .maybeSingle();

    if (dupCode) {
      throw new ApiError(409, `Employee code ${normalizedCode} is already in use.`, 'CONFLICT');
    }

    if (normalizedEmail) {
      const { data: dupEmail } = await supabase
        .from('employees')
        .select('id')
        .eq('company_id', company!.id)
        .ilike('email', normalizedEmail)
        .maybeSingle();
      if (dupEmail) {
        throw new ApiError(409, `An employee with email ${normalizedEmail} already exists.`, 'CONFLICT');
      }
    }

    const employeeId = createId('emp');
    const { data, error } = await supabase
      .from('employees')
      .insert({
        id: employeeId,
        company_id: company!.id,
        auth_user_id: null,
        employee_code: normalizedCode,
        full_name: input.full_name,
        email: normalizedEmail,
        phone: input.phone,
        role: input.role,
        department_id: input.department_id || null,
        designation_id: input.designation_id || null,
        location_id: input.location_id || null,
        shift_id: input.shift_id || null,
        manager_id: input.manager_id || null,
        joining_date: input.joining_date,
        employment_type: input.employment_type,
        employment_status: input.employment_status,
        address: input.address,
        emergency_contact: input.emergency_contact,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23502' && (error.message || '').toLowerCase().includes('email')) {
        throw new ApiError(
          503,
          'Creating employees without an email requires migration 0012_link_only_invitations.sql to be applied in Supabase.',
          'MIGRATION_PENDING'
        );
      }
      throw mapDatabaseError(error, 'Failed to add employee.');
    }

    // Initialize current year leave balances from company leave types
    const year = new Date().getFullYear();
    const { data: leaveTypes } = await supabase
      .from('leave_types')
      .select('id, annual_quota')
      .eq('company_id', company!.id);

    if (leaveTypes && leaveTypes.length > 0) {
      await supabase.from('leave_balances').insert(
        leaveTypes.map((lt) => ({
          id: createId('lb'),
          company_id: company!.id,
          employee_id: employeeId,
          leave_type_id: lt.id,
          year,
          allocated_days: lt.annual_quota,
          used_days: 0,
        }))
      );
    }

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: actor!.id,
      action: 'employee.created',
      entity_type: 'employee',
      entity_id: employeeId,
      summary: `Added employee ${input.full_name} (${input.employee_code.toUpperCase()})`,
    });

    let inviteUrl: string | null = null;
    let inviteError: string | undefined;
    let invitationRecord: { id: string; expires_at: string } | null = null;

    if (input.send_invite) {
      try {
        const issued = await issueEmployeeInvitation({
          supabase,
          companyId: company!.id,
          actorId: actor!.id,
          actorRole: actor!.role,
          employee: data,
          reqHost: req.headers.host || null,
        });
        inviteUrl = issued.invite_url;
        invitationRecord = issued.invitation;
      } catch (invErr) {
        inviteError = invErr instanceof Error ? invErr.message : 'Could not create invitation link.';
      }
    }

    res.status(201).json({
      employee: {
        ...data,
        invitation_status: invitationRecord ? 'pending' : null,
        pending_invitation_id: invitationRecord?.id ?? null,
        invitation_expires_at: invitationRecord?.expires_at ?? null,
      },
      invite_url: inviteUrl,
      invitation: invitationRecord,
      invite_error: inviteError,
    });
  })
);

router.patch(
  '/employees/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee: actor } = req.auth!;
    const targetId = req.params.id;
    const isHrOrOwner = actor!.role === 'company_owner' || actor!.role === 'hr_admin';

    if (!isHrOrOwner && targetId !== actor!.id) {
      throw new ApiError(403, 'You can only update your own contact details.', 'FORBIDDEN');
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('employees')
      .select('id, role')
      .eq('company_id', company!.id)
      .eq('id', targetId)
      .single();

    if (fetchErr || !existing) {
      throw new ApiError(404, 'Employee not found.', 'NOT_FOUND');
    }

    let updatePayload: Record<string, unknown>;
    assertNoForbiddenTenantOverride(req, company!.id);
    if (req.body && typeof req.body === 'object' && 'auth_user_id' in req.body) {
      throw new ApiError(403, 'Cannot modify auth_user_id.', 'FORBIDDEN_FIELD');
    }
    if (isHrOrOwner) {
      const rawRole =
        req.body && typeof req.body === 'object' && 'role' in req.body
          ? String((req.body as { role?: unknown }).role || '')
          : undefined;
      if (rawRole === 'company_owner' && existing.role !== 'company_owner' && existing.role !== 'owner') {
        throw new ApiError(
          403,
          'Cannot promote an account to Company Owner.',
          'FORBIDDEN_ROLE_CHANGE'
        );
      }
      // Allow editing the Owner's own profile without forcing a role change
      const bodyForParse =
        rawRole === 'company_owner' && (existing.role === 'company_owner' || existing.role === 'owner')
          ? { ...(req.body as Record<string, unknown>), role: undefined }
          : req.body;
      const parsed = hrUpdateEmployeeSchema.parse(bodyForParse);
      if (parsed.role && parsed.role !== existing.role && actor!.role !== 'company_owner') {
        throw new ApiError(403, 'Only Company Owner can change user roles.', 'FORBIDDEN');
      }
      if (targetId === actor!.id && parsed.role && parsed.role !== existing.role) {
        throw new ApiError(403, 'You cannot change your own role.', 'SELF_ROLE_CHANGE');
      }
      if (
        (existing.role === 'company_owner' || existing.role === 'owner') &&
        actor!.role !== 'company_owner'
      ) {
        throw new ApiError(403, 'Only Company Owner can modify the Owner profile.', 'FORBIDDEN');
      }
      if (existing.role === 'hr_admin' && targetId !== actor!.id && actor!.role !== 'company_owner') {
        throw new ApiError(403, 'Only Company Owner can modify another HR/Admin profile.', 'FORBIDDEN');
      }
      await Promise.all([
        assertBelongsToCompany(supabase, 'departments', parsed.department_id, company!.id, 'department'),
        assertBelongsToCompany(supabase, 'designations', parsed.designation_id, company!.id, 'designation'),
        assertBelongsToCompany(supabase, 'locations', parsed.location_id, company!.id, 'location'),
        assertBelongsToCompany(supabase, 'shifts', parsed.shift_id, company!.id, 'shift'),
        assertBelongsToCompany(supabase, 'employees', parsed.manager_id, company!.id, 'manager'),
      ]);
      if (parsed.manager_id && parsed.manager_id === targetId) {
        throw new ApiError(400, 'An employee cannot be their own manager.', 'INVALID_REFERENCE');
      }
      updatePayload = {
        ...parsed,
        ...(parsed.employee_code ? { employee_code: parsed.employee_code.toUpperCase() } : {}),
        ...(parsed.email ? { email: parsed.email.toLowerCase() } : {}),
      };
    } else {
      assertNoForbiddenSelfUpdateFields(req.body);
      updatePayload = selfUpdateEmployeeSchema.parse(req.body);
    }

    const { data, error } = await supabase
      .from('employees')
      .update(updatePayload)
      .eq('company_id', company!.id)
      .eq('id', targetId)
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to update employee.');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: actor!.id,
      action: 'employee.updated',
      entity_type: 'employee',
      entity_id: targetId,
      summary: `Updated employee profile ${data.full_name}`,
    });

    res.json({ employee: data });
  })
);

router.patch(
  '/employees/:id/status',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee: actor } = req.auth!;
    const targetId = req.params.id;
    const { employment_status } = z
      .object({ employment_status: z.enum(['active', 'inactive']) })
      .parse(req.body);

    if (targetId === actor!.id && employment_status === 'inactive') {
      throw new ApiError(400, 'You cannot deactivate your own account.', 'SELF_DEACTIVATE');
    }

    const { data: existing } = await supabase
      .from('employees')
      .select('role, full_name')
      .eq('company_id', company!.id)
      .eq('id', targetId)
      .single();

    if (!existing) throw new ApiError(404, 'Employee not found.', 'NOT_FOUND');
    if (
      (existing.role === 'company_owner' || existing.role === 'owner' || existing.role === 'hr_admin') &&
      actor!.role !== 'company_owner'
    ) {
      throw new ApiError(403, 'Only Company Owner can change Owner or HR/Admin status.', 'FORBIDDEN');
    }

    const { data, error } = await supabase
      .from('employees')
      .update({ employment_status })
      .eq('company_id', company!.id)
      .eq('id', targetId)
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to update status.');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: actor!.id,
      action: `employee.${employment_status}`,
      entity_type: 'employee',
      entity_id: targetId,
      summary: `Marked ${existing.full_name} as ${employment_status}`,
    });

    res.json({ employee: data });
  })
);

export default router;
