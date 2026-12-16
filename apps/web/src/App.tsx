/**
 * Composant principal — Routing et layout responsive.
 * PRD : mobile d'abord, sidebar desktop, drawer mobile.
 */

import { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth, useViewAccess, usePermission } from './hooks/useAuth';
import { PermissionKey } from '@icecask/shared/constants';
import { useTheme } from './components/ThemeProvider';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { SetupPage } from './pages/SetupPage';
import { Toaster } from 'sonner';

function PlaceholderPage({ title }: { title: string }) {
  return (
    <div className="p-6">
      <h2 className="font-cinzel text-2xl text-black mb-2">{title}</h2>
      <p className="text-gray-600">Module en cours de construction.</p>
    </div>
  );
}

const DashboardPage = lazy(() => import('./pages/DashboardPage').then(m => ({ default: m.DashboardPage })));
const SellPage = lazy(() => import('./pages/SellPage').then(m => ({ default: m.SellPage })));
const SalesPage = lazy(() => import('./pages/SalesPage').then(m => ({ default: m.SalesPage })));
const ProductsPage = lazy(() => import('./pages/ProductsPage').then(m => ({ default: m.ProductsPage })));
const StockPage = lazy(() => import('./pages/StockPage').then(m => ({ default: m.StockPage })));
const PurchaseOrdersPage = lazy(() => import('./pages/PurchaseOrdersPage').then(m => ({ default: m.PurchaseOrdersPage })));
const CustomersPage = lazy(() => import('./pages/CustomersPage').then(m => ({ default: m.CustomersPage })));
const ClosuresPage = lazy(() => import('./pages/ClosuresPage').then(m => ({ default: m.ClosuresPage })));
const ExpensesPage = lazy(() => import('./pages/ExpensesPage').then(m => ({ default: m.ExpensesPage })));
const AccountingPage = lazy(() => import('./pages/AccountingPage').then(m => ({ default: m.AccountingPage })));
const AuditPage = lazy(() => import('./pages/AuditPage').then(m => ({ default: m.AuditPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then(m => ({ default: m.SettingsPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then(m => ({ default: m.ProfilePage })));

// Squelette de chargement pour lazy loading
function PageSkeleton() {
  return (
    <div className="animate-pulse space-y-6 p-4 md:p-6">
      <div className="h-8 bg-gray-200 rounded w-1/4"></div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[1, 2, 3].map(i => (
          <div key={i} className="h-32 bg-gray-200 rounded-lg"></div>
        ))}
      </div>
      <div className="h-64 bg-gray-200 rounded-lg"></div>
    </div>
  );
}

function LoadingFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-cream">
      <div className="text-center">
        <div className="w-12 h-12 border-4 border-gold border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
        <p className="text-gray-600 font-manrope">Chargement...</p>
      </div>
    </div>
  );
}

/**
 * Wrapper pour routes protégées avec vérification de rôle/permission.
 */
function ProtectedRoute({ children, requiredView, requiredPermission }: {
  children: React.ReactNode;
  requiredView?: string;
  requiredPermission?: PermissionKey;
}) {
  const { isAuthenticated, isLoading } = useAuth();
  const hasView = useViewAccess(requiredView || '');
  const permissionCheck = usePermission(requiredPermission || 'sell');
  const hasPermission = requiredPermission ? permissionCheck : true;

  if (isLoading) {
    return <LoadingFallback />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (requiredView && !hasView) {
    return <Navigate to="/" replace state={{ from: requiredView }} />;
  }

  if (requiredPermission && !hasPermission) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

/**
 * Routes publiques (login, setup).
 */
function PublicRoutes() {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) return <LoadingFallback />;

  return (
    <Routes>
      <Route path="/login" element={isAuthenticated ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="/setup" element={isAuthenticated ? <Navigate to="/" replace /> : <SetupPage />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

/**
 * Routes privées (application principale).
 */
function PrivateRoutes() {
  return (
    <Routes>
      {/* Accueil / Dashboard */}
      <Route path="/" element={
        <ProtectedRoute requiredView="accueil">
          <DashboardPage />
        </ProtectedRoute>
      } />

      {/* Caisse / Vendre */}
      <Route path="/vendre" element={
        <ProtectedRoute requiredView="vendre" requiredPermission="sell">
          <SellPage />
        </ProtectedRoute>
      } />

      {/* Ventes */}
      <Route path="/ventes" element={
        <ProtectedRoute requiredView="ventes">
          <SalesPage />
        </ProtectedRoute>
      } />
      <Route path="/ventes/:id" element={
        <ProtectedRoute requiredView="ventes">
          <SaleDetailPage />
        </ProtectedRoute>
      } />

      {/* Stock */}
      <Route path="/stock" element={
        <ProtectedRoute requiredView="stock">
          <StockPage />
        </ProtectedRoute>
      } />
      <Route path="/stock/produits" element={
        <ProtectedRoute requiredView="stock" requiredPermission="products">
          <ProductsPage />
        </ProtectedRoute>
      } />

      {/* Achats */}
      <Route path="/achats" element={
        <ProtectedRoute requiredView="achats">
          <PurchaseOrdersPage />
        </ProtectedRoute>
      } />
      <Route path="/achats/nouveau" element={
        <ProtectedRoute requiredView="achats" requiredPermission="orders">
          <PurchaseOrderFormPage />
        </ProtectedRoute>
      } />
      <Route path="/achats/:id" element={
        <ProtectedRoute requiredView="achats">
          <PurchaseOrderDetailPage />
        </ProtectedRoute>
      } />
      <Route path="/achats/reassort" element={
        <ProtectedRoute requiredView="achats" requiredPermission="orders">
          <ReorderPage />
        </ProtectedRoute>
      } />

      {/* Clients */}
      <Route path="/clients" element={
        <ProtectedRoute requiredView="clients">
          <CustomersPage />
        </ProtectedRoute>
      } />
      <Route path="/clients/:id" element={
        <ProtectedRoute requiredView="clients">
          <CustomerDetailPage />
        </ProtectedRoute>
      } />
      <Route path="/clients/nouveau" element={
        <ProtectedRoute requiredView="clients" requiredPermission="custTerms">
          <CustomerFormPage />
        </ProtectedRoute>
      } />

      {/* Dépenses */}
      <Route path="/depenses" element={
        <ProtectedRoute requiredView="depenses">
          <ExpensesPage />
        </ProtectedRoute>
      } />
      <Route path="/depenses/nouveau" element={
        <ProtectedRoute requiredView="depenses" requiredPermission="expenses">
          <ExpenseFormPage />
        </ProtectedRoute>
      } />
      <Route path="/depenses/:id" element={
        <ProtectedRoute requiredView="depenses">
          <ExpenseDetailPage />
        </ProtectedRoute>
      } />

      {/* Comptabilité */}
      <Route path="/comptabilite" element={
        <ProtectedRoute requiredView="comptabilite">
          <AccountingPage />
        </ProtectedRoute>
      } />

      {/* Clôtures */}
      <Route path="/clotures" element={
        <ProtectedRoute requiredView="clotures">
          <ClosuresPage />
        </ProtectedRoute>
      } />
      <Route path="/clotures/:id" element={
        <ProtectedRoute requiredView="clotures">
          <ClosureDetailPage />
        </ProtectedRoute>
      } />

      {/* Journal d'audit */}
      <Route path="/journal" element={
        <ProtectedRoute requiredView="journal" requiredPermission="logs">
          <AuditPage />
        </ProtectedRoute>
      } />

      {/* Réglages */}
      <Route path="/reglages" element={
        <ProtectedRoute requiredView="reglages" requiredPermission="settings">
          <SettingsPage />
        </ProtectedRoute>
      } />

      {/* Profil utilisateur */}
      <Route path="/profil" element={
        <ProtectedRoute>
          <ProfilePage />
        </ProtectedRoute>
      } />

      {/* Redirection par défaut selon rôle */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

/**
 * Composant principal de l'application.
 */
export default function App() {
  const { isAuthenticated, isLoading } = useAuth();
  const { resolvedTheme } = useTheme();

  // Appliquer le thème au document
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
  }, [resolvedTheme]);

  if (isLoading) {
    return <LoadingFallback />;
  }

  return (
    <div className="min-h-screen bg-cream dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100">
      {isAuthenticated ? (
        <Layout>
          <Suspense fallback={<PageSkeleton />}>
            <PrivateRoutes />
          </Suspense>
        </Layout>
      ) : (
        <PublicRoutes />
      )}
      <Toaster position="bottom-right" theme="system" />
    </div>
  );
}

// Placeholders pour les pages non encore créées
function SaleDetailPage() { return <div className="p-4">Détail vente - TODO</div>; }
function PurchaseOrderFormPage() { return <div className="p-4">Nouveau bon de commande - TODO</div>; }
function PurchaseOrderDetailPage() { return <div className="p-4">Détail bon de commande - TODO</div>; }
function ReorderPage() { return <div className="p-4">Réassort - TODO</div>; }
function CustomerDetailPage() { return <div className="p-4">Détail client - TODO</div>; }
function CustomerFormPage() { return <div className="p-4">Nouveau client - TODO</div>; }
function ExpenseFormPage() { return <div className="p-4">Nouvelle dépense - TODO</div>; }
function ExpenseDetailPage() { return <div className="p-4">Détail dépense - TODO</div>; }
function ClosureDetailPage() { return <div className="p-4">Détail clôture - TODO</div>; }