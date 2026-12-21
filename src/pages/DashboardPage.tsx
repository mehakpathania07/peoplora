import * as React from 'react';
import {
  CalendarDays,
  Megaphone,
  Plus,
  Clock,
  LogIn,
  LogOut,
  Trash2,
  Pencil,
  Eye,
  ReceiptIndianRupee,
  ArrowRight,
} from 'lucide-react';
import type { Announcement, AppRoute, DashboardSummary } from '../types/index.ts';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiFetch } from '../lib/api.ts';
import { formatDate, formatDuration, formatINR, formatTime, getErrorMessage } from '../lib/utils.ts';
import { ActionMenu, type ActionMenuItem } from '../components/ui/action-menu.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Button } from '../components/ui/button.tsx';
import { ConfirmDialog } from '../components/ui/confirm-dialog.tsx';
import { Dialog } from '../components/ui/dialog.tsx';
import { Input, Label, Select, Textarea } from '../components/ui/input.tsx';
import { EmptyState, ErrorBanner, StatusText } from '../components/ui/feedback.tsx';
import { useToast } from '../components/ui/toast.tsx';

interface DashboardPageProps {
  onNavigate: (route: AppRoute['key']) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { company, employee, role } = useAuth();
  const { showSuccess, showError } = useToast();
  const isHrOrOwner = role === 'company_owner' || role === 'hr_admin';
  const isOwner = role === 'company_owner';

  const [data, setData] = React.useState<DashboardSummary | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [attBusy, setAttBusy] = React.useState(false);

