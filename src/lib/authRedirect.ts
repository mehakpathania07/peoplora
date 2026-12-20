export type AuthCallbackType =
  | 'signup'
  | 'email'
  | 'recovery'
  | 'invite'
  | 'email_change'
  | 'magiclink'
  | '';

export interface ParsedAuthCallback {
  pathname: string;
  isCallbackPath: boolean;
  hasAuthParams: boolean;
  code: string;
  tokenHash: string;
  type: AuthCallbackType;
  accessToken: string;
  error: string;
  errorCode: string;
  errorDescription: string;
}

const VALID_TYPES = new Set<AuthCallbackType>([
  'signup',
  'email',
  'recovery',
  'invite',
  'email_change',
  'magiclink',
]);

// Capture the initial URL synchronously before Supabase JS runs detectSessionInUrl
// and strips hash/query tokens from window.location.
export const INITIAL_CALLBACK_URL =
  typeof window !== 'undefined' ? window.location.href : '';

let runtimeAppUrl = '';

export function isLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower === '[::1]';
}

function normalizeHttpOrigin(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

export function setConfiguredAppUrl(url: string): void {
  runtimeAppUrl = normalizeHttpOrigin(url);
}

/**
 * Resolves the public origin for Supabase email confirmation, invite, and password reset redirects.
 * - Uses APP_URL / VITE_APP_URL when configured.
 * - Never returns a localhost URL when running on a non-local (production/preview) origin.
 * - Never hardcodes a production domain.
 */
export function resolveAuthBaseUrl(options?: {
  configuredAppUrl?: string;
  windowOrigin?: string;
  windowHostname?: string;
}): string {
  const winOrigin =
    options?.windowOrigin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  const winHostname =
    options?.windowHostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
  const winIsLocal = winHostname ? isLocalHostname(winHostname) : false;

  const envViteUrl =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_APP_URL
      ? String(import.meta.env.VITE_APP_URL)
      : '';
  const candidate = normalizeHttpOrigin(options?.configuredAppUrl ?? (runtimeAppUrl || envViteUrl));

  if (candidate) {
    try {
      const candidateHost = new URL(candidate).hostname;
      if (!winIsLocal && winHostname && isLocalHostname(candidateHost)) {
        return winOrigin;
      }
      return candidate;
    } catch {
      // Fall through to window origin
    }
  }

  return winOrigin;
}

export function buildAuthRedirectUrl(
  path = '/auth/callback',
  params?: Record<string, string>,
  options?: {
    configuredAppUrl?: string;
    windowOrigin?: string;
    windowHostname?: string;
  }
): string {
  const base = resolveAuthBaseUrl(options);
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (!base) return normalizedPath;

  const url = new URL(normalizedPath, base);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value) url.searchParams.set(key, value);
    }
  }
  return url.toString();
}

export function isAuthCallbackPath(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return clean === '/auth/callback' || clean === '/auth/confirm' || clean === '/verify-email';
}

export function parseAuthCallbackParams(href: string): ParsedAuthCallback {
  const empty: ParsedAuthCallback = {
    pathname: '/',
    isCallbackPath: false,
    hasAuthParams: false,
    code: '',
    tokenHash: '',
    type: '',
    accessToken: '',
    error: '',
    errorCode: '',
    errorDescription: '',
  };

  if (!href) return empty;

  let parsed: URL;
  try {
    parsed = new URL(href, 'http://placeholder.local');
  } catch {
    return empty;
  }

  const query = parsed.searchParams;
  const hashRaw = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
  const hash = new URLSearchParams(hashRaw);

  const pick = (key: string): string => (query.get(key) || hash.get(key) || '').trim();

  const code = pick('code');
  const tokenHash = pick('token_hash');
  const rawType = pick('type').toLowerCase() as AuthCallbackType;
  const type: AuthCallbackType = VALID_TYPES.has(rawType) ? rawType : '';
  const accessToken = pick('access_token');
  const error = pick('error');
  const errorCode = pick('error_code');
  const errorDescription = pick('error_description').replace(/\+/g, ' ');

  const isCallbackPath = isAuthCallbackPath(parsed.pathname);
  const hasAuthParams = Boolean(
    code || tokenHash || accessToken || error || errorCode || errorDescription
  );

  return {
    pathname: parsed.pathname,
    isCallbackPath,
    hasAuthParams,
    code,
    tokenHash,
    type,
    accessToken,
    error,
    errorCode,
    errorDescription,
  };
}

export function mapAuthCallbackError(errorCode: string, errorDescription: string): string {
  const code = errorCode.toLowerCase();
  const desc = errorDescription.toLowerCase();

  if (code === 'otp_expired' || desc.includes('expired')) {
    return 'This verification link has expired or has already been used. Please request a new verification email or try signing in.';
  }
  if (desc.includes('already') || desc.includes('used') || desc.includes('consumed')) {
    return 'This verification link has already been used. If your email is verified, you can sign in now.';
  }
  if (
    code === 'invalid_token' ||
    code === 'bad_jwt' ||
    code === 'access_denied' ||
    desc.includes('invalid')
  ) {
    return 'This verification link is invalid or has expired. Please request a new link and try again.';
  }
  if (errorDescription.trim()) {
    return errorDescription.trim();
  }
  return 'We could not verify this link. It may be invalid or expired. Please request a new verification email.';
}

export function clearAuthCallbackUrl(targetPath = '/auth/callback'): void {
  if (typeof window === 'undefined') return;
  try {
    window.history.replaceState({}, '', targetPath);
  } catch {
    // Ignore history API restrictions
  }
}
