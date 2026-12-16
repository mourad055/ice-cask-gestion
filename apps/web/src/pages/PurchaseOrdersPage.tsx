import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Check, Truck, CreditCard, XCircle, RefreshCw, Trash2, X, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { generateOrderPDF } from '../services/pdf';
import { formatFCFA, formatDateFR, generateClientUuid } from '../utils/cn';
import { PAYMENT_METHODS } from '@icecask/shared/constants';
import { useAuth, usePermission } from '../hooks/useAuth';

type Tab = 'orders' | 'reorder';

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  draft: { label: 'Brouillon', cls: 'bg-gray-100 text-gray-700' },
  ordered: { label: 'Commandé', cls: 'bg-blue-100 text-blue-700' },
  cancelled: { label: 'Annulé', cls: 'bg-red-100 text-red-700' },
};

const METHOD_LABELS: Record<string, string> = {
  cash: 'Espèces',
  momo: 'MTN MoMo',
  om: 'Orange Money',
  bank: 'Virement / Banque',
  account: 'Compte',
};

export function PurchaseOrdersPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canOrder = usePermission('orders');
  const canReceive = usePermission('receive');
  const canPay = usePermission('payOrder');

  const [tab, setTab] = useState<Tab>('orders');
  const [statusFilter, setStatusFilter] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [reference, setReference] = useState('');
  const [lines, setLines] = useState<Array<{ productId: string; qtyOrdered: string; unitCost: string }>>([
    { productId: '', qtyOrdered: '1', unitCost: '0' },
  ]);

  const [receivePO, setReceivePO] = useState<any | null>(null);
  const [receiveQtys, setReceiveQtys] = useState<Record<string, string>>({});

  const [payPO, setPayPO] = useState<any | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<string>('cash');

  const { data: ordersRes, isLoading } = useQuery({
    queryKey: ['purchase-orders', statusFilter],
    queryFn: () => api.getPurchaseOrders({ status: statusFilter || undefined }),
  });

  const { data: reorderRes, isLoading: loadingReorder } = useQuery({
    queryKey: ['reorder-suggestions'],
    queryFn: () => api.getReorderSuggestions(),
    enabled: tab === 'reorder',
  });

  const { data: suppliersRes } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => api.getSuppliers(),
  });

  const { data: productsRes } = useQuery({
    queryKey: ['products', 'po-select'],
    queryFn: () => api.getProducts({ limit: 200 }),
  });

  const orders = ordersRes?.data || [];
  const suggestions = reorderRes?.data || [];
  const suppliers = suppliersRes?.data || [];
  const products = productsRes?.data || [];

  const createMutation = useMutation({
    mutationFn: () =>
      api.createPurchaseOrder({
        supplierId: supplierId ? Number(supplierId) : null,
        orderDate: new Date().toISOString().slice(0, 10),
        reference: reference.trim() || null,
        lines: lines
          .filter((l) => l.productId && Number(l.qtyOrdered) > 0)
          .map((l) => ({
            productId: Number(l.productId),
            qtyOrdered: Number(l.qtyOrdered),
            unitCost: l.unitCost || '0',
          })),
        clientUuid: generateClientUuid(),
      }),
    onSuccess: () => {
      toast.success('Bon de commande créé');
      setCreateOpen(false);
      setReference('');
      setLines([{ productId: '', qtyOrdered: '1', unitCost: '0' }]);
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const orderMutation = useMutation({
    mutationFn: (id: string) => api.orderPurchaseOrder(Number(id)),
    onSuccess: () => {
      toast.success('Commande validée');
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => api.cancelPurchaseOrder(Number(id)),
    onSuccess: () => {
      toast.success('Commande annulée');
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const receiveMutation = useMutation({
    mutationFn: () => {
      const items = Object.entries(receiveQtys)
        .filter(([, q]) => Number(q) > 0)
        .map(([lineId, qty]) => ({ lineId: Number(lineId), qty: Number(qty) }));
      return api.receivePurchaseOrder(Number(receivePO.id), {
        items,
        clientUuid: generateClientUuid(),
      });
    },
    onSuccess: () => {
      toast.success('Réception enregistrée et stock mis à jour');
      setReceivePO(null);
      setReceiveQtys({});
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const payMutation = useMutation({
    mutationFn: () =>
      api.payPurchaseOrder(Number(payPO.id), {
        amount: payAmount,
        method: payMethod,
      }),
    onSuccess: () => {
      toast.success('Paiement fournisseur enregistré');
      setPayPO(null);
      setPayAmount('');
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const prefillFromSuggestions = () => {
    if (suggestions.length === 0) return;
    setLines(
      suggestions.slice(0, 15).map((s: any) => ({
        productId: s.product.id,
        qtyOrdered: String(s.suggestedPacks || 1),
        unitCost: String(
          Number(s.product.avgCost || s.product.refCost || 0) * (s.product.packSize || 1)
        ),
      }))
    );
    setCreateOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-cinzel text-2xl font-semibold text-black">Achats & Réassort</h1>
          <p className="text-sm text-gray-500">Bons de commande, réceptions et paiements fournisseurs</p>
        </div>

        {canOrder && (
          <button
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-black text-white hover:bg-black-soft"
          >
            <Plus className="w-4 h-4" />
            Nouveau bon de commande
          </button>
        )}
      </div>

      {/* Onglets */}
      <div className="flex gap-2 border-b border-gray-200">
        <button
          onClick={() => setTab('orders')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 ${
            tab === 'orders' ? 'border-gold text-black' : 'border-transparent text-gray-500'
          }`}
        >
          Bons de commande
        </button>
        <button
          onClick={() => setTab('reorder')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 ${
            tab === 'reorder' ? 'border-gold text-black' : 'border-transparent text-gray-500'
          }`}
        >
          <RefreshCw className="w-4 h-4" />
          Suggestions réassort
        </button>
      </div>

      {tab === 'orders' && (
        <>
          <div className="flex gap-2">
            {['', 'draft', 'ordered', 'cancelled'].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                  statusFilter === st
                    ? 'bg-black text-white border-black'
                    : 'bg-white text-gray-700 border-gray-300'
                }`}
              >
                {st === '' ? 'Tous' : STATUS_BADGE[st]?.label}
              </button>
            ))}
          </div>

          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            {isLoading ? (
              <div className="p-8 text-center text-gray-500">Chargement...</div>
            ) : orders.length === 0 ? (
              <div className="p-8 text-center text-gray-500">Aucun bon de commande.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-cream-dark border-b border-gray-200 text-gray-700">
                    <tr>
                      <th className="px-4 py-3 font-medium">N°</th>
                      <th className="px-4 py-3 font-medium">Fournisseur</th>
                      <th className="px-4 py-3 font-medium">Date</th>
                      <th className="px-4 py-3 font-medium text-right">Total</th>
                      <th className="px-4 py-3 font-medium text-right">Payé</th>
                      <th className="px-4 py-3 font-medium">Statut</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {orders.map((po: any) => {
                      const badge = STATUS_BADGE[po.status] || { label: po.status, cls: 'bg-gray-100' };
                      return (
                        <tr key={po.id} className="hover:bg-cream/50">
                          <td className="px-4 py-3 font-medium">{po.number}</td>
                          <td className="px-4 py-3 text-gray-700">
                            {po.supplier?.name || po.supplierName || '—'}
                          </td>
                          <td className="px-4 py-3 text-gray-500">{formatDateFR(po.orderDate)}</td>
                          <td className="px-4 py-3 text-right font-medium">
                            {formatFCFA(po.totalOrdered)}
                          </td>
                          <td className="px-4 py-3 text-right text-gray-600">
                            {formatFCFA(po.totalPaid)}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded-full text-xs ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() =>
                                  generateOrderPDF(po, {
                                    name: user?.name || 'Utilisateur',
                                    role: user?.role || '',
                                  })
                                }
                                title="Bon de commande PDF A4"
                                className="p-1.5 rounded hover:bg-gray-100 text-gray-700"
                              >
                                <FileText className="w-4 h-4" />
                              </button>
                              {po.status === 'draft' && canOrder && (
                                <button
                                  onClick={() => orderMutation.mutate(po.id)}
                                  title="Valider la commande"
                                  className="p-1.5 rounded hover:bg-blue-50 text-blue-700"
                                >
                                  <Check className="w-4 h-4" />
                                </button>
                              )}
                              {po.status === 'ordered' && canReceive && (
                                <button
                                  onClick={() => {
                                    const init: Record<string, string> = {};
                                    for (const l of po.lines || []) {
                                      const rem = l.qtyOrdered - l.qtyReceived;
                                      if (rem > 0) init[l.id] = String(rem);
                                    }
                                    setReceiveQtys(init);
                                    setReceivePO(po);
                                  }}
                                  title="Réceptionner"
                                  className="p-1.5 rounded hover:bg-green-50 text-green-700"
                                >
                                  <Truck className="w-4 h-4" />
                                </button>
                              )}
                              {po.status !== 'cancelled' && canPay && (
                                <button
                                  onClick={() => {
                                    const remaining =
                                      BigInt(po.totalOrdered || 0) - BigInt(po.totalPaid || 0);
                                    setPayAmount(remaining > 0n ? remaining.toString() : '0');
                                    setPayPO(po);
                                  }}
                                  title="Enregistrer un paiement"
                                  className="p-1.5 rounded hover:bg-amber-50 text-amber-700"
                                >
                                  <CreditCard className="w-4 h-4" />
                                </button>
                              )}
                              {po.status !== 'cancelled' && canOrder && (
                                <button
                                  onClick={() => cancelMutation.mutate(po.id)}
                                  title="Annuler"
                                  className="p-1.5 rounded hover:bg-red-50 text-red-600"
                                >
                                  <XCircle className="w-4 h-4" />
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
        </>
      )}

      {tab === 'reorder' && (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="p-4 border-b border-gray-200 flex items-center justify-between">
            <p className="text-sm text-gray-600">{suggestions.length} produit(s) à réapprovisionner</p>
            {canOrder && suggestions.length > 0 && (
              <button
                onClick={prefillFromSuggestions}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-black text-white"
              >
                Générer un bon de commande
              </button>
            )}
          </div>
          {loadingReorder ? (
            <div className="p-8 text-center text-gray-500">Calcul du réassort...</div>
          ) : suggestions.length === 0 ? (
            <div className="p-8 text-center text-gray-500">Aucune suggestion de réassort.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-700">
                  <tr>
                    <th className="px-4 py-3 font-medium">Produit</th>
                    <th className="px-4 py-3 font-medium text-right">Stock</th>
                    <th className="px-4 py-3 font-medium text-right">Vendus 30j</th>
                    <th className="px-4 py-3 font-medium text-right">En commande</th>
                    <th className="px-4 py-3 font-medium text-right">Suggestion (colis)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {suggestions.map((s: any) => (
                    <tr key={s.product.id}>
                      <td className="px-4 py-3 font-medium">{s.product.name}</td>
                      <td className="px-4 py-3 text-right">{s.currentStock}</td>
                      <td className="px-4 py-3 text-right">{s.sold30d}</td>
                      <td className="px-4 py-3 text-right">{s.onOrderUnits}</td>
                      <td className="px-4 py-3 text-right font-semibold text-gold-dark">
                        {s.suggestedPacks} colis ({s.suggestedUnits} u.)
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modale Création BC */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-cinzel text-lg font-semibold">Nouveau bon de commande</h2>
              <button onClick={() => setCreateOpen(false)} className="p-1 text-gray-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createMutation.mutate();
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Fournisseur</label>
                  <select
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  >
                    <option value="">Sélectionner...</option>
                    {suppliers.map((s: any) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Référence</label>
                  <input
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Lignes</span>
                  <button
                    type="button"
                    onClick={() =>
                      setLines([...lines, { productId: '', qtyOrdered: '1', unitCost: '0' }])
                    }
                    className="text-xs font-medium text-gold-dark"
                  >
                    + Ajouter ligne
                  </button>
                </div>
                {lines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      required
                      value={line.productId}
                      onChange={(e) => {
                        const next = [...lines];
                        next[idx] = { ...line, productId: e.target.value };
                        setLines(next);
                      }}
                      className="col-span-6 px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                    >
                      <option value="">Produit...</option>
                      {products.map((p: any) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      required
                      value={line.qtyOrdered}
                      onChange={(e) => {
                        const next = [...lines];
                        next[idx] = { ...line, qtyOrdered: e.target.value };
                        setLines(next);
                      }}
                      placeholder="Colis"
                      className="col-span-2 px-3 py-2 border border-gray-300 rounded-lg text-sm text-right"
                    />
                    <input
                      type="number"
                      min={0}
                      required
                      value={line.unitCost}
                      onChange={(e) => {
                        const next = [...lines];
                        next[idx] = { ...line, unitCost: e.target.value };
                        setLines(next);
                      }}
                      placeholder="Coût colis"
                      className="col-span-3 px-3 py-2 border border-gray-300 rounded-lg text-sm text-right"
                    />
                    <button
                      type="button"
                      onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                      disabled={lines.length === 1}
                      className="col-span-1 p-2 text-gray-400 hover:text-red-600 disabled:opacity-30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2">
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
                  Créer brouillon
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modale Réception */}
      {receivePO && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 space-y-4">
            <h2 className="font-cinzel text-lg font-semibold">Réception {receivePO.number}</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                receiveMutation.mutate();
              }}
              className="space-y-3"
            >
              {(receivePO.lines || []).map((l: any) => {
                const remaining = l.qtyOrdered - l.qtyReceived;
                if (remaining <= 0) return null;
                return (
                  <div key={l.id} className="flex items-center justify-between gap-3">
                    <span className="text-sm flex-1">
                      {l.product?.name} (restant : {remaining})
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={remaining}
                      value={receiveQtys[l.id] ?? '0'}
                      onChange={(e) => setReceiveQtys({ ...receiveQtys, [l.id]: e.target.value })}
                      className="w-24 px-2 py-1 border border-gray-300 rounded text-right text-sm"
                    />
                  </div>
                );
              })}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReceivePO(null)}
                  className="px-4 py-2 text-sm rounded-lg border border-gray-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={receiveMutation.isPending}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-black text-white"
                >
                  Valider réception
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modale Paiement */}
      {payPO && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 space-y-4">
            <h2 className="font-cinzel text-lg font-semibold">Paiement {payPO.number}</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                payMutation.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Montant (FCFA)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Moyen</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                >
                  {PAYMENT_METHODS.filter((m) => m !== 'account').map((m) => (
                    <option key={m} value={m}>
                      {METHOD_LABELS[m] || m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayPO(null)}
                  className="px-4 py-2 text-sm rounded-lg border border-gray-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={payMutation.isPending}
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
