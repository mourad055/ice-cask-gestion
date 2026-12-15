/**
 * Page de connexion — PRD §9.1 F-01.
 * Identifiant + mot de passe, 5 échecs → 30s, compte désactivé = refus.
 * Thème, accès setup si premier lancement.
 */

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Lock, Eye, EyeOff, AlertCircle, Loader2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../components/ThemeProvider';
import { cn, formatDateTimeFR } from '../utils/cn';
import { api } from '../services/api';

const loginSchema = z.object({
  login: z.string().min(1, 'Identifiant requis'),
  password: z.string().min(1, 'Mot de passe requis')
});

type LoginForm = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { login, isLoading: authLoading } = useAuth();
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors }
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { login: '', password: '' }
  });

  const onSubmit = async (data: LoginForm) => {
    setError(null);
    setIsSubmitting(true);

    try {
      await login(data.login, data.password);
      // Redirection gérée par AuthProvider + router
    } catch (err: any) {
      if (err.code === 'RATE_LIMITED') {
        setError('Trop de tentatives. Veuillez patienter 30 secondes.');
      } else if (err.code === 'UNAUTHORIZED') {
        setError(err.message || 'Identifiant ou mot de passe incorrect');
      } else {
        setError('Erreur de connexion. Veuillez réessayer.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-cream p-4">
      <div className="w-full max-w-md">
        {/* Header avec logo et sélecteur thème */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="font-cinzel text-3xl text-black">Ice & Cask</h1>
            <p className="text-gray-500 mt-1">Gestion de cave</p>
          </div>

          {/* Sélecteur thème */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setTheme('light')}
              className={cn(
                'btn-icon p-2 rounded-lg transition-colors',
                resolvedTheme === 'light' ? 'bg-gold text-black' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              )}
              aria-label="Thème clair"
              title="Clair"
            >
              <Sun className="w-5 h-5" />
            </button>
            <button
              onClick={() => setTheme('dark')}
              className={cn(
                'btn-icon p-2 rounded-lg transition-colors',
                resolvedTheme === 'dark' ? 'bg-gold text-black' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              )}
              aria-label="Thème sombre"
              title="Sombre"
            >
              <Moon className="w-5 h-5" />
            </button>
            <button
              onClick={() => setTheme('system')}
              className={cn(
                'btn-icon p-2 rounded-lg transition-colors',
                theme === 'system' ? 'bg-gold text-black' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              )}
              aria-label="Thème système"
              title="Auto"
            >
              <Monitor className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Carte de connexion */}
        <div className="card p-6 md:p-8">
          <h2 className="font-cinzel text-2xl text-black mb-6 text-center">Connexion</h2>

          {/* Message d'erreur */}
          {error && (
            <div className="mb-4 p-3 bg-error-bg border border-error/20 rounded-lg flex items-center gap-2 text-error text-sm animate-fade-in">
              <AlertCircle className="w-5 h-5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            {/* Identifiant */}
            <div>
              <label htmlFor="login" className="label">Identifiant</label>
              <div className="relative">
                <input
                  {...register('login')}
                  id="login"
                  type="text"
                  autoComplete="username"
                  className={cn('input pr-10', errors.login && 'input-error')}
                  placeholder="admin"
                  disabled={isSubmitting || authLoading}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                  <Lock className="w-5 h-5" />
                </span>
              </div>
              {errors.login && (
                <p className="error-text">{errors.login.message}</p>
              )}
            </div>

            {/* Mot de passe */}
            <div>
              <label htmlFor="password" className="label">Mot de passe</label>
              <div className="relative">
                <input
                  {...register('password')}
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className={cn('input pr-10', errors.password && 'input-error')}
                  placeholder="••••••••"
                  disabled={isSubmitting || authLoading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {errors.password && (
                <p className="error-text">{errors.password.message}</p>
              )}
            </div>

            {/* Bouton connexion */}
            <button
              type="submit"
              className="btn-primary w-full btn-lg"
              disabled={isSubmitting || authLoading}
            >
              {isSubmitting || authLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Connexion...
                </>
              ) : (
                'Se connecter'
              )}
            </button>
          </form>

          {/* Lien vers setup si première installation */}
          <p className="mt-6 text-center text-sm text-gray-500">
            Première installation ?{' '}
            <a href="/setup" className="text-gold-dark hover:text-gold font-medium">
              Configurer l'administrateur
            </a>
          </p>

          {/* Info version */}
          <p className="mt-8 text-center text-xs text-gray-400">
            Ice & Cask v0.1.0 — {' '}
            <span className="font-mono">Africa/Douala</span>
          </p>
        </div>
      </div>
    </div>
  );
}