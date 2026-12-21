import * as React from 'react';
import { Plus, Search, Users, Eye, Pencil, UserCheck, UserX, Mail, Ban, Copy, Check, MessageCircle, Archive } from 'lucide-react';
import type {
  AttendanceRecord,
  Department,
  Designation,
  Employee,
  EmploymentType,
  InvitationStatus,
  LeaveBalance,
  LeaveRequest,
  Location,
  SalaryRecord,
  Shift,
  UserRole,
} from '../types/index.ts';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiFetch } from '../lib/api.ts';
import { buildWhatsAppInviteShareUrl, hasValidInviteTokenInUrl } from '../lib/inviteShare.ts';
import {
  employmentTypeLabel,
  formatDate,
  formatDuration,
  formatINR,
  formatMonthYear,
  formatTime,
  getErrorMessage,
  roleLabel,
  todayIsoDate,
} from '../lib/utils.ts';
import { ActionMenu, type ActionMenuItem } from '../components/ui/action-menu.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card } from '../components/ui/card.tsx';
import { ConfirmDialog } from '../components/ui/confirm-dialog.tsx';
import { Dialog } from '../components/ui/dialog.tsx';
import { Input, Label, Select, Textarea } from '../components/ui/input.tsx';
import { EmptyState, ErrorBanner, StatusText, TableSkeleton } from '../components/ui/feedback.tsx';
import { useToast } from '../components/ui/toast.tsx';

interface EmployeeDetailsPayload {
  employee: Employee;
  restricted: boolean;
  attendance: AttendanceRecord[];
  leave_requests: LeaveRequest[];
  leave_balances: LeaveBalance[];
  salary_records: SalaryRecord[];
  invitation: { id: string | null; status: InvitationStatus; expires_at: string | null } | null;
}

interface WorkspaceCatalog {
  departments: Department[];
  designations: Designation[];
  locations: Location[];
  shifts: Shift[];
}

interface IssuedInviteDialogState {
  employeeName: string;
  employeeCode: string;
  role: UserRole;
  inviteUrl: string | null;
  expiresAt?: string;
}

function InviteStatusText({ status }: { status?: InvitationStatus | null }) {
  if (!status) {
    return <span className="text-xs text-[#29101F]/45 dark:text-[#F2C9D8]/45">Not invited</span>;
  }
  const colorMap: Record<InvitationStatus, string> = {
    pending: 'text-amber-700 dark:text-amber-300',
    awaiting_verification: 'text-[#007BA7] dark:text-[#5cc2e6]',
    accepted: 'text-emerald-700 dark:text-emerald-300',
    expired: 'text-rose-700 dark:text-rose-300',
    revoked: 'text-[#29101F]/50 dark:text-[#F2C9D8]/50',
  };
  const labelMap: Record<InvitationStatus, string> = {
    pending: 'Pending',
    awaiting_verification: 'Awaiting verification',
    accepted: 'Accepted',
    expired: 'Expired',
    revoked: 'Revoked',
  };
  return <span className={`text-xs font-medium whitespace-nowrap ${colorMap[status]}`}>{labelMap[status]}</span>;
}

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'E';
}

