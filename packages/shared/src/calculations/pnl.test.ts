/**
 * Tests unitaires pour le compte de résultat et trésorerie — PRD §8.
 */

import { describe, it, expect } from 'vitest';
import {
  calculatePnL,
  calculateCashflow,
  calculateCustomerBalance,
  calculateCustomerTotals
} from './pnl.js';
import { PaymentMethod, CustomerLedgerType } from '../constants.js';

describe('calculatePnL', () => {
  const baseSales = [
    {
      id: 1,
      total: 10000,
      occurredAt: '2026-01-15T10:00:00.000Z',
      status: 'ok' as const,
      lines: [{ qty: 2, unitsPer: 1, unitCost: 3000 }],
      method: 'cash' as PaymentMethod,
      customerId: 1,
      bonus: 200,
      customerDiscount: 0,
      extraDiscount: 0
    },
    {
      id: 2,
      total: 20000,
      occurredAt: '2026-01-20T10:00:00.000Z',
      status: 'ok' as const,
      lines: [{ qty: 1, unitsPer: 6, unitCost: 4000 }],
      method: 'momo' as PaymentMethod,
      customerId: 2,
      bonus: 400,
      customerDiscount: 1000,
      extraDiscount: 500
    },
    {
      id: 3,
      total: 5000,
      occurredAt: '2026-01-25T10:00:00.000Z',
      status: 'cancelled' as const,
      lines: [{ qty: 1, unitsPer: 1, unitCost: 2000 }],
      method: 'cash' as PaymentMethod,
      customerId: null,
      bonus: 0,
      customerDiscount: 0,
      extraDiscount: 0
    }
  ];

  const baseExpenses = [
    {
      id: 1,
      amount: 50000,
      expenseDate: '2026-01-10',
      status: 'validated' as const,
      categoryId: 1,
      categoryLabel: 'Loyer',
      categoryAccountCode: '622'
    },
    {
      id: 2,
      amount: 10000,
      expenseDate: '2026-01-15',
      status: 'pending' as const,
      categoryId: 2,
      categoryLabel: 'Électricité',
      categoryAccountCode: '605'
    }
  ];

  const baseStockMovements = [
    { type: 'adjustment' as const, reason: 'casse' as const, qty: -2, unitCost: 3000, occurredAt: '2026-01-12T10:00:00.000Z' },
    { type: 'adjustment' as const, reason: 'correction' as const, qty: 5, unitCost: 3000, occurredAt: '2026-01-18T10:00:00.000Z' }
  ];

  const baseCustomerLedger = [
    { type: 'loyalty_bonus' as CustomerLedgerType, amount: 200, occurredAt: '2026-01-15T10:00:00.000Z' },
    { type: 'loyalty_bonus' as CustomerLedgerType, amount: 400, occurredAt: '2026-01-20T10:00:00.000Z' }
  ];

  it('calcule le P&L correctement', () => {
    const result = calculatePnL(baseSales, baseExpenses, baseStockMovements, baseCustomerLedger, '2026-01-01', '2026-01-31');

    // CA = 10000 + 20000 = 30000 (vente annulée exclue)
    expect(result.revenue).toBe(30000);

    // Coût des ventes = 2×3000 + 1×6×4000 = 6000 + 24000 = 30000
    expect(result.costOfGoodsSold).toBe(30000);

    // Marge brute = 30000 - 30000 = 0
    expect(result.grossMargin).toBe(0);

    // Écarts stock = (-2×3000) + (5×3000) = -6000 + 15000 = 9000
    expect(result.stockVariances).toBe(9000);

    // Charges = 50000 (seulement validées)
    expect(result.expenses).toBe(50000);

    // Bonus = 200 + 400 = 600
    expect(result.loyaltyBonus).toBe(600);

    // Résultat net = 0 + 9000 - 50000 - 600 = -41600
    expect(result.netResult).toBe(-41600);

    // Ventes sans coût = 0
    expect(result.noCostSalesCount).toBe(0);
  });

  it('exclut les dépenses non validées', () => {
    const result = calculatePnL(baseSales, baseExpenses, baseStockMovements, baseCustomerLedger, '2026-01-01', '2026-01-31');
    expect(result.expenses).toBe(50000); // seulement loyer validé
  });

  it('exclut les ventes annulées du CA et coût', () => {
    const result = calculatePnL(baseSales, baseExpenses, baseStockMovements, baseCustomerLedger, '2026-01-01', '2026-01-31');
    expect(result.revenue).toBe(30000); // pas 35000
    expect(result.costOfGoodsSold).toBe(30000); // pas 32000
  });

  it('compte les ventes sans coût', () => {
    const salesNoCost = [
      { ...baseSales[0], lines: [{ qty: 1, unitsPer: 1, unitCost: 0 }] }
    ];
    const result = calculatePnL(salesNoCost, baseExpenses, baseStockMovements, baseCustomerLedger, '2026-01-01', '2026-01-31');
    expect(result.noCostSalesCount).toBe(1);
  });

  it('filtre par période correctement', () => {
    const result = calculatePnL(baseSales, baseExpenses, baseStockMovements, baseCustomerLedger, '2026-01-16', '2026-01-31');
    // Seulement vente 2 dans la période
    expect(result.revenue).toBe(20000);
    expect(result.costOfGoodsSold).toBe(24000);
  });
});

