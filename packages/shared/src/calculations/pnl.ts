/**
 * Compte de résultat simplifié et trésorerie — fonctions pures.
 * PRD §8 : Résultat net, trésorerie par moyen, solde client.
 */

import { PaymentMethod, CustomerLedgerType } from '../constants.js';
import { StockMovementInput } from './stock.js';

export interface SaleForPnL {
  id: number;
  total: number;
  occurredAt: string;
  status: 'ok' | 'cancelled';
  lines: Array<{
    qty: number;
    unitsPer: number;
    unitCost: number;     // coût figé
  }>;
  method: PaymentMethod;
  customerId: number | null;
  bonus: number;
  customerDiscount: number;
  extraDiscount: number;
}

export interface ExpenseForPnL {
  id: number;
  amount: number;
  expenseDate: string;
  status: 'pending' | 'validated' | 'rejected';
  categoryId: number;
  categoryLabel: string;
  categoryAccountCode: string;
  method: PaymentMethod;
  label: string;
}

export interface CustomerLedgerForPnL {
  id: number;
  customerId: number;
  type: CustomerLedgerType;
  method: PaymentMethod | null;
  amount: number;         // signé
  occurredAt: string;
}

export interface SupplierPaymentForPnL {
  id: number;
  amount: number;
  method: PaymentMethod;
  paidAt: string;
}

export interface CashClosureForPnL {
  id: number;
  closedAt: string;
  revenue: number;
  byMethod: Record<PaymentMethod, number>;
  depositsByMethod: Record<PaymentMethod, number>;
  depositsTotal: number;
  customerDiscounts: number;
  extraDiscounts: number;
  bonusTotal: number;
  cancelledAmount: number;
  floatAmount: number;
  cashExpected: number;
  cashCounted: number;
  variance: number;
}

export interface PnLResult {
  period: { from: string; to: string };
  revenue: number;              // CA = Σ total ventes non annulées
  costOfGoodsSold: number;      // Coût des ventes = Σ qty × unit_cost
  grossMargin: number;          // Marge brute = CA - Coût des ventes
  stockVariances: number;       // Écarts de stock (ajustements hors initial)
  expenses: number;             // Charges = Σ dépenses validées
  loyaltyBonus: number;         // Bonus fidélité = Σ bonus crédités
  netResult: number;            // Résultat net
  noCostSalesCount: number;     // Alertes ventes sans coût
  expensesByCategory: Array<{
    categoryId: number;
    label: string;
    accountCode: string;
    amount: number;
  }>;
}

/**
 * Calcule le compte de résultat sur une période.
 * PRD §8 : Résultat net = Marge brute + Écarts de stock − Charges − Bonus fidélité
 */
export function calculatePnL(
  sales: SaleForPnL[],
  expenses: ExpenseForPnL[],
  stockMovements: StockMovementInput[],
  customerLedger: CustomerLedgerForPnL[],
  periodFrom: string,
  periodTo: string
): PnLResult {
  const from = new Date(periodFrom).getTime();
  const to = new Date(periodTo).getTime();

  // Filtrer par période
  const periodSales = sales.filter(s => {
    const t = new Date(s.occurredAt).getTime();
    return t >= from && t <= to && s.status === 'ok';
  });

  const periodExpenses = expenses.filter(e => {
    const t = new Date(e.expenseDate).getTime();
    return t >= from && t <= to && e.status === 'validated';
  });

  const periodMovements = stockMovements.filter(m => {
    const t = new Date(m.occurredAt).getTime();
    return t >= from && t <= to;
  });

  const periodLedger = customerLedger.filter(l => {
    const t = new Date(l.occurredAt).getTime();
    return t >= from && t <= to;
  });

  // 1. CA = Σ total ventes non annulées
  const revenue = periodSales.reduce((sum, s) => sum + s.total, 0);

  // 2. Coût des ventes = Σ qty × unit_cost (coût figé)
  let costOfGoodsSold = 0;
  let noCostSalesCount = 0;
  for (const sale of periodSales) {
    for (const line of sale.lines) {
      const lineCost = line.unitCost * line.qty * line.unitsPer;
      costOfGoodsSold += lineCost;
      if (line.unitCost === 0) noCostSalesCount++;
    }
  }

  // 3. Marge brute
  const grossMargin = revenue - costOfGoodsSold;

  // 4. Écarts de stock (ajustements hors initial)
  const stockVariances = calculateStockVariancesForPnL(periodMovements);

  // 5. Charges = Σ dépenses validées
  const expensesTotal = periodExpenses.reduce((sum, e) => sum + e.amount, 0);

  const expensesByCategoryMap = new Map<number, { label: string; accountCode: string; amount: number }>();
  for (const e of periodExpenses) {
    const existing = expensesByCategoryMap.get(e.categoryId) || { label: e.categoryLabel, accountCode: e.categoryAccountCode, amount: 0 };
    existing.amount += e.amount;
    expensesByCategoryMap.set(e.categoryId, existing);
  }
  const expensesByCategory = Array.from(expensesByCategoryMap.entries()).map(([categoryId, v]) => ({
    categoryId,
    ...v
  }));

  // 6. Bonus fidélité = Σ bonus crédités (type loyalty_bonus dans customer_ledger)
  const loyaltyBonus = periodLedger
    .filter(l => l.type === 'loyalty_bonus')
    .reduce((sum, l) => sum + l.amount, 0);

  // 7. Résultat net
  const netResult = grossMargin + stockVariances - expensesTotal - loyaltyBonus;

  return {
    period: { from: periodFrom, to: periodTo },
    revenue,
    costOfGoodsSold,
    grossMargin,
    stockVariances,
    expenses: expensesTotal,
    loyaltyBonus,
    netResult,
    noCostSalesCount,
    expensesByCategory
  };
}

