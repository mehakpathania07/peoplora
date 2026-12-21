import type {
  AttendanceReportSection,
  DepartmentAttendanceRow,
  DepartmentLeaveRow,
  DepartmentSalaryRow,
  EmployeeAttendanceRow,
  EmployeeReportRow,
  EmployeeReportSection,
  LeaveReportSection,
  LeaveTrendPoint,
  LeaveTypeBreakdownRow,
  MonthlyOverviewMetrics,
  MonthlyReportResponse,
  PayrollAggregateStatus,
  PeriodSummary,
  SalaryReportSection,
  SalaryTrendPoint,
} from '../../src/types/monthlyReport.ts';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const DEFAULT_WORKING_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
  intern: 'Intern',
};

export interface RawReportCompany {
  id: string;
  name: string;
  country: string;
  timezone: string;
  currency: string;
  working_days: string[] | null;
  brand_color: string;
}

export interface RawReportEmployee {
  id: string;
  employee_code: string;
  full_name: string;
  department_id: string | null;
  department_name: string | null;
  employment_type: 'full_time' | 'part_time' | 'contract' | 'intern';
  employment_status: 'active' | 'inactive';
  joining_date: string;
  updated_at: string;
}

export interface RawReportAttendance {
  id: string;
  employee_id: string;
  attendance_date: string;
  status: 'present' | 'late' | 'half_day' | 'absent' | 'on_leave';
  updated_at?: string;
}

export interface RawReportLeave {
  id: string;
  employee_id: string;
  leave_type_id: string;
  leave_type_name: string;
  leave_type_code: string;
  start_date: string;
  end_date: string;
  total_days: number;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
}

export interface RawReportHoliday {
  id: string;
  name: string;
  holiday_date: string;
  holiday_type: 'public' | 'optional' | 'company';
}

export interface RawReportSalary {
  id: string;
  employee_id: string;
  pay_month: number;
  pay_year: number;
  basic_salary: number;
  hra: number;
  other_allowances: number;
  deductions: number;
  gross_salary: number;
  net_salary: number;
  payment_status: 'draft' | 'verified' | 'paid';
}

export interface BuildMonthlyReportInput {
  company: RawReportCompany;
  month: number;
  year: number;
  canViewSalary: boolean;
  employees: RawReportEmployee[];
  attendanceCurrent: RawReportAttendance[];
  attendancePrevious: RawReportAttendance[];
  leavesRange: RawReportLeave[];
  holidaysCurrent: RawReportHoliday[];
  holidaysPrevious: RawReportHoliday[];
  salariesRange: RawReportSalary[];
  generatedAt?: string;
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function getMonthBounds(year: number, month: number): {
  startDate: string;
  endDate: string;
  daysInMonth: number;
} {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  return {
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${String(daysInMonth).padStart(2, '0')}`,
    daysInMonth,
  };
}

export function shiftMonth(year: number, month: number, deltaMonths: number): { year: number; month: number } {
  const idx = year * 12 + (month - 1) + deltaMonths;
  return {
    year: Math.floor(idx / 12),
    month: ((idx % 12) + 12) % 12 + 1,
  };
}

export function getLatestCompletedMonth(todayIso: string): { month: number; year: number } {
  const y = Number(todayIso.slice(0, 4));
  const m = Number(todayIso.slice(5, 7));
  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) {
    const now = new Date();
    return shiftMonth(now.getUTCFullYear(), now.getUTCMonth() + 1, -1);
  }
  return shiftMonth(y, m, -1);
}

export function formatMonthLabel(month: number, year: number): string {
  return `${MONTH_NAMES[month - 1] || `Month ${month}`} ${year}`;
}

export function formatShortMonthLabel(month: number, year: number): string {
  return `${MONTH_SHORT[month - 1] || month} ${String(year).slice(-2)}`;
}

export function normalizeWorkingDays(raw: string[] | null | undefined): string[] {
  const normalized = new Set<string>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item !== 'string') continue;
      const prefix = item.trim().slice(0, 3).toLowerCase();
      const match = DAY_LABELS.find((label) => label.toLowerCase() === prefix);
      if (match) normalized.add(match);
    }
  }
  return normalized.size > 0
    ? DAY_LABELS.filter((label) => normalized.has(label))
    : [...DEFAULT_WORKING_DAYS];
}

export function countWorkingDaysInRange(
  startIso: string,
  endIso: string,
  workingDays: string[],
  nonWorkingHolidayDates: Set<string>
): number {
  const start = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return 0;
  }

  const allowedDays = new Set(workingDays);
  let count = 0;
  const cursor = new Date(start.getTime());
  while (cursor <= end) {
    const iso = cursor.toISOString().slice(0, 10);
    const label = DAY_LABELS[cursor.getUTCDay()];
    if (allowedDays.has(label) && !nonWorkingHolidayDates.has(iso)) {
      count += 1;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

export function countInclusiveOverlapDays(
  reqStart: string,
  reqEnd: string,
  rangeStart: string,
  rangeEnd: string
): number {
  const start = reqStart > rangeStart ? reqStart : rangeStart;
  const end = reqEnd < rangeEnd ? reqEnd : rangeEnd;
  if (end < start) return 0;
  const startMs = Date.parse(`${start}T00:00:00Z`);
  const endMs = Date.parse(`${end}T00:00:00Z`);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return 0;
  return Math.floor((endMs - startMs) / 86_400_000) + 1;
}

export function derivePayrollStatus(counts: { draft: number; verified: number; paid: number }): PayrollAggregateStatus {
  const total = counts.draft + counts.verified + counts.paid;
  if (total === 0) return 'missing';
  if (counts.paid === total) return 'paid';
  if (counts.draft === total) return 'draft';
  if (counts.verified + counts.paid === total && counts.paid === 0) return 'verified';
  return 'partial';
}

/** Neutralize Excel/CSV formula injection for untrusted strings */
export function sanitizeSpreadsheetCell(value: unknown): string {
  const str = String(value ?? '');
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function deduplicateEmployees(rows: RawReportEmployee[]): RawReportEmployee[] {
  const map = new Map<string, RawReportEmployee>();
  for (const row of rows) {
    if (!row?.id) continue;
    map.set(row.id, row);
  }
  return Array.from(map.values());
}

function deduplicateAttendance(rows: RawReportAttendance[]): RawReportAttendance[] {
  const map = new Map<string, RawReportAttendance>();
  for (const row of rows) {
    if (!row?.employee_id || !row?.attendance_date) continue;
    const key = `${row.employee_id}::${row.attendance_date}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, row);
      continue;
    }
    const existingTs = existing.updated_at ? Date.parse(existing.updated_at) : 0;
    const nextTs = row.updated_at ? Date.parse(row.updated_at) : 0;
    if (nextTs >= existingTs) {
      map.set(key, row);
    }
  }
  return Array.from(map.values());
}

