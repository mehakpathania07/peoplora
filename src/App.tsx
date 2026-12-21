import * as React from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import type { AppRoute, PublicRoute } from './types/index.ts';
import { AuthProvider, useAuth } from './hooks/useAuth.tsx';
import { ToastProvider } from './components/ui/toast.tsx';
import { ThemePullCord } from './components/ThemePullCord.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { AuthPage, type AuthMode } from './pages/AuthPage.tsx';
import { AuthCallbackPage } from './pages/AuthCallbackPage.tsx';
import { AcceptInvitePage } from './pages/AcceptInvitePage.tsx';
import { AboutPage } from './pages/AboutPage.tsx';
import { INITIAL_CALLBACK_URL, parseAuthCallbackParams } from './lib/authRedirect.ts';
import { extractInvitationTokenFromUrl } from './lib/inviteShare.ts';
import { TermsPage } from './pages/TermsPage.tsx';
import { PrivacyPage } from './pages/PrivacyPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { EmployeesPage } from './pages/EmployeesPage.tsx';
import { AttendancePage } from './pages/AttendancePage.tsx';
import { LeavesPage } from './pages/LeavesPage.tsx';
import { RecruitmentPage } from './pages/RecruitmentPage.tsx';
import { SalariesPage } from './pages/SalariesPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { CompanySetupPage } from './pages/CompanySetupPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { IOS_EASE } from './lib/motion.ts';
import { ErrorBoundary } from './components/ui/error-boundary.tsx';
import { Button } from './components/ui/button.tsx';
import { Card } from './components/ui/card.tsx';
import { PWAStatusBanner } from './components/PWAStatusBanner.tsx';

type InfoOverlay = 'about' | 'terms' | 'privacy' | null;

interface HistorySnapshot {
  route: AppRoute['key'];
  publicRoute: PublicRoute;
  overlay: InfoOverlay;
}

const APP_ROUTES: AppRoute['key'][] = [
  'dashboard',
  'employees',
  'attendance',
  'leaves',
  'recruitment',
  'salaries',
  'reports',
  'setup',
  'settings',
];

