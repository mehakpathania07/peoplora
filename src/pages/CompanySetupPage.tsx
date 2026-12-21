import * as React from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Building2,
  Layers,
  MapPin,
  BadgeCheck,
  Clock,
  ClipboardCheck,
  ShieldCheck,
  Eye,
  Pencil,
} from 'lucide-react';
import type {
  AuditLogItem,
  Company,
  Department,
  Designation,
  Holiday,
  Location,
  Shift,
} from '../types/index.ts';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiFetch } from '../lib/api.ts';
import { formatDate, getErrorMessage } from '../lib/utils.ts';
import { ActionMenu } from '../components/ui/action-menu.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Dialog } from '../components/ui/dialog.tsx';
import { Input, Label, Select, Textarea } from '../components/ui/input.tsx';
import { ErrorBanner } from '../components/ui/feedback.tsx';
import { ConfirmDialog } from '../components/ui/confirm-dialog.tsx';
import { useToast } from '../components/ui/toast.tsx';
import { BrandAccentPicker } from '../components/BrandAccentPicker.tsx';
import { DEFAULT_BRAND_ACCENT, applyBrandAccent, normalizeBrandAccent } from '../lib/brandAccent.ts';

const ALL_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const WIZARD_STEPS = [
  { key: 'profile', label: 'Company profile', icon: Building2, optional: false },
  { key: 'departments', label: 'Departments', icon: Layers, optional: true },
  { key: 'locations', label: 'Locations', icon: MapPin, optional: true },
  { key: 'designations', label: 'Designations', icon: BadgeCheck, optional: true },
  { key: 'shifts', label: 'Shifts', icon: Clock, optional: true },
  { key: 'review', label: 'Review & finish', icon: ClipboardCheck, optional: false },
] as const;

type PendingDelete = {
  resource: 'departments' | 'designations' | 'locations' | 'shifts' | 'holidays';
  id: string;
  label: string;
};

