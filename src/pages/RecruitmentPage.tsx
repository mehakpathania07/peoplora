import * as React from 'react';
import { Briefcase, Plus, UserPlus, Eye, Pencil, Trash2, Archive } from 'lucide-react';
import type {
  Candidate,
  CandidateStatus,
  Department,
  EmploymentType,
  JobOpening,
  JobStatus,
  Location,
} from '../types/index.ts';
import { apiFetch } from '../lib/api.ts';
import { employmentTypeLabel, formatDate, getErrorMessage } from '../lib/utils.ts';
import { ActionMenu, type ActionMenuItem } from '../components/ui/action-menu.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card } from '../components/ui/card.tsx';
import { ConfirmDialog } from '../components/ui/confirm-dialog.tsx';
import { Dialog } from '../components/ui/dialog.tsx';
import { Input, Label, Select, Textarea } from '../components/ui/input.tsx';
import { EmptyState, ErrorBanner, StatusText, TableSkeleton } from '../components/ui/feedback.tsx';
import { useToast } from '../components/ui/toast.tsx';

export function RecruitmentPage() {
  const { showSuccess, showError } = useToast();

  const [tab, setTab] = React.useState<'jobs' | 'candidates'>('jobs');
  const [jobs, setJobs] = React.useState<JobOpening[]>([]);
  const [candidates, setCandidates] = React.useState<Candidate[]>([]);
  const [departments, setDepartments] = React.useState<Department[]>([]);
  const [locations, setLocations] = React.useState<Location[]>([]);
  const [jobFilter, setJobFilter] = React.useState('all');
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  // Create Job dialog
  const [jobOpen, setJobOpen] = React.useState(false);
  const [jobTitle, setJobTitle] = React.useState('');
  const [jobDeptId, setJobDeptId] = React.useState('');
  const [jobLocId, setJobLocId] = React.useState('');
  const [jobType, setJobType] = React.useState<EmploymentType>('full_time');
  const [jobCount, setJobCount] = React.useState('1');
  const [jobDesc, setJobDesc] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  // Add Candidate dialog
  const [candOpen, setCandOpen] = React.useState(false);
  const [candJobId, setCandJobId] = React.useState('');
  const [candName, setCandName] = React.useState('');
  const [candEmail, setCandEmail] = React.useState('');
  const [candPhone, setCandPhone] = React.useState('');
  const [candExp, setCandExp] = React.useState('0');
  const [candCompany, setCandCompany] = React.useState('');
  const [candResume, setCandResume] = React.useState('');
  const [candNotes, setCandNotes] = React.useState('');

  const [viewingJob, setViewingJob] = React.useState<JobOpening | null>(null);
  const [editingJob, setEditingJob] = React.useState<JobOpening | null>(null);
  const [editJobTitle, setEditJobTitle] = React.useState('');
  const [editJobDeptId, setEditJobDeptId] = React.useState('');
  const [editJobLocId, setEditJobLocId] = React.useState('');
  const [editJobType, setEditJobType] = React.useState<EmploymentType>('full_time');
  const [editJobCount, setEditJobCount] = React.useState('1');
  const [editJobDesc, setEditJobDesc] = React.useState('');
  const [editJobStatus, setEditJobStatus] = React.useState<JobStatus>('open');
  const [confirmDeleteJob, setConfirmDeleteJob] = React.useState<JobOpening | null>(null);
  const [confirmDeleteCand, setConfirmDeleteCand] = React.useState<Candidate | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const [viewingCand, setViewingCand] = React.useState<Candidate | null>(null);
  const [editingCand, setEditingCand] = React.useState<Candidate | null>(null);
  const [editCandJobId, setEditCandJobId] = React.useState('');
  const [editCandName, setEditCandName] = React.useState('');
  const [editCandEmail, setEditCandEmail] = React.useState('');
  const [editCandPhone, setEditCandPhone] = React.useState('');
  const [editCandExp, setEditCandExp] = React.useState('0');
  const [editCandCompany, setEditCandCompany] = React.useState('');
  const [editCandResume, setEditCandResume] = React.useState('');
  const [editCandNotes, setEditCandNotes] = React.useState('');

  const load = React.useCallback(async () => {
    setError('');
    try {
      const [jobsRes, candRes, wsRes] = await Promise.all([
        apiFetch<{ jobs: JobOpening[] }>('/api/recruitment/jobs'),
        apiFetch<{ candidates: Candidate[] }>(
          `/api/recruitment/candidates${jobFilter !== 'all' ? `?job_opening_id=${encodeURIComponent(jobFilter)}` : ''}`
        ),
        apiFetch<{ departments: Department[]; locations: Location[] }>('/api/workspace'),
      ]);
      setJobs(jobsRes.jobs || []);
      setCandidates(candRes.candidates || []);
      setDepartments(wsRes.departments || []);
      setLocations(wsRes.locations || []);
      if (!candJobId && jobsRes.jobs && jobsRes.jobs.length > 0) {
        setCandJobId(jobsRes.jobs[0].id);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [jobFilter, candJobId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/recruitment/jobs', {
        method: 'POST',
        body: JSON.stringify({
          title: jobTitle,
          department_id: jobDeptId || null,
          location_id: jobLocId || null,
          employment_type: jobType,
          openings_count: Number(jobCount) || 1,
          description: jobDesc,
          status: 'open',
        }),
      });
      showSuccess('Job opening created.');
      setJobOpen(false);
      setJobTitle('');
      setJobDesc('');
      setJobCount('1');
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleJobStatus = async (id: string, status: JobStatus) => {
    try {
      await apiFetch(`/api/recruitment/jobs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showSuccess('Job status updated.');
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    }
  };

  const openEditJob = (job: JobOpening) => {
    setEditingJob(job);
    setEditJobTitle(job.title);
    setEditJobDeptId(job.department_id || '');
    setEditJobLocId(job.location_id || '');
    setEditJobType(job.employment_type);
    setEditJobCount(String(job.openings_count));
    setEditJobDesc(job.description || '');
    setEditJobStatus(job.status);
  };

  const handleUpdateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingJob) return;
    setSaving(true);
    try {
      await apiFetch(`/api/recruitment/jobs/${editingJob.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editJobTitle,
          department_id: editJobDeptId || null,
          location_id: editJobLocId || null,
          employment_type: editJobType,
          openings_count: Number(editJobCount) || 1,
          description: editJobDesc,
          status: editJobStatus,
        }),
      });
      showSuccess('Job opening updated.');
      setEditingJob(null);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const executeDeleteJob = async (job: JobOpening) => {
    setDeleting(true);
    try {
      await apiFetch(`/api/recruitment/jobs/${job.id}`, { method: 'DELETE' });
      showSuccess(`Deleted job opening "${job.title}".`);
      setConfirmDeleteJob(null);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const executeDeleteCandidate = async (cand: Candidate) => {
    setDeleting(true);
    try {
      await apiFetch(`/api/recruitment/candidates/${cand.id}`, { method: 'DELETE' });
      showSuccess(`Deleted candidate "${cand.full_name}".`);
      setConfirmDeleteCand(null);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const handleAddCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/recruitment/candidates', {
        method: 'POST',
        body: JSON.stringify({
          job_opening_id: candJobId,
          full_name: candName,
          email: candEmail,
          phone: candPhone,
          experience_years: Number(candExp) || 0,
          current_company: candCompany,
          resume_url: candResume,
          notes: candNotes,
        }),
      });
      showSuccess('Candidate added.');
      setCandOpen(false);
      setCandName('');
      setCandEmail('');
      setCandPhone('');
      setCandExp('0');
      setCandCompany('');
      setCandResume('');
      setCandNotes('');
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCandidateStatus = async (id: string, status: CandidateStatus) => {
    try {
      await apiFetch(`/api/recruitment/candidates/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showSuccess('Candidate status updated.');
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    }
  };

  const openEditCandidate = (c: Candidate) => {
    setEditingCand(c);
    setEditCandJobId(c.job_opening_id);
    setEditCandName(c.full_name);
    setEditCandEmail(c.email);
    setEditCandPhone(c.phone || '');
    setEditCandExp(String(c.experience_years ?? 0));
    setEditCandCompany(c.current_company || '');
    setEditCandResume(c.resume_url || '');
    setEditCandNotes(c.notes || '');
  };

  const handleUpdateCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCand) return;
    setSaving(true);
    try {
      await apiFetch(`/api/recruitment/candidates/${editingCand.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          job_opening_id: editCandJobId,
          full_name: editCandName,
          email: editCandEmail,
          phone: editCandPhone,
          experience_years: Number(editCandExp) || 0,
          current_company: editCandCompany,
          resume_url: editCandResume,
          notes: editCandNotes,
        }),
      });
      showSuccess('Candidate details updated.');
      setEditingCand(null);
      await load();
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#100B13] dark:text-white">
            Recruitment
          </h1>
          <p className="text-sm text-[#29101F]/65 dark:text-[#F2C9D8]/65 mt-0.5">
            Create open roles and keep candidate progress simple and organized.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Button variant="outline" onClick={() => setCandOpen(true)} disabled={jobs.length === 0}>
            <UserPlus className="h-4 w-4" />
            Add candidate
          </Button>
          <Button onClick={() => setJobOpen(true)}>
            <Plus className="h-4 w-4" />
            New job opening
          </Button>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-white/70 dark:bg-[#29101F]/70 border border-[#29101F]/10 dark:border-[#F2C9D8]/12 w-fit">
          <button
            type="button"
            onClick={() => setTab('jobs')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              tab === 'jobs'
                ? 'brand-pill-active'
                : 'text-[#29101F]/70 dark:text-[#F2C9D8]/70 hover:text-[#100B13] dark:hover:text-white'
            }`}
          >
            Job openings ({jobs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('candidates')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              tab === 'candidates'
                ? 'brand-pill-active'
                : 'text-[#29101F]/70 dark:text-[#F2C9D8]/70 hover:text-[#100B13] dark:hover:text-white'
            }`}
          >
            Candidates ({candidates.length})
          </button>
        </div>

        {tab === 'candidates' && (
          <Select
            value={jobFilter}
            onChange={(e) => setJobFilter(e.target.value)}
            className="sm:w-56 h-9 text-xs"
          >
            <option value="all">All job openings</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </Select>
        )}
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <TableSkeleton rows={4} columns={5} />
        ) : tab === 'jobs' ? (
          jobs.length === 0 ? (
            <EmptyState
              icon={<Briefcase className="h-5 w-5" />}
              title="No job openings yet"
              description="Create your first open role to begin tracking candidates."
              action={
                <Button size="sm" onClick={() => setJobOpen(true)}>
                  New job opening
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12 text-[11px] font-semibold text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                    <th className="py-3 px-5">Role</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4 text-right">Openings</th>
                    <th className="py-3 px-4 text-right">Candidates</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                  {jobs.map((j) => {
                    const jobMenu: ActionMenuItem[] = [
                      {
                        id: 'view',
                        label: 'View details',
                        icon: Eye,
                        onSelect: () => setViewingJob(j),
                      },
                      {
                        id: 'edit',
                        label: 'Edit opening',
                        icon: Pencil,
                        onSelect: () => openEditJob(j),
                      },
                      {
                        id: 'toggle-close',
                        label: j.status === 'closed' ? 'Reopen role' : 'Close role',
                        icon: Archive,
                        variant: j.status === 'closed' ? 'accent' : 'warning',
                        onSelect: () => void handleJobStatus(j.id, j.status === 'closed' ? 'open' : 'closed'),
                        dividerBefore: true,
                      },
                      {
                        id: 'delete',
                        label: 'Delete',
                        icon: Trash2,
                        variant: 'danger',
                        onSelect: () => setConfirmDeleteJob(j),
                      },
                    ];
                    return (
                      <tr key={j.id} className="hover:bg-[#F2C9D8]/15 dark:hover:bg-white/[0.03]">
                        <td className="py-3 px-5">
                          <div className="font-medium text-[#100B13] dark:text-white">{j.title}</div>
                          <div className="text-[11px] text-[#29101F]/55 dark:text-[#F2C9D8]/55">
                            {j.location_name || 'Any location'} · {formatDate(j.created_at)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">{j.department_name || '—'}</td>
                        <td className="py-3 px-4 text-xs">{employmentTypeLabel(j.employment_type)}</td>
                        <td className="py-3 px-4 text-xs font-mono tabular-nums text-right">{j.openings_count}</td>
                        <td className="py-3 px-4 text-xs font-mono tabular-nums text-right">{j.candidate_count || 0}</td>
                        <td className="py-3 px-4">
                          <Select
                            value={j.status}
                            onChange={(e) => void handleJobStatus(j.id, e.target.value as JobStatus)}
                            className="h-8 text-xs w-28"
                            aria-label={`Status for ${j.title}`}
                          >
                            <option value="open">Open</option>
                            <option value="paused">Paused</option>
                            <option value="closed">Closed</option>
                          </Select>
                        </td>
                        <td className="py-3 px-5 text-right">
                          <ActionMenu items={jobMenu} label={`Actions for ${j.title}`} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : candidates.length === 0 ? (
          <EmptyState
            icon={<UserPlus className="h-5 w-5" />}
            title="No candidates added yet"
            description="Add applicants to any job opening to track their hiring stage."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12 text-[11px] font-semibold text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                  <th className="py-3 px-5">Candidate</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4 text-right">Experience</th>
                  <th className="py-3 px-4">Stage</th>
                  <th className="py-3 px-5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                {candidates.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F2C9D8]/15 dark:hover:bg-white/[0.03]">
                    <td className="py-3 px-5">
                      <div className="font-medium text-[#100B13] dark:text-white">{c.full_name}</div>
                      <div className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60">{c.email}</div>
                    </td>
                    <td className="py-3 px-4 text-xs">{c.job_title || '—'}</td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-right">
                      {c.experience_years} yrs
                    </td>
                    <td className="py-3 px-4">
                      <Select
                        value={c.status}
                        onChange={(e) => void handleCandidateStatus(c.id, e.target.value as CandidateStatus)}
                        className="h-8 text-xs w-32"
                        aria-label={`Stage for ${c.full_name}`}
                      >
                        <option value="applied">Applied</option>
                        <option value="screening">Screening</option>
                        <option value="interview">Interview</option>
                        <option value="offered">Offered</option>
                        <option value="hired">Hired</option>
                        <option value="rejected">Rejected</option>
                      </Select>
                    </td>
                    <td className="py-3 px-5 text-right">
                      <ActionMenu
                        label={`Actions for ${c.full_name}`}
                        items={[
                          {
                            id: 'view',
                            label: 'View details',
                            icon: Eye,
                            onSelect: () => setViewingCand(c),
                          },
                          {
                            id: 'edit',
                            label: 'Edit candidate',
                            icon: Pencil,
                            onSelect: () => openEditCandidate(c),
                          },
                          {
                            id: 'delete',
                            label: 'Delete',
                            icon: Trash2,
                            variant: 'danger',
                            dividerBefore: true,
                            onSelect: () => setConfirmDeleteCand(c),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Create Job Modal */}
      <Dialog open={jobOpen} onClose={() => setJobOpen(false)} title="Create job opening">
        <form onSubmit={handleCreateJob} className="space-y-4">
          <div>
            <Label htmlFor="job-title">Job title</Label>
            <Input id="job-title" required placeholder="e.g. Senior React Engineer" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="job-dept">Department</Label>
              <Select id="job-dept" value={jobDeptId} onChange={(e) => setJobDeptId(e.target.value)}>
                <option value="">Any</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="job-loc">Location</Label>
              <Select id="job-loc" value={jobLocId} onChange={(e) => setJobLocId(e.target.value)}>
                <option value="">Any</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="job-type">Employment type</Label>
              <Select id="job-type" value={jobType} onChange={(e) => setJobType(e.target.value as EmploymentType)}>
                <option value="full_time">Full-time</option>
                <option value="part_time">Part-time</option>
                <option value="contract">Contract</option>
                <option value="intern">Intern</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="job-count">Number of openings</Label>
              <Input id="job-count" type="number" min={1} max={500} required value={jobCount} onChange={(e) => setJobCount(e.target.value)} />
            </div>
          </div>
          <div>
            <Label htmlFor="job-desc">Description</Label>
            <Textarea id="job-desc" placeholder="Role summary and requirements" value={jobDesc} onChange={(e) => setJobDesc(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setJobOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Creating...' : 'Create opening'}</Button>
          </div>
        </form>
      </Dialog>

      {/* Add Candidate Modal */}
      <Dialog open={candOpen} onClose={() => setCandOpen(false)} title="Add candidate">
        <form onSubmit={handleAddCandidate} className="space-y-4">
          <div>
            <Label htmlFor="cand-job">Job opening</Label>
            <Select id="cand-job" required value={candJobId} onChange={(e) => setCandJobId(e.target.value)}>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>{j.title}</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="cand-name">Full name</Label>
              <Input id="cand-name" required value={candName} onChange={(e) => setCandName(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="cand-email">Email</Label>
              <Input id="cand-email" type="email" required value={candEmail} onChange={(e) => setCandEmail(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="cand-phone">Phone</Label>
              <Input id="cand-phone" value={candPhone} onChange={(e) => setCandPhone(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="cand-exp">Experience (years)</Label>
              <Input id="cand-exp" type="number" step="0.5" min={0} max={60} value={candExp} onChange={(e) => setCandExp(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="cand-company">Current company</Label>
              <Input id="cand-company" value={candCompany} onChange={(e) => setCandCompany(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="cand-resume">Resume URL (optional)</Label>
              <Input id="cand-resume" type="url" placeholder="https://..." value={candResume} onChange={(e) => setCandResume(e.target.value)} />
            </div>
          </div>
          <div>
            <Label htmlFor="cand-notes">Notes</Label>
            <Textarea id="cand-notes" value={candNotes} onChange={(e) => setCandNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCandOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Adding...' : 'Add candidate'}</Button>
          </div>
        </form>
      </Dialog>

      {/* Candidate Detail Modal */}
      <Dialog
        open={Boolean(viewingCand)}
        onClose={() => setViewingCand(null)}
        title={viewingCand?.full_name || 'Candidate details'}
        description={viewingCand?.job_title || undefined}
      >
        {viewingCand && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div><span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Email</span><span className="font-medium">{viewingCand.email}</span></div>
              <div><span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Phone</span><span className="font-medium">{viewingCand.phone || '—'}</span></div>
              <div><span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Experience</span><span className="font-mono font-medium">{viewingCand.experience_years} years</span></div>
              <div><span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Current company</span><span className="font-medium">{viewingCand.current_company || '—'}</span></div>
              <div><span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Stage</span><StatusText status={viewingCand.status} /></div>
              <div>
                <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Resume</span>
                {viewingCand.resume_url && /^https?:\/\//i.test(viewingCand.resume_url) ? (
                  <a href={viewingCand.resume_url} target="_blank" rel="noopener noreferrer" className="text-[#007BA7] dark:text-[#5cc2e6] hover:underline font-medium">
                    Open link
                  </a>
                ) : (
                  <span>—</span>
                )}
              </div>
            </div>
            {viewingCand.notes && (
              <div className="pt-2 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12">
                <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block mb-1">Notes</span>
                <p className="leading-relaxed whitespace-pre-line">{viewingCand.notes}</p>
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* Edit Candidate Modal */}
      <Dialog open={Boolean(editingCand)} onClose={() => setEditingCand(null)} title="Edit candidate">
        <form onSubmit={handleUpdateCandidate} className="space-y-4">
          <div>
            <Label htmlFor="edit-cand-job">Job opening</Label>
            <Select id="edit-cand-job" required value={editCandJobId} onChange={(e) => setEditCandJobId(e.target.value)}>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>{j.title}</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="edit-cand-name">Full name</Label>
              <Input id="edit-cand-name" required value={editCandName} onChange={(e) => setEditCandName(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="edit-cand-email">Email</Label>
              <Input id="edit-cand-email" type="email" required value={editCandEmail} onChange={(e) => setEditCandEmail(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="edit-cand-phone">Phone</Label>
              <Input id="edit-cand-phone" value={editCandPhone} onChange={(e) => setEditCandPhone(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="edit-cand-exp">Experience (years)</Label>
              <Input id="edit-cand-exp" type="number" step="0.5" min={0} max={60} value={editCandExp} onChange={(e) => setEditCandExp(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="edit-cand-company">Current company</Label>
              <Input id="edit-cand-company" value={editCandCompany} onChange={(e) => setEditCandCompany(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="edit-cand-resume">Resume URL (optional)</Label>
              <Input id="edit-cand-resume" type="url" placeholder="https://..." value={editCandResume} onChange={(e) => setEditCandResume(e.target.value)} />
            </div>
          </div>
          <div>
            <Label htmlFor="edit-cand-notes">Notes</Label>
            <Textarea id="edit-cand-notes" value={editCandNotes} onChange={(e) => setEditCandNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditingCand(null)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save changes'}</Button>
          </div>
        </form>
      </Dialog>
      {/* Job Details Modal */}
      <Dialog
        open={Boolean(viewingJob)}
        onClose={() => setViewingJob(null)}
        title={viewingJob?.title || 'Job opening details'}
        description={viewingJob ? `${viewingJob.department_name || 'Any department'} · ${viewingJob.location_name || 'Any location'}` : undefined}
      >
        {viewingJob && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div><span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Employment type</span><span className="font-medium">{employmentTypeLabel(viewingJob.employment_type)}</span></div>
              <div><span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Status</span><StatusText status={viewingJob.status} /></div>
              <div><span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Openings</span><span className="font-mono font-medium">{viewingJob.openings_count}</span></div>
              <div><span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block">Linked candidates</span><span className="font-mono font-medium">{viewingJob.candidate_count || 0}</span></div>
            </div>
            {viewingJob.description && (
              <div className="pt-2 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12">
                <span className="text-[#29101F]/55 dark:text-[#F2C9D8]/55 block mb-1">Description</span>
                <p className="leading-relaxed whitespace-pre-line">{viewingJob.description}</p>
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* Edit Job Modal */}
      <Dialog open={Boolean(editingJob)} onClose={() => setEditingJob(null)} title="Edit job opening">
        <form onSubmit={handleUpdateJob} className="space-y-4">
          <div>
            <Label htmlFor="edit-job-title">Job title</Label>
            <Input id="edit-job-title" required value={editJobTitle} onChange={(e) => setEditJobTitle(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="edit-job-dept">Department</Label>
              <Select id="edit-job-dept" value={editJobDeptId} onChange={(e) => setEditJobDeptId(e.target.value)}>
                <option value="">Any</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-job-loc">Location</Label>
              <Select id="edit-job-loc" value={editJobLocId} onChange={(e) => setEditJobLocId(e.target.value)}>
                <option value="">Any</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label htmlFor="edit-job-type">Type</Label>
              <Select id="edit-job-type" value={editJobType} onChange={(e) => setEditJobType(e.target.value as EmploymentType)}>
                <option value="full_time">Full-time</option>
                <option value="part_time">Part-time</option>
                <option value="contract">Contract</option>
                <option value="intern">Intern</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-job-count">Openings</Label>
              <Input id="edit-job-count" type="number" min={1} max={500} required value={editJobCount} onChange={(e) => setEditJobCount(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="edit-job-status">Status</Label>
              <Select id="edit-job-status" value={editJobStatus} onChange={(e) => setEditJobStatus(e.target.value as JobStatus)}>
                <option value="open">Open</option>
                <option value="paused">Paused</option>
                <option value="closed">Closed</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="edit-job-desc">Description</Label>
            <Textarea id="edit-job-desc" value={editJobDesc} onChange={(e) => setEditJobDesc(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditingJob(null)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save changes'}</Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDeleteJob)}
        onClose={() => setConfirmDeleteJob(null)}
        onConfirm={() => confirmDeleteJob && void executeDeleteJob(confirmDeleteJob)}
        title="Delete job opening?"
        description={
          (confirmDeleteJob?.candidate_count || 0) > 0
            ? 'This role has linked candidate records and cannot be deleted until candidates are reassigned or removed. Close the role instead to preserve hiring history.'
            : 'This permanently deletes the job opening from your workspace.'
        }
        recordName={confirmDeleteJob?.title}
        consequences={
          (confirmDeleteJob?.candidate_count || 0) > 0
            ? [`${confirmDeleteJob?.candidate_count} candidate record(s) are linked to this job opening.`]
            : ['This action is recorded in the workspace audit log.']
        }
        confirmLabel={(confirmDeleteJob?.candidate_count || 0) > 0 ? 'Cannot delete' : 'Delete opening'}
        busy={deleting || (confirmDeleteJob?.candidate_count || 0) > 0}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteCand)}
        onClose={() => setConfirmDeleteCand(null)}
        onConfirm={() => confirmDeleteCand && void executeDeleteCandidate(confirmDeleteCand)}
        title="Delete candidate?"
        description="This permanently removes the candidate profile from your recruitment pipeline."
        recordName={confirmDeleteCand ? `${confirmDeleteCand.full_name} (${confirmDeleteCand.email})` : undefined}
        consequences={['This action cannot be undone and is recorded in the workspace audit log.']}
        confirmLabel="Delete candidate"
        busy={deleting}
      />
    </div>
  );
}