function EmployeeAvatar({ name, photoUrl, size = 'sm' }: { name: string; photoUrl?: string; size?: 'sm' | 'md' }) {
  const [imgFailed, setImgFailed] = React.useState(false);
  const sizeClass = size === 'md' ? 'h-11 w-11 text-sm' : 'h-8 w-8 text-[11px]';

  if (photoUrl && !imgFailed) {
    return (
      <img
        src={photoUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover shrink-0 border border-[#29101F]/12 dark:border-[#F2C9D8]/15`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} rounded-full shrink-0 bg-[#F2C9D8]/55 dark:bg-[#29101F] text-[#29101F] dark:text-[#F2C9D8] font-semibold inline-flex items-center justify-center border border-[#29101F]/10 dark:border-[#F2C9D8]/15`}
    >
      {getInitials(name)}
    </div>
  );
}

const emptyForm = {
  employee_code: '',
  full_name: '',
  email: '',
  phone: '',
  role: 'employee' as UserRole,
  department_id: '',
  designation_id: '',
  location_id: '',
  shift_id: '',
  manager_id: '',
  joining_date: todayIsoDate(),
  employment_type: 'full_time' as EmploymentType,
  address: '',
  emergency_contact: '',
  send_invite: false,
};

export function EmployeesPage() {
  const { role: myRole, employee: me, company, inviteEnabled } = useAuth();
  const { showSuccess, showError } = useToast();
  const isHrOrOwner = myRole === 'company_owner' || myRole === 'hr_admin';
  const isOwner = myRole === 'company_owner';

  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [catalog, setCatalog] = React.useState<WorkspaceCatalog>({
    departments: [],
    designations: [],
    locations: [],
    shifts: [],
  });
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const [search, setSearch] = React.useState('');
  const [departmentFilter, setDepartmentFilter] = React.useState('all');
  const [statusFilter, setStatusFilter] = React.useState<'all' | 'active' | 'inactive'>('all');
  const [sortBy, setSortBy] = React.useState<'created_at' | 'full_name' | 'employee_code' | 'joining_date'>('created_at');

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Employee | null>(null);
  const [viewing, setViewing] = React.useState<Employee | null>(null);
  const [detailTab, setDetailTab] = React.useState<'profile' | 'attendance' | 'leaves' | 'payroll'>('profile');
  const [detailsLoading, setDetailsLoading] = React.useState(false);
  const [detailsError, setDetailsError] = React.useState('');
  const [detailsData, setDetailsData] = React.useState<EmployeeDetailsPayload | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = React.useState<Employee | null>(null);
  const [confirmArchive, setConfirmArchive] = React.useState<Employee | null>(null);
  const [archiveReason, setArchiveReason] = React.useState('');
  const [statusBusy, setStatusBusy] = React.useState(false);
  const [form, setForm] = React.useState(emptyForm);
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState('');
  const [inviteBusyId, setInviteBusyId] = React.useState<string | null>(null);
  const [issuedInvite, setIssuedInvite] = React.useState<IssuedInviteDialogState | null>(null);
  const [copiedInviteUrl, setCopiedInviteUrl] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setError('');
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (departmentFilter !== 'all') params.set('department_id', departmentFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (sortBy !== 'created_at') params.set('sort', sortBy);

      const [empRes, wsRes] = await Promise.all([
        apiFetch<{ employees: Employee[] }>(`/api/employees?${params.toString()}`),
        apiFetch<WorkspaceCatalog>('/api/workspace'),
      ]);
      setEmployees(empRes.employees || []);
      setCatalog({
        departments: wsRes.departments || [],
        designations: wsRes.designations || [],
        locations: wsRes.locations || [],
        shifts: wsRes.shifts || [],
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, departmentFilter, statusFilter, sortBy]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const openAdd = () => {
    setEditing(null);
    setFormError('');
    setForm({
      ...emptyForm,
      joining_date: todayIsoDate(),
      send_invite: inviteEnabled,
    });
    setFormOpen(true);
  };

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setFormError('');
    setForm({
      employee_code: emp.employee_code,
      full_name: emp.full_name,
      email: emp.email || '',
      phone: emp.phone || '',
      role: emp.role,
      department_id: emp.department_id || '',
      designation_id: emp.designation_id || '',
      location_id: emp.location_id || '',
      shift_id: emp.shift_id || '',
      manager_id: emp.manager_id || '',
      joining_date: emp.joining_date,
      employment_type: emp.employment_type,
      address: emp.address || '',
      emergency_contact: emp.emergency_contact || '',
      send_invite: false,
    });
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const payload =
        !isHrOrOwner && editing?.id === me?.id
          ? {
              phone: form.phone,
              address: form.address,
              emergency_contact: form.emergency_contact,
            }
          : editing
          ? {
              employee_code: form.employee_code,
              full_name: form.full_name,
              phone: form.phone,
              role: form.role,
              department_id: form.department_id || null,
              designation_id: form.designation_id || null,
              location_id: form.location_id || null,
              shift_id: form.shift_id || null,
              manager_id: form.manager_id || null,
              joining_date: form.joining_date,
              employment_type: form.employment_type,
              address: form.address,
              emergency_contact: form.emergency_contact,
            }
          : {
              employee_code: form.employee_code,
              full_name: form.full_name,
              phone: form.phone,
              role: form.role,
              department_id: form.department_id || null,
              designation_id: form.designation_id || null,
              location_id: form.location_id || null,
              shift_id: form.shift_id || null,
              manager_id: form.manager_id || null,
              joining_date: form.joining_date,
              employment_type: form.employment_type,
              address: form.address,
              emergency_contact: form.emergency_contact,
              send_invite: form.send_invite,
            };

      if (editing) {
        await apiFetch(`/api/employees/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showSuccess('Employee details updated.');
      } else {
        const res = await apiFetch<{
          employee: Employee;
          invite_url?: string | null;
          invite_error?: string;
          invitation?: { expires_at?: string } | null;
        }>('/api/employees', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (form.send_invite) {
          if (res.invite_error) {
            showError(`Employee added, but invitation could not be created: ${res.invite_error}`);
          } else if (!hasValidInviteTokenInUrl(res.invite_url)) {
            showError('Employee added, but the generated invitation link is missing its security token. Please click Send Invite to regenerate.');
          } else {
            setCopiedInviteUrl(false);
            setIssuedInvite({
              employeeName: res.employee.full_name,
              employeeCode: res.employee.employee_code,
              role: res.employee.role,
              inviteUrl: res.invite_url.trim(),
              expiresAt: res.invitation?.expires_at,
            });
            showSuccess('Employee added and single-use invitation link created.');
          }
        } else {
          showSuccess('Employee added successfully.');
        }
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const executeStatusChange = async (emp: Employee) => {
    const nextStatus = emp.employment_status === 'active' ? 'inactive' : 'active';
    setStatusBusy(true);
    try {
      await apiFetch(`/api/employees/${emp.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ employment_status: nextStatus }),
      });
      showSuccess(`${emp.full_name} marked as ${nextStatus}.`);
      setConfirmDeactivate(null);
      await loadData();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setStatusBusy(false);
    }
  };

  const openViewDetails = async (emp: Employee) => {
    setViewing(emp);
    setDetailTab('profile');
    setDetailsData(null);
    setDetailsError('');
    setDetailsLoading(true);
    try {
      const res = await apiFetch<EmployeeDetailsPayload>(`/api/employees/${emp.id}/details`);
      setDetailsData(res);
    } catch (err) {
      setDetailsError(getErrorMessage(err));
    } finally {
      setDetailsLoading(false);
    }
  };

  const handleToggleStatus = (emp: Employee) => {
    if (emp.employment_status === 'active') {
      setConfirmDeactivate(emp);
      return;
    }
    void executeStatusChange(emp);
  };

  const executeArchive = async (emp: Employee) => {
    setStatusBusy(true);
    try {
      await apiFetch(`/api/employees/${emp.id}/archive`, {
        method: 'POST',
        body: JSON.stringify({ reason: archiveReason.trim() }),
      });
      showSuccess(`${emp.full_name} archived safely. Historical records were preserved.`);
      setConfirmArchive(null);
      setArchiveReason('');
      if (viewing?.id === emp.id) {
        setViewing(null);
      }
      await loadData();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setStatusBusy(false);
    }
  };

  const canArchiveEmployee = (emp: Employee) => {
    if (!isHrOrOwner || emp.id === me?.id) return false;
    if (emp.role === 'company_owner') return false; // Requires separate ownership transfer process
    if (emp.role === 'hr_admin' && !isOwner) return false;
    return true;
  };

  const handleSendInvite = async (emp: Employee) => {
    setInviteBusyId(emp.id);
    try {
      const res = await apiFetch<{
        invitation: { id: string; expires_at: string };
        invite_url: string | null;
      }>('/api/invitations', {
        method: 'POST',
        body: JSON.stringify({ employee_id: emp.id }),
      });
      if (!hasValidInviteTokenInUrl(res.invite_url)) {
        showError('Could not generate a complete invitation link with a security token. Please try again.');
        return;
      }
      setCopiedInviteUrl(false);
      setIssuedInvite({
        employeeName: emp.full_name,
        employeeCode: emp.employee_code,
        role: emp.role,
        inviteUrl: res.invite_url.trim(),
        expiresAt: res.invitation.expires_at,
      });
      showSuccess(`Single-use invitation link created for ${emp.full_name}.`);
      await loadData();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setInviteBusyId(null);
    }
  };

  const handleRevokeInvite = async (emp: Employee) => {
    if (!emp.pending_invitation_id) return;
    setInviteBusyId(emp.id);
    try {
      await apiFetch(`/api/invitations/${emp.pending_invitation_id}/revoke`, {
        method: 'POST',
      });
      showSuccess(`Revoked pending invitation for ${emp.full_name}.`);
      await loadData();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setInviteBusyId(null);
    }
  };

  const handleCopyInviteUrl = async () => {
    const url = issuedInvite?.inviteUrl?.trim();
    if (!hasValidInviteTokenInUrl(url)) {
      showError('Invitation link is missing its security token. Please regenerate the invitation.');
      return;
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setCopiedInviteUrl(true);
      showSuccess('Invitation link copied to clipboard.');
    } catch {
      try {
        const inputEl = document.getElementById('issued-invite-url') as HTMLInputElement | null;
        if (inputEl) {
          inputEl.focus();
          inputEl.select();
          const ok = document.execCommand('copy');
          if (ok) {
            setCopiedInviteUrl(true);
            showSuccess('Invitation link copied to clipboard.');
            return;
          }
        }
      } catch {
        // Fall through to manual guidance
      }
      showError('Could not copy automatically. Please select and copy the link manually.');
    }
  };

  const canManageInvite = (emp: Employee) => {
    if (!isHrOrOwner || emp.auth_user_id || emp.employment_status !== 'active') return false;
    if (emp.role === 'company_owner') return false;
    if (emp.role === 'hr_admin' && !isOwner) return false;
    return true;
  };

  const selfOnlyEdit = !isHrOrOwner && editing?.id === me?.id;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#100B13] dark:text-white">
            Employees
          </h1>
          <p className="text-sm text-[#29101F]/65 dark:text-[#F2C9D8]/65 mt-0.5">
            {isHrOrOwner
              ? 'Manage team directory, departments, designations, and employment status.'
              : 'View your company directory and update your permitted contact information.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {!isHrOrOwner && me && (
            <Button variant="outline" onClick={() => openEdit(me)}>
              <Pencil className="h-4 w-4" />
              Update my contact info
            </Button>
          )}
          {isHrOrOwner && (
            <Button onClick={openAdd}>
              <Plus className="h-4 w-4" />
              Add employee
            </Button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {/* Filter Bar */}
      <Card className="p-4 flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="h-4 w-4 text-[#29101F]/45 dark:text-[#F2C9D8]/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            placeholder="Search by name, email, or employee ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        <Select
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          className="md:w-48"
          aria-label="Filter by department"
        >
          <option value="all">All departments</option>
          {catalog.departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>

        <Select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'created_at' | 'full_name' | 'employee_code' | 'joining_date')}
          className="md:w-44"
          aria-label="Sort employees"
        >
          <option value="created_at">Sort: Newest</option>
          <option value="full_name">Sort: Name A–Z</option>
          <option value="employee_code">Sort: Employee ID</option>
          <option value="joining_date">Sort: Joining date</option>
        </Select>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F6F1F3] dark:bg-[#29101F]/80 shrink-0">
          {(['all', 'active', 'inactive'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === status
                  ? 'brand-filter-active'
                  : 'text-[#29101F]/65 dark:text-[#F2C9D8]/65 hover:text-[#100B13] dark:hover:text-white'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </Card>

      {/* Directory Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <TableSkeleton rows={5} columns={6} />
        ) : employees.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No employees added yet."
            description={
              search || departmentFilter !== 'all' || statusFilter !== 'all'
                ? 'No employee records matched your current filters.'
                : 'Add your first employee to begin tracking attendance, leave, and salary records.'
            }
            action={
              isHrOrOwner ? (
                <Button size="sm" onClick={openAdd}>
                  <Plus className="h-3.5 w-3.5" />
                  Add employee
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12 text-[11px] font-semibold text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                  <th className="py-3 px-5">Employee</th>
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Designation</th>
                  <th className="py-3 px-4">Role</th>
                  {isHrOrOwner && <th className="py-3 px-4">Invite</th>}
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                {employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-[#F2C9D8]/16 dark:hover:bg-white/[0.03] transition-colors">
                    <td className="py-3 px-5">
                      <div className="flex items-center gap-3 min-w-0">
                        <EmployeeAvatar name={emp.full_name} photoUrl={emp.photo_url} />
                        <div className="min-w-0">
                          <div className="font-medium text-[#100B13] dark:text-white truncate">{emp.full_name}</div>
                          <div className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60 truncate">
                            {emp.email || 'Email pending verification'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#29101F]/80 dark:text-[#F2C9D8]/80 whitespace-nowrap">
                      {emp.employee_code}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#29101F]/80 dark:text-[#F2C9D8]/80">
                      {emp.department_name || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#29101F]/80 dark:text-[#F2C9D8]/80">
                      {emp.designation_title || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#29101F]/75 dark:text-[#F2C9D8]/75 whitespace-nowrap">
                      {roleLabel(emp.role)}
                    </td>
                    {isHrOrOwner && (
                      <td className="py-3 px-4">
                        <InviteStatusText status={emp.auth_user_id ? 'accepted' : emp.invitation_status} />
                      </td>
                    )}
                    <td className="py-3 px-4">
                      <StatusText status={emp.employment_status} />
                    </td>
                    <td className="py-3 px-5 text-right">
                      {(() => {
                        const items: ActionMenuItem[] = [
                          {
                            id: 'view',
                            label: 'View details',
                            icon: Eye,
                            onSelect: () => void openViewDetails(emp),
                          },
                        ];
                        if (isHrOrOwner || emp.id === me?.id) {
                          items.push({
                            id: 'edit',
                            label: emp.id === me?.id && !isHrOrOwner ? 'Update contact info' : 'Edit employee',
                            icon: Pencil,
                            onSelect: () => openEdit(emp),
                          });
                        }
                        if (canManageInvite(emp) && inviteEnabled) {
                          items.push({
                            id: 'invite',
                            label:
                              emp.invitation_status === 'pending' ||
                              emp.invitation_status === 'awaiting_verification'
                                ? 'Regenerate invite link'
                                : 'Generate invite link',
                            icon: Mail,
                            variant: 'accent',
                            disabled: inviteBusyId === emp.id,
                            onSelect: () => void handleSendInvite(emp),
                            dividerBefore: true,
                          });
                        }
                        if (canManageInvite(emp) && emp.pending_invitation_id) {
                          items.push({
                            id: 'revoke',
                            label: 'Revoke invitation',
                            icon: Ban,
                            variant: 'warning',
                            disabled: inviteBusyId === emp.id,
                            onSelect: () => void handleRevokeInvite(emp),
                          });
                        }
                        if (isHrOrOwner && emp.id !== me?.id && (emp.role !== 'company_owner' || isOwner)) {
                          items.push({
                            id: 'toggle-status',
                            label: emp.employment_status === 'active' ? 'Deactivate account' : 'Reactivate account',
                            icon: emp.employment_status === 'active' ? UserX : UserCheck,
                            variant: emp.employment_status === 'active' ? 'warning' : 'accent',
                            onSelect: () => handleToggleStatus(emp),
                            dividerBefore: true,
                          });
                        }
                        if (canArchiveEmployee(emp)) {
                          items.push({
                            id: 'archive',
                            label: 'Archive / Remove',
                            icon: Archive,
                            variant: 'danger',
                            onSelect: () => {
                              setArchiveReason('');
                              setConfirmArchive(emp);
                            },
                          });
                        }
                        return <ActionMenu items={items} label={`Actions for ${emp.full_name}`} />;
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Add / Edit Employee Dialog */}
      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        size="lg"
        title={editing ? (selfOnlyEdit ? 'Update my contact information' : 'Edit employee') : 'Add new employee'}
        description={
          selfOnlyEdit
            ? 'You can update your phone number, address, and emergency contact details.'
            : 'All employee records are securely scoped to your company workspace.'
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && <ErrorBanner message={formError} />}

          {!selfOnlyEdit && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label htmlFor="emp-code">Employee ID</Label>
                  <Input
                    id="emp-code"
                    required
                    placeholder="EMP-002"
                    value={form.employee_code}
                    onChange={(e) => setForm({ ...form, employee_code: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="emp-name">Full name</Label>
                  <Input
                    id="emp-name"
                    required
                    placeholder="Full name"
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  />
                </div>
              </div>

              <div className={editing ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'space-y-1.5'}>
                {editing && (
                  <div>
                    <Label htmlFor="emp-email-display">Work email</Label>
                    <Input
                      id="emp-email-display"
                      readOnly
                      value={editing.email || 'Pending email verification'}
                      className="opacity-80"
                    />
                  </div>
                )}
                <div>
                  <Label htmlFor="emp-phone">Phone</Label>
                  <Input
                    id="emp-phone"
                    placeholder="+91 98765 43210"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </div>
                {!editing && (
                  <p className="text-[11px] text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                    Invitees will enter and verify their own work email when accepting the invitation link.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <Label htmlFor="emp-dept">Department</Label>
                  <Select
                    id="emp-dept"
                    value={form.department_id}
                    onChange={(e) => setForm({ ...form, department_id: e.target.value })}
                  >
                    <option value="">Unassigned</option>
                    {catalog.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="emp-desig">Designation</Label>
                  <Select
                    id="emp-desig"
                    value={form.designation_id}
                    onChange={(e) => setForm({ ...form, designation_id: e.target.value })}
                  >
                    <option value="">Unassigned</option>
                    {catalog.designations.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="emp-loc">Location</Label>
                  <Select
                    id="emp-loc"
                    value={form.location_id}
                    onChange={(e) => setForm({ ...form, location_id: e.target.value })}
                  >
                    <option value="">Unassigned</option>
                    {catalog.locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="emp-shift">Shift</Label>
                  <Select
                    id="emp-shift"
                    value={form.shift_id}
                    onChange={(e) => setForm({ ...form, shift_id: e.target.value })}
                  >
                    <option value="">Default / Unassigned</option>
                    {catalog.shifts.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)})
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <Label htmlFor="emp-joining">Joining date</Label>
                  <Input
                    id="emp-joining"
                    type="date"
                    required
                    value={form.joining_date}
                    onChange={(e) => setForm({ ...form, joining_date: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="emp-type">Employment type</Label>
                  <Select
                    id="emp-type"
                    value={form.employment_type}
                    onChange={(e) => setForm({ ...form, employment_type: e.target.value as EmploymentType })}
                  >
                    <option value="full_time">Full-time</option>
                    <option value="part_time">Part-time</option>
                    <option value="contract">Contract</option>
                    <option value="intern">Intern</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="emp-manager">Reporting manager</Label>
                  <Select
                    id="emp-manager"
                    value={form.manager_id}
                    onChange={(e) => setForm({ ...form, manager_id: e.target.value })}
                  >
                    <option value="">None</option>
                    {employees
                      .filter((item) => item.id !== editing?.id)
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.full_name}
                        </option>
                      ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="emp-role">Access role</Label>
                  <Select
                    id="emp-role"
                    value={form.role}
                    disabled={editing?.role === 'company_owner' || (!isOwner && editing !== null)}
                    onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                  >
                    <option value="employee">Employee</option>
                    {isOwner && <option value="hr_admin">HR / Admin</option>}
                    {editing?.role === 'company_owner' && (
                      <option value="company_owner">Company Owner</option>
                    )}
                  </Select>
                </div>
              </div>
            </>
          )}

          {selfOnlyEdit && (
            <div>
              <Label htmlFor="emp-self-phone">Phone number</Label>
              <Input
                id="emp-self-phone"
                placeholder="+91 98765 43210"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="emp-address">Address</Label>
              <Textarea
                id="emp-address"
                className="min-h-[68px]"
                placeholder="City, State"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="emp-emergency">Emergency contact</Label>
              <Textarea
                id="emp-emergency"
                className="min-h-[68px]"
                placeholder="Name and phone number"
                value={form.emergency_contact}
                onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })}
              />
            </div>
          </div>

          {!editing && (
            <label className="flex items-start gap-2.5 text-xs text-[#29101F]/75 dark:text-[#F2C9D8]/75 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={form.send_invite}
                disabled={!inviteEnabled}
                onChange={(e) => setForm({ ...form, send_invite: e.target.checked })}
                className="mt-0.5 brand-accent-checkbox"
              />
              <span>
                Generate a single-use invitation link (share via Copy Link or WhatsApp)
                {!inviteEnabled && (
                  <span className="block text-[11px] text-[#29101F]/50 dark:text-[#F2C9D8]/50">
                    Requires server-side <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> to issue and activate invitations.
                  </span>
                )}
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Add employee'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* View Complete Employee Details Dialog */}
      <Dialog
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        size="lg"
        title={viewing?.full_name || 'Employee profile'}
        description={viewing ? `${viewing.employee_code} · ${roleLabel(viewing.role)}` : undefined}
      >
        {viewing && (() => {
          const activeEmp = detailsData?.employee || viewing;
          const restricted = detailsData?.restricted ?? (!isHrOrOwner && viewing.id !== me?.id);
          return (
            <div className="space-y-4 text-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#29101F]/8 dark:border-[#F2C9D8]/10">
                <div className="flex items-center gap-3 min-w-0">
                  <EmployeeAvatar name={activeEmp.full_name} photoUrl={activeEmp.photo_url} size="md" />
                  <div className="min-w-0">
                    <div className="font-medium text-[#100B13] dark:text-white truncate">{activeEmp.full_name}</div>
                    <div className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60 truncate">
                      {activeEmp.designation_title || roleLabel(activeEmp.role)}
                      {activeEmp.department_name ? ` · ${activeEmp.department_name}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <StatusText status={activeEmp.employment_status} />
                  {(isHrOrOwner || activeEmp.id === me?.id) && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setViewing(null);
                        openEdit(activeEmp);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                  )}
                  {canArchiveEmployee(activeEmp) && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-rose-600 dark:text-rose-400"
                      onClick={() => {
                        setArchiveReason('');
                        setConfirmArchive(activeEmp);
                      }}
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Archive
                    </Button>
                  )}
                </div>
              </div>

              {!restricted && (
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F6F1F3] dark:bg-[#29101F]/80 w-fit overflow-x-auto max-w-full">
                  {([
                    { id: 'profile', label: 'Profile' },
                    { id: 'attendance', label: `Attendance (${detailsData?.attendance.length ?? 0})` },
                    { id: 'leaves', label: `Leave (${detailsData?.leave_requests.length ?? 0})` },
                    { id: 'payroll', label: `Payroll (${detailsData?.salary_records.length ?? 0})` },
                  ] as const).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDetailTab(t.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        detailTab === t.id
                          ? 'brand-pill-active'
                          : 'text-[#29101F]/65 dark:text-[#F2C9D8]/65 hover:text-[#100B13] dark:hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              )}

              {detailsError && <ErrorBanner message={detailsError} />}

              {detailTab === 'profile' || restricted ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-3 gap-x-6 text-xs">
                    <div>
                      <div className="text-[#29101F]/55 dark:text-[#F2C9D8]/55">Email</div>
                      <div className="text-[#100B13] dark:text-white font-medium mt-0.5 break-all">
                        {activeEmp.email || (restricted ? 'Private' : 'Pending verification')}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#29101F]/55 dark:text-[#F2C9D8]/55">Phone</div>
                      <div className="text-[#100B13] dark:text-white font-medium mt-0.5">
                        {activeEmp.phone || (restricted ? 'Private' : '—')}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#29101F]/55 dark:text-[#F2C9D8]/55">Department</div>
                      <div className="text-[#100B13] dark:text-white font-medium mt-0.5">{activeEmp.department_name || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[#29101F]/55 dark:text-[#F2C9D8]/55">Designation</div>
                      <div className="text-[#100B13] dark:text-white font-medium mt-0.5">{activeEmp.designation_title || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[#29101F]/55 dark:text-[#F2C9D8]/55">Location</div>
                      <div className="text-[#100B13] dark:text-white font-medium mt-0.5">{activeEmp.location_name || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[#29101F]/55 dark:text-[#F2C9D8]/55">Shift</div>
                      <div className="text-[#100B13] dark:text-white font-medium mt-0.5">{activeEmp.shift_name || 'Default / Unassigned'}</div>
                    </div>
                    <div>
                      <div className="text-[#29101F]/55 dark:text-[#F2C9D8]/55">Reporting manager</div>
                      <div className="text-[#100B13] dark:text-white font-medium mt-0.5">{activeEmp.manager_name || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[#29101F]/55 dark:text-[#F2C9D8]/55">Joining date</div>
                      <div className="font-mono text-[#100B13] dark:text-white font-medium mt-0.5">
                        {formatDate(activeEmp.joining_date)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#29101F]/55 dark:text-[#F2C9D8]/55">Employment type</div>
                      <div className="text-[#100B13] dark:text-white font-medium mt-0.5">
                        {employmentTypeLabel(activeEmp.employment_type)}
                      </div>
                    </div>
                    {isHrOrOwner && (
                      <div>
                        <div className="text-[#29101F]/55 dark:text-[#F2C9D8]/55">Account invitation</div>
                        <div className="mt-0.5">
                          <InviteStatusText status={detailsData?.invitation?.status ?? activeEmp.invitation_status} />
                        </div>
                      </div>
                    )}
                    {!restricted && (
                      <div className="sm:col-span-2">
                        <div className="text-[#29101F]/55 dark:text-[#F2C9D8]/55">Emergency contact</div>
                        <div className="text-[#100B13] dark:text-white font-medium mt-0.5">
                          {activeEmp.emergency_contact || '—'}
                        </div>
                      </div>
                    )}
                  </div>
                  {!restricted && activeEmp.address && (
                    <div className="text-xs pt-2 border-t border-[#29101F]/8 dark:border-[#F2C9D8]/10">
                      <div className="text-[#29101F]/55 dark:text-[#F2C9D8]/55">Address</div>
                      <div className="text-[#100B13] dark:text-white mt-0.5">{activeEmp.address}</div>
                    </div>
                  )}
                  {restricted && (
                    <p className="text-[11px] text-[#29101F]/55 dark:text-[#F2C9D8]/55 pt-2 border-t border-[#29101F]/8 dark:border-[#F2C9D8]/10">
                      Private contact, attendance, leave, and salary details are restricted to the employee, HR/Admin, and Company Owner.
                    </p>
                  )}
                </div>
              ) : detailsLoading ? (
                <p className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60 py-6 text-center">Loading employee history...</p>
              ) : detailTab === 'attendance' ? (
                <div className="max-h-72 overflow-y-auto divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10 text-xs">
                  {(detailsData?.attendance || []).length === 0 ? (
                    <p className="py-6 text-center text-[#29101F]/55 dark:text-[#F2C9D8]/55">No attendance records found yet.</p>
                  ) : (
                    detailsData!.attendance.map((rec) => (
                      <div key={rec.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div>
                          <div className="font-mono font-medium text-[#100B13] dark:text-white">{formatDate(rec.attendance_date)}</div>
                          <div className="text-[11px] font-mono text-[#29101F]/55 dark:text-[#F2C9D8]/55">
                            In {formatTime(rec.check_in, company?.timezone)} · Out {formatTime(rec.check_out, company?.timezone)} · {formatDuration(rec.work_minutes)}
                          </div>
                        </div>
                        <StatusText status={rec.status} />
                      </div>
                    ))
                  )}
                </div>
              ) : detailTab === 'leaves' ? (
                <div className="space-y-4">
                  {(detailsData?.leave_balances || []).length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                      {detailsData!.leave_balances.map((bal) => (
                        <div key={bal.id} className="rounded-xl border border-[#29101F]/10 dark:border-[#F2C9D8]/12 p-2.5">
                          <div className="text-[11px] text-[#29101F]/60 dark:text-[#F2C9D8]/60 truncate">{bal.leave_type_name}</div>
                          <div className="font-mono font-semibold mt-0.5">
                            {Math.max(0, Number(bal.allocated_days) - Number(bal.used_days))} / {bal.allocated_days} left
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="max-h-56 overflow-y-auto divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10 text-xs">
                    {(detailsData?.leave_requests || []).length === 0 ? (
                      <p className="py-6 text-center text-[#29101F]/55 dark:text-[#F2C9D8]/55">No leave requests recorded.</p>
                    ) : (
                      detailsData!.leave_requests.map((lr) => (
                        <div key={lr.id} className="py-2.5 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-medium text-[#100B13] dark:text-white">
                              {lr.leave_type_name} · {lr.total_days} {Number(lr.total_days) === 1 ? 'day' : 'days'}
                            </div>
                            <div className="font-mono text-[11px] text-[#29101F]/55 dark:text-[#F2C9D8]/55">
                              {formatDate(lr.start_date)} – {formatDate(lr.end_date)}
                            </div>
                            {lr.reason && <p className="text-[11px] text-[#29101F]/70 dark:text-[#F2C9D8]/70 mt-0.5">{lr.reason}</p>}
                          </div>
                          <StatusText status={lr.status} />
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10 text-xs">
                  {(detailsData?.salary_records || []).length === 0 ? (
                    <p className="py-6 text-center text-[#29101F]/55 dark:text-[#F2C9D8]/55">No salary records recorded yet.</p>
                  ) : (
                    detailsData!.salary_records.map((sr) => (
                      <div key={sr.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div>
                          <div className="font-medium text-[#100B13] dark:text-white">{formatMonthYear(sr.pay_month, sr.pay_year)}</div>
                          <div className="font-mono text-[11px] text-[#29101F]/55 dark:text-[#F2C9D8]/55">
                            Gross {formatINR(sr.gross_salary)} · Deductions {formatINR(sr.deductions)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono font-semibold text-[#100B13] dark:text-white">{formatINR(sr.net_salary)}</div>
                          <StatusText status={sr.payment_status} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </Dialog>

      <Dialog
        open={Boolean(issuedInvite)}
        onClose={() => setIssuedInvite(null)}
        title="Invitation link created"
        description={
          issuedInvite
            ? `Single-use ${roleLabel(issuedInvite.role)} invitation for ${issuedInvite.employeeName}`
            : undefined
        }
      >
        {issuedInvite && (() => {
          const expiresLabel = issuedInvite.expiresAt ? formatDate(issuedInvite.expiresAt) : null;
          const validInviteUrl = hasValidInviteTokenInUrl(issuedInvite.inviteUrl)
            ? issuedInvite.inviteUrl.trim()
            : null;
          const whatsappUrl = validInviteUrl
            ? buildWhatsAppInviteShareUrl({
                employeeName: issuedInvite.employeeName,
                companyName: company?.name,
                roleLabelText: roleLabel(issuedInvite.role),
                inviteUrl: validInviteUrl,
                expiresDate: expiresLabel,
              })
            : null;

          return (
            <div className="space-y-4 text-xs sm:text-sm">
              {validInviteUrl ? (
                <div className="rounded-xl border border-emerald-600/25 bg-emerald-500/8 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-800 dark:text-emerald-200">
                  <strong>Invitation link created successfully.</strong> Share this single-use link
                  with <strong>{issuedInvite.employeeName}</strong> using Copy Link or WhatsApp below.
                </div>
              ) : (
                <ErrorBanner message="This invitation link is missing its security token. Close this dialog and generate a fresh invitation link." />
              )}

              {validInviteUrl && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="issued-invite-url">Single-use invitation URL</Label>
                    <Input
                      id="issued-invite-url"
                      readOnly
                      value={validInviteUrl}
                      className="font-mono text-xs"
                      onFocus={(e) => e.currentTarget.select()}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => void handleCopyInviteUrl()}
                      className="w-full"
                    >
                      {copiedInviteUrl ? (
                        <>
                          <Check className="h-4 w-4" />
                          Copied Link
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          Copy Invitation Link
                        </>
                      )}
                    </Button>

                    {whatsappUrl && (
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 rounded-xl h-10 px-4 text-xs sm:text-sm font-medium bg-[#1f8a4c] hover:bg-[#19723f] text-white transition-colors shadow-[0_6px_16px_-8px_rgba(31,138,76,0.5)] active:scale-[0.98]"
                      >
                        <MessageCircle className="h-4 w-4" />
                        Share via WhatsApp
                      </a>
                    )}
                  </div>

                  <div className="rounded-xl border border-[#29101F]/12 dark:border-[#F2C9D8]/16 bg-[#F6F1F3]/75 dark:bg-[#29101F]/45 px-3.5 py-2.5 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#29101F]/75 dark:text-[#F2C9D8]/75">
                        Employee ID safeguard
                      </span>
                      <code className="font-mono font-semibold text-[#100B13] dark:text-white bg-white/80 dark:bg-[#100B13]/60 px-2 py-0.5 rounded border border-[#29101F]/10 dark:border-[#F2C9D8]/15">
                        {issuedInvite.employeeCode}
                      </code>
                    </div>
                    <p className="text-[11px] leading-relaxed text-[#29101F]/65 dark:text-[#F2C9D8]/65">
                      Share this Employee ID separately—invitees must confirm it to claim the link
                      (protects against forwarded links). It is not included in the WhatsApp message.
                    </p>
                  </div>

                  <p className="text-[11px] leading-relaxed text-[#29101F]/62 dark:text-[#F2C9D8]/62">
                    Status remains <strong>Pending</strong> until {issuedInvite.employeeName}{' '}
                    confirms their Employee ID, registers with their own work email and password,
                    and verifies their email address. This raw link is shown only once
                    {expiresLabel ? ` and expires on ${expiresLabel}.` : '.'}
                  </p>
                </div>
              )}

              <div className="flex justify-end pt-2 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12">
                <Button onClick={() => setIssuedInvite(null)}>Done</Button>
              </div>
            </div>
          );
        })()}
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDeactivate)}
        onClose={() => setConfirmDeactivate(null)}
        onConfirm={() => confirmDeactivate && void executeStatusChange(confirmDeactivate)}
        title="Deactivate employee account?"
        description="This marks the employee inactive immediately and blocks workspace sign-in while preserving all historical records."
        recordName={confirmDeactivate ? `${confirmDeactivate.full_name} (${confirmDeactivate.employee_code})` : undefined}
        consequences={[
          'Employee can no longer sign in until reactivated.',
          'Attendance, leave, salary, and audit history remain intact.',
          'You can reactivate this account at any time.',
        ]}
        confirmLabel="Deactivate"
        destructive={false}
        busy={statusBusy}
      />

      <ConfirmDialog
        open={Boolean(confirmArchive)}
        onClose={() => {
          setConfirmArchive(null);
          setArchiveReason('');
        }}
        onConfirm={() => confirmArchive && void executeArchive(confirmArchive)}
        title="Archive employee account?"
        description="PEOPLORA uses safe archiving instead of hard deletion so attendance, leave, payroll, and audit history are never silently lost."
        recordName={confirmArchive ? `${confirmArchive.full_name} (${confirmArchive.employee_code})` : undefined}
        consequences={[
          'Account status is set to inactive and workspace sign-in is disabled.',
          'Any pending or unverified invitation links for this employee are revoked.',
          'Attendance, leave requests, salary slips, and audit logs are preserved permanently.',
          'This action is recorded in the workspace audit log.',
        ]}
        requireTypedText={confirmArchive?.employee_code}
        requireTypedLabel={
          confirmArchive ? (
            <>
              Type employee ID <span className="font-mono font-semibold text-slate-900">{confirmArchive.employee_code}</span> to confirm archiving
            </>
          ) : undefined
        }
        confirmLabel="Archive employee"
        busy={statusBusy}
      />
    </div>
  );
}
