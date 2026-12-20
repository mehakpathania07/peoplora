import * as React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Settings2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import type { UserRole } from '../types/index.ts';
import { useAuth } from '../hooks/useAuth.tsx';
import { Button } from '../components/ui/button.tsx';
import { Input, Label, Select } from '../components/ui/input.tsx';
import { ErrorBanner } from '../components/ui/feedback.tsx';
import { SetupGuideModal } from '../components/SetupGuideModal.tsx';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { getErrorMessage } from '../lib/utils.ts';
import { PRIVACY_VERSION, TERMS_VERSION } from '../lib/legal.ts';
import { IOS_EASE, IOS_SPRING } from '../lib/motion.ts';

export type AuthMode = 'login' | 'signup' | 'forgot' | 'reset' | 'workspace';

interface AuthPageProps {
  mode?: AuthMode;
  onModeChange?: (mode: AuthMode) => void;
  onOpenAbout?: () => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
  onWorkspaceCreated?: () => void;
}

const ROLE_OPTIONS: Array<{ value: UserRole; label: string }> = [
  { value: 'company_owner', label: 'Company Owner' },
  { value: 'hr_admin', label: 'HR / Admin' },
  { value: 'employee', label: 'Employee' },
];

const COMMON_INDUSTRIES = [
  'Information Technology',
  'Manufacturing',
  'Healthcare',
  'Financial Services',
  'Retail & E-Commerce',
  'Education',
  'Logistics & Supply Chain',
  'Consulting & Services',
  'Other',
];

function PeoploraBrandPanel() {
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: IOS_EASE }}
      aria-label="PEOPLORA"
      className="relative overflow-hidden rounded-3xl border border-[#29101F]/10 dark:border-[#F2C9D8]/14 px-7 py-10 sm:px-10 sm:py-12 lg:px-12 lg:py-16 flex flex-col justify-center bg-gradient-to-br from-white/80 via-[#F8EDF2]/88 to-[#F2C9D8]/40 dark:from-[#29101F]/90 dark:via-[#1B0D19]/92 dark:to-[#100B13] shadow-[0_18px_50px_-28px_rgba(41,16,31,0.18)] dark:shadow-[0_24px_64px_-24px_rgba(0,0,0,0.6)] backdrop-blur-xl"
    >
      {/* Subtle ambient tints — restrained and calm */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -left-20 w-56 h-56 rounded-full bg-[#FF2D95]/10 dark:bg-[#FF2D95]/18 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-16 w-60 h-60 rounded-full bg-[#007BA7]/10 dark:bg-[#007BA7]/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/80 dark:via-[#F2C9D8]/35 to-transparent"
      />

      <div className="relative z-10 max-w-sm space-y-5 lg:space-y-6">
        <div className="space-y-2">
          <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.4rem] font-extrabold tracking-[-0.03em] leading-none text-[#100B13] dark:text-white">
            PEOPLORA
          </h1>
          <p className="text-sm sm:text-base font-medium italic tracking-wide text-[#b01b67] dark:text-[#F2C9D8]">
            People. Purpose. Progress.
          </p>
        </div>

        <div
          aria-hidden="true"
          className="h-px w-12 bg-gradient-to-r from-[#FF2D95]/70 to-[#007BA7]/40"
        />

        <p className="text-[15px] sm:text-base lg:text-[17px] leading-relaxed font-normal text-[#29101F]/78 dark:text-[#F6F1F3]/78">
          Building better workplaces through simpler people management.
        </p>
      </div>
    </motion.section>
  );
}

