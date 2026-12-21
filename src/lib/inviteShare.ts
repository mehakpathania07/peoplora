export interface InviteShareInput {
  employeeName: string;
  companyName?: string | null;
  roleLabelText: string;
  inviteUrl: string;
  expiresDate?: string | null;
}

export function isSafeHttpUrl(rawUrl: string | null | undefined): rawUrl is string {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildInviteShareMessage(input: InviteShareInput): string {
  const workspace = input.companyName?.trim() || 'our PEOPLORA workspace';
  const lines = [
    `Hello ${input.employeeName.trim() || 'there'},`,
    '',
    `You have been invited to join ${workspace} on PEOPLORA as ${input.roleLabelText}.`,
    '',
    'Open this single-use link to create your account using your own work email and password:',
    input.inviteUrl,
    '',
    'For security, please confirm your Employee ID (shared separately) when registering and verify your email address to activate your account.',
  ];
  if (input.expiresDate) {
    lines.push('', `This link expires on ${input.expiresDate} and can only be used once.`);
  }
  return lines.join('\n');
}

export function buildWhatsAppInviteShareUrl(input: InviteShareInput): string | null {
  if (!isSafeHttpUrl(input.inviteUrl)) {
    return null;
  }
  const message = buildInviteShareMessage(input);
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
