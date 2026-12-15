/**
 * Calculs de clôture de caisse — fonctions pures.
 * PRD §8 : Clôture de caisse, numéro Z, espèces attendues, écart, réouverture.
 */

import { SaleForPnL, CashClosureForPnL } from './pnl.js';
import { CustomerLedgerType, PaymentMethod } from '../constants.js';

export interface ClosureInput {
  userId: number;
  userInitials: string;       // ex: "JD" pour Jean Dupont
  lastClosureAt: string | null; // date de la dernière clôture de CE vendeur
  now: string;                // date/heure actuelle (ISO UTC)
  cashCounted: number;        // espèces comptées physiquement
  floatAmount: number;        // fond de caisse (réglages)
  sales: SaleForPnL[];        // ventes dans la période
  customerLedger: Array<{     // dépôts dans la période
    type: CustomerLedgerType;
    method: PaymentMethod | null;
    amount: number;           // signé
    occurredAt: string;
  }>;
  previousClosuresToday: number; // nombre de clôtures déjà faites aujourd'hui par ce vendeur
}

export interface ClosurePreviewResult {
  periodFrom: string | null;
  periodTo: string;
  ticketsCount: number;
  revenue: number;
  byMethod: Record<PaymentMethod, number>;
  depositsByMethod: Record<PaymentMethod, number>;
  depositsTotal: number;
  customerDiscounts: number;
  extraDiscounts: number;
  bonusTotal: number;
  cancelledCount: number;
  cancelledAmount: number;
  topProducts: Array<{ productId: number; name: string; qty: number; revenue: number }>;
  tickets: Array<{ saleId: number; number: string; occurredAt: string; total: number; method: PaymentMethod; customerName: string | null }>;
  floatAmount: number;
  cashExpected: number;
  cashCounted: number;
  variance: number;
}

export interface ClosureNumberParts {
  prefix: string;     // "Z"
  datePart: string;   // "261214" (aammjj)
  initials: string;   // "JD"
  timePart: string;   // "1430" (HHMM)
  seq: number;        // 1, 2, 3...
  full: string;       // "Z261214-JD-1430" ou "Z261214-JD-1430-2"
}

/**
 * Génère le numéro de clôture — PRD §8.
 * Format : Z + aammjj-INITIALES-HHMM, suffixe -n si 2e clôture du jour.
 * Basé sur l'heure locale Africa/Douala.
 */
export function generateClosureNumber(
  userInitials: string,
  date: Date,           // Date en UTC, on convertit à Africa/Douala
  seq: number
): ClosureNumberParts {
  // Convertir en Africa/Douala (UTC+1, pas d'heure d'été)
  const doualaTime = new Date(date.getTime() + 3600 * 1000);
  const year = String(doualaTime.getUTCFullYear()).slice(2);
  const month = String(doualaTime.getUTCMonth() + 1).padStart(2, '0');
  const day = String(doualaTime.getUTCDate()).padStart(2, '0');
  const hours = String(doualaTime.getUTCHours()).padStart(2, '0');
  const minutes = String(doualaTime.getUTCMinutes()).padStart(2, '0');

  const datePart = `${year}${month}${day}`;
  const timePart = `${hours}${minutes}`;
  const initials = userInitials.toUpperCase().slice(0, 4);

  let full = `Z${datePart}-${initials}-${timePart}`;
  if (seq > 1) {
    full += `-${seq}`;
  }

  return {
    prefix: 'Z',
    datePart,
    initials,
    timePart,
    seq,
    full
  };
}

/**
 * Extrait les initiales d'un nom complet.
 * "Jean Dupont" → "JD", "Marie" → "M", "A B C" → "ABC"
 */
export function extractInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(p => p.length > 0);
  if (parts.length === 0) return 'XX';
  if (parts.length === 1) {
    const single = parts[0];
    return single ? single.slice(0, 2).toUpperCase() : 'XX';
  }
  const first = parts[0]?.[0] || '';
  const last = parts[parts.length - 1]?.[0] || '';
  return (first + last).toUpperCase();
}

/**
 * Génère l'aperçu de clôture (avant validation).
 * PRD §8 : fenêtre ]dernière clôture ; maintenant]
 */
