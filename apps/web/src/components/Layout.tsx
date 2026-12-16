/**
 * Layout principal — Sidebar desktop + Drawer mobile.
 * Header avec bouton thème, utilisateur, statut hors-ligne.
 */

import { useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate, NavLink } from 'react-router-dom';
import {
  Menu,
  LogOut,
  User,
  Settings,
  Sun,
  Moon,
  Monitor,
  ChevronDown,
  LayoutDashboard,
  ShoppingCart,
  Receipt,
  Package,
  Truck,
  Users,
  Wallet,
  BarChart3,
  Lock,
  FileText,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useOfflineSync } from '../hooks/useOfflineSync';
import { useBarcodeScanner } from '../hooks/useBarcodeScanner';
import { api } from '../services/api';
import { useTheme } from './ThemeProvider';
import { BrandLogo } from './BrandLogo';
import { LockScreen } from './LockScreen';
import { BarcodeAssignModal } from './BarcodeAssignModal';
import { cn } from '../utils/cn';

const NAV_ITEMS = [
  { key: 'accueil', label: 'Accueil', href: '/', icon: LayoutDashboard, roles: ['admin', 'gestionnaire', 'comptable'] },
  { key: 'vendre', label: 'Vendre', href: '/vendre', icon: ShoppingCart, roles: ['admin', 'gestionnaire', 'vendeur'] },
  { key: 'ventes', label: 'Ventes', href: '/ventes', icon: Receipt, roles: ['admin', 'gestionnaire', 'comptable', 'vendeur'] },
  { key: 'stock', label: 'Stock', href: '/stock', icon: Package, roles: ['admin', 'gestionnaire', 'stock', 'comptable'] },
  { key: 'achats', label: 'Achats', href: '/achats', icon: Truck, roles: ['admin', 'gestionnaire', 'stock'] },
  { key: 'clients', label: 'Clients', href: '/clients', icon: Users, roles: ['admin', 'gestionnaire', 'comptable', 'vendeur'] },
  { key: 'depenses', label: 'Dépenses', href: '/depenses', icon: Wallet, roles: ['admin', 'gestionnaire', 'comptable'] },
  { key: 'comptabilite', label: 'Comptabilité', href: '/comptabilite', icon: BarChart3, roles: ['admin', 'comptable'] },
  { key: 'clotures', label: 'Clôtures', href: '/clotures', icon: Lock, roles: ['admin', 'gestionnaire', 'comptable', 'vendeur'] },
  { key: 'journal', label: 'Journal', href: '/journal', icon: FileText, roles: ['admin'] },
  { key: 'reglages', label: 'Réglages', href: '/reglages', icon: Settings, roles: ['admin'] },
] as const;

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout, lock, isLocked } = useAuth();
  const { isOnline, totalQueued, isSyncing, syncNow } = useOfflineSync();
  const { theme, setTheme, resolvedTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);

  // Verrouillage automatique après inactivité
  useEffect(() => {
    if (!user || isLocked) return;
    const rawMin = Number(localStorage.getItem('icecask_lock_min') || '5');
    const lockMs = (Number.isFinite(rawMin) && rawMin >= 1 ? rawMin : 5) * 60 * 1000;
    let timer = window.setTimeout(() => lock(), lockMs);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => lock(), lockMs);
    };
    window.addEventListener('mousemove', reset, { passive: true });
    window.addEventListener('keydown', reset, { passive: true });
    window.addEventListener('pointerdown', reset, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousemove', reset);
      window.removeEventListener('keydown', reset);
      window.removeEventListener('pointerdown', reset);
    };
  }, [user, isLocked, lock]);

  const handleGlobalScan = useCallback(async (code: string) => {
    if (!user || isLocked) return;

    // Carte client C######
    if (/^C\d{5,}$/i.test(code)) {
      try {
        const res = await api.getCustomers({ q: code, pageSize: 20 });
        const list = res?.data ?? [];
        const match = list.find((c: any) => c.code?.toLowerCase() === code.toLowerCase());
        if (match) {
          sessionStorage.setItem('icecask_pending_customer', JSON.stringify(match));
          window.dispatchEvent(new CustomEvent('icecask:scan-customer', { detail: match }));
          if (location.pathname !== '/vendre') navigate('/vendre');
          return;
        }
      } catch {
        // Ignorer
      }
    }

    // Produit par code-barres ou SKU
    try {
      const res = await api.getProducts({ q: code, limit: 50 });
      const list = res?.data ?? [];
      const match = list.find(
        (p: any) => p.barcode?.toLowerCase() === code.toLowerCase() || p.sku?.toLowerCase() === code.toLowerCase()
      );
      if (match) {
        sessionStorage.setItem('icecask_pending_product', JSON.stringify(match));
        window.dispatchEvent(new CustomEvent('icecask:scan-product', { detail: match }));
        if (location.pathname !== '/vendre') navigate('/vendre');
      } else {
        setUnknownBarcode(code);
      }
    } catch {
      setUnknownBarcode(code);
    }
  }, [user, isLocked, location.pathname, navigate]);

  useBarcodeScanner({
    enabled: !!user && !isLocked && !unknownBarcode,
    onScan: handleGlobalScan,
  });

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuOpen && !(e.target as HTMLElement).closest('[data-user-menu]')) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [userMenuOpen]);

  const visibleNavItems = NAV_ITEMS.filter(
    (item) => user && (item.roles as readonly string[]).includes(user.role)
  );

  const cycleTheme = () => {
    const themes: ('light' | 'dark' | 'system')[] = ['light', 'dark', 'system'];
    const currentIndex = themes.indexOf(theme);
    setTheme(themes[(currentIndex + 1) % themes.length] ?? 'system');
  };

  const ThemeIcon = theme === 'system' ? Monitor : resolvedTheme === 'dark' ? Moon : Sun;
  const themeLabel = theme === 'system' ? 'Auto' : theme === 'dark' ? 'Sombre' : 'Clair';

  return (
    <div className="min-h-screen bg-cream dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 flex flex-col">
      {/* Header mobile */}
      <header className="lg:hidden sticky top-0 z-40 bg-white dark:bg-neutral-900 border-b border-gray-200 dark:border-neutral-800 shadow-sm">
        <div className="flex items-center justify-between h-14 px-3">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 rounded-lg text-gray-700 dark:text-neutral-200 hover:bg-gray-100 dark:hover:bg-neutral-800"
            aria-label="Ouvrir le menu"
          >
            <Menu className="w-6 h-6" />
          </button>

          <BrandLogo variant="emblem" size="sm" />

          <button
            onClick={cycleTheme}
            className="p-2 rounded-lg text-gray-700 dark:text-neutral-200 hover:bg-gray-100 dark:hover:bg-neutral-800"
            aria-label={`Thème : ${themeLabel}`}
            title={`Thème : ${themeLabel}`}
          >
            <ThemeIcon className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Sidebar desktop fixe */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 bg-white dark:bg-neutral-900 border-r border-gray-200 dark:border-neutral-800 z-30 flex-col">
        <div className="h-14 px-5 flex items-center border-b border-gray-200 dark:border-neutral-800">
          <BrandLogo variant="full" size="md" subtitle="Terroirs d’exception" />
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.key}
                to={item.href}
                end={item.href === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors min-h-[42px]',
                    isActive
                      ? 'bg-gold text-white font-semibold shadow-sm'
                      : 'text-gray-700 dark:text-neutral-300 hover:bg-gray-100 dark:hover:bg-neutral-800'
                  )
                }
              >
                <Icon className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-gray-200 dark:border-neutral-800">
          <p className="text-xs text-gray-500 dark:text-neutral-500 text-center">
            Ice & Cask v0.1.0
          </p>
        </div>
      </aside>

      {/* Overlay + Drawer mobile */}
      {sidebarOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/50"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        className={cn(
          'lg:hidden fixed inset-y-0 left-0 w-72 bg-white dark:bg-neutral-900 border-r border-gray-200 dark:border-neutral-800 z-50 flex flex-col transition-transform duration-200 ease-out',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-gray-200 dark:border-neutral-800">
          <BrandLogo variant="full" size="sm" />
        </div>
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.key}
                to={item.href}
                end={item.href === '/'}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 px-3 py-3 rounded-lg text-base font-medium transition-colors min-h-[46px]',
                    isActive
                      ? 'bg-gold text-white font-semibold'
                      : 'text-gray-700 dark:text-neutral-300 hover:bg-gray-100 dark:hover:bg-neutral-800'
                  )
                }
              >
                <Icon className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
        <div className="p-3 pb-5 border-t border-gray-200 dark:border-neutral-800 flex items-center justify-between gap-2">
          <span className="text-xs text-gray-500 dark:text-neutral-400 truncate">{user?.name}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                lock();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium text-gray-700 dark:text-neutral-200 hover:bg-gray-100 dark:hover:bg-neutral-800"
            >
              <Lock className="w-3.5 h-3.5" />
              Verrouiller
            </button>
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                void logout();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              <LogOut className="w-3.5 h-3.5" />
              Déconnexion
            </button>
          </div>
        </div>
      </aside>

      {/* Wrapper principal décalé à droite de la sidebar sur desktop */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* Header desktop */}
        <header className="hidden lg:flex sticky top-0 z-20 h-14 items-center justify-between px-6 bg-white/95 dark:bg-neutral-900/95 backdrop-blur-sm border-b border-gray-200 dark:border-neutral-800">
          <div className="text-sm text-gray-500 dark:text-neutral-400">
            Gestion de cave · Africa/Douala
          </div>

          <div className="flex items-center gap-3">
            {(!isOnline || totalQueued > 0) && (
              <button
                onClick={syncNow}
                disabled={!isOnline || isSyncing}
                title={isOnline ? 'Synchroniser les opérations en attente' : 'Mode hors-ligne'}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium',
                  !isOnline
                    ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                )}
              >
                {!isOnline ? (
                  <WifiOff className="w-3.5 h-3.5" />
                ) : (
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                )}
                {!isOnline ? 'Hors-ligne' : ''}
                {totalQueued > 0 ? ` (${totalQueued} en attente)` : ''}
              </button>
            )}

            {/* Bouton thème */}
            <button
              onClick={cycleTheme}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-700 dark:text-neutral-200 hover:bg-gray-100 dark:hover:bg-neutral-800 border border-gray-200 dark:border-neutral-700"
              aria-label={`Thème actuel : ${themeLabel}`}
              title="Changer le thème (Clair / Sombre / Auto)"
            >
              <ThemeIcon className="w-4 h-4" />
              <span>{themeLabel}</span>
            </button>

            {/* Menu utilisateur */}
            <div className="relative" data-user-menu>
              <button
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-neutral-800 transition-colors"
                aria-expanded={userMenuOpen}
                aria-haspopup="true"
              >
                <div className="w-8 h-8 rounded-full bg-gold flex items-center justify-center text-white font-semibold text-sm">
                  {user?.name?.charAt(0).toUpperCase() || 'U'}
                </div>
                <div className="text-left">
                  <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 leading-tight">
                    {user?.name}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-neutral-400 capitalize leading-tight">
                    {user?.role}
                  </p>
                </div>
                <ChevronDown className="w-4 h-4 text-gray-500 dark:text-neutral-400" />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-lg shadow-lg py-1 z-50">
                  <NavLink
                    to="/profil"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-neutral-200 hover:bg-gray-100 dark:hover:bg-neutral-800"
                  >
                    <User className="w-4 h-4" />
                    Mon profil
                  </NavLink>
                  {user?.role === 'admin' && (
                    <NavLink
                      to="/reglages"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-neutral-200 hover:bg-gray-100 dark:hover:bg-neutral-800"
                    >
                      <Settings className="w-4 h-4" />
                      Réglages
                    </NavLink>
                  )}
                  <hr className="my-1 border-gray-200 dark:border-neutral-800" />
                  <button
                    onClick={() => {
                      lock();
                      setUserMenuOpen(false);
                    }}
                    className="flex items-center gap-2 w-full px-3 py-2 text-sm text-gray-700 dark:text-neutral-200 hover:bg-gray-100 dark:hover:bg-neutral-800"
                  >
                    <Lock className="w-4 h-4" />
                    Verrouiller
                  </button>
                  <button
                    onClick={() => {
                      logout();
                      setUserMenuOpen(false);
                    }}
                    className="flex items-center gap-2 w-full px-3 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <LogOut className="w-4 h-4" />
                    Déconnexion
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Contenu principal */}
        <main className="flex-1 p-4 md:p-6 w-full max-w-7xl mx-auto">
          {children}
        </main>
      </div>

      <LockScreen />
      <BarcodeAssignModal
        barcode={unknownBarcode}
        onClose={() => setUnknownBarcode(null)}
        onAssigned={(product) => {
          sessionStorage.setItem('icecask_pending_product', JSON.stringify(product));
          window.dispatchEvent(new CustomEvent('icecask:scan-product', { detail: product }));
        }}
      />
    </div>
  );
}
