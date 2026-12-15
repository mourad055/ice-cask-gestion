import { Router } from 'express';
import { prisma } from '../prisma/client.js';
import { requirePermission } from '../middleware/auth.js';
import { validateBody, validateQuery, validateParams } from '../middleware/validation.js';
import { BusinessError, asyncHandler } from '../middleware/errorHandler.js';
import {
  createProductSchema,
  updateProductSchema,
  productQuerySchema,
  productIdSchema,
  stockAdjustmentSchema,
  importProductsSchema,
} from '@icecask/shared/schemas';
import { writeAuditLog } from '../prisma/client.js';

const router = Router();

// All routes require authentication
router.use(requirePermission('products'));

/**
 * GET /api/products
 * List products with search, filters, pagination
 */
router.get(
  '/',
  validateQuery(productQuerySchema),
  asyncHandler(async (req, res) => {
    const {
      q,
      categoryId,
      supplierId,
      active,
      lowStock,
      page = 1,
      limit = 50,
      sort = 'name',
      order = 'asc',
    } = req.query;

    const where: Record<string, unknown> = {};

    if (q) {
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { barcode: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (categoryId) where.categoryId = Number(categoryId);
    if (supplierId) where.supplierId = Number(supplierId);
    if (active !== undefined) where.active = active === 'true';

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          category: { select: { id: true, name: true } },
          supplier: { select: { id: true, name: true } },
        },
        orderBy: { [sort as string]: order },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.product.count({ where }),
    ]);

    // Enrich with current stock and stock status
    const productIds = products.map((p) => p.id);
    const stockMovements = await prisma.stockMovement.findMany({
      where: { productId: { in: productIds } },
      select: { productId: true, type: true, qty: true, unitCost: true },
    });

    const stockByProduct = new Map<bigint, { stock: number; avgCost: bigint }>();
    for (const mv of stockMovements) {
      const pid = mv.productId;
      const existing = stockByProduct.get(pid) || { stock: 0, avgCost: 0n };
      const qty = Number(mv.qty);
      const cost = mv.unitCost;

      if (mv.type === 'initial' || mv.type === 'reception') {
        existing.stock += qty;
        if (cost > 0) {
          const newTotalCost = existing.avgCost * BigInt(existing.stock - qty) + cost * BigInt(qty);
          existing.avgCost = existing.stock > 0 ? newTotalCost / BigInt(existing.stock) : 0n;
        }
      } else if (mv.type === 'sale' || mv.type === 'adjustment') {
        existing.stock -= qty;
      } else if (mv.type === 'sale_cancel') {
        existing.stock += qty;
      }
      stockByProduct.set(pid, existing);
    }

    const enriched = products.map((p) => {
      const stockInfo = stockByProduct.get(p.id) || { stock: 0, avgCost: 0n };
      const minStock = p.minStock ?? 0;
      return {
        ...p,
        id: p.id.toString(),
        categoryId: p.categoryId.toString(),
        supplierId: p.supplierId?.toString() ?? null,
        price: p.price.toString(),
        pricePack: p.pricePack?.toString() ?? null,
        refCost: p.refCost.toString(),
        avgCost: stockInfo.avgCost.toString(),
        currentStock: stockInfo.stock,
        stockStatus: stockInfo.stock <= minStock ? 'low' : stockInfo.stock === 0 ? 'out' : 'ok',
      };
    });

    if (lowStock === 'true') {
      const filtered = enriched.filter((p) => p.stockStatus === 'low' || p.stockStatus === 'out');
      return res.json({
        data: filtered,
        meta: { total: filtered.length, page: 1, limit: filtered.length, totalPages: 1 },
      });
    }

    res.json({
      data: enriched,
      meta: { total, page: Number(page), limit: Number(limit), totalPages: Math.ceil(total / Number(limit)) },
    });
  })
);

/**
 * GET /api/products/:id
 * Get single product with stock movements
 */
