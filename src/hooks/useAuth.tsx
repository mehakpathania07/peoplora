import * as React from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { AuthProfileResponse, Company, Employee, UserRole } from '../types/index.ts';
import { getSupabaseClient, initSupabaseClient, isSupabaseClientConfigured } from '../lib/supabase.ts';
import { apiFetch, ApiClientError } from '../lib/api.ts';
import { PRIVACY_VERSION, TERMS_VERSION } from '../lib/legal.ts';
import {
  buildAuthRedirectUrl,
  INITIAL_CALLBACK_URL,
  parseAuthCallbackParams,
  setConfiguredAppUrl,
} from '../lib/authRedirect.ts';
import { applyBrandAccent, resetBrandAccent } from '../lib/brandAccent.ts';

export interface RegisterCompanyPayload {
  company_name: string;
  company_email: string;
  industry: string;
  company_size: string;
  country: string;
  timezone: string;
  owner_name: string;
  owner_phone?: string;
}

export interface SignUpPayload {
  fullName: string;
  email: string;
  password: string;
  termsAccepted: boolean;
  privacyAccepted: boolean;
  companyDraft?: {
    company_name: string;
    company_email: string;
    industry: string;
    company_size: string;
    country: string;
    timezone: string;
  };
}

interface AuthContextValue {
  configured: boolean;
  inviteEnabled: boolean;
  session: Session | null;
  user: User | null;
  company: Company | null;
  employee: Employee | null;
  role: UserRole | null;
  loading: boolean;
  workspaceExists: boolean;
  profileError: string | null;
  isPasswordRecovery: boolean;
  signIn: (
    email: string,
    password: string,
    rememberSession?: boolean,
    expectedRole?: UserRole
  ) => Promise<void>;
  signUp: (payload: SignUpPayload) => Promise<{ needsEmailConfirmation: boolean }>;
  resendVerificationEmail: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  registerCompany: (payload: RegisterCompanyPayload) => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearPasswordRecovery: () => void;
  enterPasswordRecovery: () => void;
  setCallbackProcessing: (active: boolean) => void;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

function isUserEmailConfirmed(user: User | null | undefined): boolean {
  if (!user) return false;
  return Boolean(user.email_confirmed_at || user.confirmed_at);
}

const initialCallbackSnapshot = parseAuthCallbackParams(INITIAL_CALLBACK_URL);
const startedOnVerificationCallback =
  initialCallbackSnapshot.isCallbackPath || initialCallbackSnapshot.hasAuthParams;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [configured, setConfigured] = React.useState(isSupabaseClientConfigured());
  const [inviteEnabled, setInviteEnabled] = React.useState(false);
  const [session, setSession] = React.useState<Session | null>(null);
  const [user, setUser] = React.useState<User | null>(null);
  const [company, setCompany] = React.useState<Company | null>(null);
  const [employee, setEmployee] = React.useState<Employee | null>(null);
  const [workspaceExists, setWorkspaceExists] = React.useState(false);
  const [profileError, setProfileError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = React.useState(
    () =>
      startedOnVerificationCallback &&
      (initialCallbackSnapshot.type === 'recovery' || initialCallbackSnapshot.type === 'invite')
  );
  const verifyingRoleRef = React.useRef(false);
  const callbackProcessingRef = React.useRef(startedOnVerificationCallback);

  const clearAuthState = React.useCallback(() => {
    setSession(null);
    setUser(null);
    setCompany(null);
    setEmployee(null);
    setWorkspaceExists(false);
    resetBrandAccent();
  }, []);

  React.useEffect(() => {
    if (company?.brand_color) {
      applyBrandAccent(company.brand_color, { persist: true });
    }
  }, [company?.brand_color]);

  const persistPendingConsent = React.useCallback(async (activeUser: User) => {
    const meta = activeUser.user_metadata as
      | { terms_version?: string; privacy_version?: string; consented_at?: string }
      | undefined;
    if (!meta?.terms_version || !meta?.privacy_version) return;
    try {
      await apiFetch('/api/consents', {
        method: 'POST',
        body: JSON.stringify({
          terms_version: meta.terms_version,
          privacy_version: meta.privacy_version,
          consented_at: meta.consented_at,
        }),
      });
    } catch {
      // Non-blocking if migration 0005 isn't applied yet or row already exists
    }
  }, []);

  const loadProfile = React.useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setCompany(null);
      setEmployee(null);
      setWorkspaceExists(false);
      return;
    }

    const { data: sessionData } = await client.auth.getSession();
    const activeSession = sessionData.session;

    if (!activeSession) {
      clearAuthState();
      return;
    }

    if (!isUserEmailConfirmed(activeSession.user)) {
      await client.auth.signOut().catch(() => undefined);
      clearAuthState();
      setProfileError('Please verify your email address before accessing your workspace.');
      return;
    }

    setSession(activeSession);
    setUser(activeSession.user);

    await persistPendingConsent(activeSession.user);

