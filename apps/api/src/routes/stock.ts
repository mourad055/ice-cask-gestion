import { Router } from 'express';
import { prisma } from '../prisma/client.js';
import { requirePermission } from '../middleware/auth.js';
import { validateBody, validateQuery, validateParams } from '../middleware/validation.js';
import { BusinessError, asyncHandler } from '../middleware/errorHandler.js';
import {
  inventorySchema,
  stockMovementQuerySchema,
  productIdSchema,
} from '@icecask/shared/schemas';
import { getSimpleStockStatus, StockStatusResult } from '@icecask/shared/calculations/stock.js';
import { writeAuditLog } from '../prisma/client.js';
import { summarizeMovements } from '../utils/stock.js';

const router = Router();

router.use(requirePermission('inventory'));

/**
 * GET /api/stock/movements
 * List stock movements with filters
 */
router.get(
  '/movements',
  validateQuery(stockMovementQuerySchema),
  asyncHandler(async (req, res) => {
    const {
      productId,
      type,
      reason,
      userId,
      dateFrom,
      dateTo,
      page = 1,
      limit = 100,
      sort = 'occurredAt',
      order = 'desc',
    } = req.query;

    const where: Record<string, unknown> = {};
    if (productId) where.productId = BigInt(productId as string);
    if (type) where.type = type;
    if (reason) where.reason = reason;
    if (userId) where.userId = BigInt(userId as string);
    if (dateFrom || dateTo) {
      (where.occurredAt as { gte?: Date; lte?: Date }) = {};
      if (dateFrom) (where.occurredAt as { gte?: Date; lte?: Date }).gte = new Date(dateFrom as string);
      if (dateTo) (where.occurredAt as { gte?: Date; lte?: Date }).lte = new Date(dateTo as string);
    }

    const [movements, total] = await Promise.all([
      prisma.stockMovement.findMany({
        where,
        include: {
          product: { select: { id: true, name: true, barcode: true, unitLabel: true } },
          user: { select: { id: true, name: true, login: true } },
        },
        orderBy: { [sort as string]: order },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.stockMovement.count({ where }),
    ]);

    res.json({
      data: movements.map((m) => ({
        ...m,
        id: m.id.toString(),
        productId: m.productId.toString(),
        userId: m.userId.toString(),
        unitCost: m.unitCost.toString(),
        qty: Number(m.qty),
      })),
      meta: { total, page: Number(page), limit: Number(limit), totalPages: Math.ceil(total / Number(limit)) },
    });
  })
);

/**
 * GET /api/stock/inventory
 * Full inventory snapshot (current stock for all products)
 */
router.get(
  '/inventory',
  asyncHandler(async (req, res) => {
    const products = await prisma.product.findMany({
      where: { active: true },
      include: {
        category: { select: { id: true, name: true } },
        supplier: { select: { id: true, name: true } },
      },
      orderBy: { name: 'asc' },
    });

    const productIds = products.map((p) => p.id);
    const movements = await prisma.stockMovement.findMany({
      where: { productId: { in: productIds } },
      select: { productId: true, type: true, qty: true, unitCost: true, occurredAt: true },
      orderBy: { occurredAt: 'asc' },
    });

    const movementsByProduct = new Map<bigint, typeof movements>();
    for (const mv of movements) {
      const list = movementsByProduct.get(mv.productId) || [];
      list.push(mv);
      movementsByProduct.set(mv.productId, list);
    }

    const inventory = products.map((p) => {
      const mvs = movementsByProduct.get(p.id) || [];
      const info = summarizeMovements(mvs, p.refCost);
      const minStock = p.minStock ?? 0;
      const status = getSimpleStockStatus(info.stock, minStock, info.hasMovements, 0) as StockStatusResult;
      const value = info.avgCost * BigInt(info.stock);

      return {
        product: {
          id: p.id.toString(),
          name: p.name,
          barcode: p.barcode,
          unitLabel: p.unitLabel,
          packSize: p.packSize,
          price: p.price.toString(),
          pricePack: p.pricePack?.toString() ?? null,
          refCost: p.refCost.toString(),
          category: p.category,
          supplier: p.supplier,
          minStock,
        },
        currentStock: info.stock,
        avgCost: info.avgCost.toString(),
        lastCost: info.lastCost.toString(),
        stockValue: value.toString(),
        stockStatus: status,
      };
    });

    // Summary
    const totalProducts = inventory.length;
    const lowStock = inventory.filter((i) => i.stockStatus.status === 'stock_bas').length;
    const outOfStock = inventory.filter((i) => i.stockStatus.status === 'rupture' || i.stockStatus.status === 'pas_en_stock').length;
    const totalValue = inventory.reduce((sum, i) => sum + BigInt(i.stockValue), 0n);

    res.json({
      data: inventory,
      summary: {
        totalProducts,
        lowStock,
        outOfStock,
        totalValue: totalValue.toString(),
      },
    });
  })
);

/**
 * GET /api/stock/inventory/:productId
 * Inventory detail for one product (movements history)
 */
router.get(
  '/inventory/:productId',
  validateParams(productIdSchema),
  asyncHandler(async (req, res) => {
    const productId = BigInt(req.params.productId!);
    const product = await prisma.product.findUnique({
      where: { id: productId },
      include: { category: true, supplier: true },
    });

    if (!product) throw BusinessError.notFound('Produit');

    const movements = await prisma.stockMovement.findMany({
      where: { productId },
      include: { user: { select: { id: true, name: true, login: true } } },
      orderBy: { occurredAt: 'asc' },
    });

    let stock = 0;
    let totalInQty = 0n;
    let totalInCost = 0n;
    let avgCost = product.refCost;
    let hasMovements = false;
    const history = movements.map((mv) => {
      const qty = Number(mv.qty);
      const cost = mv.unitCost;
      stock += qty;
      if (mv.type === 'initial' || mv.type === 'reception') {
        hasMovements = true;
        if (qty > 0 && cost > 0n) {
          totalInQty += BigInt(qty);
          totalInCost += cost * BigInt(qty);
          avgCost = totalInCost / totalInQty;
        }
      }
      return {
        ...mv,
        id: mv.id.toString(),
        productId: mv.productId.toString(),
        userId: mv.userId.toString(),
        unitCost: mv.unitCost.toString(),
        qty,
        runningStock: stock,
        runningAvgCost: avgCost.toString(),
      };
    });

    const minStock = product.minStock ?? 0;
    const status = getSimpleStockStatus(stock, minStock, hasMovements, 0) as StockStatusResult;

    res.json({
      product: {
        ...product,
        id: product.id.toString(),
        categoryId: product.categoryId.toString(),
        supplierId: product.supplierId?.toString() ?? null,
        price: product.price.toString(),
        pricePack: product.pricePack?.toString() ?? null,
        refCost: product.refCost.toString(),
        avgCost: avgCost.toString(),
      },
      currentStock: stock,
      stockStatus: status,
      stockValue: (avgCost * BigInt(stock)).toString(),
      movements: history,
    });
  })
);

/**
 * POST /api/stock/inventory
 * Record inventory count (generates adjustment movements)
 */
router.post(
  '/inventory',
  requirePermission('inventory'),
  validateBody(inventorySchema),
  asyncHandler(async (req, res) => {
    const { lines, note, clientUuid } = req.body;

    // Idempotency check if clientUuid provided
    if (clientUuid) {
      const existing = await prisma.stockMovement.findUnique({ where: { clientUuid } });
      if (existing) {
        return res.json({ created: 0, adjustments: [], duplicate: true });
      }
    }

    const results = await prisma.$transaction(async (tx) => {
      const summary = { created: 0, adjustments: [] as Array<{ productId: string; qty: number; reason: string }> };
      let clientUuidUsed = false;

      for (const line of lines) {
        const productId = BigInt(line.productId);
        const countedQty = line.countedQty;

        // Current stock = sum of signed qty
        const agg = await tx.stockMovement.aggregate({
          where: { productId },
          _sum: { qty: true },
        });
        const currentStock = Number(agg._sum.qty || 0);

        const diff = countedQty - currentStock;
        if (diff !== 0) {
          const product = await tx.product.findUnique({ where: { id: productId } });
          if (!product) continue;

          await tx.stockMovement.create({
            data: {
              productId,
              type: 'adjustment',
              reason: 'inventaire',
              qty: diff, // Signed difference
              unitCost: product.avgCost,
              userId: req.user!.id,
              deviceId: req.deviceId,
              clientUuid: !clientUuidUsed && clientUuid ? clientUuid : null,
              note: note || `Inventaire: écart ${diff > 0 ? '+' : ''}${diff}`,
              occurredAt: new Date(),
            },
          });
          clientUuidUsed = true;

          summary.adjustments.push({
            productId: productId.toString(),
            qty: diff,
            reason: 'inventaire',
          });
          summary.created++;
        }
      }

      return summary;
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'update',
      entity: 'StockMovement',
      entityId: null,
      message: `Inventaire: ${results.created} ajustements créés`,
      changes: [
        { field: 'created', label: 'Ajustements créés', before: 0, after: results.created },
      ],
    });

    res.json(results);
  })
);

/**
 * GET /api/stock/low
 * Products with low or out of stock
 */
router.get(
  '/low',
  asyncHandler(async (req, res) => {
    const products = await prisma.product.findMany({
      where: { active: true },
      include: { category: true },
    });

    const productIds = products.map((p) => p.id);
    const movements = await prisma.stockMovement.findMany({
      where: { productId: { in: productIds } },
      select: { productId: true, type: true, qty: true, unitCost: true, occurredAt: true },
      orderBy: { occurredAt: 'asc' },
    });

    const movementsByProduct = new Map<bigint, typeof movements>();
    for (const mv of movements) {
      const list = movementsByProduct.get(mv.productId) || [];
      list.push(mv);
      movementsByProduct.set(mv.productId, list);
    }

    const lowStock = products
      .map((p) => {
        const mvs = movementsByProduct.get(p.id) || [];
        const info = summarizeMovements(mvs, p.refCost);
        const minStock = p.minStock ?? 0;
        const status = getSimpleStockStatus(info.stock, minStock, info.hasMovements, 0) as StockStatusResult;
        return {
          product: {
            id: p.id.toString(),
            name: p.name,
            barcode: p.barcode,
            unitLabel: p.unitLabel,
            category: p.category,
          },
          currentStock: info.stock,
          minStock,
          stockStatus: status,
        };
      })
      .filter((i) => i.stockStatus.status === 'stock_bas' || i.stockStatus.status === 'rupture' || i.stockStatus.status === 'pas_en_stock')
      .sort((a, b) => a.currentStock - b.currentStock);

    res.json({ data: lowStock });
  })
);

export default router;