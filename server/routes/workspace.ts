import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, ApiError, mapDatabaseError } from '../lib/errors.ts';
import { createId, createWorkspaceSlug } from '../lib/ids.ts';
import {
  assertNoForbiddenTenantOverride,
  assertVerifiedUserAndRole,
  normalizeStoredRole,
  requireRole,
  requireSupabaseUser,
  requireWorkspaceMember,
} from '../middleware/auth.ts';
import type { Company, Employee } from '../../src/types/index.ts';

const router = Router();

const registerSchema = z.object({
  company_name: z.string().trim().min(2, 'Company name must be at least 2 characters.').max(160),
  company_email: z.string().trim().email('Please enter a valid company email address.'),
  industry: z.string().trim().max(100).optional().default(''),
  company_size: z.enum(['1-19', '20-50', '51-150', '151-300', '301-500', '500+']).default('20-50'),
  country: z.string().trim().min(2, 'Please enter a valid country.').max(80).default('India'),
  timezone: z.string().trim().min(2).max(80).default('Asia/Kolkata'),
  owner_name: z.string().trim().min(2, 'Owner full name must be at least 2 characters.').max(120),
  owner_phone: z.string().trim().max(30).optional().default(''),
});

const updateCompanySchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  email: z.string().trim().email().optional(),
  industry: z.string().trim().max(100).optional(),
  company_size: z.enum(['1-19', '20-50', '51-150', '151-300', '301-500', '500+']).optional(),
  country: z.string().trim().min(2).max(80).optional(),
  timezone: z.string().trim().min(2).max(80).optional(),
  working_days: z.array(z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])).min(1).max(7).optional(),
  brand_color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Brand accent must be a valid 6-digit hex color (e.g. #FF2D95).')
    .transform((v) => v.toUpperCase())
    .optional(),
  setup_completed: z.boolean().optional(),
});

// Get authenticated user's profile & workspace status
// Always resolves company strictly via auth_user_id -> employee -> company_id in DB.
router.get(
  '/auth/me',
  requireSupabaseUser,
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (auth.company) {
      assertNoForbiddenTenantOverride(req, auth.company.id);
    }
    if (auth.employee && auth.employee.employment_status !== 'active') {
      throw new ApiError(
        403,
        'Your employee account is inactive. Please contact HR.',
        'ACCOUNT_INACTIVE'
      );
    }
    res.json({
      user: {
        id: auth.userId,
        email: auth.email,
        email_verified: auth.emailVerified,
      },
      workspace_exists: Boolean(auth.employee && auth.company),
      company: auth.company,
      employee: auth.employee,
    });
  })
);

const verifyRoleSchema = z.object({
  expected_role: z.enum(['company_owner', 'hr_admin', 'employee']),
});

// Verify that the selected sign-in role matches the authenticated user's actual DB role.
// Never grants permissions; used purely to enforce accurate role-specific sign-in.
router.post(
  '/auth/verify-role',
  requireSupabaseUser,
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const { expected_role } = verifyRoleSchema.parse(req.body);

    const result = assertVerifiedUserAndRole(
      { email_confirmed_at: auth.emailVerified ? 'verified' : null },
      auth.employee,
      auth.company,
      expected_role
    );

    res.json(result);
  })
);

