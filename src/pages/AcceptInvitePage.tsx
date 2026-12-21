import * as React from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Button } from '../components/ui/button.tsx';
import { Input, Label } from '../components/ui/input.tsx';
import { ErrorBanner } from '../components/ui/feedback.tsx';
import { IOS_EASE } from '../lib/motion.ts';
import { formatDate, getErrorMessage, roleLabel } from '../lib/utils.ts';
import type { InvitationStatus } from '../types/index.ts';

interface AcceptInvitePageProps {
  onGoToSignIn: () => void;
}

interface InvitePreview {
  status: InvitationStatus;
  company_name: string;
  employee_name: string;
  masked_email: string;
  role: 'hr_admin' | 'employee';
  expires_at: string;
}

export function AcceptInvitePage({ onGoToSignIn }: AcceptInvitePageProps) {
  const token = React.useMemo(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('token')?.trim() || '';
  }, []);

  const [checking, setChecking] = React.useState(true);
  const [preview, setPreview] = React.useState<InvitePreview | null>(null);
  const [verifyError, setVerifyError] = React.useState('');

  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [submitError, setSubmitError] = React.useState('');
  const [accepted, setAccepted] = React.useState<{
    role: 'hr_admin' | 'employee';
    company_name: string;
    email: string;
  } | null>(null);

  React.useEffect(() => {
    let active = true;
    async function verifyToken() {
      if (!token) {
        setVerifyError('This invitation link is missing its security token. Please open the full link from your invitation.');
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

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (password.length < 8) {
      setSubmitError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          email: email.trim(),
          password,
          confirm_password: confirmPassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        role?: 'hr_admin' | 'employee';
        company_name?: string;
        email?: string;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || 'Could not accept this invitation.');
      }

      // Scrub the single-use token from the browser address bar immediately after acceptance
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        window.history.replaceState({}, '', '/accept-invite');
      }

      setAccepted({
        role: data.role || preview?.role || 'employee',
        company_name: data.company_name || preview?.company_name || 'PEOPLORA Workspace',
        email: data.email || email.trim().toLowerCase(),
      });
    } catch (err) {
      setSubmitError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const statusIsBlocked =
    preview && preview.status !== 'pending';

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

          {!checking && !verifyError && accepted && (
            <div className="py-2 text-center space-y-3">
              <div className="mx-auto w-11 h-11 rounded-2xl bg-emerald-500/12 flex items-center justify-center">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <h1 className="font-display text-xl font-bold text-[#100B13] dark:text-white">
                Account activated
              </h1>
              <p className="text-sm text-[#29101F]/72 dark:text-[#F2C9D8]/72 leading-relaxed">
                Your <strong>{roleLabel(accepted.role)}</strong> account for{' '}
                <strong>{accepted.company_name}</strong> is ready. Sign in on the login page by
                selecting <strong>{roleLabel(accepted.role)}</strong>.
              </p>
              <p className="text-xs font-mono text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                {accepted.email}
              </p>
              <div className="pt-2">
                <Button onClick={onGoToSignIn} className="w-full h-11">
                  Continue to Sign In
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {!checking && !verifyError && !accepted && statusIsBlocked && preview && (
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
                {preview.status === 'expired' && 'Invitation expired'}
                {preview.status === 'revoked' && 'Invitation revoked'}
              </h1>
              <p className="text-sm text-[#29101F]/72 dark:text-[#F2C9D8]/72 leading-relaxed">
                {preview.status === 'accepted' &&
                  `This invitation for ${preview.company_name} has already been used. Please sign in with your work email and password.`}
                {preview.status === 'expired' &&
                  `This invitation for ${preview.company_name} expired on ${formatDate(preview.expires_at)}. Ask your Company Owner or HR administrator to send a fresh invite.`}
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

          {!checking && !verifyError && !accepted && preview && preview.status === 'pending' && (
            <form onSubmit={handleAccept} className="space-y-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#b01b67] dark:text-[#F2C9D8]/85">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Workspace invitation</span>
                </div>
                <h1 className="font-display text-xl font-bold text-[#100B13] dark:text-white">
                  Join {preview.company_name}
                </h1>
                <p className="text-xs sm:text-sm text-[#29101F]/68 dark:text-[#F2C9D8]/68 leading-relaxed">
                  Welcome, <strong>{preview.employee_name}</strong>. You have been invited with{' '}
                  <strong>{roleLabel(preview.role)}</strong> access. Confirm your work email and
                  choose a password to activate your account.
                </p>
              </div>

              <div className="rounded-xl border border-[#29101F]/10 dark:border-[#F2C9D8]/14 bg-[#F6F1F3]/60 dark:bg-[#29101F]/35 px-3.5 py-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#29101F]/60 dark:text-[#F2C9D8]/60">Assigned role</span>
                  <span className="font-semibold text-[#100B13] dark:text-white">
                    {roleLabel(preview.role)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#29101F]/60 dark:text-[#F2C9D8]/60">Invited email</span>
                  <span className="font-mono text-[#100B13] dark:text-white">
                    {preview.masked_email}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#29101F]/60 dark:text-[#F2C9D8]/60">Expires</span>
                  <span className="font-mono text-[#29101F]/80 dark:text-[#F2C9D8]/80">
                    {formatDate(preview.expires_at)}
                  </span>
                </div>
              </div>

              {submitError && <ErrorBanner message={submitError} />}

              <div>
                <Label htmlFor="invite-email">Confirm invited work email</Label>
                <Input
                  id="invite-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="Enter the exact email invited"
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
                {submitting ? 'Activating account...' : 'Accept invitation'}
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
