import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, XCircle, X, FileText, Printer, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { generateInvoicePDF, generateTicket80mmPDF } from '../services/pdf';
import { formatFCFA, formatDateTimeFR } from '../utils/cn';
import { useAuth, usePermission } from '../hooks/useAuth';

export function SalesPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canCancel = usePermission('cancelSale');

  const [status, setStatus] = useState('');
  const [selectedSale, setSelectedSale] = useState<any | null>(null);
  const [cancelTarget, setCancelTarget] = useState<any | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const { data: salesRes, isLoading } = useQuery({
    queryKey: ['sales', status],
    queryFn: () => api.getSales({ status: status || undefined, pageSize: 50 }),
  });

  const sales = salesRes?.data || [];

  const cancelMutation = useMutation({
    mutationFn: () => api.cancelSale(cancelTarget.id, cancelReason.trim()),
    onSuccess: () => {
      toast.success('Vente annulée (stock et ledger restaurés)');
      setCancelTarget(null);
      setCancelReason('');
      setSelectedSale(null);
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['stock'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-cinzel text-2xl font-semibold text-black">Historique des ventes</h1>
          <p className="text-sm text-gray-500">{sales.length} vente(s) affichée(s)</p>
        </div>

        <div className="flex gap-2">
          {[
            { k: '', label: 'Toutes' },
            { k: 'ok', label: 'Validées' },
            { k: 'cancelled', label: 'Annulées' },
          ].map((opt) => (
            <button
              key={opt.k}
              onClick={() => setStatus(opt.k)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                status === opt.k
                  ? 'bg-black text-white border-black'
                  : 'bg-white text-gray-700 border-gray-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-gray-500">Chargement des ventes...</div>
        ) : sales.length === 0 ? (
          <div className="p-8 text-center text-gray-500">Aucune vente enregistrée.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-cream-dark border-b border-gray-200 text-gray-700">
                <tr>
                  <th className="px-4 py-3 font-medium">N° Ticket</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Vendeur</th>
                  <th className="px-4 py-3 font-medium">Moyen</th>
                  <th className="px-4 py-3 font-medium text-right">Total</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {sales.map((s: any) => (
                  <tr key={s.id} className="hover:bg-cream/50">
                    <td className="px-4 py-3 font-medium">{s.number}</td>
                    <td className="px-4 py-3 text-gray-500 text-xs">
                      {formatDateTimeFR(s.occurredAt)}
                    </td>
                    <td className="px-4 py-3 text-gray-700">{s.user?.name || '—'}</td>
                    <td className="px-4 py-3 uppercase text-xs">{s.method}</td>
                    <td className="px-4 py-3 text-right font-semibold">{formatFCFA(s.total)}</td>
                    <td className="px-4 py-3">
                      {s.status === 'cancelled' ? (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-red-100 text-red-700">
                          Annulée
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">
                          OK
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setSelectedSale(s)}
                          title="Voir le détail"
                          className="p-1.5 rounded hover:bg-gray-100 text-gray-600"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {s.status === 'ok' && canCancel && (
                          <button
                            onClick={() => setCancelTarget(s)}
                            title="Annuler la vente"
                            className="p-1.5 rounded hover:bg-red-50 text-red-600"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modale Détail */}
      {selectedSale && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-cinzel text-lg font-semibold">Vente {selectedSale.number}</h2>
              <button onClick={() => setSelectedSale(null)} className="p-1 text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-xs text-gray-500">
              {formatDateTimeFR(selectedSale.occurredAt)} · {selectedSale.user?.name}
            </div>
            <div className="divide-y divide-gray-100 border-t border-b border-gray-200">
              {(selectedSale.lines || []).map((l: any) => (
                <div key={l.id} className="py-2 flex justify-between text-sm">
                  <span>
                    {l.qty}× {l.nameSnapshot}
                  </span>
                  <span className="font-medium">{formatFCFA(Number(l.unitPrice) * l.qty)}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-between font-semibold">
              <span>Total</span>
              <span>{formatFCFA(selectedSale.total)}</span>
            </div>
            {selectedSale.cancelReason && (
              <p className="text-xs text-red-600 bg-red-50 p-2 rounded">
                Motif annulation : {selectedSale.cancelReason}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                onClick={() => {
                  const linesTxt = (selectedSale.lines || [])
                    .map((l: any) => `• ${l.qty}× ${l.nameSnapshot} : ${formatFCFA(Number(l.unitPrice) * l.qty)}`)
                    .join('\n');
                  const text = `ICE & CASK — Ticket ${selectedSale.number}\n${formatDateTimeFR(selectedSale.occurredAt)}\n${linesTxt}\nTotal : ${formatFCFA(selectedSale.total)} (${String(selectedSale.method).toUpperCase()})`;
                  navigator.clipboard?.writeText(text);
                  toast.success('Reçu copié pour WhatsApp / SMS');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 text-sm"
              >
                <Copy className="w-4 h-4" /> Copier reçu
              </button>
              <button
                onClick={() =>
                  generateTicket80mmPDF(selectedSale, {
                    name: user?.name || 'Utilisateur',
                    role: user?.role || '',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 text-sm"
              >
                <Printer className="w-4 h-4" /> Ticket 80 mm
              </button>
              <button
                onClick={() =>
                  generateInvoicePDF(selectedSale, {
                    name: user?.name || 'Utilisateur',
                    role: user?.role || '',
                  })
                }
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-black text-white text-sm font-medium"
              >
                <FileText className="w-4 h-4" /> Facture PDF A4
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Annulation */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 space-y-4">
            <h2 className="font-cinzel text-lg font-semibold text-red-700">
              Annuler {cancelTarget.number}
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (cancelReason.trim()) cancelMutation.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Motif d'annulation *
                </label>
                <input
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Ex: Erreur de saisie"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="px-4 py-2 text-sm rounded-lg border border-gray-300"
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  disabled={cancelMutation.isPending}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-red-600 text-white"
                >
                  Confirmer l'annulation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
