import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Check, XCircle, X, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { generateExpensePDF } from '../services/pdf';
import { formatFCFA, formatDateFR, generateClientUuid } from '../utils/cn';
import { PAYMENT_METHODS } from '@icecask/shared/constants';
import { useAuth, usePermission } from '../hooks/useAuth';

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  pending: { label: 'En attente', cls: 'bg-amber-100 text-amber-800' },
  validated: { label: 'Validée', cls: 'bg-green-100 text-green-700' },
  rejected: { label: 'Rejetée', cls: 'bg-red-100 text-red-700' },
};

export function ExpensesPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canCreate = usePermission('expenses');
  const canValidate = usePermission('expValidate');

  const [statusFilter, setStatusFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [categoryId, setCategoryId] = useState('');
  const [label, setLabel] = useState('');
  const [beneficiary, setBeneficiary] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<string>('cash');

  const { data: categoriesRes } = useQuery({
    queryKey: ['expense-categories'],
    queryFn: () => api.getExpenseCategories(),
  });
  const { data: expensesRes, isLoading } = useQuery({
    queryKey: ['expenses', statusFilter],
    queryFn: () => api.getExpenses({ status: statusFilter || undefined, pageSize: 100 }),
  });

  const categories = categoriesRes?.data || [];
  const expenses = expensesRes?.data || [];

  const createMutation = useMutation({
    mutationFn: () =>
      api.createExpense({
        expenseDate,
        categoryId: Number(categoryId),
        label: label.trim() || null,
        beneficiary: beneficiary.trim() || null,
        amount,
        method,
        clientUuid: generateClientUuid(),
      }),
    onSuccess: () => {
      toast.success('Dépense enregistrée (en attente de validation)');
      setCreateOpen(false);
      setLabel('');
      setBeneficiary('');
      setAmount('');
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const validateMutation = useMutation({
    mutationFn: ({ id, status, rejectReason }: { id: string; status: 'validated' | 'rejected'; rejectReason?: string }) =>
      api.validateExpense(id, status, rejectReason),
    onSuccess: () => {
      toast.success('Statut mis à jour');
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['accounting'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-cinzel text-2xl font-semibold text-black">Dépenses</h1>
          <p className="text-sm text-gray-500">Saisie et circuit de validation comptable SYSCOHADA</p>
        </div>

        {canCreate && (
          <button
            onClick={() => {
              if (!categoryId && categories[0]) setCategoryId(categories[0].id);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-black text-white hover:bg-black-soft"
          >
            <Plus className="w-4 h-4" />
            Nouvelle dépense
          </button>
        )}
      </div>

      <div className="flex gap-2">
        {['', 'pending', 'validated', 'rejected'].map((st) => (
          <button
            key={st}
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
              statusFilter === st
                ? 'bg-black text-white border-black'
                : 'bg-white text-gray-700 border-gray-300'
            }`}
          >
            {st === '' ? 'Toutes' : STATUS_BADGE[st]?.label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-gray-500">Chargement...</div>
        ) : expenses.length === 0 ? (
          <div className="p-8 text-center text-gray-500">Aucune dépense enregistrée.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-cream-dark border-b border-gray-200 text-gray-700">
                <tr>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Catégorie</th>
                  <th className="px-4 py-3 font-medium">Libellé / Bénéficiaire</th>
                  <th className="px-4 py-3 font-medium">Moyen</th>
                  <th className="px-4 py-3 font-medium text-right">Montant</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {expenses.map((e: any) => {
                  const badge = STATUS_BADGE[e.status] || { label: e.status, cls: 'bg-gray-100' };
                  const canAct =
                    e.status === 'pending' &&
                    canValidate &&
                    (Number(e.createdBy) !== user?.id || user?.role === 'admin');

                  return (
                    <tr key={e.id} className="hover:bg-cream/50">
                      <td className="px-4 py-3 text-gray-600">{formatDateFR(e.expenseDate)}</td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-xs text-gray-500 mr-1">
                          {e.category?.accountCode}
                        </span>
                        {e.category?.label}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{e.label || '—'}</div>
                        {e.beneficiary && <div className="text-xs text-gray-500">{e.beneficiary}</div>}
                      </td>
                      <td className="px-4 py-3 uppercase text-xs">{e.method}</td>
                      <td className="px-4 py-3 text-right font-semibold">{formatFCFA(e.amount)}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() =>
                              generateExpensePDF(e, {
                                name: user?.name || 'Utilisateur',
                                role: user?.role || '',
                              })
                            }
                            title="Pièce de dépense PDF A4"
                            className="p-1.5 rounded hover:bg-gray-100 text-gray-700"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          {canAct && (
                            <>
                              <button
                                onClick={() =>
                                  validateMutation.mutate({ id: e.id, status: 'validated' })
                                }
                                title="Valider"
                                className="p-1.5 rounded hover:bg-green-50 text-green-700"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => {
                                  const reason = window.prompt('Motif du rejet :');
                                  if (reason && reason.trim()) {
                                    validateMutation.mutate({
                                      id: e.id,
                                      status: 'rejected',
                                      rejectReason: reason.trim(),
                                    });
                                  }
                                }}
                                title="Rejeter"
                                className="p-1.5 rounded hover:bg-red-50 text-red-600"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            </>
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

      {/* Modale Nouvelle dépense */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-cinzel text-lg font-semibold">Nouvelle dépense</h2>
              <button onClick={() => setCreateOpen(false)} className="p-1 text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createMutation.mutate();
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Catégorie *</label>
                  <select
                    required
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  >
                    <option value="">Choisir...</option>
                    {categories.map((c: any) => (
                      <option key={c.id} value={c.id}>
                        {c.accountCode} · {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Libellé</label>
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Bénéficiaire</label>
                  <input
                    value={beneficiary}
                    onChange={(e) => setBeneficiary(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Moyen *</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  >
                    {PAYMENT_METHODS.filter((m) => m !== 'account').map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Montant (FCFA) *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-gray-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-black text-white"
                >
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