/**
 * Calcule les écarts de stock pour le P&L.
 * Identique à stock.ts mais isolé pour les tests.
 */
function calculateStockVariancesForPnL(movements: StockMovementInput[]): number {
  let total = 0;
  for (const m of movements) {
    if (m.type === 'adjustment') {
      if (m.reason === 'correction') {
        total += m.qty * m.unitCost; // signe libre
      } else if (m.reason) {
        // casse, offert, vol, inventaire, retour : déjà signé
        total += m.qty * m.unitCost;
      }
    }
  }
  return total;
}

/* ─── Trésorerie par moyen ─── */

export interface CashflowResult {
  period: { from: string; to: string };
  openingBalances: Record<PaymentMethod, number>;
  inflows: Record<PaymentMethod, number>;
  outflows: Record<PaymentMethod, number>;
  closingBalances: Record<PaymentMethod, number>;
  details: CashflowLine[];
}

export interface CashflowLine {
  date: string;
  type: 'inflow' | 'outflow';
  method: PaymentMethod;
  amount: number;
  label: string;
  category: string | null;
  refType: string;
  refId: number;
}

/**
 * Calcule la trésorerie par moyen sur une période.
 * PRD §8 :
 * - Entrées : ventes non annulées payées hors 'account' + dépôts clients
 * - Sorties : retraits clients + dépenses validées + paiements fournisseurs
 * - solde = solde de départ (réglages) + entrées - sorties
 */
