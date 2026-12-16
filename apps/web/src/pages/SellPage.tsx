import { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, ShoppingCart, Plus, Minus, Trash2, Printer, CheckCircle, X, FileText, Copy, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { generateInvoicePDF, generateTicket80mmPDF } from '../services/pdf';
import { formatFCFA, formatDateTimeFR, generateClientUuid, getDeviceId } from '../utils/cn';
import { PAYMENT_METHODS, PaymentMethod } from '@icecask/shared/constants';
import { calculateSaleTotals } from '@icecask/shared/calculations/sale';
import { useAuth, usePermission } from '../hooks/useAuth';
import { BrandLogo } from '../components/BrandLogo';
import {
  cacheProducts,
  getCachedProducts,
  cacheCustomers,
  getCachedCustomers,
  enqueueOutbox,
} from '../services/offlineDb';

interface CartItem {
  product: any;
  soldAs: 'unit' | 'pack';
  qty: number;
  unitPrice: number;
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Espèces',
  momo: 'MTN MoMo',
  om: 'Orange Money',
  bank: 'Banque / Carte',
  account: 'Compte client',
};

export function SellPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canEditPrice = usePermission('priceEdit');

  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [extraDiscount, setExtraDiscount] = useState('0');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [cashReceived, setCashReceived] = useState('');
  const [lastSale, setLastSale] = useState<any | null>(null);
  const [quickClientOpen, setQuickClientOpen] = useState(false);
  const [qcName, setQcName] = useState('');
  const [qcPhone, setQcPhone] = useState('');

  const quickClientMutation = useMutation({
    mutationFn: () =>
      api.createCustomer({
        name: qcName.trim(),
        phone: qcPhone.trim() || undefined,
      }),
    onSuccess: (res: any) => {
      const created = res?.data ?? res;
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      if (created?.id) setSelectedCustomerId(String(created.id));
      toast.success(`Client ${created?.name || qcName} ajouté`);
      setQuickClientOpen(false);
      setQcName('');
      setQcPhone('');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const { data: categoriesRes } = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.getCategories(),
  });
  const { data: customersRes } = useQuery({
    queryKey: ['customers', 'pos'],
    queryFn: async () => {
      try {
        const res = await api.getCustomers({ active: true, pageSize: 200 });
        if (res.data) await cacheCustomers(res.data);
        return res;
      } catch {
        const cached = await getCachedCustomers();
        return { data: cached };
      }
    },
  });
  const { data: productsRes, isLoading } = useQuery({
    queryKey: ['products', 'pos', categoryId],
    queryFn: async () => {
      try {
        const res = await api.getProducts({
          active: true,
          categoryId: categoryId || undefined,
          limit: 200,
        });
        if (res.data && !categoryId) await cacheProducts(res.data);
        return res;
      } catch {
        const cached = await getCachedProducts();
        return {
          data: categoryId
            ? cached.filter((p: any) => String(p.categoryId) === categoryId)
            : cached,
        };
      }
    },
  });

  const categories = categoriesRes?.data || [];
  const customers = customersRes?.data || [];
  const selectedCustomer = customers.find((c: any) => c.id === selectedCustomerId) || null;
  const allProducts = productsRes?.data || [];

  const filteredProducts = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return allProducts;
    return allProducts.filter(
      (p: any) =>
        p.name.toLowerCase().includes(term) ||
        (p.barcode && p.barcode.toLowerCase().includes(term))
    );
  }, [allProducts, q]);

  const addToCart = (product: any, soldAs: 'unit' | 'pack' = 'unit') => {
    if (Number(product.price) <= 0) {
      toast.error(`"${product.name}" n'a pas de prix défini`);
      return;
    }
    const unitPrice =
      soldAs === 'pack'
        ? Number(product.pricePack || Number(product.price) * (product.packSize || 1))
        : Number(product.price);

    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id && i.soldAs === soldAs);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx]!, qty: next[idx]!.qty + 1 };
        return next;
      }
      return [...prev, { product, soldAs, qty: 1, unitPrice }];
    });
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && q.trim()) {
      const exact = allProducts.find((p: any) => p.barcode === q.trim());
      if (exact) {
        e.preventDefault();
        addToCart(exact, 'unit');
        setQ('');
      }
    }
  };

  // Écoute des scans code-barres globaux
  useEffect(() => {
    const consumePending = () => {
      const rawProd = sessionStorage.getItem('icecask_pending_product');
      if (rawProd) {
        sessionStorage.removeItem('icecask_pending_product');
        try {
          const prod = JSON.parse(rawProd);
          if (prod?.id) {
            addToCart(prod, 'unit');
            toast.success(`${prod.name} ajouté au panier`);
          }
        } catch {
          // Ignorer
        }
      }
      const rawCust = sessionStorage.getItem('icecask_pending_customer');
      if (rawCust) {
        sessionStorage.removeItem('icecask_pending_customer');
        try {
          const cust = JSON.parse(rawCust);
          if (cust?.id) {
            setSelectedCustomerId(String(cust.id));
            toast.success(`Client ${cust.name} sélectionné`);
          }
        } catch {
          // Ignorer
        }
      }
    };

    consumePending();
    window.addEventListener('icecask:scan-product', consumePending);
    window.addEventListener('icecask:scan-customer', consumePending);
    return () => {
      window.removeEventListener('icecask:scan-product', consumePending);
      window.removeEventListener('icecask:scan-customer', consumePending);
    };
  }, []);

  const saleCalc = useMemo(() => {
    const lines = cart.map((item) => ({
      productId: Number(item.product.id),
      nameSnapshot: item.product.name,
      soldAs: item.soldAs,
      unitsPer: 1, // item.unitPrice est déjà le prix du colis si soldAs === 'pack'
      qty: item.qty,
      unitPrice: String(item.unitPrice),
      unitCost: String(item.product.avgCost || 0),
    }));

    return calculateSaleTotals(
      lines,
      selectedCustomer ? Number(selectedCustomer.discountPct || 0) : 0,
      Number(extraDiscount || 0),
      0,
      Boolean(selectedCustomer?.bonusEnabled),
      method,
      Number(cashReceived || 0)
    );
  }, [cart, selectedCustomer, extraDiscount, method, cashReceived]);

  const submitMutation = useMutation({
    mutationFn: async () => {
      const lines = cart.map((item) => ({
        productId: Number(item.product.id),
        nameSnapshot: item.product.name,
        soldAs: item.soldAs,
        unitsPer: item.soldAs === 'pack' ? Number(item.product.packSize || 1) : 1,
        qty: item.qty,
        unitPrice: String(item.unitPrice),
        unitCost: String(item.product.avgCost || 0),
      }));

      const payload = {
        lines,
        customerId: selectedCustomerId ? Number(selectedCustomerId) : null,
        customerDiscountPct: selectedCustomer ? Number(selectedCustomer.discountPct || 0) : 0,
        extraDiscount: String(Math.max(0, Number(extraDiscount || 0))),
        method,
        cashReceived: method === 'cash' ? String(Number(cashReceived || saleCalc.total)) : '0',
        clientUuid: generateClientUuid(),
      };

      if (!navigator.onLine) {
        await enqueueOutbox('sale', payload, user?.id || 0, getDeviceId());
        return {
          offline: true,
          data: {
            number: `HORS-LIGNE-${payload.clientUuid.slice(0, 6).toUpperCase()}`,
            occurredAt: new Date().toISOString(),
            lines: lines.map((l, i) => ({ ...l, id: String(i) })),
            method,
            total: String(saleCalc.total),
            changeGiven: String(saleCalc.changeGiven),
          },
        };
      }

      try {
        return await api.createSale(payload);
      } catch (err: any) {
        if (err instanceof TypeError || !navigator.onLine) {
          await enqueueOutbox('sale', payload, user?.id || 0, getDeviceId());
          return {
            offline: true,
            data: {
              number: `HORS-LIGNE-${payload.clientUuid.slice(0, 6).toUpperCase()}`,
              occurredAt: new Date().toISOString(),
              lines: lines.map((l, i) => ({ ...l, id: String(i) })),
              method,
              total: String(saleCalc.total),
              changeGiven: String(saleCalc.changeGiven),
            },
          };
        }
        throw err;
      }
    },
    onSuccess: (res: any) => {
      if (res.offline) {
        toast.warning('Vente enregistrée hors-ligne (en attente de synchronisation)');
      } else {
        toast.success(`Vente ${res.data?.number || ''} enregistrée`);
      }
      setLastSale(res.data);
      setCart([]);
      setSelectedCustomerId('');
      setExtraDiscount('0');
      setCashReceived('');
      if (method === 'account') setMethod('cash');
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const availableMethods = selectedCustomer
    ? PAYMENT_METHODS
    : PAYMENT_METHODS.filter((m) => m !== 'account');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Colonne Catalogue */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Scanner code-barres ou rechercher un produit..."
              className="w-full pl-9 pr-3 py-2.5 border border-gray-300 rounded-lg text-sm bg-white"
              autoFocus
            />
          </div>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="px-3 py-2.5 border border-gray-300 rounded-lg text-sm bg-white"
          >
            <option value="">Toutes catégories</option>
            {categories.map((c: any) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {isLoading ? (
          <div className="p-8 text-center text-gray-500 bg-white rounded-xl border border-gray-200">
            Chargement des produits...
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredProducts.map((p: any) => {
              const noPrice = Number(p.price) <= 0;
              const isOut = p.currentStock <= 0;
              return (
                <div
                  key={p.id}
                  onClick={() => !noPrice && addToCart(p, 'unit')}
                  className={`bg-white rounded-xl border p-3 flex flex-col justify-between transition ${
                    noPrice
                      ? 'border-gray-200 opacity-60 cursor-not-allowed'
                      : 'border-gray-200 hover:border-gold cursor-pointer active:scale-[0.99]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-1">
                      <h3 className="font-medium text-sm text-black line-clamp-2">{p.name}</h3>
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5">{p.category?.name}</p>
                  </div>

                  <div className="mt-3 pt-2 border-t border-gray-100 flex items-center justify-between">
                    <span className="font-semibold text-sm text-gold-dark">
                      {noPrice ? 'Prix non défini' : formatFCFA(p.price)}
                    </span>
                    <span
                      className={`text-xs px-1.5 py-0.5 rounded ${
                        isOut ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      {p.currentStock}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Colonne Panier */}
      <div className="lg:col-span-5 xl:col-span-4">
        <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-4 sticky top-4">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <h2 className="font-cinzel text-lg font-semibold flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-gold" />
              Panier ({cart.reduce((s, i) => s + i.qty, 0)})
            </h2>
            {cart.length > 0 && (
              <button
                onClick={() => setCart([])}
                className="text-xs text-red-600 hover:underline"
              >
                Vider
              </button>
            )}
          </div>

          {/* Client fidélité */}
          <div>
            <div className="flex gap-1.5">
              <select
                value={selectedCustomerId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedCustomerId(nextId);
                  if (!nextId && method === 'account') setMethod('cash');
                }}
                className="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-lg text-xs bg-white"
              >
                <option value="">Client de passage (sans compte)</option>
                {customers.map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.cardCode}) — {formatFCFA(c.balance)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setQuickClientOpen(true)}
                title="Créer un client rapidement"
                className="px-2.5 py-2 border border-gray-300 rounded-lg text-xs font-medium hover:bg-gray-50 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5 text-gold" />
                <span>+ Client</span>
              </button>
            </div>
            {selectedCustomer && (
              <div className="mt-1 flex justify-between text-xs text-gray-500">
                <span>Remise fidélité : {selectedCustomer.discountPct}%</span>
                <span>Solde : {formatFCFA(selectedCustomer.balance)}</span>
              </div>
            )}
          </div>

          {cart.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-8">
              Sélectionnez des produits pour démarrer une vente.
            </p>
          ) : (
            <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {cart.map((item, idx) => (
                <div
                  key={`${item.product.id}-${item.soldAs}`}
                  className="flex items-center justify-between gap-2 pb-2 border-b border-gray-100"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{item.product.name}</p>
                    <p className="text-xs text-gray-500">
                      {formatFCFA(item.unitPrice)} × {item.qty}
                      {item.product.packSize > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextSoldAs = item.soldAs === 'unit' ? 'pack' : 'unit';
                            const nextPrice =
                              nextSoldAs === 'pack'
                                ? Number(
                                    item.product.pricePack ||
                                      Number(item.product.price) * item.product.packSize
                                  )
                                : Number(item.product.price);
                            setCart((prev) =>
                              prev.map((c, i) =>
                                i === idx ? { ...c, soldAs: nextSoldAs, unitPrice: nextPrice } : c
                              )
                            );
                          }}
                          className="ml-2 text-gold-dark underline"
                        >
                          {item.soldAs === 'pack'
                            ? `Colis (${item.product.packSize})`
                            : item.product.unitLabel}
                        </button>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() =>
                        setCart((prev) =>
                          prev
                            .map((c, i) => (i === idx ? { ...c, qty: c.qty - 1 } : c))
                            .filter((c) => c.qty > 0)
                        )
                      }
                      className="p-1 rounded border border-gray-200 hover:bg-gray-50"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-7 text-center text-sm font-medium">{item.qty}</span>
                    <button
                      onClick={() =>
                        setCart((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, qty: c.qty + 1 } : c))
                        )
                      }
                      className="p-1 rounded border border-gray-200 hover:bg-gray-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-gray-400 hover:text-red-600 ml-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Totaux & Paiement */}
          {cart.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-gray-200">
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Sous-total</span>
                <span>{formatFCFA(saleCalc.subtotal)}</span>
              </div>

              {canEditPrice && (
                <div className="flex items-center justify-between text-sm gap-2">
                  <span className="text-gray-600">Remise (FCFA)</span>
                  <input
                    type="number"
                    min={0}
                    value={extraDiscount}
                    onChange={(e) => setExtraDiscount(e.target.value)}
                    className="w-28 px-2 py-1 border border-gray-300 rounded text-right text-sm"
                  />
                </div>
              )}

              <div className="flex justify-between text-lg font-semibold text-black pt-1 border-t border-gray-100">
                <span>Total à payer</span>
                <span className="text-gold-dark">{formatFCFA(saleCalc.total)}</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {availableMethods.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`py-2 px-2 rounded-lg text-xs font-medium border ${
                      method === m
                        ? 'bg-black text-white border-black'
                        : 'bg-white text-gray-700 border-gray-300'
                    }`}
                  >
                    {METHOD_LABELS[m]}
                  </button>
                ))}
              </div>

              {method === 'cash' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-sm gap-2">
                    <span className="text-gray-600">Espèces reçues</span>
                    <input
                      type="number"
                      min={0}
                      placeholder={String(saleCalc.total)}
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      className="w-32 px-2 py-1.5 border border-gray-300 rounded text-right text-sm"
                    />
                  </div>
                  {Number(cashReceived || 0) >= saleCalc.total && Number(cashReceived || 0) > 0 && (
                    <div className="flex justify-between text-sm font-medium text-green-700">
                      <span>Monnaie à rendre</span>
                      <span>{formatFCFA(Number(cashReceived) - saleCalc.total)}</span>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={submitMutation.isPending}
                onClick={() => submitMutation.mutate()}
                className="w-full py-3 rounded-lg bg-gold text-white font-semibold hover:bg-gold-dark disabled:opacity-50"
              >
                {submitMutation.isPending ? 'Validation...' : 'Encaisser'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Modale Ticket après vente */}
      {lastSale && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-green-700 font-semibold">
                <CheckCircle className="w-5 h-5" />
                Vente validée
              </div>
              <button onClick={() => setLastSale(null)} className="p-1 text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="border-t border-b border-dashed border-gray-300 py-3 space-y-1 text-sm">
              <div className="flex justify-center mb-1">
                <BrandLogo variant="emblem" size="sm" />
              </div>
              <p className="text-xs text-center text-gray-500">
                Ticket {lastSale.number} · {formatDateTimeFR(lastSale.occurredAt)}
              </p>
              <div className="pt-2 space-y-1">
                {(lastSale.lines || []).map((l: any) => (
                  <div key={l.id} className="flex justify-between text-xs">
                    <span>
                      {l.qty}× {l.nameSnapshot}
                    </span>
                    <span>{formatFCFA(Number(l.unitPrice) * l.qty)}</span>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-gray-200 flex justify-between font-semibold">
                <span>Total ({METHOD_LABELS[lastSale.method as PaymentMethod] || lastSale.method})</span>
                <span>{formatFCFA(lastSale.total)}</span>
              </div>
              {Number(lastSale.changeGiven) > 0 && (
                <div className="flex justify-between text-xs text-gray-600">
                  <span>Monnaie rendue</span>
                  <span>{formatFCFA(lastSale.changeGiven)}</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  const linesTxt = (lastSale.lines || [])
                    .map((l: any) => `• ${l.qty}× ${l.nameSnapshot} : ${formatFCFA(Number(l.unitPrice) * l.qty)}`)
                    .join('\n');
                  const text = `ICE & CASK — Ticket ${lastSale.number}\n${formatDateTimeFR(lastSale.occurredAt)}\n${linesTxt}\nTotal : ${formatFCFA(lastSale.total)} (${METHOD_LABELS[lastSale.method as PaymentMethod] || lastSale.method})`;
                  navigator.clipboard?.writeText(text);
                  toast.success('Reçu copié pour WhatsApp / SMS');
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 text-xs font-medium"
              >
                <Copy className="w-3.5 h-3.5" /> Copier
              </button>
              <button
                onClick={() =>
                  generateTicket80mmPDF(lastSale, {
                    name: user?.name || 'Vendeur',
                    role: user?.role || '',
                  })
                }
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 text-xs font-medium"
              >
                <Printer className="w-3.5 h-3.5" /> Ticket 80 mm
              </button>
              <button
                onClick={() =>
                  generateInvoicePDF(lastSale, {
                    name: user?.name || 'Vendeur',
                    role: user?.role || '',
                  })
                }
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 text-xs font-medium"
              >
                <FileText className="w-3.5 h-3.5" /> Facture A4
              </button>
              <button
                onClick={() => setLastSale(null)}
                className="flex-1 py-2 px-3 rounded-lg bg-black text-white text-sm font-medium"
              >
                Nouvelle vente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Création rapide client */}
      {quickClientOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-cinzel text-base font-semibold">Nouveau client rapide</h3>
              <button onClick={() => setQuickClientOpen(false)} className="p-1 text-gray-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (qcName.trim()) quickClientMutation.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Nom complet *</label>
                <input
                  required
                  value={qcName}
                  onChange={(e) => setQcName(e.target.value)}
                  autoFocus
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Téléphone</label>
                <input
                  value={qcPhone}
                  onChange={(e) => setQcPhone(e.target.value)}
                  placeholder="+237 6XX XXX XXX"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setQuickClientOpen(false)}
                  className="px-3 py-2 text-xs rounded-lg border border-gray-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={quickClientMutation.isPending || !qcName.trim()}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-black text-white disabled:opacity-50"
                >
                  {quickClientMutation.isPending ? 'Création...' : 'Créer & sélectionner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