router.get(
  '/:id',
  validateParams(productIdSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const product = await prisma.product.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, name: true } },
        supplier: { select: { id: true, name: true } },
      },
    });

    if (!product) throw BusinessError.notFound('Produit');

    // Get recent stock movements
    const movements = await prisma.stockMovement.findMany({
      where: { productId: product.id },
      include: { user: { select: { id: true, name: true, login: true } } },
      orderBy: { occurredAt: 'desc' },
      take: 50,
    });

    // Calculate current stock and avg cost
    const allMovements = await prisma.stockMovement.findMany({
      where: { productId: product.id },
      orderBy: { occurredAt: 'asc' },
    });

    let stock = 0;
    let avgCost = 0n;
    for (const mv of allMovements) {
      const qty = Number(mv.qty);
      const cost = mv.unitCost;
      if (mv.type === 'initial' || mv.type === 'reception') {
        stock += qty;
        if (cost > 0) {
          const newTotalCost = avgCost * BigInt(stock - qty) + cost * BigInt(qty);
          avgCost = stock > 0 ? newTotalCost / BigInt(stock) : 0n;
        }
      } else if (mv.type === 'sale' || mv.type === 'adjustment') {
        stock -= qty;
      } else if (mv.type === 'sale_cancel') {
        stock += qty;
      }
    }

    res.json({
      ...product,
      id: product.id.toString(),
      categoryId: product.categoryId.toString(),
      supplierId: product.supplierId?.toString() ?? null,
      price: product.price.toString(),
      pricePack: product.pricePack?.toString() ?? null,
      refCost: product.refCost.toString(),
      avgCost: avgCost.toString(),
      currentStock: stock,
      minStock: product.minStock ?? 0,
      movements: movements.map((m) => ({
        ...m,
        id: m.id.toString(),
        productId: m.productId.toString(),
        userId: m.userId.toString(),
        unitCost: m.unitCost.toString(),
        qty: Number(m.qty),
      })),
    });
  })
);

/**
 * POST /api/products
 * Create new product
 */
router.post(
  '/',
  requirePermission('products'),
  validateBody(createProductSchema),
  asyncHandler(async (req, res) => {
    const { categoryId, supplierId, barcode, ...data } = req.body;

    // Check unique constraints
    if (barcode) {
      const existing = await prisma.product.findUnique({ where: { barcode } });
      if (existing) throw BusinessError.conflict('Ce code-barres est déjà utilisé');
    }

    const category = await prisma.category.findUnique({ where: { id: BigInt(categoryId) } });
    if (!category) throw BusinessError.notFound('Catégorie');

    let supplier = null;
    if (supplierId) {
      supplier = await prisma.supplier.findUnique({ where: { id: BigInt(supplierId) } });
      if (!supplier) throw BusinessError.notFound('Fournisseur');
    }

    const product = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          ...data,
          categoryId: BigInt(categoryId),
          supplierId: supplierId ? BigInt(supplierId) : null,
          barcode: barcode || null,
          price: BigInt(data.price),
          pricePack: data.pricePack ? BigInt(data.pricePack) : null,
          refCost: BigInt(data.refCost || 0),
        },
        include: {
          category: { select: { id: true, name: true } },
          supplier: { select: { id: true, name: true } },
        },
      });

      // Create initial stock movement if refCost > 0 or initial stock provided
      const initialQty = data.initialStock ?? 0;
      if (initialQty > 0) {
        await tx.stockMovement.create({
          data: {
            productId: created.id,
            type: 'initial',
            qty: initialQty,
            unitCost: BigInt(data.refCost || 0),
            userId: req.user!.id,
            deviceId: req.deviceId,
            clientUuid: req.body.clientUuid,
            occurredAt: new Date(),
          },
        });

        // Update product avgCost
        await tx.product.update({
          where: { id: created.id },
          data: { avgCost: BigInt(data.refCost || 0) },
        });
      }

      return created;
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'create',
      entity: 'Product',
      entityId: Number(product.id),
      message: `Créé produit "${product.name}"`,
      changes: [
        { field: 'name', label: 'Nom', before: null, after: product.name },
        { field: 'price', label: 'Prix vente', before: null, after: product.price.toString() },
        { field: 'refCost', label: 'Coût référence', before: null, after: product.refCost.toString() },
      ],
    });

    res.status(201).json({
      ...product,
      id: product.id.toString(),
      categoryId: product.categoryId.toString(),
      supplierId: product.supplierId?.toString() ?? null,
      price: product.price.toString(),
      pricePack: product.pricePack?.toString() ?? null,
      refCost: product.refCost.toString(),
    });
  })
);

/**
 * PATCH /api/products/:id
 * Update product
 */
