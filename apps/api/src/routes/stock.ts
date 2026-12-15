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
import { calculateCurrentStock, calculateAvgCost, getSimpleStockStatus, StockStatusResult } from '@icecask/shared/calculations/stock.js';
import { writeAuditLog } from '../prisma/client.js';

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
      orderBy: { occurredAt: 'asc' },
    });

    // Calculate stock per product
    const stockMap = new Map<bigint, { stock: number; avgCost: bigint; lastCost: bigint }>();
    for (const mv of movements) {
      const pid = mv.productId;
      const existing = stockMap.get(pid) || { stock: 0, avgCost: 0n, lastCost: 0n };
      const qty = Number(mv.qty);
      const cost = mv.unitCost;

      if (mv.type === 'initial' || mv.type === 'reception') {
        existing.stock += qty;
        if (cost > 0) {
          const newTotalCost = existing.avgCost * BigInt(existing.stock - qty) + cost * BigInt(qty);
          existing.avgCost = existing.stock > 0 ? newTotalCost / BigInt(existing.stock) : 0n;
          existing.lastCost = cost;
        }
      } else if (mv.type === 'sale' || mv.type === 'adjustment') {
        existing.stock -= qty;
      } else if (mv.type === 'sale_cancel') {
        existing.stock += qty;
      }
      stockMap.set(pid, existing);
    }

    const inventory = products.map((p) => {
      const info = stockMap.get(p.id) || { stock: 0, avgCost: 0n, lastCost: 0n };
      const minStock = p.minStock ?? 0;
      const status = getSimpleStockStatus(info.stock, minStock, true, 0) as StockStatusResult;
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
    let avgCost = 0n;
    const history = movements.map((mv) => {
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
    const status = getSimpleStockStatus(stock, minStock, true, 0) as StockStatusResult;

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

    const results = { created: 0, adjustments: [] as Array<{ productId: string; qty: number; reason: string }> };

    for (const line of lines) {
      const productId = BigInt(line.productId);
      const countedQty = line.countedQty;

      // Get current stock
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

      const diff = countedQty - currentStock;
      if (diff !== 0) {
        const product = await prisma.product.findUnique({ where: { id: productId } });
        if (!product) continue;

        const movement = await prisma.stockMovement.create({
          data: {
            productId,
            type: 'adjustment',
            reason: 'inventaire',
            qty: Math.abs(diff),
            unitCost: product.avgCost,
            userId: req.user!.id,
            deviceId: req.deviceId,
            clientUuid,
            note: note || `Inventaire: écart ${diff > 0 ? '+' : ''}${diff}`,
            occurredAt: new Date(),
          },
        });

        results.adjustments.push({
          productId: productId.toString(),
          qty: diff,
          reason: 'inventaire',
        });
        results.created++;
      }
    }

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
      orderBy: { occurredAt: 'asc' },
    });

    const stockMap = new Map<bigint, number>();
    for (const mv of movements) {
      const pid = mv.productId;
      const existing = stockMap.get(pid) || 0;
      const qty = Number(mv.qty);
      if (mv.type === 'initial' || mv.type === 'reception' || mv.type === 'sale_cancel') {
        stockMap.set(pid, existing + qty);
      } else {
        stockMap.set(pid, existing - qty);
      }
    }

    const lowStock = products
      .map((p) => {
        const stock = stockMap.get(p.id) || 0;
        const minStock = p.minStock ?? 0;
        const status = getSimpleStockStatus(stock, minStock, true, 0) as StockStatusResult;
        return {
          product: {
            id: p.id.toString(),
            name: p.name,
            barcode: p.barcode,
            unitLabel: p.unitLabel,
            category: p.category,
          },
          currentStock: stock,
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