describe('calculateCashflow', () => {
  const baseSales = [
    { id: 1, total: 10000, occurredAt: '2026-01-15T10:00:00.000Z', status: 'ok' as const, method: 'cash' as PaymentMethod, customerId: 1, bonus: 200, customerDiscount: 0, extraDiscount: 0, lines: [] },
    { id: 2, total: 20000, occurredAt: '2026-01-20T10:00:00.000Z', status: 'ok' as const, method: 'momo' as PaymentMethod, customerId: 2, bonus: 400, customerDiscount: 0, extraDiscount: 0, lines: [] },
    { id: 3, total: 5000, occurredAt: '2026-01-25T10:00:00.000Z', status: 'ok' as const, method: 'account' as PaymentMethod, customerId: 3, bonus: 100, customerDiscount: 0, extraDiscount: 0, lines: [] } // exclue des entrées
  ];

  const baseLedger = [
    { type: 'deposit' as CustomerLedgerType, method: 'cash' as PaymentMethod, amount: 5000, occurredAt: '2026-01-10T10:00:00.000Z' },
    { type: 'deposit' as CustomerLedgerType, method: 'momo' as PaymentMethod, amount: 10000, occurredAt: '2026-01-18T10:00:00.000Z' },
    { type: 'withdrawal' as CustomerLedgerType, method: 'cash' as PaymentMethod, amount: -2000, occurredAt: '2026-01-22T10:00:00.000Z' },
    { type: 'account_sale' as CustomerLedgerType, method: null, amount: -5000, occurredAt: '2026-01-25T10:00:00.000Z' } // ignoré
  ];

  const baseExpenses = [
    { id: 1, amount: 5000, expenseDate: '2026-01-10', status: 'validated' as const, method: 'bank' as PaymentMethod, categoryLabel: 'Loyer' },
    { id: 2, amount: 2000, expenseDate: '2026-01-15', status: 'pending' as const, method: 'cash' as PaymentMethod, categoryLabel: 'Divers' } // ignorée
  ];

  const baseSupplierPayments = [
    { id: 1, amount: 15000, method: 'bank' as PaymentMethod, paidAt: '2026-01-12T10:00:00.000Z' }
  ];

  const openingBalances: Record<PaymentMethod, number> = {
    cash: 100000,
    momo: 50000,
    om: 0,
    bank: 200000,
    account: 0
  };

  it('calcule la trésorerie correctement', () => {
    const result = calculateCashflow(baseSales, baseLedger, baseExpenses, baseSupplierPayments, openingBalances, '2026-01-01', '2026-01-31');

    // Entrées :
    // Ventes cash: 10000
    // Ventes momo: 20000
    // Ventes account: exclues
    // Dépôts cash: 5000
    // Dépôts momo: 10000
    expect(result.inflows.cash).toBe(15000);
    expect(result.inflows.momo).toBe(30000);
    expect(result.inflows.bank).toBe(0);

    // Sorties :
    // Retraits cash: 2000
    // Dépenses bank: 5000 (validée seulement)
    // Paiements fournisseurs bank: 15000
    expect(result.outflows.cash).toBe(2000);
    expect(result.outflows.bank).toBe(20000);

    // Soldes finaux
    expect(result.closingBalances.cash).toBe(100000 + 15000 - 2000); // 113000
    expect(result.closingBalances.momo).toBe(50000 + 30000 - 0); // 80000
    expect(result.closingBalances.bank).toBe(200000 + 0 - 20000); // 180000
  });

  it('exclut les dépenses non validées', () => {
    const result = calculateCashflow(baseSales, baseLedger, baseExpenses, baseSupplierPayments, openingBalances, '2026-01-01', '2026-01-31');
    // Dépense pending (2000 cash) exclue
    expect(result.outflows.cash).toBe(2000); // seulement retrait
  });

  it('trie les détails par date', () => {
    const result = calculateCashflow(baseSales, baseLedger, baseExpenses, baseSupplierPayments, openingBalances, '2026-01-01', '2026-01-31');
    for (let i = 1; i < result.details.length; i++) {
      expect(new Date(result.details[i].date).getTime()).toBeGreaterThanOrEqual(
        new Date(result.details[i - 1].date).getTime()
      );
    }
  });
});

