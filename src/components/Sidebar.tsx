import React from 'react';
import { useAuth } from '../context/AuthContext';
import { ThemeSelector } from './ThemeSelector';
import {
  LayoutDashboard,
  Clock,
  FileCheck2,
  CalendarDays,
  User,
  Users,
  ShieldCheck,
  BarChart3,
  Sliders,
  History,
  X,
  ChevronRight,
  Shield,
  Briefcase,
  GraduationCap,
  Crown,
} from 'lucide-react';
import { BuildrexLogo } from './BuildrexLogo';

interface SidebarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  setCurrentTab,
  isOpenMobile,
  onCloseMobile,
}) => {
  const { user, isAdminMode, canSwitchPortal, portalMode, setPortalMode } = useAuth();
  const isAdmin = isAdminMode;

  const employeeNavItems = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard, badge: null },
    { id: 'my-attendance', label: 'Click to Present', icon: Clock, badge: 'Live' },
    { id: 'work-updates', label: 'Daily Work Report', icon: FileCheck2, badge: null },
    { id: 'work-history', label: 'Work History', icon: History, badge: null },
    { id: 'leave-requests', label: 'Leave & Requests', icon: CalendarDays, badge: null },
    { id: 'profile', label: 'My Profile & ID', icon: User, badge: null },
  ];

  const adminNavItems = [
    { id: 'admin-dashboard', label: 'Executive Hub', icon: LayoutDashboard, badge: null },
    { id: 'admin-attendance', label: 'Attendance Records', icon: Clock, badge: 'Live' },
    { id: 'admin-work-updates', label: 'Work Reviews', icon: FileCheck2, badge: null },
    { id: 'admin-users', label: 'Team Directory', icon: Users, badge: null },
    { id: 'admin-approvals', label: 'Leave Approvals', icon: ShieldCheck, badge: 'Review' },
    { id: 'admin-reports', label: 'Analytics & Export', icon: BarChart3, badge: null },
    { id: 'admin-settings', label: 'Shift Rules & DB', icon: Sliders, badge: null },
  ];

  const navItems = isAdmin ? adminNavItems : employeeNavItems;

  const handleSelectTab = (id: string) => {
    setCurrentTab(id);
    onCloseMobile();
  };

  const getRoleIcon = () => {
    if (user?.role === 'admin') return <Shield className="w-3.5 h-3.5 text-purple-600" />;
    if (user?.is_leader) return <Crown className="w-3.5 h-3.5 text-amber-600" />;
    if (user?.role === 'intern') return <GraduationCap className="w-3.5 h-3.5 text-amber-600" />;
    return <Briefcase className="w-3.5 h-3.5 text-blue-600" />;
  };

  const handlePortalSwitch = (target: 'member' | 'admin') => {
    setPortalMode(target);
    setCurrentTab(target === 'admin' ? 'admin-dashboard' : 'dashboard');
    onCloseMobile();
  };

  const navContent = (
    <div className="flex flex-col h-full bg-white/95 backdrop-blur-md border-r border-slate-200/90 w-64 select-none">
      {/* Brand Header inside Sidebar */}
      <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <BuildrexLogo size="sm" variant="badge" glow={true} />
          <div>
            <div className="flex items-center gap-0.5 leading-none">
              <h2 className="text-sm font-black tracking-tight text-slate-900 leading-none">BUILDRE</h2>
              <span className="text-sm font-black tracking-tight bg-gradient-to-tr from-purple-600 via-indigo-500 to-cyan-500 bg-clip-text text-transparent leading-none">X</span>
            </div>
            <span className="text-[9px] font-bold tracking-wider uppercase block mt-1 bg-gradient-to-r from-purple-700 via-indigo-600 to-cyan-600 bg-clip-text text-transparent">
              FOR BUILDERS • BY BUILDERS
            </span>
          </div>
        </div>
        <button
          onClick={onCloseMobile}
          className="md:hidden p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          aria-label="Close navigation drawer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Leader-only Portal Switcher (Desktop & Mobile Drawer) */}
      {canSwitchPortal && (
        <div className="px-3 pt-3">
          <div className="p-2 rounded-xl bg-slate-900 border border-amber-400/35 shadow-sm">
            <div className="flex items-center justify-between px-1 mb-1.5">
              <span className="text-[9px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                <Crown className="w-3 h-3" /> Leader Portal Switch
              </span>
              <span className="text-[9px] font-semibold text-slate-400">
                {user?.position}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1 bg-slate-950/70 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => handlePortalSwitch('member')}
                className={`py-1.5 px-2 rounded-md text-[10px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                  portalMode === 'member'
                    ? 'bg-emerald-500 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Clock className="w-3 h-3" />
                <span>My Work</span>
              </button>
              <button
                type="button"
                onClick={() => handlePortalSwitch('admin')}
                className={`py-1.5 px-2 rounded-md text-[10px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                  portalMode === 'admin'
                    ? 'bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Shield className="w-3 h-3" />
                <span>Admin</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Navigation Links */}
      <div className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <div className="px-3 pb-2 flex items-center justify-between">
          <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
            {isAdmin ? 'Administration Suite' : 'Personal Workspace'}
          </span>
          <span className="text-[9px] font-semibold text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded-md border border-emerald-200/80">
            v2.4
          </span>
        </div>

        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleSelectTab(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-lg transition-all group cursor-pointer ${
                isActive
                  ? 'bg-[#0F5132] text-white shadow-sm shadow-emerald-950/25'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-emerald-50/40 active:scale-[0.99]'
              }`}
            >
              <div className="flex items-center gap-2.5 truncate">
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-700'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {item.badge && (
                  <span
                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md uppercase tracking-wider ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : item.badge === 'Live'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
                {isActive && <ChevronRight className="w-3.5 h-3.5 text-white/80 shrink-0" />}
              </div>
            </button>
          );
        })}
      </div>

      {/* Mobile Drawer Theme Quick Switcher */}
      <div className="p-3 border-t border-slate-100 bg-slate-50/50 md:hidden">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Theme Palette:
          </span>
          <ThemeSelector variant="compact" />
        </div>
      </div>

      {/* Bottom User Card in Sidebar */}
      <div className="p-3 border-t border-slate-100 bg-slate-50/70">
        <div className="flex items-center gap-2.5 p-2 rounded-xl bg-white border border-slate-200/80 shadow-2xs">
          <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0 shadow-xs ring-1 ring-slate-200/80">
            {user?.avatar_url ? (
              <img src={user.avatar_url} alt={user.name} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#0F5132] to-[#0A3822] text-white text-xs font-bold flex items-center justify-center ring-1 ring-emerald-900/20">
                {user?.name?.slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-slate-900 truncate leading-tight">{user?.name}</p>
            <div className="flex items-center gap-1 mt-0.5">
              {getRoleIcon()}
              <p className="text-[10px] text-slate-500 truncate capitalize font-medium">
                {user?.is_leader && user?.role !== 'admin'
                  ? `${user.position} · ${isAdmin ? 'Admin' : 'Member'}`
                  : `${user?.role} · ${user?.employee_code}`}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex flex-col shrink-0 h-[calc(100vh-4rem)] sticky top-16 z-20">
        {navContent}
      </aside>

      {/* Mobile Drawer */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity duration-200"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl animate-in slide-in-from-left duration-200">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
};
