import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, mapDatabaseError } from '../lib/errors.ts';
import { createId } from '../lib/ids.ts';
import { requireSupabaseUser, requireWorkspaceMember } from '../middleware/auth.ts';

const router = Router();

const consentSchema = z.object({
  terms_version: z.string().trim().min(1).max(32),
  privacy_version: z.string().trim().min(1).max(32),
  consented_at: z.string().optional(),
});

router.get(
  '/consents/me',
  requireSupabaseUser,
  asyncHandler(async (req, res) => {
    const { supabase, userId } = req.auth!;
    const { data, error } = await supabase
      .from('user_consents')
      .select('*')
      .eq('auth_user_id', userId)
      .order('consented_at', { ascending: false });

    if (error) throw mapDatabaseError(error, 'Failed to load consent records.');
    res.json({ consents: data || [] });
  })
);

router.post(
  '/consents',
  requireSupabaseUser,
  asyncHandler(async (req, res) => {
    const { supabase, userId } = req.auth!;
    const input = consentSchema.parse(req.body);
    const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 240) : '';

    const { data: existing } = await supabase
      .from('user_consents')
      .select('*')
      .eq('auth_user_id', userId)
      .eq('terms_version', input.terms_version)
      .eq('privacy_version', input.privacy_version)
      .maybeSingle();

    if (existing) {
      res.json({ consent: existing });
      return;
    }

    const { data, error } = await supabase
      .from('user_consents')
      .insert({
        id: createId('con'),
        auth_user_id: userId,
        terms_version: input.terms_version,
        privacy_version: input.privacy_version,
        consented_at: new Date().toISOString(),
        user_agent: userAgent,
      })
      .select('*')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to record consent.');
    res.status(201).json({ consent: data });
  })
);

router.patch(
  '/auth/preferences',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const body = z.object({ email_notifications: z.boolean() }).parse(req.body);

    const { data, error } = await supabase
      .from('employees')
      .update({ email_notifications: body.email_notifications })
      .eq('company_id', company!.id)
      .eq('id', employee!.id)
      .select('id, email_notifications')
      .single();

    if (error) throw mapDatabaseError(error, 'Failed to update notification preferences.');
    res.json({ preferences: data });
  })
);

export default router;
