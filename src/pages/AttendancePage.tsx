import * as React from 'react';
import { Clock, LogIn, LogOut, CheckCircle2, Eye, Pencil } from 'lucide-react';
import type { AttendanceRecord, AttendanceStatus, Employee } from '../types/index.ts';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiFetch } from '../lib/api.ts';
import { formatDate, formatDuration, formatTime, getErrorMessage, todayIsoDate } from '../lib/utils.ts';
import { ActionMenu, type ActionMenuItem } from '../components/ui/action-menu.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Input, Label, Select } from '../components/ui/input.tsx';
import { Dialog } from '../components/ui/dialog.tsx';
import { EmptyState, ErrorBanner, StatusText, TableSkeleton } from '../components/ui/feedback.tsx';
import { useToast } from '../components/ui/toast.tsx';

export function AttendancePage() {
  const { company, role } = useAuth();
  const { showSuccess, showError } = useToast();
  const isHrOrOwner = role === 'company_owner' || role === 'hr_admin';

  const currentMonth = todayIsoDate().slice(0, 7);
  const [scope, setScope] = React.useState<'me' | 'company'>('me');
  const [month, setMonth] = React.useState(currentMonth);
  const [dateFilter, setDateFilter] = React.useState('');

  const [todayRecord, setTodayRecord] = React.useState<AttendanceRecord | null>(null);
  const [records, setRecords] = React.useState<AttendanceRecord[]>([]);
  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [actionBusy, setActionBusy] = React.useState(false);

  const [markOpen, setMarkOpen] = React.useState(false);
  const [markEmpId, setMarkEmpId] = React.useState('');
  const [markDate, setMarkDate] = React.useState(todayIsoDate());
  const [markStatus, setMarkStatus] = React.useState<AttendanceStatus>('present');
  const [markNotes, setMarkNotes] = React.useState('');
  const [viewingRecord, setViewingRecord] = React.useState<AttendanceRecord | null>(null);

  const load = React.useCallback(async () => {
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('scope', scope);
      if (dateFilter) params.set('date', dateFilter);
      else if (month) params.set('month', month);

      const [todayRes, listRes] = await Promise.all([
        apiFetch<{ record: AttendanceRecord | null }>('/api/attendance/today'),
        apiFetch<{ records: AttendanceRecord[] }>(`/api/attendance?${params.toString()}`),
      ]);
      setTodayRecord(todayRes.record);
      setRecords(listRes.records || []);

      if (isHrOrOwner) {
        const empRes = await apiFetch<{ employees: Employee[] }>('/api/employees?status=active');
        setEmployees(empRes.employees || []);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [scope, month, dateFilter, isHrOrOwner]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleCheckIn = async () => {
    setActionBusy(true);
    try {
      await apiFetch('/api/attendance/check-in', { method: 'POST', body: JSON.stringify({}) });
      showSuccess('Checked in successfully.');
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleCheckOut = async () => {
    setActionBusy(true);
    try {
      await apiFetch('/api/attendance/check-out', { method: 'POST' });
      showSuccess('Checked out successfully.');
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleMarkAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusy(true);
    try {
      await apiFetch('/api/attendance/mark', {
        method: 'POST',
        body: JSON.stringify({
          employee_id: markEmpId,
          attendance_date: markDate,
          status: markStatus,
          notes: markNotes,
        }),
      });
      showSuccess('Attendance updated.');
      setMarkOpen(false);
      setMarkNotes('');
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setActionBusy(false);
    }
  };

  // Monthly calendar matrix for personal scope
  const calendarDays = React.useMemo(() => {
    if (!/^\d{4}-\d{2}$/.test(month)) return [];
    const [y, m] = month.split('-').map(Number);
    const totalDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const recordMap = new Map<string, AttendanceRecord>();
    for (const r of records) {
      recordMap.set(r.attendance_date, r);
    }
    return Array.from({ length: totalDays }).map((_, i) => {
      const dayNum = i + 1;
      const iso = `${month}-${String(dayNum).padStart(2, '0')}`;
      return { dayNum, iso, record: recordMap.get(iso) || null };
    });
  }, [month, records]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#100B13] dark:text-white">
            Attendance
          </h1>
          <p className="text-sm text-[#29101F]/65 dark:text-[#F2C9D8]/65 mt-0.5">
            Track daily check-ins, check-outs, and monthly attendance history.
          </p>
        </div>

        {isHrOrOwner && (
          <Button variant="outline" onClick={() => setMarkOpen(true)}>
            Mark attendance
          </Button>
        )}
      </div>

      {error && <ErrorBanner message={error} />}

      {/* Today Check-In / Check-Out Card */}
      <Card>
        <CardContent className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="h-12 w-12 rounded-xl bg-[#F2C9D8]/45 dark:bg-[#29101F] flex items-center justify-center text-[#29101F] dark:text-[#F2C9D8] shrink-0">
              <Clock className="h-6 w-6" />
            </div>
            <div>
              <div className="font-display text-base font-semibold text-[#100B13] dark:text-white">
                Today · {formatDate(todayIsoDate())}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono tabular-nums text-[#29101F]/75 dark:text-[#F2C9D8]/75">
                <span>Check-in: {formatTime(todayRecord?.check_in, company?.timezone)}</span>
                <span>Check-out: {formatTime(todayRecord?.check_out, company?.timezone)}</span>
                <span>Duration: {formatDuration(todayRecord?.work_minutes || 0)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!todayRecord?.check_in ? (
              <Button onClick={() => void handleCheckIn()} disabled={actionBusy} size="lg">
                <LogIn className="h-4 w-4" />
                {actionBusy ? 'Working...' : 'Check in now'}
              </Button>
            ) : !todayRecord.check_out ? (
              <Button variant="cerulean" onClick={() => void handleCheckOut()} disabled={actionBusy} size="lg">
                <LogOut className="h-4 w-4" />
                {actionBusy ? 'Working...' : 'Check out'}
              </Button>
            ) : (
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Completed for today
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Filters & Scope Switch */}
      <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {isHrOrOwner ? (
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F6F1F3] dark:bg-[#29101F]/80 self-start">
            <button
              type="button"
              onClick={() => { setScope('me'); setDateFilter(''); }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                scope === 'me'
                  ? 'brand-filter-active'
                  : 'text-[#29101F]/65 dark:text-[#F2C9D8]/65 hover:text-[#100B13] dark:hover:text-white'
              }`}
            >
              My attendance
            </button>
            <button
              type="button"
              onClick={() => setScope('company')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                scope === 'company'
                  ? 'brand-filter-active'
                  : 'text-[#29101F]/65 dark:text-[#F2C9D8]/65 hover:text-[#100B13] dark:hover:text-white'
              }`}
            >
              Company overview
            </button>
          </div>
        ) : (
          <div className="text-xs font-medium text-[#29101F]/70 dark:text-[#F2C9D8]/70">
            Personal attendance history
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <Input
            type="month"
            value={month}
            onChange={(e) => { setMonth(e.target.value); setDateFilter(''); }}
            className="w-40 h-9 text-xs"
            aria-label="Select month"
          />
          {scope === 'company' && (
            <Input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-40 h-9 text-xs"
              aria-label="Filter specific date"
            />
          )}
        </div>
      </Card>

      {/* Personal Monthly Grid */}
      {scope === 'me' && calendarDays.length > 0 && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Monthly overview</CardTitle>
              <CardDescription>{month}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="grid grid-cols-7 sm:grid-cols-10 md:grid-cols-11 gap-2">
              {calendarDays.map(({ dayNum, iso, record }) => {
                const status = record?.status;
                const cellClass =
                  status === 'present'
                    ? 'bg-emerald-500/12 border-emerald-600/25 text-emerald-800 dark:text-emerald-300'
                    : status === 'late' || status === 'half_day'
                    ? 'bg-amber-500/12 border-amber-600/25 text-amber-800 dark:text-amber-300'
                    : status === 'on_leave'
                    ? 'bg-[#007BA7]/12 border-[#007BA7]/30 text-[#007BA7] dark:text-[#5cc2e6]'
                    : status === 'absent'
                    ? 'bg-rose-500/12 border-rose-600/25 text-rose-800 dark:text-rose-300'
                    : 'bg-[#F6F1F3]/60 dark:bg-white/[0.03] border-[#29101F]/10 dark:border-[#F2C9D8]/10 text-[#29101F]/55 dark:text-[#F2C9D8]/50';

                return (
                  <div
                    key={iso}
                    title={`${formatDate(iso)}${status ? ` · ${status.replace('_', ' ')}` : ''}`}
                    className={`rounded-lg border py-2 px-1 text-center ${cellClass}`}
                  >
                    <div className="font-mono tabular-nums text-xs font-medium">{dayNum}</div>
                    <div className="text-[10px] mt-0.5 truncate">
                      {status
                        ? status === 'half_day'
                          ? 'Half'
                          : status === 'on_leave'
                          ? 'Leave'
                          : status === 'late'
                          ? 'Late'
                          : status.slice(0, 1).toUpperCase()
                        : '—'}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Attendance History Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <TableSkeleton rows={5} columns={scope === 'company' ? 6 : 5} />
        ) : records.length === 0 ? (
          <EmptyState
            icon={<Clock className="h-5 w-5" />}
            title="No attendance records yet"
            description="Records will appear here once employees check in or HR marks daily attendance."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12 text-[11px] font-semibold text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                  <th className="py-3 px-5">Date</th>
                  {scope === 'company' && <th className="py-3 px-4">Employee</th>}
                  <th className="py-3 px-4">Check-in</th>
                  <th className="py-3 px-4">Check-out</th>
                  <th className="py-3 px-4">Duration</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                {records.map((r) => {
                  const items: ActionMenuItem[] = [
                    {
                      id: 'view',
                      label: 'View details',
                      icon: Eye,
                      onSelect: () => setViewingRecord(r),
                    },
                  ];
                  if (isHrOrOwner) {
                    items.push({
                      id: 'edit',
                      label: 'Edit attendance',
                      icon: Pencil,
                      onSelect: () => {
                        setMarkEmpId(r.employee_id);
                        setMarkDate(r.attendance_date);
                        setMarkStatus(r.status);
                        setMarkNotes(r.notes || '');
                        setMarkOpen(true);
                      },
                    });
                  }
                  return (
                    <tr key={r.id} className="hover:bg-[#F2C9D8]/15 dark:hover:bg-white/[0.03]">
                      <td className="py-3 px-5 font-mono text-xs whitespace-nowrap">{formatDate(r.attendance_date)}</td>
                      {scope === 'company' && (
                        <td className="py-3 px-4">
                          <div className="font-medium text-xs text-[#100B13] dark:text-white">{r.employee_name}</div>
                          <div className="text-[11px] text-[#29101F]/55 dark:text-[#F2C9D8]/55 font-mono">
                            {r.employee_code}
                          </div>
                        </td>
                      )}
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">{formatTime(r.check_in, company?.timezone)}</td>
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">{formatTime(r.check_out, company?.timezone)}</td>
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">{formatDuration(r.work_minutes)}</td>
                      <td className="py-3 px-4"><StatusText status={r.status} /></td>
                      <td className="py-3 px-5 text-right">
                        <ActionMenu items={items} label="Attendance record actions" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Dialog open={markOpen} onClose={() => setMarkOpen(false)} title="Mark employee attendance">
        <form onSubmit={handleMarkAttendance} className="space-y-4">
          <div>
            <Label htmlFor="mark-emp">Employee</Label>
            <Select id="mark-emp" required value={markEmpId} onChange={(e) => setMarkEmpId(e.target.value)}>
              <option value="">Select employee</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name} ({e.employee_code})
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="mark-date">Date</Label>
              <Input id="mark-date" type="date" required value={markDate} onChange={(e) => setMarkDate(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="mark-status">Status</Label>
              <Select id="mark-status" value={markStatus} onChange={(e) => setMarkStatus(e.target.value as AttendanceStatus)}>
                <option value="present">Present</option>
                <option value="late">Late</option>
                <option value="half_day">Half day</option>
                <option value="absent">Absent</option>
                <option value="on_leave">On leave</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="mark-notes">Notes (optional)</Label>
            <Input id="mark-notes" value={markNotes} onChange={(e) => setMarkNotes(e.target.value)} placeholder="Optional remark" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setMarkOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={actionBusy}>Save</Button>
          </div>
        </form>
      </Dialog>
      {/* Attendance Details Modal (Historical records are never deleted) */}
      <Dialog
        open={Boolean(viewingRecord)}
        onClose={() => setViewingRecord(null)}
        size="sm"
        title="Attendance details"
        description={viewingRecord ? formatDate(viewingRecord.attendance_date) : undefined}
      >
        {viewingRecord && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              {viewingRecord.employee_name && (
                <div className="col-span-2">
                  <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Employee</span>
                  <span className="font-medium">{viewingRecord.employee_name} ({viewingRecord.employee_code})</span>
                </div>
              )}
              <div><span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Check-in</span><span className="font-mono font-medium">{formatTime(viewingRecord.check_in, company?.timezone)}</span></div>
              <div><span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Check-out</span><span className="font-mono font-medium">{formatTime(viewingRecord.check_out, company?.timezone)}</span></div>
              <div><span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Duration</span><span className="font-mono font-medium">{formatDuration(viewingRecord.work_minutes)}</span></div>
              <div><span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Status</span><StatusText status={viewingRecord.status} /></div>
            </div>
            {viewingRecord.notes && (
              <div className="pt-2 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12">
                <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block mb-1">Notes</span>
                <p className="leading-relaxed whitespace-pre-line">{viewingRecord.notes}</p>
              </div>
            )}
            <p className="text-[11px] text-[#29101F]/50 dark:text-[#F2C9D8]/50 pt-2 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12">
              Attendance entries cannot be deleted so monthly reports and payroll history stay accurate. HR/Admin can edit status or notes if a correction is needed.
            </p>
          </div>
        )}
      </Dialog>
    </div>
  );
}
