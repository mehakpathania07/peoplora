import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, ApiError, mapDatabaseError } from '../lib/errors.ts';
import { createId } from '../lib/ids.ts';
import { assertCanDeleteSalaryRecord } from '../lib/recordGuards.ts';
import {
  assertNoForbiddenTenantOverride,
  requireRole,
  requireSupabaseUser,
  requireWorkspaceMember,
} from '../middleware/auth.ts';

const router = Router();

const salarySchema = z.object({
  employee_id: z.string().trim().min(1),
  pay_month: z.coerce.number().int().min(1).max(12),
  pay_year: z.coerce.number().int().min(2000).max(2100),
  basic_salary: z.coerce.number().min(0).max(100_000_000),
  hra: z.coerce.number().min(0).max(100_000_000).default(0),
  other_allowances: z.coerce.number().min(0).max(100_000_000).default(0),
  deductions: z.coerce.number().min(0).max(100_000_000).default(0),
  payment_status: z.enum(['draft', 'verified', 'paid']).default('verified'),
  payment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  remarks: z.string().trim().max(400).optional().default(''),
});

const salaryUpdateSchema = salarySchema
  .omit({ employee_id: true, pay_month: true, pay_year: true })
  .partial();

router.get(
  '/salaries',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    const isHrOrOwner = employee!.role === 'company_owner' || employee!.role === 'hr_admin';
    const requestedEmployeeId =
      typeof req.query.employee_id === 'string' ? req.query.employee_id.trim() : '';
    if (!isHrOrOwner && requestedEmployeeId && requestedEmployeeId !== employee!.id) {
      throw new ApiError(403, 'You can only view your own salary records.', 'FORBIDDEN');
    }
    const month = Number(req.query.month) || 0;
    const year = Number(req.query.year) || 0;

    let query = supabase
      .from('salary_records')
      .select(`
        *,
        employee:employees!salary_records_employee_id_fkey(
          full_name,
          employee_code,
          joining_date,
          department:departments(name),
          designation:designations(title)
        )
      `)
      .eq('company_id', company!.id)
      .order('pay_year', { ascending: false })
      .order('pay_month', { ascending: false })
      .order('created_at', { ascending: false });

    if (!isHrOrOwner) {
      query = query.eq('employee_id', employee!.id);
    }
    if (month >= 1 && month <= 12) {
      query = query.eq('pay_month', month);
    }
    if (year >= 2000 && year <= 2100) {
      query = query.eq('pay_year', year);
    }

    const { data, error } = await query;
    if (error) throw mapDatabaseError(error, 'Failed to load salary records.');

    const records = (data || []).map((row) => {
      const emp = (row as {
        employee?: {
          full_name?: string;
          employee_code?: string;
          joining_date?: string;
          department?: { name?: string } | null;
          designation?: { title?: string } | null;
        } | null;
      }).employee;
      return {
        ...row,
        basic_salary: Number(row.basic_salary),
        hra: Number(row.hra),
        other_allowances: Number(row.other_allowances),
        deductions: Number(row.deductions),
        gross_salary: Number(row.gross_salary),
        net_salary: Number(row.net_salary),
        employee_name: emp?.full_name || '',
        employee_code: emp?.employee_code || '',
        joining_date: emp?.joining_date || '',
        department_name: emp?.department?.name || null,
        designation_title: emp?.designation?.title || null,
      };
    });

    res.json({ records });
  })
);