function deduplicateLeaves(rows: RawReportLeave[]): RawReportLeave[] {
  const map = new Map<string, RawReportLeave>();
  for (const row of rows) {
    if (!row?.id) continue;
    map.set(row.id, row);
  }
  return Array.from(map.values());
}

function deduplicateSalaries(rows: RawReportSalary[]): RawReportSalary[] {
  const map = new Map<string, RawReportSalary>();
  for (const row of rows) {
    if (!row?.id) continue;
    const gross = Number(row.gross_salary);
    const net = Number(row.net_salary);
    const basic = Number(row.basic_salary);
    const hra = Number(row.hra);
    const other = Number(row.other_allowances);
    const ded = Number(row.deductions);
    if (
      !Number.isFinite(basic) ||
      !Number.isFinite(hra) ||
      !Number.isFinite(other) ||
      !Number.isFinite(ded) ||
      !Number.isFinite(gross) ||
      !Number.isFinite(net) ||
      basic < 0 ||
      hra < 0 ||
      other < 0 ||
      ded < 0 ||
      net < 0
    ) {
      continue;
    }
    // Deduplicate per employee per month if duplicate records exist (prefer latest insertion)
    const key = `${row.employee_id}::${row.pay_year}-${row.pay_month}`;
    map.set(key, {
      ...row,
      basic_salary: basic,
      hra,
      other_allowances: other,
      deductions: ded,
      gross_salary: gross,
      net_salary: net,
    });
  }
  return Array.from(map.values());
}

function buildHolidaySet(holidays: RawReportHoliday[]): {
  nonWorkingSet: Set<string>;
  uniqueList: Array<{
    name: string;
    holiday_date: string;
    holiday_type: 'public' | 'optional' | 'company';
    counts_as_non_working: boolean;
  }>;
} {
  const byDate = new Map<string, RawReportHoliday>();
  const nonWorkingSet = new Set<string>();
  for (const h of holidays) {
    if (!h?.holiday_date) continue;
    const counts = h.holiday_type !== 'optional';
    if (counts) nonWorkingSet.add(h.holiday_date);
    if (!byDate.has(h.holiday_date) || counts) {
      byDate.set(h.holiday_date, h);
    }
  }
  const uniqueList = Array.from(byDate.values())
    .map((h) => ({
      name: h.name,
      holiday_date: h.holiday_date,
      holiday_type: h.holiday_type,
      counts_as_non_working: h.holiday_type !== 'optional',
    }))
    .sort((a, b) => a.holiday_date.localeCompare(b.holiday_date));
  return { nonWorkingSet, uniqueList };
}