export function AuthPage({
  mode: controlledMode,
  onModeChange,
  onOpenTerms,
  onOpenPrivacy,
  onWorkspaceCreated,
}: AuthPageProps) {
  const {
    configured,
    user,
    workspaceExists,
    isPasswordRecovery,
    signIn,
    signUp,
    signOut,
    requestPasswordReset,
    updatePassword,
    registerCompany,
  } = useAuth();

  const [internalMode, setInternalMode] = React.useState<AuthMode>(() => {
    if (isPasswordRecovery) return 'reset';
    if (user && !workspaceExists) return 'workspace';
    return controlledMode || 'login';
  });

  const mode: AuthMode = isPasswordRecovery
    ? 'reset'
    : user && !workspaceExists
    ? 'workspace'
    : controlledMode ?? internalMode;

  const [setupOpen, setSetupOpen] = React.useState(false);
  const { canInstall } = usePWAInstall();

  // Sign In role selector (validated strictly by backend against DB role)
  const [selectedRole, setSelectedRole] = React.useState<UserRole>('company_owner');

  // Shared auth fields
  const [fullName, setFullName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [rememberSession, setRememberSession] = React.useState(true);

  // Mandatory legal consent checkboxes (unchecked by default)
  const [termsAccepted, setTermsAccepted] = React.useState(false);
  const [privacyAccepted, setPrivacyAccepted] = React.useState(false);

  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [notice, setNotice] = React.useState('');

  // Company registration fields
  const draftMeta = user?.user_metadata as
    | {
        full_name?: string;
        company_draft?: {
          company_name?: string;
          company_email?: string;
          industry?: string;
          company_size?: string;
          country?: string;
          timezone?: string;
        } | null;
      }
    | undefined;

  const [companyName, setCompanyName] = React.useState(draftMeta?.company_draft?.company_name || '');
  const [companyEmail, setCompanyEmail] = React.useState(
    draftMeta?.company_draft?.company_email || user?.email || ''
  );
  const [industry, setIndustry] = React.useState(
    draftMeta?.company_draft?.industry || 'Information Technology'
  );
  const [companySize, setCompanySize] = React.useState(
    draftMeta?.company_draft?.company_size || '20-50'
  );
  const [country, setCountry] = React.useState(draftMeta?.company_draft?.country || 'India');
  const [timezone] = React.useState(draftMeta?.company_draft?.timezone || 'Asia/Kolkata');
  const [ownerName, setOwnerName] = React.useState(draftMeta?.full_name || '');
  const [ownerPhone, setOwnerPhone] = React.useState('');

  React.useEffect(() => {
    if (draftMeta?.company_draft) {
      if (!companyName && draftMeta.company_draft.company_name) {
        setCompanyName(draftMeta.company_draft.company_name);
      }
      if (!companyEmail && draftMeta.company_draft.company_email) {
        setCompanyEmail(draftMeta.company_draft.company_email);
      }
    }
    if (user?.email && !companyEmail) setCompanyEmail(user.email);
    if (draftMeta?.full_name && !ownerName) setOwnerName(draftMeta.full_name);
  }, [user, draftMeta, companyName, companyEmail, ownerName]);

  const switchMode = (next: AuthMode) => {
    setInternalMode(next);
    onModeChange?.(next);
    setError('');
    setNotice('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const isSignupValid =
    fullName.trim().length >= 2 &&
    email.trim().includes('@') &&
    password.length >= 8 &&
    confirmPassword === password &&
    companyName.trim().length >= 2 &&
    industry.trim().length >= 2 &&
    companySize.trim().length >= 2 &&
    country.trim().length >= 2 &&
    termsAccepted &&
    privacyAccepted;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await signIn(email, password, rememberSession, selectedRole);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!termsAccepted || !privacyAccepted) {
      setError('Both Terms & Conditions and Privacy Policy must be accepted to continue.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const trimmedEmail = email.trim();
      const result = await signUp({
        fullName: fullName.trim(),
        email: trimmedEmail,
        password,
        termsAccepted,
        privacyAccepted,
        companyDraft: {
          company_name: companyName.trim(),
          company_email: trimmedEmail,
          industry,
          company_size: companySize,
          country: country.trim(),
          timezone,
        },
      });
      if (result.needsEmailConfirmation) {
        setNotice(
          'Account created. Please verify your email address, then sign in as Company Owner to launch your workspace.'
        );
        setPassword('');
        setConfirmPassword('');
        setTermsAccepted(false);
        setPrivacyAccepted(false);
      } else if (onWorkspaceCreated) {
        onWorkspaceCreated();
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await requestPasswordReset(email);
      setNotice('If an account exists for that email, a password reset link has been sent.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (password.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await updatePassword(password);
      setNotice('Password updated successfully.');
      switchMode(user && !workspaceExists ? 'workspace' : 'login');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const trimmedCompany = companyName.trim();
    const trimmedEmail = (companyEmail || user?.email || '').trim();
    const trimmedOwner = ownerName.trim();
    const trimmedCountry = country.trim();
    if (trimmedCompany.length < 2) {
      setError('Please enter a valid company or organisation name (at least 2 characters).');
      return;
    }
    if (!trimmedEmail.includes('@')) {
      setError('Please enter a valid company email address.');
      return;
    }
    if (trimmedOwner.length < 2) {
      setError('Please enter the owner full name (at least 2 characters).');
      return;
    }
    if (trimmedCountry.length < 2) {
      setError('Please enter a valid country.');
      return;
    }
    setBusy(true);
    try {
      await registerCompany({
        company_name: trimmedCompany,
        company_email: trimmedEmail,
        industry,
        company_size: companySize,
        country: trimmedCountry,
        timezone,
        owner_name: trimmedOwner,
        owner_phone: ownerPhone.trim(),
      });
      if (onWorkspaceCreated) onWorkspaceCreated();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const needsSetup = !configured;

  return (
    <div className="min-h-screen peoplora-canvas flex items-center justify-center px-4 py-8 sm:px-8 sm:py-10 pr-10 sm:pr-14 lg:px-12 lg:pr-16">
      <div className="w-full max-w-5xl grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-10 items-stretch">
        {/* LEFT SIDE — Minimal PEOPLORA Branding */}
        <div className="md:col-span-5 flex flex-col">
          <PeoploraBrandPanel />
        </div>

        {/* RIGHT SIDE — Clean Authentication Card */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.05, ease: IOS_EASE }}
          aria-label="Authentication"
          className="md:col-span-7 rounded-3xl border border-[#29101F]/10 dark:border-[#F2C9D8]/14 bg-white/88 dark:bg-[#160D19]/90 backdrop-blur-xl shadow-[0_18px_50px_-28px_rgba(41,16,31,0.18)] dark:shadow-[0_24px_64px_-24px_rgba(0,0,0,0.62)] p-6 sm:p-8 lg:p-10 flex flex-col justify-center"
        >
          <div className="w-full max-w-md mx-auto">
            {/* Two Clear Animated Tabs: Sign In / Create Account */}
            {(mode === 'login' || mode === 'signup' || mode === 'forgot') && (
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="mb-6 grid grid-cols-2 p-1 rounded-xl bg-[#F6F1F3] dark:bg-[#29101F]/80 border border-[#29101F]/8 dark:border-[#F2C9D8]/10"
              >
                {(
                  [
                    { key: 'login', label: 'Sign In' },
                    { key: 'signup', label: 'Create Account' },
                  ] as const
                ).map((tab) => {
                  const active = mode === tab.key || (mode === 'forgot' && tab.key === 'login');
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => switchMode(tab.key)}
                      className={`relative py-2.5 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'text-[#100B13] dark:text-white'
                          : 'text-[#29101F]/60 dark:text-[#F2C9D8]/60 hover:text-[#100B13] dark:hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="auth-mode-indicator"
                          transition={IOS_SPRING}
                          className="absolute inset-0 rounded-lg bg-white dark:bg-[#100B13] shadow-xs border border-[#29101F]/5 dark:border-[#F2C9D8]/10"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <AnimatePresence mode="wait">
              <motion.div
                key={mode}
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={{ duration: 0.22, ease: IOS_EASE }}
              >
                <div className="mb-5">
                  <h2 className="font-display text-2xl font-bold tracking-tight text-[#100B13] dark:text-white">
                    {mode === 'login' && 'Welcome back'}
                    {mode === 'signup' && 'Create your workspace'}
                    {mode === 'forgot' && 'Reset password'}
                    {mode === 'reset' && 'Set a new password'}
                    {mode === 'workspace' && 'Finish company setup'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#29101F]/62 dark:text-[#F2C9D8]/62 mt-1">
                    {mode === 'login' && 'Select your role and sign in with your work email.'}
                    {mode === 'signup' && 'Register as Company Owner to set up your organization.'}
                    {mode === 'forgot' && 'We will email a password recovery link to your inbox.'}
                    {mode === 'reset' && 'Choose a new password with at least 8 characters.'}
                    {mode === 'workspace' && 'Confirm your company details to continue.'}
                  </p>
                </div>

                {needsSetup && (
                  <div className="mb-4 rounded-xl border border-amber-600/25 bg-amber-500/8 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start justify-between gap-3">
                    <span>
                      <strong>Setup needed:</strong> Connect Supabase variables and apply migrations <code className="font-mono">0001</code>–<code className="font-mono">0009</code>.
                    </span>
                    <button
                      type="button"
                      onClick={() => setSetupOpen(true)}
                      className="shrink-0 inline-flex items-center gap-1 font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline cursor-pointer"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      Guide
                    </button>
                  </div>
                )}

                {error && <ErrorBanner message={error} className="mb-4" />}

                {notice && (
                  <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-600/25 bg-emerald-500/8 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{notice}</span>
                  </div>
                )}

                {mode === 'login' && (
                  <form onSubmit={handleLogin} className="space-y-4">
                    {/* Role Selector — validated strictly by backend */}
                    <div>
                      <Label className="mb-1.5">Sign in as</Label>
                      <div
                        role="radiogroup"
                        aria-label="Account role"
                        className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F6F1F3]/90 dark:bg-[#29101F]/65 border border-[#29101F]/8 dark:border-[#F2C9D8]/10"
                      >
                        {ROLE_OPTIONS.map((opt) => {
                          const active = selectedRole === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => {
                                setSelectedRole(opt.value);
                                setError('');
                              }}
                              className={`relative py-2 px-1.5 rounded-lg text-[11px] sm:text-xs font-medium transition-colors text-center leading-tight cursor-pointer ${
                                active
                                  ? 'text-white'
                                  : 'text-[#29101F]/70 dark:text-[#F2C9D8]/70 hover:text-[#100B13] dark:hover:text-white'
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="login-role-pill"
                                  transition={IOS_SPRING}
                                  className="absolute inset-0 rounded-lg bg-[#29101F] dark:bg-[#FF2D95] shadow-xs"
                                />
                              )}
                              <span className="relative z-10">{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <Label htmlFor="login-email">Work email</Label>
                      <Input
                        id="login-email"
                        type="email"
                        required
                        autoComplete="email"
                        placeholder="name@company.in"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <Label htmlFor="login-password" className="mb-0">
                          Password
                        </Label>
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-xs font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative">
                        <Input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          placeholder="Enter your password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#29101F]/50 dark:text-[#F2C9D8]/50 hover:text-[#100B13] dark:hover:text-white transition-colors cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-[#29101F]/72 dark:text-[#F2C9D8]/72 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberSession}
                        onChange={(e) => setRememberSession(e.target.checked)}
                        className="rounded accent-[#FF2D95]"
                      />
                      Keep me signed in on this device
                    </label>

                    <Button type="submit" className="w-full h-11" disabled={busy || needsSetup}>
                      {busy ? 'Verifying...' : 'Sign In'}
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </form>
                )}

                {mode === 'signup' && (
                  <form onSubmit={handleSignup} className="space-y-4">
                    {/* Account Details Section */}
                    <div className="space-y-3">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#29101F]/50 dark:text-[#F2C9D8]/50">
                        Account details
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <Label htmlFor="su-name">Full name</Label>
                          <Input
                            id="su-name"
                            required
                            autoComplete="name"
                            placeholder="Your full name"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                          />
                        </div>
                        <div>
                          <Label htmlFor="su-email">Work email</Label>
                          <Input
                            id="su-email"
                            type="email"
                            required
                            autoComplete="email"
                            placeholder="you@company.in"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <Label htmlFor="su-pwd">Password</Label>
                          <div className="relative">
                            <Input
                              id="su-pwd"
                              type={showPassword ? 'text' : 'password'}
                              required
                              minLength={8}
                              autoComplete="new-password"
                              placeholder="Min 8 characters"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              className="pr-9"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((p) => !p)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#29101F]/50 dark:text-[#F2C9D8]/50 cursor-pointer"
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>
                        <div>
                          <Label htmlFor="su-cpwd">Confirm password</Label>
                          <div className="relative">
                            <Input
                              id="su-cpwd"
                              type={showConfirmPassword ? 'text' : 'password'}
                              required
                              minLength={8}
                              autoComplete="new-password"
                              placeholder="Re-enter password"
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              className="pr-9"
                            />
                            <button
                              type="button"
                              onClick={() => setShowConfirmPassword((p) => !p)}
                              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#29101F]/50 dark:text-[#F2C9D8]/50 cursor-pointer"
                            >
                              {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>
                      </div>
                      {confirmPassword && password !== confirmPassword && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400">
                          Passwords do not match.
                        </p>
                      )}
                    </div>

                    {/* Company Details Section */}
                    <div className="space-y-3 pt-3 border-t border-[#29101F]/8 dark:border-[#F2C9D8]/10">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#29101F]/50 dark:text-[#F2C9D8]/50">
                        Company details
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <Label htmlFor="su-cname">Company / organisation name</Label>
                          <Input
                            id="su-cname"
                            required
                            placeholder="Enter your company name"
                            value={companyName}
                            onChange={(e) => setCompanyName(e.target.value)}
                          />
                        </div>
                        <div>
                          <Label htmlFor="su-ind">Industry</Label>
                          <Select
                            id="su-ind"
                            required
                            value={industry}
                            onChange={(e) => setIndustry(e.target.value)}
                          >
                            {COMMON_INDUSTRIES.map((ind) => (
                              <option key={ind} value={ind}>
                                {ind}
                              </option>
                            ))}
                          </Select>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <Label htmlFor="su-size">Company size</Label>
                          <Select
                            id="su-size"
                            required
                            value={companySize}
                            onChange={(e) => setCompanySize(e.target.value)}
                          >
                            <option value="1-19">1–19</option>
                            <option value="20-50">20–50</option>
                            <option value="51-150">51–150</option>
                            <option value="151-300">151–300</option>
                            <option value="301-500">301–500</option>
                            <option value="500+">500+</option>
                          </Select>
                        </div>
                        <div>
                          <Label htmlFor="su-country">Country</Label>
                          <Input
                            id="su-country"
                            required
                            value={country}
                            onChange={(e) => setCountry(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Mandatory Legal Consent */}
                    <div className="space-y-2 pt-1 text-xs text-[#29101F]/78 dark:text-[#F2C9D8]/82">
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={termsAccepted}
                          onChange={(e) => setTermsAccepted(e.target.checked)}
                          className="mt-0.5 accent-[#FF2D95] shrink-0"
                        />
                        <span>
                          I agree to the{' '}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              onOpenTerms();
                            }}
                            className="font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline cursor-pointer"
                          >
                            Terms &amp; Conditions ({TERMS_VERSION})
                          </button>
                          .
                        </span>
                      </label>
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={privacyAccepted}
                          onChange={(e) => setPrivacyAccepted(e.target.checked)}
                          className="mt-0.5 accent-[#FF2D95] shrink-0"
                        />
                        <span>
                          I agree to the{' '}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              onOpenPrivacy();
                            }}
                            className="font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline cursor-pointer"
                          >
                            Privacy Policy ({PRIVACY_VERSION})
                          </button>
                          .
                        </span>
                      </label>
                    </div>

                    <Button
                      type="submit"
                      className="w-full h-11"
                      disabled={busy || needsSetup || !isSignupValid}
                    >
                      {busy ? 'Creating workspace...' : 'Create Account'}
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </form>
                )}

                {mode === 'forgot' && (
                  <form onSubmit={handleForgot} className="space-y-4">
                    <div>
                      <Label htmlFor="forgot-email">Registered work email</Label>
                      <Input
                        id="forgot-email"
                        type="email"
                        required
                        placeholder="name@company.in"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>
                    <Button type="submit" className="w-full h-11" disabled={busy || needsSetup}>
                      {busy ? 'Sending link...' : 'Send reset link'}
                    </Button>
                    <p className="text-xs text-center pt-1">
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline cursor-pointer"
                      >
                        Back to Sign In
                      </button>
                    </p>
                  </form>
                )}

                {mode === 'reset' && (
                  <form onSubmit={handleReset} className="space-y-4">
                    <div>
                      <Label htmlFor="reset-password">New password</Label>
                      <div className="relative">
                        <Input
                          id="reset-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((p) => !p)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#29101F]/50 dark:text-[#F2C9D8]/50 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="reset-confirm">Confirm new password</Label>
                      <Input
                        id="reset-confirm"
                        type="password"
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                      />
                    </div>
                    <Button type="submit" className="w-full h-11" disabled={busy}>
                      {busy ? 'Updating password...' : 'Update password'}
                    </Button>
                  </form>
                )}

                {mode === 'workspace' && (
                  <form onSubmit={handleRegisterWorkspace} className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label htmlFor="ws-owner-name">Owner full name</Label>
                        <Input
                          id="ws-owner-name"
                          required
                          value={ownerName}
                          onChange={(e) => setOwnerName(e.target.value)}
                        />
                      </div>
                      <div>
                        <Label htmlFor="ws-owner-phone">Phone (optional)</Label>
                        <Input
                          id="ws-owner-phone"
                          placeholder="+91 98765 43210"
                          value={ownerPhone}
                          onChange={(e) => setOwnerPhone(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label htmlFor="ws-company-name">Company name</Label>
                        <Input
                          id="ws-company-name"
                          required
                          value={companyName}
                          onChange={(e) => setCompanyName(e.target.value)}
                        />
                      </div>
                      <div>
                        <Label htmlFor="ws-company-email">Company email</Label>
                        <Input
                          id="ws-company-email"
                          type="email"
                          required
                          value={companyEmail}
                          onChange={(e) => setCompanyEmail(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <Label htmlFor="ws-industry">Industry</Label>
                        <Select
                          id="ws-industry"
                          value={industry}
                          onChange={(e) => setIndustry(e.target.value)}
                        >
                          {COMMON_INDUSTRIES.map((ind) => (
                            <option key={ind} value={ind}>
                              {ind}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div>
                        <Label htmlFor="ws-size">Company size</Label>
                        <Select
                          id="ws-size"
                          value={companySize}
                          onChange={(e) => setCompanySize(e.target.value)}
                        >
                          <option value="1-19">1–19</option>
                          <option value="20-50">20–50</option>
                          <option value="51-150">51–150</option>
                          <option value="151-300">151–300</option>
                          <option value="301-500">301–500</option>
                          <option value="500+">500+</option>
                        </Select>
                      </div>
                      <div>
                        <Label htmlFor="ws-country">Country</Label>
                        <Input
                          id="ws-country"
                          required
                          value={country}
                          onChange={(e) => setCountry(e.target.value)}
                        />
                      </div>
                    </div>
                    <Button type="submit" className="w-full h-11 mt-1" disabled={busy}>
                      {busy ? 'Creating workspace...' : 'Launch Company Setup'}
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                    <button
                      type="button"
                      onClick={() => void signOut()}
                      className="w-full text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60 hover:underline pt-1 cursor-pointer"
                    >
                      Sign out and use another account
                    </button>
                  </form>
                )}
              </motion.div>
            </AnimatePresence>

            {/* Small, elegant legal links + conditional install link */}
            <div className="mt-6 pt-4 border-t border-[#29101F]/8 dark:border-[#F2C9D8]/10 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[11px] text-[#29101F]/58 dark:text-[#F2C9D8]/58">
              <button
                type="button"
                onClick={onOpenTerms}
                className="hover:text-[#100B13] dark:hover:text-white hover:underline transition-colors cursor-pointer"
              >
                Terms &amp; Conditions
              </button>
              <span aria-hidden="true" className="text-[#29101F]/25 dark:text-[#F2C9D8]/25">
                ·
              </span>
              <button
                type="button"
                onClick={onOpenPrivacy}
                className="hover:text-[#100B13] dark:hover:text-white hover:underline transition-colors cursor-pointer"
              >
                Privacy Policy
              </button>
              {canInstall && (
                <>
                  <span aria-hidden="true" className="text-[#29101F]/25 dark:text-[#F2C9D8]/25">
                    ·
                  </span>
                  <PWAInstallButton variant="inline" />
                </>
              )}
            </div>
          </div>
        </motion.section>
      </div>

      <SetupGuideModal open={setupOpen} onClose={() => setSetupOpen(false)} />
    </div>
  );
}
