import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, ApiError, mapDatabaseError } from '../lib/errors.ts';
import { calculateInclusiveDays, createId } from '../lib/ids.ts';
import {
  assertNoForbiddenTenantOverride,
  requireRole,
  requireSupabaseUser,
  requireWorkspaceMember,
} from '../middleware/auth.ts';

const router = Router();

router.get(
  '/leaves',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    const companyId = company!.id;
    const isHrOrOwner = employee!.role === 'company_owner' || employee!.role === 'hr_admin';
    const requestedEmployeeId =
      typeof req.query.employee_id === 'string' ? req.query.employee_id.trim() : '';
    if (!isHrOrOwner && requestedEmployeeId && requestedEmployeeId !== employee!.id) {
      throw new ApiError(403, 'You can only view your own leave records.', 'FORBIDDEN');
    }
    const rawYear = Number(req.query.year);
    const year = Number.isInteger(rawYear) && rawYear >= 2000 && rawYear <= 2100 ? rawYear : new Date().getFullYear();

    const [typesRes, balancesRes, requestsRes] = await Promise.all([
      supabase.from('leave_types').select('*').eq('company_id', companyId).order('name'),
      supabase
        .from('leave_balances')
        .select('*, leave_type:leave_types(name, code)')
        .eq('company_id', companyId)
        .eq('employee_id', employee!.id)
        .eq('year', year),
      isHrOrOwner
        ? supabase
            .from('leave_requests')
            .select(`
              *,
              employee:employees!leave_requests_employee_id_fkey(full_name, employee_code),
              reviewer:employees!leave_requests_reviewed_by_fkey(full_name),
              leave_type:leave_types(name, code)
            `)
            .eq('company_id', companyId)
            .order('created_at', { ascending: false })
        : supabase
            .from('leave_requests')
            .select(`
              *,
              employee:employees!leave_requests_employee_id_fkey(full_name, employee_code),
              reviewer:employees!leave_requests_reviewed_by_fkey(full_name),
              leave_type:leave_types(name, code)
            `)
            .eq('company_id', companyId)
            .eq('employee_id', employee!.id)
            .order('created_at', { ascending: false }),
    ]);

    const leaveTypes = typesRes.data || [];
    let balances = (balancesRes.data || []).map((row) => ({
      ...row,
      leave_type_name: (row as { leave_type?: { name?: string } | null }).leave_type?.name || '',
      leave_type_code: (row as { leave_type?: { code?: string } | null }).leave_type?.code || '',
    }));

    // Lazily ensure current user has balance rows for company leave types
    if (balances.length === 0 && leaveTypes.length > 0) {
      balances = leaveTypes.map((lt) => ({
        id: `pending_${lt.id}`,
        company_id: companyId,
        employee_id: employee!.id,
        leave_type_id: lt.id,
        year,
        allocated_days: Number(lt.annual_quota),
        used_days: 0,
        leave_type_name: lt.name,
        leave_type_code: lt.code,
      }));
    }

    const requests = (requestsRes.data || []).map((row) => {
      const emp = (row as { employee?: { full_name?: string; employee_code?: string } | null }).employee;
      const rev = (row as { reviewer?: { full_name?: string } | null }).reviewer;
      const lt = (row as { leave_type?: { name?: string; code?: string } | null }).leave_type;
      return {
        ...row,
        employee_name: emp?.full_name || '',
        employee_code: emp?.employee_code || '',
        reviewer_name: rev?.full_name || null,
        leave_type_name: lt?.name || '',
        leave_type_code: lt?.code || '',
      };
    });

    res.json({ leave_types: leaveTypes, balances, requests });
  })
);

router.post(
  '/leaves/apply',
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
      throw new ApiError(403, 'You can only apply for leave on your own account.', 'FORBIDDEN');
    }
    const body = z
      .object({
        leave_type_id: z.string().trim().min(1),
        start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        reason: z.string().trim().min(3).max(500),
      })
      .parse(req.body);

    const totalDays = calculateInclusiveDays(body.start_date, body.end_date);
    if (totalDays <= 0) {
      throw new ApiError(400, 'End date must be on or after the start date.', 'INVALID_DATES');
    }

    const { data: leaveType } = await supabase
      .from('leave_types')
      .select('id, name, annual_quota')
      .eq('company_id', company!.id)
      .eq('id', body.leave_type_id)
      .single();

    if (!leaveType) {
      throw new ApiError(404, 'Selected leave type was not found.', 'LEAVE_TYPE_NOT_FOUND');
    }

    // Check overlapping pending/approved requests
    const { data: overlaps } = await supabase
      .from('leave_requests')
      .select('id')
      .eq('company_id', company!.id)
      .eq('employee_id', employee!.id)
      .in('status', ['pending', 'approved'])
      .lte('start_date', body.end_date)
      .gte('end_date', body.start_date);

    if (overlaps && overlaps.length > 0) {
      throw new ApiError(409, 'You already have a pending or approved leave overlapping these dates.', 'LEAVE_OVERLAP');
    }

    const { data, error } = await supabase
      .from('leave_requests')
      .insert({
        id: createId('lr'),
        company_id: company!.id,
        employee_id: employee!.id,
        leave_type_id: body.leave_type_id,
        start_date: body.start_date,
        end_date: body.end_date,
        total_days: totalDays,
        reason: body.reason,
        status: 'pending',
      })
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to submit leave request.');
    res.status(201).json({ request: data });
  })
);

