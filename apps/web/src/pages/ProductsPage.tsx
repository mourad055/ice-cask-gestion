import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Edit2, SlidersHorizontal, Package, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { formatFCFA, generateClientUuid } from '../utils/cn';
import { ADJUSTMENT_REASONS } from '@icecask/shared/constants';
import { usePermission } from '../hooks/useAuth';

interface ProductFormState {
  id?: string;
  name: string;
  categoryId: string;
  supplierId: string;
  barcode: string;
  unitLabel: string;
  packSize: string;
  price: string;
  pricePack: string;
  refCost: string;
  minStock: string;
  initialStock: string;
  note: string;
}

const EMPTY_FORM: ProductFormState = {
  name: '',
  categoryId: '',
  supplierId: '',
  barcode: '',
  unitLabel: 'Btl',
  packSize: '1',
  price: '0',
  pricePack: '',
  refCost: '0',
  minStock: '2',
  initialStock: '0',
  note: '',
};

const REASON_LABELS: Record<string, string> = {
  casse: 'Casse',
  offert: 'Offert',
  vol: 'Vol / Perte',
  inventaire: 'Inventaire',
  retour: 'Retour client',
  correction: 'Correction',
};

export function ProductsPage() {
  const queryClient = useQueryClient();
  const canEditProducts = usePermission('products');
  const canAdjustInventory = usePermission('inventory');
  const canSeeCosts = usePermission('seeCosts');

  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);

  const [adjustProduct, setAdjustProduct] = useState<any | null>(null);
  const [adjustQty, setAdjustQty] = useState('0');
  const [adjustReason, setAdjustReason] = useState<string>('correction');
  const [adjustNote, setAdjustNote] = useState('');

  const [newCategoryName, setNewCategoryName] = useState('');
  const [catModalOpen, setCatModalOpen] = useState(false);

  const { data: categoriesRes } = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.getCategories(),
  });
  const { data: suppliersRes } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => api.getSuppliers(),
  });
  const { data: productsRes, isLoading } = useQuery({
    queryKey: ['products', q, categoryId, lowStockOnly],
    queryFn: () =>
      api.getProducts({
        q: q || undefined,
        categoryId: categoryId || undefined,
        lowStock: lowStockOnly ? true : undefined,
        limit: 100,
      }),
  });

  const categories = categoriesRes?.data || [];
  const suppliers = suppliersRes?.data || [];
  const products = productsRes?.data || [];

  const saveProductMutation = useMutation({
    mutationFn: async (payload: ProductFormState) => {
      const body: Record<string, unknown> = {
        name: payload.name.trim(),
        categoryId: Number(payload.categoryId),
        supplierId: payload.supplierId ? Number(payload.supplierId) : null,
        barcode: payload.barcode.trim() || null,
        unitLabel: payload.unitLabel.trim() || 'Btl',
        packSize: Number(payload.packSize) || 1,
        price: payload.price || '0',
        pricePack: payload.pricePack ? payload.pricePack : null,
        refCost: payload.refCost || '0',
        minStock: payload.minStock !== '' ? Number(payload.minStock) : null,
        note: payload.note.trim() || null,
      };
      if (payload.id) {
        return api.updateProduct(payload.id, body);
      }
      if (Number(payload.initialStock) > 0) {
        body.initialStock = Number(payload.initialStock);
      }
      return api.createProduct(body);
    },
    onSuccess: () => {
      toast.success(form.id ? 'Produit mis à jour' : 'Produit créé');
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      setFormOpen(false);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const adjustMutation = useMutation({
    mutationFn: () =>
      api.adjustStock(adjustProduct.id, {
        qty: Number(adjustQty),
        reason: adjustReason,
        note: adjustNote.trim() || undefined,
        clientUuid: generateClientUuid(),
      }),
    onSuccess: () => {
      toast.success('Ajustement de stock enregistré');
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      setAdjustProduct(null);
      setAdjustQty('0');
      setAdjustNote('');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createCategoryMutation = useMutation({
    mutationFn: (name: string) => api.createCategory({ name }),
    onSuccess: () => {
      toast.success('Catégorie créée');
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      setNewCategoryName('');
      setCatModalOpen(false);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const openCreate = () => {
    setForm({
      ...EMPTY_FORM,
      categoryId: categories[0]?.id?.toString() || '',
    });
    setFormOpen(true);
  };

  const openEdit = (p: any) => {
    setForm({
      id: p.id,
      name: p.name,
      categoryId: p.categoryId?.toString() || '',
      supplierId: p.supplierId?.toString() || '',
      barcode: p.barcode || '',
      unitLabel: p.unitLabel || 'Btl',
      packSize: String(p.packSize ?? 1),
      price: String(p.price ?? '0'),
      pricePack: p.pricePack ? String(p.pricePack) : '',
      refCost: String(p.refCost ?? '0'),
      minStock: p.minStock !== null && p.minStock !== undefined ? String(p.minStock) : '',
      initialStock: '0',
      note: p.note || '',
    });
    setFormOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-cinzel text-2xl font-semibold text-black">Catalogue produits</h1>
          <p className="text-sm text-gray-500">{products.length} référence(s) affichée(s)</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canEditProducts && (
            <>
              <button
                onClick={() => setCatModalOpen(true)}
                className="px-3 py-2 text-sm rounded-lg border border-gray-300 bg-white hover:bg-gray-50"
              >
                + Catégorie
              </button>
              <button
                onClick={openCreate}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-black text-white hover:bg-black-soft"
              >
                <Plus className="w-4 h-4" />
                Nouveau produit
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filtres */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher par nom ou code-barres..."
            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>

        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        >
          <option value="">Toutes les catégories</option>
          {categories.map((c: any) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer px-2">
          <input
            type="checkbox"
            checked={lowStockOnly}
            onChange={(e) => setLowStockOnly(e.target.checked)}
            className="rounded border-gray-300"
          />
          Stock bas / Rupture
        </label>
      </div>

      {/* Tableau */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-gray-500">Chargement du catalogue...</div>
        ) : products.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            <Package className="w-10 h-10 mx-auto mb-2 text-gray-300" />
            Aucun produit trouvé.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-cream-dark text-gray-700 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Produit</th>
                  <th className="px-4 py-3 font-medium">Catégorie</th>
                  <th className="px-4 py-3 font-medium text-right">Prix unité</th>
                  <th className="px-4 py-3 font-medium text-right">Prix colis</th>
                  {canSeeCosts && <th className="px-4 py-3 font-medium text-right">PMP</th>}
                  <th className="px-4 py-3 font-medium text-right">Stock</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {products.map((p: any) => (
                  <tr key={p.id} className="hover:bg-cream/50">
                    <td className="px-4 py-3">
                      <div className="font-medium text-black">{p.name}</div>
                      <div className="text-xs text-gray-500">
                        {p.unitLabel} {p.packSize > 1 ? `· Colis (${p.packSize})` : ''}
                        {p.barcode ? ` · ${p.barcode}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-600">{p.category?.name || '—'}</td>
                    <td className="px-4 py-3 text-right font-medium">
                      {Number(p.price) > 0 ? formatFCFA(p.price) : <span className="text-amber-600">Non défini</span>}
                    </td>
                    <td className="px-4 py-3 text-right text-gray-600">
                      {p.pricePack ? formatFCFA(p.pricePack) : '—'}
                    </td>
                    {canSeeCosts && (
                      <td className="px-4 py-3 text-right text-gray-600">{formatFCFA(p.avgCost)}</td>
                    )}
                    <td className="px-4 py-3 text-right font-semibold">{p.currentStock}</td>
                    <td className="px-4 py-3">
                      {p.stockStatus === 'out' ? (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-red-100 text-red-700">Rupture</span>
                      ) : p.stockStatus === 'low' ? (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-amber-100 text-amber-700">Stock bas</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">OK</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {canAdjustInventory && (
                          <button
                            onClick={() => {
                              setAdjustProduct(p);
                              setAdjustQty('0');
                            }}
                            title="Ajuster le stock"
                            className="p-1.5 rounded hover:bg-gray-100 text-gray-600"
                          >
                            <SlidersHorizontal className="w-4 h-4" />
                          </button>
                        )}
                        {canEditProducts && (
                          <button
                            onClick={() => openEdit(p)}
                            title="Modifier"
                            className="p-1.5 rounded hover:bg-gray-100 text-gray-600"
                          >
                            <Edit2 className="w-4 h-4" />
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

      {/* Modale Création / Édition Produit */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-cinzel text-lg font-semibold">
                {form.id ? 'Modifier le produit' : 'Nouveau produit'}
              </h2>
              <button onClick={() => setFormOpen(false)} className="p-1 text-gray-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveProductMutation.mutate(form);
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Nom *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Catégorie *</label>
                  <select
                    required
                    value={form.categoryId}
                    onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  >
                    <option value="">Choisir...</option>
                    {categories.map((c: any) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Fournisseur</label>
                  <select
                    value={form.supplierId}
                    onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  >
                    <option value="">Aucun</option>
                    {suppliers.map((s: any) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Unité</label>
                  <input
                    value={form.unitLabel}
                    onChange={(e) => setForm({ ...form, unitLabel: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Unités/Colis</label>
                  <input
                    type="number"
                    min={1}
                    value={form.packSize}
                    onChange={(e) => setForm({ ...form, packSize: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Stock min</label>
                  <input
                    type="number"
                    min={0}
                    value={form.minStock}
                    onChange={(e) => setForm({ ...form, minStock: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Prix unité (FCFA)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Prix colis (opt.)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.pricePack}
                    onChange={(e) => setForm({ ...form, pricePack: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Coût réf (FCFA)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.refCost}
                    onChange={(e) => setForm({ ...form, refCost: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Code-barres</label>
                  <input
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
                {!form.id && (
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Stock initial</label>
                    <input
                      type="number"
                      min={0}
                      value={form.initialStock}
                      onChange={(e) => setForm({ ...form, initialStock: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                    />
                  </div>
                )}
              </div>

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
                  disabled={saveProductMutation.isPending}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-black text-white hover:bg-black-soft disabled:opacity-50"
                >
                  {saveProductMutation.isPending ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modale Ajustement Stock */}
      {adjustProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-cinzel text-lg font-semibold">Ajuster le stock</h2>
              <button onClick={() => setAdjustProduct(null)} className="p-1 text-gray-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-gray-600">
              {adjustProduct.name} (stock actuel : <strong>{adjustProduct.currentStock}</strong>)
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                adjustMutation.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Quantité (+/-) *
                </label>
                <input
                  type="number"
                  required
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Motif *</label>
                <select
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                >
                  {ADJUSTMENT_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {REASON_LABELS[r] || r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Note</label>
                <input
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder="Précision optionnelle..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustProduct(null)}
                  className="px-4 py-2 text-sm rounded-lg border border-gray-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={adjustMutation.isPending || Number(adjustQty) === 0}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-black text-white disabled:opacity-50"
                >
                  Valider
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modale Catégorie */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 space-y-4">
            <h2 className="font-cinzel text-lg font-semibold">Nouvelle catégorie</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newCategoryName.trim()) createCategoryMutation.mutate(newCategoryName.trim());
              }}
              className="space-y-3"
            >
              <input
                required
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Ex: Champagnes"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-gray-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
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