// Atomic Company Workspace Registration via PostgreSQL RPC
// Never requires the company name to already exist; always creates a new unique
// company ID, workspace slug, and company_owner profile linked via auth_user_id.
router.post(
  '/workspace/register',
  requireSupabaseUser,
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (auth.employee) {
      throw new ApiError(409, 'Your account already belongs to a company workspace.', 'WORKSPACE_EXISTS');
    }
    if (req.body && typeof req.body === 'object') {
      const raw = req.body as Record<string, unknown>;
      if (
        'role' in raw ||
        'company_id' in raw ||
        'auth_user_id' in raw ||
        'employee_id' in raw ||
        'slug' in raw
      ) {
        throw new ApiError(
          403,
          'Role, company ID, employee ID, slug, and account ID cannot be supplied during registration.',
          'FORBIDDEN_FIELD'
        );
      }
    }

    const input = registerSchema.parse(req.body);
    const companyId = createId('cmp');
    const employeeId = createId('emp');
    const workspaceSlug = createWorkspaceSlug(input.company_name);

    const baseParams = {
      p_company_id: companyId,
      p_employee_id: employeeId,
      p_company_name: input.company_name,
      p_company_email: input.company_email.toLowerCase(),
      p_industry: input.industry,
      p_company_size: input.company_size,
      p_country: input.country,
      p_timezone: input.timezone,
      p_owner_name: input.owner_name,
      p_owner_phone: input.owner_phone,
    };

    // Call the migration-0009 11-arg atomic RPC (includes p_slug).
    let { data: rpcData, error: rpcError } = await auth.supabase.rpc('register_company_workspace', {
      ...baseParams,
      p_slug: workspaceSlug,
    });

    // Safe backwards compatibility when live DB is still on migration 0002–0008 (10-arg RPC)
    const isSignatureMismatch =
      rpcError &&
      (rpcError.code === 'PGRST202' ||
        (rpcError.message || '').toLowerCase().includes('could not find the function'));

    if (isSignatureMismatch) {
      const fallback = await auth.supabase.rpc('register_company_workspace', baseParams);
      rpcData = fallback.data;
      rpcError = fallback.error;
    }

    if (rpcError) {
      throw mapDatabaseError(rpcError, 'Failed to register company workspace.');
    }

    const [{ data: companyRow, error: cmpFetchErr }, { data: employeeRow, error: empFetchErr }] =
      await Promise.all([
        auth.supabase.from('companies').select('*').eq('id', companyId).maybeSingle(),
        auth.supabase.from('employees').select('*').eq('id', employeeId).maybeSingle(),
      ]);

    if (cmpFetchErr || empFetchErr || !companyRow || !employeeRow) {
      throw new ApiError(
        500,
        'Your workspace was created, but could not be verified immediately. Please sign in again.',
        'WORKSPACE_VERIFY_FAILED'
      );
    }

    const rpcRecord =
      rpcData && typeof rpcData === 'object' ? (rpcData as { slug?: string }) : null;
    const company: Company = {
      ...(companyRow as Company),
      slug: (companyRow as Company).slug || rpcRecord?.slug || workspaceSlug,
    };
    const employee: Employee = {
      ...(employeeRow as Employee),
      role: normalizeStoredRole((employeeRow as Employee).role),
    };

    res.status(201).json({ company, employee, workspace_slug: company.slug });
  })
);

// Get company settings + org catalogs
router.get(
  '/workspace',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company } = req.auth!;
    const companyId = company!.id;
    assertNoForbiddenTenantOverride(req, companyId);

    const [departmentsRes, designationsRes, locationsRes, shiftsRes, leaveTypesRes, holidaysRes] =
      await Promise.all([
        supabase.from('departments').select('*').eq('company_id', companyId).order('name'),
        supabase.from('designations').select('*').eq('company_id', companyId).order('title'),
        supabase.from('locations').select('*').eq('company_id', companyId).order('name'),
        supabase.from('shifts').select('*').eq('company_id', companyId).order('name'),
        supabase.from('leave_types').select('*').eq('company_id', companyId).order('name'),
        supabase.from('holidays').select('*').eq('company_id', companyId).order('holiday_date'),
      ]);

    res.json({
      company,
      departments: departmentsRes.data || [],
      designations: designationsRes.data || [],
      locations: locationsRes.data || [],
      shifts: shiftsRes.data || [],
      leave_types: leaveTypesRes.data || [],
      holidays: holidaysRes.data || [],
    });
  })
);

// Update company settings (Owner only)
router.patch(
  '/workspace',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner'),
  asyncHandler(async (req, res) => {
    const { supabase, company } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    if (req.body && typeof req.body === 'object') {
      const raw = req.body as Record<string, unknown>;
      if (('id' in raw && String(raw.id) !== company!.id) || 'created_by' in raw) {
        throw new ApiError(403, 'You cannot reassign company ownership or ID.', 'FORBIDDEN_FIELD');
      }
    }
    const input = updateCompanySchema.parse(req.body);

    const { data, error } = await supabase
      .from('companies')
      .update(input)
      .eq('id', company!.id)
      .select('*')
      .single();

    if (error) {
      throw mapDatabaseError(error, 'Failed to update company settings.');
    }

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: req.auth!.employee!.id,
      action: 'company.updated',
      entity_type: 'company',
      entity_id: company!.id,
      summary: `Updated company workspace settings (${Object.keys(input).join(', ') || 'settings'})`,
    });

    res.json({ company: data });
  })
);

