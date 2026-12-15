/**
 * Tests unitaires pour les calculs de vente — PRD §8.
 * Couverture 100% des fonctions pures exigée.
 */

import { describe, it, expect } from 'vitest';
import {
  calculateSaleTotals,
  verifySaleTotal,
  calculateBonus,
  canPayOnAccount,
  calculateLineMargin,
  calculateSaleMargin
} from './sale.js';
import { PaymentMethod } from '../constants.js';

describe('calculateSaleTotals', () => {
  const baseLines = [
    { productId: 1, nameSnapshot: 'Produit A', soldAs: 'unit' as const, unitsPer: 1, qty: 2, unitPrice: 1000, unitCost: 0 },
    { productId: 2, nameSnapshot: 'Produit B', soldAs: 'pack' as const, unitsPer: 6, qty: 1, unitPrice: 5000, unitCost: 0 }
  ];

  it('calcule le subtotal correctement (qty × unit_price × units_per)', () => {
    const result = calculateSaleTotals(baseLines, 0, 0, 0, false, 'cash', 0);
    // 2 × 1000 × 1 + 1 × 5000 × 6 = 2000 + 30000 = 32000
    expect(result.subtotal).toBe(32000);
  });

  it('applique la remise client (arrondi)', () => {
    const result = calculateSaleTotals(baseLines, 10, 0, 0, false, 'cash', 0);
    // 10% de 32000 = 3200
    expect(result.customerDiscount).toBe(3200);
    expect(result.total).toBe(28800);
  });

  it('borne la remise exceptionnelle entre 0 et subtotal - remise_client', () => {
    // Remise exceptionnelle trop grande
    let result = calculateSaleTotals(baseLines, 0, 50000, 0, false, 'cash', 0);
    expect(result.extraDiscount).toBe(32000); // plafonné au subtotal
    expect(result.total).toBe(0);

    // Remise exceptionnelle négative
    result = calculateSaleTotals(baseLines, 0, -1000, 0, false, 'cash', 0);
    expect(result.extraDiscount).toBe(0);
  });

  it('calcule le bonus fidélité (floor)', () => {
    // Total 28800, bonusRate 2% = 576
    const result = calculateSaleTotals(baseLines, 10, 0, 2, true, 'cash', 0);
    expect(result.bonus).toBe(576);
  });

  it('ne donne pas de bonus si désactivé ou taux 0', () => {
    let result = calculateSaleTotals(baseLines, 0, 0, 2, false, 'cash', 0);
    expect(result.bonus).toBe(0);

    result = calculateSaleTotals(baseLines, 0, 0, 0, true, 'cash', 0);
    expect(result.bonus).toBe(0);
  });

  it('calcule la monnaie en espèces', () => {
    const result = calculateSaleTotals(baseLines, 0, 0, 0, false, 'cash', 40000);
    expect(result.changeGiven).toBe(8000); // 40000 - 32000
  });

  it('signale erreur si montant reçu < total en espèces', () => {
    const result = calculateSaleTotals(baseLines, 0, 0, 0, false, 'cash', 20000);
    expect(result.errors).toContain('Montant reçu (20000) < total (32000)');
  });

  it('ne calcule pas de monnaie pour les autres moyens', () => {
    const methods: PaymentMethod[] = ['momo', 'om', 'bank', 'account'];
    for (const method of methods) {
      const result = calculateSaleTotals(baseLines, 0, 0, 0, false, method, 50000);
      expect(result.changeGiven).toBe(0);
      expect(result.errors).toHaveLength(0);
    }
  });

  it('remise client + exceptionnelle combinées', () => {
    // Subtotal 32000, remise client 10% = 3200, remise exc 5000
    // Max extra = 32000 - 3200 = 28800, donc 5000 OK
    const result = calculateSaleTotals(baseLines, 10, 5000, 0, false, 'cash', 0);
    expect(result.customerDiscount).toBe(3200);
    expect(result.extraDiscount).toBe(5000);
    expect(result.total).toBe(23800); // 32000 - 3200 - 5000
  });
});

describe('verifySaleTotal', () => {
  it('accepte les totaux identiques', () => {
    const result = verifySaleTotal(10000, 10000);
    expect(result.valid).toBe(true);
  });

  it('rejette les totaux différents', () => {
    const result = verifySaleTotal(10000, 10001);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('TOTAL_MISMATCH');
  });

  it('accepte avec tolérance', () => {
    const result = verifySaleTotal(10000, 10002, 5);
    expect(result.valid).toBe(true);
  });
});

describe('calculateBonus', () => {
  it('calcule floor(total × rate / 100)', () => {
    expect(calculateBonus(10000, 2, true)).toBe(200);
    expect(calculateBonus(10001, 2, true)).toBe(200); // floor
    expect(calculateBonus(10050, 2, true)).toBe(201);
  });

  it('retourne 0 si désactivé', () => {
    expect(calculateBonus(10000, 2, false)).toBe(0);
  });

  it('retourne 0 si taux 0', () => {
    expect(calculateBonus(10000, 0, true)).toBe(0);
  });
});

describe('canPayOnAccount', () => {
  it('autorise si solde - total >= -overdraft', () => {
    const result = canPayOnAccount(5000, 10000, 10000); // -5000 >= -10000
    expect(result.allowed).toBe(true);
    expect(result.newBalance).toBe(-5000);
  });

  it('refuse si solde - total < -overdraft', () => {
    const result = canPayOnAccount(5000, 20000, 10000); // -15000 < -10000
    expect(result.allowed).toBe(false);
    expect(result.newBalance).toBe(-15000);
    expect(result.error).toContain('INSUFFICIENT_CREDIT');
  });

  it('autorise exactement à la limite', () => {
    const result = canPayOnAccount(5000, 15000, 10000); // -10000 >= -10000
    expect(result.allowed).toBe(true);
  });
});

describe('calculateLineMargin / calculateSaleMargin', () => {
  it('calcule marge ligne = (prix - coût) × qty × unitsPer', () => {
    expect(calculateLineMargin(1000, 600, 2, 1)).toBe(800); // (1000-600) × 2
    expect(calculateLineMargin(5000, 3000, 1, 6)).toBe(12000); // (5000-3000) × 6
  });

  it('somme les marges de vente', () => {
    const lines = [
      { unitPrice: 1000, unitCost: 600, qty: 2, unitsPer: 1 },
      { unitPrice: 5000, unitCost: 3000, qty: 1, unitsPer: 6 }
    ];
    expect(calculateSaleMargin(lines)).toBe(12800); // 800 + 12000
  });
});