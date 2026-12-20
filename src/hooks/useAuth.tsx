import * as React from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { AuthProfileResponse, Company, Employee, UserRole } from '../types/index.ts';
import { getSupabaseClient, initSupabaseClient, isSupabaseClientConfigured } from '../lib/supabase.ts';
import { apiFetch, ApiClientError } from '../lib/api.ts';
import { PRIVACY_VERSION, TERMS_VERSION } from '../lib/legal.ts';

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
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  registerCompany: (payload: RegisterCompanyPayload) => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearPasswordRecovery: () => void;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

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
  const [isPasswordRecovery, setIsPasswordRecovery] = React.useState(false);
  const verifyingRoleRef = React.useRef(false);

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
    setSession(activeSession);
    setUser(activeSession?.user ?? null);

    if (!activeSession) {
      setCompany(null);
      setEmployee(null);
      setWorkspaceExists(false);
      return;
    }

    await persistPendingConsent(activeSession.user);

    try {
      const profile = await apiFetch<AuthProfileResponse>('/api/auth/me');
      setCompany(profile.company);
      setEmployee(profile.employee);
      setWorkspaceExists(profile.workspace_exists);
      setProfileError(null);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setCompany(null);
        setEmployee(null);
        setWorkspaceExists(false);
        setProfileError(null);
        await client.auth.signOut().catch(() => undefined);
        setSession(null);
        setUser(null);
      } else {
        setProfileError(
          err instanceof Error
            ? err.message
            : 'Unable to load your workspace right now. Please try again.'
        );
      }
    }
  }, [persistPendingConsent]);

  React.useEffect(() => {
    let mounted = true;
    let unsubscribe: (() => void) | null = null;

    async function bootstrap() {
      let client = getSupabaseClient();
      try {
        const status = await apiFetch<{
          supabaseConfigured: boolean;
          inviteEnabled: boolean;
          supabaseUrl?: string;
          supabaseAnonKey?: string;
        }>('/api/config/status');

        if (mounted) {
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
          }
          setSession(nextSession);
          setUser(nextSession?.user ?? null);
          if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
            if (!verifyingRoleRef.current) {
              void loadProfile();
            }
          } else if (event === 'SIGNED_OUT') {
            setCompany(null);
            setEmployee(null);
            setWorkspaceExists(false);
            setProfileError(null);
            setIsPasswordRecovery(false);
          }
        });
        unsubscribe = () => listener.subscription.unsubscribe();
        await loadProfile();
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
  }, [loadProfile]);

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

      verifyingRoleRef.current = Boolean(expectedRole);
      try {
        const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw new Error(error.message);

        if (expectedRole) {
          try {
            await apiFetch<{ verified: boolean; workspace_exists: boolean; role: UserRole | null }>(
              '/api/auth/verify-role',
              {
                method: 'POST',
                body: JSON.stringify({ expected_role: expectedRole }),
              }
            );
          } catch (verifyErr) {
            await client.auth.signOut().catch(() => undefined);
            setSession(null);
            setUser(null);
            setCompany(null);
            setEmployee(null);
            setWorkspaceExists(false);
            setProfileError(null);
            throw verifyErr;
          }
        }

        await loadProfile();
      } finally {
        verifyingRoleRef.current = false;
      }
    },
    [loadProfile]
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
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/`,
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

      if (data.session) {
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
      }
      return { needsEmailConfirmation: !data.session };
    },
    [loadProfile]
  );

  const signOut = React.useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return;
    await client.auth.signOut();
    setSession(null);
    setUser(null);
    setCompany(null);
    setEmployee(null);
    setWorkspaceExists(false);
    setProfileError(null);
  }, []);

  const requestPasswordReset = React.useCallback(async (email: string) => {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase is not configured.');
    }
    const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/`,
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
      signOut,
      requestPasswordReset,
      updatePassword,
      registerCompany,
      refreshProfile: loadProfile,
      clearPasswordRecovery: () => setIsPasswordRecovery(false),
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
      signOut,
      requestPasswordReset,
      updatePassword,
      registerCompany,
      loadProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
