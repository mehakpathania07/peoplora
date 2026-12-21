import dotenv from 'dotenv';

dotenv.config();

export interface ServerEnv {
  PORT: number;
  NODE_ENV: string;
  APP_URL: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  INVITE_EXPIRY_HOURS: number;
  RESEND_API_KEY: string;
  INVITE_FROM_EMAIL: string;
}

export function getServerEnv(): ServerEnv {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const supabaseServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const portRaw = Number(process.env.PORT || '3000');
  const expiryRaw = Number(process.env.INVITE_EXPIRY_HOURS || '72');

  return {
    PORT: Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 3000,
    NODE_ENV: (process.env.NODE_ENV || 'development').trim(),
    APP_URL: (process.env.APP_URL || process.env.VITE_APP_URL || '').trim(),
    SUPABASE_URL: supabaseUrl,
    SUPABASE_ANON_KEY: supabaseAnonKey,
    SUPABASE_SERVICE_ROLE_KEY: supabaseServiceRoleKey,
    INVITE_EXPIRY_HOURS:
      Number.isFinite(expiryRaw) && expiryRaw >= 1 && expiryRaw <= 720 ? expiryRaw : 72,
    RESEND_API_KEY: (process.env.RESEND_API_KEY || '').trim(),
    INVITE_FROM_EMAIL: (process.env.INVITE_FROM_EMAIL || '').trim(),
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

export function isInviteEmailConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.RESEND_API_KEY && env.INVITE_FROM_EMAIL);
}