router.patch(
  '/:id',
  requirePermission('products'),
  validateParams(productIdSchema),
  validateBody(updateProductSchema),
  asyncHandler(async (req, res) => {
    const productId = BigInt(req.params.id!);
    const { categoryId, supplierId, barcode, ...data } = req.body;

    const existing = await prisma.product.findUnique({ where: { id: productId } });
    if (!existing) throw BusinessError.notFound('Produit');

    // Check unique barcode
    if (barcode && barcode !== existing.barcode) {
      const conflict = await prisma.product.findUnique({ where: { barcode } });
      if (conflict) throw BusinessError.conflict('Ce code-barres est déjà utilisé');
    }

    if (categoryId) {
      const cat = await prisma.category.findUnique({ where: { id: BigInt(categoryId) } });
      if (!cat) throw BusinessError.notFound('Catégorie');
    }

    if (supplierId) {
      const sup = await prisma.supplier.findUnique({ where: { id: BigInt(supplierId) } });
      if (!sup) throw BusinessError.notFound('Fournisseur');
    }

    const before = { ...existing };
    const updated = await prisma.product.update({
      where: { id: productId },
      data: {
        ...data,
        categoryId: categoryId ? BigInt(categoryId) : undefined,
        supplierId: supplierId ? BigInt(supplierId) : data.supplierId === null ? null : undefined,
        barcode: barcode ?? undefined,
        price: data.price ? BigInt(data.price) : undefined,
        pricePack: data.pricePack ? BigInt(data.pricePack) : data.pricePack === null ? null : undefined,
        refCost: data.refCost ? BigInt(data.refCost) : undefined,
      },
      include: {
        category: { select: { id: true, name: true } },
        supplier: { select: { id: true, name: true } },
      },
    });

    const changes = [];
    if (before.name !== updated.name) changes.push({ field: 'name', label: 'Nom', before: before.name, after: updated.name });
    if (before.price !== updated.price) changes.push({ field: 'price', label: 'Prix vente', before: before.price.toString(), after: updated.price.toString() });
    if (before.refCost !== updated.refCost) changes.push({ field: 'refCost', label: 'Coût référence', before: before.refCost.toString(), after: updated.refCost.toString() });
    if (before.categoryId !== updated.categoryId) changes.push({ field: 'categoryId', label: 'Catégorie', before: before.categoryId.toString(), after: updated.categoryId.toString() });
    if (before.supplierId !== updated.supplierId) changes.push({ field: 'supplierId', label: 'Fournisseur', before: before.supplierId?.toString() ?? null, after: updated.supplierId?.toString() ?? null });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'update',
      entity: 'Product',
      entityId: Number(productId),
      message: `Modifié produit "${updated.name}"`,
      changes,
    });

    res.json({
      ...updated,
      id: updated.id.toString(),
      categoryId: updated.categoryId.toString(),
      supplierId: updated.supplierId?.toString() ?? null,
      price: updated.price.toString(),
      pricePack: updated.pricePack?.toString() ?? null,
      refCost: updated.refCost.toString(),
    });
  })
);

/**
 * DELETE /api/products/:id
 * Archive product (soft delete)
 */
router.delete(
  '/:id',
  requirePermission('products'),
  validateParams(productIdSchema),
  asyncHandler(async (req, res) => {
    const productId = BigInt(req.params.id!);

    const existing = await prisma.product.findUnique({ where: { id: productId } });
    if (!existing) throw BusinessError.notFound('Produit');

    // Check if product has sales or purchase orders
    const [salesCount, poCount] = await Promise.all([
      prisma.saleLine.count({ where: { productId } }),
      prisma.purchaseOrderLine.count({ where: { productId } }),
    ]);

    if (salesCount > 0 || poCount > 0) {
      // Soft delete - just deactivate
      await prisma.product.update({
        where: { id: productId },
        data: { active: false },
      });
    } else {
      // Hard delete if no dependencies
      await prisma.product.delete({ where: { id: productId } });
    }

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'delete',
      entity: 'Product',
      entityId: Number(productId),
      message: `Archivé produit "${existing.name}"`,
      changes: [{ field: 'active', label: 'Actif', before: true, after: false }],
    });

    res.json({ success: true });
  })
);

/**
 * POST /api/products/:id/adjust
 * Stock adjustment with reason
 */
router.post(
  '/:id/adjust',
  requirePermission('inventory'),
  validateParams(productIdSchema),
  validateBody(stockAdjustmentSchema),
  asyncHandler(async (req, res) => {
    const productId = BigInt(req.params.id!);
    const { qty, reason, note, clientUuid } = req.body;

    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw BusinessError.notFound('Produit');

    // Calculate current stock to warn if negative
    const movements = await prisma.stockMovement.findMany({
      where: { productId },
      select: { type: true, qty: true },
    });

    let currentStock = 0;
    for (const mv of movements) {
      const q = Number(mv.qty);
      if (mv.type === 'initial' || mv.type === 'reception' || mv.type === 'sale_cancel') {
        currentStock += q;
      } else {
        currentStock -= q;
      }
    }

    const newStock = currentStock + qty;
    if (newStock < 0) {
      // Warning only, not blocking per MVP rules
      console.warn(`⚠️ Stock adjustment would result in negative stock: ${newStock} for product ${product.name}`);
    }

    const movement = await prisma.stockMovement.create({
      data: {
        productId,
        type: 'adjustment',
        reason,
        qty: Math.abs(qty), // Always positive, type indicates direction
        unitCost: product.avgCost,
        userId: req.user!.id,
        deviceId: req.deviceId,
        clientUuid,
        note: note || `Ajustement: ${reason}`,
        occurredAt: new Date(),
      },
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'update',
      entity: 'Product',
      entityId: Number(productId),
      message: `Ajustement stock "${product.name}": ${qty > 0 ? '+' : ''}${qty} (${reason})`,
      changes: [
        { field: 'qty', label: 'Quantité', before: currentStock, after: newStock },
        { field: 'reason', label: 'Motif', before: null, after: reason },
      ],
    });

    res.json({
      ...movement,
      id: movement.id.toString(),
      productId: movement.productId.toString(),
      userId: movement.userId.toString(),
      unitCost: movement.unitCost.toString(),
      qty: Number(movement.qty),
    });
  })
);