export function generateClosurePreview(input: ClosureInput): ClosurePreviewResult {
  const now = new Date(input.now);
  const lastClosure = input.lastClosureAt ? new Date(input.lastClosureAt) : null;

  // Filtrer ventes dans la période ]lastClosure ; now]
  const periodSales = input.sales.filter(sale => {
    const saleTime = new Date(sale.occurredAt);
    return (!lastClosure || saleTime > lastClosure) && saleTime <= now && sale.status === 'ok';
  });

  // Filtrer dépôts dans la période
  const periodDeposits = input.customerLedger.filter(entry => {
    const entryTime = new Date(entry.occurredAt);
    return (!lastClosure || entryTime > lastClosure) && entryTime <= now && entry.type === 'deposit' && entry.amount > 0;
  });

  // Filtrer ventes annulées dans la période
  const periodCancelled = input.sales.filter(sale => {
    const saleTime = new Date(sale.occurredAt);
    return (!lastClosure || saleTime > lastClosure) && saleTime <= now && sale.status === 'cancelled';
  });

  // Agrégats
  const ticketsCount = periodSales.length;
  const revenue = periodSales.reduce((sum, s) => sum + s.total, 0);

  const byMethod: Record<PaymentMethod, number> = { cash: 0, momo: 0, om: 0, bank: 0, account: 0 };
  for (const sale of periodSales) {
    byMethod[sale.method] += sale.total;
  }

  const depositsByMethod: Record<PaymentMethod, number> = { cash: 0, momo: 0, om: 0, bank: 0, account: 0 };
  for (const dep of periodDeposits) {
    if (dep.method) depositsByMethod[dep.method] += dep.amount;
  }
  const depositsTotal = periodDeposits.reduce((sum, d) => sum + d.amount, 0);

  const customerDiscounts = periodSales.reduce((sum, s) => sum + s.customerDiscount, 0);
  const extraDiscounts = periodSales.reduce((sum, s) => sum + s.extraDiscount, 0);
  const bonusTotal = periodSales.reduce((sum, s) => sum + s.bonus, 0);

  const cancelledCount = periodCancelled.length;
  const cancelledAmount = periodCancelled.reduce((sum, s) => sum + s.total, 0);

  // Top products calculé côté serveur avec productId (non disponible dans SaleForPnL.lines)
  const topProducts: ClosurePreviewResult['topProducts'] = [];

  // Tickets détaillés
  const tickets = periodSales.map(s => ({
    saleId: s.id,
    number: String(s.id), // le vrai numéro est dans sale.number
    occurredAt: s.occurredAt,
    total: s.total,
    method: s.method,
    customerName: s.customerId ? `Client #${s.customerId}` : null
  }));

  // Espèces attendues = fond de caisse + ventes espèces + dépôts espèces
  const cashExpected = input.floatAmount + byMethod.cash + depositsByMethod.cash;

  // Écart = comptées - attendues
  const variance = input.cashCounted - cashExpected;

  return {
    periodFrom: input.lastClosureAt,
    periodTo: input.now,
    ticketsCount,
    revenue,
    byMethod,
    depositsByMethod,
    depositsTotal,
    customerDiscounts,
    extraDiscounts,
    bonusTotal,
    cancelledCount,
    cancelledAmount,
    topProducts,
    tickets,
    floatAmount: input.floatAmount,
    cashExpected,
    cashCounted: input.cashCounted,
    variance
  };
}

/**
 * Vérifie si une vente est autorisée (caisse pas clôturée).
 * PRD : "Une fois clôturée (dernière clôture du jour non rouverte), la caisse refuse toute vente (409 CASH_CLOSED)"
 */
export function isCashOpen(
  lastClosure: { closedAt: string; reopenedAt: string | null } | null,
  now: Date
): { open: boolean; error?: string } {
  if (!lastClosure) return { open: true };

  const closureTime = new Date(lastClosure.closedAt);
  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);
  // Africa/Douala = UTC+1, donc minuit local = 23h UTC veille
  // Mais on compare en UTC : si clôture aujourd'hui (jour calendaire Africa/Douala)
  const doualaNow = new Date(now.getTime() + 3600 * 1000);
  const doualaClosure = new Date(closureTime.getTime() + 3600 * 1000);

  const sameDay = doualaNow.getUTCDate() === doualaClosure.getUTCDate() &&
                  doualaNow.getUTCMonth() === doualaClosure.getUTCMonth() &&
                  doualaNow.getUTCFullYear() === doualaClosure.getUTCFullYear();

  if (sameDay && !lastClosure.reopenedAt) {
    return { open: false, error: 'CASH_CLOSED' };
  }

  return { open: true };
}

/**
 * Calcule les données pour le ticket 80 mm de clôture.
 */
export interface ClosureTicketData {
  number: string;
  date: string;           // format FR Africa/Douala
  userName: string;
  periodFrom: string | null;
  periodTo: string;
  ticketsCount: number;
  revenue: number;
  byMethod: Record<PaymentMethod, number>;
  depositsByMethod: Record<PaymentMethod, number>;
  depositsTotal: number;
  customerDiscounts: number;
  extraDiscounts: number;
  bonusTotal: number;
  cancelledCount: number;
  cancelledAmount: number;
  topProducts: Array<{ name: string; qty: number; revenue: number }>;
  tickets: Array<{ number: string; time: string; total: number; method: PaymentMethod }>;
  floatAmount: number;
  cashExpected: number;
  cashCounted: number;
  variance: number;
  note: string | null;
  shopName: string;
  shopAddress: string;
  shopPhone: string;
}

export function buildClosureTicketData(
  preview: ClosurePreviewResult,
  closureNumber: string,
  userName: string,
  shop: { name: string; address: string; phone: string }
): ClosureTicketData {
  return {
    number: closureNumber,
    date: new Date(preview.periodTo).toLocaleString('fr-FR', { timeZone: 'Africa/Douala' }),
    userName,
    periodFrom: preview.periodFrom,
    periodTo: preview.periodTo,
    ticketsCount: preview.ticketsCount,
    revenue: preview.revenue,
    byMethod: preview.byMethod,
    depositsByMethod: preview.depositsByMethod,
    depositsTotal: preview.depositsTotal,
    customerDiscounts: preview.customerDiscounts,
    extraDiscounts: preview.extraDiscounts,
    bonusTotal: preview.bonusTotal,
    cancelledCount: preview.cancelledCount,
    cancelledAmount: preview.cancelledAmount,
    topProducts: preview.topProducts,
    tickets: preview.tickets.map(t => ({
      number: t.number,
      time: new Date(t.occurredAt).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Douala', hour: '2-digit', minute: '2-digit' }),
      total: t.total,
      method: t.method
    })),
    floatAmount: preview.floatAmount,
    cashExpected: preview.cashExpected,
    cashCounted: preview.cashCounted,
    variance: preview.variance,
    note: null, // passé à part
    shopName: shop.name,
    shopAddress: shop.address,
    shopPhone: shop.phone
  };
}