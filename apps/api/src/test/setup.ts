/**
 * Vitest setup — configuration globale pour les tests API.
 * Crée une base de données de test isolée, nettoie entre les tests.
 */

import { beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';

// Instance Prisma pour les tests
export const testPrisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.TEST_DATABASE_URL || 'mysql://icecask:changeme@localhost:3306/icecask_test?charset=utf8mb4&timezone=UTC'
    }
  },
  log: process.env.DEBUG ? ['query', 'error', 'warn'] : ['error']
});

// Mock du temps pour tests déterministes
const mockDate = new Date('2026-12-14T10:00:00.000Z');
vi.setSystemTime(mockDate);

beforeAll(async () => {
  // S'assurer que la base de test existe et migrations à jour
  try {
    execSync('npx prisma migrate deploy', {
      cwd: '/home/mourad-adlan/cave/apps/api',
      env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL },
      stdio: 'ignore'
    });
  } catch {
    // Si échec, essayer de créer la DB
    try {
      execSync('npx prisma db push --accept-data-loss', {
        cwd: '/home/mourad-adlan/cave/apps/api',
        env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL },
        stdio: 'ignore'
      });
    } catch (e) {
      console.warn('Could not setup test DB:', e);
    }
  }
});

afterAll(async () => {
  await testPrisma.$disconnect();
});

beforeEach(async () => {
  // Nettoyer les tables dans l'ordre des FK (enfants d'abord)
  const tablenames = [
    'AuditLog',
    'CashClosure',
    'Expense',
    'ExpenseCategory',
    'SupplierPayment',
    'POReceptionItem',
    'POReception',
    'PurchaseOrderLine',
    'PurchaseOrder',
    'SaleLine',
    'Sale',
    'CustomerLedger',
    'Customer',
    'StockMovement',
    'Product',
    'Category',
    'Supplier',
    'RefreshToken',
    'User',
    'Settings'
  ];

  for (const table of tablenames) {
    try {
      await testPrisma.$executeRawUnsafe(`DELETE FROM \`${table}\``);
      await testPrisma.$executeRawUnsafe(`ALTER TABLE \`${table}\` AUTO_INCREMENT = 1`);
    } catch {
      // Table might not exist
    }
  }

  // Reset mock date avant chaque test
  vi.setSystemTime(mockDate);
});

afterEach(async () => {
  vi.clearAllMocks();
});

// Helpers de test globaux
export async function createTestUser(overrides: Partial<{
  login: string;
  name: string;
  role: 'admin' | 'gestionnaire' | 'stock' | 'comptable' | 'vendeur';
  password: string;
  active: boolean;
}> = {}) {
  const { hashPassword } = await import('../utils/auth.js');
  const passwordHash = await hashPassword(overrides.password || 'password123');

  return testPrisma.user.create({
    data: {
      login: overrides.login || `user_${Date.now()}`,
      name: overrides.name || 'Test User',
      role: overrides.role || 'vendeur',
      passwordHash,
      active: overrides.active ?? true,
      createdAt: new Date(),
      updatedAt: new Date()
    }
  });
}

export async function createTestProduct(overrides: Partial<{
  name: string;
  categoryId: number;
  price: number;
  avgCost: number;
  packSize: number;
  active: boolean;
}> = {}) {
  // S'assurer qu'une catégorie existe
  let categoryId: number = overrides.categoryId ?? 0;
  if (!categoryId) {
    const cat = await testPrisma.category.create({
      data: { name: 'Test Category', sort: 0, active: true }
    });
    categoryId = Number(cat.id);
  }

  return testPrisma.product.create({
    data: {
      name: overrides.name || `Product ${Date.now()}`,
      categoryId,
      price: overrides.price || 0,
      avgCost: overrides.avgCost || 0,
      refCost: overrides.avgCost || 0,
      packSize: overrides.packSize || 1,
      unitLabel: 'Btl',
      active: overrides.active ?? true,
      createdAt: new Date(),
      updatedAt: new Date()
    }
  });
}

export async function createTestCustomer(overrides: Partial<{
  name: string;
  cardCode: string;
  discountPct: number;
  overdraftLimit: number;
  bonusEnabled: boolean;
}> = {}) {
  const admin = await testPrisma.user.findFirst({ where: { role: 'admin' } });
  if (!admin) throw new Error('No admin user for customer creation');

  return testPrisma.customer.create({
    data: {
      name: overrides.name || `Customer ${Date.now()}`,
      cardCode: overrides.cardCode || `C${String(Date.now()).slice(-6)}`,
      discountPct: overrides.discountPct || 0,
      overdraftLimit: overrides.overdraftLimit || 0,
      bonusEnabled: overrides.bonusEnabled ?? true,
      createdBy: admin.id,
      createdAt: new Date(),
      updatedAt: new Date()
    }
  });
}

export function generateClientUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

// Augmenter Vitest avec nos helpers
declare module 'vitest' {
  export interface Vi {
    testPrisma: typeof testPrisma;
  }
}

(globalThis as any).vi = { testPrisma };