/**
 * Layout principal — Sidebar desktop + Drawer mobile.
 * Header avec bouton thème, utilisateur, notifications.
 * PRD : mobile d'abord, cibles tactiles ≥ 44px.
 */

import { useState, useEffect } from 'react';
import { Outlet, useLocation, NavLink } from 'react-router-dom';
import { X, Menu, LogOut, User, Settings, Bell, Sun, Moon, Monitor, ChevronDown, Shield } from 'lucide-react';
import { useAuth, useViewAccess } from '../hooks/useAuth';
import { useTheme } from './ThemeProvider';
import { cn } from '../utils/cn';

// Navigation par rôle
const NAV_ITEMS = [
  { key: 'accueil', label: 'Accueil', href: '/', icon: Monitor, roles: ['admin', 'gestionnaire', 'comptable'] },
  { key: 'vendre', label: 'Vendre', href: '/vendre', icon: Shield, roles: ['admin', 'gestionnaire', 'vendeur'] },
  { key: 'ventes', label: 'Ventes', href: '/ventes', icon: Shield, roles: ['admin', 'gestionnaire', 'comptable', 'vendeur'] },
  { key: 'stock', label: 'Stock', href: '/stock', icon: Shield, roles: ['admin', 'gestionnaire', 'stock', 'comptable'] },
  { key: 'achats', label: 'Achats', href: '/achats', icon: Shield, roles: ['admin', 'gestionnaire', 'stock'] },
  { key: 'clients', label: 'Clients', href: '/clients', icon: User, roles: ['admin', 'gestionnaire', 'comptable', 'vendeur'] },
  { key: 'depenses', label: 'Dépenses', href: '/depenses', icon: Shield, roles: ['admin', 'gestionnaire', 'comptable'] },
  { key: 'comptabilite', label: 'Comptabilité', href: '/comptabilite', icon: Shield, roles: ['admin', 'comptable'] },
  { key: 'clotures', label: 'Clôtures', href: '/clotures', icon: Shield, roles: ['admin', 'gestionnaire', 'comptable', 'vendeur'] },
  { key: 'journal', label: 'Journal', href: '/journal', icon: Shield, roles: ['admin'] },
  { key: 'reglages', label: 'Réglages', href: '/reglages', icon: Settings, roles: ['admin'] }
] as const;

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { theme, setTheme, resolvedTheme } = useTheme();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  // Détection mobile
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 1024);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Fermer sidebar mobile à la navigation
  useEffect(() => {
    if (isMobile) setSidebarOpen(false);
  }, [location, isMobile]);

  // Fermer menus au clic extérieur
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuOpen && !(e.target as HTMLElement).closest('[data-user-menu]')) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [userMenuOpen]);

  const visibleNavItems = NAV_ITEMS.filter(item =>
    user && item.roles.includes(user.role)
  );

  return (
    <div className="min-h-screen bg-cream flex flex-col">
      {/* Header mobile */}
      {isMobile && (
        <header className="fixed top-0 left-0 right-0 z-40 bg-white border-b border-gray-200 shadow-sm">
          <div className="flex items-center justify-between h-14 px-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="btn-ghost btn-icon p-2"
              aria-label="Ouvrir le menu"
            >
              <Menu className="w-6 h-6" />
            </button>

            <h1 className="font-cinzel text-xl text-black flex-1 text-center truncate px-8">
              Ice & Cask
            </h1>

            <div className="flex items-center gap-1 w-12 justify-end" />
          </div>
        </header>
      )}

      <div className="flex flex-1 pt-14 md:pt-0">
        {/* Sidebar desktop */}
        {!isMobile && (
          <aside className="fixed left-0 top-14 bottom-0 w-64 bg-white border-r border-gray-200 z-30 flex flex-col">
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {visibleNavItems.map(item => {
                const Icon = item.icon;
                const isActive = location.pathname === item.href || location.pathname.startsWith(item.href + '/');
                return (
                  <NavLink
                    key={item.key}
                    to={item.href}
                    className={({ isActive }) => cn(
                      'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                      'min-h-[44px]',
                      isActive
                        ? 'bg-gold text-black font-semibold'
                        : 'text-gray-700 hover:bg-gray-100'
                    )}
                  >
                    <Icon className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            {/* Footer sidebar - version app */}
            <div className="p-3 border-t border-gray-200">
              <p className="text-xs text-gray-500 text-center">
                Ice & Cask v0.1.0
              </p>
            </div>
          </aside>
        )}

        {/* Overlay mobile */}
        {isMobile && sidebarOpen && (
          <div
            className="fixed inset-0 z-20 bg-black/50"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Sidebar mobile (drawer) */}
        {isMobile && (
          <aside
            className={cn(
              'fixed left-0 top-14 bottom-0 w-72 bg-white border-r border-gray-200 z-30 flex flex-col transition-transform duration-300 ease-out',
              sidebarOpen ? 'translate-x-0' : '-translate-x-full'
            )}
          >
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {visibleNavItems.map(item => {
                const Icon = item.icon;
                const isActive = location.pathname === item.href || location.pathname.startsWith(item.href + '/');
                return (
                  <NavLink
                    key={item.key}
                    to={item.href}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) => cn(
                      'flex items-center gap-3 px-3 py-3 rounded-lg text-base font-medium transition-colors',
                      'min-h-[48px]',
                      isActive
                        ? 'bg-gold text-black font-semibold'
                        : 'text-gray-700 hover:bg-gray-100'
                    )}
                  >
                    <Icon className="w-6 h-6 flex-shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
            <div className="p-3 border-t border-gray-200">
              <p className="text-xs text-gray-500 text-center">Ice & Cask v0.1.0</p>
            </div>
          </aside>
        )}

        {/* Contenu principal */}
        <main className="flex-1 min-w-0 lg:ml-0 md:ml-0">
          {children}
        </main>

        {/* Header desktop (dans le contenu pour mobile, fixed pour desktop) */}
        {!isMobile && (
          <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-gray-200">
            <div className="flex items-center justify-between h-14 px-4 md:px-6">
              <h1 className="font-cinzel text-xl text-black">Ice & Cask</h1>

              <div className="flex items-center gap-2">
                {/* Bouton thème */}
                <button
                  onClick={() => {
                    const themes: ('light' | 'dark' | 'system')[] = ['light', 'dark', 'system'];
                    const currentIndex = themes.indexOf(theme);
                    setTheme(themes[(currentIndex + 1) % themes.length]);
                  }}
                  className="btn-ghost btn-icon p-2 relative"
                  aria-label={`Thème actuel : ${theme === 'system' ? 'Auto' : theme === 'light' ? 'Clair' : 'Sombre'}`}
                >
                  {resolvedTheme === 'dark' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                  <span className="sr-only">{theme === 'system' ? 'Auto' : theme === 'light' ? 'Clair' : 'Sombre'}</span>
                </button>

                {/* Notifications (badge) */}
                <button className="btn-ghost btn-icon p-2 relative" aria-label="Notifications">
                  <Bell className="w-5 h-5" />
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-error text-white text-xs rounded-full flex items-center justify-center">
                    3
                  </span>
                </button>

                {/* Menu utilisateur */}
                <div className="relative" data-user-menu>
                  <button
                    onClick={() => setUserMenuOpen(!userMenuOpen)}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-gray-100 transition-colors min-h-[44px]"
                    aria-expanded={userMenuOpen}
                    aria-haspopup="true"
                  >
                    <div className="w-8 h-8 rounded-full bg-gold flex items-center justify-center text-black font-semibold text-sm">
                      {user?.name?.charAt(0).toUpperCase() || 'U'}
                    </div>
                    <div className="hidden md:block text-left">
                      <p className="text-sm font-medium text-black">{user?.name}</p>
                      <p className="text-xs text-gray-500 capitalize">{user?.role}</p>
                    </div>
                    <ChevronDown className="w-4 h-4 text-gray-500" />
                  </button>

                  {userMenuOpen && (
                    <div className="absolute right-0 mt-2 w-48 bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50 animate-fade-in">
                      <NavLink
                        to="/profil"
                        onClick={() => setUserMenuOpen(false)}
                        className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
                      >
                        <User className="w-4 h-4" />
                        Mon profil
                      </NavLink>
                      {user?.role === 'admin' && (
                        <NavLink
                          to="/reglages"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
                        >
                          <Settings className="w-4 h-4" />
                          Réglages
                        </NavLink>
                      )}
                      <hr className="my-1 border-gray-200" />
                      <button
                        onClick={() => { logout(); setUserMenuOpen(false); }}
                        className="flex items-center gap-2 w-full px-3 py-2 text-sm text-error hover:bg-error/10"
                      >
                        <LogOut className="w-4 h-4" />
                        Déconnexion
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </header>
        )}
      </div>
    </div>
  );
}