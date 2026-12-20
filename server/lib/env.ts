import dotenv from 'dotenv';

dotenv.config();

export interface ServerEnv {
  PORT: number;
  NODE_ENV: string;
  APP_URL: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
}

export function getServerEnv(): ServerEnv {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const supabaseServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const portRaw = Number(process.env.PORT || '3000');

  return {
    PORT: Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 3000,
    NODE_ENV: (process.env.NODE_ENV || 'development').trim(),
    APP_URL: (process.env.APP_URL || '').trim(),
    SUPABASE_URL: supabaseUrl,
    SUPABASE_ANON_KEY: supabaseAnonKey,
    SUPABASE_SERVICE_ROLE_KEY: supabaseServiceRoleKey,
  };
}

export function isSupabaseServerConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY);
}

export function isSupabaseInviteConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}
