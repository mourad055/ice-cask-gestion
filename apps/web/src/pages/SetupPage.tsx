/**
 * Page de première installation — PRD §9.1 F-03.
 * Création du premier administrateur, génération code de secours 12 caractères.
 */

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '../utils/zodResolver';
import { z } from 'zod';
import { AlertCircle, CheckCircle, Copy, Loader2, Eye, EyeOff, Sun, Moon, Monitor } from 'lucide-react';
import { useTheme } from '../components/ThemeProvider';
import { BrandLogo } from '../components/BrandLogo';
import { cn } from '../utils/cn';
import { api } from '../services/api';

const setupSchema = z.object({
  login: z.string().min(3, 'Minimum 3 caractères').max(50).regex(/^[a-zA-Z0-9_.-]+$/, 'Caractères autorisés : lettres, chiffres, _ . -'),
  name: z.string().min(2, 'Minimum 2 caractères').max(120),
  password: z.string().min(8, 'Minimum 8 caractères'),
  confirmPassword: z.string()
}).refine(data => data.password === data.confirmPassword, {
  message: 'Les mots de passe ne correspondent pas',
  path: ['confirmPassword']
});

type SetupForm = z.infer<typeof setupSchema>;

export function SetupPage() {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [showPassword, setShowPassword] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [step, setStep] = useState<'form' | 'success'>('form');

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors }
  } = useForm<SetupForm>({
    resolver: zodResolver(setupSchema),
    defaultValues: { login: '', name: '', password: '', confirmPassword: '' }
  });

  const onSubmit = async (data: SetupForm) => {
    setError(null);
    setIsSubmitting(true);

    try {
      const response = (await api.setupAdmin({
        login: data.login,
        name: data.name,
        password: data.password
      })) as any;

      const code = response?.data?.recoveryCode ?? response?.recoveryCode;
      if (code) {
        setRecoveryCode(code);
      }
      setShowRecovery(true);
      setStep('success');
    } catch (err: any) {
      if (err.code === 'CONFLICT') {
        setError('Installation déjà effectuée. Redirection...');
        setTimeout(() => window.location.href = '/login', 2000);
      } else {
        setError(err.message || 'Erreur lors de l\'installation');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyRecoveryCode = () => {
    if (recoveryCode) {
      navigator.clipboard.writeText(recoveryCode);
    }
  };

  if (step === 'success') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-cream p-4">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <h1 className="font-cinzel text-3xl text-black">Ice & Cask</h1>
            <p className="text-gray-500 mt-1">Installation terminée</p>
          </div>

          <div className="card p-6 md:p-8 animate-fade-in">
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-success-bg rounded-full flex items-center justify-center mx-auto mb-4">
                <CheckCircle className="w-8 h-8 text-success" />
              </div>
              <h2 className="font-cinzel text-2xl text-black">Administrateur créé</h2>
              <p className="text-gray-500 mt-2">Votre compte est prêt. Conservez précieusement votre code de secours.</p>
            </div>

            {/* Code de secours */}
            <div className="mb-6 p-4 bg-warning-bg border border-warning/20 rounded-lg">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-medium text-warning flex items-center gap-2">
                  <AlertCircle className="w-5 h-5" />
                  Code de secours (affiché une seule fois)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 font-mono text-lg letter-wider tracking-widest bg-white px-4 py-3 rounded border text-center select-all">
                  {recoveryCode}
                </code>
                <button
                  onClick={copyRecoveryCode}
                  className="btn-secondary btn-icon p-2"
                  aria-label="Copier le code de secours"
                >
                  <Copy className="w-5 h-5" />
                </button>
              </div>
              <p className="text-xs text-warning mt-2 text-center">
                Ce code permet de réinitialiser le mot de passe admin. Il ne sera plus affiché.
              </p>
            </div>

            <div className="space-y-3">
              <button
                onClick={() => window.location.href = '/login'}
                className="btn-primary w-full btn-lg"
              >
                Aller à la connexion
              </button>
              <button
                onClick={() => { setStep('form'); setShowRecovery(false); }}
                className="btn-outline w-full"
              >
                Revenir au formulaire
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-cream p-4">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between mb-8">
          <BrandLogo variant="full" size="lg" subtitle="Première installation" className="items-center" />

          <div className="flex items-center gap-2">
            <button
              onClick={() => setTheme('light')}
              className={cn('btn-icon p-2 rounded-lg', resolvedTheme === 'light' ? 'bg-gold text-black' : 'bg-gray-100 text-gray-600')}
              aria-label="Thème clair"
            >
              <Sun className="w-5 h-5" />
            </button>
            <button
              onClick={() => setTheme('dark')}
              className={cn('btn-icon p-2 rounded-lg', resolvedTheme === 'dark' ? 'bg-gold text-black' : 'bg-gray-100 text-gray-600')}
              aria-label="Thème sombre"
            >
              <Moon className="w-5 h-5" />
            </button>
            <button
              onClick={() => setTheme('system')}
              className={cn('btn-icon p-2 rounded-lg', theme === 'system' ? 'bg-gold text-black' : 'bg-gray-100 text-gray-600')}
              aria-label="Thème système"
            >
              <Monitor className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="card p-6 md:p-8">
          <h2 className="font-cinzel text-2xl text-black mb-2 text-center">Créer l'administrateur</h2>
          <p className="text-gray-500 text-center mb-6">
            Cet utilisateur aura tous les droits. Un code de secours de 12 caractères sera généré.
          </p>

          {error && (
            <div className="mb-4 p-3 bg-error-bg border border-error/20 rounded-lg flex items-center gap-2 text-error text-sm animate-fade-in">
              <AlertCircle className="w-5 h-5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div>
              <label htmlFor="login" className="label">Identifiant</label>
              <input
                {...register('login')}
                id="login"
                type="text"
                autoComplete="username"
                className={cn('input', errors.login && 'input-error')}
                placeholder="admin"
                disabled={isSubmitting}
              />
              {errors.login && <p className="error-text">{errors.login.message}</p>}
            </div>

            <div>
              <label htmlFor="name" className="label">Nom complet</label>
              <input
                {...register('name')}
                id="name"
                type="text"
                autoComplete="name"
                className={cn('input', errors.name && 'input-error')}
                placeholder="Administrateur"
                disabled={isSubmitting}
              />
              {errors.name && <p className="error-text">{errors.name.message}</p>}
            </div>

            <div>
              <label htmlFor="password" className="label">Mot de passe</label>
              <div className="relative">
                <input
                  {...register('password')}
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  className={cn('input pr-10', errors.password && 'input-error')}
                  placeholder="••••••••"
                  disabled={isSubmitting}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  aria-label={showPassword ? 'Masquer' : 'Afficher'}
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {errors.password && <p className="error-text">{errors.password.message}</p>}
            </div>

            <div>
              <label htmlFor="confirmPassword" className="label">Confirmer le mot de passe</label>
              <input
                {...register('confirmPassword')}
                id="confirmPassword"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                className={cn('input', errors.confirmPassword && 'input-error')}
                placeholder="••••••••"
                disabled={isSubmitting}
              />
              {errors.confirmPassword && <p className="error-text">{errors.confirmPassword.message}</p>}
            </div>

            <button
              type="submit"
              className="btn-primary w-full btn-lg"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Installation...
                </>
              ) : (
                'Créer l\'administrateur'
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-gray-500">
            Déjà installé ?{' '}
            <a href="/login" className="text-gold-dark hover:text-gold font-medium">
              Se connecter
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}