/**
 * POST /api/products/import
 * Import products from seed JSON
 */
router.post(
  '/import',
  requirePermission('products'),
  validateBody(importProductsSchema),
  asyncHandler(async (req, res) => {
    const { products, clearExisting } = req.body;

    if (clearExisting) {
      await prisma.product.deleteMany({});
      await prisma.stockMovement.deleteMany({});
      await prisma.category.deleteMany({});
      await prisma.supplier.deleteMany({});
    }

    // Collect unique categories and suppliers
    const categories = new Map<string, string>(); // name -> id
    const suppliers = new Map<string, string>(); // name -> id

    for (const p of products) {
      if (p.category && !categories.has(p.category)) {
        const cat = await prisma.category.upsert({
          where: { name: p.category },
          update: {},
          create: { name: p.category },
        });
        categories.set(p.category, cat.id.toString());
      }
      if (p.supplier && !suppliers.has(p.supplier)) {
        const sup = await prisma.supplier.upsert({
          where: { name: p.supplier },
          update: {},
          create: { name: p.supplier, phone: '', note: '' },
        });
        suppliers.set(p.supplier, sup.id.toString());
      }
    }

    // Create products
    const results = { created: 0, updated: 0, errors: [] as string[] };

    for (const p of products) {
      try {
        const existing = p.barcode ? await prisma.product.findUnique({ where: { barcode: p.barcode } }) : null;

        if (existing) {
          await prisma.product.update({
            where: { id: existing.id },
            data: {
              name: p.name,
              categoryId: BigInt(categories.get(p.category)!),
              supplierId: p.supplier ? BigInt(suppliers.get(p.supplier)!) : null,
              country: p.country || null,
              unitLabel: p.unit || 'Btl',
              packSize: p.pack || 1,
              price: BigInt(p.price || 0),
              pricePack: p.price_pack ? BigInt(p.price_pack) : null,
              refCost: BigInt(p.ref_cost || 0),
              note: p.note || null,
              active: true,
            },
          });

          // Add initial stock movement if ref_cost > 0
          if (p.ref_cost && p.ref_cost > 0) {
            await prisma.stockMovement.create({
              data: {
                productId: existing.id,
                type: 'initial',
                qty: p.initialStock || 1,
                unitCost: BigInt(p.ref_cost),
                userId: req.user!.id,
                deviceId: req.deviceId,
                occurredAt: new Date(),
              },
            });
            await prisma.product.update({
              where: { id: existing.id },
              data: { avgCost: BigInt(p.ref_cost) },
            });
          }
          results.updated++;
        } else {
          const created = await prisma.product.create({
            data: {
              name: p.name,
              categoryId: BigInt(categories.get(p.category)!),
              supplierId: p.supplier ? BigInt(suppliers.get(p.supplier)!) : null,
              barcode: p.barcode || null,
              country: p.country || null,
              unitLabel: p.unit || 'Btl',
              packSize: p.pack || 1,
              price: BigInt(p.price || 0),
              pricePack: p.price_pack ? BigInt(p.price_pack) : null,
              refCost: BigInt(p.ref_cost || 0),
              avgCost: BigInt(p.ref_cost || 0),
              note: p.note || null,
              active: true,
            },
          });

          // Initial stock movement
          if (p.ref_cost && p.ref_cost > 0) {
            await prisma.stockMovement.create({
              data: {
                productId: created.id,
                type: 'initial',
                qty: p.initialStock || 1,
                unitCost: BigInt(p.ref_cost),
                userId: req.user!.id,
                deviceId: req.deviceId,
                occurredAt: new Date(),
              },
            });
          }
          results.created++;
        }
      } catch (e) {
        results.errors.push(`${p.name}: ${e instanceof Error ? e.message : 'Erreur inconnue'}`);
      }
    }

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'create',
      entity: 'Product',
      entityId: null,
      message: `Import produits: ${results.created} créés, ${results.updated} mis à jour`,
      changes: [
        { field: 'created', label: 'Créés', before: 0, after: results.created },
        { field: 'updated', label: 'Mis à jour', before: 0, after: results.updated },
      ],
    });

    res.json(results);
  })
);

export default router;