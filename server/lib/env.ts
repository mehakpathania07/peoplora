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
    APP_URL: (process.env.APP_URL || process.env.VITE_APP_URL || '').trim(),
    SUPABASE_URL: supabaseUrl,
    SUPABASE_ANON_KEY: supabaseAnonKey,
    SUPABASE_SERVICE_ROLE_KEY: supabaseServiceRoleKey,
  };
}

function isLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower === '[::1]';
}

export function getCanonicalAppUrl(env = getServerEnv()): string {
  if (!env.APP_URL) return '';
  try {
    const parsed = new URL(env.APP_URL);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    if (env.NODE_ENV === 'production' && isLocalHostname(parsed.hostname)) {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function buildServerAuthRedirectUrl(
  path = '/auth/callback',
  env = getServerEnv()
): string | undefined {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const canonical = getCanonicalAppUrl(env);
  if (canonical) {
    return `${canonical}${normalizedPath}`;
  }
  if (env.NODE_ENV !== 'production') {
    return `http://localhost:${env.PORT}${normalizedPath}`;
  }
  return undefined;
}

export function isSupabaseServerConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY);
}

export function isSupabaseInviteConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}