function computeAttendanceSection(
  employees: RawReportEmployee[],
  attendanceRows: RawReportAttendance[],
  monthStart: string,
  monthEnd: string,
  workingDays: string[],
  nonWorkingHolidayDates: Set<string>
): AttendanceReportSection {
  const totalWorkingDays = countWorkingDaysInRange(
    monthStart,
    monthEnd,
    workingDays,
    nonWorkingHolidayDates
  );
  const dedupedAttendance = deduplicateAttendance(attendanceRows).filter(
    (r) => r.attendance_date >= monthStart && r.attendance_date <= monthEnd
  );

  const empMap = new Map(employees.map((e) => [e.id, e]));
  const eligibleEmployees = employees.filter(
    (e) =>
      e.joining_date <= monthEnd &&
      (e.employment_status === 'active' ||
        dedupedAttendance.some((a) => a.employee_id === e.id))
  );

  const statsByEmp = new Map<
    string,
    {
      onTime: number;
      late: number;
      halfDay: number;
      absent: number;
      onLeave: number;
    }
  >();

  for (const row of dedupedAttendance) {
    if (!empMap.has(row.employee_id)) continue;
    const current = statsByEmp.get(row.employee_id) || {
      onTime: 0,
      late: 0,
      halfDay: 0,
      absent: 0,
      onLeave: 0,
    };
    if (row.status === 'present') current.onTime += 1;
    else if (row.status === 'late') current.late += 1;
    else if (row.status === 'half_day') current.halfDay += 1;
    else if (row.status === 'absent') current.absent += 1;
    else if (row.status === 'on_leave') current.onLeave += 1;
    statsByEmp.set(row.employee_id, current);
  }

  let totalPresent = 0;
  let totalOnTime = 0;
  let totalLate = 0;
  let totalHalfDay = 0;
  let totalAbsent = 0;
  let totalOnLeave = 0;
  let totalUnmarked = 0;
  let weightedPresentSum = 0;
  let loggedDenominatorSum = 0;

  const deptAccum = new Map<
    string,
    {
      employee_count: number;
      expected_working_days: number;
      present_days: number;
      on_time_days: number;
      late_arrivals: number;
      half_days: number;
      absent_days: number;
      on_leave_days: number;
      unmarked_days: number;
      recorded_days: number;
      weightedPresent: number;
      loggedDenominator: number;
    }
  >();

  const employeeRows: EmployeeAttendanceRow[] = eligibleEmployees
    .map((emp) => {
      const s = statsByEmp.get(emp.id) || {
        onTime: 0,
        late: 0,
        halfDay: 0,
        absent: 0,
        onLeave: 0,
      };
      const effectiveStart = emp.joining_date > monthStart ? emp.joining_date : monthStart;
      const expected = countWorkingDaysInRange(
        effectiveStart,
        monthEnd,
        workingDays,
        nonWorkingHolidayDates
      );
      const present = s.onTime + s.late;
      const recorded = present + s.halfDay + s.absent + s.onLeave;
      const unmarked = Math.max(0, expected - recorded);
      const weightedPresent = present + s.halfDay * 0.5;
      const loggedBase = present + s.halfDay + s.absent;
      const attendancePct = loggedBase > 0 ? round1((weightedPresent / loggedBase) * 100) : null;
      const deptName = emp.department_name || 'Unassigned';

      totalPresent += present;
      totalOnTime += s.onTime;
      totalLate += s.late;
      totalHalfDay += s.halfDay;
      totalAbsent += s.absent;
      totalOnLeave += s.onLeave;
      totalUnmarked += unmarked;
      weightedPresentSum += weightedPresent;
      loggedDenominatorSum += loggedBase;

      const d = deptAccum.get(deptName) || {
        employee_count: 0,
        expected_working_days: 0,
        present_days: 0,
        on_time_days: 0,
        late_arrivals: 0,
        half_days: 0,
        absent_days: 0,
        on_leave_days: 0,
        unmarked_days: 0,
        recorded_days: 0,
        weightedPresent: 0,
        loggedDenominator: 0,
      };
      d.employee_count += 1;
      d.expected_working_days += expected;
      d.present_days += present;
      d.on_time_days += s.onTime;
      d.late_arrivals += s.late;
      d.half_days += s.halfDay;
      d.absent_days += s.absent;
      d.on_leave_days += s.onLeave;
      d.unmarked_days += unmarked;
      d.recorded_days += recorded;
      d.weightedPresent += weightedPresent;
      d.loggedDenominator += loggedBase;
      deptAccum.set(deptName, d);

      return {
        employee_id: emp.id,
        employee_code: emp.employee_code,
        full_name: emp.full_name,
        department_name: deptName,
        employment_status: emp.employment_status,
        expected_working_days: expected,
        present_days: present,
        on_time_days: s.onTime,
        late_arrivals: s.late,
        half_days: s.halfDay,
        absent_days: s.absent,
        on_leave_days: s.onLeave,
        unmarked_days: unmarked,
        recorded_days: recorded,
        attendance_pct: attendancePct,
      };
    })
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  const departments: DepartmentAttendanceRow[] = Array.from(deptAccum.entries())
    .map(([department_name, d]) => ({
      department_name,
      employee_count: d.employee_count,
      expected_working_days: d.expected_working_days,
      present_days: d.present_days,
      on_time_days: d.on_time_days,
      late_arrivals: d.late_arrivals,
      half_days: d.half_days,
      absent_days: d.absent_days,
      on_leave_days: d.on_leave_days,
      unmarked_days: d.unmarked_days,
      recorded_days: d.recorded_days,
      attendance_pct:
        d.loggedDenominator > 0 ? round1((d.weightedPresent / d.loggedDenominator) * 100) : null,
    }))
    .sort((a, b) => a.department_name.localeCompare(b.department_name));

  const hasData = dedupedAttendance.length > 0;
  return {
    has_data: hasData,
    records_count: dedupedAttendance.length,
    total_working_days: totalWorkingDays,
    present_days: totalPresent,
    on_time_days: totalOnTime,
    late_arrivals: totalLate,
    half_days: totalHalfDay,
    absent_days: totalAbsent,
    on_leave_days: totalOnLeave,
    unmarked_days: totalUnmarked,
    attendance_pct:
      hasData && loggedDenominatorSum > 0
        ? round1((weightedPresentSum / loggedDenominatorSum) * 100)
        : null,
    departments,
    employees: employeeRows,
  };
}

