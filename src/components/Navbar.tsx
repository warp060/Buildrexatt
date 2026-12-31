import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ThemeSelector } from './ThemeSelector';
import {
  Bell,
  Menu,
  LogOut,
  Shield,
  Briefcase,
  GraduationCap,
  Clock,
  Sparkles,
  CheckCheck,
  ArrowLeftRight,
  Crown,
} from 'lucide-react';
import { BuildrexLogo } from './BuildrexLogo';
import { UserRole, NotificationItem } from '../types';

interface NavbarProps {
  onToggleMobileSidebar: () => void;
  currentSectionTitle: string;
  onNavigateTab?: (tabId: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onToggleMobileSidebar, currentSectionTitle, onNavigateTab }) => {
  const {
    user,
    logout,
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    fetchNotifications,
    canSwitchPortal,
    portalMode,
    setPortalMode,
  } = useAuth();
  const { showToast } = useToast();
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [currentTime, setCurrentTime] = useState<string>('');

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setShowProfileMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleNotificationClick = (n: NotificationItem) => {
    markNotificationRead(n.id);
    setShowNotifications(false);

    if (onNavigateTab && n.link) {
      const link = n.link.toLowerCase();
      let targetTab = '';
      if (link.includes('admin/attendance')) targetTab = 'admin-attendance';
      else if (link.includes('admin/work-updates')) targetTab = 'admin-work-updates';
      else if (link.includes('admin/leave-requests') || link.includes('admin/approvals')) targetTab = 'admin-approvals';
      else if (link.includes('admin/audit-logs')) targetTab = 'admin-audit-logs';
      else if (link.includes('my-attendance')) targetTab = 'my-attendance';
      else if (link.includes('work-updates')) targetTab = 'work-updates';
      else if (link.includes('leave-requests')) targetTab = 'leave-requests';

      if (targetTab) {
        onNavigateTab(targetTab);
      }
    }
  };

  const getRoleLabel = (role?: UserRole) => {
    if (role === 'admin') return 'Administrator';
    if (role === 'intern') return 'Intern';
    return 'Employee';
  };

  const getRoleBadge = (role?: UserRole) => {
    if (role === 'admin') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-md border border-purple-200">
          <Shield className="w-3 h-3" /> Admin
        </span>
      );
    }
    if (user?.is_leader) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-gradient-to-r from-amber-50 to-yellow-50 px-2 py-0.5 rounded-md border border-amber-300">
          <Crown className="w-3 h-3 text-amber-600" /> {user.position || 'Leader'}
        </span>
      );
    }
    if (role === 'intern') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
          <GraduationCap className="w-3 h-3" /> Intern
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
        <Briefcase className="w-3 h-3" /> Employee
      </span>
    );
  };

  const handlePortalSwitch = (target: 'member' | 'admin') => {
    setPortalMode(target);
    if (onNavigateTab) {
      onNavigateTab(target === 'admin' ? 'admin-dashboard' : 'dashboard');
    }
  };

  return (
    <header className="sticky top-0 z-30 glass-navbar">
      <div className="flex items-center justify-between gap-2 sm:gap-4 md:gap-8 px-3.5 sm:px-6 h-16 max-w-[1700px] mx-auto w-full">
        {/* Zone 1: Mobile Toggle + Wordmark */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          <button
            onClick={onToggleMobileSidebar}
            className="md:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            aria-label="Toggle navigation drawer"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2.5">
            <BuildrexLogo size="sm" variant="badge" glow={true} />
            <div className="hidden min-[380px]:block">
              <div className="flex items-center gap-0.5 leading-none">
                <span className="text-base font-black tracking-tight text-slate-900 leading-none">
                  BUILDRE
                </span>
                <span className="text-base font-black tracking-tight bg-gradient-to-tr from-purple-600 via-indigo-500 to-cyan-500 bg-clip-text text-transparent leading-none">
                  X
                </span>
              </div>
              <span className="text-[9px] font-bold bg-gradient-to-r from-purple-700 via-indigo-600 to-cyan-600 bg-clip-text text-transparent tracking-wider uppercase block mt-1">
                Workforce OS
              </span>
            </div>
          </div>

          <span className="hidden sm:inline-block text-slate-300 font-light">/</span>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap bg-white/90 px-2.5 py-1 rounded-md border border-slate-200/80 shadow-2xs">
            {currentSectionTitle}
          </span>
        </div>

        {/* Zone 2: Live Clock & Live Status Pill */}
        <div className="hidden lg:flex items-center gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-1.5 font-mono tabular-nums text-slate-700 bg-white/95 px-3 py-1 rounded-lg border border-slate-200/80 shadow-2xs">
            <Clock className="w-3.5 h-3.5 text-brand-accent" />
            <span className="font-semibold">{currentTime}</span>
            <span className="text-slate-300">·</span>
            <span className="text-[11px] text-slate-400 font-sans">Live Sync</span>
          </div>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 pulse-dot" />
            <span>Biometric Core Active</span>
          </div>
        </div>

        {/* Zone 3: Actions (Theme Selector, Leader Portal Switcher, Notifications, Profile) */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Leader-only Portal Switcher (Member/Intern View <-> Admin Panel) */}
          {canSwitchPortal && (
            <div
              className="hidden md:flex items-center p-0.5 rounded-lg bg-slate-900 border border-amber-400/40 shadow-xs"
              role="group"
              aria-label="Leader portal mode switcher"
            >
              <button
                type="button"
                onClick={() => handlePortalSwitch('member')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                  portalMode === 'member'
                    ? 'bg-emerald-500 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="Switch to Member View for Present In/Out & EOD"
              >
                <Clock className="w-3 h-3" />
                <span>My Work</span>
              </button>
              <button
                type="button"
                onClick={() => handlePortalSwitch('admin')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                  portalMode === 'admin'
                    ? 'bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="Switch to Admin Panel for daily team checks"
              >
                <Shield className="w-3 h-3" />
                <span>Admin Panel</span>
              </button>
            </div>
          )}

          {/* Active Verified Role Badge (Static RBAC badge) */}
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100/90 border border-slate-200/80 text-xs shadow-2xs">
            <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Role:</span>
            {getRoleBadge(user?.role)}
          </div>

          {/* Theme Color Selector Pill */}
          <ThemeSelector variant="compact" />

          {/* Notifications Dropdown */}
          <div className="relative" ref={notifRef}>
            <button
              onClick={() => {
                const next = !showNotifications;
                setShowNotifications(next);
                setShowProfileMenu(false);
                if (next) {
                  fetchNotifications();
                }
              }}
              className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-all cursor-pointer border border-slate-200/60 bg-white/70 shadow-2xs"
              aria-label="View notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[9px] font-bold text-white shadow-xs animate-bounce">
                  {unreadCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white/95 backdrop-blur-xl rounded-xl shadow-xl border border-slate-200/90 p-3 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="flex items-center justify-between pb-2.5 px-1 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 tracking-tight">Notifications</span>
                    {unreadCount > 0 ? (
                      <span className="text-[10px] bg-rose-50 text-rose-700 font-semibold px-2 py-0.5 rounded-md border border-rose-200">
                        {unreadCount} new
                      </span>
                    ) : (
                      <span className="text-[10px] bg-slate-100 text-slate-600 font-medium px-2 py-0.5 rounded-md">
                        All caught up
                      </span>
                    )}
                  </div>
                  {unreadCount > 0 && (
                    <button
                      onClick={markAllNotificationsRead}
                      className="text-[11px] text-[#0F5132] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Mark all read
                    </button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 pt-1">
                  {notifications.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      No notifications yet
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => handleNotificationClick(n)}
                        className={`p-2.5 text-left rounded-lg hover:bg-slate-50 transition-colors cursor-pointer my-0.5 ${
                          !n.read_at ? 'bg-emerald-50/60 border border-emerald-100/90' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                          <span className="text-[10px] text-slate-400 font-mono shrink-0">
                            {new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{n.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User Profile & Menu */}
          <div className="relative" ref={profileRef}>
            <button
              onClick={() => {
                setShowProfileMenu(!showProfileMenu);
                setShowNotifications(false);
              }}
              className="flex items-center gap-2 p-1 sm:p-1.5 hover:bg-slate-100 rounded-lg transition-all text-left cursor-pointer border border-slate-200/60 bg-white/70 shadow-2xs"
            >
              <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0 shadow-xs ring-1 ring-slate-200/80">
                {user?.avatar_url ? (
                  <img src={user.avatar_url} alt={user.name} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#0F5132] to-[#0A3822] text-white flex items-center justify-center font-bold text-xs ring-1 ring-emerald-900/20">
                    {user?.name?.slice(0, 2).toUpperCase() || 'BX'}
                  </div>
                )}
              </div>
              <div className="hidden sm:block">
                <p className="text-xs font-bold text-slate-900 leading-none truncate max-w-[110px]">
                  {user?.name}
                </p>
                <p className="text-[10px] text-slate-500 font-mono mt-0.5">{user?.employee_code}</p>
              </div>
            </button>

            {showProfileMenu && (
              <div className="absolute right-0 mt-2 w-64 bg-white/95 backdrop-blur-xl rounded-xl shadow-xl border border-slate-200/90 p-3 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="pb-3 border-b border-slate-100 flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl overflow-hidden shrink-0 shadow-xs ring-1 ring-slate-200/80">
                    {user?.avatar_url ? (
                      <img src={user.avatar_url} alt={user.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-[#0F5132] to-[#0A3822] text-white flex items-center justify-center font-bold text-xs">
                        {user?.name?.slice(0, 2).toUpperCase() || 'BX'}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 truncate">{user?.name}</p>
                    <p className="text-xs text-slate-500 truncate">{user?.email}</p>
                    <div className="mt-1 flex items-center justify-between">
                      {getRoleBadge(user?.role)}
                      <span className="text-[10px] text-slate-400 font-mono">{user?.employee_code}</span>
                    </div>
                  </div>
                </div>

                <div className="py-2 text-[11px] text-slate-500 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Department:</span>
                    <span className="font-semibold text-slate-700">{user?.department_name || 'General'}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Position:</span>
                    <span className="font-medium text-slate-700 truncate max-w-[140px]">{user?.position || 'Member'}</span>
                  </div>
                </div>

                {/* Leader-only Portal Switch inside profile menu (great for mobile & quick access) */}
                {canSwitchPortal && (
                  <div className="py-2.5 border-t border-slate-100">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] uppercase font-bold text-amber-700 tracking-wider flex items-center gap-1">
                        <Crown className="w-3 h-3" /> Leader Switch
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500">
                        {portalMode === 'admin' ? 'Admin Mode' : 'Member Mode'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        handlePortalSwitch(portalMode === 'admin' ? 'member' : 'admin');
                        setShowProfileMenu(false);
                      }}
                      className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold rounded-lg bg-slate-900 text-amber-300 hover:bg-slate-800 border border-amber-400/40 transition-colors cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      {portalMode === 'admin' ? 'Switch to My Work View' : 'Switch to Admin Panel'}
                    </button>
                  </div>
                )}

                {/* Verified Role Information */}
                <div className="md:hidden py-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    Role:
                  </span>
                  {getRoleBadge(user?.role)}
                </div>

                <div className="border-t border-slate-100 pt-2">
                  <button
                    onClick={logout}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