    try {
      const profile = await apiFetch<AuthProfileResponse>('/api/auth/me');
      setCompany(profile.company);
      setEmployee(profile.employee);
      setWorkspaceExists(profile.workspace_exists);
      setProfileError(null);
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        (err.status === 401 ||
          err.code === 'EMAIL_NOT_VERIFIED' ||
          err.code === 'ACCOUNT_INACTIVE')
      ) {
        await client.auth.signOut().catch(() => undefined);
        clearAuthState();
        setProfileError(err.status === 401 ? null : err.message);
      } else {
        setProfileError(
          err instanceof Error
            ? err.message
            : 'Unable to load your workspace right now. Please try again.'
        );
      }
    }
  }, [clearAuthState, persistPendingConsent]);

  React.useEffect(() => {
    let mounted = true;
    let unsubscribe: (() => void) | null = null;

    async function bootstrap() {
      let client = getSupabaseClient();
      try {
        const status = await apiFetch<{
          supabaseConfigured: boolean;
          inviteEnabled: boolean;
          appUrl?: string;
          supabaseUrl?: string;
          supabaseAnonKey?: string;
        }>('/api/config/status');

        if (mounted) {
          if (status.appUrl) {
            setConfiguredAppUrl(status.appUrl);
          }
          setInviteEnabled(Boolean(status.inviteEnabled));
          if (!client && status.supabaseConfigured && status.supabaseUrl && status.supabaseAnonKey) {
            client = initSupabaseClient(status.supabaseUrl, status.supabaseAnonKey);
          }
          setConfigured(Boolean(client));
        }
      } catch {
        // Keep whatever static VITE_* config exists
      }

      if (client) {
        const { data: listener } = client.auth.onAuthStateChange((event, nextSession) => {
          if (!mounted) return;
          if (event === 'PASSWORD_RECOVERY') {
            setIsPasswordRecovery(true);
            setSession(nextSession);
            setUser(nextSession?.user ?? null);
            return;
          }
          // Hold off mutating React auth state until server-side role verification or callback completes
          if (verifyingRoleRef.current || callbackProcessingRef.current) {
            if (event === 'SIGNED_OUT') {
              clearAuthState();
            }
            return;
          }
          if (event === 'SIGNED_OUT') {
            clearAuthState();
            setProfileError(null);
            setIsPasswordRecovery(false);
            return;
          }
          if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
            void loadProfile();
            return;
          }
          setSession(nextSession);
          setUser(nextSession?.user ?? null);
        });
        unsubscribe = () => listener.subscription.unsubscribe();

        if (!callbackProcessingRef.current) {
          await loadProfile();
        }
      }

      if (mounted) {
        setLoading(false);
      }
    }

    void bootstrap();

    return () => {
      mounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, [clearAuthState, loadProfile]);

  const signIn = React.useCallback(
    async (
      email: string,
      password: string,
      rememberSession = true,
      expectedRole?: UserRole
    ) => {
      const client = getSupabaseClient();
      if (!client) {
        throw new Error('Supabase is not configured. Please check your environment variables.');
      }
      try {
        if (!rememberSession) {
          sessionStorage.setItem('peoplora-ephemeral-session', '1');
        } else {
          sessionStorage.removeItem('peoplora-ephemeral-session');
        }
      } catch {
        // Ignore storage restrictions
      }

      verifyingRoleRef.current = true;
      try {
        const { data, error } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          if (error.message.toLowerCase().includes('email not confirmed')) {
            throw new Error(
              'Please verify your email address before signing in. Check your inbox for the confirmation link.'
            );
          }
          throw new Error(error.message);
        }

        if (!isUserEmailConfirmed(data.user)) {
          await client.auth.signOut().catch(() => undefined);
          clearAuthState();
          throw new Error(
            'Please verify your email address before signing in. Check your inbox for the confirmation link.'
          );
        }

        if (expectedRole) {
          try {
            const verifyResult = await apiFetch<{
              verified: boolean;
              workspace_exists: boolean;
              role: UserRole | null;
            }>('/api/auth/verify-role', {
              method: 'POST',
              body: JSON.stringify({ expected_role: expectedRole }),
            });

            // If a newly verified Company Owner signs in before their workspace was created
            // (e.g., confirmed email on another device), automatically create it from their draft.
            if (expectedRole === 'company_owner' && !verifyResult.workspace_exists) {
              const meta = data.user?.user_metadata as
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
              const draft = meta?.company_draft;
              if (draft?.company_name && draft.company_name.trim().length >= 2) {
                await apiFetch('/api/workspace/register', {
                  method: 'POST',
                  body: JSON.stringify({
                    company_name: draft.company_name.trim(),
                    company_email: (draft.company_email || data.user?.email || '').trim(),
                    industry: draft.industry || '',
                    company_size: draft.company_size || '20-50',
                    country: draft.country || 'India',
                    timezone: draft.timezone || 'Asia/Kolkata',
                    owner_name: (
                      meta?.full_name ||
                      data.user?.email?.split('@')[0] ||
                      'Owner'
                    ).trim(),
                  }),
                }).catch(() => undefined);
              }
            }
          } catch (verifyErr) {
            await client.auth.signOut().catch(() => undefined);
            clearAuthState();
            setProfileError(null);
            throw verifyErr;
          }
        }

        setProfileError(null);
        await loadProfile();
      } finally {
        verifyingRoleRef.current = false;
      }
    },
    [clearAuthState, loadProfile]
  );

  const signUp = React.useCallback(
    async ({ fullName, email, password, termsAccepted, privacyAccepted, companyDraft }: SignUpPayload) => {
      const client = getSupabaseClient();
      if (!client) {
        throw new Error('Supabase is not configured. Please check your environment variables.');
      }
      if (!termsAccepted || !privacyAccepted) {
        throw new Error('Please accept both the Terms & Conditions and the Privacy Policy to continue.');
      }
      const consentedAt = new Date().toISOString();
      const emailRedirectTo = buildAuthRedirectUrl('/auth/callback', { type: 'signup' });
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo,
          data: {
            full_name: fullName.trim(),
            terms_version: TERMS_VERSION,
            privacy_version: PRIVACY_VERSION,
            consented_at: consentedAt,
            company_draft: companyDraft || null,
          },
        },
      });
      if (error) throw new Error(error.message);

      // Supabase returns a user with empty identities when email confirmation is enabled
      // and the email is already registered (anti-enumeration behavior).
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error(
          'An account with this email already exists. Please sign in or reset your password.'
        );
      }

      if (data.session && isUserEmailConfirmed(data.user)) {
        await apiFetch('/api/consents', {
          method: 'POST',
          body: JSON.stringify({
            terms_version: TERMS_VERSION,
            privacy_version: PRIVACY_VERSION,
            consented_at: consentedAt,
          }),
        }).catch(() => undefined);

        if (companyDraft) {
          await apiFetch('/api/workspace/register', {
            method: 'POST',
            body: JSON.stringify({
              ...companyDraft,
              owner_name: fullName.trim(),
            }),
          });
        }
        await loadProfile();
        return { needsEmailConfirmation: false };
      }

      if (data.session && !isUserEmailConfirmed(data.user)) {
        await client.auth.signOut().catch(() => undefined);
        clearAuthState();
      }

      return { needsEmailConfirmation: true };
    },
    [clearAuthState, loadProfile]
  );

  const resendVerificationEmail = React.useCallback(async (email: string) => {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase is not configured.');
    }
    const emailRedirectTo = buildAuthRedirectUrl('/auth/callback', { type: 'signup' });
    const { error } = await client.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo },
    });
    if (error) throw new Error(error.message);
  }, []);

  const signOut = React.useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return;
    try {
      sessionStorage.removeItem('peoplora-ephemeral-session');
    } catch {
      // Ignore storage restrictions
    }
    await client.auth.signOut();
    clearAuthState();
    setProfileError(null);
    setIsPasswordRecovery(false);
  }, [clearAuthState]);

  const requestPasswordReset = React.useCallback(async (email: string) => {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase is not configured.');
    }
    const redirectTo = buildAuthRedirectUrl('/auth/callback', { type: 'recovery' });
    const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
      redirectTo,
    });
    if (error) throw new Error(error.message);
  }, []);

  const updatePassword = React.useCallback(async (newPassword: string) => {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase is not configured.');
    }
    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) throw new Error(error.message);
    setIsPasswordRecovery(false);
  }, []);

  const registerCompany = React.useCallback(
    async (payload: RegisterCompanyPayload) => {
      await apiFetch<{ company: Company; employee: Employee }>('/api/workspace/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadProfile();
    },
    [loadProfile]
  );

  const setCallbackProcessing = React.useCallback((active: boolean) => {
    callbackProcessingRef.current = active;
  }, []);

  const enterPasswordRecovery = React.useCallback(() => {
    callbackProcessingRef.current = false;
    setIsPasswordRecovery(true);
  }, []);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      configured,
      inviteEnabled,
      session,
      user,
      company,
      employee,
      role: employee?.role ?? null,
      loading,
      workspaceExists,
      profileError,
      isPasswordRecovery,
      signIn,
      signUp,
      resendVerificationEmail,
      signOut,
      requestPasswordReset,
      updatePassword,
      registerCompany,
      refreshProfile: loadProfile,
      clearPasswordRecovery: () => setIsPasswordRecovery(false),
      enterPasswordRecovery,
      setCallbackProcessing,
    }),
    [
      configured,
      inviteEnabled,
      session,
      user,
      company,
      employee,
      loading,
      workspaceExists,
      profileError,
      isPasswordRecovery,
      signIn,
      signUp,
      resendVerificationEmail,
      signOut,
      requestPasswordReset,
      updatePassword,
      registerCompany,
      loadProfile,
      enterPasswordRecovery,
      setCallbackProcessing,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
