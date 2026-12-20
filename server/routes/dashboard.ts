import { Router } from 'express';
import { asyncHandler } from '../lib/errors.ts';
import { getTodayIsoDate } from '../lib/ids.ts';
import {
  assertNoForbiddenTenantOverride,
  requireSupabaseUser,
  requireWorkspaceMember,
} from '../middleware/auth.ts';

const router = Router();

router.get(
  '/dashboard',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    assertNoForbiddenTenantOverride(req, company!.id);
    const companyId = company!.id;
    const today = getTodayIsoDate(company!.timezone || 'Asia/Kolkata');
    const year = Number(today.slice(0, 4));
    const isHrOrOwner = employee!.role === 'company_owner' || employee!.role === 'hr_admin';
    const isOwner = employee!.role === 'company_owner';

    const [
      employeesRes,
      todayAttendanceRes,
      pendingLeavesRes,
      approvedLeavesTodayRes,
      holidaysRes,
      announcementsRes,
      myAttendanceRes,
      myBalancesRes,
      myRecentLeavesRes,
      deptEmployeesRes,
      openJobsRes,
      candidatesCountRes,
      salariesRes,
    ] = await Promise.all([
      supabase
        .from('employees')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', companyId)
        .eq('employment_status', 'active'),
      isHrOrOwner
        ? supabase
            .from('attendance_records')
            .select('employee_id, status')
            .eq('company_id', companyId)
            .eq('attendance_date', today)
        : Promise.resolve({ data: [] as Array<{ employee_id: string; status: string }> }),
      isHrOrOwner
        ? supabase
            .from('leave_requests')
            .select('id', { count: 'exact', head: true })
            .eq('company_id', companyId)
            .eq('status', 'pending')
        : supabase
            .from('leave_requests')
            .select('id', { count: 'exact', head: true })
            .eq('company_id', companyId)
            .eq('employee_id', employee!.id)
            .eq('status', 'pending'),
      isHrOrOwner
        ? supabase
            .from('leave_requests')
            .select('employee_id')
            .eq('company_id', companyId)
            .eq('status', 'approved')
            .lte('start_date', today)
            .gte('end_date', today)
        : Promise.resolve({ data: [] as Array<{ employee_id: string }> }),
      supabase
        .from('holidays')
        .select('*')
        .eq('company_id', companyId)
        .gte('holiday_date', today)
        .order('holiday_date', { ascending: true })
        .limit(5),
      supabase
        .from('announcements')
        .select('*, author:employees!announcements_published_by_fkey(full_name)')
        .eq('company_id', companyId)
        .order('created_at', { ascending: false })
        .limit(5),
      supabase
        .from('attendance_records')
        .select('*')
        .eq('company_id', companyId)
        .eq('employee_id', employee!.id)
        .eq('attendance_date', today)
        .maybeSingle(),
      supabase
        .from('leave_balances')
        .select('*, leave_type:leave_types(name, code)')
        .eq('company_id', companyId)
        .eq('employee_id', employee!.id)
        .eq('year', year),
      supabase
        .from('leave_requests')
        .select('*, leave_type:leave_types(name, code)')
        .eq('company_id', companyId)
        .eq('employee_id', employee!.id)
        .order('created_at', { ascending: false })
        .limit(5),
      isHrOrOwner
        ? supabase
            .from('employees')
            .select('department:departments(name)')
            .eq('company_id', companyId)
            .eq('employment_status', 'active')
        : Promise.resolve({ data: [] as Array<{ department?: { name?: string } | null }> }),
      isHrOrOwner
        ? supabase
            .from('job_openings')
            .select('id', { count: 'exact', head: true })
            .eq('company_id', companyId)
            .eq('status', 'open')
        : Promise.resolve({ count: 0 }),
      isHrOrOwner
        ? supabase
            .from('candidates')
            .select('id', { count: 'exact', head: true })
            .eq('company_id', companyId)
        : Promise.resolve({ count: 0 }),
      isOwner
        ? supabase
            .from('salary_records')
            .select('net_salary, pay_month, pay_year')
            .eq('company_id', companyId)
            .order('pay_year', { ascending: false })
            .order('pay_month', { ascending: false })
            .limit(500)
        : Promise.resolve({ data: [] as Array<{ net_salary: number; pay_month: number; pay_year: number }> }),
    ]);

    const totalEmployees = employeesRes.count ?? 0;
    const attendanceRows = todayAttendanceRes.data || [];
    const presentToday = attendanceRows.filter(
      (r) => r.status === 'present' || r.status === 'half_day' || r.status === 'late'
    ).length;
    const lateToday = attendanceRows.filter((r) => r.status === 'late').length;
    const leaveIds = new Set((approvedLeavesTodayRes.data || []).map((l) => l.employee_id));
    attendanceRows.filter((r) => r.status === 'on_leave').forEach((r) => leaveIds.add(r.employee_id));
    const onLeaveToday = leaveIds.size;
    const absentToday = isHrOrOwner ? Math.max(0, totalEmployees - presentToday - onLeaveToday) : 0;

    // Department overview (real counts)
    const deptMap = new Map<string, number>();
    for (const row of deptEmployeesRes.data || []) {
      const name = (row as { department?: { name?: string } | null }).department?.name || 'Unassigned';
      deptMap.set(name, (deptMap.get(name) || 0) + 1);
    }
    const departmentOverview = Array.from(deptMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    // Salary overview (real latest period sums for Owner)
    const salaryRows = salariesRes.data || [];
    let latestPeriod: string | null = null;
    let totalNetPayroll = 0;
    let latestPeriodCount = 0;
    if (salaryRows.length > 0) {
      const lm = salaryRows[0].pay_month;
      const ly = salaryRows[0].pay_year;
      latestPeriod = `${ly}-${String(lm).padStart(2, '0')}`;
      const latestRows = salaryRows.filter((s) => s.pay_month === lm && s.pay_year === ly);
      latestPeriodCount = latestRows.length;
      totalNetPayroll = latestRows.reduce((acc, s) => acc + Number(s.net_salary || 0), 0);
    }

    const recentAnnouncements = (announcementsRes.data || []).map((row) => ({
      ...row,
      author_name: (row as { author?: { full_name?: string } | null }).author?.full_name || null,
    }));

    const myLeaveBalances = (myBalancesRes.data || []).map((row) => ({
      ...row,
      leave_type_name: (row as { leave_type?: { name?: string } | null }).leave_type?.name || '',
      leave_type_code: (row as { leave_type?: { code?: string } | null }).leave_type?.code || '',
    }));

    const myRecentLeaves = (myRecentLeavesRes.data || []).map((row) => ({
      ...row,
      leave_type_name: (row as { leave_type?: { name?: string } | null }).leave_type?.name || '',
      leave_type_code: (row as { leave_type?: { code?: string } | null }).leave_type?.code || '',
    }));

    res.json({
      total_employees: totalEmployees,
      present_today: presentToday,
      late_today: lateToday,
      absent_today: absentToday,
      on_leave_today: onLeaveToday,
      pending_leave_requests: pendingLeavesRes.count ?? 0,
      upcoming_holidays: holidaysRes.data || [],
      recent_announcements: recentAnnouncements,
      my_today_attendance: myAttendanceRes.data || null,
      my_leave_balances: myLeaveBalances,
      my_recent_leaves: myRecentLeaves,
      department_overview: departmentOverview,
      recruitment_summary: {
        open_jobs: openJobsRes.count ?? 0,
        total_candidates: candidatesCountRes.count ?? 0,
      },
      salary_overview: {
        records_count: latestPeriodCount,
        latest_period: latestPeriod,
        total_net_payroll: totalNetPayroll,
      },
    });
  })
);

export default router;
