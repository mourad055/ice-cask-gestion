import { Router } from 'express';
import { prisma, writeAuditLog } from '../prisma/client.js';
import { requirePermission } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validation.js';
import { BusinessError, asyncHandler } from '../middleware/errorHandler.js';
import {
  createPOSchema,
  updatePOSchema,
  receivePOSchema,
  payPOSchema,
  productIdSchema,
  POLineInput,
} from '@icecask/shared/schemas';
import {
  updateAvgCostAfterReception,
  calculateReorderSuggestion,
} from '@icecask/shared/calculations/stock.js';

const router = Router();

function serializePO(po: any) {
  const totalOrdered = (po.lines || []).reduce(
    (sum: bigint, l: any) => sum + BigInt(l.qtyOrdered) * BigInt(l.unitCost),
    0n
  );
  const totalPaid = (po.payments || []).reduce(
    (sum: bigint, p: any) => sum + BigInt(p.amount),
    0n
  );

  return {
    ...po,
    id: po.id.toString(),
    supplierId: po.supplierId?.toString() ?? null,
    createdBy: po.createdBy.toString(),
    totalOrdered: totalOrdered.toString(),
    totalPaid: totalPaid.toString(),
    lines: po.lines?.map((l: any) => ({
      ...l,
      id: l.id.toString(),
      poId: l.poId.toString(),
      productId: l.productId.toString(),
      unitCost: l.unitCost.toString(),
      product: l.product
        ? {
            ...l.product,
            id: l.product.id.toString(),
            price: l.product.price?.toString(),
            avgCost: l.product.avgCost?.toString(),
          }
        : undefined,
    })),
    receptions: po.receptions?.map((r: any) => ({
      ...r,
      id: r.id.toString(),
      poId: r.poId.toString(),
      userId: r.userId.toString(),
      items: r.items?.map((it: any) => ({
        ...it,
        receptionId: it.receptionId.toString(),
        lineId: it.lineId.toString(),
      })),
    })),
    payments: po.payments?.map((p: any) => ({
      ...p,
      id: p.id.toString(),
      poId: p.poId.toString(),
      userId: p.userId.toString(),
      amount: p.amount.toString(),
    })),
  };
}

/**
 * GET /api/purchase-orders
 */
router.get(
  '/',
  requirePermission('orders'),
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.pageSize || req.query.limit || 25)));

    const where: Record<string, unknown> = {};
    if (status && ['draft', 'ordered', 'cancelled'].includes(status)) {
      where.status = status;
    }

    const [orders, total] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true } },
          creator: { select: { id: true, name: true } },
          lines: { include: { product: { select: { id: true, name: true, unitLabel: true, packSize: true } } } },
          payments: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.purchaseOrder.count({ where }),
    ]);

    res.json({
      data: orders.map(serializePO),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  })
);

/**
 * GET /api/purchase-orders/:id
 */
router.get(
  '/:id',
  requirePermission('orders'),
  validateParams(productIdSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const po = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        supplier: true,
        creator: { select: { id: true, name: true, login: true } },
        lines: { include: { product: true } },
        receptions: {
          include: {
            user: { select: { id: true, name: true } },
            items: true,
          },
          orderBy: { receivedAt: 'desc' },
        },
        payments: {
          include: { user: { select: { id: true, name: true } } },
          orderBy: { paidAt: 'desc' },
        },
      },
    });

    if (!po) throw BusinessError.notFound('Bon de commande');
    res.json({ data: serializePO(po) });
  })
);

/**
 * POST /api/purchase-orders
 */