  const [annOpen, setAnnOpen] = React.useState(false);
  const [viewingAnn, setViewingAnn] = React.useState<Announcement | null>(null);
  const [editingAnn, setEditingAnn] = React.useState<Announcement | null>(null);
  const [confirmDeleteAnn, setConfirmDeleteAnn] = React.useState<Announcement | null>(null);
  const [annDeleting, setAnnDeleting] = React.useState(false);
  const [annTitle, setAnnTitle] = React.useState('');
  const [annBody, setAnnBody] = React.useState('');
  const [annCategory, setAnnCategory] = React.useState<'general' | 'policy' | 'event' | 'holiday'>('general');
  const [annSaving, setAnnSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    setError('');
    try {
      const summary = await apiFetch<DashboardSummary>('/api/dashboard');
      setData(summary);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleCheckIn = async () => {
    setAttBusy(true);
    try {
      await apiFetch('/api/attendance/check-in', { method: 'POST', body: JSON.stringify({}) });
      showSuccess('Checked in successfully.');
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setAttBusy(false);
    }
  };

  const handleCheckOut = async () => {
    setAttBusy(true);
    try {
      await apiFetch('/api/attendance/check-out', { method: 'POST' });
      showSuccess('Checked out successfully.');
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setAttBusy(false);
    }
  };

  const openNewAnnouncement = () => {
    setEditingAnn(null);
    setAnnTitle('');
    setAnnBody('');
    setAnnCategory('general');
    setAnnOpen(true);
  };

  const openEditAnnouncement = (ann: Announcement) => {
    setEditingAnn(ann);
    setAnnTitle(ann.title);
    setAnnBody(ann.body);
    setAnnCategory(ann.category);
    setAnnOpen(true);
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnnSaving(true);
    try {
      if (editingAnn) {
        await apiFetch<{ announcement: Announcement }>(`/api/announcements/${editingAnn.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ title: annTitle, body: annBody, category: annCategory }),
        });
        showSuccess('Announcement updated.');
      } else {
        await apiFetch<{ announcement: Announcement }>('/api/announcements', {
          method: 'POST',
          body: JSON.stringify({ title: annTitle, body: annBody, category: annCategory }),
        });
        showSuccess('Announcement published.');
      }
      setAnnOpen(false);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setAnnSaving(false);
    }
  };

  const handleDeleteAnnouncement = async (ann: Announcement) => {
    setAnnDeleting(true);
    try {
      await apiFetch(`/api/announcements/${ann.id}`, { method: 'DELETE' });
      showSuccess('Announcement removed.');
      setConfirmDeleteAnn(null);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setAnnDeleting(false);
    }
  };

  const todayAtt = data?.my_today_attendance ?? null;
  const recentLeaves = data?.my_recent_leaves ?? [];
  const leaveBalances = data?.my_leave_balances ?? [];
  const departmentOverview = data?.department_overview ?? [];
  const maxDeptCount = departmentOverview.reduce((max, item) => Math.max(max, item.count), 1);
  const recruitmentSummary = data?.recruitment_summary;
  const salaryOverview = data?.salary_overview;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#100B13] dark:text-white">
            Welcome back, {employee?.full_name.split(' ')[0]}
          </h1>
          <p className="text-sm text-[#29101F]/65 dark:text-[#F2C9D8]/65 mt-1">
            {company?.name} · {company?.timezone}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {!todayAtt?.check_in ? (
            <Button onClick={() => void handleCheckIn()} disabled={attBusy}>
              <LogIn className="h-4 w-4" />
              {attBusy ? 'Checking in...' : 'Check in'}
            </Button>
          ) : !todayAtt.check_out ? (
            <Button variant="cerulean" onClick={() => void handleCheckOut()} disabled={attBusy}>
              <LogOut className="h-4 w-4" />
              {attBusy ? 'Checking out...' : 'Check out'}
            </Button>
          ) : (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 px-3 py-2 rounded-lg border border-emerald-600/20 bg-emerald-500/8">
              Checked out · {formatDuration(todayAtt.work_minutes)}
            </span>
          )}

          {isHrOrOwner && !company?.setup_completed && (
            <Button variant="outline" onClick={() => onNavigate('setup')}>
              Complete setup
            </Button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {/* Role-specific KPI / Summary Strip */}
      {isHrOrOwner ? (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[
            { label: 'Total employees', value: data?.total_employees ?? 0, hint: '' },
            {
              label: 'Present today',
              value: data?.present_today ?? 0,
              hint: data?.late_today && data.late_today > 0 ? `${data.late_today} late` : '',
            },
            { label: 'Absent today', value: data?.absent_today ?? 0, hint: '' },
            { label: 'On leave', value: data?.on_leave_today ?? 0, hint: '' },
            { label: 'Pending leave', value: data?.pending_leave_requests ?? 0, hint: '' },
          ].map((item) => (
            <Card key={item.label} className="p-5 brand-card-accent">
              <div className="text-xs text-[#29101F]/65 dark:text-[#F2C9D8]/65">{item.label}</div>
              <div className="flex items-baseline gap-2 mt-2">
                <div className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#100B13] dark:text-white">
                  {loading ? '—' : item.value}
                </div>
                {!loading && item.hint && (
                  <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    {item.hint}
                  </span>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {leaveBalances.slice(0, 2).map((b) => {
            const left = Math.max(0, Number(b.allocated_days) - Number(b.used_days));
            return (
              <Card key={b.id} className="p-5">
                <div className="text-xs text-[#29101F]/65 dark:text-[#F2C9D8]/65">
                  {b.leave_type_name} balance
                </div>
                <div className="font-mono tabular-nums text-2xl font-semibold text-[#100B13] dark:text-white mt-2">
                  {left}{' '}
                  <span className="text-xs font-normal text-[#29101F]/55 dark:text-[#F2C9D8]/55">
                    / {b.allocated_days} days left
                  </span>
                </div>
              </Card>
            );
          })}
          <Card className="p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ReceiptIndianRupee className="h-4 w-4 text-[#007BA7] dark:text-[#5cc2e6]" />
              <span className="text-xs font-medium text-[#29101F]/70 dark:text-[#F2C9D8]/70">
                Salary slips
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('salaries')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold brand-accent-text hover:underline w-fit cursor-pointer"
            >
              View &amp; download PDF
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </Card>
        </div>
      )}

      {/* Personal Attendance Bar */}
      <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-[#F2C9D8]/40 dark:bg-[#29101F] flex items-center justify-center text-[#29101F] dark:text-[#F2C9D8]">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-medium text-[#100B13] dark:text-white">
              Your attendance today
            </div>
            <div className="text-xs text-[#29101F]/65 dark:text-[#F2C9D8]/65 mt-0.5 font-mono tabular-nums">
              {todayAtt?.check_in
                ? `In ${formatTime(todayAtt.check_in, company?.timezone)} · Out ${formatTime(todayAtt.check_out, company?.timezone)}`
                : 'Not checked in yet today'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-4 text-xs">
          {todayAtt ? (
            <StatusText status={todayAtt.status} />
          ) : (
            <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55">No entry</span>
          )}
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline whitespace-nowrap cursor-pointer"
          >
            View attendance
          </button>
        </div>
      </Card>

      {/* Owner / HR Workforce Reports Row */}
      {isHrOrOwner && !loading && (
        <div className={`grid grid-cols-1 gap-4 ${isOwner ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
          <Card className="p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <div className="text-sm font-semibold text-[#100B13] dark:text-white">Department overview</div>
                <div className="text-[11px] text-[#29101F]/60 dark:text-[#F2C9D8]/60">Active headcount distribution</div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('employees')}
                className="text-xs font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline whitespace-nowrap cursor-pointer"
              >
                Directory
              </button>
            </div>
            {departmentOverview.length === 0 ? (
              <p className="text-xs text-[#29101F]/55 dark:text-[#F2C9D8]/55 py-2">
                No department headcount yet. Add departments in Company Setup or assign employees.
              </p>
            ) : (
              <div className="space-y-2.5">
                {departmentOverview.slice(0, 5).map((dept) => {
                  const widthPct = Math.max(6, Math.round((dept.count / maxDeptCount) * 100));
                  return (
                    <div key={dept.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-3">
                        <span className="text-[#100B13] dark:text-white truncate">{dept.name}</span>
                        <span className="font-mono tabular-nums text-[#29101F]/70 dark:text-[#F2C9D8]/70 shrink-0">
                          {dept.count}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#F6F1F3] dark:bg-[#29101F] overflow-hidden">
                        <div
                          className="h-full rounded-full brand-accent-bar transition-all duration-300"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-[#100B13] dark:text-white">Recruitment summary</div>
                <div className="text-[11px] text-[#29101F]/60 dark:text-[#F2C9D8]/60">Active hiring pipeline</div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('recruitment')}
                className="text-xs font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline whitespace-nowrap cursor-pointer"
              >
                Open module
              </button>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-[11px] text-[#29101F]/60 dark:text-[#F2C9D8]/60">Open positions</div>
                <div className="font-mono tabular-nums text-2xl font-semibold text-[#100B13] dark:text-white mt-1">
                  {recruitmentSummary?.open_jobs ?? 0}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#29101F]/60 dark:text-[#F2C9D8]/60">Candidates</div>
                <div className="font-mono tabular-nums text-2xl font-semibold text-[#100B13] dark:text-white mt-1">
                  {recruitmentSummary?.total_candidates ?? 0}
                </div>
              </div>
            </div>
          </Card>

          {isOwner && (
            <Card className="p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-[#100B13] dark:text-white">Salary overview</div>
                  <div className="text-[11px] text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                    {salaryOverview?.latest_period ? `Latest period: ${salaryOverview.latest_period}` : 'No payroll periods recorded yet'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('salaries')}
                  className="text-xs font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Payroll
                </button>
              </div>
              <div>
                <div className="text-[11px] text-[#29101F]/60 dark:text-[#F2C9D8]/60">Net payroll total</div>
                <div className="font-mono tabular-nums text-2xl font-semibold text-[#100B13] dark:text-white mt-1">
                  {salaryOverview && salaryOverview.records_count > 0
                    ? formatINR(salaryOverview.total_net_payroll)
                    : '—'}
                </div>
                {salaryOverview && salaryOverview.records_count > 0 && (
                  <div className="text-[11px] text-[#29101F]/55 dark:text-[#F2C9D8]/55 mt-1">
                    {salaryOverview.records_count} {salaryOverview.records_count === 1 ? 'record' : 'records'} in latest period
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Recent announcements</CardTitle>
              <CardDescription>Updates shared across your company workspace</CardDescription>
            </div>
            {isHrOrOwner && (
              <Button size="sm" variant="outline" onClick={openNewAnnouncement}>
                <Plus className="h-3.5 w-3.5" />
                Post
              </Button>
            )}
          </CardHeader>
          <CardContent className="pt-0">
            {loading ? (
              <p className="text-xs text-[#29101F]/55 dark:text-[#F2C9D8]/55 py-6">Loading announcements...</p>
            ) : !data || data.recent_announcements.length === 0 ? (
              <EmptyState
                icon={<Megaphone className="h-5 w-5" />}
                title="No announcements yet"
                description="Share company updates, policy reminders, or event dates with your team."
                action={
                  isHrOrOwner ? (
                    <Button size="sm" onClick={openNewAnnouncement}>
                      Post first announcement
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                {data.recent_announcements.map((ann) => {
                  const items: ActionMenuItem[] = [
                    {
                      id: 'view',
                      label: 'View announcement',
                      icon: Eye,
                      onSelect: () => setViewingAnn(ann),
                    },
                  ];
                  if (isHrOrOwner) {
                    items.push(
                      {
                        id: 'edit',
                        label: 'Edit announcement',
                        icon: Pencil,
                        onSelect: () => openEditAnnouncement(ann),
                      },
                      {
                        id: 'delete',
                        label: 'Delete',
                        icon: Trash2,
                        variant: 'danger',
                        dividerBefore: true,
                        onSelect: () => setConfirmDeleteAnn(ann),
                      }
                    );
                  }
                  return (
                    <div key={ann.id} className="py-4 first:pt-1 last:pb-1 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="font-medium text-sm text-[#100B13] dark:text-white">{ann.title}</div>
                        <p className="text-xs text-[#29101F]/70 dark:text-[#F2C9D8]/70 mt-1 leading-relaxed whitespace-pre-line line-clamp-3">
                          {ann.body}
                        </p>
                        <div className="text-[11px] text-[#29101F]/50 dark:text-[#F2C9D8]/50 mt-2">
                          {ann.category.charAt(0).toUpperCase() + ann.category.slice(1)} · {formatDate(ann.created_at)}
                          {ann.author_name ? ` · ${ann.author_name}` : ''}
                        </div>
                      </div>
                      <div className="shrink-0">
                        <ActionMenu size="sm" items={items} label={`Actions for ${ann.title}`} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {isHrOrOwner ? (
          <Card className="lg:col-span-5">
            <CardHeader>
              <div>
                <CardTitle>Upcoming holidays</CardTitle>
                <CardDescription>Observed company and public holidays</CardDescription>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('setup')}
                className="text-xs font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline whitespace-nowrap cursor-pointer"
              >
                Manage
              </button>
            </CardHeader>
            <CardContent className="pt-0">
              {loading ? (
                <p className="text-xs text-[#29101F]/55 dark:text-[#F2C9D8]/55 py-6">Loading holidays...</p>
              ) : !data || data.upcoming_holidays.length === 0 ? (
                <EmptyState
                  icon={<CalendarDays className="h-5 w-5" />}
                  title="No upcoming holidays"
                  description="Add your company holiday calendar in Company Setup so everyone stays aligned."
                />
              ) : (
                <div className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                  {data.upcoming_holidays.map((h) => (
                    <div key={h.id} className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#100B13] dark:text-white truncate">{h.name}</div>
                        <div className="text-[11px] text-[#29101F]/55 dark:text-[#F2C9D8]/55 capitalize">
                          {h.holiday_type} holiday
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs text-[#29101F]/80 dark:text-[#F2C9D8]/85 whitespace-nowrap">
                        {formatDate(h.holiday_date)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card className="lg:col-span-5">
            <CardHeader>
              <div>
                <CardTitle>Recent leave requests</CardTitle>
                <CardDescription>Your latest submitted leave applications</CardDescription>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('leaves')}
                className="text-xs font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline whitespace-nowrap cursor-pointer"
              >
                Apply
              </button>
            </CardHeader>
            <CardContent className="pt-0">
              {loading ? (
                <p className="text-xs text-[#29101F]/55 dark:text-[#F2C9D8]/55 py-6">Loading requests...</p>
              ) : recentLeaves.length === 0 ? (
                <EmptyState
                  icon={<CalendarDays className="h-5 w-5" />}
                  title="No leave requests found."
                  description="Your submitted leave requests and approval status will appear here."
                />
              ) : (
                <div className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                  {recentLeaves.map((req) => (
                    <div key={req.id} className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#100B13] dark:text-white truncate">
                          {req.leave_type_name} · {req.total_days} {Number(req.total_days) === 1 ? 'day' : 'days'}
                        </div>
                        <div className="text-[11px] font-mono text-[#29101F]/55 dark:text-[#F2C9D8]/55">
                          {formatDate(req.start_date)} – {formatDate(req.end_date)}
                        </div>
                      </div>
                      <StatusText status={req.status} />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Create / Edit Announcement Dialog */}
      <Dialog
        open={annOpen}
        onClose={() => setAnnOpen(false)}
        title={editingAnn ? 'Edit announcement' : 'Post company announcement'}
        description="Published announcements are immediately visible to all employees in your company."
      >
        <form onSubmit={handleSaveAnnouncement} className="space-y-4">
          <div>
            <Label htmlFor="ann-title">Title</Label>
            <Input
              id="ann-title"
              required
              placeholder="e.g. Diwali Office Schedule"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="ann-category">Category</Label>
            <Select
              id="ann-category"
              value={annCategory}
              onChange={(e) => setAnnCategory(e.target.value as 'general' | 'policy' | 'event' | 'holiday')}
            >
              <option value="general">General</option>
              <option value="policy">Policy</option>
              <option value="event">Event</option>
              <option value="holiday">Holiday</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="ann-body">Message</Label>
            <Textarea
              id="ann-body"
              required
              placeholder="Write your update clearly for your team..."
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAnnOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={annSaving}>
              {annSaving ? 'Saving...' : editingAnn ? 'Save changes' : 'Publish announcement'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* View Announcement Dialog */}
      <Dialog
        open={Boolean(viewingAnn)}
        onClose={() => setViewingAnn(null)}
        title={viewingAnn?.title || 'Announcement'}
        description={
          viewingAnn
            ? `${viewingAnn.category.charAt(0).toUpperCase() + viewingAnn.category.slice(1)} · ${formatDate(viewingAnn.created_at)}${viewingAnn.author_name ? ` · ${viewingAnn.author_name}` : ''}`
            : undefined
        }
      >
        {viewingAnn && (
          <p className="text-sm text-[#29101F]/80 dark:text-[#F2C9D8]/85 leading-relaxed whitespace-pre-line">
            {viewingAnn.body}
          </p>
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDeleteAnn)}
        onClose={() => setConfirmDeleteAnn(null)}
        onConfirm={() => confirmDeleteAnn && void handleDeleteAnnouncement(confirmDeleteAnn)}
        title="Delete announcement?"
        description="This removes the announcement from your company dashboard immediately."
        recordName={confirmDeleteAnn?.title}
        consequences={['This action is recorded in the workspace audit log.']}
        confirmLabel="Delete"
        busy={annDeleting}
      />
    </div>
  );
}
