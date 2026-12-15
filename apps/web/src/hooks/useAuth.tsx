/**
 * useAuth — Gestion de l'authentification côté client.
 * Connexion, refresh token, déconnexion, verrouillage, état utilisateur.
 */

import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import { User, Role } from '@icecask/shared/types';
import { api } from '../services/api';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (login: string, password: string, deviceId?: string) => Promise<void>;
  logout: () => Promise<void>;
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
  const deviceId = getDeviceId();

  // Vérifier la session au démarrage
  useEffect(() => {
    const initAuth = async () => {
      try {
        const response = await api.get('/auth/me');
        if (response.data) {
          setUser(response.data);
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
    const response = await api.post('/auth/login', { login, password, deviceId: targetDeviceId });
    setUser(response.data.user);
    return response.data;
  }, [deviceId]);

  const logout = useCallback(async () => {
    await api.post('/auth/logout');
    setUser(null);
  }, []);

  const unlock = useCallback(async (password: string) => {
    const response = await api.post('/auth/unlock', { login: user?.login, password, deviceId });
    if (response.data.accessToken) {
      // Le token est dans le cookie, on refresh l'utilisateur
      await refreshUser();
    }
  }, [user?.login, deviceId]);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    await api.patch('/auth/password', { currentPassword, newPassword });
    // Révoque les tokens, l'utilisateur devra se reconnecter
    await logout();
  }, [logout]);

  const refreshUser = useCallback(async () => {
    try {
      const response = await api.get('/auth/me');
      setUser(response.data);
    } catch {
      setUser(null);
    }
  }, []);

  const value: AuthContextType = {
    user,
    isLoading,
    isAuthenticated: !!user,
    login,
    logout,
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
export function usePermission(permission: string): boolean {
  const { user } = useAuth();
  if (!user) return false;

  // Matrice de permissions (copie côté client pour masquage)
  const PERMISSION_MATRIX: Record<string, Role[]> = {
    sell: ['admin', 'gestionnaire', 'vendeur'],
    allSales: ['admin', 'gestionnaire', 'comptable'],
    cancelSale: ['admin', 'gestionnaire'],
    priceEdit: ['admin', 'gestionnaire'],
    products: ['admin', 'stock'],
    inventory: ['admin', 'stock'],
    receive: ['admin', 'stock'],
    orders: ['admin', 'gestionnaire', 'stock'],
    payOrder: ['admin', 'gestionnaire'],
    seeCosts: ['admin', 'gestionnaire', 'comptable', 'stock'],
    custTerms: ['admin', 'gestionnaire'],
    deposit: ['admin', 'gestionnaire', 'vendeur'],
    withdraw: ['admin', 'gestionnaire'],
    delPayment: ['admin'],
    expenses: ['admin', 'gestionnaire'],
    expValidate: ['admin', 'comptable'],
    closuresAll: ['admin', 'gestionnaire', 'comptable'],
    closuresInbox: ['admin', 'gestionnaire'],
    reopenAny: ['admin', 'gestionnaire'],
    export: ['admin', 'comptable'],
    logs: ['admin'],
    users: ['admin'],
    settings: ['admin']
  };

  return PERMISSION_MATRIX[permission]?.includes(user.role) ?? false;
}

/**
 * Hook pour vérifier l'accès à un écran selon le rôle.
 */
export function useViewAccess(view: string): boolean {
  const { user } = useAuth();
  if (!user) return false;

  const ROLE_VIEWS: Record<Role, string[]> = {
    admin: ['accueil', 'vendre', 'ventes', 'stock', 'achats', 'clients', 'depenses', 'comptabilite', 'clotures', 'journal', 'reglages'],
    gestionnaire: ['accueil', 'vendre', 'ventes', 'stock', 'achats', 'clients', 'depenses', 'clotures'],
    stock: ['stock', 'achats'],
    comptable: ['accueil', 'ventes', 'clients', 'depenses', 'comptabilite', 'clotures'],
    vendeur: ['vendre', 'ventes', 'clients', 'clotures']
  };

  return ROLE_VIEWS[user.role]?.includes(view) ?? false;
}