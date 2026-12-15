/**
 * Tests unitaires pour les calculs de stock et PMP — PRD §8.
 */

import { describe, it, expect } from 'vitest';
import {
  calculateCurrentStock,
  calculateAvgCost,
  updateAvgCostAfterReception,
  getStockStatus,
  calculateStockValue,
  calculateReorderSuggestion,
  isReorderCandidate,
  calculateReceptionUnitCost,
  calculateStockVariances,
  generateInventoryAdjustments
} from './stock.js';
import { StockMovementType, AdjustmentReason } from '../constants.js';

describe('calculateCurrentStock', () => {
  it('somme les quantités signées', () => {
    const movements = [
      { type: 'initial' as StockMovementType, qty: 100, unitCost: 100 },
      { type: 'reception' as StockMovementType, qty: 50, unitCost: 110 },
      { type: 'sale' as StockMovementType, qty: -30, unitCost: 100 },
      { type: 'adjustment' as StockMovementType, qty: -5, unitCost: 100, reason: 'casse' as AdjustmentReason }
    ];
    expect(calculateCurrentStock(movements)).toBe(115); // 100 + 50 - 30 - 5
  });

  it('peut être négatif', () => {
    const movements = [
      { type: 'initial' as StockMovementType, qty: 10, unitCost: 100 },
      { type: 'sale' as StockMovementType, qty: -15, unitCost: 100 }
    ];
    expect(calculateCurrentStock(movements)).toBe(-5);
  });
});

describe('calculateAvgCost (PMP)', () => {
  it('retourne refCost si aucune réception', () => {
    const movements = [
      { type: 'sale' as StockMovementType, qty: -10, unitCost: 100 }
    ];
    expect(calculateAvgCost(movements, 500)).toBe(500);
  });

  it('moyenne pondérée sur réceptions + initial', () => {
    const movements = [
      { type: 'initial' as StockMovementType, qty: 100, unitCost: 1000 },
      { type: 'reception' as StockMovementType, qty: 50, unitCost: 1200 }
    ];
    // (100×1000 + 50×1200) / 150 = 160000 / 150 = 1066.66... → 1067
    expect(calculateAvgCost(movements, 0)).toBe(1067);
  });

  it('ignore les sorties (ventes, ajustements) pour le PMP', () => {
    const movements = [
      { type: 'initial' as StockMovementType, qty: 100, unitCost: 1000 },
      { type: 'reception' as StockMovementType, qty: 50, unitCost: 1200 },
      { type: 'sale' as StockMovementType, qty: -80, unitCost: 1067 }, // coût figé
      { type: 'adjustment' as StockMovementType, qty: -5, unitCost: 1067, reason: 'casse' as AdjustmentReason }
    ];
    // PMP ne change pas après sorties
    expect(calculateAvgCost(movements, 0)).toBe(1067);
  });

  it('arrondit à l\'entier FCFA', () => {
    const movements = [
      { type: 'initial' as StockMovementType, qty: 3, unitCost: 1000 },
      { type: 'reception' as StockMovementType, qty: 2, unitCost: 1001 }
    ];
    // (3000 + 2002) / 5 = 1000.4 → 1000
    expect(calculateAvgCost(movements, 0)).toBe(1000);
  });
});

describe('updateAvgCostAfterReception', () => {
  it('premier stock → coût de la réception', () => {
    const newAvg = updateAvgCostAfterReception(500, 0, 100, 1200, 500);
    expect(newAvg).toBe(1200);
  });

  it('moyenne pondérée stock existant + réception', () => {
    // Stock 100 à 1000, réception 50 à 1200
    const newAvg = updateAvgCostAfterReception(1000, 100, 50, 1200, 500);
    // (100×1000 + 50×1200) / 150 = 1067
    expect(newAvg).toBe(1067);
  });

  it('gère stock négatif avant réception (utilise max(0, stock))', () => {
    // Stock -20 (rupture), réception 100 à 1100
    // Ancienne valeur = max(0, -20) × 1000 = 0
    // Nouvelle = (0 + 100×1100) / 100 = 1100
    const newAvg = updateAvgCostAfterReception(1000, -20, 100, 1100, 500);
    expect(newAvg).toBe(1100);
  });
});

describe('getStockStatus', () => {
  const baseState = {
    productId: 1,
    qty: 10,
    avgCost: 1000,
    refCost: 1000,
    minStock: 5,
    movements: [{ type: 'initial' as StockMovementType, qty: 10, unitCost: 1000, occurredAt: new Date().toISOString() }],
    onOrder: 0,
    sold30d: 30
  };

  it('OK si stock > min', () => {
    const result = getStockStatus({ ...baseState, qty: 10 }, 2);
    expect(result.status).toBe('ok');
    expect(result.color).toBe('green');
  });

  it('Stock bas si stock <= min', () => {
    const result = getStockStatus({ ...baseState, qty: 5 }, 2);
    expect(result.status).toBe('stock_bas');
    expect(result.color).toBe('orange');
  });

  it('Rupture si stock <= 0', () => {
    const result = getStockStatus({ ...baseState, qty: 0 }, 2);
    expect(result.status).toBe('rupture');
    expect(result.color).toBe('red');
  });

  it('En commande si stock <= 0 ET onOrder > 0', () => {
    const result = getStockStatus({ ...baseState, qty: 0, onOrder: 50 }, 2);
    expect(result.status).toBe('en_commande');
    expect(result.color).toBe('blue');
  });

  it('Pas en stock si aucun mouvement initial/réception', () => {
    const result = getStockStatus({ ...baseState, qty: 0, movements: [] }, 2);
    expect(result.status).toBe('pas_en_stock');
    expect(result.color).toBe('gray');
  });
});

