import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, ApiError, mapDatabaseError } from '../lib/errors.ts';
import { createId, getTodayIsoDate } from '../lib/ids.ts';
import {
  assertNoForbiddenTenantOverride,
  requireRole,
  requireSupabaseUser,
  requireWorkspaceMember,
} from '../middleware/auth.ts';

const router = Router();

router.get(
  '/attendance/today',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const today = getTodayIsoDate(company!.timezone || 'Asia/Kolkata');

    const { data, error } = await supabase
      .from('attendance_records')
      .select('*')
      .eq('company_id', company!.id)
      .eq('employee_id', employee!.id)
      .eq('attendance_date', today)
      .maybeSingle();

    if (error) throw mapDatabaseError(error, 'Failed to load today attendance.');
    res.json({ date: today, record: data || null });
  })
);

router.post(
  '/attendance/check-in',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    if (
      req.body &&
      typeof req.body === 'object' &&
      'employee_id' in req.body &&
      String((req.body as { employee_id?: unknown }).employee_id || '').trim() !== employee!.id
    ) {
      throw new ApiError(403, 'You can only check in for your own account.', 'FORBIDDEN');
    }
    const today = getTodayIsoDate(company!.timezone || 'Asia/Kolkata');
    const body = z.object({ notes: z.string().trim().max(300).optional().default('') }).parse(req.body || {});

    const { data: existing } = await supabase
      .from('attendance_records')
      .select('id, check_in, check_out')
      .eq('company_id', company!.id)
      .eq('employee_id', employee!.id)
      .eq('attendance_date', today)
      .maybeSingle();

    if (existing?.check_in) {
      throw new ApiError(409, 'You have already checked in today.', 'DUPLICATE_CHECK_IN');
    }

    const nowIso = new Date().toISOString();
    const { data, error } = existing
      ? await supabase
          .from('attendance_records')
          .update({ check_in: nowIso, status: 'present', notes: body.notes })
          .eq('id', existing.id)
          .eq('company_id', company!.id)
          .select('*')
          .single()
      : await supabase
          .from('attendance_records')
          .insert({
            id: createId('att'),
            company_id: company!.id,
            employee_id: employee!.id,
            attendance_date: today,
            check_in: nowIso,
            status: 'present',
            notes: body.notes,
          })
          .select('*')
          .single();

    if (error) throw mapDatabaseError(error, 'Failed to check in.');
    res.status(201).json({ record: data });
  })
);

router.post(
  '/attendance/check-out',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const today = getTodayIsoDate(company!.timezone || 'Asia/Kolkata');

    const { data: existing, error: fetchError } = await supabase
      .from('attendance_records')
      .select('*')
      .eq('company_id', company!.id)
      .eq('employee_id', employee!.id)
      .eq('attendance_date', today)
      .maybeSingle();

    if (fetchError) throw mapDatabaseError(fetchError, 'Failed to verify attendance status.');
    if (!existing || !existing.check_in) {
      throw new ApiError(400, 'Please check in before attempting to check out.', 'NOT_CHECKED_IN');
    }
    if (existing.check_out) {
      throw new ApiError(409, 'You have already checked out today.', 'DUPLICATE_CHECK_OUT');
    }

    const checkOutMs = Date.now();
    const checkInMs = new Date(existing.check_in).getTime();
    const workMinutes = Math.max(0, Math.floor((checkOutMs - checkInMs) / 60_000));
    const status = workMinutes < 240 ? 'half_day' : 'present';

    const { data, error } = await supabase
      .from('attendance_records')
      .update({
        check_out: new Date(checkOutMs).toISOString(),
        work_minutes: workMinutes,
        status,
      })
      .eq('id', existing.id)
      .eq('company_id', company!.id)
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to check out.');
    res.json({ record: data });
  })
);

router.get(
  '/attendance',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    const isHrOrOwner = employee!.role === 'company_owner' || employee!.role === 'hr_admin';
    const scope = typeof req.query.scope === 'string' ? req.query.scope : 'me';
    const requestedEmployeeId =
      typeof req.query.employee_id === 'string' ? req.query.employee_id.trim() : '';
    if (!isHrOrOwner && scope === 'company') {
      throw new ApiError(403, 'You do not have permission to view company-wide attendance.', 'FORBIDDEN');
    }
    if (!isHrOrOwner && requestedEmployeeId && requestedEmployeeId !== employee!.id) {
      throw new ApiError(403, 'You can only view your own attendance records.', 'FORBIDDEN');
    }
    const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : '';
    const dateFilter = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : '';

    let query = supabase
      .from('attendance_records')
      .select(`
        *,
        employee:employees(full_name, employee_code, department:departments(name))
      `)
      .eq('company_id', company!.id)
      .order('attendance_date', { ascending: false });

    if (!isHrOrOwner || scope !== 'company') {
      query = query.eq('employee_id', employee!.id);
    } else if (requestedEmployeeId) {
      query = query.eq('employee_id', requestedEmployeeId);
    }

    if (dateFilter) {
      query = query.eq('attendance_date', dateFilter);
    } else if (month) {
      const [y, m] = month.split('-').map(Number);
      const startDate = `${month}-01`;
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const endDate = `${month}-${String(lastDay).padStart(2, '0')}`;
      query = query.gte('attendance_date', startDate).lte('attendance_date', endDate);
    }

    const { data, error } = await query.limit(300);
    if (error) throw mapDatabaseError(error, 'Failed to load attendance records.');

    const records = (data || []).map((row) => {
      const emp = (row as { employee?: { full_name?: string; employee_code?: string; department?: { name?: string } | null } | null }).employee;
      return {
        ...row,
        employee_name: emp?.full_name || '',
        employee_code: emp?.employee_code || '',
        department_name: emp?.department?.name || null,
      };
    });

    res.json({ records });
  })
);

router.post(
  '/attendance/mark',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    const body = z
      .object({
        employee_id: z.string().trim().min(1),
        attendance_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        status: z.enum(['present', 'late', 'half_day', 'absent', 'on_leave']),
        notes: z.string().trim().max(300).optional().default(''),
      })
      .parse(req.body);

    const { data: targetEmployee } = await supabase
      .from('employees')
      .select('id, full_name')
      .eq('company_id', company!.id)
      .eq('id', body.employee_id)
      .maybeSingle();

    if (!targetEmployee) {
      throw new ApiError(404, 'Employee not found in this workspace.', 'NOT_FOUND');
    }

    const { data: existing } = await supabase
      .from('attendance_records')
      .select('id')
      .eq('company_id', company!.id)
      .eq('employee_id', body.employee_id)
      .eq('attendance_date', body.attendance_date)
      .maybeSingle();

    const { data, error } = existing
      ? await supabase
          .from('attendance_records')
          .update({ status: body.status, notes: body.notes })
          .eq('id', existing.id)
          .eq('company_id', company!.id)
          .select('*')
          .single()
      : await supabase
          .from('attendance_records')
          .insert({
            id: createId('att'),
            company_id: company!.id,
            employee_id: body.employee_id,
            attendance_date: body.attendance_date,
            status: body.status,
            notes: body.notes,
          })
          .select('*')
          .single();

    if (error) throw mapDatabaseError(error, 'Failed to mark attendance.');

    await supabase.from('audit_logs').insert({
      id: createId('aud'),
      company_id: company!.id,
      actor_employee_id: req.auth!.employee!.id,
      action: 'attendance.marked',
      entity_type: 'attendance',
      entity_id: data.id,
      summary: `Marked ${targetEmployee.full_name} as ${body.status} on ${body.attendance_date}`,
    });

    res.json({ record: data });
  })
);

export default router;
