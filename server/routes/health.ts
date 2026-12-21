import { Router } from 'express';
import {
  getCanonicalAppUrl,
  getServerEnv,
  isInviteEmailConfigured,
  isSupabaseInviteConfigured,
  isSupabaseServerConfigured,
} from '../lib/env.ts';

const router = Router();

router.get('/config/status', (_req, res) => {
  const env = getServerEnv();
  const configured = isSupabaseServerConfigured();
  res.json({
    supabaseConfigured: configured,
    inviteEnabled: isSupabaseInviteConfigured(),
    inviteEmailConfigured: isInviteEmailConfigured(),
    appUrl: getCanonicalAppUrl(env),
    // Expose only public browser config (never service_role secret) so client works seamlessly
    // whether variables were set with or without the VITE_ prefix.
    supabaseUrl: configured ? env.SUPABASE_URL : '',
    supabaseAnonKey: configured ? env.SUPABASE_ANON_KEY : '',
  });
});

export default router;
