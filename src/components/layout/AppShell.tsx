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
  BarChart3,
  Trash2,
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
  { key: 'reports', label: 'Reports & Analytics', icon: BarChart3, roles: ['company_owner', 'hr_admin'] },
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

  const handleMarkOneRead = async (n: NotificationItem) => {
    if (n.is_read) return;
    try {
      await apiFetch(`/api/notifications/${n.id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((item) => (item.id === n.id ? { ...item, is_read: true } : item)));
    } catch {
      // Ignore
    }
  };

  const handleDeleteNotification = async (id: string) => {
    try {
      await apiFetch(`/api/notifications/${id}`, { method: 'DELETE' });
      setNotifications((prev) => prev.filter((item) => item.id !== id));
    } catch {
      // Ignore
    }
  };

  const handleClearRead = async () => {
    try {
      await apiFetch('/api/notifications/read', { method: 'DELETE' });
      setNotifications((prev) => prev.filter((item) => !item.is_read));
    } catch {
      // Ignore
    }
  };

  const readCount = notifications.filter((n) => n.is_read).length;

  const activeLabel = navItems.find((n) => n.key === activeRoute)?.label || 'Dashboard';

  const renderSidebarContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full">
      <div className="px-5 py-5 border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12">
        <div className="font-display text-lg font-extrabold tracking-tight text-[#100B13] dark:text-white">
          PEOPLORA
        </div>
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full shrink-0"
            style={{ backgroundColor: 'var(--brand-accent)' }}
          />
          <p className="text-[11px] text-[#29101F]/60 dark:text-[#F2C9D8]/60 truncate">
            {company?.name || 'People. Purpose. Progress.'}
          </p>
        </div>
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
                  ? 'text-[var(--brand-accent-on)]'
                  : 'text-[#29101F]/80 dark:text-[#F6F1F3]/80 hover:bg-[#F2C9D8]/35 dark:hover:bg-[#29101F]/80 hover:text-[#100B13] dark:hover:text-white'
              )}
            >
              {active && !isMobile && (
                <motion.span
                  layoutId="sidebar-active-pill"
                  transition={IOS_SPRING}
                  className="absolute inset-0 rounded-xl brand-pill-active"
                />
              )}
              {active && isMobile && (
                <span className="absolute inset-0 rounded-xl brand-pill-active" />
              )}
              <Icon className="h-4 w-4 shrink-0 relative z-10" />
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12 space-y-2">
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
          className="w-full min-h-[42px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#29101F]/78 dark:text-[#F2C9D8]/78 hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-300 transition-colors active:scale-[0.98] cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] peoplora-canvas flex overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 border-r border-[#29101F]/10 dark:border-[#F2C9D8]/12 glass-surface-chrome sticky top-0 h-screen">
        {renderSidebarContent(false)}
      </aside>

      {/* Smooth iOS Liquid Glass Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-[#100B13]/45 backdrop-blur-xs"
              onClick={() => setMobileOpen(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 36, mass: 0.9 }}
              className="relative z-10 w-72 max-w-[84vw] rounded-r-[28px] glass-surface-chrome h-full border-r pt-[env(safe-area-inset-top)] shadow-2xl overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-3 h-9 w-9 rounded-xl flex items-center justify-center text-[#29101F]/70 dark:text-[#F2C9D8]/75 hover:bg-[#29101F]/8 dark:hover:bg-white/10 active:scale-[0.95] transition-all cursor-pointer"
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
            'shrink-0 pl-3.5 sm:pl-6 lg:pl-8 pr-14 sm:pr-20 pt-[env(safe-area-inset-top)] border-b glass-surface-chrome flex items-center justify-between gap-3 sticky top-0 z-30 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
            scrolled ? 'min-h-[3.25rem] shadow-sm' : 'min-h-[3.5rem]'
          )}
        >
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden h-10 w-10 rounded-xl flex items-center justify-center shrink-0 text-[#100B13] dark:text-white hover:bg-[#29101F]/8 dark:hover:bg-white/10 active:scale-[0.95] transition-all cursor-pointer"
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
                className="relative h-10 w-10 sm:h-9 sm:w-9 rounded-xl flex items-center justify-center text-[#29101F]/78 dark:text-[#F2C9D8]/82 hover:bg-[#29101F]/8 dark:hover:bg-white/10 active:scale-[0.95] transition-all cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[14px] h-[14px] px-0.5 rounded-full brand-accent-badge text-[9px] font-semibold flex items-center justify-center">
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
                    className="fixed sm:absolute left-4 right-4 sm:left-auto sm:right-0 top-[calc(3.9rem+env(safe-area-inset-top))] sm:top-11 sm:w-80 rounded-2xl glass-surface-chrome border shadow-2xl z-40 overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#100B13] dark:text-white">Notifications</span>
                      <div className="flex items-center gap-3">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleMarkAllRead()}
                            className="text-[11px] font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline cursor-pointer"
                          >
                            Mark all read
                          </button>
                        )}
                        {readCount > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleClearRead()}
                            className="text-[11px] font-medium text-[#29101F]/55 dark:text-[#F2C9D8]/55 hover:text-rose-600 cursor-pointer"
                          >
                            Clear read
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
                      {notifications.length === 0 ? (
                        <p className="px-4 py-8 text-center text-xs text-[#29101F]/55 dark:text-[#F2C9D8]/55">
                          No notifications yet.
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            onClick={() => void handleMarkOneRead(n)}
                            className={cn(
                              'px-4 py-3 text-xs flex items-start justify-between gap-2 cursor-pointer hover:bg-[#F2C9D8]/10 dark:hover:bg-white/[0.03] transition-colors',
                              !n.is_read && 'brand-notif-unread'
                            )}
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-[#100B13] dark:text-white">{n.title}</div>
                              <div className="text-[#29101F]/65 dark:text-[#F2C9D8]/65 mt-0.5">{n.message}</div>
                              <div className="text-[10px] text-[#29101F]/45 dark:text-[#F2C9D8]/45 mt-1 font-mono">
                                {formatDate(n.created_at)}
                              </div>
                            </div>
                            <button
                              type="button"
                              aria-label="Delete notification"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteNotification(n.id);
                              }}
                              className="h-7 w-7 rounded-lg shrink-0 inline-flex items-center justify-center text-[#29101F]/40 dark:text-[#F2C9D8]/40 hover:bg-rose-500/10 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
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

        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-28 lg:pb-8">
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

        <footer className="mt-auto mb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:mb-0 px-4 sm:px-6 lg:px-8 py-4 border-t border-[#29101F]/8 dark:border-[#F2C9D8]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#29101F]/55 dark:text-[#F2C9D8]/55">
          <span>© {new Date().getFullYear()} PEOPLORA · People. Purpose. Progress.</span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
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

        {/* Apple-inspired Floating Liquid Glass Mobile Navigation Dock */}
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-[max(0.5rem,env(safe-area-inset-bottom))] inset-x-3 z-30 h-[60px] rounded-[24px] border glass-surface-chrome grid grid-cols-5 items-center px-1.5"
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
                  'relative h-12 rounded-[18px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium active:scale-[0.94] transition-all whitespace-nowrap cursor-pointer',
                  active
                    ? 'brand-accent-text'
                    : 'text-[#29101F]/65 dark:text-[#F2C9D8]/68'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-nav-indicator"
                    transition={IOS_SPRING}
                    className="absolute inset-0 rounded-[18px] brand-nav-mobile-active"
                  />
                )}
                <Icon className="h-[18px] w-[18px] relative z-10" />
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="h-12 rounded-[18px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-[#29101F]/65 dark:text-[#F2C9D8]/68 active:scale-[0.94] transition-all whitespace-nowrap cursor-pointer"
          >
            <Menu className="h-[18px] w-[18px]" />
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
