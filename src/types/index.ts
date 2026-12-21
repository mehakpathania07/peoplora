export type UserRole = 'company_owner' | 'hr_admin' | 'employee';
export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'intern';
export type EmploymentStatus = 'active' | 'inactive';
export type AttendanceStatus = 'present' | 'late' | 'half_day' | 'absent' | 'on_leave';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type HolidayType = 'public' | 'optional' | 'company';
export type JobStatus = 'open' | 'paused' | 'closed';
export type CandidateStatus = 'applied' | 'screening' | 'interview' | 'offered' | 'hired' | 'rejected';
export type SalaryPaymentStatus = 'draft' | 'verified' | 'paid';
export type AnnouncementCategory = 'general' | 'policy' | 'event' | 'holiday';
export type InvitationStatus =
  | 'pending'
  | 'awaiting_verification'
  | 'accepted'
  | 'expired'
  | 'revoked';

export interface Company {
  id: string;
  slug?: string;
  name: string;
  email: string;
  industry: string;
  company_size: string;
  country: string;
  timezone: string;
  currency: string;
  working_days: string[];
  brand_color: string;
  setup_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface Department {
  id: string;
  company_id: string;
  name: string;
  description: string;
  created_at: string;
}

export interface Designation {
  id: string;
  company_id: string;
  title: string;
  department_id: string | null;
  created_at: string;
}

export interface Location {
  id: string;
  company_id: string;
  name: string;
  city: string;
  state: string;
  country: string;
  is_headquarters: boolean;
  created_at: string;
}

export interface Shift {
  id: string;
  company_id: string;
  name: string;
  start_time: string;
  end_time: string;
  grace_minutes: number;
  is_default: boolean;
  created_at: string;
}

export interface Employee {
  id: string;
  company_id: string;
  auth_user_id: string | null;
  employee_code: string;
  full_name: string;
  email: string | null;
  phone: string;
  role: UserRole;
  department_id: string | null;
  designation_id: string | null;
  location_id: string | null;
  shift_id: string | null;
  manager_id: string | null;
  joining_date: string;
  employment_type: EmploymentType;
  employment_status: EmploymentStatus;
  address: string;
  emergency_contact: string;
  email_notifications?: boolean;
  photo_url?: string;
  created_at: string;
  updated_at: string;
  department_name?: string | null;
  designation_title?: string | null;
  location_name?: string | null;
  shift_name?: string | null;
  manager_name?: string | null;
  invitation_status?: InvitationStatus | null;
  pending_invitation_id?: string | null;
  invitation_expires_at?: string | null;
}

export interface InvitationRecord {
  id: string;
  company_id: string;
  employee_id: string;
  email: string | null;
  role: 'hr_admin' | 'employee';
  status: InvitationStatus;
  expires_at: string;
  accepted_at?: string | null;
  created_at: string;
  employee_name?: string | null;
  employee_code?: string | null;
}

export interface AttendanceRecord {
  id: string;
  company_id: string;
  employee_id: string;
  attendance_date: string;
  check_in: string | null;
  check_out: string | null;
  work_minutes: number;
  status: AttendanceStatus;
  notes: string;
  created_at: string;
  updated_at: string;
  employee_name?: string;
  employee_code?: string;
  department_name?: string | null;
}

export interface LeaveType {
  id: string;
  company_id: string;
  name: string;
  code: string;
  annual_quota: number;
  is_paid: boolean;
}

export interface LeaveBalance {
  id: string;
  company_id: string;
  employee_id: string;
  leave_type_id: string;
  year: number;
  allocated_days: number;
  used_days: number;
  leave_type_name?: string;
  leave_type_code?: string;
}

export interface LeaveRequest {
  id: string;
  company_id: string;
  employee_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  total_days: number;
  reason: string;
  status: LeaveStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string;
  created_at: string;
  employee_name?: string;
  employee_code?: string;
  leave_type_name?: string;
  leave_type_code?: string;
  reviewer_name?: string | null;
}

export interface Holiday {
  id: string;
  company_id: string;
  name: string;
  holiday_date: string;
  holiday_type: HolidayType;
  description: string;
}

export interface JobOpening {
  id: string;
  company_id: string;
  title: string;
  department_id: string | null;
  location_id: string | null;
  employment_type: EmploymentType;
  openings_count: number;
  description: string;
  status: JobStatus;
  created_by: string | null;
  created_at: string;
  department_name?: string | null;
  location_name?: string | null;
  candidate_count?: number;
}

export interface Candidate {
  id: string;
  company_id: string;
  job_opening_id: string;
  full_name: string;
  email: string;
  phone: string;
  experience_years: number;
  current_company: string;
  resume_url: string;
  status: CandidateStatus;
  notes: string;
  created_at: string;
  job_title?: string;
}

export interface SalaryRecord {
  id: string;
  company_id: string;
  employee_id: string;
  pay_month: number;
  pay_year: number;
  basic_salary: number;
  hra: number;
  other_allowances: number;
  deductions: number;
  gross_salary: number;
  net_salary: number;
  payment_status: SalaryPaymentStatus;
  payment_date: string | null;
  remarks: string;
  verified_by: string | null;
  created_at: string;
  employee_name?: string;
  employee_code?: string;
  department_name?: string | null;
  designation_title?: string | null;
  joining_date?: string;
}

export interface Announcement {
  id: string;
  company_id: string;
  title: string;
  body: string;
  category: AnnouncementCategory;
  published_by: string | null;
  created_at: string;
  author_name?: string | null;
}

export interface NotificationItem {
  id: string;
  company_id: string;
  employee_id: string;
  title: string;
  message: string;
  link_path: string;
  is_read: boolean;
  created_at: string;
}

export interface AuditLogItem {
  id: string;
  company_id: string;
  actor_employee_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  created_at: string;
  actor_name?: string | null;
  actor_code?: string | null;
}

export interface DashboardSummary {
  total_employees: number;
  present_today: number;
  late_today?: number;
  absent_today: number;
  on_leave_today: number;
  pending_leave_requests: number;
  upcoming_holidays: Holiday[];
  recent_announcements: Announcement[];
  my_today_attendance: AttendanceRecord | null;
  my_leave_balances: LeaveBalance[];
  my_recent_leaves?: LeaveRequest[];
  department_overview?: Array<{ name: string; count: number }>;
  recruitment_summary?: {
    open_jobs: number;
    total_candidates: number;
  };
  salary_overview?: {
    records_count: number;
    latest_period: string | null;
    total_net_payroll: number;
  };
}

export interface AuthProfileResponse {
  user: {
    id: string;
    email: string;
    email_verified?: boolean;
  };
  workspace_exists: boolean;
  company: Company | null;
  employee: Employee | null;
}

export interface AppRoute {
  key: 'dashboard' | 'employees' | 'attendance' | 'leaves' | 'recruitment' | 'salaries' | 'reports' | 'setup' | 'settings';
  label: string;
}

export type PublicRoute =
  | 'login'
  | 'signup'
  | 'forgot'
  | 'reset'
  | 'workspace'
  | 'auth-callback'
  | 'accept-invite'
  | 'about'
  | 'terms'
  | 'privacy';