// Dependency inspection before deleting org catalog records
router.get(
  '/workspace/:resource/:id/dependencies',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company } = req.auth!;
    const companyId = company!.id;
    const { resource, id } = req.params;

    if (resource === 'departments') {
      const [empRes, desRes, jobRes] = await Promise.all([
        supabase
          .from('employees')
          .select('id', { count: 'exact', head: true })
          .eq('company_id', companyId)
          .eq('department_id', id),
        supabase
          .from('designations')
          .select('id', { count: 'exact', head: true })
          .eq('company_id', companyId)
          .eq('department_id', id),
        supabase
          .from('job_openings')
          .select('id', { count: 'exact', head: true })
          .eq('company_id', companyId)
          .eq('department_id', id),
      ]);
      const counts = {
        employees: empRes.count || 0,
        designations: desRes.count || 0,
        job_openings: jobRes.count || 0,
      };
      const total = counts.employees + counts.designations + counts.job_openings;
      res.json({ resource, id, counts, total });
      return;
    }

    if (resource === 'designations') {
      const empRes = await supabase
        .from('employees')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', companyId)
        .eq('designation_id', id);
      const counts = { employees: empRes.count || 0 };
      res.json({ resource, id, counts, total: counts.employees });
      return;
    }

    if (resource === 'locations') {
      const [empRes, jobRes] = await Promise.all([
        supabase
          .from('employees')
          .select('id', { count: 'exact', head: true })
          .eq('company_id', companyId)
          .eq('location_id', id),
        supabase
          .from('job_openings')
          .select('id', { count: 'exact', head: true })
          .eq('company_id', companyId)
          .eq('location_id', id),
      ]);
      const counts = {
        employees: empRes.count || 0,
        job_openings: jobRes.count || 0,
      };
      res.json({ resource, id, counts, total: counts.employees + counts.job_openings });
      return;
    }

    if (resource === 'shifts') {
      const empRes = await supabase
        .from('employees')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', companyId)
        .eq('shift_id', id);
      const counts = { employees: empRes.count || 0 };
      res.json({ resource, id, counts, total: counts.employees });
      return;
    }

    throw new ApiError(400, 'Unsupported catalog resource.', 'INVALID_RESOURCE');
  })
);

// Departments CRUD
router.post(
  '/workspace/departments',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const body = z
      .object({
        name: z.string().trim().min(2).max(100),
        description: z.string().trim().max(300).optional().default(''),
      })
      .parse(req.body);

    const { data, error } = await supabase
      .from('departments')
      .insert({ id: createId('dept'), company_id: company!.id, name: body.name, description: body.description })
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to create department.');
    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'department.created',
      entity_type: 'department',
      entity_id: data.id,
      summary: `Created department "${data.name}"`,
    });
    res.status(201).json({ department: data });
  })
);

router.patch(
  '/workspace/departments/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const body = z
      .object({
        name: z.string().trim().min(2).max(100).optional(),
        description: z.string().trim().max(300).optional(),
      })
      .parse(req.body);

    const { data, error } = await supabase
      .from('departments')
      .update(body)
      .eq('id', req.params.id)
      .eq('company_id', company!.id)
      .select('*')
      .maybeSingle();

    if (error) throw mapDatabaseError(error, 'Failed to update department.');
    if (!data) throw new ApiError(404, 'Department not found.', 'NOT_FOUND');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'department.updated',
      entity_type: 'department',
      entity_id: data.id,
      summary: `Updated department "${data.name}"`,
    });
    res.json({ department: data });
  })
);

router.delete(
  '/workspace/departments/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const { data: deleted, error } = await supabase
      .from('departments')
      .delete()
      .eq('id', req.params.id)
      .eq('company_id', company!.id)
      .select('id, name')
      .maybeSingle();
    if (error) throw mapDatabaseError(error, 'Failed to delete department.');
    if (!deleted) throw new ApiError(404, 'Department not found.', 'NOT_FOUND');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'department.deleted',
      entity_type: 'department',
      entity_id: deleted.id,
      summary: `Deleted department "${deleted.name}" (linked records preserved without department assignment)`,
    });
    res.json({ ok: true });
  })
);

