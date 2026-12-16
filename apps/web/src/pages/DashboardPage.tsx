import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { TrendingUp, Package, AlertTriangle, ShoppingBag, Receipt } from 'lucide-react';
import { api } from '../services/api';
import { formatFCFA } from '../utils/cn';
import { useAuth } from '../hooks/useAuth';
import { BrandLogo } from '../components/BrandLogo';

export function DashboardPage() {
  const { user } = useAuth();
  const { data: res, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.getDashboard(),
  });
  const { data: salesChartRes } = useQuery({
    queryKey: ['sales', 'chart14d'],
    queryFn: () => api.getSales({ status: 'validated', pageSize: 200 }),
  });

  const d = res?.data;

  const chartDays = useMemo(() => {
    const sales = salesChartRes?.data ?? [];
    const byDay: Record<string, number> = {};
    for (const s of sales) {
      const key = new Date(s.occurredAt).toISOString().slice(0, 10);
      byDay[key] = (byDay[key] || 0) + Number(s.total || 0);
    }
    const days: Array<{ key: string; label: string; value: number }> = [];
    for (let i = 13; i >= 0; i--) {
      const dt = new Date();
      dt.setDate(dt.getDate() - i);
      const key = dt.toISOString().slice(0, 10);
      const label = dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
      days.push({ key, label, value: byDay[key] || 0 });
    }
    return days;
  }, [salesChartRes]);

  const maxChartValue = Math.max(1, ...chartDays.map((x) => x.value));

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3.5">
        <BrandLogo variant="emblem" size="md" showText={false} />
        <div>
          <h1 className="font-cinzel text-2xl font-semibold text-black">
            Bonjour, {user?.name || 'utilisateur'}
          </h1>
          <p className="text-sm text-gray-500">Vue d'ensemble de l'activité Ice & Cask · Terroirs d’exception</p>
        </div>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-gray-500 bg-white rounded-xl border border-gray-200">
          Chargement des indicateurs...
        </div>
      ) : d ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-gray-200 p-4">
              <div className="flex items-center justify-between text-gray-500 text-xs">
                <span>CA du jour</span>
                <TrendingUp className="w-4 h-4 text-gold" />
              </div>
              <p className="text-2xl font-semibold text-black mt-1">
                {formatFCFA(d.todayRevenue)}
              </p>
              <p className="text-xs text-gray-500 mt-1">{d.todayTickets} ticket(s) validé(s)</p>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-4">
              <div className="flex items-center justify-between text-gray-500 text-xs">
                <span>CA du mois</span>
                <TrendingUp className="w-4 h-4 text-green-600" />
              </div>
              <p className="text-2xl font-semibold text-gold-dark mt-1">
                {formatFCFA(d.monthRevenue)}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                Marge brute : {formatFCFA(d.monthMargin)}
              </p>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-4">
              <div className="flex items-center justify-between text-gray-500 text-xs">
                <span>Valeur stock (PMP)</span>
                <Package className="w-4 h-4 text-gold" />
              </div>
              <p className="text-2xl font-semibold text-black mt-1">
                {formatFCFA(d.stockValue)}
              </p>
              <p className="text-xs text-amber-600 mt-1">
                {d.lowStockCount} bas · {d.outOfStockCount} rupture(s)
              </p>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-4">
              <div className="flex items-center justify-between text-gray-500 text-xs">
                <span>Comptes clients</span>
                <AlertTriangle className="w-4 h-4 text-amber-500" />
              </div>
              <p className="text-lg font-semibold text-red-600 mt-1">
                Dettes : {formatFCFA(d.customerDebts)}
              </p>
              <p className="text-xs text-green-700 mt-1">
                Crédits : {formatFCFA(d.customerCredits)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Top 5 produits */}
            <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-3">
              <h2 className="font-cinzel text-base font-semibold">Top 5 produits (marge mois)</h2>
              {d.topProducts?.length ? (
                <div className="divide-y divide-gray-100">
                  {d.topProducts.map((p: any) => (
                    <div key={p.productId} className="py-2.5 flex justify-between text-sm">
                      <span>
                        {p.name}{' '}
                        <span className="text-xs text-gray-500">({p.qty} u.)</span>
                      </span>
                      <span className="font-semibold text-gold-dark">
                        {formatFCFA(p.margin)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500">Aucune vente ce mois-ci.</p>
              )}
            </div>

            {/* Tâches en attente */}
            <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-3">
              <h2 className="font-cinzel text-base font-semibold">À suivre</h2>
              <div className="space-y-2 text-sm">
                <Link
                  to="/achats"
                  className="flex items-center justify-between p-3 rounded-lg bg-cream hover:bg-cream-dark"
                >
                  <span className="inline-flex items-center gap-2">
                    <ShoppingBag className="w-4 h-4 text-gold" />
                    Commandes fournisseurs en cours
                  </span>
                  <span className="font-semibold">{d.pendingOrders}</span>
                </Link>
                <Link
                  to="/depenses"
                  className="flex items-center justify-between p-3 rounded-lg bg-cream hover:bg-cream-dark"
                >
                  <span className="inline-flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-gold" />
                    Dépenses en attente de validation
                  </span>
                  <span className="font-semibold">{d.pendingExpenses}</span>
                </Link>
                <Link
                  to="/stock"
                  className="flex items-center justify-between p-3 rounded-lg bg-cream hover:bg-cream-dark"
                >
                  <span className="inline-flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Produits en stock bas ou rupture
                  </span>
                  <span className="font-semibold">{d.lowStockCount + d.outOfStockCount}</span>
                </Link>
              </div>
            </div>
          </div>
          {/* Graphique CA 14 derniers jours */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-cinzel text-base font-semibold">Chiffre d’affaires — 14 derniers jours</h2>
              <span className="text-xs text-gray-500">Ventes validées</span>
            </div>
            <div className="w-full overflow-x-auto">
              <div className="min-w-[520px] h-44 flex items-end gap-2 pt-6 pb-1 px-1">
                {chartDays.map((day) => {
                  const pct = Math.max(4, Math.round((day.value / maxChartValue) * 100));
                  return (
                    <div key={day.key} className="flex-1 flex flex-col items-center gap-1.5 group">
                      <div className="w-full h-32 flex items-end justify-center relative">
                        <div
                          title={`${day.label} : ${formatFCFA(day.value)}`}
                          style={{ height: `${day.value > 0 ? pct : 3}%` }}
                          className={`w-full max-w-[26px] rounded-t-md transition-all ${
                            day.value > 0 ? 'bg-gold hover:bg-gold-dark' : 'bg-gray-200 dark:bg-neutral-800'
                          }`}
                        />
                      </div>
                      <span className="text-[10px] text-gray-500">{day.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
