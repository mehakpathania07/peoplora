import * as React from 'react';
import { CalendarDays, Plus, Check, X, Eye, Pencil, Ban } from 'lucide-react';
import type { LeaveBalance, LeaveRequest, LeaveType } from '../types/index.ts';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiFetch } from '../lib/api.ts';
import { formatDate, getErrorMessage, todayIsoDate } from '../lib/utils.ts';
import { ActionMenu, type ActionMenuItem } from '../components/ui/action-menu.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card } from '../components/ui/card.tsx';
import { ConfirmDialog } from '../components/ui/confirm-dialog.tsx';
import { Dialog } from '../components/ui/dialog.tsx';
import { Input, Label, Select, Textarea } from '../components/ui/input.tsx';
import { EmptyState, ErrorBanner, StatusText, TableSkeleton } from '../components/ui/feedback.tsx';
import { useToast } from '../components/ui/toast.tsx';

export function LeavesPage() {
  const { role, employee } = useAuth();
  const { showSuccess, showError } = useToast();
  const isHrOrOwner = role === 'company_owner' || role === 'hr_admin';

  const [leaveTypes, setLeaveTypes] = React.useState<LeaveType[]>([]);
  const [balances, setBalances] = React.useState<LeaveBalance[]>([]);
  const [requests, setRequests] = React.useState<LeaveRequest[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const [filter, setFilter] = React.useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [applyOpen, setApplyOpen] = React.useState(false);
  const [leaveTypeId, setLeaveTypeId] = React.useState('');
  const [startDate, setStartDate] = React.useState(todayIsoDate());
  const [endDate, setEndDate] = React.useState(todayIsoDate());
  const [reason, setReason] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState('');

  const [viewingReq, setViewingReq] = React.useState<LeaveRequest | null>(null);
  const [editingReq, setEditingReq] = React.useState<LeaveRequest | null>(null);
  const [cancelTarget, setCancelTarget] = React.useState<LeaveRequest | null>(null);
  const [cancelBusy, setCancelBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    setError('');
    try {
      const res = await apiFetch<{
        leave_types: LeaveType[];
        balances: LeaveBalance[];
        requests: LeaveRequest[];
      }>('/api/leaves');
      setLeaveTypes(res.leave_types || []);
      setBalances(res.balances || []);
      setRequests(res.requests || []);
      if (!leaveTypeId && res.leave_types && res.leave_types.length > 0) {
        setLeaveTypeId(res.leave_types[0].id);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [leaveTypeId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const estimatedDays = React.useMemo(() => {
    const s = new Date(`${startDate}T00:00:00Z`);
    const e = new Date(`${endDate}T00:00:00Z`);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 0;
    return Math.floor((e.getTime() - s.getTime()) / 86_400_000) + 1;
  }, [startDate, endDate]);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (estimatedDays <= 0) {
      setFormError('End date must be on or after the start date.');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/api/leaves/apply', {
        method: 'POST',
        body: JSON.stringify({
          leave_type_id: leaveTypeId,
          start_date: startDate,
          end_date: endDate,
          reason,
        }),
      });
      showSuccess('Leave request submitted.');
      setApplyOpen(false);
      setReason('');
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReview = async (id: string, status: 'approved' | 'rejected') => {
    try {
      await apiFetch(`/api/leaves/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showSuccess(`Leave request ${status}.`);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    }
  };

  const openApply = () => {
    setEditingReq(null);
    setFormError('');
    setStartDate(todayIsoDate());
    setEndDate(todayIsoDate());
    setReason('');
    setApplyOpen(true);
  };

  const openEdit = (req: LeaveRequest) => {
    setEditingReq(req);
    setFormError('');
    setLeaveTypeId(req.leave_type_id);
    setStartDate(req.start_date);
    setEndDate(req.end_date);
    setReason(req.reason);
    setApplyOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReq) return;
    setFormError('');
    if (estimatedDays <= 0) {
      setFormError('End date must be on or after the start date.');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/leaves/${editingReq.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          leave_type_id: leaveTypeId,
          start_date: startDate,
          end_date: endDate,
          reason,
        }),
      });
      showSuccess('Leave request updated.');
      setApplyOpen(false);
      setEditingReq(null);
      setReason('');
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (req: LeaveRequest) => {
    setCancelBusy(true);
    try {
      await apiFetch(`/api/leaves/${req.id}/cancel`, { method: 'PATCH', body: JSON.stringify({}) });
      showSuccess('Leave request cancelled.');
      setCancelTarget(null);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setCancelBusy(false);
    }
  };

  const filteredRequests = filter === 'all' ? requests : requests.filter((r) => r.status === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#100B13] dark:text-white">
            Leave Management
          </h1>
          <p className="text-sm text-[#29101F]/65 dark:text-[#F2C9D8]/65 mt-0.5">
            {isHrOrOwner
              ? 'Review team leave requests and manage your own leave balances.'
              : 'View your leave balances, apply for time off, and track approvals.'}
          </p>
        </div>

        <Button onClick={openApply} disabled={leaveTypes.length === 0}>
          <Plus className="h-4 w-4" />
          Apply for leave
        </Button>
      </div>

      {error && <ErrorBanner message={error} />}

      {/* Leave Balances Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {balances.length === 0 && !loading ? (
          <Card className="p-5 sm:col-span-3 text-xs text-[#29101F]/65 dark:text-[#F2C9D8]/65">
            No leave types configured yet for this workspace.
          </Card>
        ) : (
          balances.map((b) => {
            const remaining = Math.max(0, Number(b.allocated_days) - Number(b.used_days));
            return (
              <Card key={b.id} className="p-5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-[#29101F]/70 dark:text-[#F2C9D8]/70">
                    {b.leave_type_name}
                  </span>
                  <span className="font-mono text-[11px] text-[#29101F]/50 dark:text-[#F2C9D8]/50">
                    {b.leave_type_code}
                  </span>
                </div>
                <div className="mt-2 font-mono tabular-nums text-2xl font-semibold text-[#100B13] dark:text-white">
                  {remaining}{' '}
                  <span className="text-xs font-normal text-[#29101F]/55 dark:text-[#F2C9D8]/55">
                    of {b.allocated_days} days left
                  </span>
                </div>
                <div className="mt-2.5 h-1.5 rounded-full bg-[#F6F1F3] dark:bg-[#29101F] overflow-hidden">
                  <div
                    className="h-full rounded-full brand-accent-bar transition-all duration-300"
                    style={{
                      width: `${
                        Number(b.allocated_days) > 0
                          ? Math.min(100, Math.round((remaining / Number(b.allocated_days)) * 100))
                          : 0
                      }%`,
                    }}
                  />
                </div>
                <div className="mt-1.5 text-[11px] font-mono text-[#29101F]/55 dark:text-[#F2C9D8]/55">
                  Used: {b.used_days} days
                </div>
              </Card>
            );
          })
        )}
      </div>

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-white/70 dark:bg-[#29101F]/70 border border-[#29101F]/10 dark:border-[#F2C9D8]/12 w-fit">
        {(['all', 'pending', 'approved', 'rejected'] as const).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilter(status)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
              filter === status
                ? 'brand-pill-active'
                : 'text-[#29101F]/70 dark:text-[#F2C9D8]/70 hover:text-[#100B13] dark:hover:text-white'
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      {/* Requests Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <TableSkeleton rows={4} columns={6} />
        ) : filteredRequests.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="h-5 w-5" />}
            title="No leave requests yet"
            description="Submitted leave requests and approval history will appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12 text-[11px] font-semibold text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                  {isHrOrOwner && <th className="py-3 px-5">Employee</th>}
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Dates</th>
                  <th className="py-3 px-4 text-right">Days</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                {filteredRequests.map((req) => (
                  <tr key={req.id} className="hover:bg-[#F2C9D8]/15 dark:hover:bg-white/[0.03]">
                    {isHrOrOwner && (
                      <td className="py-3 px-5">
                        <div className="font-medium text-xs text-[#100B13] dark:text-white">{req.employee_name}</div>
                        <div className="text-[11px] font-mono text-[#29101F]/55 dark:text-[#F2C9D8]/55">
                          {req.employee_code}
                        </div>
                      </td>
                    )}
                    <td className="py-3 px-4 text-xs whitespace-nowrap">{req.leave_type_name}</td>
                    <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                      {formatDate(req.start_date)} – {formatDate(req.end_date)}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">{req.total_days}</td>
                    <td className="py-3 px-4 text-xs text-[#29101F]/75 dark:text-[#F2C9D8]/75 max-w-xs truncate">
                      {req.reason}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={req.status} />
                    </td>
                    <td className="py-3 px-5 text-right">
                      {(() => {
                        const items: ActionMenuItem[] = [
                          {
                            id: 'view',
                            label: 'View details',
                            icon: Eye,
                            onSelect: () => setViewingReq(req),
                          },
                        ];
                        if (req.status === 'pending' && req.employee_id === employee?.id) {
                          items.push({
                            id: 'edit',
                            label: 'Edit request',
                            icon: Pencil,
                            onSelect: () => openEdit(req),
                          });
                        }
                        if (isHrOrOwner && req.status === 'pending' && req.employee_id !== employee?.id) {
                          items.push(
                            {
                              id: 'approve',
                              label: 'Approve',
                              icon: Check,
                              variant: 'accent',
                              dividerBefore: true,
                              onSelect: () => void handleReview(req.id, 'approved'),
                            },
                            {
                              id: 'reject',
                              label: 'Reject',
                              icon: X,
                              variant: 'danger',
                              onSelect: () => void handleReview(req.id, 'rejected'),
                            }
                          );
                        }
                        if (req.status === 'pending' && (req.employee_id === employee?.id || isHrOrOwner)) {
                          items.push({
                            id: 'cancel',
                            label: 'Cancel request',
                            icon: Ban,
                            variant: 'warning',
                            dividerBefore: req.employee_id === employee?.id,
                            onSelect: () => setCancelTarget(req),
                          });
                        }
                        return <ActionMenu items={items} label="Leave request actions" />;
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Dialog
        open={applyOpen}
        onClose={() => {
          setApplyOpen(false);
          setEditingReq(null);
        }}
        title={editingReq ? 'Edit pending leave request' : 'Apply for leave'}
        description={
          editingReq
            ? 'Pending requests can be updated before HR reviews them.'
            : 'Your request will be sent to HR/Admin for single-step approval.'
        }
      >
        <form onSubmit={editingReq ? handleSaveEdit : handleApply} className="space-y-4">
          {formError && <ErrorBanner message={formError} />}
          <div>
            <Label htmlFor="lv-type">Leave type</Label>
            <Select id="lv-type" required value={leaveTypeId} onChange={(e) => setLeaveTypeId(e.target.value)}>
              {leaveTypes.map((lt) => (
                <option key={lt.id} value={lt.id}>
                  {lt.name} ({lt.code})
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="lv-start">Start date</Label>
              <Input id="lv-start" type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="lv-end">End date</Label>
              <Input id="lv-end" type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>
          <div className="text-xs font-mono text-[#007BA7] dark:text-[#5cc2e6]">
            Total duration: {estimatedDays} {estimatedDays === 1 ? 'day' : 'days'}
          </div>
          <div>
            <Label htmlFor="lv-reason">Reason</Label>
            <Textarea
              id="lv-reason"
              required
              minLength={3}
              placeholder="Briefly state the reason for your leave"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => { setApplyOpen(false); setEditingReq(null); }}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : editingReq ? 'Save changes' : 'Submit request'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* View Leave Details Dialog */}
      <Dialog
        open={Boolean(viewingReq)}
        onClose={() => setViewingReq(null)}
        size="sm"
        title="Leave request details"
        description={viewingReq ? `${viewingReq.leave_type_name} · ${viewingReq.total_days} ${Number(viewingReq.total_days) === 1 ? 'day' : 'days'}` : undefined}
      >
        {viewingReq && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              {viewingReq.employee_name && (
                <div className="col-span-2">
                  <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Employee</span>
                  <span className="font-medium">{viewingReq.employee_name} ({viewingReq.employee_code})</span>
                </div>
              )}
              <div>
                <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Dates</span>
                <span className="font-mono font-medium">{formatDate(viewingReq.start_date)} – {formatDate(viewingReq.end_date)}</span>
              </div>
              <div>
                <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Status</span>
                <StatusText status={viewingReq.status} />
              </div>
              {viewingReq.reviewer_name && (
                <div>
                  <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Reviewed by</span>
                  <span className="font-medium">{viewingReq.reviewer_name}</span>
                </div>
              )}
            </div>
            <div className="pt-2 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12">
              <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block mb-1">Reason</span>
              <p className="leading-relaxed whitespace-pre-line">{viewingReq.reason}</p>
            </div>
            {viewingReq.review_note && (
              <div className="pt-2 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12">
                <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block mb-1">Review note</span>
                <p className="leading-relaxed whitespace-pre-line">{viewingReq.review_note}</p>
              </div>
            )}
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => cancelTarget && void handleCancel(cancelTarget)}
        title="Cancel pending leave request?"
        description="The request will be marked as cancelled and preserved in leave history for audit purposes."
        recordName={cancelTarget ? `${cancelTarget.leave_type_name} (${formatDate(cancelTarget.start_date)} – ${formatDate(cancelTarget.end_date)})` : undefined}
        consequences={[
          'Historical leave logs are preserved (not hard-deleted).',
          ...(cancelTarget && cancelTarget.employee_id !== employee?.id
            ? ['The employee will receive a notification about this cancellation.']
            : []),
        ]}
        confirmLabel="Cancel request"
        destructive={false}
        busy={cancelBusy}
      />
    </div>
  );
}
