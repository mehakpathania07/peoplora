import * as React from 'react';
import {
  AlertCircle,
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MonthlyReportResponse, ReportCategory } from '../types/monthlyReport.ts';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiDownloadBlob, apiFetch } from '../lib/api.ts';
import { generateMonthlyReportPdf } from '../lib/monthlyReportPdf.ts';
import { normalizeBrandAccent } from '../lib/brandAccent.ts';
import { cn, formatDate, formatINR, getErrorMessage } from '../lib/utils.ts';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Input, Label, Select } from '../components/ui/input.tsx';
import { useToast } from '../components/ui/toast.tsx';

const MONTH_OPTIONS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

function getDefaultCompletedMonth(): { month: number; year: number } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  if (m === 1) return { month: 12, year: y - 1 };
  return { month: m - 1, year: y };
}

function useIsDarkTheme(): boolean {
  const [isDark, setIsDark] = React.useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  React.useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

function formatMoney(amount: number | null | undefined, currency = 'INR'): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return 'No data';
  if (currency.toUpperCase() === 'INR') return formatINR(amount);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

function DeltaText({
  value,
  suffix = '',
  invert = false,
}: {
  value: number | null;
  suffix?: string;
  invert?: boolean;
}) {
  if (value === null) {
    return (
      <span className="text-[11px] text-[#29101F]/50 dark:text-[#F2C9D8]/50">
        No prior baseline
      </span>
    );
  }
  if (value === 0) {
    return (
      <span className="text-[11px] text-[#29101F]/60 dark:text-[#F2C9D8]/60 tabular-nums">
        Unchanged vs prev. month
      </span>
    );
  }
  const positive = invert ? value < 0 : value > 0;
  const Icon = value > 0 ? TrendingUp : TrendingDown;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-[11px] font-medium tabular-nums',
        positive ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
      )}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span>
        {value > 0 ? '+' : ''}
        {value}
        {suffix} vs prev. month
      </span>
    </span>
  );
}

function ChartEmptyState({ message }: { message: string }) {
  return (
    <div className="h-56 flex items-center justify-center text-center px-4 text-xs text-[#29101F]/55 dark:text-[#F2C9D8]/55">
      {message}
    </div>
  );
}

function ReportsSkeleton() {
  return (
    <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="Loading monthly report">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="glass-panel rounded-2xl p-5 h-28 bg-white/40 dark:bg-white/5" />
        ))}
      </div>
      <div className="glass-panel rounded-2xl p-6 h-24 bg-white/40 dark:bg-white/5" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="glass-panel rounded-2xl p-5 h-72 bg-white/40 dark:bg-white/5" />
        <div className="glass-panel rounded-2xl p-5 h-72 bg-white/40 dark:bg-white/5" />
      </div>
    </div>
  );
}

