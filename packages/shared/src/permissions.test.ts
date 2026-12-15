/**
 * Tests pour la matrice de permissions — PRD §6.
 * Vérifie que chaque rôle a les bonnes permissions.
 */

import { describe, it, expect } from 'vitest';
import { hasPermission, PERMISSION_MATRIX, ROLE_VIEWS, ROLES, PERMISSION_KEYS, Role, PermissionKey } from './constants.js';
import { requirePermission, canSeeCosts, canSeeAllSales, filterCostFields, filterCostFieldsArray } from './permissions.js';

describe('PERMISSION_MATRIX', () => {
  it('contient toutes les permissions définies', () => {
    expect(Object.keys(PERMISSION_MATRIX).sort()).toEqual(PERMISSION_KEYS.slice().sort());
  });

  it('chaque permission a au moins un rôle', () => {
    for (const permission of PERMISSION_KEYS) {
      expect(PERMISSION_MATRIX[permission].length).toBeGreaterThan(0);
    }
  });

  it('admin a toutes les permissions', () => {
    for (const permission of PERMISSION_KEYS) {
      expect(PERMISSION_MATRIX[permission]).toContain('admin');
    }
  });
});

describe('hasPermission', () => {
  const testCases: Array<[Role, PermissionKey, boolean]> = [
    // Admin
    ['admin', 'sell', true],
    ['admin', 'products', true],
    ['admin', 'logs', true],
    ['admin', 'users', true],

    // Gestionnaire
    ['gestionnaire', 'sell', true],
    ['gestionnaire', 'allSales', true],
    ['gestionnaire', 'cancelSale', true],
    ['gestionnaire', 'priceEdit', true],
    ['gestionnaire', 'products', false],
    ['gestionnaire', 'inventory', false],
    ['gestionnaire', 'receive', false],
    ['gestionnaire', 'seeCosts', true],

    // Stock
    ['stock', 'sell', false],
    ['stock', 'products', true],
    ['stock', 'inventory', true],
    ['stock', 'receive', true],
    ['stock', 'orders', true],
    ['stock', 'seeCosts', true],
    ['stock', 'expenses', false],

    // Comptable
    ['comptable', 'allSales', true],
    ['comptable', 'seeCosts', true],
    ['comptable', 'expValidate', true],
    ['comptable', 'closuresAll', true],
    ['comptable', 'sell', false],
    ['comptable', 'products', false],

    // Vendeur
    ['vendeur', 'sell', true],
    ['vendeur', 'deposit', true],
    ['vendeur', 'allSales', false],
    ['vendeur', 'cancelSale', false],
    ['vendeur', 'products', false],
    ['vendeur', 'expenses', false]
  ];

  for (const [role, permission, expected] of testCases) {
    it(`${role} ${expected ? 'a' : 'n\'a pas'} la permission ${permission}`, () => {
      expect(hasPermission(role, permission)).toBe(expected);
    });
  }
});

describe('ROLE_VIEWS', () => {
  it('admin voit tous les écrans', () => {
    expect(ROLE_VIEWS.admin).toHaveLength(11);
  });

  it('vendeur voit 4 écrans', () => {
    expect(ROLE_VIEWS.vendeur).toEqual(['vendre', 'ventes', 'clients', 'clotures']);
  });

  it('stock voit 2 écrans', () => {
    expect(ROLE_VIEWS.stock).toEqual(['stock', 'achats']);
  });

  it('comptable voit 6 écrans', () => {
    expect(ROLE_VIEWS.comptable).toHaveLength(6);
  });

  it('gestionnaire voit 8 écrans', () => {
    expect(ROLE_VIEWS.gestionnaire).toHaveLength(8);
  });
});

describe('canSeeCosts / canSeeAllSales', () => {
  const mockUser = (role: Role) => ({ id: 1, login: 'test', name: 'Test', role, deviceId: 'dev' });

  it('seeCosts: admin, gestionnaire, comptable, stock = true', () => {
    expect(canSeeCosts(mockUser('admin'))).toBe(true);
    expect(canSeeCosts(mockUser('gestionnaire'))).toBe(true);
    expect(canSeeCosts(mockUser('comptable'))).toBe(true);
    expect(canSeeCosts(mockUser('stock'))).toBe(true);
  });

  it('seeCosts: vendeur = false', () => {
    expect(canSeeCosts(mockUser('vendeur'))).toBe(false);
  });

  it('seeCosts: undefined user = false', () => {
    expect(canSeeCosts(undefined)).toBe(false);
  });

  it('seeAllSales: admin, gestionnaire, comptable = true', () => {
    expect(canSeeAllSales(mockUser('admin'))).toBe(true);
    expect(canSeeAllSales(mockUser('gestionnaire'))).toBe(true);
    expect(canSeeAllSales(mockUser('comptable'))).toBe(true);
  });

  it('seeAllSales: stock, vendeur = false', () => {
    expect(canSeeAllSales(mockUser('stock'))).toBe(false);
    expect(canSeeAllSales(mockUser('vendeur'))).toBe(false);
  });
});

describe('filterCostFields', () => {
  const objWithCosts = {
    id: 1,
    name: 'Produit',
    price: 1000,
    unit_cost: 600,
    avg_cost: 650,
    ref_cost: 700,
    margin: 300,
    cost: 600,
    other: 'value'
  };

  it('garde tous les champs si seeCosts = true', () => {
    const user = { id: 1, login: 'admin', name: 'Admin', role: 'admin' as Role };
    const result = filterCostFields(objWithCosts, user);
    expect(result).toEqual(objWithCosts);
  });

  it('filtre les champs de coût si seeCosts = false', () => {
    const user = { id: 1, login: 'vendeur', name: 'Vendeur', role: 'vendeur' as Role };
    const result = filterCostFields(objWithCosts, user);
    expect(result).not.toHaveProperty('unit_cost');
    expect(result).not.toHaveProperty('avg_cost');
    expect(result).not.toHaveProperty('ref_cost');
    expect(result).not.toHaveProperty('margin');
    expect(result).not.toHaveProperty('cost');
    expect(result).toHaveProperty('id');
    expect(result).toHaveProperty('name');
    expect(result).toHaveProperty('price');
    expect(result).toHaveProperty('other');
  });

  it('filtre undefined user', () => {
    const result = filterCostFields(objWithCosts, undefined);
    expect(result).not.toHaveProperty('unit_cost');
  });
});

describe('filterCostFieldsArray', () => {
  it('filtre chaque objet du tableau', () => {
    const arr = [
      { id: 1, unit_cost: 100, name: 'A' },
      { id: 2, unit_cost: 200, name: 'B' }
    ];
    const user = { id: 1, login: 'vendeur', name: 'Vendeur', role: 'vendeur' as Role };
    const result = filterCostFieldsArray(arr, user);
    expect(result[0]).not.toHaveProperty('unit_cost');
    expect(result[1]).not.toHaveProperty('unit_cost');
    expect(result[0]).toHaveProperty('name');
  });
});

// Note: requirePermission est un middleware Express, testé dans les tests d'API (Supertest)