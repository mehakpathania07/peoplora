import { Router, type Response } from 'express';
import { z } from 'zod';
import { asyncHandler, mapDatabaseError } from '../lib/errors.ts';
import { getTodayIsoDate } from '../lib/ids.ts';
import {
  buildMonthlyReport,
  getLatestCompletedMonth,
  getMonthBounds,
  shiftMonth,
  type RawReportAttendance,
  type RawReportEmployee,
  type RawReportHoliday,
  type RawReportLeave,
  type RawReportSalary,
} from '../lib/monthlyReport.ts';
import { buildMonthlyReportExcelBuffer } from '../lib/monthlyReportExcel.ts';
import {
  assertNoForbiddenTenantOverride,
  requireRole,
  requireSupabaseUser,
  requireWorkspaceMember,
} from '../middleware/auth.ts';
import type { MonthlyReportResponse } from '../../src/types/monthlyReport.ts';
import type { SupabaseClient } from '@supabase/supabase-js';

const router = Router();

const reportQuerySchema = z.object({
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

function setNoCacheHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

async function fetchAndBuildReport(
  supabase: SupabaseClient,
  company: {
    id: string;
    name: string;
    country: string;
    timezone: string;
    currency: string;
    working_days: string[];
    brand_color: string;
  },
  role: string,
  month: number,
  year: number
): Promise<MonthlyReportResponse> {
  const companyId = company.id;
  // Matches existing payroll permissions in server/routes/salaries.ts (company_owner & hr_admin)
  const canViewSalary = role === 'company_owner' || role === 'hr_admin';

  const curBounds = getMonthBounds(year, month);
  const prevPeriod = shiftMonth(year, month, -1);
  const prevBounds = getMonthBounds(prevPeriod.year, prevPeriod.month);
  const sixMonthsAgo = shiftMonth(year, month, -5);
  const sixMonthBounds = getMonthBounds(sixMonthsAgo.year, sixMonthsAgo.month);

  const [
    employeesRes,
    attCurRes,
    attPrevRes,
    leavesRes,
    holidaysCurRes,
    holidaysPrevRes,
    salariesRes,
  ] = await Promise.all([
    supabase
      .from('employees')
      .select(
        'id, employee_code, full_name, department_id, employment_type, employment_status, joining_date, updated_at, department:departments(name)'
      )
      .eq('company_id', companyId)
      .limit(5000),
    supabase
      .from('attendance_records')
      .select('id, employee_id, attendance_date, status, updated_at')
      .eq('company_id', companyId)
      .gte('attendance_date', curBounds.startDate)
      .lte('attendance_date', curBounds.endDate)
      .limit(20000),
    supabase
      .from('attendance_records')
      .select('id, employee_id, attendance_date, status, updated_at')
      .eq('company_id', companyId)
      .gte('attendance_date', prevBounds.startDate)
      .lte('attendance_date', prevBounds.endDate)
      .limit(20000),
    supabase
      .from('leave_requests')
      .select(
        'id, employee_id, leave_type_id, start_date, end_date, total_days, status, leave_type:leave_types(name, code)'
      )
      .eq('company_id', companyId)
      .lte('start_date', curBounds.endDate)
      .gte('end_date', sixMonthBounds.startDate)
      .limit(10000),
    supabase
      .from('holidays')
      .select('id, name, holiday_date, holiday_type')
      .eq('company_id', companyId)
      .gte('holiday_date', curBounds.startDate)
      .lte('holiday_date', curBounds.endDate)
      .limit(200),
    supabase
      .from('holidays')
      .select('id, name, holiday_date, holiday_type')
      .eq('company_id', companyId)
      .gte('holiday_date', prevBounds.startDate)
      .lte('holiday_date', prevBounds.endDate)
      .limit(200),
    canViewSalary
      ? supabase
          .from('salary_records')
          .select(
            'id, employee_id, pay_month, pay_year, basic_salary, hra, other_allowances, deductions, gross_salary, net_salary, payment_status'
          )
          .eq('company_id', companyId)
          .gte('pay_year', sixMonthsAgo.year)
          .lte('pay_year', year)
          .limit(10000)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (employeesRes.error) throw mapDatabaseError(employeesRes.error, 'Failed to load employees for report.');
  if (attCurRes.error) throw mapDatabaseError(attCurRes.error, 'Failed to load attendance records.');
  if (attPrevRes.error) throw mapDatabaseError(attPrevRes.error, 'Failed to load previous attendance records.');
  if (leavesRes.error) throw mapDatabaseError(leavesRes.error, 'Failed to load leave requests.');
  if (holidaysCurRes.error) throw mapDatabaseError(holidaysCurRes.error, 'Failed to load holidays.');
  if (holidaysPrevRes.error) throw mapDatabaseError(holidaysPrevRes.error, 'Failed to load previous holidays.');
  if (salariesRes.error) throw mapDatabaseError(salariesRes.error, 'Failed to load salary records.');

  const employees: RawReportEmployee[] = (employeesRes.data || []).map((row) => {
    const dept = (row as { department?: { name?: string } | null }).department;
    return {
      id: row.id,
      employee_code: row.employee_code,
      full_name: row.full_name,
      department_id: row.department_id,
      department_name: dept?.name || null,
      employment_type: row.employment_type,
      employment_status: row.employment_status,
      joining_date: row.joining_date,
      updated_at: row.updated_at,
    };
  });

  const leavesRange: RawReportLeave[] = (leavesRes.data || []).map((row) => {
    const lt = (row as { leave_type?: { name?: string; code?: string } | null }).leave_type;
    return {
      id: row.id,
      employee_id: row.employee_id,
      leave_type_id: row.leave_type_id,
      leave_type_name: lt?.name || 'Leave',
      leave_type_code: lt?.code || 'LV',
      start_date: row.start_date,
      end_date: row.end_date,
      total_days: Number(row.total_days || 0),
      status: row.status,
    };
  });

  return buildMonthlyReport({
    company,
    month,
    year,
    canViewSalary,
    employees,
    attendanceCurrent: (attCurRes.data || []) as RawReportAttendance[],
    attendancePrevious: (attPrevRes.data || []) as RawReportAttendance[],
    leavesRange,
    holidaysCurrent: (holidaysCurRes.data || []) as RawReportHoliday[],
    holidaysPrevious: (holidaysPrevRes.data || []) as RawReportHoliday[],
    salariesRange: (salariesRes.data || []) as RawReportSalary[],
  });
}

router.get(
  '/reports/monthly',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    setNoCacheHeaders(res);
    const { supabase, company, employee } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);

    const parsed = reportQuerySchema.parse(req.query);
    const today = getTodayIsoDate(company!.timezone || 'Asia/Kolkata');
    const defaults = getLatestCompletedMonth(today);
    const month = parsed.month ?? defaults.month;
    const year = parsed.year ?? defaults.year;

    const report = await fetchAndBuildReport(supabase, company!, employee!.role, month, year);
    res.json(report);
  })
);

router.get(
  '/reports/monthly/export/excel',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  asyncHandler(async (req, res) => {
    setNoCacheHeaders(res);
    const { supabase, company, employee } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);

    const parsed = reportQuerySchema.parse(req.query);
    const today = getTodayIsoDate(company!.timezone || 'Asia/Kolkata');
    const defaults = getLatestCompletedMonth(today);
    const month = parsed.month ?? defaults.month;
    const year = parsed.year ?? defaults.year;

    const report = await fetchAndBuildReport(supabase, company!, employee!.role, month, year);
    const buffer = await buildMonthlyReportExcelBuffer(report);

    const safeCompany = company!.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'Company';
    const filename = `PEOPLORA_Report_${safeCompany}_${year}_${String(month).padStart(2, '0')}.xlsx`;

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  })
);

export default router;
