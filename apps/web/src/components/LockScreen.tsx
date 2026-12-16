import { useState, FormEvent } from 'react';
import { Lock, LogOut, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { BrandLogo } from './BrandLogo';

export function LockScreen() {
  const { user, isLocked, unlock, logout } = useAuth();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!isLocked || !user) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setError(null);
    setLoading(true);
    try {
      await unlock(password);
      setPassword('');
      setAttempts(0);
    } catch (err: any) {
      const nextAttempts = attempts + 1;
      setAttempts(nextAttempts);
      setPassword('');
      if (nextAttempts >= 5) {
        await logout();
        return;
      }
      setError(
        err?.message ||
          `Mot de passe incorrect (${nextAttempts}/5 tentatives avant déconnexion)`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-neutral-950/85 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-title"
    >
      <div className="w-full max-w-sm bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-neutral-800 p-6 space-y-5 text-center">
        <div className="flex justify-center">
          <BrandLogo variant="full" size="md" className="items-center" />
        </div>

        <div className="space-y-1">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-gold/15 text-gold mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <h2 id="lock-title" className="font-cinzel text-lg font-semibold text-neutral-900 dark:text-neutral-100">
            Session verrouillée
          </h2>
          <p className="text-sm text-gray-600 dark:text-neutral-400">
            {user.name} <span className="capitalize">({user.role})</span>
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs text-left">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-left">
          <div>
            <label htmlFor="unlock-password" className="block text-xs font-medium text-gray-600 dark:text-neutral-400 mb-1">
              Mot de passe
            </label>
            <div className="relative">
              <input
                id="unlock-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
                required
                placeholder="Saisissez votre mot de passe"
                className="w-full px-3 py-2.5 pr-10 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 text-sm focus:outline-none focus:ring-2 focus:ring-gold"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-2.5 text-gray-400 hover:text-gray-600 dark:hover:text-neutral-200"
                aria-label="Afficher/masquer le mot de passe"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !password}
            className="w-full py-2.5 px-4 rounded-lg bg-gold hover:bg-gold-dark text-white font-medium text-sm disabled:opacity-50"
          >
            {loading ? 'Déverrouillage...' : 'Déverrouiller'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => logout()}
          className="inline-flex items-center gap-1.5 text-xs text-gray-500 dark:text-neutral-400 hover:text-red-600 dark:hover:text-red-400"
        >
          <LogOut className="w-3.5 h-3.5" />
          Changer d’utilisateur (déconnexion)
        </button>
      </div>
    </div>
  );
}