router.post(
  '/',
  requirePermission('orders'),
  validateBody(createPOSchema),
  asyncHandler(async (req, res) => {
    const { supplierId, supplierName, orderDate, reference, note, lines, clientUuid } = req.body;

    if (clientUuid) {
      const existing = await prisma.purchaseOrder.findUnique({
        where: { clientUuid },
        include: { lines: true, payments: true },
      });
      if (existing) {
        return res.status(200).json({ data: serializePO(existing), duplicate: true });
      }
    }

    if (supplierId) {
      const supplier = await prisma.supplier.findUnique({ where: { id: BigInt(supplierId) } });
      if (!supplier) throw BusinessError.notFound('Fournisseur');
    }

    const uniqueProductIds = Array.from(
      new Set<bigint>(lines.map((l: POLineInput) => BigInt(l.productId)))
    );
    const foundProducts = await prisma.product.findMany({
      where: { id: { in: uniqueProductIds } },
      select: { id: true },
    });
    if (foundProducts.length !== uniqueProductIds.length) {
      throw BusinessError.notFound('Un ou plusieurs produits introuvables');
    }

    const now = new Date();
    const yymmdd = now.toISOString().slice(2, 10).replace(/-/g, '');
    const countToday = await prisma.purchaseOrder.count({
      where: { number: { startsWith: `BC${yymmdd}` } },
    });
    const number = `BC${yymmdd}-${String(countToday + 1).padStart(3, '0')}`;

    const po = await prisma.purchaseOrder.create({
      data: {
        number,
        supplierId: supplierId ? BigInt(supplierId) : null,
        supplierName: supplierName ?? null,
        orderDate: new Date(orderDate),
        reference: reference ?? null,
        note: note ?? null,
        status: 'draft',
        createdBy: req.user!.id,
        clientUuid: clientUuid ?? null,
        lines: {
          create: lines.map((l: POLineInput) => ({
            productId: BigInt(l.productId),
            qtyOrdered: l.qtyOrdered,
            unitCost: BigInt(l.unitCost),
          })),
        },
      },
      include: {
        supplier: true,
        lines: { include: { product: true } },
        payments: true,
      },
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'create',
      entity: 'PurchaseOrder',
      entityId: Number(po.id),
      message: `Créé bon de commande ${po.number}`,
    });

    res.status(201).json({ data: serializePO(po) });
  })
);

/**
 * PATCH /api/purchase-orders/:id
 */
router.patch(
  '/:id',
  requirePermission('orders'),
  validateParams(productIdSchema),
  validateBody(updatePOSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const existing = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) throw BusinessError.notFound('Bon de commande');
    if (existing.status !== 'draft') {
      throw new BusinessError('INVALID_STATUS', 'Seul un bon en brouillon peut être modifié', 400);
    }

    const { supplierId, supplierName, orderDate, reference, note } = req.body;
    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: {
        ...(supplierId !== undefined ? { supplierId: supplierId ? BigInt(supplierId) : null } : {}),
        ...(supplierName !== undefined ? { supplierName } : {}),
        ...(orderDate !== undefined ? { orderDate: new Date(orderDate) } : {}),
        ...(reference !== undefined ? { reference } : {}),
        ...(note !== undefined ? { note } : {}),
      },
      include: { supplier: true, lines: { include: { product: true } }, payments: true },
    });

    res.json({ data: serializePO(updated) });
  })
);

/**
 * POST /api/purchase-orders/:id/order
 * Passe le bon de commande de draft → ordered
 */
router.post(
  '/:id/order',
  requirePermission('orders'),
  validateParams(productIdSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const existing = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) throw BusinessError.notFound('Bon de commande');
    if (existing.status !== 'draft') {
      throw new BusinessError('INVALID_STATUS', 'Ce bon de commande n’est pas en brouillon', 400);
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'ordered' },
      include: { supplier: true, lines: { include: { product: true } }, payments: true },
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'update',
      entity: 'PurchaseOrder',
      entityId: Number(id),
      message: `Validé commande ${updated.number}`,
    });

    res.json({ data: serializePO(updated) });
  })
);

/**
 * POST /api/purchase-orders/:id/receive
 * Réception partielle ou totale -> POReception + StockMovement + PMP
 */
