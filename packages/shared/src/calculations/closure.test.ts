/**
 * Tests unitaires pour les calculs de clôture — PRD §8.
 */

import { describe, it, expect } from 'vitest';
import {
  generateClosureNumber,
  extractInitials,
  generateClosurePreview,
  isCashOpen,
  buildClosureTicketData
} from './closure.js';
import { PaymentMethod, SaleStatus } from '../constants.js';

describe('generateClosureNumber', () => {
  it('format Z + aammjj-INITIALES-HHMM', () => {
    // 14 déc 2026 10:30 UTC = 14 déc 2026 11:30 Douala (UTC+1)
    const date = new Date('2026-12-14T10:30:00.000Z');
    const result = generateClosureNumber('JD', date, 1);
    expect(result.full).toBe('Z261214-JD-1130');
    expect(result.datePart).toBe('261214');
    expect(result.timePart).toBe('1130');
    expect(result.initials).toBe('JD');
    expect(result.seq).toBe(1);
  });

  it('ajoute suffixe -n pour clôtures multiples', () => {
    const date = new Date('2026-12-14T10:30:00.000Z');
    const result = generateClosureNumber('JD', date, 2);
    expect(result.full).toBe('Z261214-JD-1130-2');
    expect(result.seq).toBe(2);
  });

  it('gère le passage de minuit UTC (jour Douala différent)', () => {
    // 14 déc 2026 23:30 UTC = 15 déc 2026 00:30 Douala
    const date = new Date('2026-12-14T23:30:00.000Z');
    const result = generateClosureNumber('AB', date, 1);
    expect(result.datePart).toBe('261215'); // Jour Douala
    expect(result.timePart).toBe('0030');
  });
});

describe('extractInitials', () => {
  it('deux mots → premières lettres', () => {
    expect(extractInitials('Jean Dupont')).toBe('JD');
    expect(extractInitials('Marie Curie')).toBe('MC');
  });

  it('un mot → deux premières lettres', () => {
    expect(extractInitials('Cherif')).toBe('CH');
    expect(extractInitials('Admin')).toBe('AD');
  });

  it('trois mots → premier + dernier', () => {
    expect(extractInitials('Jean Pierre Dupont')).toBe('JD');
  });

  it('nettoie les espaces', () => {
    expect(extractInitials('  Jean   Dupont  ')).toBe('JD');
  });

  it('vide → XX', () => {
    expect(extractInitials('')).toBe('XX');
    expect(extractInitials('   ')).toBe('XX');
  });
});

describe('generateClosurePreview', () => {
  const baseInput = {
    userId: 1,
    userInitials: 'JD',
    lastClosureAt: null,
    now: '2026-01-15T18:00:00.000Z',
    cashCounted: 115000,
    floatAmount: 100000,
    sales: [
      {
        id: 1,
        total: 10000,
        occurredAt: '2026-01-15T10:00:00.000Z',
        status: 'ok' as SaleStatus,
        method: 'cash' as PaymentMethod,
        customerId: 1,
        bonus: 200,
        customerDiscount: 0,
        extraDiscount: 0,
        lines: []
      },
      {
        id: 2,
        total: 20000,
        occurredAt: '2026-01-15T14:00:00.000Z',
        status: 'ok' as SaleStatus,
        method: 'momo' as PaymentMethod,
        customerId: 2,
        bonus: 400,
        customerDiscount: 1000,
        extraDiscount: 500,
        lines: []
      },
      {
        id: 3,
        total: 5000,
        occurredAt: '2026-01-15T16:00:00.000Z',
        status: 'cancelled' as SaleStatus,
        method: 'cash' as PaymentMethod,
        customerId: null,
        bonus: 0,
        customerDiscount: 0,
        extraDiscount: 0,
        lines: []
      }
    ],
    customerLedger: [
      { type: 'deposit', method: 'cash', amount: 5000, occurredAt: '2026-01-15T11:00:00.000Z' },
      { type: 'deposit', method: 'momo', amount: 10000, occurredAt: '2026-01-15T12:00:00.000Z' }
    ],
    previousClosuresToday: 0
  };

  it('calcule les totaux correctement', () => {
    const preview = generateClosurePreview(baseInput);

    expect(preview.ticketsCount).toBe(2); // 2 ventes OK
    expect(preview.revenue).toBe(30000); // 10000 + 20000
    expect(preview.byMethod.cash).toBe(10000);
    expect(preview.byMethod.momo).toBe(20000);
    expect(preview.byMethod.om).toBe(0);
    expect(preview.byMethod.bank).toBe(0);
    expect(preview.byMethod.account).toBe(0);

    expect(preview.depositsByMethod.cash).toBe(5000);
    expect(preview.depositsByMethod.momo).toBe(10000);
    expect(preview.depositsTotal).toBe(15000);

    expect(preview.customerDiscounts).toBe(1000);
    expect(preview.extraDiscounts).toBe(500);
    expect(preview.bonusTotal).toBe(600);

    expect(preview.cancelledCount).toBe(1);
    expect(preview.cancelledAmount).toBe(5000);

    // Espèces attendues = fond + ventes cash + dépôts cash
    expect(preview.cashExpected).toBe(115000); // 100000 + 10000 + 5000
    // Écart = comptées - attendues
    expect(preview.variance).toBe(0); // 115000 - 115000
  });

  it('filtre par dernière clôture', () => {
    const input = {
      ...baseInput,
      lastClosureAt: '2026-01-15T12:00:00.000Z' // après vente 1, avant ventes 2,3
    };
    const preview = generateClosurePreview(input);
    expect(preview.ticketsCount).toBe(1); // seulement vente 2
    expect(preview.revenue).toBe(20000);
  });

  it('inclut les tickets détaillés', () => {
    const preview = generateClosurePreview(baseInput);
    expect(preview.tickets).toHaveLength(2);
    expect(preview.tickets[0].saleId).toBe(1);
    expect(preview.tickets[0].method).toBe('cash');
    expect(preview.tickets[1].saleId).toBe(2);
    expect(preview.tickets[1].method).toBe('momo');
  });
});