export function calculateCashflow(
  sales: SaleForPnL[],
  customerLedger: CustomerLedgerForPnL[],
  expenses: ExpenseForPnL[],
  supplierPayments: SupplierPaymentForPnL[],
  openingBalances: Record<PaymentMethod, number>,
  periodFrom: string,
  periodTo: string
): CashflowResult {
  const from = new Date(periodFrom).getTime();
  const to = new Date(periodTo).getTime();

  const periodSales = sales.filter(s => {
    const t = new Date(s.occurredAt).getTime();
    return t >= from && t <= to && s.status === 'ok';
  });

  const periodLedger = customerLedger.filter(l => {
    const t = new Date(l.occurredAt).getTime();
    return t >= from && t <= to;
  });

  const periodExpenses = expenses.filter(e => {
    const t = new Date(e.expenseDate).getTime();
    return t >= from && t <= to && e.status === 'validated';
  });

  const periodSupplierPayments = supplierPayments.filter(p => {
    const t = new Date(p.paidAt).getTime();
    return t >= from && t <= to;
  });

  const methods: PaymentMethod[] = ['cash', 'momo', 'om', 'bank', 'account'];
  const inflows: Record<PaymentMethod, number> = { cash: 0, momo: 0, om: 0, bank: 0, account: 0 };
  const outflows: Record<PaymentMethod, number> = { cash: 0, momo: 0, om: 0, bank: 0, account: 0 };
  const details: CashflowLine[] = [];

  // Entrées : ventes (hors account)
  for (const sale of periodSales) {
    if (sale.method !== 'account') {
      inflows[sale.method] += sale.total;
      details.push({
        date: sale.occurredAt,
        type: 'inflow',
        method: sale.method,
        amount: sale.total,
        label: `Vente ${sale.id}`,
        category: null,
        refType: 'sale',
        refId: sale.id
      });
    }
  }

  // Entrées : dépôts clients (deposit)
  for (const entry of periodLedger) {
    if (entry.type === 'deposit' && entry.method && entry.amount > 0) {
      inflows[entry.method] += entry.amount;
      details.push({
        date: entry.occurredAt,
        type: 'inflow',
        method: entry.method,
        amount: entry.amount,
        label: `Dépôt client`,
        category: null,
        refType: 'customer_ledger',
        refId: entry.id
      });
    }
  }

  // Sorties : retraits clients (withdrawal)
  for (const entry of periodLedger) {
    if (entry.type === 'withdrawal' && entry.method && entry.amount < 0) {
      const amount = Math.abs(entry.amount);
      outflows[entry.method] += amount;
      details.push({
        date: entry.occurredAt,
        type: 'outflow',
        method: entry.method,
        amount,
        label: `Retrait client`,
        category: null,
        refType: 'customer_ledger',
        refId: entry.id
      });
    }
  }

  // Sorties : dépenses validées
  for (const exp of periodExpenses) {
    outflows[exp.method] += exp.amount;
    details.push({
      date: exp.expenseDate + 'T00:00:00.000Z',
      type: 'outflow',
      method: exp.method,
      amount: exp.amount,
      label: exp.label || exp.categoryLabel,
      category: exp.categoryLabel,
      refType: 'expense',
      refId: exp.id
    });
  }

  // Sorties : paiements fournisseurs
  for (const pay of periodSupplierPayments) {
    outflows[pay.method] += pay.amount;
    details.push({
      date: pay.paidAt,
      type: 'outflow',
      method: pay.method,
      amount: pay.amount,
      label: `Paiement fournisseur`,
      category: null,
      refType: 'supplier_payment',
      refId: pay.id
    });
  }

  // Soldes de clôture
  const closingBalances: Record<PaymentMethod, number> = {} as any;
  for (const method of methods) {
    closingBalances[method] = (openingBalances[method] || 0) + inflows[method] - outflows[method];
  }

  // Trier détails par date
  details.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  return {
    period: { from: periodFrom, to: periodTo },
    openingBalances,
    inflows,
    outflows,
    closingBalances,
    details
  };
}

/* ─── Solde client ─── */

export interface CustomerBalanceResult {
  customerId: number;
  name: string;
  cardCode: string;
  balance: number;            // positif = crédit (avoir), négatif = découvert
  overdraftLimit: number;
  discountPct: number;
  bonusEnabled: boolean;
  isDebtor: boolean;          // balance < 0
  isCreditor: boolean;        // balance > 0
}

/**
 * Calcule le solde client à partir du ledger.
 * PRD : solde = SUM(customer_ledger.amount)
 * Positif = avoir, Négatif = découvert.
 */
export function calculateCustomerBalance(
  ledger: CustomerLedgerForPnL[],
  customer: { id: number; name: string; cardCode: string; overdraftLimit: number; discountPct: number; bonusEnabled: boolean }
): CustomerBalanceResult {
  const balance = ledger.reduce((sum, l) => sum + l.amount, 0);
  return {
    customerId: customer.id,
    name: customer.name,
    cardCode: customer.cardCode,
    balance,
    overdraftLimit: customer.overdraftLimit,
    discountPct: customer.discountPct,
    bonusEnabled: customer.bonusEnabled,
    isDebtor: balance < 0,
    isCreditor: balance > 0
  };
}

/**
 * Totaux globaux pour le dashboard.
 * "Clients qui nous doivent" = Σ soldes négatifs (valeur absolue)
 * "Avoirs clients" = Σ soldes positifs
 */
export function calculateCustomerTotals(balances: CustomerBalanceResult[]): { debtors: number; credits: number } {
  let debtors = 0;
  let credits = 0;
  for (const b of balances) {
    if (b.isDebtor) debtors += Math.abs(b.balance);
    if (b.isCreditor) credits += b.balance;
  }
  return { debtors, credits };
}