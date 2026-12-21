import * as React from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  MailCheck,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Button } from '../components/ui/button.tsx';
import { Input, Label } from '../components/ui/input.tsx';
import { ErrorBanner } from '../components/ui/feedback.tsx';
import { IOS_EASE } from '../lib/motion.ts';
import { formatDate, getErrorMessage, roleLabel } from '../lib/utils.ts';
import { getSupabaseClient } from '../lib/supabase.ts';
import { buildAuthRedirectUrl, INITIAL_CALLBACK_URL } from '../lib/authRedirect.ts';
import { extractInvitationTokenFromUrl } from '../lib/inviteShare.ts';
import { useAuth } from '../hooks/useAuth.tsx';
import type { InvitationStatus } from '../types/index.ts';

interface AcceptInvitePageProps {
  onGoToSignIn: () => void;
  initialToken?: string;
}

interface InvitePreview {
  status: InvitationStatus;
  company_name: string;
  role: 'hr_admin' | 'employee';
  expires_at: string;
}

export function AcceptInvitePage({ onGoToSignIn, initialToken }: AcceptInvitePageProps) {
  const { user, refreshProfile, resendVerificationEmail, signOut } = useAuth();
  const token = React.useMemo(() => {
    if (initialToken && initialToken.trim()) return initialToken.trim();
    const fromInitialHref = extractInvitationTokenFromUrl(INITIAL_CALLBACK_URL);
    if (fromInitialHref) return fromInitialHref;
    if (typeof window === 'undefined') return '';
    return extractInvitationTokenFromUrl(window.location.href);
  }, [initialToken]);

  const [checking, setChecking] = React.useState(true);
  const [preview, setPreview] = React.useState<InvitePreview | null>(null);
  const [verifyError, setVerifyError] = React.useState('');

  const [employeeCode, setEmployeeCode] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [submitError, setSubmitError] = React.useState('');

  const [awaitingEmail, setAwaitingEmail] = React.useState<string | null>(null);
  const [claimedCompany, setClaimedCompany] = React.useState('');
  const [claimedRole, setClaimedRole] = React.useState<'hr_admin' | 'employee'>('employee');
  const [resendBusy, setResendBusy] = React.useState(false);
  const [resendNotice, setResendNotice] = React.useState('');
  const [resendError, setResendError] = React.useState('');
  const [activated, setActivated] = React.useState<{
    role: 'hr_admin' | 'employee';
    company_name: string;
    email: string;
  } | null>(null);

  React.useEffect(() => {
    let active = true;
    async function verifyToken() {
      if (!token) {
        setVerifyError(
          'This invitation link is missing its security token. Please open the full invitation link shared with you.'
        );
        setChecking(false);
        return;
      }

      try {
        const res = await fetch(`/api/invitations/verify?token=${encodeURIComponent(token)}`);
        const data = (await res.json().catch(() => ({}))) as Partial<InvitePreview> & {
          error?: string;
        };
        if (!active) return;

        if (!res.ok) {
          setVerifyError(data.error || 'This invitation link is invalid or could not be verified.');
          return;
        }
        setPreview(data as InvitePreview);
      } catch {
        if (!active) return;
        setVerifyError('Unable to reach the server to verify your invitation. Please try again.');
      } finally {
        if (active) setChecking(false);
      }
    }

    void verifyToken();
    return () => {
      active = false;
    };
  }, [token]);

  const releaseClaim = async (claimedEmail: string) => {
    await fetch('/api/invitations/release', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, email: claimedEmail }),
    }).catch(() => undefined);
  };

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedCode = employeeCode.trim().toUpperCase();

    if (!normalizedCode) {
      setSubmitError('Please enter the Employee ID shared with you.');
      return;
    }
    if (password.length < 8) {
      setSubmitError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError('Passwords do not match.');
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setSubmitError('Authentication service is not configured yet. Contact your administrator.');
      return;
    }

    setSubmitting(true);
    let claimed = false;

    try {
      // 1. Validate invitation token + Employee ID safeguard on backend and reserve atomically
      const claimRes = await fetch('/api/invitations/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          employee_code: normalizedCode,
          email: normalizedEmail,
          password,
          confirm_password: confirmPassword,
        }),
      });
      const claimData = (await claimRes.json().catch(() => ({}))) as {
        ok?: boolean;
        claimed_email?: string;
        employee_name?: string;
        company_name?: string;
        role?: 'hr_admin' | 'employee';
        error?: string;
      };

      if (!claimRes.ok) {
        throw new Error(claimData.error || 'Could not validate this invitation.');
      }

      claimed = true;
      const roleAssigned = claimData.role || preview?.role || 'employee';
      const companyName = claimData.company_name || preview?.company_name || 'PEOPLORA Workspace';

      // 2. Register user through Supabase Auth so Supabase sends the email verification link
      const emailRedirectTo = buildAuthRedirectUrl('/auth/callback', { type: 'invite_verify' });
      const { data: signUpData, error: signUpError } = await client.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo,
          data: {
            full_name: claimData.employee_name || normalizedEmail.split('@')[0] || 'Team Member',
            pending_invite: true,
          },
        },
      });

      if (signUpError) {
        await releaseClaim(normalizedEmail);
        claimed = false;
        throw new Error(signUpError.message || 'Could not create your account. Please try again.');
      }

      // Supabase returns empty identities array when email is already registered (anti-enumeration)
      if (signUpData.user && Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0) {
        await releaseClaim(normalizedEmail);
        claimed = false;
        throw new Error(
          'An account with this email address already exists. Please use a different work email address or sign in.'
        );
      }

      // Scrub the single-use invitation token from the address bar right after claiming
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        window.history.replaceState({}, '', '/accept-invite');
      }

      // If Supabase returned an already-verified session (only when confirm-email is disabled),
      // still enforce backend email verification check before activating.
      if (signUpData.session && signUpData.user?.email_confirmed_at) {
        const completeRes = await fetch('/api/invitations/complete', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${signUpData.session.access_token}`,
            'Content-Type': 'application/json',
          },
        });
        const completeData = (await completeRes.json().catch(() => ({}))) as {
          role?: 'hr_admin' | 'employee';
          company_name?: string;
          error?: string;
        };
        if (completeRes.ok) {
          setActivated({
            role: completeData.role || roleAssigned,
            company_name: completeData.company_name || companyName,
            email: normalizedEmail,
          });
          await refreshProfile();
          return;
        }
        await client.auth.signOut().catch(() => undefined);
        throw new Error(completeData.error || 'Could not activate account right now.');
      }

      // Ensure no unverified session remains active
      if (signUpData.session) {
        await client.auth.signOut().catch(() => undefined);
      }

      setClaimedCompany(companyName);
      setClaimedRole(roleAssigned);
      setAwaitingEmail(normalizedEmail);
    } catch (err) {
      if (claimed) {
        await releaseClaim(normalizedEmail);
      }
      setSubmitError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!awaitingEmail) return;
    setResendBusy(true);
    setResendNotice('');
    setResendError('');
    try {
      await resendVerificationEmail(awaitingEmail);
      setResendNotice('A fresh verification email has been sent. Check your inbox and spam folder.');
    } catch (err) {
      setResendError(getErrorMessage(err));
    } finally {
      setResendBusy(false);
    }
  };

  const statusIsBlocked = preview && preview.status !== 'pending';

  return (
    <div className="min-h-screen peoplora-canvas flex items-center justify-center px-4 py-10">
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: IOS_EASE }}
        className="w-full max-w-md rounded-3xl glass-panel p-7 sm:p-9 space-y-5"
      >
        <div className="text-center space-y-1">
          <div className="font-display text-2xl font-extrabold tracking-tight text-[#100B13] dark:text-white">
            PEOPLORA
          </div>
          <p className="text-xs italic text-[#b01b67] dark:text-[#F2C9D8]/80">
            People. Purpose. Progress.
          </p>
        </div>

        <div className="pt-3 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12 space-y-4">
          {checking && (
            <div className="py-6 text-center space-y-3">
              <div className="mx-auto w-11 h-11 rounded-2xl bg-[#007BA7]/10 dark:bg-[#007BA7]/20 flex items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-[#007BA7] dark:text-[#5cc2e6]" />
              </div>
              <h1 className="font-display text-xl font-bold text-[#100B13] dark:text-white">
                Verifying invitation
              </h1>
              <p className="text-sm text-[#29101F]/65 dark:text-[#F2C9D8]/65">
                Checking your secure single-use invitation link...
              </p>
            </div>
          )}

          {!checking && verifyError && (
            <div className="py-2 text-center space-y-3">
              <div className="mx-auto w-11 h-11 rounded-2xl bg-rose-500/12 flex items-center justify-center">
                <AlertCircle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
              </div>
              <h1 className="font-display text-xl font-bold text-[#100B13] dark:text-white">
                Invitation unavailable
              </h1>
              <p className="text-sm text-[#29101F]/72 dark:text-[#F2C9D8]/72 leading-relaxed">
                {verifyError}
              </p>
              <div className="pt-2">
                <Button onClick={onGoToSignIn} className="w-full h-11">
                  Go to Sign In
                </Button>
              </div>
            </div>
          )}

          {!checking && !verifyError && activated && (
            <div className="py-2 text-center space-y-3">
              <div className="mx-auto w-11 h-11 rounded-2xl bg-emerald-500/12 flex items-center justify-center">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <h1 className="font-display text-xl font-bold text-[#100B13] dark:text-white">
                Account activated
              </h1>
              <p className="text-sm text-[#29101F]/72 dark:text-[#F2C9D8]/72 leading-relaxed">
                Your <strong>{roleLabel(activated.role)}</strong> account for{' '}
                <strong>{activated.company_name}</strong> is ready.
              </p>
              <p className="text-xs font-mono text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                {activated.email}
              </p>
              <div className="pt-2">
                <Button onClick={onGoToSignIn} className="w-full h-11">
                  Continue to Dashboard
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {!checking && !verifyError && !activated && awaitingEmail && (
            <div className="py-2 text-center space-y-3">
              <div className="mx-auto w-11 h-11 rounded-2xl bg-emerald-500/12 flex items-center justify-center">
                <MailCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <h1 className="font-display text-xl font-bold text-[#100B13] dark:text-white">
                Verify your email address
              </h1>
              <p className="text-sm text-[#29101F]/72 dark:text-[#F2C9D8]/72 leading-relaxed">
                We sent a verification email to <strong>{awaitingEmail}</strong>. Open the link in
                that email to verify your address and activate your{' '}
                <strong>{roleLabel(claimedRole)}</strong> account for{' '}
                <strong>{claimedCompany}</strong>.
              </p>
              <p className="text-xs text-[#29101F]/58 dark:text-[#F2C9D8]/58">
                Your account will remain inactive until email verification is complete.
              </p>
              {resendNotice && (
                <div className="text-xs text-emerald-700 dark:text-emerald-300">{resendNotice}</div>
              )}
              {resendError && (
                <div className="text-xs text-rose-600 dark:text-rose-400">{resendError}</div>
              )}
              <div className="pt-2 space-y-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={resendBusy}
                  onClick={() => void handleResend()}
                  className="w-full"
                >
                  {resendBusy ? 'Sending...' : 'Resend verification email'}
                </Button>
                <Button type="button" variant="outline" onClick={onGoToSignIn} className="w-full">
                  Back to Sign In
                </Button>
              </div>
            </div>
          )}

          {!checking && !verifyError && !activated && !awaitingEmail && statusIsBlocked && preview && (
            <div className="py-2 text-center space-y-3">
              <div className="mx-auto w-11 h-11 rounded-2xl bg-amber-500/12 flex items-center justify-center">
                {preview.status === 'accepted' ? (
                  <UserCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Clock className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                )}
              </div>
              <h1 className="font-display text-xl font-bold text-[#100B13] dark:text-white">
                {preview.status === 'accepted' && 'Invitation already accepted'}
                {preview.status === 'awaiting_verification' && 'Awaiting email verification'}
                {preview.status === 'expired' && 'Invitation expired'}
                {preview.status === 'revoked' && 'Invitation revoked'}
              </h1>
              <p className="text-sm text-[#29101F]/72 dark:text-[#F2C9D8]/72 leading-relaxed">
                {preview.status === 'accepted' &&
                  `This invitation for ${preview.company_name} has already been used. Please sign in with your work email and password.`}
                {preview.status === 'awaiting_verification' &&
                  `This invitation for ${preview.company_name} has already been claimed and is waiting for email verification. Open the verification email sent to your inbox, or ask your Company Owner or HR administrator for a new link.`}
                {preview.status === 'expired' &&
                  `This invitation for ${preview.company_name} expired on ${formatDate(preview.expires_at)}. Ask your Company Owner or HR administrator to generate a fresh link.`}
                {preview.status === 'revoked' &&
                  `This invitation for ${preview.company_name} is no longer active. Please contact your Company Owner or HR administrator for a new link.`}
              </p>
              <div className="pt-2">
                <Button onClick={onGoToSignIn} className="w-full h-11">
                  Go to Sign In
                </Button>
              </div>
            </div>
          )}

          {!checking && !verifyError && !activated && !awaitingEmail && preview && preview.status === 'pending' && (
            <form onSubmit={handleClaim} className="space-y-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#b01b67] dark:text-[#F2C9D8]/85">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Workspace invitation</span>
                </div>
                <h1 className="font-display text-xl font-bold text-[#100B13] dark:text-white">
                  Join {preview.company_name}
                </h1>
                <p className="text-xs sm:text-sm text-[#29101F]/68 dark:text-[#F2C9D8]/68 leading-relaxed">
                  You have been invited with <strong>{roleLabel(preview.role)}</strong> access.
                  Confirm your Employee ID, enter your own work email, and create a password. We
                  will send a verification email to confirm your address before activation.
                </p>
              </div>

              <div className="rounded-xl border border-[#29101F]/10 dark:border-[#F2C9D8]/14 bg-[#F6F1F3]/60 dark:bg-[#29101F]/35 px-3.5 py-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#29101F]/60 dark:text-[#F2C9D8]/60">Company</span>
                  <span className="font-semibold text-[#100B13] dark:text-white">
                    {preview.company_name}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#29101F]/60 dark:text-[#F2C9D8]/60">Assigned role</span>
                  <span className="font-semibold text-[#100B13] dark:text-white">
                    {roleLabel(preview.role)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#29101F]/60 dark:text-[#F2C9D8]/60">Expires</span>
                  <span className="font-mono text-[#29101F]/80 dark:text-[#F2C9D8]/80">
                    {formatDate(preview.expires_at)}
                  </span>
                </div>
              </div>

              {user?.email && (
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200 flex items-start justify-between gap-3">
                  <span>
                    Currently signed in as <strong>{user.email}</strong>. Sign out first if you are
                    accepting this invitation for a different person.
                  </span>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="shrink-0 font-semibold underline hover:opacity-80 cursor-pointer"
                  >
                    Sign out
                  </button>
                </div>
              )}

              {submitError && <ErrorBanner message={submitError} />}

              <div>
                <Label htmlFor="invite-employee-code">Employee ID</Label>
                <Input
                  id="invite-employee-code"
                  required
                  autoComplete="off"
                  placeholder="Enter your assigned ID (e.g., EMP-002)"
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value)}
                />
                <p className="mt-1 text-[11px] text-[#29101F]/55 dark:text-[#F2C9D8]/55">
                  Ask your Company Owner or HR administrator for your Employee ID if you do not have it.
                </p>
              </div>

              <div>
                <Label htmlFor="invite-email">Your work email</Label>
                <Input
                  id="invite-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@company.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div>
                <Label htmlFor="invite-password">Create password</Label>
                <div className="relative">
                  <Input
                    id="invite-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#29101F]/50 dark:text-[#F2C9D8]/50 hover:text-[#100B13] dark:hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <Label htmlFor="invite-confirm-password">Confirm password</Label>
                <Input
                  id="invite-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>

              <Button type="submit" className="w-full h-11" disabled={submitting}>
                {submitting ? 'Submitting...' : 'Continue & verify email'}
                <ArrowRight className="h-4 w-4" />
              </Button>

              <p className="text-center text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                Already activated?{' '}
                <button
                  type="button"
                  onClick={onGoToSignIn}
                  className="font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </p>
            </form>
          )}
        </div>
      </motion.section>
    </div>
  );
}
