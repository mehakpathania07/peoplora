import * as React from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Loader2, MailCheck } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuth } from '../hooks/useAuth.tsx';
import { getSupabaseClient } from '../lib/supabase.ts';
import { apiFetch } from '../lib/api.ts';
import {
  clearAuthCallbackUrl,
  INITIAL_CALLBACK_URL,
  mapAuthCallbackError,
  parseAuthCallbackParams,
} from '../lib/authRedirect.ts';
import { Button } from '../components/ui/button.tsx';
import { Input, Label } from '../components/ui/input.tsx';
import { getErrorMessage } from '../lib/utils.ts';
import { IOS_EASE } from '../lib/motion.ts';

interface AuthCallbackPageProps {
  onGoToSignIn: () => void;
  onGoToPasswordReset: () => void;
  onActivated?: () => void;
}

type CallbackStatus = 'verifying' | 'success' | 'error';

export function AuthCallbackPage({
  onGoToSignIn,
  onGoToPasswordReset,
  onActivated,
}: AuthCallbackPageProps) {
  const {
    configured,
    loading,
    resendVerificationEmail,
    enterPasswordRecovery,
    clearPasswordRecovery,
    setCallbackProcessing,
    refreshProfile,
  } = useAuth();

  const [status, setStatus] = React.useState<CallbackStatus>('verifying');
  const [message, setMessage] = React.useState('Verifying your email link...');
  const [verifiedEmail, setVerifiedEmail] = React.useState('');
  const [resendEmail, setResendEmail] = React.useState('');
  const [resendBusy, setResendBusy] = React.useState(false);
  const [resendNotice, setResendNotice] = React.useState('');
  const [resendError, setResendError] = React.useState('');
  const processedRef = React.useRef(false);

  React.useEffect(() => {
    if (loading || processedRef.current) return;
    processedRef.current = true;

    async function processCallback() {
      const params = parseAuthCallbackParams(INITIAL_CALLBACK_URL);
      const client = getSupabaseClient();

      if (params.error || params.errorCode) {
        clearAuthCallbackUrl('/auth/callback');
        clearPasswordRecovery();
        setCallbackProcessing(false);
        setStatus('error');
        setMessage(mapAuthCallbackError(params.errorCode, params.errorDescription || params.error));
        return;
      }

      if (!configured || !client) {
        clearAuthCallbackUrl('/auth/callback');
        clearPasswordRecovery();
        setCallbackProcessing(false);
        setStatus('error');
        setMessage(
          'Supabase authentication is not configured yet. Please check your environment settings and try again.'
        );
        return;
      }

      try {
        let verifiedUser: {
          email?: string | null;
          email_confirmed_at?: string | null;
          user_metadata?: {
            full_name?: string;
            terms_version?: string;
            privacy_version?: string;
            consented_at?: string;
            company_draft?: {
              company_name?: string;
              company_email?: string;
              industry?: string;
              company_size?: string;
              country?: string;
              timezone?: string;
            } | null;
          };
        } | null = null;

        if (params.tokenHash && params.type) {
          const { data, error } = await client.auth.verifyOtp({
            token_hash: params.tokenHash,
            type:
              params.type === 'recovery'
                ? 'recovery'
                : params.type === 'invite'
                ? 'invite'
                : params.type === 'email_change'
                ? 'email_change'
                : params.type === 'magiclink'
                ? 'magiclink'
                : 'email',
          });
          if (error) {
            throw new Error(mapAuthCallbackError(error.code || '', error.message));
          }
          verifiedUser = data.user;
        } else if (params.code) {
          const existing = await client.auth.getSession();
          if (existing.data.session?.user) {
            verifiedUser = existing.data.session.user;
          } else {
            const { data, error } = await client.auth.exchangeCodeForSession(params.code);
            if (error) {
              throw new Error(mapAuthCallbackError(error.code || '', error.message));
            }
            verifiedUser = data.user;
          }
        } else if (params.accessToken) {
          const existing = await client.auth.getSession();
          verifiedUser = existing.data.session?.user ?? null;
          if (!verifiedUser) {
            await new Promise((r) => setTimeout(r, 250));
            const retry = await client.auth.getSession();
            verifiedUser = retry.data.session?.user ?? null;
          }
        } else {
          throw new Error(
            'This verification link is incomplete or invalid. Please open the latest link from your email or request a new one.'
          );
        }

        if (!verifiedUser) {
          throw new Error(
            'This verification link is invalid or has expired. Please request a new verification email.'
          );
        }

        // Scrub sensitive verification tokens from the address bar immediately
        clearAuthCallbackUrl('/auth/callback');

        if (params.type === 'recovery' || params.type === 'invite') {
          enterPasswordRecovery();
          onGoToPasswordReset();
          return;
        }

        // Persist any pending legal consent while the temporary verification session is active
        const meta = verifiedUser.user_metadata;
        if (meta?.terms_version && meta?.privacy_version) {
          await apiFetch('/api/consents', {
            method: 'POST',
            body: JSON.stringify({
              terms_version: meta.terms_version,
              privacy_version: meta.privacy_version,
              consented_at: meta.consented_at,
            }),
          }).catch(() => undefined);
        }

        // Automatically create a new company workspace (Owner signup draft) OR activate a claimed invitation
        let workspaceNote = '';
        const draft = meta?.company_draft;
        const confirmedEmail = verifiedUser.email || '';
        if (draft?.company_name && draft.company_name.trim().length >= 2) {
          try {
            const me = await apiFetch<{ workspace_exists: boolean }>('/api/auth/me');
            if (!me.workspace_exists) {
              await apiFetch('/api/workspace/register', {
                method: 'POST',
                body: JSON.stringify({
                  company_name: draft.company_name.trim(),
                  company_email: (draft.company_email || confirmedEmail).trim(),
                  industry: draft.industry || '',
                  company_size: draft.company_size || '20-50',
                  country: draft.country || 'India',
                  timezone: draft.timezone || 'Asia/Kolkata',
                  owner_name: (meta?.full_name || confirmedEmail.split('@')[0] || 'Owner').trim(),
                }),
              });
            }
            workspaceNote = ` Your workspace "${draft.company_name.trim()}" is ready—sign in as Company Owner to get started.`;
          } catch (regErr) {
            const errMsg = regErr instanceof Error ? regErr.message.toLowerCase() : '';
            if (errMsg.includes('already belongs') || errMsg.includes('workspace_exists')) {
              workspaceNote = ` Your workspace "${draft.company_name.trim()}" is ready—sign in as Company Owner to get started.`;
            } else {
              workspaceNote = ' Sign in as Company Owner to finish creating your workspace.';
            }
          }
        } else {
          try {
            const me = await apiFetch<{ workspace_exists: boolean }>('/api/auth/me');
            if (!me.workspace_exists) {
              const activated = await apiFetch<{
                ok: boolean;
                role: string;
                company_name?: string;
              }>('/api/invitations/complete', { method: 'POST' });
              if (activated?.ok) {
                await refreshProfile();
                setCallbackProcessing(false);
                if (onActivated) {
                  onActivated();
                  return;
                }
                setVerifiedEmail(confirmedEmail);
                setStatus('success');
                setMessage(
                  `Your email is verified and your account is now active${
                    activated.company_name ? ` in ${activated.company_name}` : ''
                  }. You can now sign in.`
                );
                return;
              }
            }
          } catch (inviteErr) {
            const code =
              inviteErr && typeof inviteErr === 'object' && 'code' in inviteErr
                ? String((inviteErr as { code?: unknown }).code || '')
                : '';
            if (code !== 'NO_PENDING_INVITATION') {
              throw inviteErr;
            }
          }
        }

        // Sign out the temporary confirmation session so the user signs in explicitly with their role
        await client.auth.signOut().catch(() => undefined);
        setCallbackProcessing(false);
        setVerifiedEmail(confirmedEmail);
        setStatus('success');
        setMessage(
          workspaceNote
            ? `Your email address has been verified successfully.${workspaceNote}`
            : 'Your email address has been verified successfully. You can now sign in to your PEOPLORA workspace.'
        );
      } catch (err) {
        clearAuthCallbackUrl('/auth/callback');
        await client.auth.signOut().catch(() => undefined);
        clearPasswordRecovery();
        setCallbackProcessing(false);
        setStatus('error');
        setMessage(getErrorMessage(err));
      }
    }

    void processCallback();
  }, [
    clearPasswordRecovery,
    configured,
    enterPasswordRecovery,
    loading,
    onActivated,
    onGoToPasswordReset,
    refreshProfile,
    setCallbackProcessing,
  ]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    setResendError('');
    setResendNotice('');
    setResendBusy(true);
    try {
      await resendVerificationEmail(resendEmail);
      setResendNotice(
        'If an unverified account exists for that email, a fresh verification link has been sent.'
      );
      setResendEmail('');
    } catch (err) {
      setResendError(getErrorMessage(err));
    } finally {
      setResendBusy(false);
    }
  };

  return (
    <div className="min-h-screen peoplora-canvas flex items-center justify-center px-4 py-10">
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: IOS_EASE }}
        className="w-full max-w-md rounded-3xl border border-[#29101F]/10 dark:border-[#F2C9D8]/14 bg-white/88 dark:bg-[#160D19]/90 backdrop-blur-xl shadow-[0_18px_50px_-28px_rgba(41,16,31,0.18)] dark:shadow-[0_24px_64px_-24px_rgba(0,0,0,0.62)] p-7 sm:p-9 space-y-5"
      >
        <div className="text-center space-y-1">
          <div className="font-display text-2xl font-extrabold tracking-tight text-[#100B13] dark:text-white">
            PEOPLORA
          </div>
          <p className="text-xs italic text-[#b01b67] dark:text-[#F2C9D8]/80">
            People. Purpose. Progress.
          </p>
        </div>

        <div className="pt-2 border-t border-[#29101F]/8 dark:border-[#F2C9D8]/10 text-center space-y-3">
          {status === 'verifying' && (
            <>
              <div className="mx-auto w-11 h-11 rounded-2xl bg-[#007BA7]/10 dark:bg-[#007BA7]/20 flex items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-[#007BA7] dark:text-[#5cc2e6]" />
              </div>
              <h1 className="font-display text-xl font-bold text-[#100B13] dark:text-white">
                Verifying your email
              </h1>
              <p className="text-sm text-[#29101F]/68 dark:text-[#F2C9D8]/68">{message}</p>
            </>
          )}

          {status === 'success' && (
            <>
              <div className="mx-auto w-11 h-11 rounded-2xl bg-emerald-500/12 flex items-center justify-center">
                <MailCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <h1 className="font-display text-xl font-bold text-[#100B13] dark:text-white">
                Email verified
              </h1>
              <p className="text-sm text-[#29101F]/72 dark:text-[#F2C9D8]/72 leading-relaxed">
                {message}
              </p>
              {verifiedEmail && (
                <p className="text-xs font-mono text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                  {verifiedEmail}
                </p>
              )}
              <div className="pt-2">
                <Button onClick={onGoToSignIn} className="w-full h-11">
                  Continue to Sign In
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </>
          )}

          {status === 'error' && (
            <>
              <div className="mx-auto w-11 h-11 rounded-2xl bg-rose-500/12 flex items-center justify-center">
                <AlertCircle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
              </div>
              <h1 className="font-display text-xl font-bold text-[#100B13] dark:text-white">
                Verification link issue
              </h1>
              <p className="text-sm text-[#29101F]/72 dark:text-[#F2C9D8]/72 leading-relaxed">
                {message}
              </p>

              <div className="pt-2">
                <Button onClick={onGoToSignIn} className="w-full h-10">
                  Back to Sign In
                </Button>
              </div>

              {configured && (
                <form
                  onSubmit={handleResend}
                  className="pt-4 mt-4 border-t border-[#29101F]/8 dark:border-[#F2C9D8]/10 text-left space-y-2.5"
                >
                  <Label htmlFor="resend-email" className="text-xs">
                    Need a new verification link?
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="resend-email"
                      type="email"
                      required
                      placeholder="name@company.in"
                      value={resendEmail}
                      onChange={(e) => setResendEmail(e.target.value)}
                    />
                    <Button type="submit" variant="secondary" disabled={resendBusy} className="shrink-0">
                      {resendBusy ? 'Sending...' : 'Resend'}
                    </Button>
                  </div>
                  {resendNotice && (
                    <div className="flex items-start gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{resendNotice}</span>
                    </div>
                  )}
                  {resendError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{resendError}</p>
                  )}
                </form>
              )}
            </>
          )}
        </div>
      </motion.section>
    </div>
  );
}