export function CompanySetupPage({ onFinish }: { onFinish?: () => void }) {
  const { role, refreshProfile } = useAuth();
  const { showSuccess, showError } = useToast();
  const isOwner = role === 'company_owner';

  const [step, setStep] = React.useState(0);
  const [company, setCompany] = React.useState<Company | null>(null);
  const [departments, setDepartments] = React.useState<Department[]>([]);
  const [designations, setDesignations] = React.useState<Designation[]>([]);
  const [locations, setLocations] = React.useState<Location[]>([]);
  const [shifts, setShifts] = React.useState<Shift[]>([]);
  const [holidays, setHolidays] = React.useState<Holiday[]>([]);
  const [auditLogs, setAuditLogs] = React.useState<AuditLogItem[]>([]);
  const [showAudit, setShowAudit] = React.useState(false);

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  // Editable company profile
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [industry, setIndustry] = React.useState('');
  const [companySize, setCompanySize] = React.useState('20-50');
  const [country, setCountry] = React.useState('India');
  const [timezone, setTimezone] = React.useState('Asia/Kolkata');
  const [workingDays, setWorkingDays] = React.useState<string[]>(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
  const [brandColor, setBrandColor] = React.useState(DEFAULT_BRAND_ACCENT);
  const savedBrandColorRef = React.useRef(DEFAULT_BRAND_ACCENT);
  const [savingCompany, setSavingCompany] = React.useState(false);

  // Quick-add forms
  const [newDept, setNewDept] = React.useState('');
  const [newDesig, setNewDesig] = React.useState('');
  const [newLocName, setNewLocName] = React.useState('');
  const [newLocCity, setNewLocCity] = React.useState('');
  const [newShiftName, setNewShiftName] = React.useState('');
  const [newShiftStart, setNewShiftStart] = React.useState('09:30');
  const [newShiftEnd, setNewShiftEnd] = React.useState('18:30');
  const [newShiftGrace, setNewShiftGrace] = React.useState('15');
  const [newHolName, setNewHolName] = React.useState('');
  const [newHolDate, setNewHolDate] = React.useState('');
  const [newHolType, setNewHolType] = React.useState<'public' | 'optional' | 'company'>('public');

  const [pendingDelete, setPendingDelete] = React.useState<PendingDelete | null>(null);
  const [deleteDeps, setDeleteDeps] = React.useState<string[]>([]);
  const [deleting, setDeleting] = React.useState(false);

  const [viewingItem, setViewingItem] = React.useState<{ title: string; subtitle?: string; rows: Array<{ label: string; value: string }> } | null>(null);
  const [editDept, setEditDept] = React.useState<{ id: string; name: string; description: string } | null>(null);
  const [editLoc, setEditLoc] = React.useState<{ id: string; name: string; city: string; state: string; country: string; is_headquarters: boolean } | null>(null);
  const [editDesig, setEditDesig] = React.useState<{ id: string; title: string; department_id: string } | null>(null);
  const [editShift, setEditShift] = React.useState<{ id: string; name: string; start_time: string; end_time: string; grace_minutes: string; is_default: boolean } | null>(null);
  const [editHol, setEditHol] = React.useState<{ id: string; name: string; holiday_date: string; holiday_type: 'public' | 'optional' | 'company'; description: string } | null>(null);
  const [savingEdit, setSavingEdit] = React.useState(false);

  const load = React.useCallback(async () => {
    setError('');
    try {
      const res = await apiFetch<{
        company: Company;
        departments: Department[];
        designations: Designation[];
        locations: Location[];
        shifts: Shift[];
        holidays: Holiday[];
      }>('/api/workspace');
      setCompany(res.company);
      setDepartments(res.departments || []);
      setDesignations(res.designations || []);
      setLocations(res.locations || []);
      setShifts(res.shifts || []);
      setHolidays(res.holidays || []);

      if (res.company) {
        setName(res.company.name);
        setEmail(res.company.email);
        setIndustry(res.company.industry || '');
        setCompanySize(res.company.company_size || '20-50');
        setCountry(res.company.country || 'India');
        setTimezone(res.company.timezone || 'Asia/Kolkata');
        setWorkingDays(res.company.working_days || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
        const normalized = normalizeBrandAccent(res.company.brand_color);
        setBrandColor(normalized);
        savedBrandColorRef.current = normalized;
        applyBrandAccent(normalized, { persist: true });
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Revert unsaved live color preview if the user leaves Company Setup without saving
  React.useEffect(() => {
    return () => {
      applyBrandAccent(savedBrandColorRef.current);
    };
  }, []);

  const loadAuditLogs = async () => {
    if (!isOwner) return;
    try {
      const res = await apiFetch<{ logs: AuditLogItem[] }>('/api/audit-logs');
      setAuditLogs(res.logs || []);
    } catch (err) {
      showError(getErrorMessage(err));
    }
  };

  const toggleDay = (day: string) => {
    setWorkingDays((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day]
    );
  };

  const handleSaveCompany = async (markComplete = false) => {
    if (!isOwner) return;
    setSavingCompany(true);
    try {
      await apiFetch('/api/workspace', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          email,
          industry,
          company_size: companySize,
          country,
          timezone,
          working_days: workingDays,
          brand_color: brandColor,
          ...(markComplete ? { setup_completed: true } : {}),
        }),
      });
      const normalizedColor = normalizeBrandAccent(brandColor);
      savedBrandColorRef.current = normalizedColor;
      applyBrandAccent(normalizedColor, { persist: true });
      await Promise.all([load(), refreshProfile()]);
      showSuccess(markComplete ? 'Workspace setup completed.' : 'Company profile saved.');
      if (markComplete && onFinish) onFinish();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setSavingCompany(false);
    }
  };

  const addDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDept.trim()) return;
    try {
      await apiFetch('/api/workspace/departments', {
        method: 'POST',
        body: JSON.stringify({ name: newDept.trim() }),
      });
      setNewDept('');
      showSuccess('Department added.');
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    }
  };

  const addLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLocName.trim()) return;
    try {
      await apiFetch('/api/workspace/locations', {
        method: 'POST',
        body: JSON.stringify({ name: newLocName.trim(), city: newLocCity.trim() }),
      });
      setNewLocName('');
      setNewLocCity('');
      showSuccess('Location added.');
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    }
  };

  const addDesignation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDesig.trim()) return;
    try {
      await apiFetch('/api/workspace/designations', {
        method: 'POST',
        body: JSON.stringify({ title: newDesig.trim() }),
      });
      setNewDesig('');
      showSuccess('Designation added.');
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    }
  };

  const addShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShiftName.trim()) return;
    try {
      await apiFetch('/api/workspace/shifts', {
        method: 'POST',
        body: JSON.stringify({
          name: newShiftName.trim(),
          start_time: newShiftStart,
          end_time: newShiftEnd,
          grace_minutes: Number(newShiftGrace) || 15,
        }),
      });
      setNewShiftName('');
      showSuccess('Shift added.');
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    }
  };

  const addHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHolName.trim() || !newHolDate) return;
    try {
      await apiFetch('/api/workspace/holidays', {
        method: 'POST',
        body: JSON.stringify({
          name: newHolName.trim(),
          holiday_date: newHolDate,
          holiday_type: newHolType,
        }),
      });
      setNewHolName('');
      setNewHolDate('');
      showSuccess('Holiday added.');
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    }
  };

  const requestDelete = async (target: PendingDelete) => {
    setDeleteDeps([]);
    setPendingDelete(target);
    if (target.resource === 'holidays') return;
    try {
      const res = await apiFetch<{ counts: Record<string, number>; total: number }>(
        `/api/workspace/${target.resource}/${target.id}/dependencies`
      );
      const lines: string[] = [];
      for (const [key, count] of Object.entries(res.counts || {})) {
        if (count > 0) {
          lines.push(`${count} linked ${key.replace('_', ' ')} record${count === 1 ? '' : 's'} will remain intact without this assignment.`);
        }
      }
      if (lines.length === 0) {
        lines.push('No employees, designations, or job openings currently reference this item.');
      }
      setDeleteDeps(lines);
    } catch {
      setDeleteDeps(['Linked employee and HR history records will be preserved safely.']);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/workspace/${pendingDelete.resource}/${pendingDelete.id}`, {
        method: 'DELETE',
      });
      showSuccess(`Removed "${pendingDelete.label}".`);
      setPendingDelete(null);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveEditDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDept) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/api/workspace/departments/${editDept.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editDept.name.trim(), description: editDept.description.trim() }),
      });
      showSuccess('Department updated.');
      setEditDept(null);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveEditLoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editLoc) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/api/workspace/locations/${editLoc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editLoc.name.trim(),
          city: editLoc.city.trim(),
          state: editLoc.state.trim(),
          country: editLoc.country.trim(),
          is_headquarters: editLoc.is_headquarters,
        }),
      });
      showSuccess('Location updated.');
      setEditLoc(null);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveEditDesig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDesig) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/api/workspace/designations/${editDesig.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editDesig.title.trim(),
          department_id: editDesig.department_id || null,
        }),
      });
      showSuccess('Designation updated.');
      setEditDesig(null);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveEditShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editShift) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/api/workspace/shifts/${editShift.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editShift.name.trim(),
          start_time: editShift.start_time,
          end_time: editShift.end_time,
          grace_minutes: Number(editShift.grace_minutes) || 0,
          is_default: editShift.is_default,
        }),
      });
      showSuccess('Shift updated.');
      setEditShift(null);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveEditHol = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editHol) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/api/workspace/holidays/${editHol.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editHol.name.trim(),
          holiday_date: editHol.holiday_date,
          holiday_type: editHol.holiday_type,
          description: editHol.description.trim(),
        }),
      });
      showSuccess('Holiday updated.');
      setEditHol(null);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-[#29101F]/60 dark:text-[#F2C9D8]/60 py-8">Loading workspace setup...</p>;
  }

  const progressPct = Math.round(((step + 1) / WIZARD_STEPS.length) * 100);
  const currentStep = WIZARD_STEPS[step];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#100B13] dark:text-white">
            Company Setup Wizard
          </h1>
          <p className="text-sm text-[#29101F]/65 dark:text-[#F2C9D8]/65 mt-0.5">
            Complete each step at your own pace. Optional steps can be skipped and updated anytime.
          </p>
        </div>
        {company?.setup_completed && (
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            Setup completed
          </div>
        )}
      </div>

      {error && <ErrorBanner message={error} />}

      {/* Progress & Step Tabs */}
      <Card className="p-4 space-y-4">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#100B13] dark:text-white">
            Step {step + 1} of {WIZARD_STEPS.length}: {currentStep.label}
          </span>
          <span className="font-mono text-[#29101F]/60 dark:text-[#F2C9D8]/60">{progressPct}%</span>
        </div>
        <div className="h-1.5 rounded-full bg-[#F6F1F3] dark:bg-[#29101F] overflow-hidden">
          <div
            className="h-full brand-accent-bar transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {WIZARD_STEPS.map((s, idx) => {
            const Icon = s.icon;
            const active = idx === step;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setStep(idx)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'brand-pill-active'
                    : idx < step
                    ? 'brand-accent-soft text-[#100B13] dark:text-white'
                    : 'text-[#29101F]/65 dark:text-[#F2C9D8]/65 hover:bg-[#29101F]/5 dark:hover:bg-white/5'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {s.label}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Step Body */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>{currentStep.label}</CardTitle>
            <CardDescription>
              {currentStep.optional ? 'Optional — you can skip this step and add entries later.' : 'Required workspace details.'}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {step === 0 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="cs-name">Company name</Label>
                  <Input id="cs-name" required disabled={!isOwner} value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="cs-email">Company email</Label>
                  <Input id="cs-email" type="email" required disabled={!isOwner} value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="cs-ind">Industry</Label>
                  <Input id="cs-ind" disabled={!isOwner} value={industry} onChange={(e) => setIndustry(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="cs-size">Company size</Label>
                  <Select id="cs-size" disabled={!isOwner} value={companySize} onChange={(e) => setCompanySize(e.target.value)}>
                    <option value="1-19">1–19</option>
                    <option value="20-50">20–50</option>
                    <option value="51-150">51–150</option>
                    <option value="151-300">151–300</option>
                    <option value="301-500">301–500</option>
                    <option value="500+">500+</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="cs-country">Country</Label>
                  <Input id="cs-country" disabled={!isOwner} value={country} onChange={(e) => setCountry(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="cs-tz">Time zone</Label>
                  <Select id="cs-tz" disabled={!isOwner} value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                    <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                    <option value="UTC">UTC</option>
                    <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                    <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
                  </Select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                <div>
                  <Label>Working days</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_DAYS.map((day) => (
                      <button
                        key={day}
                        type="button"
                        disabled={!isOwner}
                        onClick={() => toggleDay(day)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:opacity-60 ${
                          workingDays.includes(day)
                            ? 'brand-pill-active'
                            : 'border-[#29101F]/15 dark:border-[#F2C9D8]/18 text-[#29101F]/75 dark:text-[#F2C9D8]/75'
                        }`}
                      >
                        {day}
                      </button>
                    ))}
                  </div>
                </div>
                <BrandAccentPicker
                  id="cs-color"
                  label="Brand accent"
                  value={brandColor}
                  readOnly={!isOwner}
                  onChange={(nextHex) => {
                    setBrandColor(nextHex);
                    applyBrandAccent(nextHex);
                  }}
                />
              </div>

              {isOwner && (
                <Button onClick={() => void handleSaveCompany(false)} disabled={savingCompany} size="sm" variant="secondary">
                  {savingCompany ? 'Saving...' : 'Save profile'}
                </Button>
              )}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <form onSubmit={addDepartment} className="flex gap-2 max-w-md">
                <Input placeholder="e.g. Engineering, Operations, Sales" value={newDept} onChange={(e) => setNewDept(e.target.value)} />
                <Button type="submit" className="shrink-0"><Plus className="h-4 w-4" />Add</Button>
              </form>
              <div className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                {departments.length === 0 ? (
                  <p className="text-xs text-[#29101F]/55 dark:text-[#F2C9D8]/55 py-4">No departments added yet.</p>
                ) : (
                  departments.map((d) => (
                    <div key={d.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{d.name}</div>
                        {d.description && (
                          <div className="text-xs text-[#29101F]/55 dark:text-[#F2C9D8]/55 truncate">{d.description}</div>
                        )}
                      </div>
                      <ActionMenu
                        label={`Actions for ${d.name}`}
                        items={[
                          {
                            id: 'view',
                            label: 'View details',
                            icon: Eye,
                            onSelect: () =>
                              setViewingItem({
                                title: d.name,
                                subtitle: 'Department',
                                rows: [
                                  { label: 'Name', value: d.name },
                                  { label: 'Description', value: d.description || '—' },
                                ],
                              }),
                          },
                          {
                            id: 'edit',
                            label: 'Edit department',
                            icon: Pencil,
                            onSelect: () => setEditDept({ id: d.id, name: d.name, description: d.description || '' }),
                          },
                          {
                            id: 'delete',
                            label: 'Delete',
                            icon: Trash2,
                            variant: 'danger',
                            dividerBefore: true,
                            onSelect: () => void requestDelete({ resource: 'departments', id: d.id, label: d.name }),
                          },
                        ]}
                      />
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <form onSubmit={addLocation} className="flex flex-col sm:flex-row gap-2 max-w-xl">
                <Input placeholder="Office name (e.g. Headquarters)" value={newLocName} onChange={(e) => setNewLocName(e.target.value)} />
                <Input placeholder="City (e.g. Bengaluru)" value={newLocCity} onChange={(e) => setNewLocCity(e.target.value)} />
                <Button type="submit" className="shrink-0"><Plus className="h-4 w-4" />Add</Button>
              </form>
              <div className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                {locations.length === 0 ? (
                  <p className="text-xs text-[#29101F]/55 dark:text-[#F2C9D8]/55 py-4">No locations added yet.</p>
                ) : (
                  locations.map((l) => (
                    <div key={l.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <span className="font-medium">{l.name}</span>
                        <span className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                          {l.city ? ` · ${l.city}` : ''}
                          {l.state ? `, ${l.state}` : ''}
                          {l.is_headquarters ? ' · HQ' : ''}
                        </span>
                      </div>
                      <ActionMenu
                        label={`Actions for ${l.name}`}
                        items={[
                          {
                            id: 'view',
                            label: 'View details',
                            icon: Eye,
                            onSelect: () =>
                              setViewingItem({
                                title: l.name,
                                subtitle: l.is_headquarters ? 'Headquarters Location' : 'Office Location',
                                rows: [
                                  { label: 'Name', value: l.name },
                                  { label: 'City', value: l.city || '—' },
                                  { label: 'State', value: l.state || '—' },
                                  { label: 'Country', value: l.country || '—' },
                                  { label: 'Headquarters', value: l.is_headquarters ? 'Yes' : 'No' },
                                ],
                              }),
                          },
                          {
                            id: 'edit',
                            label: 'Edit location',
                            icon: Pencil,
                            onSelect: () =>
                              setEditLoc({
                                id: l.id,
                                name: l.name,
                                city: l.city || '',
                                state: l.state || '',
                                country: l.country || 'India',
                                is_headquarters: Boolean(l.is_headquarters),
                              }),
                          },
                          {
                            id: 'delete',
                            label: 'Delete',
                            icon: Trash2,
                            variant: 'danger',
                            dividerBefore: true,
                            onSelect: () => void requestDelete({ resource: 'locations', id: l.id, label: l.name }),
                          },
                        ]}
                      />
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <form onSubmit={addDesignation} className="flex gap-2 max-w-md">
                <Input placeholder="e.g. Software Engineer, HR Manager" value={newDesig} onChange={(e) => setNewDesig(e.target.value)} />
                <Button type="submit" className="shrink-0"><Plus className="h-4 w-4" />Add</Button>
              </form>
              <div className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                {designations.length === 0 ? (
                  <p className="text-xs text-[#29101F]/55 dark:text-[#F2C9D8]/55 py-4">No designations added yet.</p>
                ) : (
                  designations.map((d) => {
                    const deptName = departments.find((dept) => dept.id === d.department_id)?.name || 'Unassigned';
                    return (
                      <div key={d.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                        <div className="min-w-0">
                          <div className="font-medium truncate">{d.title}</div>
                          <div className="text-xs text-[#29101F]/55 dark:text-[#F2C9D8]/55">{deptName}</div>
                        </div>
                        <ActionMenu
                          label={`Actions for ${d.title}`}
                          items={[
                            {
                              id: 'view',
                              label: 'View details',
                              icon: Eye,
                              onSelect: () =>
                                setViewingItem({
                                  title: d.title,
                                  subtitle: 'Designation',
                                  rows: [
                                    { label: 'Title', value: d.title },
                                    { label: 'Department', value: deptName },
                                  ],
                                }),
                            },
                            {
                              id: 'edit',
                              label: 'Edit designation',
                              icon: Pencil,
                              onSelect: () =>
                                setEditDesig({ id: d.id, title: d.title, department_id: d.department_id || '' }),
                            },
                            {
                              id: 'delete',
                              label: 'Delete',
                              icon: Trash2,
                              variant: 'danger',
                              dividerBefore: true,
                              onSelect: () => void requestDelete({ resource: 'designations', id: d.id, label: d.title }),
                            },
                          ]}
                        />
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <form onSubmit={addShift} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 max-w-2xl">
                <Input placeholder="Shift name" value={newShiftName} onChange={(e) => setNewShiftName(e.target.value)} className="sm:col-span-4" required />
                <Input type="time" value={newShiftStart} onChange={(e) => setNewShiftStart(e.target.value)} className="sm:col-span-3" required />
                <Input type="time" value={newShiftEnd} onChange={(e) => setNewShiftEnd(e.target.value)} className="sm:col-span-3" required />
                <Input type="number" min={0} max={180} value={newShiftGrace} onChange={(e) => setNewShiftGrace(e.target.value)} placeholder="Grace" title="Grace minutes" className="sm:col-span-2" />
                <Button type="submit" className="sm:col-span-12 w-fit"><Plus className="h-4 w-4" />Add shift</Button>
              </form>
              <div className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                {shifts.length === 0 ? (
                  <p className="text-xs text-[#29101F]/55 dark:text-[#F2C9D8]/55 py-4">No shifts configured yet.</p>
                ) : (
                  shifts.map((sh) => (
                    <div key={sh.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <span className="font-medium">{sh.name}</span>
                        <span className="ml-2 text-xs font-mono text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                          {sh.start_time.slice(0, 5)} – {sh.end_time.slice(0, 5)} · {sh.grace_minutes}m grace
                          {sh.is_default ? ' · Default' : ''}
                        </span>
                      </div>
                      <ActionMenu
                        label={`Actions for ${sh.name}`}
                        items={[
                          {
                            id: 'view',
                            label: 'View details',
                            icon: Eye,
                            onSelect: () =>
                              setViewingItem({
                                title: sh.name,
                                subtitle: 'Work Shift',
                                rows: [
                                  { label: 'Timing', value: `${sh.start_time.slice(0, 5)} – ${sh.end_time.slice(0, 5)}` },
                                  { label: 'Grace minutes', value: `${sh.grace_minutes} min` },
                                  { label: 'Default shift', value: sh.is_default ? 'Yes' : 'No' },
                                ],
                              }),
                          },
                          {
                            id: 'edit',
                            label: 'Edit shift',
                            icon: Pencil,
                            onSelect: () =>
                              setEditShift({
                                id: sh.id,
                                name: sh.name,
                                start_time: sh.start_time.slice(0, 5),
                                end_time: sh.end_time.slice(0, 5),
                                grace_minutes: String(sh.grace_minutes),
                                is_default: Boolean(sh.is_default),
                              }),
                          },
                          {
                            id: 'delete',
                            label: 'Delete',
                            icon: Trash2,
                            variant: 'danger',
                            dividerBefore: true,
                            onSelect: () => void requestDelete({ resource: 'shifts', id: sh.id, label: sh.name }),
                          },
                        ]}
                      />
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg border border-[#29101F]/10 dark:border-[#F2C9D8]/12 p-4">
                  <div className="text-[#29101F]/60 dark:text-[#F2C9D8]/60">Departments</div>
                  <div className="font-mono text-xl font-semibold mt-1">{departments.length}</div>
                </div>
                <div className="rounded-lg border border-[#29101F]/10 dark:border-[#F2C9D8]/12 p-4">
                  <div className="text-[#29101F]/60 dark:text-[#F2C9D8]/60">Locations</div>
                  <div className="font-mono text-xl font-semibold mt-1">{locations.length}</div>
                </div>
                <div className="rounded-lg border border-[#29101F]/10 dark:border-[#F2C9D8]/12 p-4">
                  <div className="text-[#29101F]/60 dark:text-[#F2C9D8]/60">Designations</div>
                  <div className="font-mono text-xl font-semibold mt-1">{designations.length}</div>
                </div>
                <div className="rounded-lg border border-[#29101F]/10 dark:border-[#F2C9D8]/12 p-4">
                  <div className="text-[#29101F]/60 dark:text-[#F2C9D8]/60">Shifts</div>
                  <div className="font-mono text-xl font-semibold mt-1">{shifts.length}</div>
                </div>
              </div>

              <div className="space-y-3">
                <h4 className="font-display text-sm font-semibold">Holiday calendar (optional)</h4>
                <form onSubmit={addHoliday} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <Input placeholder="Holiday name" value={newHolName} onChange={(e) => setNewHolName(e.target.value)} className="sm:col-span-5" />
                  <Input type="date" value={newHolDate} onChange={(e) => setNewHolDate(e.target.value)} className="sm:col-span-4" />
                  <Select value={newHolType} onChange={(e) => setNewHolType(e.target.value as 'public' | 'optional' | 'company')} className="sm:col-span-2 text-xs">
                    <option value="public">Public</option>
                    <option value="optional">Optional</option>
                    <option value="company">Company</option>
                  </Select>
                  <Button type="submit" size="sm" className="h-10 sm:col-span-1 px-0"><Plus className="h-4 w-4" /></Button>
                </form>
                <div className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                  {holidays.map((h) => (
                    <div key={h.id} className="py-2 flex items-center justify-between text-xs gap-2">
                      <div className="min-w-0">
                        <span className="font-medium">{h.name}</span>
                        <span className="ml-2 capitalize text-[#29101F]/55 dark:text-[#F2C9D8]/55">{h.holiday_type}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[#29101F]/60 dark:text-[#F2C9D8]/60">{formatDate(h.holiday_date)}</span>
                        <ActionMenu
                          size="sm"
                          label={`Actions for ${h.name}`}
                          items={[
                            {
                              id: 'view',
                              label: 'View details',
                              icon: Eye,
                              onSelect: () =>
                                setViewingItem({
                                  title: h.name,
                                  subtitle: 'Holiday',
                                  rows: [
                                    { label: 'Date', value: formatDate(h.holiday_date) },
                                    { label: 'Type', value: h.holiday_type },
                                    { label: 'Description', value: h.description || '—' },
                                  ],
                                }),
                            },
                            {
                              id: 'edit',
                              label: 'Edit holiday',
                              icon: Pencil,
                              onSelect: () =>
                                setEditHol({
                                  id: h.id,
                                  name: h.name,
                                  holiday_date: h.holiday_date,
                                  holiday_type: h.holiday_type,
                                  description: h.description || '',
                                }),
                            },
                            {
                              id: 'delete',
                              label: 'Delete',
                              icon: Trash2,
                              variant: 'danger',
                              dividerBefore: true,
                              onSelect: () => void requestDelete({ resource: 'holidays', id: h.id, label: h.name }),
                            },
                          ]}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {isOwner && (
                <div className="flex justify-end pt-2">
                  <Button onClick={() => void handleSaveCompany(true)} disabled={savingCompany}>
                    {savingCompany ? 'Finishing...' : 'Finish setup & open dashboard'}
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Wizard Navigation Footer */}
          <div className="pt-4 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12 flex items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              <ChevronLeft className="h-4 w-4" />
              Back
            </Button>

            <div className="flex items-center gap-2">
              {currentStep.optional && step < WIZARD_STEPS.length - 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setStep((s) => Math.min(WIZARD_STEPS.length - 1, s + 1))}
                >
                  Skip for now
                </Button>
              )}
              {step < WIZARD_STEPS.length - 1 && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setStep((s) => Math.min(WIZARD_STEPS.length - 1, s + 1))}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Expandable Audit History (Owner only) */}
      {isOwner && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#007BA7] dark:text-[#5cc2e6]" />
              <div>
                <CardTitle>Workspace audit history</CardTitle>
                <CardDescription>Recent administrative actions recorded in your company workspace</CardDescription>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const next = !showAudit;
                setShowAudit(next);
                if (next) void loadAuditLogs();
              }}
            >
              {showAudit ? 'Hide' : 'View log'}
            </Button>
          </CardHeader>
          {showAudit && (
            <CardContent className="pt-0">
              {auditLogs.length === 0 ? (
                <p className="text-xs text-[#29101F]/55 dark:text-[#F2C9D8]/55 py-3">No audit events recorded yet.</p>
              ) : (
                <div className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10 text-xs">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <div>
                        <span className="font-medium text-[#100B13] dark:text-white">{log.summary || log.action}</span>
                        <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 ml-2">
                          · {log.actor_name || 'System'}
                        </span>
                      </div>
                      <span className="font-mono text-[#29101F]/55 dark:text-[#F2C9D8]/55 shrink-0">
                        {formatDate(log.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          )}
        </Card>
      )}

      {/* Generic Catalog Details Dialog */}
      <Dialog
        open={Boolean(viewingItem)}
        onClose={() => setViewingItem(null)}
        size="sm"
        title={viewingItem?.title || 'Details'}
        description={viewingItem?.subtitle}
      >
        {viewingItem && (
          <div className="space-y-2.5 text-xs">
            {viewingItem.rows.map((row) => (
              <div key={row.label} className="flex items-start justify-between gap-4 py-1.5 border-b border-[#29101F]/8 dark:border-[#F2C9D8]/10 last:border-b-0">
                <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55">{row.label}</span>
                <span className="font-medium text-right text-[#100B13] dark:text-white capitalize">{row.value}</span>
              </div>
            ))}
          </div>
        )}
      </Dialog>

      {/* Edit Department Dialog */}
      <Dialog open={Boolean(editDept)} onClose={() => setEditDept(null)} size="sm" title="Edit department">
        {editDept && (
          <form onSubmit={handleSaveEditDept} className="space-y-4">
            <div>
              <Label htmlFor="edit-dept-name">Department name</Label>
              <Input id="edit-dept-name" required value={editDept.name} onChange={(e) => setEditDept({ ...editDept, name: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="edit-dept-desc">Description (optional)</Label>
              <Textarea id="edit-dept-desc" className="min-h-[72px]" value={editDept.description} onChange={(e) => setEditDept({ ...editDept, description: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditDept(null)}>Cancel</Button>
              <Button type="submit" disabled={savingEdit}>{savingEdit ? 'Saving...' : 'Save changes'}</Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Edit Location Dialog */}
      <Dialog open={Boolean(editLoc)} onClose={() => setEditLoc(null)} size="sm" title="Edit location">
        {editLoc && (
          <form onSubmit={handleSaveEditLoc} className="space-y-4">
            <div>
              <Label htmlFor="edit-loc-name">Office name</Label>
              <Input id="edit-loc-name" required value={editLoc.name} onChange={(e) => setEditLoc({ ...editLoc, name: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="edit-loc-city">City</Label>
                <Input id="edit-loc-city" value={editLoc.city} onChange={(e) => setEditLoc({ ...editLoc, city: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="edit-loc-state">State</Label>
                <Input id="edit-loc-state" value={editLoc.state} onChange={(e) => setEditLoc({ ...editLoc, state: e.target.value })} />
              </div>
            </div>
            <div>
              <Label htmlFor="edit-loc-country">Country</Label>
              <Input id="edit-loc-country" value={editLoc.country} onChange={(e) => setEditLoc({ ...editLoc, country: e.target.value })} />
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                className="brand-accent-checkbox"
                checked={editLoc.is_headquarters}
                onChange={(e) => setEditLoc({ ...editLoc, is_headquarters: e.target.checked })}
              />
              <span>Mark as headquarters</span>
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditLoc(null)}>Cancel</Button>
              <Button type="submit" disabled={savingEdit}>{savingEdit ? 'Saving...' : 'Save changes'}</Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Edit Designation Dialog */}
      <Dialog open={Boolean(editDesig)} onClose={() => setEditDesig(null)} size="sm" title="Edit designation">
        {editDesig && (
          <form onSubmit={handleSaveEditDesig} className="space-y-4">
            <div>
              <Label htmlFor="edit-desig-title">Designation title</Label>
              <Input id="edit-desig-title" required value={editDesig.title} onChange={(e) => setEditDesig({ ...editDesig, title: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="edit-desig-dept">Department</Label>
              <Select id="edit-desig-dept" value={editDesig.department_id} onChange={(e) => setEditDesig({ ...editDesig, department_id: e.target.value })}>
                <option value="">Unassigned</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </Select>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditDesig(null)}>Cancel</Button>
              <Button type="submit" disabled={savingEdit}>{savingEdit ? 'Saving...' : 'Save changes'}</Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Edit Shift Dialog */}
      <Dialog open={Boolean(editShift)} onClose={() => setEditShift(null)} size="sm" title="Edit shift">
        {editShift && (
          <form onSubmit={handleSaveEditShift} className="space-y-4">
            <div>
              <Label htmlFor="edit-shf-name">Shift name</Label>
              <Input id="edit-shf-name" required value={editShift.name} onChange={(e) => setEditShift({ ...editShift, name: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="edit-shf-start">Start time</Label>
                <Input id="edit-shf-start" type="time" required value={editShift.start_time} onChange={(e) => setEditShift({ ...editShift, start_time: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="edit-shf-end">End time</Label>
                <Input id="edit-shf-end" type="time" required value={editShift.end_time} onChange={(e) => setEditShift({ ...editShift, end_time: e.target.value })} />
              </div>
            </div>
            <div>
              <Label htmlFor="edit-shf-grace">Grace minutes</Label>
              <Input id="edit-shf-grace" type="number" min={0} max={180} value={editShift.grace_minutes} onChange={(e) => setEditShift({ ...editShift, grace_minutes: e.target.value })} />
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                className="brand-accent-checkbox"
                checked={editShift.is_default}
                onChange={(e) => setEditShift({ ...editShift, is_default: e.target.checked })}
              />
              <span>Default company shift</span>
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditShift(null)}>Cancel</Button>
              <Button type="submit" disabled={savingEdit}>{savingEdit ? 'Saving...' : 'Save changes'}</Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Edit Holiday Dialog */}
      <Dialog open={Boolean(editHol)} onClose={() => setEditHol(null)} size="sm" title="Edit holiday">
        {editHol && (
          <form onSubmit={handleSaveEditHol} className="space-y-4">
            <div>
              <Label htmlFor="edit-hol-name">Holiday name</Label>
              <Input id="edit-hol-name" required value={editHol.name} onChange={(e) => setEditHol({ ...editHol, name: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="edit-hol-date">Date</Label>
                <Input id="edit-hol-date" type="date" required value={editHol.holiday_date} onChange={(e) => setEditHol({ ...editHol, holiday_date: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="edit-hol-type">Type</Label>
                <Select id="edit-hol-type" value={editHol.holiday_type} onChange={(e) => setEditHol({ ...editHol, holiday_type: e.target.value as 'public' | 'optional' | 'company' })}>
                  <option value="public">Public</option>
                  <option value="optional">Optional</option>
                  <option value="company">Company</option>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="edit-hol-desc">Description (optional)</Label>
              <Textarea id="edit-hol-desc" className="min-h-[68px]" value={editHol.description} onChange={(e) => setEditHol({ ...editHol, description: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditHol(null)}>Cancel</Button>
              <Button type="submit" disabled={savingEdit}>{savingEdit ? 'Saving...' : 'Save changes'}</Button>
            </div>
          </form>
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => void confirmDelete()}
        busy={deleting}
        title="Delete catalog record?"
        description="This removes the item from your company setup catalog. Historical attendance, leave, and payroll records are never deleted."
        recordName={pendingDelete?.label}
        consequences={deleteDeps.length > 0 ? deleteDeps : undefined}
        confirmLabel="Delete"
      />
    </div>
  );
}
