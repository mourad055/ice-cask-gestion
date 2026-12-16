/**
 * useAuth — Gestion de l'authentification côté client.
 * Connexion, refresh token, déconnexion, verrouillage, état utilisateur.
 */

import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import { User } from '@icecask/shared/types';
import { hasPermission, PermissionKey, ROLE_VIEWS } from '@icecask/shared/constants';
import { api } from '../services/api';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isLocked: boolean;
  login: (login: string, password: string, deviceId?: string) => Promise<void>;
  logout: () => Promise<void>;
  lock: () => void;
  unlock: (password: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Device ID persistant
function getDeviceId(): string {
  let deviceId = localStorage.getItem('deviceId');
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    localStorage.setItem('deviceId', deviceId);
  }
  return deviceId;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLocked, setIsLocked] = useState(() => sessionStorage.getItem('icecask_locked') === '1');
  const deviceId = getDeviceId();

  // Vérifier la session au démarrage
  useEffect(() => {
    const initAuth = async () => {
      try {
        const response = (await api.me()) as any;
        const me = response?.data ?? (response?.id ? response : null);
        if (me) {
          setUser(me);
        }
      } catch {
        // Pas de session valide
      } finally {
        setIsLoading(false);
      }
    };
    initAuth();
  }, []);

  const login = useCallback(async (login: string, password: string, providedDeviceId?: string) => {
    const targetDeviceId = providedDeviceId || deviceId;
    const response = (await api.login(login, password, targetDeviceId)) as any;
    const loggedUser = response?.data?.user ?? response?.user ?? null;
    sessionStorage.removeItem('icecask_locked');
    setIsLocked(false);
    setUser(loggedUser);
  }, [deviceId]);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Déconnexion locale même si le token est déjà expiré ou réseau indisponible
    } finally {
      sessionStorage.removeItem('icecask_locked');
      setIsLocked(false);
      setUser(null);
    }
  }, []);

  const lock = useCallback(() => {
    sessionStorage.setItem('icecask_locked', '1');
    setIsLocked(true);
  }, []);

  const unlock = useCallback(async (password: string) => {
    const response = (await api.unlock(user?.login || '', password, deviceId)) as any;
    const unlockedUser = response?.data?.user ?? response?.user ?? null;
    if (unlockedUser) {
      setUser(unlockedUser);
    } else if (response?.data?.accessToken || response?.accessToken) {
      await refreshUser();
    }
    sessionStorage.removeItem('icecask_locked');
    setIsLocked(false);
  }, [user?.login, deviceId]);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    await api.changePassword(currentPassword, newPassword);
    // Révoque les tokens, l'utilisateur devra se reconnecter
    await logout();
  }, [logout]);

  const refreshUser = useCallback(async () => {
    try {
      const response = (await api.me()) as any;
      setUser(response?.data ?? (response?.id ? response : null));
    } catch {
      setUser(null);
    }
  }, []);

  const value: AuthContextType = {
    user,
    isLoading,
    isAuthenticated: !!user,
    isLocked,
    login,
    logout,
    lock,
    unlock,
    changePassword,
    refreshUser
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

/**
 * Hook pour vérifier les permissions côté client (masquage UI seulement).
 * Le serveur reste l'autorité (requirePermission).
 */
export function usePermission(permission: PermissionKey): boolean {
  const { user } = useAuth();
  if (!user) return false;
  return hasPermission(user.role, permission);
}

/**
 * Hook pour vérifier l'accès à un écran selon le rôle.
 */
export function useViewAccess(view: string): boolean {
  const { user } = useAuth();
  if (!user) return false;
  return ROLE_VIEWS[user.role]?.includes(view) ?? false;
}