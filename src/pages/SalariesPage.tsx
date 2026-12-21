import * as React from 'react';
import { ReceiptIndianRupee, Plus, Download, Pencil, Eye, Trash2 } from 'lucide-react';
import type { Employee, SalaryPaymentStatus, SalaryRecord } from '../types/index.ts';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiFetch } from '../lib/api.ts';
import { formatDate, formatINR, formatMonthYear, getErrorMessage } from '../lib/utils.ts';
import { generateSalarySlipPdf } from '../lib/payslipPdf.ts';
import { ActionMenu, type ActionMenuItem } from '../components/ui/action-menu.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card } from '../components/ui/card.tsx';
import { ConfirmDialog } from '../components/ui/confirm-dialog.tsx';
import { Dialog } from '../components/ui/dialog.tsx';
import { Input, Label, Select, Textarea } from '../components/ui/input.tsx';
import { EmptyState, ErrorBanner, StatusText, TableSkeleton } from '../components/ui/feedback.tsx';
import { useToast } from '../components/ui/toast.tsx';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function SalariesPage() {
  const { company, role } = useAuth();
  const { showSuccess, showError } = useToast();
  const isHrOrOwner = role === 'company_owner' || role === 'hr_admin';
  const isOwner = role === 'company_owner';

  const now = new Date();
  const [monthFilter, setMonthFilter] = React.useState('all');
  const [yearFilter, setYearFilter] = React.useState(String(now.getFullYear()));
  const [records, setRecords] = React.useState<SalaryRecord[]>([]);
  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<SalaryRecord | null>(null);
  const [empId, setEmpId] = React.useState('');
  const [payMonth, setPayMonth] = React.useState(String(now.getMonth() + 1));
  const [payYear, setPayYear] = React.useState(String(now.getFullYear()));
  const [basic, setBasic] = React.useState('0');
  const [hra, setHra] = React.useState('0');
  const [otherAllowances, setOtherAllowances] = React.useState('0');
  const [deductions, setDeductions] = React.useState('0');
  const [paymentStatus, setPaymentStatus] = React.useState<SalaryPaymentStatus>('verified');
  const [paymentDate, setPaymentDate] = React.useState('');
  const [remarks, setRemarks] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState('');
  const [viewingRec, setViewingRec] = React.useState<SalaryRecord | null>(null);
  const [confirmDeleteRec, setConfirmDeleteRec] = React.useState<SalaryRecord | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const load = React.useCallback(async () => {
    setError('');
    try {
      const params = new URLSearchParams();
      if (monthFilter !== 'all') params.set('month', monthFilter);
      if (yearFilter !== 'all') params.set('year', yearFilter);

      const salRes = await apiFetch<{ records: SalaryRecord[] }>(`/api/salaries?${params.toString()}`);
      setRecords(salRes.records || []);

      if (isHrOrOwner) {
        const empRes = await apiFetch<{ employees: Employee[] }>('/api/employees');
        setEmployees(empRes.employees || []);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [monthFilter, yearFilter, isHrOrOwner]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const grossPreview = (Number(basic) || 0) + (Number(hra) || 0) + (Number(otherAllowances) || 0);
  const netPreview = grossPreview - (Number(deductions) || 0);

  const openAdd = () => {
    setEditing(null);
    setFormError('');
    setEmpId(employees[0]?.id || '');
    setPayMonth(String(now.getMonth() + 1));
    setPayYear(String(now.getFullYear()));
    setBasic('0');
    setHra('0');
    setOtherAllowances('0');
    setDeductions('0');
    setPaymentStatus('verified');
    setPaymentDate('');
    setRemarks('');
    setFormOpen(true);
  };

  const openEdit = (rec: SalaryRecord) => {
    setEditing(rec);
    setFormError('');
    setEmpId(rec.employee_id);
    setPayMonth(String(rec.pay_month));
    setPayYear(String(rec.pay_year));
    setBasic(String(rec.basic_salary));
    setHra(String(rec.hra));
    setOtherAllowances(String(rec.other_allowances));
    setDeductions(String(rec.deductions));
    setPaymentStatus(rec.payment_status);
    setPaymentDate(rec.payment_date || '');
    setRemarks(rec.remarks || '');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (netPreview < 0) {
      setFormError('Deductions cannot exceed gross salary.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        employee_id: empId,
        pay_month: Number(payMonth),
        pay_year: Number(payYear),
        basic_salary: Number(basic) || 0,
        hra: Number(hra) || 0,
        other_allowances: Number(otherAllowances) || 0,
        deductions: Number(deductions) || 0,
        payment_status: paymentStatus,
        payment_date: paymentDate || null,
        remarks,
      };
      if (editing) {
        await apiFetch(`/api/salaries/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showSuccess('Salary record updated.');
      } else {
        await apiFetch('/api/salaries', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showSuccess('Salary record saved.');
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = (rec: SalaryRecord) => {
    if (!company) return;
    try {
      generateSalarySlipPdf(rec, company);
      showSuccess(`Downloaded salary slip for ${formatMonthYear(rec.pay_month, rec.pay_year)}.`);
    } catch (err) {
      showError(getErrorMessage(err, 'Failed to generate salary slip PDF.'));
    }
  };

  const executeDeleteSalary = async (rec: SalaryRecord) => {
    setDeleting(true);
    try {
      await apiFetch(`/api/salaries/${rec.id}`, { method: 'DELETE' });
      showSuccess(`Deleted ${rec.payment_status} salary record for ${formatMonthYear(rec.pay_month, rec.pay_year)}.`);
      setConfirmDeleteRec(null);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#100B13] dark:text-white">
            {isHrOrOwner ? 'Salary Management' : 'Salary Slips'}
          </h1>
          <p className="text-sm text-[#29101F]/65 dark:text-[#F2C9D8]/65 mt-0.5">
            {isHrOrOwner
              ? 'Enter verified monthly salary components and issue downloadable PDF salary slips.'
              : 'View your monthly salary history and download PDF salary slips.'}
          </p>
        </div>

        {isHrOrOwner && (
          <Button onClick={openAdd} disabled={employees.length === 0}>
            <Plus className="h-4 w-4" />
            Add salary record
          </Button>
        )}
      </div>

      {error && <ErrorBanner message={error} />}

      {/* Period Filters */}
      <Card className="p-4 flex flex-wrap items-center gap-3">
        <Select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className="w-40 h-9 text-xs">
          <option value="all">All months</option>
          {MONTHS.map((m, idx) => (
            <option key={m} value={String(idx + 1)}>
              {m}
            </option>
          ))}
        </Select>
        <Select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} className="w-28 h-9 text-xs">
          <option value="all">All years</option>
          {[now.getFullYear() + 1, now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2].map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </Select>
      </Card>

      {/* Records Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <TableSkeleton rows={4} columns={isHrOrOwner ? 7 : 6} />
        ) : records.length === 0 ? (
          <EmptyState
            icon={<ReceiptIndianRupee className="h-5 w-5" />}
            title="No salary records yet"
            description={
              isHrOrOwner
                ? 'Add a verified monthly salary entry to generate employee salary slips.'
                : 'Your salary slips will appear here once issued by HR.'
            }
            action={
              isHrOrOwner && employees.length > 0 ? (
                <Button size="sm" onClick={openAdd}>
                  Add salary record
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12 text-[11px] font-semibold text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                  {isHrOrOwner && <th className="py-3 px-5">Employee</th>}
                  <th className="py-3 px-4">Period</th>
                  <th className="py-3 px-4 text-right">Gross</th>
                  <th className="py-3 px-4 text-right">Deductions</th>
                  <th className="py-3 px-4 text-right">Net pay</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                {records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#F2C9D8]/15 dark:hover:bg-white/[0.03]">
                    {isHrOrOwner && (
                      <td className="py-3 px-5">
                        <div className="font-medium text-xs text-[#100B13] dark:text-white">{rec.employee_name}</div>
                        <div className="text-[11px] font-mono text-[#29101F]/55 dark:text-[#F2C9D8]/55">
                          {rec.employee_code}
                        </div>
                      </td>
                    )}
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {formatMonthYear(rec.pay_month, rec.pay_year)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-right whitespace-nowrap">
                      {formatINR(rec.gross_salary)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-right whitespace-nowrap text-[#29101F]/70 dark:text-[#F2C9D8]/70">
                      {formatINR(rec.deductions)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-right whitespace-nowrap text-[#100B13] dark:text-white">
                      {formatINR(rec.net_salary)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={rec.payment_status} />
                    </td>
                    <td className="py-3 px-5 text-right">
                      {(() => {
                        const items: ActionMenuItem[] = [
                          {
                            id: 'view',
                            label: 'View details',
                            icon: Eye,
                            onSelect: () => setViewingRec(rec),
                          },
                          {
                            id: 'pdf',
                            label: 'Download PDF slip',
                            icon: Download,
                            variant: 'accent',
                            onSelect: () => handleDownloadPdf(rec),
                          },
                        ];
                        if (isHrOrOwner) {
                          items.push({
                            id: 'edit',
                            label: 'Edit salary record',
                            icon: Pencil,
                            dividerBefore: true,
                            onSelect: () => openEdit(rec),
                          });
                        }
                        if (isOwner && rec.payment_status !== 'paid') {
                          items.push({
                            id: 'delete',
                            label: 'Delete record',
                            icon: Trash2,
                            variant: 'danger',
                            onSelect: () => setConfirmDeleteRec(rec),
                          });
                        }
                        return <ActionMenu items={items} label="Salary record actions" />;
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Add / Edit Salary Record Modal */}
      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        size="lg"
        title={editing ? 'Edit salary record' : 'Add salary record'}
        description="Values are stored directly as verified by HR. Gross and net salary are computed automatically."
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && <ErrorBanner message={formError} />}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-3">
              <Label htmlFor="sal-emp">Employee</Label>
              <Select id="sal-emp" required value={empId} disabled={Boolean(editing)} onChange={(e) => setEmpId(e.target.value)}>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name} ({e.employee_code})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="sal-month">Month</Label>
              <Select id="sal-month" value={payMonth} disabled={Boolean(editing)} onChange={(e) => setPayMonth(e.target.value)}>
                {MONTHS.map((m, i) => (
                  <option key={m} value={String(i + 1)}>{m}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="sal-year">Year</Label>
              <Input id="sal-year" type="number" required min={2000} max={2100} disabled={Boolean(editing)} value={payYear} onChange={(e) => setPayYear(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="sal-status">Status</Label>
              <Select id="sal-status" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as SalaryPaymentStatus)}>
                <option value="draft">Draft</option>
                <option value="verified">Verified</option>
                <option value="paid">Paid</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <Label htmlFor="sal-basic">Basic salary (₹)</Label>
              <Input id="sal-basic" type="number" min={0} step="0.01" required value={basic} onChange={(e) => setBasic(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="sal-hra">HRA (₹)</Label>
              <Input id="sal-hra" type="number" min={0} step="0.01" value={hra} onChange={(e) => setHra(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="sal-other">Other allowances (₹)</Label>
              <Input id="sal-other" type="number" min={0} step="0.01" value={otherAllowances} onChange={(e) => setOtherAllowances(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="sal-ded">Deductions (₹)</Label>
              <Input id="sal-ded" type="number" min={0} step="0.01" value={deductions} onChange={(e) => setDeductions(e.target.value)} />
            </div>
          </div>

          <div className="rounded-lg bg-[#F6F1F3] dark:bg-[#29101F]/70 border border-[#29101F]/10 dark:border-[#F2C9D8]/12 px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div>
              <span className="text-[#29101F]/60 dark:text-[#F2C9D8]/60 mr-2">Gross salary:</span>
              <span className="font-mono tabular-nums font-semibold">{formatINR(grossPreview)}</span>
            </div>
            <div>
              <span className="text-[#29101F]/60 dark:text-[#F2C9D8]/60 mr-2">Net payable:</span>
              <span className="font-mono tabular-nums font-semibold text-sm brand-accent-text">{formatINR(netPreview)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="sal-date">Payment date (optional)</Label>
              <Input id="sal-date" type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="sal-remarks">Remarks (optional)</Label>
              <Textarea id="sal-remarks" className="min-h-[40px]" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Visible on salary slip" />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save salary record'}</Button>
          </div>
        </form>
      </Dialog>
      {/* View Salary Breakdown Dialog */}
      <Dialog
        open={Boolean(viewingRec)}
        onClose={() => setViewingRec(null)}
        size="sm"
        title="Salary breakdown"
        description={
          viewingRec
            ? `${viewingRec.employee_name || 'Salary slip'} · ${formatMonthYear(viewingRec.pay_month, viewingRec.pay_year)}`
            : undefined
        }
      >
        {viewingRec && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12">
              <StatusText status={viewingRec.payment_status} />
              {viewingRec.payment_date && (
                <span className="font-mono text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                  Paid: {formatDate(viewingRec.payment_date)}
                </span>
              )}
            </div>
            <div className="space-y-2">
              <div className="flex justify-between"><span className="text-[#29101F]/65 dark:text-[#F2C9D8]/65">Basic salary</span><span className="font-mono">{formatINR(viewingRec.basic_salary)}</span></div>
              <div className="flex justify-between"><span className="text-[#29101F]/65 dark:text-[#F2C9D8]/65">HRA</span><span className="font-mono">{formatINR(viewingRec.hra)}</span></div>
              <div className="flex justify-between"><span className="text-[#29101F]/65 dark:text-[#F2C9D8]/65">Other allowances</span><span className="font-mono">{formatINR(viewingRec.other_allowances)}</span></div>
              <div className="flex justify-between pt-2 border-t border-[#29101F]/8 dark:border-[#F2C9D8]/10"><span className="font-medium">Gross salary</span><span className="font-mono font-semibold">{formatINR(viewingRec.gross_salary)}</span></div>
              <div className="flex justify-between text-rose-700 dark:text-rose-400"><span>Deductions</span><span className="font-mono">- {formatINR(viewingRec.deductions)}</span></div>
              <div className="flex justify-between pt-2 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12 text-sm"><span className="font-semibold">Net payable</span><span className="font-mono font-bold brand-accent-text">{formatINR(viewingRec.net_salary)}</span></div>
            </div>
            {viewingRec.remarks && (
              <div className="pt-2 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12">
                <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block mb-1">Remarks</span>
                <p className="leading-relaxed whitespace-pre-line">{viewingRec.remarks}</p>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button size="sm" variant="outline" onClick={() => handleDownloadPdf(viewingRec)}>
                <Download className="h-3.5 w-3.5" />
                Download PDF
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDeleteRec)}
        onClose={() => setConfirmDeleteRec(null)}
        onConfirm={() => confirmDeleteRec && void executeDeleteSalary(confirmDeleteRec)}
        title="Delete salary record?"
        description="Only draft or verified salary records can be removed by the Company Owner. Finalized paid records are permanently protected."
        recordName={
          confirmDeleteRec
            ? `${confirmDeleteRec.employee_name || 'Employee'} · ${formatMonthYear(confirmDeleteRec.pay_month, confirmDeleteRec.pay_year)} (${formatINR(confirmDeleteRec.net_salary)})`
            : undefined
        }
        consequences={[
          'This removes the salary entry and cannot be undone.',
          'The deletion will be recorded in your workspace audit log.',
        ]}
        requireTypedText="DELETE"
        requireTypedLabel={
          <>Type <span className="font-mono font-semibold text-slate-900">DELETE</span> to permanently remove this salary record</>
        }
        confirmLabel="Delete record"
        busy={deleting}
      />
    </div>
  );
}