router.patch(
  '/leaves/:id/review',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    const { supabase, company, employee: reviewer } = req.auth!;
    const body = z
      .object({
        status: z.enum(['approved', 'rejected']),
        review_note: z.string().trim().max(300).optional().default(''),
      })
      .parse(req.body);

    const { data: requestRow, error: fetchError } = await supabase
      .from('leave_requests')
      .select('*')
      .eq('company_id', company!.id)
      .eq('id', req.params.id)
      .single();

    if (fetchError || !requestRow) {
      throw new ApiError(404, 'Leave request not found.', 'NOT_FOUND');
    }

    if (requestRow.employee_id === reviewer!.id) {
      throw new ApiError(403, 'You cannot approve or reject your own leave request.', 'SELF_REVIEW');
    }

    if (requestRow.status !== 'pending') {
      throw new ApiError(400, `Leave request has already been ${requestRow.status}.`, 'ALREADY_REVIEWED');
    }

    const { data: updated, error: updateError } = await supabase
      .from('leave_requests')
      .update({
        status: body.status,
        reviewed_by: reviewer!.id,
        reviewed_at: new Date().toISOString(),
        review_note: body.review_note,
      })
      .eq('id', requestRow.id)
      .eq('company_id', company!.id)
      .eq('status', 'pending')
      .select('*')
      .maybeSingle();

    if (updateError) throw mapDatabaseError(updateError, 'Failed to update leave request.');
    if (!updated) {
      throw new ApiError(409, 'This leave request has already been reviewed.', 'ALREADY_REVIEWED');
    }

    // On approval, increment used_days in leave_balances for that year
    if (body.status === 'approved') {
      const year = Number(String(requestRow.start_date).slice(0, 4));
      const { data: existingBal } = await supabase
        .from('leave_balances')
        .select('*')
        .eq('company_id', company!.id)
        .eq('employee_id', requestRow.employee_id)
        .eq('leave_type_id', requestRow.leave_type_id)
        .eq('year', year)
        .maybeSingle();

      if (existingBal) {
        await supabase
          .from('leave_balances')
          .update({ used_days: Number(existingBal.used_days) + Number(requestRow.total_days) })
          .eq('id', existingBal.id)
          .eq('company_id', company!.id);
      } else {
        const { data: lt } = await supabase
          .from('leave_types')
          .select('annual_quota')
          .eq('company_id', company!.id)
          .eq('id', requestRow.leave_type_id)
          .maybeSingle();
        await supabase.from('leave_balances').insert({
          id: createId('lb'),
          company_id: company!.id,
          employee_id: requestRow.employee_id,
          leave_type_id: requestRow.leave_type_id,
          year,
          allocated_days: Number(lt?.annual_quota ?? 12),
          used_days: Number(requestRow.total_days),
        });
      }
    }

    // Notify employee & write audit log
    await Promise.all([
      supabase.from('notifications').insert({
        id: createId('ntf'),
        company_id: company!.id,
        employee_id: requestRow.employee_id,
        title: `Leave request ${body.status}`,
        message: `Your leave from ${requestRow.start_date} to ${requestRow.end_date} was ${body.status}.`,
        link_path: 'leaves',
      }),
      supabase.from('audit_logs').insert({
        id: createId('aud'),
        company_id: company!.id,
        actor_employee_id: reviewer!.id,
        action: `leave.${body.status}`,
        entity_type: 'leave_request',
        entity_id: requestRow.id,
        summary: `${body.status === 'approved' ? 'Approved' : 'Rejected'} leave request (${requestRow.start_date} to ${requestRow.end_date})`,
      }),
    ]);

    res.json({ request: updated });
  })
);

router.patch(
  '/leaves/:id/cancel',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const { data: existing } = await supabase
      .from('leave_requests')
      .select('id, employee_id, status')
      .eq('company_id', company!.id)
      .eq('id', req.params.id)
      .single();

    if (!existing) throw new ApiError(404, 'Leave request not found.', 'NOT_FOUND');
    if (existing.employee_id !== employee!.id) {
      throw new ApiError(403, 'You can only cancel your own leave requests.', 'FORBIDDEN');
    }
    if (existing.status !== 'pending') {
      throw new ApiError(400, 'Only pending leave requests can be cancelled.', 'INVALID_STATUS');
    }

    const { data, error } = await supabase
      .from('leave_requests')
      .update({ status: 'cancelled' })
      .eq('id', existing.id)
      .eq('company_id', company!.id)
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to cancel leave request.');
    res.json({ request: data });
  })
);

export default router;
