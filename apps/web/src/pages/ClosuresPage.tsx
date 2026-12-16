import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock, RotateCcw, Eye, Check, Printer, X, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { generateClosurePDF } from '../services/pdf';
import { formatFCFA, formatDateTimeFR, generateClientUuid } from '../utils/cn';
import { REOPEN_REASONS } from '@icecask/shared/constants';
import { useAuth, usePermission } from '../hooks/useAuth';

const REOPEN_LABELS: Record<string, string> = {
  erreur_comptage: 'Erreur de comptage',
  oubli_vente: 'Oubli de vente à saisir',
  autre: 'Autre motif',
};

export function ClosuresPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canInbox = usePermission('closuresInbox');
  const canReopenAny = usePermission('reopenAny');

  const [cashCounted, setCashCounted] = useState('0');
  const [note, setNote] = useState('');
  const [selectedClosure, setSelectedClosure] = useState<any | null>(null);

  const [reopenTarget, setReopenTarget] = useState<any | null>(null);
  const [reopenReason, setReopenReason] = useState<string>('erreur_comptage');
  const [otherReason, setOtherReason] = useState('');

  const { data: previewRes, isLoading: loadingPreview } = useQuery({
    queryKey: ['closures', 'preview'],
    queryFn: () => api.getClosurePreview(),
  });

  const { data: closuresRes, isLoading: loadingList } = useQuery({
    queryKey: ['closures', 'list'],
    queryFn: () => api.getClosures({ pageSize: 50 }),
  });

  const preview = previewRes?.data;
  const closures = closuresRes?.data || [];

  const cashExpected = Number(preview?.cashExpected || 0);
  const countedNum = Number(cashCounted || 0);
  const variance = countedNum - cashExpected;

  const closeMutation = useMutation({
    mutationFn: () =>
      api.closeCash({
        cashCounted: String(Math.max(0, countedNum)),
        note: note.trim() || null,
        clientUuid: generateClientUuid(),
      }),
    onSuccess: (res: any) => {
      toast.success(`Clôture ${res.data?.number || ''} enregistrée`);
      setNote('');
      setCashCounted('0');
      setSelectedClosure(res.data);
      queryClient.invalidateQueries({ queryKey: ['closures'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reopenMutation = useMutation({
    mutationFn: () =>
      api.reopenClosure(reopenTarget.id, {
        reason: reopenReason,
        otherReason: reopenReason === 'autre' ? otherReason.trim() : undefined,
        clientUuid: generateClientUuid(),
      }),
    onSuccess: () => {
      toast.success('Clôture rouverte');
      setReopenTarget(null);
      setOtherReason('');
      queryClient.invalidateQueries({ queryKey: ['closures'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const seenMutation = useMutation({
    mutationFn: (id: string) => api.markClosureSeen(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['closures'] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-cinzel text-2xl font-semibold text-black">Clôtures de caisse</h1>
        <p className="text-sm text-gray-500">Z-journal, comptage espèces et réouvertures</p>
      </div>

      {/* Aperçu clôture courante */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
        <h2 className="font-cinzel text-lg font-semibold flex items-center gap-2">
          <Lock className="w-5 h-5 text-gold" />
          Clôture de ma période en cours
        </h2>

        {loadingPreview ? (
          <p className="text-sm text-gray-500">Calcul de l'aperçu...</p>
        ) : preview ? (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-3 bg-cream rounded-lg">
                <p className="text-xs text-gray-500">Tickets validés</p>
                <p className="text-lg font-semibold">{preview.ticketsCount}</p>
              </div>
              <div className="p-3 bg-cream rounded-lg">
                <p className="text-xs text-gray-500">Chiffre d'affaires</p>
                <p className="text-lg font-semibold text-gold-dark">
                  {formatFCFA(preview.revenue)}
                </p>
              </div>
              <div className="p-3 bg-cream rounded-lg">
                <p className="text-xs text-gray-500">Dépôts clients</p>
                <p className="text-lg font-semibold">{formatFCFA(preview.depositsTotal)}</p>
              </div>
              <div className="p-3 bg-cream rounded-lg">
                <p className="text-xs text-gray-500">Espèces attendues</p>
                <p className="text-lg font-semibold">{formatFCFA(cashExpected)}</p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                closeMutation.mutate();
              }}
              className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end pt-2 border-t border-gray-100"
            >
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Espèces comptées (FCFA) *
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={cashCounted}
                  onChange={(e) => setCashCounted(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-semibold"
                />
              </div>

              <div className="md:col-span-3">
                <p className="text-xs text-gray-500 mb-1">Écart constaté</p>
                <p
                  className={`text-base font-semibold py-2 ${
                    variance === 0
                      ? 'text-green-700'
                      : variance > 0
                        ? 'text-blue-700'
                        : 'text-red-600'
                  }`}
                >
                  {variance > 0 ? `+${formatFCFA(variance)}` : formatFCFA(variance)}
                </p>
              </div>

              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-gray-700 mb-1">Note</label>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Observation éventuelle..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={closeMutation.isPending}
                  className="w-full py-2.5 px-4 rounded-lg bg-black text-white text-sm font-medium hover:bg-black-soft disabled:opacity-50"
                >
                  {closeMutation.isPending ? 'Clôture...' : 'Clôturer'}
                </button>
              </div>
            </form>
          </>
        ) : null}
      </div>

      {/* Historique des clôtures */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="p-4 border-b border-gray-200">
          <h2 className="font-cinzel text-base font-semibold">Historique des clôtures</h2>
        </div>
        {loadingList ? (
          <div className="p-8 text-center text-gray-500">Chargement...</div>
        ) : closures.length === 0 ? (
          <div className="p-8 text-center text-gray-500">Aucune clôture enregistrée.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-cream-dark border-b border-gray-200 text-gray-700">
                <tr>
                  <th className="px-4 py-3 font-medium">N° Z</th>
                  <th className="px-4 py-3 font-medium">Vendeur</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium text-right">CA</th>
                  <th className="px-4 py-3 font-medium text-right">Écart</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {closures.map((c: any) => {
                  const seenBy = Array.isArray(c.seenBy) ? c.seenBy : [];
                  const isUnseen = canInbox && user && !seenBy.includes(user.id);
                  const canReopen = !c.reopenedAt && (Number(c.userId) === user?.id || canReopenAny);
                  const v = BigInt(c.variance || 0);

                  return (
                    <tr key={c.id} className="hover:bg-cream/50">
                      <td className="px-4 py-3 font-mono text-xs font-medium">
                        {c.number}
                        {isUnseen && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-gold/20 text-gold-dark text-[10px] font-sans">
                            Nouveau
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">{c.user?.name || '—'}</td>
                      <td className="px-4 py-3 text-xs text-gray-500">
                        {formatDateTimeFR(c.closedAt)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">
                        {formatFCFA(c.revenue)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-medium ${
                          v === 0n ? 'text-green-700' : 'text-red-600'
                        }`}
                      >
                        {formatFCFA(c.variance)}
                      </td>
                      <td className="px-4 py-3">
                        {c.reopenedAt ? (
                          <span className="px-2 py-0.5 rounded-full text-xs bg-amber-100 text-amber-800">
                            Rouverte
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">
                            Clôturée
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => setSelectedClosure(c)}
                            title="Voir le Z-journal"
                            className="p-1.5 rounded hover:bg-gray-100 text-gray-600"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {isUnseen && (
                            <button
                              onClick={() => seenMutation.mutate(c.id)}
                              title="Marquer comme vu"
                              className="p-1.5 rounded hover:bg-green-50 text-green-700"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          )}
                          {canReopen && (
                            <button
                              onClick={() => setReopenTarget(c)}
                              title="Rouvrir la caisse"
                              className="p-1.5 rounded hover:bg-amber-50 text-amber-700"
                            >
                              <RotateCcw className="w-4 h-4" />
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

      {/* Modale Détail Z-Journal */}
      {selectedClosure && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-cinzel text-lg font-semibold">Z-Journal {selectedClosure.number}</h2>
              <button onClick={() => setSelectedClosure(null)} className="p-1 text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-xs text-gray-500">
              Clôturée le {formatDateTimeFR(selectedClosure.closedAt)} par {selectedClosure.user?.name}
            </div>
            <div className="space-y-1.5 text-sm border-t border-b border-gray-200 py-3">
              <div className="flex justify-between">
                <span>Tickets validés</span>
                <span className="font-medium">{selectedClosure.ticketsCount}</span>
              </div>
              <div className="flex justify-between">
                <span>Chiffre d'affaires</span>
                <span className="font-semibold">{formatFCFA(selectedClosure.revenue)}</span>
              </div>
              <div className="flex justify-between">
                <span>Dépôts clients</span>
                <span>{formatFCFA(selectedClosure.depositsTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Fond de caisse</span>
                <span>{formatFCFA(selectedClosure.floatAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span>Espèces attendues</span>
                <span>{formatFCFA(selectedClosure.cashExpected)}</span>
              </div>
              <div className="flex justify-between">
                <span>Espèces comptées</span>
                <span className="font-semibold">{formatFCFA(selectedClosure.cashCounted)}</span>
              </div>
              <div className="flex justify-between font-semibold pt-1 border-t border-gray-100">
                <span>Écart</span>
                <span>{formatFCFA(selectedClosure.variance)}</span>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => window.print()}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2 rounded-lg border border-gray-300 text-sm"
              >
                <Printer className="w-4 h-4" /> Imprimer
              </button>
              <button
                onClick={() =>
                  generateClosurePDF(selectedClosure, {
                    name: user?.name || 'Utilisateur',
                    role: user?.role || '',
                  })
                }
                className="flex-1 inline-flex items-center justify-center gap-2 py-2 rounded-lg bg-black text-white text-sm font-medium"
              >
                <FileText className="w-4 h-4" /> PDF A4
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Réouverture */}
      {reopenTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 space-y-4">
            <h2 className="font-cinzel text-lg font-semibold">Rouvrir {reopenTarget.number}</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                reopenMutation.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Motif *</label>
                <select
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                >
                  {REOPEN_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {REOPEN_LABELS[r] || r}
                    </option>
                  ))}
                </select>
              </div>
              {reopenReason === 'autre' && (
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Précision *
                  </label>
                  <input
                    required
                    value={otherReason}
                    onChange={(e) => setOtherReason(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReopenTarget(null)}
                  className="px-4 py-2 text-sm rounded-lg border border-gray-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={reopenMutation.isPending}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-black text-white"
                >
                  Confirmer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
