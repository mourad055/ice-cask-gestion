import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, UserCheck, UserX, X, Download } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { ROLES, Role, PAYMENT_METHODS, PaymentMethod } from '@icecask/shared/constants';

export function SettingsPage() {
  const queryClient = useQueryClient();

  const { data: settingsRes } = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.getSettings(),
  });
  const { data: usersRes } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.getUsers(),
  });

  const [shopName, setShopName] = useState('Ice & Cask');
  const [slogan, setSlogan] = useState('Terroirs d’exception');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [niu, setNiu] = useState('');
  const [rccm, setRccm] = useState('');
  const [invoiceNote, setInvoiceNote] = useState('');
  const [ticketNote, setTicketNote] = useState('Merci de votre visite !');
  const [autoTicket, setAutoTicket] = useState(true);
  const [bonusRate, setBonusRate] = useState('2');
  const [defaultMargin, setDefaultMargin] = useState('0.25');
  const [floatAmount, setFloatAmount] = useState('25000');
  const [minDefault, setMinDefault] = useState('2');
  const [coverDays, setCoverDays] = useState('30');
  const [lockMin, setLockMin] = useState('5');
  const [opening, setOpening] = useState<Record<string, string>>({
    cash: '0',
    momo: '0',
    om: '0',
    card: '0',
    transfer: '0',
    cheque: '0',
  });
  const [downloadingBackup, setDownloadingBackup] = useState(false);

  const [userModalOpen, setUserModalOpen] = useState(false);
  const [uLogin, setULogin] = useState('');
  const [uName, setUName] = useState('');
  const [uRole, setURole] = useState<Role>('vendeur');
  const [uPassword, setUPassword] = useState('');

  useEffect(() => {
    const s = (settingsRes?.data ?? settingsRes) as any;
    if (s && typeof s === 'object') {
      if (s.shop?.name !== undefined) setShopName(s.shop.name || 'Ice & Cask');
      if (s.shop?.slogan !== undefined) setSlogan(s.shop.slogan || '');
      if (s.shop?.address !== undefined) setAddress(s.shop.address || '');
      if (s.shop?.phone !== undefined) setPhone(s.shop.phone || '');
      if (s.shop?.email !== undefined) setEmail(s.shop.email || '');
      if (s.shop?.niu !== undefined) setNiu(s.shop.niu || '');
      if (s.shop?.rccm !== undefined) setRccm(s.shop.rccm || '');
      if (s.invoiceNote !== undefined) setInvoiceNote(s.invoiceNote || '');
      if (s.ticketNote !== undefined) setTicketNote(s.ticketNote || '');
      if (s.autoTicket !== undefined) setAutoTicket(Boolean(s.autoTicket));
      if (s.bonusRate !== undefined) setBonusRate(String(s.bonusRate));
      if (s.defaultMargin !== undefined) setDefaultMargin(String(s.defaultMargin));
      if (s.float !== undefined) setFloatAmount(String(s.float));
      else if (s.floatAmount !== undefined) setFloatAmount(String(s.floatAmount));
      if (s.minDefault !== undefined) setMinDefault(String(s.minDefault));
      else if (s.minStockDefault !== undefined) setMinDefault(String(s.minStockDefault));
      if (s.coverDays !== undefined) setCoverDays(String(s.coverDays));
      if (s.lockMin !== undefined) setLockMin(String(s.lockMin));
      if (s.opening && typeof s.opening === 'object') {
        setOpening((prev) => ({ ...prev, ...s.opening }));
      }
      localStorage.setItem(
        'icecask_shop_info',
        JSON.stringify({
          name: s.shop?.name || 'Ice & Cask',
          slogan: s.shop?.slogan || 'Terroirs d’exception',
          address: s.shop?.address || '',
          phone: s.shop?.phone || '',
          email: s.shop?.email || '',
          niu: s.shop?.niu || '',
          rccm: s.shop?.rccm || '',
          invoiceNote: s.invoiceNote || '',
          ticketNote: s.ticketNote || 'Merci de votre visite !',
        })
      );
      if (s.lockMin) localStorage.setItem('icecask_lock_min', String(s.lockMin));
      if (s.autoTicket !== undefined) localStorage.setItem('icecask_auto_ticket', s.autoTicket ? '1' : '0');
    }
  }, [settingsRes]);

  const saveSettingsMutation = useMutation({
    mutationFn: () => {
      const cleanOpening: Record<string, string> = {};
      for (const m of PAYMENT_METHODS) {
        cleanOpening[m] = String(Math.max(0, Math.floor(Number(opening[m] || 0))));
      }
      return api.updateSettings({
        shop: {
          name: shopName.trim() || 'Ice & Cask',
          slogan: slogan.trim(),
          address: address.trim(),
          phone: phone.trim(),
          email: email.trim() ? email.trim() : null,
          niu: niu.trim(),
          rccm: rccm.trim(),
        },
        invoiceNote: invoiceNote.trim(),
        ticketNote: ticketNote.trim(),
        autoTicket,
        bonusRate: Number(bonusRate),
        defaultMargin: Number(defaultMargin),
        minDefault: Number(minDefault),
        coverDays: Number(coverDays),
        lockMin: Number(lockMin),
        float: String(Math.max(0, Math.floor(Number(floatAmount || 0)))),
        opening: cleanOpening,
      });
    },
    onSuccess: () => {
      localStorage.setItem(
        'icecask_shop_info',
        JSON.stringify({
          name: shopName.trim() || 'Ice & Cask',
          slogan: slogan.trim(),
          address: address.trim(),
          phone: phone.trim(),
          email: email.trim(),
          niu: niu.trim(),
          rccm: rccm.trim(),
          invoiceNote: invoiceNote.trim(),
          ticketNote: ticketNote.trim(),
        })
      );
      localStorage.setItem('icecask_lock_min', String(Number(lockMin) || 5));
      localStorage.setItem('icecask_auto_ticket', autoTicket ? '1' : '0');
      toast.success('Réglages enregistrés');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handleDownloadBackup = async () => {
    setDownloadingBackup(true);
    try {
      const res = await fetch('/api/backup', { credentials: 'include' });
      if (!res.ok) throw new Error('Échec du téléchargement de la sauvegarde');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `icecask-backup-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Sauvegarde JSON téléchargée');
    } catch (err: any) {
      toast.error(err?.message || 'Erreur sauvegarde');
    } finally {
      setDownloadingBackup(false);
    }
  };

  const createUserMutation = useMutation({
    mutationFn: () =>
      api.createUser({
        login: uLogin.trim(),
        name: uName.trim(),
        role: uRole,
        password: uPassword,
      }),
    onSuccess: () => {
      toast.success('Utilisateur créé');
      setUserModalOpen(false);
      setULogin('');
      setUName('');
      setUPassword('');
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggleUserMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      api.updateUser(Number(id), { active }),
    onSuccess: () => {
      toast.success('Statut utilisateur mis à jour');
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const users = usersRes?.data || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-cinzel text-2xl font-semibold text-black">Réglages & Équipe</h1>
        <p className="text-sm text-gray-500">Configuration de la cave et gestion des comptes</p>
      </div>

      {/* Paramètres généraux */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveSettingsMutation.mutate();
        }}
        className="bg-white rounded-xl border border-gray-200 p-6 space-y-5 max-w-4xl"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="font-cinzel text-base font-semibold">Identité, facturation & paramètres boutique</h2>
          <button
            type="button"
            onClick={handleDownloadBackup}
            disabled={downloadingBackup}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-300 hover:bg-gray-50"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadingBackup ? 'Export...' : 'Sauvegarde JSON'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Nom de la cave</label>
            <input
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Slogan</label>
            <input
              value={slogan}
              onChange={(e) => setSlogan(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Téléphone</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+237 6XX XXX XXX"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Adresse</label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Douala, Cameroun"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="contact@icecask.cm"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">NIU</label>
            <input
              value={niu}
              onChange={(e) => setNiu(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">RCCM</label>
            <input
              value={rccm}
              onChange={(e) => setRccm(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Taux bonus fidélité (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              step="0.5"
              value={bonusRate}
              onChange={(e) => setBonusRate(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Marge par défaut (ex: 0.25)</label>
            <input
              type="number"
              min={0}
              max={10}
              step="0.05"
              value={defaultMargin}
              onChange={(e) => setDefaultMargin(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Fond de caisse (FCFA)</label>
            <input
              type="number"
              min={0}
              value={floatAmount}
              onChange={(e) => setFloatAmount(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Stock minimum par défaut</label>
            <input
              type="number"
              min={0}
              value={minDefault}
              onChange={(e) => setMinDefault(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Couverture réassort (jours)</label>
            <input
              type="number"
              min={1}
              max={365}
              value={coverDays}
              onChange={(e) => setCoverDays(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Verrouillage auto (minutes)</label>
            <input
              type="number"
              min={1}
              max={60}
              value={lockMin}
              onChange={(e) => setLockMin(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-gray-700 mb-1">Note pied de facture A4</label>
            <input
              value={invoiceNote}
              onChange={(e) => setInvoiceNote(e.target.value)}
              placeholder="Conditions ou mentions sur facture..."
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-gray-700 mb-1">Message pied de ticket 80 mm</label>
            <input
              value={ticketNote}
              onChange={(e) => setTicketNote(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div className="flex items-center gap-2 pt-5">
            <input
              id="autoTicket"
              type="checkbox"
              checked={autoTicket}
              onChange={(e) => setAutoTicket(e.target.checked)}
              className="rounded border-gray-300 text-gold focus:ring-gold"
            />
            <label htmlFor="autoTicket" className="text-xs font-medium text-gray-700">
              Ticket 80 mm automatique après vente
            </label>
          </div>
        </div>

        <div className="border-t border-gray-100 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
            Soldes d’ouverture par mode de paiement (FCFA)
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {PAYMENT_METHODS.map((m: PaymentMethod) => (
              <div key={m}>
                <label className="block text-[11px] font-medium text-gray-600 uppercase mb-1">
                  {m}
                </label>
                <input
                  type="number"
                  min={0}
                  value={opening[m] ?? '0'}
                  onChange={(e) => setOpening((prev) => ({ ...prev, [m]: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saveSettingsMutation.isPending}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-black text-white"
          >
            {saveSettingsMutation.isPending ? 'Enregistrement...' : 'Enregistrer les réglages'}
          </button>
        </div>
      </form>

      {/* Utilisateurs */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="p-4 border-b border-gray-200 flex items-center justify-between">
          <h2 className="font-cinzel text-base font-semibold">Utilisateurs ({users.length})</h2>
          <button
            onClick={() => setUserModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-black text-white"
          >
            <Plus className="w-3.5 h-3.5" /> Nouvel utilisateur
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-cream-dark border-b border-gray-200 text-gray-700">
              <tr>
                <th className="px-4 py-3 font-medium">Identifiant</th>
                <th className="px-4 py-3 font-medium">Nom</th>
                <th className="px-4 py-3 font-medium">Rôle</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {users.map((u: any) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-mono text-xs">{u.login}</td>
                  <td className="px-4 py-3 font-medium">{u.name}</td>
                  <td className="px-4 py-3 uppercase text-xs">{u.role}</td>
                  <td className="px-4 py-3">
                    {u.active ? (
                      <span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">
                        Actif
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-600">
                        Désactivé
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => toggleUserMutation.mutate({ id: u.id, active: !u.active })}
                      title={u.active ? 'Désactiver' : 'Activer'}
                      className="p-1.5 rounded hover:bg-gray-100 text-gray-600"
                    >
                      {u.active ? <UserX className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modale Nouvel utilisateur */}
      {userModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-cinzel text-lg font-semibold">Nouvel utilisateur</h2>
              <button onClick={() => setUserModalOpen(false)} className="p-1 text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createUserMutation.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Identifiant *</label>
                <input
                  required
                  value={uLogin}
                  onChange={(e) => setULogin(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Nom complet *</label>
                <input
                  required
                  value={uName}
                  onChange={(e) => setUName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Rôle *</label>
                <select
                  value={uRole}
                  onChange={(e) => setURole(e.target.value as Role)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Mot de passe *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={uPassword}
                  onChange={(e) => setUPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUserModalOpen(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-gray-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={createUserMutation.isPending}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-black text-white"
                >
                  Créer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
