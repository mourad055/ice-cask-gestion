import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, ArrowDownCircle, ArrowUpCircle, History, Edit2, RotateCcw, X, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { generateStatementPDF } from '../services/pdf';
import { formatFCFA, formatDateTimeFR, generateClientUuid } from '../utils/cn';
import { PAYMENT_METHODS } from '@icecask/shared/constants';
import { useAuth, usePermission } from '../hooks/useAuth';

function generateCardCode() {
  return `C${String(Math.floor(100000 + Math.random() * 900000))}`;
}

export function CustomersPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canEditTerms = usePermission('custTerms');
  const canDeposit = usePermission('deposit');
  const canWithdraw = usePermission('withdraw');
  const canReverse = usePermission('delPayment');

  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'debtor' | 'creditor'>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [cardCode, setCardCode] = useState(generateCardCode());
  const [discountPct, setDiscountPct] = useState('0');
  const [overdraftLimit, setOverdraftLimit] = useState('0');
  const [bonusEnabled, setBonusEnabled] = useState(true);

  const [txTarget, setTxTarget] = useState<{ customer: any; kind: 'deposit' | 'withdraw' } | null>(null);
  const [txAmount, setTxAmount] = useState('');
  const [txMethod, setTxMethod] = useState<string>('cash');
  const [txNote, setTxNote] = useState('');

  const [ledgerCustomer, setLedgerCustomer] = useState<any | null>(null);

  const { data: customersRes, isLoading } = useQuery({
    queryKey: ['customers', q, filter],
    queryFn: () =>
      api.getCustomers({
        q: q || undefined,
        debtor: filter === 'debtor' ? true : undefined,
        creditor: filter === 'creditor' ? true : undefined,
        pageSize: 100,
      }),
  });

  const { data: ledgerRes, isLoading: loadingLedger } = useQuery({
    queryKey: ['customer-ledger', ledgerCustomer?.id],
    queryFn: () => api.getCustomerLedger(ledgerCustomer.id),
    enabled: !!ledgerCustomer,
  });

  const customers = customersRes?.data || [];
  const ledgerEntries = ledgerRes?.data || [];

  const saveCustomerMutation = useMutation({
    mutationFn: () => {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        phone: phone.trim() || null,
        discountPct: Number(discountPct || 0),
        overdraftLimit: overdraftLimit || '0',
        bonusEnabled,
      };
      if (editingId) {
        return api.updateCustomer(editingId, payload);
      }
      return api.createCustomer({ ...payload, cardCode: cardCode.trim() });
    },
    onSuccess: () => {
      toast.success(editingId ? 'Client mis à jour' : 'Client créé');
      setFormOpen(false);
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const txMutation = useMutation({
    mutationFn: () => {
      const body = {
        amount: txAmount,
        method: txMethod,
        note: txNote.trim() || undefined,
        clientUuid: generateClientUuid(),
      };
      return txTarget!.kind === 'deposit'
        ? api.depositCustomer(txTarget!.customer.id, body)
        : api.withdrawCustomer(txTarget!.customer.id, body);
    },
    onSuccess: () => {
      toast.success(txTarget?.kind === 'deposit' ? 'Dépôt enregistré' : 'Retrait enregistré');
      setTxTarget(null);
      setTxAmount('');
      setTxNote('');
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['customer-ledger'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reverseMutation = useMutation({
    mutationFn: ({ customerId, ledgerId }: { customerId: string; ledgerId: string }) => {
      const reason = window.prompt('Motif de la contre-passation :');
      if (!reason || !reason.trim()) throw new Error('Motif requis');
      return api.reverseCustomerPayment(customerId, {
        ledgerId: Number(ledgerId),
        reason: reason.trim(),
        clientUuid: generateClientUuid(),
      });
    },
    onSuccess: () => {
      toast.success('Écriture contre-passée');
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['customer-ledger'] });
    },
    onError: (err: Error) => {
      if (err.message !== 'Motif requis') toast.error(err.message);
    },
  });

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setPhone('');
    setCardCode(generateCardCode());
    setDiscountPct('0');
    setOverdraftLimit('0');
    setBonusEnabled(true);
    setFormOpen(true);
  };

  const openEdit = (c: any) => {
    setEditingId(c.id);
    setName(c.name);
    setPhone(c.phone || '');
    setCardCode(c.cardCode);
    setDiscountPct(String(c.discountPct ?? 0));
    setOverdraftLimit(String(c.overdraftLimit ?? '0'));
    setBonusEnabled(Boolean(c.bonusEnabled));
    setFormOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-cinzel text-2xl font-semibold text-black">Clients & Fidélité</h1>
          <p className="text-sm text-gray-500">{customers.length} compte(s) client(s)</p>
        </div>

        {canEditTerms && (
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-black text-white hover:bg-black-soft"
          >
            <Plus className="w-4 h-4" />
            Nouveau client
          </button>
        )}
      </div>

      {/* Filtres */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher par nom, téléphone ou carte C######..."
            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div className="flex gap-2">
          {[
            { k: 'all', label: 'Tous' },
            { k: 'creditor', label: 'Créditeurs' },
            { k: 'debtor', label: 'Débiteurs' },
          ].map((f) => (
            <button
              key={f.k}
              onClick={() => setFilter(f.k as any)}
              className={`px-3 py-2 rounded-lg text-xs font-medium border ${
                filter === f.k
                  ? 'bg-black text-white border-black'
                  : 'bg-white text-gray-700 border-gray-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tableau */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-gray-500">Chargement...</div>
        ) : customers.length === 0 ? (
          <div className="p-8 text-center text-gray-500">Aucun client trouvé.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-cream-dark border-b border-gray-200 text-gray-700">
                <tr>
                  <th className="px-4 py-3 font-medium">Carte</th>
                  <th className="px-4 py-3 font-medium">Nom</th>
                  <th className="px-4 py-3 font-medium">Remise</th>
                  <th className="px-4 py-3 font-medium text-right">Découvert max</th>
                  <th className="px-4 py-3 font-medium text-right">Solde</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {customers.map((c: any) => {
                  const bal = BigInt(c.balance || 0);
                  return (
                    <tr key={c.id} className="hover:bg-cream/50">
                      <td className="px-4 py-3 font-mono text-xs">{c.cardCode}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{c.name}</div>
                        {c.phone && <div className="text-xs text-gray-500">{c.phone}</div>}
                      </td>
                      <td className="px-4 py-3">{c.discountPct}%</td>
                      <td className="px-4 py-3 text-right text-gray-600">
                        {formatFCFA(c.overdraftLimit)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-semibold ${
                          bal < 0n ? 'text-red-600' : 'text-green-700'
                        }`}
                      >
                        {formatFCFA(c.balance)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {canDeposit && (
                            <button
                              onClick={() => setTxTarget({ customer: c, kind: 'deposit' })}
                              title="Dépôt"
                              className="p-1.5 rounded hover:bg-green-50 text-green-700"
                            >
                              <ArrowDownCircle className="w-4 h-4" />
                            </button>
                          )}
                          {canWithdraw && (
                            <button
                              onClick={() => setTxTarget({ customer: c, kind: 'withdraw' })}
                              title="Retrait"
                              className="p-1.5 rounded hover:bg-amber-50 text-amber-700"
                            >
                              <ArrowUpCircle className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => setLedgerCustomer(c)}
                            title="Historique compte"
                            className="p-1.5 rounded hover:bg-gray-100 text-gray-600"
                          >
                            <History className="w-4 h-4" />
                          </button>
                          {canEditTerms && (
                            <button
                              onClick={() => openEdit(c)}
                              title="Modifier"
                              className="p-1.5 rounded hover:bg-gray-100 text-gray-600"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modale Création / Édition */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-cinzel text-lg font-semibold">
                {editingId ? 'Modifier le client' : 'Nouveau client'}
              </h2>
              <button onClick={() => setFormOpen(false)} className="p-1 text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveCustomerMutation.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Nom *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Téléphone</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Code carte</label>
                  <input
                    required
                    disabled={!!editingId}
                    value={cardCode}
                    onChange={(e) => setCardCode(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono disabled:bg-gray-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Remise (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step="0.5"
                    value={discountPct}
                    onChange={(e) => setDiscountPct(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Découvert max (FCFA)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={overdraftLimit}
                    onChange={(e) => setOverdraftLimit(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={bonusEnabled}
                  onChange={(e) => setBonusEnabled(e.target.checked)}
                />
                Bonus fidélité activé
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-gray-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saveCustomerMutation.isPending}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-black text-white"
                >
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modale Dépôt / Retrait */}
      {txTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 space-y-4">
            <h2 className="font-cinzel text-lg font-semibold">
              {txTarget.kind === 'deposit' ? 'Dépôt client' : 'Retrait client'} —{' '}
              {txTarget.customer.name}
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                txMutation.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Montant (FCFA)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Moyen</label>
                <select
                  value={txMethod}
                  onChange={(e) => setTxMethod(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                >
                  {PAYMENT_METHODS.filter((m) => m !== 'account').map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Note</label>
                <input
                  value={txNote}
                  onChange={(e) => setTxNote(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTxTarget(null)}
                  className="px-4 py-2 text-sm rounded-lg border border-gray-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={txMutation.isPending}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-black text-white"
                >
                  Valider
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modale Ledger */}
      {ledgerCustomer && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-cinzel text-lg font-semibold">
                Relevé — {ledgerCustomer.name} ({formatFCFA(ledgerCustomer.balance)})
              </h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    const res = await api.getCustomerStatement(ledgerCustomer.id);
                    if (res.data) {
                      generateStatementPDF(res.data, {
                        name: user?.name || 'Utilisateur',
                        role: user?.role || '',
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black text-white text-xs font-medium"
                >
                  <FileText className="w-3.5 h-3.5" /> Relevé PDF A4
                </button>
                <button onClick={() => setLedgerCustomer(null)} className="p-1 text-gray-400">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            {loadingLedger ? (
              <div className="p-6 text-center text-gray-500">Chargement...</div>
            ) : ledgerEntries.length === 0 ? (
              <div className="p-6 text-center text-gray-500">Aucune écriture.</div>
            ) : (
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-700">
                  <tr>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Type</th>
                    <th className="px-3 py-2 font-medium text-right">Montant</th>
                    <th className="px-3 py-2 font-medium">Note</th>
                    {canReverse && <th className="px-3 py-2"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {ledgerEntries.map((e: any) => (
                    <tr key={e.id}>
                      <td className="px-3 py-2 text-xs text-gray-500">
                        {formatDateTimeFR(e.occurredAt)}
                      </td>
                      <td className="px-3 py-2 text-xs">{e.type}</td>
                      <td
                        className={`px-3 py-2 text-right font-medium ${
                          BigInt(e.amount) >= 0n ? 'text-green-700' : 'text-red-600'
                        }`}
                      >
                        {formatFCFA(e.amount)}
                      </td>
                      <td className="px-3 py-2 text-xs text-gray-500">{e.note || '—'}</td>
                      {canReverse && (
                        <td className="px-3 py-2 text-right">
                          {(e.type === 'deposit' || e.type === 'withdrawal') && (
                            <button
                              onClick={() =>
                                reverseMutation.mutate({
                                  customerId: ledgerCustomer.id,
                                  ledgerId: e.id,
                                })
                              }
                              title="Contre-passer"
                              className="p-1 text-gray-400 hover:text-red-600"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