// Designations CRUD
router.post(
  '/workspace/designations',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const body = z
      .object({
        title: z.string().trim().min(2).max(100),
        department_id: z.string().trim().nullable().optional().default(null),
      })
      .parse(req.body);

    if (body.department_id) {
      const { data: dept } = await supabase
        .from('departments')
        .select('id')
        .eq('company_id', company!.id)
        .eq('id', body.department_id)
        .maybeSingle();
      if (!dept) {
        throw new ApiError(400, 'Selected department does not belong to this workspace.', 'INVALID_REFERENCE');
      }
    }

    const { data, error } = await supabase
      .from('designations')
      .insert({
        id: createId('des'),
        company_id: company!.id,
        title: body.title,
        department_id: body.department_id || null,
      })
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to create designation.');
    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'designation.created',
      entity_type: 'designation',
      entity_id: data.id,
      summary: `Created designation "${data.title}"`,
    });
    res.status(201).json({ designation: data });
  })
);

router.patch(
  '/workspace/designations/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const body = z
      .object({
        title: z.string().trim().min(2).max(100).optional(),
        department_id: z.string().trim().nullable().optional(),
      })
      .parse(req.body);

    if (body.department_id) {
      const { data: dept } = await supabase
        .from('departments')
        .select('id')
        .eq('company_id', company!.id)
        .eq('id', body.department_id)
        .maybeSingle();
      if (!dept) {
        throw new ApiError(400, 'Selected department does not belong to this workspace.', 'INVALID_REFERENCE');
      }
    }

    const updateData = {
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.department_id !== undefined ? { department_id: body.department_id || null } : {}),
    };

    const { data, error } = await supabase
      .from('designations')
      .update(updateData)
      .eq('id', req.params.id)
      .eq('company_id', company!.id)
      .select('*')
      .maybeSingle();

    if (error) throw mapDatabaseError(error, 'Failed to update designation.');
    if (!data) throw new ApiError(404, 'Designation not found.', 'NOT_FOUND');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'designation.updated',
      entity_type: 'designation',
      entity_id: data.id,
      summary: `Updated designation "${data.title}"`,
    });
    res.json({ designation: data });
  })
);

router.delete(
  '/workspace/designations/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const { data: deleted, error } = await supabase
      .from('designations')
      .delete()
      .eq('id', req.params.id)
      .eq('company_id', company!.id)
      .select('id, title')
      .maybeSingle();
    if (error) throw mapDatabaseError(error, 'Failed to delete designation.');
    if (!deleted) throw new ApiError(404, 'Designation not found.', 'NOT_FOUND');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'designation.deleted',
      entity_type: 'designation',
      entity_id: deleted.id,
      summary: `Deleted designation "${deleted.title}" (linked employees preserved)`,
    });
    res.json({ ok: true });
  })
);

// Locations CRUD
router.post(
  '/workspace/locations',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const body = z
      .object({
        name: z.string().trim().min(2).max(100),
        city: z.string().trim().max(80).optional().default(''),
        state: z.string().trim().max(80).optional().default(''),
        country: z.string().trim().max(80).optional().default('India'),
        is_headquarters: z.boolean().optional().default(false),
      })
      .parse(req.body);

    const { data, error } = await supabase
      .from('locations')
      .insert({
        id: createId('loc'),
        company_id: company!.id,
        ...body,
      })
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to create location.');
    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'location.created',
      entity_type: 'location',
      entity_id: data.id,
      summary: `Created location "${data.name}"`,
    });
    res.status(201).json({ location: data });
  })
);

router.patch(
  '/workspace/locations/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const body = z
      .object({
        name: z.string().trim().min(2).max(100).optional(),
        city: z.string().trim().max(80).optional(),
        state: z.string().trim().max(80).optional(),
        country: z.string().trim().max(80).optional(),
        is_headquarters: z.boolean().optional(),
      })
      .parse(req.body);

    const { data, error } = await supabase
      .from('locations')
      .update(body)
      .eq('id', req.params.id)
      .eq('company_id', company!.id)
      .select('*')
      .maybeSingle();

    if (error) throw mapDatabaseError(error, 'Failed to update location.');
    if (!data) throw new ApiError(404, 'Location not found.', 'NOT_FOUND');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'location.updated',
      entity_type: 'location',
      entity_id: data.id,
      summary: `Updated location "${data.name}"`,
    });
    res.json({ location: data });
  })
);

