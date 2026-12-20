import * as React from 'react';
import {
  LayoutDashboard,
  Users,
  Clock,
  CalendarDays,
  Briefcase,
  ReceiptIndianRupee,
  Building2,
  LogOut,
  Menu,
  X,
  Bell,
  Settings,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import type { AppRoute, NotificationItem } from '../../types/index.ts';
import { useAuth } from '../../hooks/useAuth.tsx';
import { PWAInstallButton } from '../PWAInstallButton.tsx';
import { apiFetch } from '../../lib/api.ts';
import { cn, formatDate, roleLabel } from '../../lib/utils.ts';
import { IOS_EASE, IOS_SPRING } from '../../lib/motion.ts';

interface AppShellProps {
  activeRoute: AppRoute['key'];
  onNavigate: (route: AppRoute['key']) => void;
  onOpenAbout: () => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
  children: React.ReactNode;
}

interface NavItem {
  key: AppRoute['key'];
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: Array<'company_owner' | 'hr_admin' | 'employee'>;
}

const navItems: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['company_owner', 'hr_admin', 'employee'] },
  { key: 'employees', label: 'Employees', icon: Users, roles: ['company_owner', 'hr_admin', 'employee'] },
  { key: 'attendance', label: 'Attendance', icon: Clock, roles: ['company_owner', 'hr_admin', 'employee'] },
  { key: 'leaves', label: 'Leave', icon: CalendarDays, roles: ['company_owner', 'hr_admin', 'employee'] },
  { key: 'recruitment', label: 'Recruitment', icon: Briefcase, roles: ['company_owner', 'hr_admin'] },
  { key: 'salaries', label: 'Salary', icon: ReceiptIndianRupee, roles: ['company_owner', 'hr_admin', 'employee'] },
  { key: 'setup', label: 'Company Setup', icon: Building2, roles: ['company_owner', 'hr_admin'] },
  { key: 'settings', label: 'Settings', icon: Settings, roles: ['company_owner', 'hr_admin', 'employee'] },
];

