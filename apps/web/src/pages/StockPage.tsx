import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Package, ClipboardCheck, Truck, History, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { formatFCFA, formatDateTimeFR, generateClientUuid } from '../utils/cn';
import { usePermission } from '../hooks/useAuth';

type StockTab = 'inventory' | 'reception' | 'movements';

export function StockPage() {
  const queryClient = useQueryClient();
  const canEditProducts = usePermission('products');
  const canSeeCosts = usePermission('seeCosts');

  const [tab, setTab] = useState<StockTab>('inventory');
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [inventoryNote, setInventoryNote] = useState('');

  // Réception rapide
  const [supplierId, setSupplierId] = useState('');
  const [reference, setReference] = useState('');
  const [recLines, setRecLines] = useState<Array<{ productId: string; qty: string; unitCost: string }>>([
    { productId: '', qty: '1', unitCost: '0' },
  ]);

  const { data: inventoryRes, isLoading: loadingInv } = useQuery({
    queryKey: ['stock', 'inventory'],
    queryFn: () => api.getStockInventory(),
  });

  const { data: movementsRes, isLoading: loadingMvs } = useQuery({
    queryKey: ['stock', 'movements'],
    queryFn: () => api.getStockMovements({ limit: 100 }),
    enabled: tab === 'movements',
  });

  const { data: suppliersRes } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => api.getSuppliers(),
  });

  const inventory = inventoryRes?.data || [];
  const summary = (inventoryRes as any)?.summary;
  const movements = movementsRes?.data || [];
  const suppliers = suppliersRes?.data || [];

  const saveInventoryMutation = useMutation({
    mutationFn: () => {
      const lines = Object.entries(counts)
        .filter(([, val]) => val !== '')
        .map(([productId, countedQty]) => ({
          productId: Number(productId),
          countedQty: Number(countedQty),
        }));
      return api.inventory({
        lines,
        note: inventoryNote.trim() || undefined,
        clientUuid: generateClientUuid(),
      });
    },
    onSuccess: (res: any) => {
      toast.success(`Inventaire enregistré (${res.created ?? 0} ajustement(s))`);
      setCounts({});
      setInventoryNote('');
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const saveReceptionMutation = useMutation({
    mutationFn: () => {
      const validLines = recLines
        .filter((l) => l.productId && Number(l.qty) > 0)
        .map((l) => ({
          productId: Number(l.productId),
          qty: Number(l.qty),
          unitCost: l.unitCost || '0',
        }));
      return api.createReception({
        supplierId: supplierId ? Number(supplierId) : null,
        receptionDate: new Date().toISOString().slice(0, 10),
        reference: reference.trim() || null,
        lines: validLines,
        clientUuid: generateClientUuid(),
      });
    },
    onSuccess: () => {
      toast.success('Réception enregistrée et PMP mis à jour');
      setReference('');
      setRecLines([{ productId: '', qty: '1', unitCost: '0' }]);
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-cinzel text-2xl font-semibold text-black">Stock & Inventaire</h1>
          <p className="text-sm text-gray-500">Suivi temps réel, inventaire physique et réceptions</p>
        </div>

        {canEditProducts && (
          <Link
            to="/stock/produits"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-gray-300 bg-white hover:bg-gray-50"
          >
            <Package className="w-4 h-4" />
            Gérer le catalogue
          </Link>
        )}
      </div>

      {/* KPIs */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-xs text-gray-500">Produits actifs</p>
            <p className="text-xl font-semibold mt-1">{summary.totalProducts}</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-xs text-gray-500">Stock bas</p>
            <p className="text-xl font-semibold text-amber-600 mt-1">{summary.lowStock}</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-xs text-gray-500">Ruptures</p>
            <p className="text-xl font-semibold text-red-600 mt-1">{summary.outOfStock}</p>
          </div>
          {canSeeCosts && (
            <div className="bg-white rounded-xl border border-gray-200 p-4">
              <p className="text-xs text-gray-500">Valeur stock (PMP)</p>
              <p className="text-xl font-semibold text-gold-dark mt-1">
                {formatFCFA(summary.totalValue)}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Onglets */}
      <div className="flex gap-2 border-b border-gray-200">
        <button
          onClick={() => setTab('inventory')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 ${
            tab === 'inventory' ? 'border-gold text-black' : 'border-transparent text-gray-500'
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          Inventaire
        </button>
        {canEditProducts && (
          <button
            onClick={() => setTab('reception')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 ${
              tab === 'reception' ? 'border-gold text-black' : 'border-transparent text-gray-500'
            }`}
          >
            <Truck className="w-4 h-4" />
            Réception rapide
          </button>
        )}
        <button
          onClick={() => setTab('movements')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 ${
            tab === 'movements' ? 'border-gold text-black' : 'border-transparent text-gray-500'
          }`}
        >
          <History className="w-4 h-4" />
          Mouvements
        </button>
      </div>

      {/* Contenu Inventaire */}
      {tab === 'inventory' && (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {Object.keys(counts).some((k) => counts[k] !== '') && (
            <div className="p-4 bg-cream-dark border-b border-gray-200 flex flex-col sm:flex-row gap-3 items-center justify-between">
              <input
                value={inventoryNote}
                onChange={(e) => setInventoryNote(e.target.value)}
                placeholder="Note d'inventaire (optionnel)"
                className="w-full sm:w-80 px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white"
              />
              <button
                onClick={() => saveInventoryMutation.mutate()}
                disabled={saveInventoryMutation.isPending}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-black text-white disabled:opacity-50"
              >
                {saveInventoryMutation.isPending ? 'Validation...' : 'Valider les écarts'}
              </button>
            </div>
          )}

          {loadingInv ? (
            <div className="p-8 text-center text-gray-500">Chargement de l'inventaire...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-700">
                  <tr>
                    <th className="px-4 py-3 font-medium">Produit</th>
                    <th className="px-4 py-3 font-medium">Statut</th>
                    <th className="px-4 py-3 font-medium text-right">Stock théorique</th>
                    <th className="px-4 py-3 font-medium text-right">Quantité comptée</th>
                    {canSeeCosts && <th className="px-4 py-3 font-medium text-right">Valeur</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {inventory.map((row: any) => (
                    <tr key={row.product.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium">{row.product.name}</div>
                        <div className="text-xs text-gray-500">{row.product.category?.name}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700">
                          {row.stockStatus?.label || '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">{row.currentStock}</td>
                      <td className="px-4 py-3 text-right">
                        <input
                          type="number"
                          min={0}
                          placeholder={String(row.currentStock)}
                          value={counts[row.product.id] ?? ''}
                          onChange={(e) =>
                            setCounts({ ...counts, [row.product.id]: e.target.value })
                          }
                          className="w-24 px-2 py-1 border border-gray-300 rounded text-right text-sm"
                        />
                      </td>
                      {canSeeCosts && (
                        <td className="px-4 py-3 text-right text-gray-600">
                          {formatFCFA(row.stockValue)}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Contenu Réception rapide */}
      {tab === 'reception' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveReceptionMutation.mutate();
          }}
          className="bg-white rounded-xl border border-gray-200 p-6 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
              <label className="block text-xs font-medium text-gray-700 mb-1">Référence BL / Facture</label>
              <input
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Ex: BL-2026-042"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Lignes reçues</span>
              <button
                type="button"
                onClick={() =>
                  setRecLines([...recLines, { productId: '', qty: '1', unitCost: '0' }])
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-gold-dark"
              >
                <Plus className="w-3.5 h-3.5" /> Ajouter une ligne
              </button>
            </div>

            {recLines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  required
                  value={line.productId}
                  onChange={(e) => {
                    const next = [...recLines];
                    next[idx] = { ...line, productId: e.target.value };
                    setRecLines(next);
                  }}
                  className="col-span-6 px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                >
                  <option value="">Produit...</option>
                  {inventory.map((row: any) => (
                    <option key={row.product.id} value={row.product.id}>
                      {row.product.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  required
                  value={line.qty}
                  onChange={(e) => {
                    const next = [...recLines];
                    next[idx] = { ...line, qty: e.target.value };
                    setRecLines(next);
                  }}
                  placeholder="Qté"
                  className="col-span-2 px-3 py-2 border border-gray-300 rounded-lg text-sm text-right"
                />
                <input
                  type="number"
                  min={0}
                  required
                  value={line.unitCost}
                  onChange={(e) => {
                    const next = [...recLines];
                    next[idx] = { ...line, unitCost: e.target.value };
                    setRecLines(next);
                  }}
                  placeholder="Coût unit."
                  className="col-span-3 px-3 py-2 border border-gray-300 rounded-lg text-sm text-right"
                />
                <button
                  type="button"
                  onClick={() => setRecLines(recLines.filter((_, i) => i !== idx))}
                  disabled={recLines.length === 1}
                  className="col-span-1 p-2 text-gray-400 hover:text-red-600 disabled:opacity-30"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saveReceptionMutation.isPending}
              className="px-5 py-2 text-sm font-medium rounded-lg bg-black text-white disabled:opacity-50"
            >
              {saveReceptionMutation.isPending ? 'Enregistrement...' : 'Enregistrer la réception'}
            </button>
          </div>
        </form>
      )}

      {/* Contenu Mouvements */}
      {tab === 'movements' && (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {loadingMvs ? (
            <div className="p-8 text-center text-gray-500">Chargement des mouvements...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-700">
                  <tr>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Produit</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium text-right">Qté</th>
                    <th className="px-4 py-3 font-medium">Par</th>
                    <th className="px-4 py-3 font-medium">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {movements.map((m: any) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 text-xs text-gray-500">
                        {formatDateTimeFR(m.occurredAt)}
                      </td>
                      <td className="px-4 py-3 font-medium">{m.product?.name || '—'}</td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded bg-gray-100 text-xs">{m.type}</span>
                        {m.reason && <span className="ml-1 text-xs text-gray-500">({m.reason})</span>}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-semibold ${
                          m.qty > 0 ? 'text-green-700' : 'text-red-600'
                        }`}
                      >
                        {m.qty > 0 ? `+${m.qty}` : m.qty}
                      </td>
                      <td className="px-4 py-3 text-gray-600">{m.user?.name || '—'}</td>
                      <td className="px-4 py-3 text-gray-500 text-xs">{m.note || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