router.delete(
  '/workspace/locations/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const { data: deleted, error } = await supabase
      .from('locations')
      .delete()
      .eq('id', req.params.id)
      .eq('company_id', company!.id)
      .select('id, name')
      .maybeSingle();
    if (error) throw mapDatabaseError(error, 'Failed to delete location.');
    if (!deleted) throw new ApiError(404, 'Location not found.', 'NOT_FOUND');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'location.deleted',
      entity_type: 'location',
      entity_id: deleted.id,
      summary: `Deleted location "${deleted.name}" (linked records preserved)`,
    });
    res.json({ ok: true });
  })
);

// Shifts CRUD
router.post(
  '/workspace/shifts',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const body = z
      .object({
        name: z.string().trim().min(2).max(100),
        start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
        end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
        grace_minutes: z.coerce.number().int().min(0).max(180).default(15),
        is_default: z.boolean().optional().default(false),
      })
      .parse(req.body);

    const { data, error } = await supabase
      .from('shifts')
      .insert({
        id: createId('shf'),
        company_id: company!.id,
        name: body.name,
        start_time: body.start_time,
        end_time: body.end_time,
        grace_minutes: body.grace_minutes,
        is_default: body.is_default,
      })
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to create shift.');
    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'shift.created',
      entity_type: 'shift',
      entity_id: data.id,
      summary: `Created shift "${data.name}"`,
    });
    res.status(201).json({ shift: data });
  })
);

router.patch(
  '/workspace/shifts/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const body = z
      .object({
        name: z.string().trim().min(2).max(100).optional(),
        start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
        end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
        grace_minutes: z.coerce.number().int().min(0).max(180).optional(),
        is_default: z.boolean().optional(),
      })
      .parse(req.body);

    const { data, error } = await supabase
      .from('shifts')
      .update(body)
      .eq('id', req.params.id)
      .eq('company_id', company!.id)
      .select('*')
      .maybeSingle();

    if (error) throw mapDatabaseError(error, 'Failed to update shift.');
    if (!data) throw new ApiError(404, 'Shift not found.', 'NOT_FOUND');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'shift.updated',
      entity_type: 'shift',
      entity_id: data.id,
      summary: `Updated shift "${data.name}"`,
    });
    res.json({ shift: data });
  })
);

router.delete(
  '/workspace/shifts/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const { data: deleted, error } = await supabase
      .from('shifts')
      .delete()
      .eq('id', req.params.id)
      .eq('company_id', company!.id)
      .select('id, name')
      .maybeSingle();
    if (error) throw mapDatabaseError(error, 'Failed to delete shift.');
    if (!deleted) throw new ApiError(404, 'Shift not found.', 'NOT_FOUND');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'shift.deleted',
      entity_type: 'shift',
      entity_id: deleted.id,
      summary: `Deleted shift "${deleted.name}" (linked employees preserved)`,
    });
    res.json({ ok: true });
  })
);

// Audit Logs (Company Owner only)
router.get(
  '/audit-logs',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner'),
  asyncHandler(async (req, res) => {
    const { supabase, company } = req.auth!;
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*, actor:employees!audit_logs_actor_employee_id_fkey(full_name, employee_code)')
      .eq('company_id', company!.id)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw mapDatabaseError(error, 'Failed to load audit logs.');
    const logs = (data || []).map((row) => ({
      ...row,
      actor_name: (row as { actor?: { full_name?: string } | null }).actor?.full_name || null,
      actor_code: (row as { actor?: { employee_code?: string } | null }).actor?.employee_code || null,
    }));
    res.json({ logs });
  })
);

// Holidays CRUD
router.post(
  '/workspace/holidays',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const body = z
      .object({
        name: z.string().trim().min(2).max(120),
        holiday_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        holiday_type: z.enum(['public', 'optional', 'company']).default('public'),
        description: z.string().trim().max(300).optional().default(''),
      })
      .parse(req.body);

    const { data, error } = await supabase
      .from('holidays')
      .insert({ id: createId('hol'), company_id: company!.id, ...body })
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to add holiday.');
    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'holiday.created',
      entity_type: 'holiday',
      entity_id: data.id,
      summary: `Added holiday "${data.name}" (${data.holiday_date})`,
    });
    res.status(201).json({ holiday: data });
  })
);