export function AppShell({
  activeRoute,
  onNavigate,
  onOpenAbout,
  onOpenTerms,
  onOpenPrivacy,
  children,
}: AppShellProps) {
  const { company, employee, role, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [scrolled, setScrolled] = React.useState(false);
  const [notifications, setNotifications] = React.useState<NotificationItem[]>([]);

  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const visibleNav = navItems.filter((item) => (role ? item.roles.includes(role) : false));
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const loadNotifications = React.useCallback(async () => {
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(res.notifications || []);
    } catch {
      // Quietly fail if notifications can't refresh
    }
  }, []);

  React.useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleMarkAllRead = async () => {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch {
      // Ignore
    }
  };

  const activeLabel = navItems.find((n) => n.key === activeRoute)?.label || 'Dashboard';

  const renderSidebarContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full">
      <div className="px-5 py-5 border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12">
        <div className="font-display text-lg font-extrabold tracking-tight text-[#100B13] dark:text-white">
          PEOPLORA
        </div>
        <p className="text-[11px] text-[#29101F]/60 dark:text-[#F2C9D8]/60 mt-0.5 truncate">
          {company?.name || 'People. Purpose. Progress.'}
        </p>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Main navigation">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = activeRoute === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                onNavigate(item.key);
                if (isMobile) setMobileOpen(false);
              }}
              className={cn(
                'relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap active:scale-[0.98] cursor-pointer',
                active
                  ? 'text-white'
                  : 'text-[#29101F]/80 dark:text-[#F6F1F3]/80 hover:bg-[#F2C9D8]/35 dark:hover:bg-[#29101F]/80 hover:text-[#100B13] dark:hover:text-white'
              )}
            >
              {active && !isMobile && (
                <motion.span
                  layoutId="sidebar-active-pill"
                  transition={IOS_SPRING}
                  className="absolute inset-0 rounded-xl bg-[#FF2D95] shadow-sm shadow-[#FF2D95]/25"
                />
              )}
              {active && isMobile && (
                <span className="absolute inset-0 rounded-xl bg-[#FF2D95] shadow-sm" />
              )}
              <Icon className="h-4 w-4 shrink-0 relative z-10" />
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12 space-y-2">
        <div className="px-2.5 py-2">
          <div className="text-sm font-medium text-[#100B13] dark:text-white truncate">
            {employee?.full_name || 'User'}
          </div>
          <div className="text-[11px] text-[#29101F]/60 dark:text-[#F2C9D8]/60 truncate">
            {role ? roleLabel(role) : ''} · {employee?.employee_code || ''}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#29101F]/75 dark:text-[#F2C9D8]/75 hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-300 transition-colors active:scale-[0.98] cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen peoplora-canvas flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 border-r border-[#29101F]/10 dark:border-[#F2C9D8]/12 bg-white/75 dark:bg-[#140c17]/85 backdrop-blur-xl sticky top-0 h-screen">
        {renderSidebarContent(false)}
      </aside>

      {/* Smooth iOS-style Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="fixed inset-0 bg-[#100B13]/50 backdrop-blur-xs"
              onClick={() => setMobileOpen(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 36, mass: 0.9 }}
              className="relative z-10 w-68 max-w-[82vw] bg-white/96 dark:bg-[#140c17]/96 backdrop-blur-xl h-full border-r border-[#29101F]/10 dark:border-[#F2C9D8]/12 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="absolute top-4 right-3 h-8 w-8 rounded-lg flex items-center justify-center text-[#29101F]/70 dark:text-[#F2C9D8]/70 hover:bg-[#29101F]/8 dark:hover:bg-white/10 active:scale-[0.95] transition-all cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
              {renderSidebarContent(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Right padding reserves breathing room for the hanging pull-cord switch */}
        <header
          className={cn(
            'shrink-0 pl-4 sm:pl-6 lg:pl-8 pr-14 sm:pr-20 border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12 bg-white/75 dark:bg-[#140c17]/80 backdrop-blur-xl flex items-center justify-between gap-4 sticky top-0 z-30 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
            scrolled ? 'h-12 shadow-sm' : 'h-14'
          )}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden h-9 w-9 rounded-lg flex items-center justify-center text-[#100B13] dark:text-white hover:bg-[#29101F]/8 dark:hover:bg-white/10 active:scale-[0.95] transition-all cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#29101F]/55 dark:text-[#F2C9D8]/55 truncate">
                {company?.name}
              </span>
              <span className="hidden sm:inline text-[#29101F]/35 dark:text-[#F2C9D8]/35">/</span>
              <span className="font-display font-semibold text-[#100B13] dark:text-white whitespace-nowrap truncate">
                {activeLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next) void loadNotifications();
                }}
                aria-label="Notifications"
                className="relative h-9 w-9 rounded-lg flex items-center justify-center text-[#29101F]/75 dark:text-[#F2C9D8]/80 hover:bg-[#29101F]/8 dark:hover:bg-white/10 active:scale-[0.95] transition-all cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#FF2D95] text-white text-[9px] font-semibold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.96 }}
                    transition={{ duration: 0.18, ease: IOS_EASE }}
                    className="fixed sm:absolute right-12 sm:right-0 top-14 sm:top-11 w-[calc(100vw-4rem)] sm:w-80 rounded-2xl bg-white/95 dark:bg-[#1a101d]/95 backdrop-blur-xl border border-[#29101F]/12 dark:border-[#F2C9D8]/16 shadow-2xl z-40 overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12 flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#100B13] dark:text-white">Notifications</span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleMarkAllRead()}
                          className="text-[11px] font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline cursor-pointer"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                      {notifications.length === 0 ? (
                        <p className="px-4 py-8 text-center text-xs text-[#29101F]/55 dark:text-[#F2C9D8]/55">
                          No notifications yet.
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <div key={n.id} className={cn('px-4 py-3 text-xs', !n.is_read && 'bg-[#F2C9D8]/20 dark:bg-[#FF2D95]/8')}>
                            <div className="font-medium text-[#100B13] dark:text-white">{n.title}</div>
                            <div className="text-[#29101F]/65 dark:text-[#F2C9D8]/65 mt-0.5">{n.message}</div>
                            <div className="text-[10px] text-[#29101F]/45 dark:text-[#F2C9D8]/45 mt-1 font-mono">
                              {formatDate(n.created_at)}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeRoute}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: IOS_EASE }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>

        <footer className="mt-auto mb-16 lg:mb-0 px-4 sm:px-6 lg:px-8 py-4 border-t border-[#29101F]/8 dark:border-[#F2C9D8]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#29101F]/55 dark:text-[#F2C9D8]/55">
          <span>© {new Date().getFullYear()} PEOPLORA · People. Purpose. Progress.</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onOpenAbout}
              className="hover:text-[#100B13] dark:hover:text-white hover:underline cursor-pointer"
            >
              About PEOPLORA
            </button>
            <button
              type="button"
              onClick={onOpenTerms}
              className="hover:text-[#100B13] dark:hover:text-white hover:underline cursor-pointer"
            >
              Terms &amp; Conditions
            </button>
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="hover:text-[#100B13] dark:hover:text-white hover:underline cursor-pointer"
            >
              Privacy Policy
            </button>
          </div>
        </footer>

        {/* Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 border-t border-[#29101F]/12 dark:border-[#F2C9D8]/14 bg-white/92 dark:bg-[#140c17]/95 backdrop-blur-xl grid grid-cols-5"
        >
          {[
            { key: 'dashboard' as const, label: 'Home', icon: LayoutDashboard },
            { key: 'employees' as const, label: 'Team', icon: Users },
            { key: 'attendance' as const, label: 'Clock', icon: Clock },
            { key: 'leaves' as const, label: 'Leave', icon: CalendarDays },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onNavigate(item.key)}
                className={cn(
                  'relative flex flex-col items-center justify-center gap-1 text-[10px] font-medium active:scale-[0.94] transition-transform cursor-pointer',
                  active
                    ? 'text-[#FF2D95]'
                    : 'text-[#29101F]/65 dark:text-[#F2C9D8]/65'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-nav-indicator"
                    transition={IOS_SPRING}
                    className="absolute top-0 w-8 h-0.5 rounded-b-full bg-[#FF2D95]"
                  />
                )}
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex flex-col items-center justify-center gap-1 text-[10px] font-medium text-[#29101F]/65 dark:text-[#F2C9D8]/65 active:scale-[0.94] transition-transform cursor-pointer"
          >
            <Menu className="h-4 w-4" />
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
