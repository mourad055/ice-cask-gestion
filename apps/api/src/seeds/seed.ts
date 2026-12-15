/**
 * Seed de développement — PRD §15.
 * Crée un admin `admin` / mot de passe affiché + catalogue démo.
 * Utilisé par `npm run db:seed` en développement local.
 */

import { PrismaClient } from '@prisma/client';
import { hashPassword, generateRecoveryCode, hashRecoveryCode } from '../utils/auth.js';
import { DEFAULT_SETTINGS, DEFAULT_EXPENSE_CATEGORIES, DEFAULT_PRODUCT_CATEGORIES } from '@icecask/shared/constants';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting seed...');

  // 1. Vérifier si déjà des utilisateurs
  const existingUsers = await prisma.user.count();
  if (existingUsers > 0) {
    console.log('⚠️  Database already seeded, skipping...');
    return;
  }

  // 2. Créer l'admin par défaut
  const adminPassword = 'Admin123!';
  const adminPasswordHash = await hashPassword(adminPassword);
  const recoveryCode = generateRecoveryCode();
  const recoveryHash = await hashRecoveryCode(recoveryCode);

  const admin = await prisma.user.create({
    data: {
      login: 'admin',
      name: 'Administrateur',
      role: 'admin',
      passwordHash: adminPasswordHash,
      recoveryHash,
      active: true,
      createdAt: new Date(),
      updatedAt: new Date()
    }
  });

  console.log('✅ Admin created:');
  console.log(`   Login: admin`);
  console.log(`   Password: ${adminPassword}`);
  console.log(`   Recovery code: ${recoveryCode} (SAVE THIS!)`);

  // 3. Settings par défaut
  const settingsData = [
    { key: 'shop', value: DEFAULT_SETTINGS.shop },
    { key: 'invoiceNote', value: DEFAULT_SETTINGS.invoiceNote },
    { key: 'ticketNote', value: DEFAULT_SETTINGS.ticketNote },
    { key: 'autoTicket', value: DEFAULT_SETTINGS.autoTicket },
    { key: 'bonusRate', value: DEFAULT_SETTINGS.bonusRate },
    { key: 'defaultMargin', value: DEFAULT_SETTINGS.defaultMargin },
    { key: 'minDefault', value: DEFAULT_SETTINGS.minDefault },
    { key: 'coverDays', value: DEFAULT_SETTINGS.coverDays },
    { key: 'lockMin', value: DEFAULT_SETTINGS.lockMin },
    { key: 'float', value: String(DEFAULT_SETTINGS.float) },
    { key: 'opening', value: DEFAULT_SETTINGS.opening },
    { key: 'methods', value: DEFAULT_SETTINGS.methods }
  ];

  for (const s of settingsData) {
    await prisma.settings.create({ data: s });
  }
  console.log('✅ Default settings created');

  // 4. Catégories de produits
  for (let i = 0; i < DEFAULT_PRODUCT_CATEGORIES.length; i++) {
    await prisma.category.create({
      data: { name: DEFAULT_PRODUCT_CATEGORIES[i]!, sort: i, active: true }
    });
  }
  console.log('✅ Product categories created');

  // 5. Catégories de dépenses
  for (const cat of DEFAULT_EXPENSE_CATEGORIES) {
    await prisma.expenseCategory.create({ data: { ...cat, active: true } });
  }
  console.log('✅ Expense categories created');

  // 6. Catalogue démo (5 produits)
  const categories = await prisma.category.findMany();
  const redWine = categories.find(c => c.name === 'Vin rouge')!;
  const champagne = categories.find(c => c.name === 'Champagne')!;
  const whisky = categories.find(c => c.name === 'Whisky')!;
  const rhum = categories.find(c => c.name === 'Rhum')!;
  const beer = categories.find(c => c.name === 'Bière')!;

  const demoProducts = [
    {
      name: 'Château Margaux 2019',
      categoryId: redWine.id,
      barcode: '3760000000012',
      country: 'FRA',
      unitLabel: 'Btl',
      packSize: 6,
      price: 450000,      // 4 500 FCFA
      pricePack: 2500000, // 25 000 FCFA le carton de 6
      refCost: 280000,
      avgCost: 280000,
      minStock: 6,
      active: true
    },
    {
      name: 'Moët & Chandon Impérial',
      categoryId: champagne.id,
      barcode: '3760000000029',
      country: 'FRA',
      unitLabel: 'Btl',
      packSize: 6,
      price: 650000,
      pricePack: 3600000,
      refCost: 420000,
      avgCost: 420000,
      minStock: 6,
      active: true
    },
    {
      name: 'Glenfiddich 12 ans',
      categoryId: whisky.id,
      barcode: '3760000000036',
      country: 'SCO',
      unitLabel: 'Btl',
      packSize: 6,
      price: 380000,
      pricePack: 2100000,
      refCost: 250000,
      avgCost: 250000,
      minStock: 4,
      active: true
    },
    {
      name: 'Havana Club 7 ans',
      categoryId: rhum.id,
      barcode: '3760000000043',
      country: 'CUB',
      unitLabel: 'Btl',
      packSize: 6,
      price: 220000,
      pricePack: 1200000,
      refCost: 150000,
      avgCost: 150000,
      minStock: 6,
      active: true
    },
    {
      name: '33 Export Bouteille 65cl',
      categoryId: beer.id,
      barcode: '3760000000050',
      country: 'CMR',
      unitLabel: 'Btl',
      packSize: 24,
      price: 6500,
      pricePack: 150000,
      refCost: 4500,
      avgCost: 4500,
      minStock: 48,
      active: true
    }
  ];

  for (const p of demoProducts) {
    const product = await prisma.product.create({
      data: {
        ...p,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    });

    // Stock initial (mouvement 'initial')
    await prisma.stockMovement.create({
      data: {
        productId: product.id,
        type: 'initial',
        qty: p.minStock * 2, // 2x le min stock
        unitCost: p.refCost,
        userId: admin.id,
        deviceId: 'seed',
        clientUuid: crypto.randomUUID(),
        occurredAt: new Date(),
        createdAt: new Date()
      }
    });
  }
  console.log('✅ Demo products created with initial stock');

  // 7. Clients démo
  const demoCustomers = [
    { name: 'Restaurant Le Gourmet', phone: '+237 6 XX XX XX XX', cardCode: 'C000001', discountPct: 10, overdraftLimit: 500000, bonusEnabled: true },
    { name: 'Hôtel La Résidence', phone: '+237 6 XX XX XX XX', cardCode: 'C000002', discountPct: 15, overdraftLimit: 1000000, bonusEnabled: true },
    { name: 'Particulier - Jean Dupont', phone: '+237 6 XX XX XX XX', cardCode: 'C000003', discountPct: 5, overdraftLimit: 50000, bonusEnabled: true }
  ];

  for (const c of demoCustomers) {
    await prisma.customer.create({
      data: {
        ...c,
        createdBy: admin.id,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    });
  }
  console.log('✅ Demo customers created');

  console.log('\n🎉 Seed completed successfully!');
  console.log('\n📋 Summary:');
  console.log('   Admin: admin / Admin123!');
  console.log('   Recovery code:', recoveryCode);
  console.log('   5 demo products with stock');
  console.log('   3 demo customers');
  console.log('   Default categories & expense categories');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });