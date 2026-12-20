import { Router } from 'express';
import { asyncHandler, mapDatabaseError } from '../lib/errors.ts';
import { requireSupabaseUser, requireWorkspaceMember } from '../middleware/auth.ts';

const router = Router();

router.get(
  '/notifications',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('company_id', company!.id)
      .eq('employee_id', employee!.id)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) throw mapDatabaseError(error, 'Failed to load notifications.');
    res.json({ notifications: data || [] });
  })
);

router.patch(
  '/notifications/:id/read',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('company_id', company!.id)
      .eq('employee_id', employee!.id)
      .eq('id', req.params.id);

    if (error) throw mapDatabaseError(error, 'Failed to mark notification as read.');
    res.json({ ok: true });
  })
);

router.post(
  '/notifications/read-all',
  requireSupabaseUser,
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { supabase, company, employee } = req.auth!;
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('company_id', company!.id)
      .eq('employee_id', employee!.id)
      .eq('is_read', false);

    if (error) throw mapDatabaseError(error, 'Failed to mark notifications as read.');
    res.json({ ok: true });
  })
);

export default router;