router.patch(
  '/workspace/holidays/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const body = z
      .object({
        name: z.string().trim().min(2).max(120).optional(),
        holiday_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        holiday_type: z.enum(['public', 'optional', 'company']).optional(),
        description: z.string().trim().max(300).optional(),
      })
      .parse(req.body);

    const { data, error } = await supabase
      .from('holidays')
      .update(body)
      .eq('id', req.params.id)
      .eq('company_id', company!.id)
      .select('*')
      .maybeSingle();

    if (error) throw mapDatabaseError(error, 'Failed to update holiday.');
    if (!data) throw new ApiError(404, 'Holiday not found.', 'NOT_FOUND');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'holiday.updated',
      entity_type: 'holiday',
      entity_id: data.id,
      summary: `Updated holiday "${data.name}" (${data.holiday_date})`,
    });
    res.json({ holiday: data });
  })
);

router.delete(
  '/workspace/holidays/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const { data: deleted, error } = await supabase
      .from('holidays')
      .delete()
      .eq('id', req.params.id)
      .eq('company_id', company!.id)
      .select('id, name, holiday_date')
      .maybeSingle();
    if (error) throw mapDatabaseError(error, 'Failed to delete holiday.');
    if (!deleted) throw new ApiError(404, 'Holiday not found.', 'NOT_FOUND');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'holiday.deleted',
      entity_type: 'holiday',
      entity_id: deleted.id,
      summary: `Deleted holiday "${deleted.name}" (${deleted.holiday_date})`,
    });
    res.json({ ok: true });
  })
);

// Announcements CRUD
router.get(
  '/announcements',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company } = req.auth!;
    const { data, error } = await supabase
      .from('announcements')
      .select('*, author:employees!announcements_published_by_fkey(full_name)')
      .eq('company_id', company!.id)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) throw mapDatabaseError(error, 'Failed to load announcements.');
    const mapped = (data || []).map((row) => ({
      ...row,
      author_name: (row as { author?: { full_name?: string } | null }).author?.full_name || null,
    }));
    res.json({ announcements: mapped });
  })
);

router.post(
  '/announcements',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const body = z
      .object({
        title: z.string().trim().min(2).max(160),
        body: z.string().trim().min(2).max(2000),
        category: z.enum(['general', 'policy', 'event', 'holiday']).default('general'),
      })
      .parse(req.body);

    const { data, error } = await supabase
      .from('announcements')
      .insert({
        id: createId('ann'),
        company_id: company!.id,
        title: body.title,
        body: body.body,
        category: body.category,
        published_by: employee!.id,
      })
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to publish announcement.');
    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'announcement.created',
      entity_type: 'announcement',
      entity_id: data.id,
      summary: `Published announcement "${data.title}"`,
    });
    res.status(201).json({ announcement: data });
  })
);

router.patch(
  '/announcements/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const body = z
      .object({
        title: z.string().trim().min(2).max(160).optional(),
        body: z.string().trim().min(2).max(2000).optional(),
        category: z.enum(['general', 'policy', 'event', 'holiday']).optional(),
      })
      .parse(req.body);

    const { data, error } = await supabase
      .from('announcements')
      .update(body)
      .eq('id', req.params.id)
      .eq('company_id', company!.id)
      .select('*')
      .maybeSingle();

    if (error) throw mapDatabaseError(error, 'Failed to update announcement.');
    if (!data) throw new ApiError(404, 'Announcement not found.', 'NOT_FOUND');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'announcement.updated',
      entity_type: 'announcement',
      entity_id: data.id,
      summary: `Updated announcement "${data.title}"`,
    });
    res.json({ announcement: data });
  })
);

router.delete(
  '/announcements/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const { data: deleted, error } = await supabase
      .from('announcements')
      .delete()
      .eq('id', req.params.id)
      .eq('company_id', company!.id)
      .select('id, title')
      .maybeSingle();
    if (error) throw mapDatabaseError(error, 'Failed to delete announcement.');
    if (!deleted) throw new ApiError(404, 'Announcement not found.', 'NOT_FOUND');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: employee!.id,
      action: 'announcement.deleted',
      entity_type: 'announcement',
      entity_id: deleted.id,
      summary: `Deleted announcement "${deleted.title}"`,
    });
    res.json({ ok: true });
  })
);

export default router;
