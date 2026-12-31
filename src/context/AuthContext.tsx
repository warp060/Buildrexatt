import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { User, CompanySettings, NotificationItem, UserRole } from '../types';
import { api } from '../api';
import { useToast } from './ToastContext';
import { clearCachedTodayAttendance } from '../utils/attendanceCache';

export type PortalMode = 'member' | 'admin';

const PORTAL_MODE_KEY = 'buildrex_portal_mode';

function readStoredPortalMode(): PortalMode | null {
  try {
    const val = sessionStorage.getItem(PORTAL_MODE_KEY);
    if (val === 'admin' || val === 'member') return val;
  } catch {
    // ignore
  }
  return null;
}

function writeStoredPortalMode(mode: PortalMode) {
  try {
    sessionStorage.setItem(PORTAL_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

function clearStoredPortalMode() {
  try {
    sessionStorage.removeItem(PORTAL_MODE_KEY);
  } catch {
    // ignore
  }
}

interface AuthContextType {
  user: User | null;
  companySettings: CompanySettings | null;
  isLoading: boolean;
  notifications: NotificationItem[];
  unreadCount: number;
  portalMode: PortalMode;
  canSwitchPortal: boolean;
  hasAdminAccess: boolean;
  isAdminMode: boolean;
  setPortalMode: (mode: PortalMode) => void;
  togglePortalMode: () => void;
  login: (email: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  fetchNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [companySettings, setCompanySettings] = useState<CompanySettings | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [portalModeState, setPortalModeState] = useState<PortalMode>(() => readStoredPortalMode() || 'member');
  const { showToast } = useToast();
  
  // Track known notification IDs to detect newly arrived items in real time
  const knownNotifIds = useRef<Set<string>>(new Set());
  const isFirstNotifFetch = useRef<boolean>(true);

  const syncPortalModeForUser = useCallback((u: User | null) => {
    if (!u) {
      setPortalModeState('member');
      return;
    }
    if (u.role === 'admin') {
      setPortalModeState('admin');
      writeStoredPortalMode('admin');
      return;
    }
    if (u.is_leader || u.can_access_admin) {
      const stored = readStoredPortalMode();
      const next: PortalMode = stored === 'admin' ? 'admin' : 'member';
      setPortalModeState(next);
      writeStoredPortalMode(next);
      return;
    }
    setPortalModeState('member');
    writeStoredPortalMode('member');
  }, []);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await api.getNotifications();
      if (res.success && Array.isArray(res.notifications)) {
        // Detect newly arrived notifications
        if (isFirstNotifFetch.current) {
          res.notifications.forEach((n) => knownNotifIds.current.add(n.id));
          isFirstNotifFetch.current = false;
        } else {
          res.notifications.forEach((n) => {
            if (!knownNotifIds.current.has(n.id)) {
              knownNotifIds.current.add(n.id);
              if (!n.read_at) {
                // Instantly pop up live toast on Admin/Recipient screen
                showToast(`🔔 ${n.title}: ${n.message}`, n.type === 'warning' ? 'warning' : 'info', 6000);
              }
            }
          });
        }
        setNotifications(res.notifications);
      }
    } catch {
      // ignore if unauthenticated
    }
  }, [showToast]);

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.getMe();
      if (res.success && res.user) {
        setUser(res.user);
        syncPortalModeForUser(res.user);
        setCompanySettings(res.company_settings);
        fetchNotifications();
      } else {
        setUser(null);
        syncPortalModeForUser(null);
      }
    } catch {
      setUser(null);
      syncPortalModeForUser(null);
    } finally {
      setIsLoading(false);
    }
  }, [fetchNotifications, syncPortalModeForUser]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // Real-time automatic background polling & window focus sync (every 6 seconds)
  useEffect(() => {
    if (!user) return;

    const interval = setInterval(() => {
      fetchNotifications();
    }, 6000);

    const handleFocus = () => {
      fetchNotifications();
    };

    window.addEventListener('focus', handleFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [user, fetchNotifications]);

  const login = async (email: string, pass: string) => {
    clearCachedTodayAttendance();
    clearStoredPortalMode();
    try { sessionStorage.removeItem('buildrex_active_tab'); } catch {}
    const res = await api.login(email, pass);
    if (res.success && res.user) {
      if (res.token) {
        localStorage.setItem('buildrex_jwt', res.token);
      }
      setUser(res.user);
      syncPortalModeForUser(res.user);
      isFirstNotifFetch.current = true;
      knownNotifIds.current.clear();
      await refreshUser();
    }
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    } finally {
      clearCachedTodayAttendance();
      clearStoredPortalMode();
      try { sessionStorage.removeItem('buildrex_active_tab'); } catch {}
      localStorage.removeItem('buildrex_jwt');
      setUser(null);
      syncPortalModeForUser(null);
      setNotifications([]);
      knownNotifIds.current.clear();
      isFirstNotifFetch.current = true;
    }
  };

  const markNotificationRead = async (id: string) => {
    try {
      await api.markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n))
      );
    } catch (err) {
      console.error(err);
    }
  };

  const markAllNotificationsRead = async () => {
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, read_at: new Date().toISOString() }))
      );
    } catch (err) {
      console.error(err);
    }
  };

  const unreadCount = notifications.filter((n) => !n.read_at).length;
  const hasAdminAccess = Boolean(user && (user.role === 'admin' || user.is_leader || user.can_access_admin));
  const canSwitchPortal = Boolean(user && user.is_leader && user.role !== 'admin');
  const portalMode: PortalMode = !hasAdminAccess
    ? 'member'
    : user?.role === 'admin'
    ? 'admin'
    : portalModeState;
  const isAdminMode = hasAdminAccess && portalMode === 'admin';

  const setPortalMode = useCallback(
    (mode: PortalMode) => {
      if (!user) return;
      if (mode === 'admin' && !hasAdminAccess) return;
      if (user.role === 'admin') {
        setPortalModeState('admin');
        writeStoredPortalMode('admin');
        return;
      }
      setPortalModeState(mode);
      writeStoredPortalMode(mode);
      showToast(
        mode === 'admin'
          ? 'Switched to Admin Panel — daily team oversight active'
          : 'Switched to Member View — Present In/Out & EOD ready',
        'info',
        3000
      );
    },
    [user, hasAdminAccess, showToast]
  );

  const togglePortalMode = useCallback(() => {
    if (!canSwitchPortal) return;
    setPortalMode(portalMode === 'admin' ? 'member' : 'admin');
  }, [canSwitchPortal, portalMode, setPortalMode]);

  return (
    <AuthContext.Provider
      value={{
        user,
        companySettings,
        isLoading,
        notifications,
        unreadCount,
        portalMode,
        canSwitchPortal,
        hasAdminAccess,
        isAdminMode,
        setPortalMode,
        togglePortalMode,
        login,
        logout,
        refreshUser,
        fetchNotifications,
        markNotificationRead,
        markAllNotificationsRead,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
