import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, ApiError, mapDatabaseError } from '../lib/errors.ts';
import { createId } from '../lib/ids.ts';
import {
  assertCanInviteRole,
  deriveInvitationStatus,
  getRequestPublicHost,
  type InvitationStatus,
} from '../lib/invitations.ts';
import { issueEmployeeInvitation } from './invitations.ts';
import {
  assertCanArchiveOrDeleteEmployee,
  assertCanChangeEmployeeRole,
  type RecordRole,
} from '../lib/recordGuards.ts';
import {
  assertNoForbiddenSelfUpdateFields,
  assertNoForbiddenTenantOverride,
  normalizeStoredRole,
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

async function countActiveOwners(supabase: SupabaseClient, companyId: string): Promise<number> {
  const { data } = await supabase
    .from('employees')
    .select('id, role')
    .eq('company_id', companyId)
    .eq('employment_status', 'active');

  return (data || []).filter((row) => normalizeStoredRole(row.role) === 'company_owner').length;
}

async function performSafeEmployeeArchive(params: {
  supabase: SupabaseClient;
  companyId: string;
  actorId: string;
  actorRole: RecordRole;
  targetId: string;
  reason?: string;
  action: 'archive' | 'delete';
}) {
  const { supabase, companyId, actorId, actorRole, targetId, reason = '', action } = params;

  const { data: existing, error: fetchErr } = await supabase
    .from('employees')
    .select('id, role, full_name, employee_code, employment_status')
    .eq('company_id', companyId)
    .eq('id', targetId)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new ApiError(404, 'Employee not found.', 'NOT_FOUND');
  }

  const targetRole = normalizeStoredRole(existing.role) as RecordRole;
  const activeOwnerCount =
    targetRole === 'company_owner' ? await countActiveOwners(supabase, companyId) : 99;

  const guard = assertCanArchiveOrDeleteEmployee({
    actorRole,
    actorId,
    targetRole,
    targetId,
    targetStatus: existing.employment_status,
    activeOwnerCount,
    action,
  });

  if (!guard.allowed) {
    throw new ApiError(guard.status, guard.error || 'Action not permitted.', guard.code || 'FORBIDDEN');
  }

  // Attempt archiving with optional 0013 metadata columns; fall back cleanly to employment_status = 'inactive'
  const archivePayload = {
    employment_status: 'inactive',
    archived_at: new Date().toISOString(),
    archived_by: actorId,
    archive_reason: reason.trim() || null,
  };

  let updatedResult = await supabase
    .from('employees')
    .update(archivePayload)
    .eq('company_id', companyId)
    .eq('id', targetId)
    .select('*')
    .single();

  if (updatedResult.error) {
    const msg = (updatedResult.error.message || '').toLowerCase();
    const isMissingColumn =
      updatedResult.error.code === '42703' ||
      updatedResult.error.code === 'PGRST204' ||
      msg.includes('archived_at') ||
      msg.includes('archived_by') ||
      msg.includes('archive_reason');
    if (isMissingColumn) {
      updatedResult = await supabase
        .from('employees')
        .update({ employment_status: 'inactive' })
        .eq('company_id', companyId)
        .eq('id', targetId)
        .select('*')
        .single();
    }
  }

  if (updatedResult.error) {
    throw mapDatabaseError(updatedResult.error, 'Failed to archive employee account.');
  }

  // Revoke any open invitations so archived employees cannot register using an old link
  await supabase
    .from('invitations')
    .update({ status: 'revoked' })
    .eq('company_id', companyId)
    .eq('employee_id', targetId)
    .in('status', ['pending', 'awaiting_verification']);

  await supabase.from('audit_logs').insert({
    id: createId('aud'),
    company_id: companyId,
    actor_employee_id: actorId,
    action: action === 'delete' ? 'employee.soft_deleted' : 'employee.archived',
    entity_type: 'employee',
    entity_id: targetId,
    summary: `Archived employee ${existing.full_name} (${existing.employee_code})${reason.trim() ? ` — Reason: ${reason.trim()}` : ''}. Attendance, leave, and payroll history preserved.`,
  });

  return updatedResult.data;
}