function computeLeaveSection(
  employees: RawReportEmployee[],
  leavesRange: RawReportLeave[],
  year: number,
  month: number
): LeaveReportSection {
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const deduped = deduplicateLeaves(leavesRange);
  const { startDate, endDate } = getMonthBounds(year, month);

  const monthLeaves = deduped.filter(
    (l) => l.start_date <= endDate && l.end_date >= startDate
  );

  let approved = 0;
  let rejected = 0;
  let pending = 0;
  let cancelled = 0;
  let approvedDaysInMonth = 0;
  let totalDaysInMonth = 0;

  const byTypeMap = new Map<string, LeaveTypeBreakdownRow>();
  const byDeptMap = new Map<string, DepartmentLeaveRow>();

  for (const l of monthLeaves) {
    const overlapDays = countInclusiveOverlapDays(l.start_date, l.end_date, startDate, endDate);
    if (overlapDays <= 0) continue;

    if (l.status === 'approved') {
      approved += 1;
      approvedDaysInMonth += overlapDays;
    } else if (l.status === 'rejected') {
      rejected += 1;
    } else if (l.status === 'pending') {
      pending += 1;
    } else if (l.status === 'cancelled') {
      cancelled += 1;
    }
    totalDaysInMonth += overlapDays;

    const typeKey = l.leave_type_id || l.leave_type_name || 'other';
    const typeRow = byTypeMap.get(typeKey) || {
      leave_type_id: l.leave_type_id || typeKey,
      leave_type_name: l.leave_type_name || 'Leave',
      leave_type_code: l.leave_type_code || 'LV',
      total_requests: 0,
      approved_requests: 0,
      rejected_requests: 0,
      pending_requests: 0,
      cancelled_requests: 0,
      days_in_month: 0,
      approved_days_in_month: 0,
    };
    typeRow.total_requests += 1;
    if (l.status === 'approved') {
      typeRow.approved_requests += 1;
      typeRow.approved_days_in_month += overlapDays;
    } else if (l.status === 'rejected') {
      typeRow.rejected_requests += 1;
    } else if (l.status === 'pending') {
      typeRow.pending_requests += 1;
    } else {
      typeRow.cancelled_requests += 1;
    }
    typeRow.days_in_month += overlapDays;
    byTypeMap.set(typeKey, typeRow);

    const emp = empMap.get(l.employee_id);
    const deptName = emp?.department_name || 'Unassigned';
    const deptRow = byDeptMap.get(deptName) || {
      department_name: deptName,
      total_requests: 0,
      approved_requests: 0,
      rejected_requests: 0,
      pending_requests: 0,
      approved_days_in_month: 0,
    };
    deptRow.total_requests += 1;
    if (l.status === 'approved') {
      deptRow.approved_requests += 1;
      deptRow.approved_days_in_month += overlapDays;
    } else if (l.status === 'rejected') {
      deptRow.rejected_requests += 1;
    } else if (l.status === 'pending') {
      deptRow.pending_requests += 1;
    }
    byDeptMap.set(deptName, deptRow);
  }

  // 6-month trailing trend ending at selected period
  const monthlyTrend: LeaveTrendPoint[] = [];
  for (let offset = -5; offset <= 0; offset += 1) {
    const p = shiftMonth(year, month, offset);
    const bounds = getMonthBounds(p.year, p.month);
    const subset = deduped.filter(
      (l) => l.start_date <= bounds.endDate && l.end_date >= bounds.startDate
    );
    let tApproved = 0;
    let tRejected = 0;
    let tPending = 0;
    let tApprovedDays = 0;
    for (const l of subset) {
      const ov = countInclusiveOverlapDays(l.start_date, l.end_date, bounds.startDate, bounds.endDate);
      if (ov <= 0) continue;
      if (l.status === 'approved') {
        tApproved += 1;
        tApprovedDays += ov;
      } else if (l.status === 'rejected') {
        tRejected += 1;
      } else if (l.status === 'pending') {
        tPending += 1;
      }
    }
    monthlyTrend.push({
      month: p.month,
      year: p.year,
      label: formatShortMonthLabel(p.month, p.year),
      total_requests: subset.length,
      approved_requests: tApproved,
      rejected_requests: tRejected,
      pending_requests: tPending,
      approved_days: tApprovedDays,
    });
  }

  return {
    has_data: monthLeaves.length > 0,
    total_requests: monthLeaves.length,
    approved_requests: approved,
    rejected_requests: rejected,
    pending_requests: pending,
    cancelled_requests: cancelled,
    approved_days_in_month: approvedDaysInMonth,
    total_days_in_month: totalDaysInMonth,
    by_type: Array.from(byTypeMap.values()).sort((a, b) => b.total_requests - a.total_requests),
    by_department: Array.from(byDeptMap.values()).sort((a, b) => b.total_requests - a.total_requests),
    monthly_trend: monthlyTrend,
  };
}