export function ReportsPage() {
  const { company, role } = useAuth();
  const { showSuccess, showError } = useToast();
  const isDark = useIsDarkTheme();

  const defaults = React.useMemo(() => getDefaultCompletedMonth(), []);
  const yearOptions = React.useMemo(() => {
    const currentYear = new Date().getFullYear();
    const years: number[] = [];
    for (let y = currentYear; y >= currentYear - 5; y -= 1) years.push(y);
    return years;
  }, []);

  const [selectedMonth, setSelectedMonth] = React.useState(defaults.month);
  const [selectedYear, setSelectedYear] = React.useState(defaults.year);
  const [category, setCategory] = React.useState<ReportCategory>('overview');
  const [report, setReport] = React.useState<MonthlyReportResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [exportingExcel, setExportingExcel] = React.useState(false);
  const [exportingPdf, setExportingPdf] = React.useState(false);
  const [employeeSearch, setEmployeeSearch] = React.useState('');

  const accentHex = normalizeBrandAccent(report?.company.brand_color || company?.brand_color);
  const secondaryHex = '#007BA7';
  const amberHex = '#D97706';
  const mutedBarHex = isDark ? 'rgba(242, 201, 216, 0.35)' : 'rgba(41, 16, 31, 0.28)';
  const axisTickColor = isDark ? '#F2C9D8' : '#4A2B3C';
  const gridStroke = isDark ? 'rgba(242, 201, 216, 0.12)' : 'rgba(41, 16, 31, 0.08)';
  const tooltipStyle: React.CSSProperties = {
    backgroundColor: isDark ? '#1D1021' : '#FFFFFF',
    border: `1px solid ${isDark ? 'rgba(242, 201, 216, 0.18)' : 'rgba(41, 16, 31, 0.12)'}`,
    borderRadius: '12px',
    color: isDark ? '#F6F1F3' : '#100B13',
    fontSize: '12px',
    boxShadow: isDark
      ? '0 14px 32px -12px rgba(0,0,0,0.65)'
      : '0 12px 24px -12px rgba(41,16,31,0.18)',
  };

  const canAccessSalaryTab =
    report?.permissions.can_view_salary ?? (role === 'company_owner' || role === 'hr_admin');

  const categoryOptions: Array<{ key: ReportCategory; label: string }> = React.useMemo(() => {
    const base: Array<{ key: ReportCategory; label: string }> = [
      { key: 'overview', label: 'Overview' },
      { key: 'attendance', label: 'Attendance' },
      { key: 'leave', label: 'Leave' },
      { key: 'employees', label: 'Employees' },
    ];
    if (canAccessSalaryTab) {
      base.push({ key: 'salary', label: 'Salary Summary' });
    }
    return base;
  }, [canAccessSalaryTab]);

  const fetchReport = React.useCallback(
    async (month: number, year: number) => {
      setLoading(true);
      setError('');
      try {
        const res = await apiFetch<MonthlyReportResponse>(
          `/api/reports/monthly?month=${month}&year=${year}`
        );
        setReport(res);
      } catch (err) {
        const message = getErrorMessage(err, 'Failed to generate monthly report.');
        setError(message);
        setReport(null);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  React.useEffect(() => {
    void fetchReport(defaults.month, defaults.year);
  }, [defaults.month, defaults.year, fetchReport]);

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchReport(selectedMonth, selectedYear);
  };

  const handleDownloadPdf = () => {
    if (!report) return;
    setExportingPdf(true);
    try {
      generateMonthlyReportPdf(report, category);
      showSuccess('PDF report downloaded successfully.');
    } catch (err) {
      showError(getErrorMessage(err, 'Failed to export PDF report.'));
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadExcel = async () => {
    if (!report) return;
    setExportingExcel(true);
    try {
      const { blob, filename } = await apiDownloadBlob(
        `/api/reports/monthly/export/excel?month=${report.period.month}&year=${report.period.year}`,
        `PEOPLORA_Report_${report.period.year}_${String(report.period.month).padStart(2, '0')}.xlsx`
      );
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showSuccess('Excel workbook downloaded successfully.');
    } catch (err) {
      showError(getErrorMessage(err, 'Failed to export Excel report.'));
    } finally {
      setExportingExcel(false);
    }
  };

  const filteredAttendanceEmployees = React.useMemo(() => {
    if (!report) return [];
    const q = employeeSearch.trim().toLowerCase();
    if (!q) return report.attendance.employees;
    return report.attendance.employees.filter(
      (e) =>
        e.full_name.toLowerCase().includes(q) ||
        e.employee_code.toLowerCase().includes(q) ||
        e.department_name.toLowerCase().includes(q)
    );
  }, [report, employeeSearch]);

  const isPeriodCompletelyEmpty = Boolean(
    report &&
      !report.attendance.has_data &&
      !report.leave.has_data &&
      !report.employees.has_data &&
      (!report.salary || !report.salary.has_data)
  );

  const showAll = category === 'overview';
  const currency = report?.company.currency || company?.currency || 'INR';

  return (
    <div className="space-y-6">
      {/* Page Title & Quiet Metadata */}
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#100B13] dark:text-white">
          Reports &amp; Analytics
        </h1>
        <p className="text-xs sm:text-sm text-[#29101F]/65 dark:text-[#F2C9D8]/68">
          Monthly workforce, attendance, leave, and payroll insights derived directly from live company records.
        </p>
      </div>

      {/* Period & Export Controls Bar */}
      <Card className="p-4 sm:p-5">
        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <Label htmlFor="report-month">Month</Label>
              <Select
                id="report-month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="report-year">Year</Label>
              <Select
                id="report-year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="report-category">Report category</Label>
              <Select
                id="report-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ReportCategory)}
              >
                {categoryOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" disabled={loading} className="w-full whitespace-nowrap">
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
              {loading ? 'Generating…' : 'Generate Report'}
            </Button>
          </div>

          <div className="pt-3 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60 flex flex-wrap items-center gap-x-2 gap-y-1">
              {report ? (
                <>
                  <span className="font-medium text-[#100B13] dark:text-white">
                    {report.period.label}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {report.period.total_working_days} working days
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {report.period.holidays_count} holiday{report.period.holidays_count === 1 ? '' : 's'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Generated {formatDate(report.generated_at)}</span>
                </>
              ) : (
                <span>Select a completed or prior month to inspect metrics.</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!report || loading || exportingPdf}
                onClick={handleDownloadPdf}
                className="whitespace-nowrap"
              >
                {exportingPdf ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                {exportingPdf ? 'Exporting…' : 'Download PDF'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!report || loading || exportingExcel}
                onClick={() => void handleDownloadExcel()}
                className="whitespace-nowrap"
              >
                {exportingExcel ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5" />}
                {exportingExcel ? 'Exporting…' : 'Download Excel'}
              </Button>
            </div>
          </div>
        </form>
      </Card>

      {/* Interactive Category Tabs */}
      <div
        role="tablist"
        aria-label="Report sections"
        className="flex items-center gap-1.5 overflow-x-auto pb-1"
      >
        {categoryOptions.map((tab) => {
          const active = category === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCategory(tab.key)}
              className={cn(
                'px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer',
                active
                  ? 'brand-pill-active'
                  : 'text-[#29101F]/72 dark:text-[#F2C9D8]/72 hover:bg-[#29101F]/6 dark:hover:bg-white/8'
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Loading / Error / Empty / Data States */}
      {loading ? (
        <ReportsSkeleton />
      ) : error ? (
        <Card className="p-8 text-center space-y-3">
          <AlertCircle className="h-7 w-7 mx-auto text-rose-600 dark:text-rose-400" />
          <div className="font-display text-base font-semibold text-[#100B13] dark:text-white">
            Unable to generate report
          </div>
          <p className="text-xs text-[#29101F]/65 dark:text-[#F2C9D8]/65 max-w-md mx-auto">
            {error}
          </p>
          <Button size="sm" onClick={() => void fetchReport(selectedMonth, selectedYear)}>
            Try again
          </Button>
        </Card>
      ) : !report || isPeriodCompletelyEmpty ? (
        <Card className="p-10 text-center space-y-3">
          <BarChart3 className="h-8 w-8 mx-auto text-[#29101F]/35 dark:text-[#F2C9D8]/35" />
          <div className="font-display text-base font-semibold text-[#100B13] dark:text-white">
            No records for {report?.period.label || `${MONTH_OPTIONS[selectedMonth - 1]?.label} ${selectedYear}`}
          </div>
          <p className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60 max-w-md mx-auto">
            There are no employee, attendance, leave, or payroll records for this period yet. Select another month or add records inside your workspace modules.
          </p>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Monthly Overview KPI Strip */}
          <div
            className={cn(
              'grid grid-cols-1 sm:grid-cols-2 gap-4',
              report.permissions.can_view_salary && report.salary
                ? 'xl:grid-cols-5 lg:grid-cols-3'
                : 'lg:grid-cols-4'
            )}
          >
            <Card className="p-5 brand-card-accent space-y-1.5">
              <div className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60">Total Employees</div>
              <div className="font-display text-2xl font-bold tabular-nums text-[#100B13] dark:text-white">
                {report.overview.total_employees}
              </div>
              <DeltaText value={report.overview.comparisons.employees_delta} />
            </Card>

            <Card className="p-5 brand-card-accent space-y-1.5">
              <div className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60">Average Attendance</div>
              <div className="font-display text-2xl font-bold tabular-nums text-[#100B13] dark:text-white">
                {report.overview.average_attendance_pct !== null
                  ? `${report.overview.average_attendance_pct.toFixed(1)}%`
                  : 'No data'}
              </div>
              {report.overview.attendance_has_data ? (
                <DeltaText value={report.overview.comparisons.attendance_pct_delta} suffix=" pp" />
              ) : (
                <span className="text-[11px] text-[#29101F]/50 dark:text-[#F2C9D8]/50">
                  No attendance logged
                </span>
              )}
            </Card>

            <Card className="p-5 brand-card-accent space-y-1.5">
              <div className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60">Total Leaves</div>
              <div className="font-display text-2xl font-bold tabular-nums text-[#100B13] dark:text-white">
                {report.overview.total_leave_requests}
              </div>
              <span className="text-[11px] text-[#29101F]/60 dark:text-[#F2C9D8]/60 tabular-nums">
                {report.overview.approved_leave_days} approved day{report.overview.approved_leave_days === 1 ? '' : 's'}
              </span>
            </Card>

            <Card className="p-5 brand-card-accent space-y-1.5">
              <div className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60">New Employees</div>
              <div className="font-display text-2xl font-bold tabular-nums text-[#100B13] dark:text-white">
                {report.overview.new_employees}
              </div>
              <span className="text-[11px] text-[#29101F]/60 dark:text-[#F2C9D8]/60 tabular-nums">
                {report.employees.employees_left_count} left during month
              </span>
            </Card>

            {report.permissions.can_view_salary && report.salary && (
              <Card className="p-5 brand-card-accent space-y-1.5">
                <div className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60">Monthly Payroll</div>
                <div className="font-display text-2xl font-bold tabular-nums text-[#100B13] dark:text-white truncate">
                  {report.salary.has_data
                    ? formatMoney(report.overview.total_net_payroll, currency)
                    : 'No data'}
                </div>
                {report.salary.has_data ? (
                  <DeltaText value={report.overview.comparisons.payroll_net_pct_delta} suffix="%" invert />
                ) : (
                  <span className="text-[11px] text-[#29101F]/50 dark:text-[#F2C9D8]/50">
                    No salary records
                  </span>
                )}
              </Card>
            )}
          </div>

          {/* Executive Summary */}
          <Card className="p-5 space-y-1.5">
            <div className="text-xs font-semibold text-[#29101F]/70 dark:text-[#F2C9D8]/75">
              Executive summary · {report.period.label}
            </div>
            <p className="text-sm leading-relaxed text-[#100B13]/90 dark:text-[#F6F1F3]/90 max-w-4xl">
              {report.executive_summary}
            </p>
            {report.period.holidays.length > 0 && (
              <div className="pt-2 text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                Holidays: {report.period.holidays.map((h) => `${h.name} (${formatDate(h.holiday_date)}${h.counts_as_non_working ? '' : ', optional'})`).join(' · ')}
              </div>
            )}
          </Card>

          {/* A. ATTENDANCE REPORT */}
          {(showAll || category === 'attendance') && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#100B13] dark:text-white">
                  Attendance Report
                </h2>
                <span className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60 tabular-nums">
                  {report.attendance.total_working_days} working days · {report.attendance.present_days} present · {report.attendance.late_arrivals} late · {report.attendance.absent_days} absent
                </span>
              </div>

              {!report.attendance.has_data ? (
                <Card className="p-8 text-center text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                  No attendance records were logged for {report.period.label}. Missing logs are reported separately from 0% attendance.
                </Card>
              ) : (
                <>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <Card>
                      <CardHeader>
                        <div>
                          <CardTitle>Department-wise attendance rate</CardTitle>
                          <CardDescription>Percentage of logged working days attended (half days weighted 0.5).</CardDescription>
                        </div>
                      </CardHeader>
                      <CardContent>
                        {report.attendance.departments.some((d) => d.attendance_pct !== null) ? (
                          <div className="h-60 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart
                                data={report.attendance.departments.filter((d) => d.attendance_pct !== null)}
                                margin={{ top: 8, right: 12, left: -12, bottom: 8 }}
                              >
                                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                                <XAxis dataKey="department_name" tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                                <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                                <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${Number(v).toFixed(1)}%`, 'Attendance']} />
                                <Bar dataKey="attendance_pct" name="Attendance %" fill={accentHex} radius={[6, 6, 0, 0]} maxBarSize={44} />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        ) : (
                          <ChartEmptyState message="No department attendance logs recorded for this period." />
                        )}
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader>
                        <div>
                          <CardTitle>Attendance breakdown</CardTitle>
                          <CardDescription>Unique employee-day records logged during {report.period.label}.</CardDescription>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <div className="h-60 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={[
                                { name: 'On Time', count: report.attendance.on_time_days, fill: accentHex },
                                { name: 'Late', count: report.attendance.late_arrivals, fill: amberHex },
                                { name: 'Half Day', count: report.attendance.half_days, fill: secondaryHex },
                                { name: 'Absent', count: report.attendance.absent_days, fill: '#DC2626' },
                                { name: 'On Leave', count: report.attendance.on_leave_days, fill: mutedBarHex },
                              ]}
                              margin={{ top: 8, right: 12, left: -12, bottom: 8 }}
                            >
                              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                              <XAxis dataKey="name" tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                              <Tooltip contentStyle={tooltipStyle} formatter={(v) => [Number(v), 'Employee-days']} />
                              <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={48}>
                                {[accentHex, amberHex, secondaryHex, '#DC2626', mutedBarHex].map((c, idx) => (
                                  <Cell key={idx} fill={c} />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  {/* Department Attendance Table */}
                  <Card className="overflow-hidden">
                    <CardHeader>
                      <div>
                        <CardTitle>Department attendance summary</CardTitle>
                        <CardDescription>Aggregated across configured working days excluding non-optional holidays.</CardDescription>
                      </div>
                    </CardHeader>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="border-y border-[#29101F]/10 dark:border-[#F2C9D8]/12 text-[#29101F]/65 dark:text-[#F2C9D8]/65">
                          <tr>
                            <th className="px-5 py-3 font-medium">Department</th>
                            <th className="px-4 py-3 font-medium text-right">Emp.</th>
                            <th className="px-4 py-3 font-medium text-right">Expected</th>
                            <th className="px-4 py-3 font-medium text-right">Present</th>
                            <th className="px-4 py-3 font-medium text-right">Late</th>
                            <th className="px-4 py-3 font-medium text-right">Half Day</th>
                            <th className="px-4 py-3 font-medium text-right">Absent</th>
                            <th className="px-4 py-3 font-medium text-right">On Leave</th>
                            <th className="px-5 py-3 font-medium text-right">Rate</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                          {report.attendance.departments.map((d) => (
                            <tr key={d.department_name} className="hover:bg-[#29101F]/[0.02] dark:hover:bg-white/[0.02]">
                              <td className="px-5 py-2.5 font-medium text-[#100B13] dark:text-white">{d.department_name}</td>
                              <td className="px-4 py-2.5 text-right tabular-nums">{d.employee_count}</td>
                              <td className="px-4 py-2.5 text-right tabular-nums">{d.expected_working_days}</td>
                              <td className="px-4 py-2.5 text-right tabular-nums">{d.present_days}</td>
                              <td className="px-4 py-2.5 text-right tabular-nums">{d.late_arrivals}</td>
                              <td className="px-4 py-2.5 text-right tabular-nums">{d.half_days}</td>
                              <td className="px-4 py-2.5 text-right tabular-nums">{d.absent_days}</td>
                              <td className="px-4 py-2.5 text-right tabular-nums">{d.on_leave_days}</td>
                              <td className="px-5 py-2.5 text-right tabular-nums font-medium brand-accent-text">
                                {d.attendance_pct !== null ? `${d.attendance_pct.toFixed(1)}%` : 'No data'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="border-t border-[#29101F]/15 dark:border-[#F2C9D8]/18 bg-[#29101F]/[0.03] dark:bg-white/[0.03] font-semibold">
                          <tr>
                            <td className="px-5 py-2.5">Total</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {report.attendance.departments.reduce((s, d) => s + d.employee_count, 0)}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {report.attendance.departments.reduce((s, d) => s + d.expected_working_days, 0)}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{report.attendance.present_days}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{report.attendance.late_arrivals}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{report.attendance.half_days}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{report.attendance.absent_days}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{report.attendance.on_leave_days}</td>
                            <td className="px-5 py-2.5 text-right tabular-nums brand-accent-text">
                              {report.attendance.attendance_pct !== null
                                ? `${report.attendance.attendance_pct.toFixed(1)}%`
                                : 'No data'}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </Card>

                  {/* Employee-wise Attendance Summary Table */}
                  <Card className="overflow-hidden">
                    <CardHeader className="flex-col sm:flex-row sm:items-center">
                      <div>
                        <CardTitle>Employee attendance summary</CardTitle>
                        <CardDescription>Individual monthly totals without sensitive personal contact information.</CardDescription>
                      </div>
                      <div className="relative w-full sm:w-64">
                        <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#29101F]/45 dark:text-[#F2C9D8]/45" />
                        <Input
                          value={employeeSearch}
                          onChange={(e) => setEmployeeSearch(e.target.value)}
                          placeholder="Filter name, ID, department"
                          className="pl-8 h-9 text-xs"
                        />
                      </div>
                    </CardHeader>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="border-y border-[#29101F]/10 dark:border-[#F2C9D8]/12 text-[#29101F]/65 dark:text-[#F2C9D8]/65">
                          <tr>
                            <th className="px-5 py-3 font-medium">Employee</th>
                            <th className="px-4 py-3 font-medium">ID</th>
                            <th className="px-4 py-3 font-medium">Department</th>
                            <th className="px-4 py-3 font-medium text-right">Expected</th>
                            <th className="px-4 py-3 font-medium text-right">Present</th>
                            <th className="px-4 py-3 font-medium text-right">Late</th>
                            <th className="px-4 py-3 font-medium text-right">Absent</th>
                            <th className="px-4 py-3 font-medium text-right">Unmarked</th>
                            <th className="px-5 py-3 font-medium text-right">Rate</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                          {filteredAttendanceEmployees.length === 0 ? (
                            <tr>
                              <td colSpan={9} className="px-5 py-6 text-center text-[#29101F]/55 dark:text-[#F2C9D8]/55">
                                No matching employees found.
                              </td>
                            </tr>
                          ) : (
                            filteredAttendanceEmployees.map((e) => (
                              <tr key={e.employee_id} className="hover:bg-[#29101F]/[0.02] dark:hover:bg-white/[0.02]">
                                <td className="px-5 py-2.5 font-medium text-[#100B13] dark:text-white whitespace-nowrap">{e.full_name}</td>
                                <td className="px-4 py-2.5 font-mono text-[11px] text-[#29101F]/70 dark:text-[#F2C9D8]/70">{e.employee_code}</td>
                                <td className="px-4 py-2.5">{e.department_name}</td>
                                <td className="px-4 py-2.5 text-right tabular-nums">{e.expected_working_days}</td>
                                <td className="px-4 py-2.5 text-right tabular-nums">{e.present_days}</td>
                                <td className="px-4 py-2.5 text-right tabular-nums">{e.late_arrivals}</td>
                                <td className="px-4 py-2.5 text-right tabular-nums">{e.absent_days}</td>
                                <td className="px-4 py-2.5 text-right tabular-nums text-[#29101F]/55 dark:text-[#F2C9D8]/55">{e.unmarked_days}</td>
                                <td className="px-5 py-2.5 text-right tabular-nums font-medium">
                                  {e.attendance_pct !== null ? `${e.attendance_pct.toFixed(1)}%` : 'No data'}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                </>
              )}
            </section>
          )}

          {/* B. LEAVE REPORT */}
          {(showAll || category === 'leave') && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#100B13] dark:text-white">
                  Leave Report
                </h2>
                <span className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60 tabular-nums">
                  {report.leave.approved_requests} approved · {report.leave.pending_requests} pending · {report.leave.rejected_requests} rejected
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>6-month leave request trend</CardTitle>
                      <CardDescription>Requests overlapping each month, grouped by decision status.</CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {report.leave.monthly_trend.some((t) => t.total_requests > 0) ? (
                      <div className="h-60 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={report.leave.monthly_trend} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                            <XAxis dataKey="label" tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                            <Tooltip contentStyle={tooltipStyle} />
                            <Legend wrapperStyle={{ fontSize: '11px' }} />
                            <Bar dataKey="approved_requests" name="Approved" stackId="a" fill={accentHex} radius={[0, 0, 0, 0]} maxBarSize={38} />
                            <Bar dataKey="pending_requests" name="Pending" stackId="a" fill={amberHex} maxBarSize={38} />
                            <Bar dataKey="rejected_requests" name="Rejected" stackId="a" fill={mutedBarHex} radius={[6, 6, 0, 0]} maxBarSize={38} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <ChartEmptyState message="No leave requests recorded over the past 6 months." />
                    )}
                  </CardContent>
                </Card>

                <Card className="overflow-hidden">
                  <CardHeader>
                    <div>
                      <CardTitle>Leave type breakdown</CardTitle>
                      <CardDescription>Multi-month requests are clamped strictly to {report.period.label} days.</CardDescription>
                    </div>
                  </CardHeader>
                  {report.leave.by_type.length === 0 ? (
                    <CardContent>
                      <ChartEmptyState message={`No leave requests overlapped ${report.period.label}.`} />
                    </CardContent>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="border-y border-[#29101F]/10 dark:border-[#F2C9D8]/12 text-[#29101F]/65 dark:text-[#F2C9D8]/65">
                          <tr>
                            <th className="px-5 py-2.5 font-medium">Type</th>
                            <th className="px-3 py-2.5 font-medium text-right">Total</th>
                            <th className="px-3 py-2.5 font-medium text-right">Appr.</th>
                            <th className="px-3 py-2.5 font-medium text-right">Pend.</th>
                            <th className="px-3 py-2.5 font-medium text-right">Rej.</th>
                            <th className="px-5 py-2.5 font-medium text-right">Appr. Days</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                          {report.leave.by_type.map((lt) => (
                            <tr key={lt.leave_type_id}>
                              <td className="px-5 py-2.5 font-medium text-[#100B13] dark:text-white">
                                {lt.leave_type_name} <span className="text-[#29101F]/45 dark:text-[#F2C9D8]/45 font-mono text-[10px]">{lt.leave_type_code}</span>
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums">{lt.total_requests}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums">{lt.approved_requests}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums">{lt.pending_requests}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums">{lt.rejected_requests}</td>
                              <td className="px-5 py-2.5 text-right tabular-nums font-medium">{lt.approved_days_in_month}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              </div>

              {report.leave.by_department.length > 0 && (
                <Card className="overflow-hidden">
                  <CardHeader>
                    <CardTitle>Department-wise leave statistics</CardTitle>
                  </CardHeader>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="border-y border-[#29101F]/10 dark:border-[#F2C9D8]/12 text-[#29101F]/65 dark:text-[#F2C9D8]/65">
                        <tr>
                          <th className="px-5 py-2.5 font-medium">Department</th>
                          <th className="px-4 py-2.5 font-medium text-right">Requests</th>
                          <th className="px-4 py-2.5 font-medium text-right">Approved</th>
                          <th className="px-4 py-2.5 font-medium text-right">Pending</th>
                          <th className="px-4 py-2.5 font-medium text-right">Rejected</th>
                          <th className="px-5 py-2.5 font-medium text-right">Approved Days</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                        {report.leave.by_department.map((d) => (
                          <tr key={d.department_name}>
                            <td className="px-5 py-2.5 font-medium text-[#100B13] dark:text-white">{d.department_name}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{d.total_requests}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{d.approved_requests}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{d.pending_requests}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{d.rejected_requests}</td>
                            <td className="px-5 py-2.5 text-right tabular-nums font-medium">{d.approved_days_in_month}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              )}
            </section>
          )}

          {/* C. EMPLOYEE REPORT */}
          {(showAll || category === 'employees') && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#100B13] dark:text-white">
                  Employee Report
                </h2>
                <span className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60 tabular-nums">
                  {report.employees.total_active_employees} active · {report.employees.new_joiners_count} new joiners · {report.employees.employees_left_count} exited
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>Headcount by department</CardTitle>
                      <CardDescription>Active employees as of {formatDate(report.period.end_date)}.</CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {report.employees.by_department.length > 0 ? (
                      <div className="h-60 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            layout="vertical"
                            data={report.employees.by_department}
                            margin={{ top: 4, right: 20, left: 12, bottom: 4 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                            <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                            <YAxis dataKey="department_name" type="category" width={100} tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [Number(v), 'Employees']} />
                            <Bar dataKey="count" fill={accentHex} radius={[0, 6, 6, 0]} maxBarSize={26} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <ChartEmptyState message="No active employees recorded for this period." />
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>Employment type breakdown</CardTitle>
                      <CardDescription>{report.employees.exit_tracking_note}</CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {report.employees.by_employment_type.map((item) => (
                      <div key={item.employment_type} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#100B13] dark:text-white">{item.label}</span>
                          <span className="tabular-nums text-[#29101F]/70 dark:text-[#F2C9D8]/70">
                            {item.count} · {item.share_pct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-[#29101F]/8 dark:bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full brand-accent-bar transition-all duration-300"
                            style={{ width: `${Math.min(100, item.share_pct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            </section>
          )}

          {/* D. SALARY SUMMARY */}
          {(showAll || category === 'salary') && report.permissions.can_view_salary && report.salary && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#100B13] dark:text-white">
                  Salary Summary
                </h2>
                <span className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60 tabular-nums">
                  {report.salary.has_data
                    ? `Status: ${report.salary.payroll_status.toUpperCase()} · ${report.salary.records_count} record${report.salary.records_count === 1 ? '' : 's'}`
                    : 'No valid salary records for this month'}
                </span>
              </div>

              {!report.salary.has_data ? (
                <Card className="p-8 text-center text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                  No valid payroll records exist for {report.period.label}. Add verified salary records in the Salary section to populate payroll analytics.
                </Card>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <Card>
                    <CardHeader>
                      <div>
                        <CardTitle>6-month payroll comparison</CardTitle>
                        <CardDescription>Gross vs net payroll totals ({currency}) across available periods.</CardDescription>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {report.salary.monthly_comparison.some((p) => p.total_net !== null) ? (
                        <div className="h-60 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={report.salary.monthly_comparison.map((p) => ({
                                ...p,
                                gross: p.total_gross ?? 0,
                                net: p.total_net ?? 0,
                              }))}
                              margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
                            >
                              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                              <XAxis dataKey="label" tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                              <YAxis tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                              <Tooltip contentStyle={tooltipStyle} formatter={(v, name) => [formatMoney(Number(v), currency), String(name)]} />
                              <Legend wrapperStyle={{ fontSize: '11px' }} />
                              <Bar dataKey="gross" name="Gross" fill={secondaryHex} radius={[6, 6, 0, 0]} maxBarSize={28} />
                              <Bar dataKey="net" name="Net" fill={accentHex} radius={[6, 6, 0, 0]} maxBarSize={28} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      ) : (
                        <ChartEmptyState message="Insufficient historical payroll data for comparison." />
                      )}
                    </CardContent>
                  </Card>

                  <Card className="overflow-hidden">
                    <CardHeader>
                      <div>
                        <CardTitle>Department-wise salary expense</CardTitle>
                        <CardDescription>
                          {report.salary.status_breakdown.paid} paid · {report.salary.status_breakdown.verified} verified · {report.salary.status_breakdown.draft} draft
                        </CardDescription>
                      </div>
                    </CardHeader>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="border-y border-[#29101F]/10 dark:border-[#F2C9D8]/12 text-[#29101F]/65 dark:text-[#F2C9D8]/65">
                          <tr>
                            <th className="px-5 py-2.5 font-medium">Department</th>
                            <th className="px-3 py-2.5 font-medium text-right">Emp.</th>
                            <th className="px-3 py-2.5 font-medium text-right">Gross</th>
                            <th className="px-3 py-2.5 font-medium text-right">Ded.</th>
                            <th className="px-5 py-2.5 font-medium text-right">Net</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                          {report.salary.by_department.map((d) => (
                            <tr key={d.department_name}>
                              <td className="px-5 py-2.5 font-medium text-[#100B13] dark:text-white">{d.department_name}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums">{d.employee_count}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(d.gross_salary, currency)}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums text-[#29101F]/65 dark:text-[#F2C9D8]/65">{formatMoney(d.deductions, currency)}</td>
                              <td className="px-5 py-2.5 text-right tabular-nums font-medium brand-accent-text">{formatMoney(d.net_salary, currency)}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="border-t border-[#29101F]/15 dark:border-[#F2C9D8]/18 bg-[#29101F]/[0.03] dark:bg-white/[0.03] font-semibold">
                          <tr>
                            <td className="px-5 py-2.5">Total</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{report.salary.records_count}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(report.salary.total_gross, currency)}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(report.salary.total_deductions, currency)}</td>
                            <td className="px-5 py-2.5 text-right tabular-nums brand-accent-text">{formatMoney(report.salary.total_net, currency)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </Card>
                </div>
              )}
            </section>
          )}

          {/* Export Privacy Note */}
          <div className="flex items-center gap-2 text-[11px] text-[#29101F]/55 dark:text-[#F2C9D8]/55">
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>
              Exports exclude private personal contact details (email, phone, home address, and emergency contacts) and are served without public caching.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