describe('calculateCustomerBalance', () => {
  const ledger = [
    { type: 'deposit' as CustomerLedgerType, amount: 50000, occurredAt: '2026-01-10T10:00:00.000Z' },
    { type: 'account_sale' as CustomerLedgerType, amount: -20000, occurredAt: '2026-01-15T10:00:00.000Z' },
    { type: 'withdrawal' as CustomerLedgerType, amount: -10000, occurredAt: '2026-01-20T10:00:00.000Z' },
    { type: 'loyalty_bonus' as CustomerLedgerType, amount: 500, occurredAt: '2026-01-25T10:00:00.000Z' }
  ];

  const customer = {
    id: 1,
    name: 'Client Test',
    cardCode: 'C000001',
    overdraftLimit: 50000,
    discountPct: 10,
    bonusEnabled: true
  };

  it('calcule le solde = somme des montants signés', () => {
    const result = calculateCustomerBalance(ledger, customer);
    // 50000 - 20000 - 10000 + 500 = 20500
    expect(result.balance).toBe(20500);
    expect(result.isCreditor).toBe(true);
    expect(result.isDebtor).toBe(false);
  });

  it('détecte les débiteurs (solde négatif)', () => {
    const debtorLedger = [
      { type: 'account_sale' as CustomerLedgerType, amount: -60000, occurredAt: '2026-01-15T10:00:00.000Z' }
    ];
    const result = calculateCustomerBalance(debtorLedger, customer);
    expect(result.balance).toBe(-60000);
    expect(result.isDebtor).toBe(true);
    expect(result.isCreditor).toBe(false);
  });
});

describe('calculateCustomerTotals', () => {
  it('somme les débiteurs (valeur absolue) et créditeurs', () => {
    const balances = [
      { balance: 10000, isDebtor: false, isCreditor: true } as any,
      { balance: -5000, isDebtor: true, isCreditor: false } as any,
      { balance: -15000, isDebtor: true, isCreditor: false } as any,
      { balance: 0, isDebtor: false, isCreditor: false } as any
    ];
    const result = calculateCustomerTotals(balances);
    expect(result.debtors).toBe(20000); // 5000 + 15000
    expect(result.credits).toBe(10000);
  });
});