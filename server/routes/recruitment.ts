import { Router } from 'express';
import { z } from 'zod';
import { ApiError, asyncHandler, mapDatabaseError } from '../lib/errors.ts';
import { createId } from '../lib/ids.ts';
import {
  assertNoForbiddenTenantOverride,
  requireRole,
  requireSupabaseUser,
  requireWorkspaceMember,
} from '../middleware/auth.ts';
import type { SupabaseClient } from '@supabase/supabase-js';

async function verifyCompanyRef(
  supabase: SupabaseClient,
  table: 'departments' | 'locations' | 'job_openings',
  id: string | null | undefined,
  companyId: string,
  label: string
): Promise<void> {
  if (!id) return;
  const { data } = await supabase
    .from(table)
    .select('id')
    .eq('company_id', companyId)
    .eq('id', id)
    .maybeSingle();
  if (!data) {
    throw new ApiError(400, `Selected ${label} does not belong to this workspace.`, 'INVALID_REFERENCE');
  }
}

const router = Router();

const jobSchema = z.object({
  title: z.string().trim().min(2).max(140),
  department_id: z.string().trim().nullable().optional().default(null),
  location_id: z.string().trim().nullable().optional().default(null),
  employment_type: z.enum(['full_time', 'part_time', 'contract', 'intern']).default('full_time'),
  openings_count: z.coerce.number().int().min(1).max(500).default(1),
  description: z.string().trim().max(2000).optional().default(''),
  status: z.enum(['open', 'paused', 'closed']).default('open'),
});

const candidateSchema = z.object({
  job_opening_id: z.string().trim().min(1),
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().max(30).optional().default(''),
  experience_years: z.coerce.number().min(0).max(60).default(0),
  current_company: z.string().trim().max(120).optional().default(''),
  resume_url: z
    .string()
    .trim()
    .refine((val) => val === '' || /^https?:\/\//i.test(val), 'Resume URL must start with http:// or https://')
    .optional()
    .default(''),
  notes: z.string().trim().max(1000).optional().default(''),
});

router.use(
  '/recruitment',
  requireSupabaseUser,
  requireWorkspaceMember,
  requireRole('company_owner', 'hr_admin'),
  (req, _res, next) => {
    try {
      assertNoForbiddenTenantOverride(req, req.auth!.company!.id);
      next();
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/recruitment/jobs',
  asyncHandler(async (req, res) => {
    const { supabase, company } = req.auth!;
    const [jobsRes, candidatesRes] = await Promise.all([
      supabase
        .from('job_openings')
        .select('*, department:departments(name), location:locations(name)')
        .eq('company_id', company!.id)
        .order('created_at', { ascending: false }),
      supabase.from('candidates').select('job_opening_id').eq('company_id', company!.id),
    ]);

    if (jobsRes.error) throw mapDatabaseError(jobsRes.error, 'Failed to load job openings.');

    const counts = new Map<string, number>();
    for (const c of candidatesRes.data || []) {
      counts.set(c.job_opening_id, (counts.get(c.job_opening_id) || 0) + 1);
    }

    const jobs = (jobsRes.data || []).map((row) => ({
      ...row,
      department_name: (row as { department?: { name?: string } | null }).department?.name || null,
      location_name: (row as { location?: { name?: string } | null }).location?.name || null,
      candidate_count: counts.get(row.id) || 0,
    }));

    res.json({ jobs });
  })
);

router.post(
  '/recruitment/jobs',
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const input = jobSchema.parse(req.body);
    await Promise.all([
      verifyCompanyRef(supabase, 'departments', input.department_id, company!.id, 'department'),
      verifyCompanyRef(supabase, 'locations', input.location_id, company!.id, 'location'),
    ]);
    const { data, error } = await supabase
      .from('job_openings')
      .insert({
        id: createId('job'),
        company_id: company!.id,
        ...input,
        department_id: input.department_id || null,
        location_id: input.location_id || null,
        created_by: employee!.id,
      })
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to create job opening.');
    res.status(201).json({ job: data });
  })
);

router.patch(
  '/recruitment/jobs/:id',
  asyncHandler(async (req, res) => {
    const { supabase, company } = req.auth!;
    const input = jobSchema.partial().parse(req.body);
    await Promise.all([
      verifyCompanyRef(supabase, 'departments', input.department_id, company!.id, 'department'),
      verifyCompanyRef(supabase, 'locations', input.location_id, company!.id, 'location'),
    ]);
    const { data, error } = await supabase
      .from('job_openings')
      .update(input)
      .eq('company_id', company!.id)
      .eq('id', req.params.id)
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to update job opening.');
    res.json({ job: data });
  })
);

router.get(
  '/recruitment/candidates',
  asyncHandler(async (req, res) => {
    const { supabase, company } = req.auth!;
    const jobId = typeof req.query.job_opening_id === 'string' ? req.query.job_opening_id.trim() : '';

    let query = supabase
      .from('candidates')
      .select('*, job:job_openings(title)')
      .eq('company_id', company!.id)
      .order('created_at', { ascending: false });

    if (jobId && jobId !== 'all') {
      query = query.eq('job_opening_id', jobId);
    }

    const { data, error } = await query;
    if (error) throw mapDatabaseError(error, 'Failed to load candidates.');

    const candidates = (data || []).map((row) => ({
      ...row,
      job_title: (row as { job?: { title?: string } | null }).job?.title || '',
    }));

    res.json({ candidates });
  })
);

router.post(
  '/recruitment/candidates',
  asyncHandler(async (req, res) => {
    const { supabase, company } = req.auth!;
    const input = candidateSchema.parse(req.body);
    await verifyCompanyRef(supabase, 'job_openings', input.job_opening_id, company!.id, 'job opening');
    const { data, error } = await supabase
      .from('candidates')
      .insert({
        id: createId('can'),
        company_id: company!.id,
        ...input,
        email: input.email.toLowerCase(),
        status: 'applied',
      })
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to add candidate.');
    res.status(201).json({ candidate: data });
  })
);

router.patch(
  '/recruitment/candidates/:id',
  asyncHandler(async (req, res) => {
    const { supabase, company } = req.auth!;
    const input = candidateSchema.partial().parse(req.body);
    await verifyCompanyRef(supabase, 'job_openings', input.job_opening_id, company!.id, 'job opening');

    const payload = {
      ...input,
      ...(input.email ? { email: input.email.toLowerCase() } : {}),
    };

    const { data, error } = await supabase
      .from('candidates')
      .update(payload)
      .eq('company_id', company!.id)
      .eq('id', req.params.id)
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to update candidate details.');
    res.json({ candidate: data });
  })
);

router.patch(
  '/recruitment/candidates/:id/status',
  asyncHandler(async (req, res) => {
    const { supabase, company } = req.auth!;
    const body = z
      .object({
        status: z.enum(['applied', 'screening', 'interview', 'offered', 'hired', 'rejected']),
        notes: z.string().trim().max(1000).optional(),
      })
      .parse(req.body);

    const { data, error } = await supabase
      .from('candidates')
      .update(body)
      .eq('company_id', company!.id)
      .eq('id', req.params.id)
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to update candidate status.');
    res.json({ candidate: data });
  })
);

export default router;
