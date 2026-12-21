export type ReportCategory = 'overview' | 'attendance' | 'leave' | 'employees' | 'salary';

export type PayrollAggregateStatus = 'missing' | 'draft' | 'partial' | 'verified' | 'paid';

export interface PeriodSummary {
  month: number;
  year: number;
  label: string;
  start_date: string;
  end_date: string;
  prev_month: number;
  prev_year: number;
  prev_label: string;
  total_calendar_days: number;
  working_days_config: string[];
  total_working_days: number;
  holidays_count: number;
  holidays: Array<{
    name: string;
    holiday_date: string;
    holiday_type: 'public' | 'optional' | 'company';
    counts_as_non_working: boolean;
  }>;
}

export interface MonthlyOverviewMetrics {
  total_employees: number;
  average_attendance_pct: number | null;
  attendance_has_data: boolean;
  total_leave_requests: number;
  approved_leave_days: number;
  new_employees: number;
  total_net_payroll: number | null;
  payroll_has_data: boolean;
  payroll_status: PayrollAggregateStatus | null;
  comparisons: {
    employees_delta: number | null;
    attendance_pct_delta: number | null;
    leave_requests_delta: number | null;
    new_employees_delta: number | null;
    payroll_net_delta: number | null;
    payroll_net_pct_delta: number | null;
    has_prev_attendance_data: boolean;
    has_prev_payroll_data: boolean;
  };
}

export interface DepartmentAttendanceRow {
  department_name: string;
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
  attendance_pct: number | null;
}

export interface EmployeeAttendanceRow {
  employee_id: string;
  employee_code: string;
  full_name: string;
  department_name: string;
  employment_status: 'active' | 'inactive';
  expected_working_days: number;
  present_days: number;
  on_time_days: number;
  late_arrivals: number;
  half_days: number;
  absent_days: number;
  on_leave_days: number;
  unmarked_days: number;
  recorded_days: number;
  attendance_pct: number | null;
}

export interface AttendanceReportSection {
  has_data: boolean;
  records_count: number;
  total_working_days: number;
  present_days: number;
  on_time_days: number;
  late_arrivals: number;
  half_days: number;
  absent_days: number;
  on_leave_days: number;
  unmarked_days: number;
  attendance_pct: number | null;
  departments: DepartmentAttendanceRow[];
  employees: EmployeeAttendanceRow[];
}

export interface LeaveTypeBreakdownRow {
  leave_type_id: string;
  leave_type_name: string;
  leave_type_code: string;
  total_requests: number;
  approved_requests: number;
  rejected_requests: number;
  pending_requests: number;
  cancelled_requests: number;
  days_in_month: number;
  approved_days_in_month: number;
}

export interface DepartmentLeaveRow {
  department_name: string;
  total_requests: number;
  approved_requests: number;
  rejected_requests: number;
  pending_requests: number;
  approved_days_in_month: number;
}

export interface LeaveTrendPoint {
  month: number;
  year: number;
  label: string;
  total_requests: number;
  approved_requests: number;
  rejected_requests: number;
  pending_requests: number;
  approved_days: number;
}

export interface LeaveReportSection {
  has_data: boolean;
  total_requests: number;
  approved_requests: number;
  rejected_requests: number;
  pending_requests: number;
  cancelled_requests: number;
  approved_days_in_month: number;
  total_days_in_month: number;
  by_type: LeaveTypeBreakdownRow[];
  by_department: DepartmentLeaveRow[];
  monthly_trend: LeaveTrendPoint[];
}

export interface EmployeeReportRow {
  employee_id: string;
  employee_code: string;
  full_name: string;
  department_name: string;
  employment_type: 'full_time' | 'part_time' | 'contract' | 'intern';
  employment_status: 'active' | 'inactive';
  joining_date: string;
  event: 'active' | 'new_joiner' | 'left';
}

export interface EmployeeReportSection {
  has_data: boolean;
  total_active_employees: number;
  total_inactive_employees: number;
  new_joiners_count: number;
  employees_left_count: number;
  exit_tracking_note: string;
  by_department: Array<{ department_name: string; count: number; share_pct: number }>;
  by_employment_type: Array<{ employment_type: string; label: string; count: number; share_pct: number }>;
  new_joiners: EmployeeReportRow[];
  employees_left: EmployeeReportRow[];
  roster: EmployeeReportRow[];
}

export interface DepartmentSalaryRow {
  department_name: string;
  employee_count: number;
  basic_salary: number;
  hra: number;
  other_allowances: number;
  deductions: number;
  gross_salary: number;
  net_salary: number;
}

export interface SalaryTrendPoint {
  month: number;
  year: number;
  label: string;
  records_count: number;
  total_gross: number | null;
  total_net: number | null;
  payroll_status: PayrollAggregateStatus;
}

export interface SalaryReportSection {
  has_data: boolean;
  records_count: number;
  currency: string;
  total_basic: number | null;
  total_hra: number | null;
  total_other_allowances: number | null;
  total_deductions: number | null;
  total_gross: number | null;
  total_net: number | null;
  average_net: number | null;
  payroll_status: PayrollAggregateStatus;
  status_breakdown: {
    draft: number;
    verified: number;
    paid: number;
  };
  by_department: DepartmentSalaryRow[];
  monthly_comparison: SalaryTrendPoint[];
}

export interface MonthlyReportResponse {
  company: {
    id: string;
    name: string;
    country: string;
    timezone: string;
    currency: string;
    brand_color: string;
  };
  period: PeriodSummary;
  generated_at: string;
  permissions: {
    can_view_salary: boolean;
  };
  executive_summary: string;
  overview: MonthlyOverviewMetrics;
  attendance: AttendanceReportSection;
  leave: LeaveReportSection;
  employees: EmployeeReportSection;
  salary: SalaryReportSection | null;
}
