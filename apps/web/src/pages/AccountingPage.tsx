import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { formatFCFA } from '../utils/cn';
import { usePermission } from '../hooks/useAuth';

export function AccountingPage() {
  const canExport = usePermission('export');

  const now = new Date();
  const firstOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
  const today = now.toISOString().slice(0, 10);

  const [from, setFrom] = useState(firstOfMonth);
  const [to, setTo] = useState(today);
  const [exporting, setExporting] = useState(false);

  const { data: summaryRes, isLoading: loadingSummary } = useQuery({
    queryKey: ['accounting', 'summary', from, to],
    queryFn: () => api.getAccountingSummary({ from, to }),
  });

  const { data: cashflowRes, isLoading: loadingCashflow } = useQuery({
    queryKey: ['accounting', 'cashflow', from, to],
    queryFn: () => api.getCashflow({ from, to }),
  });

  const pnl = summaryRes?.data;
  const cashflow = cashflowRes?.data;

  const handleExport = async () => {
    try {
      setExporting(true);
      const blob = await api.exportExcel({ from, to });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `icecask-compta-${from}_${to}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Échec de l’export Excel');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-cinzel text-2xl font-semibold text-black">Comptabilité</h1>
          <p className="text-sm text-gray-500">Résultat simplifié et trésorerie par moyen de paiement</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
          />
          <span className="text-gray-400">→</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
          />
          {canExport && (
            <button
              onClick={handleExport}
              disabled={exporting}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-black text-white hover:bg-black-soft disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Export...' : 'Excel'}
            </button>
          )}
        </div>
      </div>

      {/* Compte de résultat */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
        <h2 className="font-cinzel text-lg font-semibold">Compte de résultat simplifié</h2>
        {loadingSummary ? (
          <p className="text-sm text-gray-500">Calcul du résultat...</p>
        ) : pnl ? (
          <div className="space-y-2 text-sm max-w-xl">
            <div className="flex justify-between py-1.5 border-b border-gray-100">
              <span className="text-gray-600">Chiffre d'affaires</span>
              <span className="font-semibold">{formatFCFA(pnl.revenue)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-gray-100">
              <span className="text-gray-600">Coût des ventes (COGS)</span>
              <span className="text-red-600">− {formatFCFA(pnl.costOfGoodsSold)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-gray-200 font-medium">
              <span>Marge brute</span>
              <span>{formatFCFA(pnl.grossMargin)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-gray-100">
              <span className="text-gray-600">Écarts de stock</span>
              <span>{formatFCFA(pnl.stockVariances)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-gray-100">
              <span className="text-gray-600">Charges validées</span>
              <span className="text-red-600">− {formatFCFA(pnl.expenses)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-gray-100">
              <span className="text-gray-600">Bonus fidélité</span>
              <span className="text-red-600">− {formatFCFA(pnl.loyaltyBonus)}</span>
            </div>
            <div className="flex justify-between py-2 text-base font-semibold">
              <span>Résultat net</span>
              <span className={pnl.netResult >= 0 ? 'text-green-700' : 'text-red-600'}>
                {formatFCFA(pnl.netResult)}
              </span>
            </div>
          </div>
        ) : null}
      </div>

      {/* Trésorerie */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="p-4 border-b border-gray-200">
          <h2 className="font-cinzel text-base font-semibold">Trésorerie par moyen de paiement</h2>
        </div>
        {loadingCashflow ? (
          <div className="p-8 text-center text-gray-500">Calcul de la trésorerie...</div>
        ) : cashflow ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-cream-dark border-b border-gray-200 text-gray-700">
                <tr>
                  <th className="px-4 py-3 font-medium">Moyen</th>
                  <th className="px-4 py-3 font-medium text-right">Ouverture</th>
                  <th className="px-4 py-3 font-medium text-right">Entrées</th>
                  <th className="px-4 py-3 font-medium text-right">Sorties</th>
                  <th className="px-4 py-3 font-medium text-right">Solde clôture</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(['cash', 'momo', 'om', 'bank'] as const).map((m) => (
                  <tr key={m}>
                    <td className="px-4 py-3 font-medium uppercase">{m}</td>
                    <td className="px-4 py-3 text-right">
                      {formatFCFA(cashflow.openingBalances?.[m] ?? 0)}
                    </td>
                    <td className="px-4 py-3 text-right text-green-700">
                      + {formatFCFA(cashflow.inflows?.[m] ?? 0)}
                    </td>
                    <td className="px-4 py-3 text-right text-red-600">
                      − {formatFCFA(cashflow.outflows?.[m] ?? 0)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {formatFCFA(cashflow.closingBalances?.[m] ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </div>
  );
}
