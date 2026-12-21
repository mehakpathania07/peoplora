export interface InviteShareInput {
  employeeName: string;
  companyName?: string | null;
  roleLabelText: string;
  inviteUrl: string;
  expiresDate?: string | null;
}

const INVITE_TOKEN_FORMAT_RE = /^[A-Za-z0-9_-]{32,128}$/;
const TRAILING_PUNCTUATION_RE = /[.,;:!?)\]}>"']+$/;

export function isValidInviteTokenFormat(token: unknown): token is string {
  return typeof token === 'string' && INVITE_TOKEN_FORMAT_RE.test(token);
}

export function isSafeHttpUrl(rawUrl: string | null | undefined): rawUrl is string {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeCandidateToken(raw: string | null | undefined): string {
  if (!raw) return '';
  let candidate = raw.trim();
  if (!candidate) return '';

  // Handle a single extra round of percent-encoding if a mobile client/proxy encoded query values twice
  if (candidate.includes('%')) {
    try {
      candidate = decodeURIComponent(candidate).trim();
    } catch {
      return '';
    }
  }

  if (INVITE_TOKEN_FORMAT_RE.test(candidate)) {
    return candidate;
  }

  // Strip trailing sentence punctuation occasionally attached when chat apps auto-link URLs
  const stripped = candidate.replace(TRAILING_PUNCTUATION_RE, '');
  if (INVITE_TOKEN_FORMAT_RE.test(stripped)) {
    return stripped;
  }

  return '';
}

/**
 * Safely extracts and validates an invitation token from a full URL, relative path,
 * query string, or hash-rewritten query string. Returns '' when missing or invalid.
 */
export function extractInvitationTokenFromUrl(rawHref: string | null | undefined): string {
  if (!rawHref || typeof rawHref !== 'string') return '';
  const trimmed = rawHref.trim();
  if (!trimmed) return '';

  let parsed: URL;
  try {
    parsed = new URL(trimmed, 'http://placeholder.local');
  } catch {
    return '';
  }

  const queryToken = parsed.searchParams.get('token');
  const fromQuery = normalizeCandidateToken(queryToken);
  if (fromQuery) return fromQuery;

  // Fallback if a redirect or in-app browser placed query parameters inside the hash fragment
  const hashRaw = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
  if (hashRaw) {
    const hashQueryRaw = hashRaw.includes('?') ? hashRaw.slice(hashRaw.indexOf('?') + 1) : hashRaw;
    const hashParams = new URLSearchParams(hashQueryRaw);
    const fromHash = normalizeCandidateToken(hashParams.get('token'));
    if (fromHash) return fromHash;
  }

  return '';
}

export function hasValidInviteTokenInUrl(rawUrl: string | null | undefined): rawUrl is string {
  if (!isSafeHttpUrl(rawUrl)) return false;
  return Boolean(extractInvitationTokenFromUrl(rawUrl));
}

export function buildInviteShareMessage(input: InviteShareInput): string {
  const workspace = input.companyName?.trim() || 'our PEOPLORA workspace';
  const cleanInviteUrl = input.inviteUrl.trim();
  const lines = [
    `Hello ${input.employeeName.trim() || 'there'},`,
    '',
    `You have been invited to join ${workspace} on PEOPLORA as ${input.roleLabelText}.`,
    '',
    'Open this single-use link to create your account using your own work email and password:',
    cleanInviteUrl,
    '',
    'For security, please confirm your Employee ID (shared separately) when registering and verify your email address to activate your account.',
  ];
  if (input.expiresDate) {
    lines.push('', `This link expires on ${input.expiresDate} and can only be used once.`);
  }
  return lines.join('\n');
}

export function buildWhatsAppInviteShareUrl(input: InviteShareInput): string | null {
  if (!hasValidInviteTokenInUrl(input.inviteUrl)) {
    return null;
  }
  const message = buildInviteShareMessage(input);
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

