import crypto from 'crypto';
import { ApiError } from './errors.ts';
import { buildServerAuthRedirectUrl, getServerEnv } from './env.ts';

export type InvitableRole = 'hr_admin' | 'employee';
export type InvitationStatus =
  | 'pending'
  | 'awaiting_verification'
  | 'accepted'
  | 'expired'
  | 'revoked';

export interface InvitationRowLike {
  status: string;
  expires_at: string;
}

const INVITE_TOKEN_BYTES = 32;
const MIN_TOKEN_LENGTH = 32;
const MAX_TOKEN_LENGTH = 128;
const TOKEN_FORMAT_RE = /^[A-Za-z0-9_-]+$/;
const SAFE_HOST_RE = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;

export function generateInvitationToken(): string {
  return crypto.randomBytes(INVITE_TOKEN_BYTES).toString('base64url');
}

export function isValidInvitationTokenFormat(token: unknown): token is string {
  return (
    typeof token === 'string' &&
    token.length >= MIN_TOKEN_LENGTH &&
    token.length <= MAX_TOKEN_LENGTH &&
    TOKEN_FORMAT_RE.test(token)
  );
}

export function hashInvitationToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function normalizeEmployeeCode(code: string): string {
  return code.trim().toUpperCase();
}

export function computeInvitationExpiry(hours?: number, nowMs = Date.now()): string {
  const configured = hours ?? getServerEnv().INVITE_EXPIRY_HOURS;
  const clampedHours =
    Number.isFinite(configured) && configured >= 1 && configured <= 720 ? configured : 72;
  return new Date(nowMs + clampedHours * 3_600_000).toISOString();
}

export function deriveInvitationStatus(
  row: InvitationRowLike,
  nowMs = Date.now()
): InvitationStatus {
  if (row.status === 'accepted') return 'accepted';
  if (row.status === 'revoked') return 'revoked';
  if (row.status === 'expired') return 'expired';
  const expiresMs = Date.parse(row.expires_at);
  if (Number.isNaN(expiresMs) || expiresMs <= nowMs) {
    return 'expired';
  }
  if (row.status === 'awaiting_verification') {
    return 'awaiting_verification';
  }
  return 'pending';
}

export function assertCanInviteRole(actorRole: string, targetRole: string): InvitableRole {
  const normalizedActor = actorRole === 'owner' ? 'company_owner' : actorRole;

  if (targetRole === 'company_owner' || targetRole === 'owner') {
    throw new ApiError(
      403,
      'Company Owner accounts cannot be created via invitation.',
      'FORBIDDEN_INVITE_ROLE'
    );
  }

  if (targetRole !== 'hr_admin' && targetRole !== 'employee') {
    throw new ApiError(400, 'Invalid invitation role.', 'INVALID_ROLE');
  }

  if (normalizedActor === 'company_owner') {
    return targetRole;
  }

  if (normalizedActor === 'hr_admin') {
    if (targetRole !== 'employee') {
      throw new ApiError(
        403,
        'Only the Company Owner can invite HR / Admin accounts.',
        'FORBIDDEN_INVITE_ROLE'
      );
    }
    return 'employee';
  }

  throw new ApiError(403, 'You do not have permission to send invitations.', 'FORBIDDEN');
}

export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return '***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (local.length <= 2) {
    return `${local[0] || '*'}***@${domain}`;
  }
  return `${local[0]}${'*'.repeat(Math.min(local.length - 2, 4))}${local[local.length - 1]}@${domain}`;
}

export function buildAcceptInviteUrl(rawToken: string, reqHost?: string | null): string | null {
  const query = `/accept-invite?token=${encodeURIComponent(rawToken)}`;
  const configured = buildServerAuthRedirectUrl(query);
  if (configured) return configured;

  if (typeof reqHost === 'string') {
    const cleanHost = reqHost.split(',')[0].trim();
    if (cleanHost && SAFE_HOST_RE.test(cleanHost)) {
      const protocol =
        cleanHost.startsWith('localhost') || cleanHost.startsWith('127.0.0.1') ? 'http' : 'https';
      return `${protocol}://${cleanHost}${query}`;
    }
  }
  return null;
}