router.get(
  '/employees/:id/details',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee: viewer } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    const companyId = company!.id;
    const targetId = req.params.id;
    const isHrOrOwner = viewer!.role === 'company_owner' || viewer!.role === 'hr_admin';
    const isSelf = viewer!.id === targetId;
    const canViewPrivate = isHrOrOwner || isSelf;

    const { data, error } = await supabase
      .from('employees')
      .select(`
        *,
        department:departments(name),
        designation:designations(title),
        location:locations(name),
        shift:shifts(name, start_time, end_time)
      `)
      .eq('company_id', companyId)
      .eq('id', targetId)
      .maybeSingle();

    if (error) throw mapDatabaseError(error, 'Failed to load employee details.');
    if (!data) throw new ApiError(404, 'Employee not found.', 'NOT_FOUND');

    let managerName: string | null = null;
    if (data.manager_id) {
      const { data: mgr } = await supabase
        .from('employees')
        .select('full_name')
        .eq('company_id', companyId)
        .eq('id', data.manager_id)
        .maybeSingle();
      managerName = mgr?.full_name || null;
    }

    const employeeRecord = sanitizeEmployeeForViewer(
      {
        ...data,
        department_name: (data as { department?: { name?: string } | null }).department?.name || null,
        designation_title: (data as { designation?: { title?: string } | null }).designation?.title || null,
        location_name: (data as { location?: { name?: string } | null }).location?.name || null,
        shift_name: (data as { shift?: { name?: string } | null }).shift?.name || null,
        manager_name: managerName,
      },
      viewer!.role,
      viewer!.id
    );

    if (!canViewPrivate) {
      res.json({
        employee: employeeRecord,
        restricted: true,
        attendance: [],
        leave_requests: [],
        leave_balances: [],
        salary_records: [],
        invitation: null,
      });
      return;
    }

    const currentYear = new Date().getFullYear();
    const [attRes, leavesRes, balancesRes, salariesRes, inviteRes] = await Promise.all([
      supabase
        .from('attendance_records')
        .select('*')
        .eq('company_id', companyId)
        .eq('employee_id', targetId)
        .order('attendance_date', { ascending: false })
        .limit(30),
      supabase
        .from('leave_requests')
        .select(`
          *,
          leave_type:leave_types(name, code),
          reviewer:employees!leave_requests_reviewed_by_fkey(full_name)
        `)
        .eq('company_id', companyId)
        .eq('employee_id', targetId)
        .order('created_at', { ascending: false })
        .limit(20),
      supabase
        .from('leave_balances')
        .select('*, leave_type:leave_types(name, code)')
        .eq('company_id', companyId)
        .eq('employee_id', targetId)
        .eq('year', currentYear),
      supabase
        .from('salary_records')
        .select('id, pay_month, pay_year, basic_salary, hra, other_allowances, deductions, gross_salary, net_salary, payment_status, payment_date')
        .eq('company_id', companyId)
        .eq('employee_id', targetId)
        .order('pay_year', { ascending: false })
        .order('pay_month', { ascending: false })
        .limit(12),
      isHrOrOwner
        ? supabase
            .from('invitations')
            .select('id, status, expires_at, created_at')
            .eq('company_id', companyId)
            .eq('employee_id', targetId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const leaveRequests = (leavesRes.data || []).map((row) => ({
      ...row,
      leave_type_name: (row as { leave_type?: { name?: string } | null }).leave_type?.name || '',
      leave_type_code: (row as { leave_type?: { code?: string } | null }).leave_type?.code || '',
      reviewer_name: (row as { reviewer?: { full_name?: string } | null }).reviewer?.full_name || null,
    }));

    const leaveBalances = (balancesRes.data || []).map((row) => ({
      ...row,
      leave_type_name: (row as { leave_type?: { name?: string } | null }).leave_type?.name || '',
      leave_type_code: (row as { leave_type?: { code?: string } | null }).leave_type?.code || '',
    }));

    const salaryRecords = (salariesRes.data || []).map((row) => ({
      ...row,
      basic_salary: Number(row.basic_salary),
      hra: Number(row.hra),
      other_allowances: Number(row.other_allowances),
      deductions: Number(row.deductions),
      gross_salary: Number(row.gross_salary),
      net_salary: Number(row.net_salary),
    }));

    const latestInvite = inviteRes?.data
      ? {
          id: inviteRes.data.id,
          status: data.auth_user_id ? 'accepted' : deriveInvitationStatus(inviteRes.data),
          expires_at: inviteRes.data.expires_at,
        }
      : isHrOrOwner && data.auth_user_id
        ? { id: null, status: 'accepted' as InvitationStatus, expires_at: null }
        : null;

    res.json({
      employee: employeeRecord,
      restricted: false,
      attendance: attRes.data || [],
      leave_requests: leaveRequests,
      leave_balances: leaveBalances,
      salary_records: salaryRecords,
      invitation: latestInvite,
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
          reqHost: getRequestPublicHost(req.headers),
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
      const targetRole = normalizeStoredRole(existing.role) as RecordRole;
      if (parsed.role && parsed.role !== targetRole) {
        const activeOwnerCount =
          targetRole === 'company_owner' ? await countActiveOwners(supabase, company!.id) : 99;
        const roleGuard = assertCanChangeEmployeeRole({
          actorRole: actor!.role,
          actorId: actor!.id,
          targetRole,
          targetId,
          nextRole: parsed.role,
          activeOwnerCount,
        });
        if (!roleGuard.allowed) {
          throw new ApiError(roleGuard.status, roleGuard.error || 'Role change forbidden.', roleGuard.code || 'FORBIDDEN');
        }
      }
      if (parsed.employment_status === 'inactive') {
        const activeOwnerCount =
          targetRole === 'company_owner' ? await countActiveOwners(supabase, company!.id) : 99;
        const deactivateGuard = assertCanArchiveOrDeleteEmployee({
          actorRole: actor!.role,
          actorId: actor!.id,
          targetRole,
          targetId,
          activeOwnerCount,
          action: 'deactivate',
        });
        if (!deactivateGuard.allowed) {
          throw new ApiError(
            deactivateGuard.status,
            deactivateGuard.error || 'Cannot deactivate this account.',
            deactivateGuard.code || 'FORBIDDEN'
          );
        }
      }
      if (targetRole === 'company_owner' && actor!.role !== 'company_owner') {
        throw new ApiError(403, 'Only Company Owner can modify the Owner profile.', 'FORBIDDEN');
      }
      if (targetRole === 'hr_admin' && targetId !== actor!.id && actor!.role !== 'company_owner') {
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
      .select('role, full_name, employment_status')
      .eq('company_id', company!.id)
      .eq('id', targetId)
      .maybeSingle();

    if (!existing) throw new ApiError(404, 'Employee not found.', 'NOT_FOUND');

    const targetRole = normalizeStoredRole(existing.role) as RecordRole;
    if (employment_status === 'inactive') {
      const activeOwnerCount =
        targetRole === 'company_owner' ? await countActiveOwners(supabase, company!.id) : 99;
      const guard = assertCanArchiveOrDeleteEmployee({
        actorRole: actor!.role,
        actorId: actor!.id,
        targetRole,
        targetId,
        targetStatus: existing.employment_status,
        activeOwnerCount,
        action: 'deactivate',
      });
      if (!guard.allowed) {
        throw new ApiError(guard.status, guard.error || 'Action not permitted.', guard.code || 'FORBIDDEN');
      }
    } else if (
      (targetRole === 'company_owner' || targetRole === 'hr_admin') &&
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

// Soft-delete / archive employee account (preserves attendance, leave, payroll, and audit history)
router.post(
  '/employees/:id/archive',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee: actor } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    const body = z
      .object({ reason: z.string().trim().max(300).optional().default('') })
      .parse(req.body || {});

    const employee = await performSafeEmployeeArchive({
      supabase,
      companyId: company!.id,
      actorId: actor!.id,
      actorRole: actor!.role,
      targetId: req.params.id,
      reason: body.reason,
      action: 'archive',
    });

    res.json({
      employee,
      archived: true,
      message: 'Employee archived safely. All attendance, leave, payroll, and audit records were preserved.',
    });
  })
);

// DELETE maps to safe soft-delete/archive to guarantee HR historical records are never silently wiped
router.delete(
  '/employees/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee: actor } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    const reason =
      typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';

    const employee = await performSafeEmployeeArchive({
      supabase,
      companyId: company!.id,
      actorId: actor!.id,
      actorRole: actor!.role,
      targetId: req.params.id,
      reason,
      action: 'delete',
    });

    res.json({
      ok: true,
      archived: true,
      employee,
      message:
        'Employee account was archived (soft-deleted) to preserve attendance, leave, payroll, and audit history.',
    });
  })
);

export default router;