router.post(
  '/:id/receive',
  requirePermission('receive'),
  validateParams(productIdSchema),
  validateBody(receivePOSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const { items, clientUuid } = req.body;

    if (clientUuid) {
      const dup = await prisma.stockMovement.findUnique({ where: { clientUuid } });
      if (dup) {
        const po = await prisma.purchaseOrder.findUnique({
          where: { id },
          include: { lines: { include: { product: true } }, receptions: true, payments: true },
        });
        return res.json({ data: po ? serializePO(po) : null, duplicate: true });
      }
    }

    const po = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: { lines: { include: { product: true } } },
    });
    if (!po) throw BusinessError.notFound('Bon de commande');
    if (po.status !== 'ordered') {
      throw new BusinessError('INVALID_STATUS', 'Le bon doit être au statut "commandé" pour être réceptionné', 400);
    }

    const updatedPo = await prisma.$transaction(async (tx) => {
      const reception = await tx.pOReception.create({
        data: {
          poId: id,
          receivedAt: new Date(),
          userId: req.user!.id,
        },
      });

      let clientUuidUsed = false;

      for (const item of items) {
        const line = po.lines.find((l) => l.id === BigInt(item.lineId));
        if (!line) throw BusinessError.notFound(`Ligne de commande #${item.lineId}`);

        const remaining = line.qtyOrdered - line.qtyReceived;
        if (item.qty > remaining) {
          throw new BusinessError(
            'EXCEEDS_ORDERED',
            `Quantité reçue (${item.qty}) supérieure au restant (${remaining}) pour ${line.product.name}`,
            400
          );
        }

        const agg = await tx.stockMovement.aggregate({
          where: { productId: line.productId },
          _sum: { qty: true },
        });
        const currentStock = Number(agg._sum.qty || 0);
        const unitsReceived = item.qty * line.product.packSize;
        const unitCostPerBottle =
          line.product.packSize > 1
            ? Math.round(Number(line.unitCost) / line.product.packSize)
            : Number(line.unitCost);

        await tx.pOReceptionItem.create({
          data: {
            receptionId: reception.id,
            lineId: line.id,
            qty: item.qty,
          },
        });

        await tx.purchaseOrderLine.update({
          where: { id: line.id },
          data: { qtyReceived: { increment: item.qty } },
        });

        await tx.stockMovement.create({
          data: {
            productId: line.productId,
            type: 'reception',
            reason: null,
            qty: unitsReceived,
            unitCost: BigInt(unitCostPerBottle),
            refType: 'purchase_order',
            refId: po.id,
            userId: req.user!.id,
            deviceId: req.deviceId,
            clientUuid: !clientUuidUsed && clientUuid ? clientUuid : null,
            note: `Réception ${po.number}`,
            occurredAt: new Date(),
          },
        });
        clientUuidUsed = true;

        const newAvgCost = updateAvgCostAfterReception(
          Number(line.product.avgCost),
          currentStock,
          unitsReceived,
          unitCostPerBottle,
          Number(line.product.refCost)
        );

        await tx.product.update({
          where: { id: line.productId },
          data: { avgCost: BigInt(newAvgCost) },
        });
      }

      return tx.purchaseOrder.findUnique({
        where: { id },
        include: {
          supplier: true,
          lines: { include: { product: true } },
          receptions: { include: { items: true } },
          payments: true,
        },
      });
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'create',
      entity: 'POReception',
      entityId: Number(id),
      message: `Réception sur commande ${po.number} (${items.length} ligne(s))`,
    });

    res.status(201).json({ data: serializePO(updatedPo) });
  })
);

/**
 * POST /api/purchase-orders/:id/pay
 */
router.post(
  '/:id/pay',
  requirePermission('payOrder'),
  validateParams(productIdSchema),
  validateBody(payPOSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const { amount, method, paidAt } = req.body;

    const po = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) throw BusinessError.notFound('Bon de commande');
    if (po.status === 'cancelled') {
      throw new BusinessError('INVALID_STATUS', 'Impossible de payer une commande annulée', 400);
    }

    const payment = await prisma.supplierPayment.create({
      data: {
        poId: id,
        amount: BigInt(amount),
        method,
        paidAt: paidAt ? new Date(paidAt) : new Date(),
        userId: req.user!.id,
      },
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'create',
      entity: 'SupplierPayment',
      entityId: Number(payment.id),
      message: `Paiement fournisseur ${po.number}: ${amount} FCFA (${method})`,
    });

    res.status(201).json({
      data: {
        ...payment,
        id: payment.id.toString(),
        poId: payment.poId.toString(),
        userId: payment.userId.toString(),
        amount: payment.amount.toString(),
      },
    });
  })
);