function computeEmployeeSection(
  employees: RawReportEmployee[],
  monthStart: string,
  monthEnd: string
): { section: EmployeeReportSection; prevActiveCount: number } {
  const activeAsOfMonthEnd = employees.filter(
    (e) => e.joining_date <= monthEnd && e.employment_status === 'active'
  );
  const inactiveEmployees = employees.filter((e) => e.employment_status === 'inactive');

  const newJoinersRows: EmployeeReportRow[] = employees
    .filter((e) => e.joining_date >= monthStart && e.joining_date <= monthEnd)
    .map((e) => ({
      employee_id: e.id,
      employee_code: e.employee_code,
      full_name: e.full_name,
      department_name: e.department_name || 'Unassigned',
      employment_type: e.employment_type,
      employment_status: e.employment_status,
      joining_date: e.joining_date,
      event: 'new_joiner' as const,
    }))
    .sort((a, b) => a.joining_date.localeCompare(b.joining_date));

  const leftRows: EmployeeReportRow[] = inactiveEmployees
    .filter((e) => {
      const updatedDate = (e.updated_at || '').slice(0, 10);
      return updatedDate >= monthStart && updatedDate <= monthEnd;
    })
    .map((e) => ({
      employee_id: e.id,
      employee_code: e.employee_code,
      full_name: e.full_name,
      department_name: e.department_name || 'Unassigned',
      employment_type: e.employment_type,
      employment_status: e.employment_status,
      joining_date: e.joining_date,
      event: 'left' as const,
    }))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  const activeCount = activeAsOfMonthEnd.length;
  const deptCounts = new Map<string, number>();
  const typeCounts = new Map<string, number>();
  for (const e of activeAsOfMonthEnd) {
    const dept = e.department_name || 'Unassigned';
    deptCounts.set(dept, (deptCounts.get(dept) || 0) + 1);
    typeCounts.set(e.employment_type, (typeCounts.get(e.employment_type) || 0) + 1);
  }

  const byDepartment = Array.from(deptCounts.entries())
    .map(([department_name, count]) => ({
      department_name,
      count,
      share_pct: activeCount > 0 ? round1((count / activeCount) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.department_name.localeCompare(b.department_name));

  const byEmploymentType = ['full_time', 'part_time', 'contract', 'intern']
    .filter((type) => (typeCounts.get(type) || 0) > 0 || activeCount === 0)
    .map((employment_type) => {
      const count = typeCounts.get(employment_type) || 0;
      return {
        employment_type,
        label: EMPLOYMENT_TYPE_LABELS[employment_type] || employment_type,
        count,
        share_pct: activeCount > 0 ? round1((count / activeCount) * 100) : 0,
      };
    });

  const leftIdSet = new Set(leftRows.map((r) => r.employee_id));
  const joinerIdSet = new Set(newJoinersRows.map((r) => r.employee_id));
  const roster: EmployeeReportRow[] = employees
    .filter((e) => e.joining_date <= monthEnd)
    .map((e) => ({
      employee_id: e.id,
      employee_code: e.employee_code,
      full_name: e.full_name,
      department_name: e.department_name || 'Unassigned',
      employment_type: e.employment_type,
      employment_status: e.employment_status,
      joining_date: e.joining_date,
      event: (leftIdSet.has(e.id)
        ? 'left'
        : joinerIdSet.has(e.id)
        ? 'new_joiner'
        : 'active') as EmployeeReportRow['event'],
    }))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  // Previous month active baseline (joined before current monthStart)
  const prevActiveCount = employees.filter(
    (e) => e.joining_date < monthStart && e.employment_status === 'active'
  ).length;

  return {
    section: {
      has_data: employees.length > 0,
      total_active_employees: activeCount,
      total_inactive_employees: inactiveEmployees.length,
      new_joiners_count: newJoinersRows.length,
      employees_left_count: leftRows.length,
      exit_tracking_note:
        'Exits reflect inactive employee records updated during the selected month (no separate exit date column is stored).',
      by_department: byDepartment,
      by_employment_type: byEmploymentType,
      new_joiners: newJoinersRows,
      employees_left: leftRows,
      roster,
    },
    prevActiveCount,
  };
}

function computeSalarySection(
  employees: RawReportEmployee[],
  salariesRange: RawReportSalary[],
  year: number,
  month: number,
  currency: string
): { section: SalaryReportSection; prevNet: number | null } {
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const deduped = deduplicateSalaries(salariesRange);
  const currentRows = deduped.filter((s) => s.pay_year === year && s.pay_month === month);

  const prevPeriod = shiftMonth(year, month, -1);
  const prevRows = deduped.filter(
    (s) => s.pay_year === prevPeriod.year && s.pay_month === prevPeriod.month
  );
  const prevNet =
    prevRows.length > 0
      ? round2(prevRows.reduce((sum, r) => sum + r.net_salary, 0))
      : null;

  const statusBreakdown = { draft: 0, verified: 0, paid: 0 };
  const deptMap = new Map<string, DepartmentSalaryRow>();

  let totalBasic = 0;
  let totalHra = 0;
  let totalOther = 0;
  let totalDeductions = 0;
  let totalGross = 0;
  let totalNet = 0;

  for (const r of currentRows) {
    totalBasic += r.basic_salary;
    totalHra += r.hra;
    totalOther += r.other_allowances;
    totalDeductions += r.deductions;
    totalGross += r.gross_salary;
    totalNet += r.net_salary;

    if (r.payment_status === 'paid') statusBreakdown.paid += 1;
    else if (r.payment_status === 'verified') statusBreakdown.verified += 1;
    else statusBreakdown.draft += 1;

    const deptName = empMap.get(r.employee_id)?.department_name || 'Unassigned';
    const d = deptMap.get(deptName) || {
      department_name: deptName,
      employee_count: 0,
      basic_salary: 0,
      hra: 0,
      other_allowances: 0,
      deductions: 0,
      gross_salary: 0,
      net_salary: 0,
    };
    d.employee_count += 1;
    d.basic_salary = round2(d.basic_salary + r.basic_salary);
    d.hra = round2(d.hra + r.hra);
    d.other_allowances = round2(d.other_allowances + r.other_allowances);
    d.deductions = round2(d.deductions + r.deductions);
    d.gross_salary = round2(d.gross_salary + r.gross_salary);
    d.net_salary = round2(d.net_salary + r.net_salary);
    deptMap.set(deptName, d);
  }

  const monthlyComparison: SalaryTrendPoint[] = [];
  for (let offset = -5; offset <= 0; offset += 1) {
    const p = shiftMonth(year, month, offset);
    const rows = deduped.filter((s) => s.pay_year === p.year && s.pay_month === p.month);
    const counts = {
      draft: rows.filter((r) => r.payment_status === 'draft').length,
      verified: rows.filter((r) => r.payment_status === 'verified').length,
      paid: rows.filter((r) => r.payment_status === 'paid').length,
    };
    monthlyComparison.push({
      month: p.month,
      year: p.year,
      label: formatShortMonthLabel(p.month, p.year),
      records_count: rows.length,
      total_gross: rows.length > 0 ? round2(rows.reduce((s, r) => s + r.gross_salary, 0)) : null,
      total_net: rows.length > 0 ? round2(rows.reduce((s, r) => s + r.net_salary, 0)) : null,
      payroll_status: derivePayrollStatus(counts),
    });
  }

  const hasData = currentRows.length > 0;
  return {
    section: {
      has_data: hasData,
      records_count: currentRows.length,
      currency: currency || 'INR',
      total_basic: hasData ? round2(totalBasic) : null,
      total_hra: hasData ? round2(totalHra) : null,
      total_other_allowances: hasData ? round2(totalOther) : null,
      total_deductions: hasData ? round2(totalDeductions) : null,
      total_gross: hasData ? round2(totalGross) : null,
      total_net: hasData ? round2(totalNet) : null,
      average_net: hasData ? round2(totalNet / currentRows.length) : null,
      payroll_status: derivePayrollStatus(statusBreakdown),
      status_breakdown: statusBreakdown,
      by_department: Array.from(deptMap.values()).sort((a, b) => b.net_salary - a.net_salary),
      monthly_comparison: monthlyComparison,
    },
    prevNet,
  };
}

function buildExecutiveSummary(
  companyName: string,
  periodLabel: string,
  overview: MonthlyOverviewMetrics,
  attendance: AttendanceReportSection,
  leave: LeaveReportSection,
  employees: EmployeeReportSection,
  salary: SalaryReportSection | null,
  currency: string
): string {
  const parts: string[] = [];
  parts.push(
    `In ${periodLabel}, ${companyName} recorded ${employees.total_active_employees} active employee${employees.total_active_employees === 1 ? '' : 's'}${employees.new_joiners_count > 0 ? ` (${employees.new_joiners_count} new joiner${employees.new_joiners_count === 1 ? '' : 's'})` : ''}.`
  );
  if (attendance.has_data && attendance.attendance_pct !== null) {
    parts.push(
      `Average attendance stood at ${attendance.attendance_pct.toFixed(1)}% across ${attendance.total_working_days} configured working day${attendance.total_working_days === 1 ? '' : 's'}, with ${attendance.late_arrivals} late arrival${attendance.late_arrivals === 1 ? '' : 's'} and ${attendance.absent_days} absent day${attendance.absent_days === 1 ? '' : 's'}.`
    );
  } else {
    parts.push('No attendance records were logged during this period.');
  }

  if (leave.has_data) {
    parts.push(
      `${leave.total_requests} leave request${leave.total_requests === 1 ? '' : 's'} overlapped this month (${leave.approved_requests} approved, ${leave.pending_requests} pending, ${leave.rejected_requests} rejected), accounting for ${leave.approved_days_in_month} approved leave day${leave.approved_days_in_month === 1 ? '' : 's'}.`
    );
  } else {
    parts.push('No leave requests overlapped this period.');
  }

  if (salary) {
    if (salary.has_data && overview.total_net_payroll !== null) {
      const formatted = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(
        overview.total_net_payroll
      );
      parts.push(
        `Net payroll totaled ${currency} ${formatted} across ${salary.records_count} record${salary.records_count === 1 ? '' : 's'} (status: ${salary.payroll_status}).`
      );
    } else {
      parts.push('No valid salary records exist for this period.');
    }
  }

  return parts.join(' ');
}

export function buildMonthlyReport(input: BuildMonthlyReportInput): MonthlyReportResponse {
  const { month, year, company, canViewSalary } = input;
  const workingDays = normalizeWorkingDays(company.working_days);
  const { startDate, endDate, daysInMonth } = getMonthBounds(year, month);
  const prevPeriod = shiftMonth(year, month, -1);
  const prevBounds = getMonthBounds(prevPeriod.year, prevPeriod.month);

  const curHolidays = buildHolidaySet(input.holidaysCurrent);
  const prevHolidays = buildHolidaySet(input.holidaysPrevious);

  const employees = deduplicateEmployees(input.employees);
  const attendance = computeAttendanceSection(
    employees,
    input.attendanceCurrent,
    startDate,
    endDate,
    workingDays,
    curHolidays.nonWorkingSet
  );
  const prevAttendance = computeAttendanceSection(
    employees,
    input.attendancePrevious,
    prevBounds.startDate,
    prevBounds.endDate,
    workingDays,
    prevHolidays.nonWorkingSet
  );

  const leave = computeLeaveSection(employees, input.leavesRange, year, month);
  const prevMonthTrend = leave.monthly_trend.find(
    (t) => t.year === prevPeriod.year && t.month === prevPeriod.month
  );
  const hasPrevLeave = Boolean(prevMonthTrend && prevMonthTrend.total_requests > 0);

  const { section: employeeSection, prevActiveCount } = computeEmployeeSection(
    employees,
    startDate,
    endDate
  );
  const prevJoinersCount = employees.filter(
    (e) => e.joining_date >= prevBounds.startDate && e.joining_date <= prevBounds.endDate
  ).length;

  const salaryResult = canViewSalary
    ? computeSalarySection(employees, input.salariesRange, year, month, company.currency || 'INR')
    : null;

  const prevNetPayroll = salaryResult?.prevNet ?? null;
  const curNetPayroll = salaryResult?.section.total_net ?? null;

  const overview: MonthlyOverviewMetrics = {
    total_employees: employeeSection.total_active_employees,
    average_attendance_pct: attendance.attendance_pct,
    attendance_has_data: attendance.has_data,
    total_leave_requests: leave.total_requests,
    approved_leave_days: leave.approved_days_in_month,
    new_employees: employeeSection.new_joiners_count,
    total_net_payroll: canViewSalary ? curNetPayroll : null,
    payroll_has_data: Boolean(salaryResult?.section.has_data),
    payroll_status: salaryResult?.section.payroll_status ?? null,
    comparisons: {
      employees_delta:
        prevActiveCount > 0 ? employeeSection.total_active_employees - prevActiveCount : null,
      attendance_pct_delta:
        attendance.has_data &&
        attendance.attendance_pct !== null &&
        prevAttendance.has_data &&
        prevAttendance.attendance_pct !== null
          ? round1(attendance.attendance_pct - prevAttendance.attendance_pct)
          : null,
      leave_requests_delta:
        hasPrevLeave && prevMonthTrend ? leave.total_requests - prevMonthTrend.total_requests : null,
      new_employees_delta:
        prevJoinersCount > 0 || employeeSection.new_joiners_count > 0
          ? employeeSection.new_joiners_count - prevJoinersCount
          : null,
      payroll_net_delta:
        canViewSalary && curNetPayroll !== null && prevNetPayroll !== null
          ? round2(curNetPayroll - prevNetPayroll)
          : null,
      payroll_net_pct_delta:
        canViewSalary && curNetPayroll !== null && prevNetPayroll !== null && prevNetPayroll > 0
          ? round1(((curNetPayroll - prevNetPayroll) / prevNetPayroll) * 100)
          : null,
      has_prev_attendance_data: prevAttendance.has_data,
      has_prev_payroll_data: prevNetPayroll !== null,
    },
  };

  const period: PeriodSummary = {
    month,
    year,
    label: formatMonthLabel(month, year),
    start_date: startDate,
    end_date: endDate,
    prev_month: prevPeriod.month,
    prev_year: prevPeriod.year,
    prev_label: formatMonthLabel(prevPeriod.month, prevPeriod.year),
    total_calendar_days: daysInMonth,
    working_days_config: workingDays,
    total_working_days: attendance.total_working_days,
    holidays_count: curHolidays.uniqueList.length,
    holidays: curHolidays.uniqueList,
  };

  const executiveSummary = buildExecutiveSummary(
    company.name,
    period.label,
    overview,
    attendance,
    leave,
    employeeSection,
    salaryResult?.section ?? null,
    company.currency || 'INR'
  );

  return {
    company: {
      id: company.id,
      name: company.name,
      country: company.country,
      timezone: company.timezone,
      currency: company.currency || 'INR',
      brand_color: company.brand_color || '#FF2D95',
    },
    period,
    generated_at: input.generatedAt || new Date().toISOString(),
    permissions: {
      can_view_salary: canViewSalary,
    },
    executive_summary: executiveSummary,
    overview,
    attendance,
    leave,
    employees: employeeSection,
    salary: salaryResult?.section ?? null,
  };
}
