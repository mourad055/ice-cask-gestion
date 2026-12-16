import { useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../hooks/useAuth';

export function ProfilePage() {
  const { user, changePassword } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error('Les nouveaux mots de passe ne correspondent pas');
      return;
    }
    try {
      setSaving(true);
      await changePassword(currentPassword, newPassword);
      toast.success('Mot de passe modifié. Veuillez vous reconnecter.');
    } catch (err: any) {
      toast.error(err.message || 'Erreur lors du changement de mot de passe');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-lg">
      <div>
        <h1 className="font-cinzel text-2xl font-semibold text-black">Mon profil</h1>
        <p className="text-sm text-gray-500">Informations de session et sécurité</p>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-gray-500">Nom</span>
          <span className="font-medium">{user?.name}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-500">Identifiant</span>
          <span className="font-mono">{user?.login}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-500">Rôle</span>
          <span className="uppercase font-medium">{user?.role}</span>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-gray-200 p-6 space-y-4"
      >
        <h2 className="font-cinzel text-base font-semibold">Changer de mot de passe</h2>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Mot de passe actuel
          </label>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Nouveau mot de passe (min 8 car.)
          </label>
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Confirmer le nouveau mot de passe
          </label>
          <input
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-black text-white disabled:opacity-50"
        >
          {saving ? 'Mise à jour...' : 'Modifier le mot de passe'}
        </button>
      </form>
    </div>
  );
}