router.post(
  '/salaries',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee: actor } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    const input = salarySchema.parse(req.body);

    const gross = input.basic_salary + input.hra + input.other_allowances;
    if (input.deductions > gross) {
      throw new ApiError(400, 'Deductions cannot exceed gross salary.', 'INVALID_SALARY');
    }

    const { data: targetEmployee } = await supabase
      .from('employees')
      .select('id, full_name')
      .eq('company_id', company!.id)
      .eq('id', input.employee_id)
      .maybeSingle();

    if (!targetEmployee) {
      throw new ApiError(404, 'Employee not found in this workspace.', 'NOT_FOUND');
    }

    const { data, error } = await supabase
      .from('salary_records')
      .insert({
        id: createId('sal'),
        company_id: company!.id,
        employee_id: input.employee_id,
        pay_month: input.pay_month,
        pay_year: input.pay_year,
        basic_salary: input.basic_salary,
        hra: input.hra,
        other_allowances: input.other_allowances,
        deductions: input.deductions,
        payment_status: input.payment_status,
        payment_date: input.payment_date || null,
        remarks: input.remarks,
        verified_by: input.payment_status === 'draft' ? null : actor!.id,
      })
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to save salary record.');

    await Promise.all([
      supabase.from('notifications').insert({
        id: createId('ntf'),
        company_id: company!.id,
        employee_id: input.employee_id,
        title: 'Salary record updated',
        message: `A salary slip for ${input.pay_month}/${input.pay_year} is now available.`,
        link_path: 'salaries',
      }),
      supabase.from('audit_logs').insert({
        id: createId('aud'),
        company_id: company!.id,
        actor_employee_id: actor!.id,
        action: 'salary.created',
        entity_type: 'salary_record',
        entity_id: data.id,
        summary: `Created salary record for ${targetEmployee.full_name} (${input.pay_month}/${input.pay_year})`,
      }),
    ]);

    res.status(201).json({ record: data });
  })
);

router.patch(
  '/salaries/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee: actor } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    const input = salaryUpdateSchema.parse(req.body);

    const { data: existing } = await supabase
      .from('salary_records')
      .select('*')
      .eq('company_id', company!.id)
      .eq('id', req.params.id)
      .single();

    if (!existing) throw new ApiError(404, 'Salary record not found.', 'NOT_FOUND');

    const basic = input.basic_salary ?? Number(existing.basic_salary);
    const hra = input.hra ?? Number(existing.hra);
    const other = input.other_allowances ?? Number(existing.other_allowances);
    const deductions = input.deductions ?? Number(existing.deductions);

    if (deductions > basic + hra + other) {
      throw new ApiError(400, 'Deductions cannot exceed gross salary.', 'INVALID_SALARY');
    }

    const { data, error } = await supabase
      .from('salary_records')
      .update({
        ...input,
        verified_by: input.payment_status && input.payment_status !== 'draft' ? actor!.id : existing.verified_by,
      })
      .eq('company_id', company!.id)
      .eq('id', req.params.id)
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to update salary record.');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: actor!.id,
      action: 'salary.updated',
      entity_type: 'salary_record',
      entity_id: data.id,
      summary: `Updated salary record (${existing.pay_month}/${existing.pay_year}) — status: ${data.payment_status}`,
    });

    res.json({ record: data });
  })
);

router.delete(
  '/salaries/:id',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee: actor } = req.auth!;
    const { data: existing } = await supabase
      .from('salary_records')
      .select('id, pay_month, pay_year, payment_status, employee:employees!salary_records_employee_id_fkey(full_name)')
      .eq('company_id', company!.id)
      .eq('id', req.params.id)
      .maybeSingle();

    if (!existing) throw new ApiError(404, 'Salary record not found.', 'NOT_FOUND');

    const guard = assertCanDeleteSalaryRecord(existing.payment_status, actor!.role);
    if (!guard.allowed) {
      throw new ApiError(guard.status, guard.error || 'Cannot delete salary record.', guard.code || 'CONFLICT');
    }

    const { data: deleted, error } = await supabase
      .from('salary_records')
      .delete()
      .eq('company_id', company!.id)
      .eq('id', req.params.id)
      .neq('payment_status', 'paid')
      .select('id, pay_month, pay_year')
      .maybeSingle();

    if (error) throw mapDatabaseError(error, 'Failed to delete salary record.');
    if (!deleted) {
      throw new ApiError(409, 'Paid salary records cannot be deleted.', 'PAID_RECORD_LOCKED');
    }

    const empName =
      (existing as { employee?: { full_name?: string } | null }).employee?.full_name || 'employee';

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: actor!.id,
      action: 'salary.deleted',
      entity_type: 'salary_record',
      entity_id: deleted.id,
      summary: `Deleted ${existing.payment_status} salary record for ${empName} (${deleted.pay_month}/${deleted.pay_year})`,
    });

    res.json({ ok: true });
  })
);

export default router;
