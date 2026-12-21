import crypto from 'crypto';
import { ApiError } from './errors.ts';
import { buildServerAuthRedirectUrl, getServerEnv } from './env.ts';

export type InvitableRole = 'hr_admin' | 'employee';
export type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked';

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

export function computeInvitationExpiry(hours?: number, nowMs = Date.now()): string {
  const configured = hours ?? getServerEnv().INVITE_EXPIRY_HOURS;
  const clampedHours = Number.isFinite(configured) && configured >= 1 && configured <= 720 ? configured : 72;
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
      const protocol = cleanHost.startsWith('localhost') || cleanHost.startsWith('127.0.0.1') ? 'http' : 'https';
      return `${protocol}://${cleanHost}${query}`;
    }
  }
  return null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRoleForEmail(role: InvitableRole): string {
  return role === 'hr_admin' ? 'HR / Admin' : 'Employee';
}

export interface SendInvitationEmailInput {
  toEmail: string;
  employeeName: string;
  companyName: string;
  role: InvitableRole;
  inviteUrl: string;
  expiresAt: string;
}

export interface SendInvitationEmailResult {
  sent: boolean;
  provider: 'resend' | 'none';
  reason?: string;
}

export async function sendInvitationEmail(
  input: SendInvitationEmailInput
): Promise<SendInvitationEmailResult> {
  const env = getServerEnv();
  if (!env.RESEND_API_KEY || !env.INVITE_FROM_EMAIL) {
    return {
      sent: false,
      provider: 'none',
      reason: 'Email delivery is not configured (set RESEND_API_KEY and INVITE_FROM_EMAIL).',
    };
  }

  const fromEmail = env.INVITE_FROM_EMAIL.trim();
  const validFrom =
    /^[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+$/.test(fromEmail) ||
    /^.+<\s*[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+\s*>$/.test(fromEmail);
  if (!validFrom) {
    return {
      sent: false,
      provider: 'resend',
      reason: 'INVITE_FROM_EMAIL is not a valid sender email address format.',
    };
  }

  let safeUrl: string;
  try {
    const parsed = new URL(input.inviteUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { sent: false, provider: 'none', reason: 'Invalid invitation link protocol.' };
    }
    safeUrl = parsed.toString();
  } catch {
    return { sent: false, provider: 'none', reason: 'Invalid invitation link URL.' };
  }

  const roleText = formatRoleForEmail(input.role);
  const expiresLabel = new Date(input.expiresAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  });

  const safeName = escapeHtml(input.employeeName);
  const safeCompany = escapeHtml(input.companyName);
  const safeRole = escapeHtml(roleText);
  const safeHref = escapeHtml(safeUrl);
  const safeExpiry = escapeHtml(expiresLabel);

  const subject = `You are invited to join ${input.companyName} on PEOPLORA`;
  const textBody = [
    `Hello ${input.employeeName},`,
    '',
    `You have been invited to join ${input.companyName} on PEOPLORA as ${roleText}.`,
    '',
    'Open the single-use link below to verify your email and set your password:',
    safeUrl,
    '',
    `This invitation expires on ${expiresLabel} IST.`,
    '',
    'If you were not expecting this invitation, you can safely ignore this email.',
  ].join('\n');

  const htmlBody = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#F6F1F3;padding:32px 16px;color:#100B13;">
      <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border-radius:20px;padding:32px;border:1px solid rgba(41,16,31,0.1);">
        <div style="font-size:20px;font-weight:800;letter-spacing:-0.02em;color:#29101F;">PEOPLORA</div>
        <div style="font-size:12px;font-style:italic;color:#b01b67;margin-top:2px;">People. Purpose. Progress.</div>
        <h1 style="font-size:20px;margin:24px 0 8px;color:#100B13;">Join ${safeCompany}</h1>
        <p style="font-size:14px;line-height:1.55;color:#29101F;margin:0 0 16px;">
          Hello ${safeName}, you have been invited to access the <strong>${safeCompany}</strong> workspace as <strong>${safeRole}</strong>.
        </p>
        <p style="font-size:14px;line-height:1.55;color:#29101F;margin:0 0 24px;">
          Use the single-use link below to confirm your work email and set your password:
        </p>
        <a href="${safeHref}" style="display:inline-block;background:#29101F;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;padding:12px 24px;border-radius:12px;">
          Accept invitation
        </a>
        <p style="font-size:12px;line-height:1.5;color:#6E5A66;margin:24px 0 0;">
          This invitation link expires on ${safeExpiry} IST and can only be used once. If the button does not work, copy this URL into your browser:<br />
          <span style="word-break:break-all;color:#007BA7;">${safeHref}</span>
        </p>
      </div>
    </div>
  `;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [input.toEmail],
        subject,
        text: textBody,
        html: htmlBody,
      }),
    });

    if (!response.ok) {
      console.error('[PEOPLORA Invite Email Error] Resend status:', response.status);
      const reason =
        response.status === 401
          ? 'Resend rejected the API key (HTTP 401). Check RESEND_API_KEY.'
          : response.status === 403
          ? 'Resend denied sending (HTTP 403). Verify the INVITE_FROM_EMAIL domain in Resend.'
          : response.status === 422
          ? 'Resend rejected the email payload (HTTP 422). Verify INVITE_FROM_EMAIL and recipient address.'
          : `Email provider rejected the delivery request (HTTP ${response.status}).`;
      return {
        sent: false,
        provider: 'resend',
        reason,
      };
    }

    return { sent: true, provider: 'resend' };
  } catch (err) {
    console.error('[PEOPLORA Invite Email Error]', err instanceof Error ? err.message : 'network error');
    return {
      sent: false,
      provider: 'resend',
      reason: 'Could not reach the email delivery provider.',
    };
  }
}