/**
 * POST /api/purchase-orders/:id/cancel
 */
router.post(
  '/:id/cancel',
  requirePermission('orders'),
  validateParams(productIdSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const po = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: { receptions: true },
    });
    if (!po) throw BusinessError.notFound('Bon de commande');
    if (po.receptions.length > 0) {
      throw new BusinessError(
        'HAS_RECEPTIONS',
        'Impossible d’annuler une commande ayant déjà des réceptions',
        400
      );
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'cancelled' },
      include: { supplier: true, lines: { include: { product: true } }, payments: true },
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'update',
      entity: 'PurchaseOrder',
      entityId: Number(id),
      message: `Annulé commande ${po.number}`,
    });

    res.json({ data: serializePO(updated) });
  })
);

/**
 * GET /api/reorder-suggestions
 * Calcul des besoins de réassort (PRD §8)
 */
export const reorderRouter = Router();
reorderRouter.get(
  '/',
  requirePermission('orders'),
  asyncHandler(async (_req, res) => {
    const settingsRow = await prisma.settings.findUnique({ where: { key: 'app' } });
    const appSettings = (settingsRow?.value as Record<string, unknown>) || {};
    const coverDays = Number(appSettings.coverDays || 14);
    const minDefault = Number(appSettings.minStockDefault || 2);

    const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [products, stockSums, sales30d, openPOLines] = await Promise.all([
      prisma.product.findMany({
        where: { active: true },
        include: {
          category: { select: { id: true, name: true } },
          supplier: { select: { id: true, name: true } },
        },
        orderBy: { name: 'asc' },
      }),
      prisma.stockMovement.groupBy({
        by: ['productId'],
        _sum: { qty: true },
      }),
      prisma.stockMovement.groupBy({
        by: ['productId'],
        where: { type: 'sale', occurredAt: { gte: since30d } },
        _sum: { qty: true },
      }),
      prisma.purchaseOrderLine.findMany({
        where: { po: { status: 'ordered' } },
        select: { productId: true, qtyOrdered: true, qtyReceived: true },
      }),
    ]);

    const stockMap = new Map(stockSums.map((s) => [s.productId, Number(s._sum.qty || 0)]));
    const soldMap = new Map(
      sales30d.map((s) => [s.productId, Math.abs(Number(s._sum.qty || 0))])
    );
    const onOrderMap = new Map<bigint, number>();
    for (const line of openPOLines) {
      const rem = Math.max(0, line.qtyOrdered - line.qtyReceived);
      onOrderMap.set(line.productId, (onOrderMap.get(line.productId) || 0) + rem);
    }

    const suggestions = products
      .map((p) => {
        const currentStock = stockMap.get(p.id) || 0;
        const sold30d = soldMap.get(p.id) || 0;
        const onOrderPacks = onOrderMap.get(p.id) || 0;
        const onOrderUnits = onOrderPacks * p.packSize;
        const minStock = p.minStock ?? minDefault;

        const calc = calculateReorderSuggestion(
          currentStock,
          minStock,
          onOrderUnits,
          sold30d,
          coverDays,
          p.packSize
        );

        return {
          product: {
            id: p.id.toString(),
            name: p.name,
            unitLabel: p.unitLabel,
            packSize: p.packSize,
            refCost: p.refCost.toString(),
            avgCost: p.avgCost.toString(),
            category: p.category,
            supplier: p.supplier,
          },
          currentStock,
          minStock,
          sold30d,
          onOrderUnits,
          ...calc,
        };
      })
      .filter((s) => s.suggestedUnits > 0)
      .sort((a, b) => b.suggestedUnits - a.suggestedUnits);

    res.json({ data: suggestions });
  })
);

export default router;