function readInitialSnapshot(): HistorySnapshot {
  const rawPath = typeof window !== 'undefined' ? window.location.pathname : '/';
  const path = rawPath.replace(/\/+$/, '') || '/';
  const callbackParams = parseAuthCallbackParams(INITIAL_CALLBACK_URL);
  if (callbackParams.isCallbackPath || callbackParams.hasAuthParams) {
    return { route: 'dashboard', publicRoute: 'auth-callback', overlay: null };
  }
  if (path === '/accept-invite' || path === '/invite') {
    return { route: 'dashboard', publicRoute: 'accept-invite', overlay: null };
  }
  if (path === '/about') return { route: 'dashboard', publicRoute: 'about', overlay: null };
  if (path === '/terms') return { route: 'dashboard', publicRoute: 'terms', overlay: null };
  if (path === '/privacy') return { route: 'dashboard', publicRoute: 'privacy', overlay: null };
  if (path === '/signup' || path === '/register') return { route: 'dashboard', publicRoute: 'signup', overlay: null };
  if (path === '/forgot-password') return { route: 'dashboard', publicRoute: 'forgot', overlay: null };

  const clean = path.replace(/^\//, '') as AppRoute['key'];
  if (APP_ROUTES.includes(clean)) {
    return { route: clean, publicRoute: 'login', overlay: null };
  }
  return { route: 'dashboard', publicRoute: 'login', overlay: null };
}

function pathForState(isAuthed: boolean, route: AppRoute['key'], publicRoute: PublicRoute, overlay: InfoOverlay): string {
  if (overlay === 'about') return '/about';
  if (overlay === 'terms') return '/terms';
  if (overlay === 'privacy') return '/privacy';
  if (!isAuthed) {
    if (publicRoute === 'auth-callback') return '/auth/callback';
    if (publicRoute === 'accept-invite') return '/accept-invite';
    if (publicRoute === 'about') return '/about';
    if (publicRoute === 'terms') return '/terms';
    if (publicRoute === 'privacy') return '/privacy';
    if (publicRoute === 'signup') return '/signup';
    if (publicRoute === 'forgot') return '/forgot-password';
    if (publicRoute === 'reset') return '/reset-password';
    return '/login';
  }
  return route === 'dashboard' ? '/' : `/${route}`;
}

function PeoploraApp() {
  const { user, workspaceExists, profileError, role, company, loading, isPasswordRecovery, refreshProfile, signOut, clearPasswordRecovery } = useAuth();
  const initial = React.useMemo(() => readInitialSnapshot(), []);

  const [route, setRoute] = React.useState<AppRoute['key']>(initial.route);
  const [publicRoute, setPublicRoute] = React.useState<PublicRoute>(initial.publicRoute);
  const [infoOverlay, setInfoOverlay] = React.useState<InfoOverlay>(initial.overlay);
  const [lastAuthMode, setLastAuthMode] = React.useState<AuthMode>('login');
  const prevAuthedRef = React.useRef<boolean>(false);

  const isAuthedWorkspace = Boolean(user && workspaceExists && !isPasswordRecovery);

  const initialInviteToken = React.useMemo(
    () =>
      extractInvitationTokenFromUrl(INITIAL_CALLBACK_URL) ||
      (typeof window !== 'undefined' ? extractInvitationTokenFromUrl(window.location.href) : ''),
    []
  );

  const pushHistory = React.useCallback(
    (next: HistorySnapshot, authed = isAuthedWorkspace) => {
      if (typeof window === 'undefined') return;
      const targetPath = pathForState(authed, next.route, next.publicRoute, next.overlay);
      const nextUrl =
        next.publicRoute === 'accept-invite' && !next.overlay && window.location.search
          ? `${targetPath}${window.location.search}`
          : targetPath;
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (currentUrl !== nextUrl) {
        window.history.pushState(next, '', nextUrl);
      }
    },
    [isAuthedWorkspace]
  );

  // Support browser back/forward navigation seamlessly
  React.useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const state = event.state as HistorySnapshot | null;
      if (state) {
        setRoute(state.route);
        setPublicRoute(state.publicRoute);
        setInfoOverlay(state.overlay);
      } else {
        const snap = readInitialSnapshot();
        setRoute(snap.route);
        setPublicRoute(snap.publicRoute);
        setInfoOverlay(snap.overlay);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Ensure role-based redirects on login and restrict unauthorized routes.
  // Never overwrite /accept-invite?token=... or /auth/callback when an existing session finishes loading.
  React.useEffect(() => {
    if (isAuthedWorkspace && !prevAuthedRef.current) {
      if (publicRoute !== 'accept-invite' && publicRoute !== 'auth-callback') {
        const target: AppRoute['key'] =
          (role === 'company_owner' || role === 'hr_admin') && company && !company.setup_completed
            ? 'setup'
            : 'dashboard';
        setRoute(target);
        setInfoOverlay(null);
        pushHistory({ route: target, publicRoute: 'login', overlay: null }, true);
      }
    }
    prevAuthedRef.current = isAuthedWorkspace;
  }, [isAuthedWorkspace, role, company, publicRoute, pushHistory]);

  React.useEffect(() => {
    if (role === 'employee' && (route === 'recruitment' || route === 'setup' || route === 'reports')) {
      setRoute('dashboard');
    }
  }, [role, route]);

  React.useEffect(() => {
    if (publicRoute === 'auth-callback' || publicRoute === 'accept-invite') return;
    if (isPasswordRecovery) {
      setPublicRoute('reset');
    } else if (user && !workspaceExists && publicRoute !== 'about' && publicRoute !== 'terms' && publicRoute !== 'privacy') {
      setPublicRoute('workspace');
    }
  }, [isPasswordRecovery, user, workspaceExists, publicRoute]);

  const navigateApp = React.useCallback(
    (nextRoute: AppRoute['key']) => {
      setInfoOverlay(null);
      setRoute(nextRoute);
      pushHistory({ route: nextRoute, publicRoute, overlay: null }, true);
    },
    [pushHistory, publicRoute]
  );

  const openOverlay = React.useCallback(
    (next: Exclude<InfoOverlay, null>) => {
      if (isAuthedWorkspace) {
        setInfoOverlay(next);
        pushHistory({ route, publicRoute, overlay: next }, true);
      } else {
        setPublicRoute(next);
        pushHistory({ route, publicRoute: next, overlay: null }, false);
      }
    },
    [isAuthedWorkspace, pushHistory, publicRoute, route]
  );

  const closeOverlay = React.useCallback(() => {
    if (isAuthedWorkspace) {
      setInfoOverlay(null);
      pushHistory({ route, publicRoute, overlay: null }, true);
    } else {
      const backTarget: PublicRoute = user && !workspaceExists ? 'workspace' : lastAuthMode === 'signup' ? 'signup' : lastAuthMode === 'forgot' ? 'forgot' : 'login';
      setPublicRoute(backTarget);
      pushHistory({ route, publicRoute: backTarget, overlay: null }, false);
    }
  }, [isAuthedWorkspace, lastAuthMode, pushHistory, publicRoute, route, user, workspaceExists]);

  const handleAuthModeChange = React.useCallback(
    (nextMode: AuthMode) => {
      setLastAuthMode(nextMode);
      setPublicRoute(nextMode);
      pushHistory({ route, publicRoute: nextMode, overlay: null }, false);
    },
    [pushHistory, route]
  );

  let viewKey = 'auth';
  let content: React.ReactNode;

  if (loading) {
    viewKey = 'loading';
    content = (
      <div className="min-h-screen peoplora-canvas flex items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.3, ease: IOS_EASE }}
          className="text-center space-y-2"
        >
          <div className="font-display text-2xl font-extrabold tracking-tight text-[#100B13] dark:text-white">
            PEOPLORA
          </div>
          <p className="text-xs italic text-[#b01b67] dark:text-[#F2C9D8]/75">
            People. Purpose. Progress.
          </p>
        </motion.div>
      </div>
    );
  } else if (infoOverlay === 'about' || (!isAuthedWorkspace && publicRoute === 'about')) {
    viewKey = 'about';
    content = (
      <AboutPage
        onBack={closeOverlay}
        onOpenTerms={() => openOverlay('terms')}
        onOpenPrivacy={() => openOverlay('privacy')}
      />
    );
  } else if (infoOverlay === 'terms' || (!isAuthedWorkspace && publicRoute === 'terms')) {
    viewKey = 'terms';
    content = (
      <TermsPage
        onBack={closeOverlay}
        onOpenAbout={() => openOverlay('about')}
        onOpenPrivacy={() => openOverlay('privacy')}
      />
    );
  } else if (infoOverlay === 'privacy' || (!isAuthedWorkspace && publicRoute === 'privacy')) {
    viewKey = 'privacy';
    content = (
      <PrivacyPage
        onBack={closeOverlay}
        onOpenAbout={() => openOverlay('about')}
        onOpenTerms={() => openOverlay('terms')}
      />
    );
  } else if (user && profileError && !workspaceExists && !isPasswordRecovery) {
    viewKey = 'profile-error';
    content = (
      <div className="min-h-screen peoplora-canvas flex items-center justify-center p-6">
        <Card className="max-w-md w-full p-7 text-center space-y-4">
          <div className="font-display text-xl font-bold text-[#100B13] dark:text-white">
            Unable to load workspace
          </div>
          <p className="text-sm text-[#29101F]/70 dark:text-[#F2C9D8]/70">{profileError}</p>
          <div className="flex items-center justify-center gap-2.5 pt-1">
            <Button onClick={() => void refreshProfile()}>Try again</Button>
            <Button variant="outline" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </Card>
      </div>
    );
  } else if (!isAuthedWorkspace && publicRoute === 'auth-callback') {
    viewKey = 'auth-callback';
    content = (
      <AuthCallbackPage
        onGoToSignIn={() => {
          clearPasswordRecovery();
          setPublicRoute('login');
          pushHistory({ route, publicRoute: 'login', overlay: null }, false);
        }}
        onGoToPasswordReset={() => {
          setPublicRoute('reset');
          pushHistory({ route, publicRoute: 'reset', overlay: null }, false);
        }}
        onActivated={() => {
          clearPasswordRecovery();
          setRoute('dashboard');
          setPublicRoute('login');
          pushHistory({ route: 'dashboard', publicRoute: 'login', overlay: null }, true);
        }}
      />
    );
  } else if (publicRoute === 'accept-invite') {
    viewKey = 'accept-invite';
    content = (
      <AcceptInvitePage
        initialToken={initialInviteToken}
        onGoToSignIn={() => {
          clearPasswordRecovery();
          if (isAuthedWorkspace) {
            const target: AppRoute['key'] =
              (role === 'company_owner' || role === 'hr_admin') && company && !company.setup_completed
                ? 'setup'
                : 'dashboard';
            setRoute(target);
            setPublicRoute('login');
            pushHistory({ route: target, publicRoute: 'login', overlay: null }, true);
          } else {
            setPublicRoute('login');
            pushHistory({ route, publicRoute: 'login', overlay: null }, false);
          }
        }}
      />
    );
  } else if (!isAuthedWorkspace) {
    viewKey = 'auth';
    const resolvedMode: AuthMode = isPasswordRecovery
      ? 'reset'
      : user && !workspaceExists
      ? 'workspace'
      : publicRoute === 'signup'
      ? 'signup'
      : publicRoute === 'forgot'
      ? 'forgot'
      : 'login';

    content = (
      <AuthPage
        mode={resolvedMode}
        onModeChange={handleAuthModeChange}
        onOpenAbout={() => openOverlay('about')}
        onOpenTerms={() => openOverlay('terms')}
        onOpenPrivacy={() => openOverlay('privacy')}
        onWorkspaceCreated={() => navigateApp('setup')}
      />
    );
  } else {
    viewKey = 'shell';
    const renderPage = () => {
      switch (route) {
        case 'employees':
          return <EmployeesPage />;
        case 'attendance':
          return <AttendancePage />;
        case 'leaves':
          return <LeavesPage />;
        case 'recruitment':
          return role === 'employee' ? <DashboardPage onNavigate={navigateApp} /> : <RecruitmentPage />;
        case 'salaries':
          return <SalariesPage />;
        case 'reports':
          return role === 'employee' ? <DashboardPage onNavigate={navigateApp} /> : <ReportsPage />;
        case 'setup':
          return role === 'employee' ? (
            <DashboardPage onNavigate={navigateApp} />
          ) : (
            <CompanySetupPage onFinish={() => navigateApp('dashboard')} />
          );
        case 'settings':
          return (
            <SettingsPage
              onOpenAbout={() => openOverlay('about')}
              onOpenTerms={() => openOverlay('terms')}
              onOpenPrivacy={() => openOverlay('privacy')}
            />
          );
        default:
          return <DashboardPage onNavigate={navigateApp} />;
      }
    };

    content = (
      <AppShell
        activeRoute={route}
        onNavigate={navigateApp}
        onOpenAbout={() => openOverlay('about')}
        onOpenTerms={() => openOverlay('terms')}
        onOpenPrivacy={() => openOverlay('privacy')}
      >
        {renderPage()}
      </AppShell>
    );
  }

  return (
    <>
      <ThemePullCord />
      <PWAStatusBanner />
      <AnimatePresence mode="wait">
        <motion.div
          key={viewKey}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.26, ease: IOS_EASE }}
          className="min-h-screen"
        >
          {content}
        </motion.div>
      </AnimatePresence>
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <ToastProvider>
          <AuthProvider>
            <PeoploraApp />
          </AuthProvider>
        </ToastProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
