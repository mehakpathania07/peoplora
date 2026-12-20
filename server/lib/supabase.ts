import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getServerEnv, isSupabaseInviteConfigured, isSupabaseServerConfigured } from './env.ts';
import { ApiError } from './errors.ts';

export function createUserSupabaseClient(accessToken: string): SupabaseClient {
  if (!isSupabaseServerConfigured()) {
    throw new ApiError(
      503,
      'Supabase is not configured yet. Please add SUPABASE_URL and SUPABASE_ANON_KEY to your environment variables.',
      'SUPABASE_NOT_CONFIGURED'
    );
  }

  const env = getServerEnv();
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

export function createAnonSupabaseClient(): SupabaseClient {
  if (!isSupabaseServerConfigured()) {
    throw new ApiError(
      503,
      'Supabase is not configured yet. Please add SUPABASE_URL and SUPABASE_ANON_KEY to your environment variables.',
      'SUPABASE_NOT_CONFIGURED'
    );
  }
  const env = getServerEnv();
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function createAdminSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseInviteConfigured()) {
    return null;
  }
  const env = getServerEnv();
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