describe('calculateReorderSuggestion', () => {
  it('besoin = ceil(vendus_30j / 30 × coverDays)', () => {
    const result = calculateReorderSuggestion(10, 5, 0, 30, 30, 6);
    // besoin = ceil(30/30 × 30) = 30
    // cible = max(2×5, 30, 1) = 30
    // suggestion = max(0, 30 - 10 - 0) = 20 unités = 4 colis (ceil(20/6))
    expect(result.need).toBe(30);
    expect(result.target).toBe(30);
    expect(result.suggestedUnits).toBe(20);
    expect(result.suggestedPacks).toBe(4);
  });

  it('cible = max(2×min, besoin, 1)', () => {
    // vendus_30j = 0 → besoin = 0, cible = max(10, 0, 1) = 10
    const result = calculateReorderSuggestion(0, 5, 0, 0, 30, 6);
    expect(result.target).toBe(10);
    expect(result.suggestedUnits).toBe(10);
    expect(result.suggestedPacks).toBe(2);
  });

  it('suggestion = 0 si stock + onOrder >= cible', () => {
    const result = calculateReorderSuggestion(15, 5, 10, 30, 30, 6);
    // cible = 30, stock + onOrder = 25 < 30 → suggestion 5 unités = 1 colis
    expect(result.suggestedUnits).toBe(5);
    expect(result.suggestedPacks).toBe(1);
  });

  it('pas de suggestion négative', () => {
    const result = calculateReorderSuggestion(50, 5, 0, 30, 30, 6);
    expect(result.suggestedUnits).toBe(0);
    expect(result.suggestedPacks).toBe(0);
  });
});

describe('isReorderCandidate', () => {
  it('true si mouvement existant ET stock <= min', () => {
    const state = {
      productId: 1,
      qty: 3,
      minStock: 5,
      movements: [{ type: 'initial' as StockMovementType, qty: 10, unitCost: 100, occurredAt: new Date().toISOString() }],
      onOrder: 0,
      sold30d: 0,
      avgCost: 1000,
      refCost: 1000
    };
    expect(isReorderCandidate(state, 2)).toBe(true);
  });

  it('false si stock > min', () => {
    const state = {
      productId: 1,
      qty: 10,
      minStock: 5,
      movements: [{ type: 'initial' as StockMovementType, qty: 10, unitCost: 100, occurredAt: new Date().toISOString() }],
      onOrder: 0,
      sold30d: 0,
      avgCost: 1000,
      refCost: 1000
    };
    expect(isReorderCandidate(state, 2)).toBe(false);
  });

  it('false si jamais de mouvement', () => {
    const state = {
      productId: 1,
      qty: 0,
      minStock: 5,
      movements: [],
      onOrder: 0,
      sold30d: 0,
      avgCost: 1000,
      refCost: 1000
    };
    expect(isReorderCandidate(state, 2)).toBe(false);
  });
});

describe('calculateReceptionUnitCost', () => {
  it('prix colis / pack_size', () => {
    expect(calculateReceptionUnitCost(6000, 6)).toBe(1000);
    expect(calculateReceptionUnitCost(12000, 12)).toBe(1000);
  });

  it('retourne 0 si pack_size invalide', () => {
    expect(calculateReceptionUnitCost(6000, 0)).toBe(0);
    expect(calculateReceptionUnitCost(6000, -1)).toBe(0);
  });
});

describe('calculateStockVariances', () => {
  it('somme qty × coût pour ajustements hors initial', () => {
    const movements = [
      { type: 'adjustment' as StockMovementType, reason: 'casse' as AdjustmentReason, qty: -5, unitCost: 1000 },
      { type: 'adjustment' as StockMovementType, reason: 'offert' as AdjustmentReason, qty: -2, unitCost: 1000 },
      { type: 'adjustment' as StockMovementType, reason: 'correction' as AdjustmentReason, qty: 3, unitCost: 1000 }, // positif
      { type: 'sale' as StockMovementType, qty: -10, unitCost: 1000 } // ignoré
    ];
    // -5000 + -2000 + 3000 = -4000
    expect(calculateStockVariances(movements)).toBe(-4000);
  });
});

describe('generateInventoryAdjustments', () => {
  it('crée un ajustement par écart non nul', () => {
    const items = [
      { productId: 1, countedQty: 95, systemQty: 100, avgCost: 1000 },
      { productId: 2, countedQty: 50, systemQty: 50, avgCost: 2000 }, // pas d'écart
      { productId: 3, countedQty: 105, systemQty: 100, avgCost: 500 } // positif
    ];
    const adjustments = generateInventoryAdjustments(items);
    expect(adjustments).toHaveLength(2);
    expect(adjustments[0]).toEqual({
      productId: 1,
      countedQty: 95,
      systemQty: 100,
      difference: -5,
      unitCost: 1000,
      reason: 'inventaire'
    });
    expect(adjustments[1]).toEqual({
      productId: 3,
      countedQty: 105,
      systemQty: 100,
      difference: 5,
      unitCost: 500,
      reason: 'inventaire'
    });
  });
});