describe('isCashOpen', () => {
  it('true si pas de clôture', () => {
    const result = isCashOpen(null, new Date('2026-01-15T18:00:00.000Z'));
    expect(result.open).toBe(true);
  });

  it('false si clôture aujourd\'hui (Douala) non rouverte', () => {
    // Clôture 15 jan 10:00 UTC = 15 jan 11:00 Douala
    // Maintenant 15 jan 18:00 UTC = 15 jan 19:00 Douala → même jour
    const lastClosure = { closedAt: '2026-01-15T10:00:00.000Z', reopenedAt: null };
    const result = isCashOpen(lastClosure, new Date('2026-01-15T18:00:00.000Z'));
    expect(result.open).toBe(false);
    expect(result.error).toBe('CASH_CLOSED');
  });

  it('true si clôture hier (Douala)', () => {
    // Clôture 13 jan 22:00 UTC = 14 jan 00:00 Douala (jour 14)
    // Maintenant 15 jan 18:00 UTC = 15 jan 19:00 Douala → jour différent (15 vs 14)
    const lastClosure = { closedAt: '2026-01-13T22:00:00.000Z', reopenedAt: null };
    const result = isCashOpen(lastClosure, new Date('2026-01-15T18:00:00.000Z'));
    expect(result.open).toBe(true);
  });

  it('true si clôture rouverte', () => {
    const lastClosure = { closedAt: '2026-01-15T10:00:00.000Z', reopenedAt: '2026-01-15T12:00:00.000Z' };
    const result = isCashOpen(lastClosure, new Date('2026-01-15T18:00:00.000Z'));
    expect(result.open).toBe(true);
  });
});

describe('buildClosureTicketData', () => {
  const preview = {
    periodFrom: null,
    periodTo: '2026-01-15T18:00:00.000Z',
    ticketsCount: 2,
    revenue: 30000,
    byMethod: { cash: 10000, momo: 20000, om: 0, bank: 0, account: 0 } as Record<PaymentMethod, number>,
    depositsByMethod: { cash: 5000, momo: 10000, om: 0, bank: 0, account: 0 } as Record<PaymentMethod, number>,
    depositsTotal: 15000,
    customerDiscounts: 1000,
    extraDiscounts: 500,
    bonusTotal: 600,
    cancelledCount: 1,
    cancelledAmount: 5000,
    topProducts: [],
    tickets: [
      { saleId: 1, number: 'V260115-100000', occurredAt: '2026-01-15T10:00:00.000Z', total: 10000, method: 'cash' as PaymentMethod, customerName: 'Client 1' }
    ],
    floatAmount: 100000,
    cashExpected: 115000,
    cashCounted: 115000,
    variance: 0
  };

  it('construit les données du ticket', () => {
    const ticketData = buildClosureTicketData(preview, 'Z260115-JD-1100', 'Jean Dupont', {
      name: 'Ice & Cask',
      address: 'Douala, Cameroun',
      phone: '+237 6 00 00 00 00'
    });

    expect(ticketData.number).toBe('Z260115-JD-1100');
    expect(ticketData.userName).toBe('Jean Dupont');
    expect(ticketData.shopName).toBe('Ice & Cask');
    expect(ticketData.shopAddress).toBe('Douala, Cameroun');
    expect(ticketData.shopPhone).toBe('+237 6 00 00 00 00');
    expect(ticketData.ticketsCount).toBe(2);
    expect(ticketData.revenue).toBe(30000);
  });
});