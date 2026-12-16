import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Barcode, Search, X } from 'lucide-react';
import { api } from '../services/api';
import { formatFCFA } from '../utils/cn';

interface BarcodeAssignModalProps {
  barcode: string | null;
  onClose: () => void;
  onAssigned?: (product: any) => void;
}

export function BarcodeAssignModal({ barcode, onClose, onAssigned }: BarcodeAssignModalProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data: productsRes, isLoading } = useQuery({
    queryKey: ['products', { limit: 500 }],
    queryFn: () => api.getProducts({ limit: 500 }),
    enabled: !!barcode,
  });

  const products: any[] = productsRes?.data ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products.slice(0, 30);
    return products
      .filter(
        (p) =>
          p.name?.toLowerCase().includes(q) ||
          p.sku?.toLowerCase().includes(q) ||
          p.barcode?.toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [products, search]);

  const assignMutation = useMutation({
    mutationFn: (product: any) => api.updateProduct(product.id, { barcode }),
    onSuccess: (_res, product) => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      onAssigned?.({ ...product, barcode });
      onClose();
    },
    onError: (err: any) => {
      setError(err?.message || "Impossible d'associer ce code-barres.");
    },
  });

  if (!barcode) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 max-w-lg w-full p-5 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-gold/15 text-gold">
              <Barcode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-cinzel text-base font-semibold text-neutral-900 dark:text-neutral-100">
                Code-barres inconnu
              </h3>
              <p className="text-xs text-gray-500 dark:text-neutral-400">
                Associer <span className="font-mono font-semibold text-gold-dark dark:text-gold-light">{barcode}</span> à un produit existant
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-neutral-200"
            aria-label="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs">
            {error}
          </div>
        )}

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un produit par nom ou SKU..."
            autoFocus
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100"
          />
        </div>

        <div className="max-h-64 overflow-y-auto divide-y divide-gray-100 dark:divide-neutral-800 border border-gray-200 dark:border-neutral-800 rounded-lg">
          {isLoading ? (
            <div className="p-4 text-center text-xs text-gray-500">Chargement des produits...</div>
          ) : filtered.length === 0 ? (
            <div className="p-4 text-center text-xs text-gray-500">Aucun produit trouvé.</div>
          ) : (
            filtered.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={assignMutation.isPending}
                onClick={() => assignMutation.mutate(p)}
                className="w-full px-3 py-2.5 text-left hover:bg-cream dark:hover:bg-neutral-800 flex items-center justify-between gap-2 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-medium text-neutral-900 dark:text-neutral-100 truncate">{p.name}</p>
                  <p className="text-xs text-gray-500 dark:text-neutral-400">
                    SKU: {p.sku} {p.barcode ? `· Actuel: ${p.barcode}` : ''}
                  </p>
                </div>
                <span className="text-xs font-semibold text-gold-dark dark:text-gold-light whitespace-nowrap">
                  {formatFCFA(p.sellPrice)}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
