import { Router } from 'express';
import { prisma, writeAuditLog } from '../prisma/client.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validation.js';
import { BusinessError, asyncHandler } from '../middleware/errorHandler.js';
import {
  createSaleSchema,
  cancelSaleSchema,
  productIdSchema,
  SaleLineInput,
} from '@icecask/shared/schemas';
import { calculateSaleTotals } from '@icecask/shared/calculations/sale.js';
import { hasPermission } from '@icecask/shared/constants.js';

const router = Router();

function serializeSale(sale: any) {
  return {
    ...sale,
    id: sale.id.toString(),
    subtotal: sale.subtotal.toString(),
    customerDiscountPct: Number(sale.customerDiscountPct),
    customerDiscount: sale.customerDiscount.toString(),
    extraDiscount: sale.extraDiscount.toString(),
    total: sale.total.toString(),
    customerId: sale.customerId?.toString() ?? null,
    bonus: sale.bonus.toString(),
    cashReceived: sale.cashReceived.toString(),
    changeGiven: sale.changeGiven.toString(),
    cancelledBy: sale.cancelledBy?.toString() ?? null,
    userId: sale.userId.toString(),
    user: sale.user
      ? { ...sale.user, id: sale.user.id.toString() }
      : undefined,
    customer: sale.customer
      ? {
          ...sale.customer,
          id: sale.customer.id.toString(),
          discountPct: Number(sale.customer.discountPct),
          overdraftLimit: sale.customer.overdraftLimit.toString(),
        }
      : null,
    lines: sale.lines?.map((l: any) => ({
      ...l,
      id: l.id.toString(),
      saleId: l.saleId.toString(),
      productId: l.productId.toString(),
      unitPrice: l.unitPrice.toString(),
      unitCost: l.unitCost.toString(),
    })),
  };
}

/**
 * GET /api/sales
 */
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const canSeeAll = hasPermission(req.user!.role, 'allSales');
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.pageSize || req.query.limit || 25)));
    const { from, to, userId, status } = req.query;

    const where: Record<string, unknown> = {};
    if (!canSeeAll) {
      where.userId = BigInt(req.user!.id);
    } else if (typeof userId === 'string' && userId) {
      where.userId = BigInt(userId);
    }

    if (typeof status === 'string' && ['ok', 'cancelled'].includes(status)) {
      where.status = status;
    }

    if (typeof from === 'string' || typeof to === 'string') {
      const range: { gte?: Date; lte?: Date } = {};
      if (typeof from === 'string' && from) range.gte = new Date(from);
      if (typeof to === 'string' && to) range.lte = new Date(to);
      where.occurredAt = range;
    }

    const [sales, total] = await Promise.all([
      prisma.sale.findMany({
        where,
        include: {
          user: { select: { id: true, name: true, login: true } },
          customer: { select: { id: true, name: true, cardCode: true, discountPct: true, overdraftLimit: true } },
          lines: true,
        },
        orderBy: { occurredAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.sale.count({ where }),
    ]);

    res.json({
      data: sales.map(serializeSale),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  })
);

/**
 * GET /api/sales/:id
 */
router.get(
  '/:id',
  requireAuth,
  validateParams(productIdSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const sale = await prisma.sale.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, login: true } },
        customer: true,
        lines: true,
      },
    });

    if (!sale) throw BusinessError.notFound('Vente');

    const canSeeAll = hasPermission(req.user!.role, 'allSales');
    if (!canSeeAll && Number(sale.userId) !== req.user!.id) {
      throw new BusinessError('FORBIDDEN', 'Accès refusé à cette vente', 403);
    }

    res.json({ data: serializeSale(sale) });
  })
);

/**
 * POST /api/sales
 * Validation complète côté serveur, idempotence clientUuid, décrément stock & ledger client
 */
router.post(
  '/',
  requirePermission('sell'),
  validateBody(createSaleSchema),
  asyncHandler(async (req, res) => {
    const {
      lines,
      customerId,
      customerDiscountPct,
      extraDiscount,
      method,
      cashReceived,
      clientUuid,
    } = req.body;

    // 1. Idempotence
    const existing = await prisma.sale.findUnique({
      where: { clientUuid },
      include: { lines: true, customer: true, user: { select: { id: true, name: true, login: true } } },
    });
    if (existing) {
      return res.status(200).json({ data: serializeSale(existing), duplicate: true });
    }

    const now = new Date();

    // 2. Vérifier caisse non clôturée sur la période courante
    const latestClosure = await prisma.cashClosure.findFirst({
      where: { reopenedAt: null, periodTo: { gte: now } },
      orderBy: { periodTo: 'desc' },
    });
    if (latestClosure) {
      throw new BusinessError('CASH_CLOSED', 'La caisse est clôturée sur cette période', 409);
    }

    // 3. Charger les produits et vérifier prix > 0
    const uniqueProductIds = Array.from(
      new Set<bigint>(lines.map((l: SaleLineInput) => BigInt(l.productId)))
    );
    const dbProducts = await prisma.product.findMany({
      where: { id: { in: uniqueProductIds }, active: true },
    });
    if (dbProducts.length !== uniqueProductIds.length) {
      throw BusinessError.notFound('Un ou plusieurs produits introuvables ou inactifs');
    }

    const canEditPrice = hasPermission(req.user!.role, 'priceEdit');
    const productMap = new Map(dbProducts.map((p) => [p.id.toString(), p]));

    const normalizedLines: SaleLineInput[] = lines.map((l: SaleLineInput) => {
      const p = productMap.get(String(l.productId))!;
      if (p.price <= 0n) {
        throw new BusinessError(
          'INVALID_PRICE',
          `Le produit "${p.name}" n'a pas de prix de vente défini`,
          400
        );
      }

      const catalogPrice =
        l.soldAs === 'pack'
          ? (p.pricePack ?? p.price * BigInt(p.packSize))
          : p.price;

      const unitPrice = canEditPrice ? l.unitPrice : catalogPrice.toString();
      const unitsPer = l.soldAs === 'pack' ? p.packSize : 1;

      return {
        ...l,
        nameSnapshot: p.name,
        unitsPer,
        unitPrice,
        unitCost: p.avgCost.toString(),
      };
    });

    // 4. Charger le client si fourni
    let customer = null;
    if (customerId) {
      customer = await prisma.customer.findUnique({ where: { id: BigInt(customerId) } });
      if (!customer || !customer.active) {
        throw BusinessError.notFound('Client introuvable ou inactif');
      }
    }

    // 5. Charger le taux de bonus depuis settings
    const settingsRow = await prisma.settings.findUnique({ where: { key: 'app' } });
    const appSettings = (settingsRow?.value as Record<string, unknown>) || {};
    const bonusRate = Number(appSettings.bonusRate ?? 0);

    const calcLines: SaleLineInput[] = normalizedLines.map((l) => ({
      ...l,
      unitsPer: 1, // unitPrice est déjà le prix de l'unité vendue (bouteille ou colis)
    }));

    const calc = calculateSaleTotals(
      calcLines,
      customer ? Number(customer.discountPct) : Number(customerDiscountPct || 0),
      Number(extraDiscount || 0),
      bonusRate,
      Boolean(customer?.bonusEnabled),
      method,
      Number(cashReceived || 0)
    );

    if (calc.errors.length > 0) {
      throw new BusinessError('VALIDATION_ERROR', calc.errors.join(' ; '), 400);
    }

    // 6. Vérifier plafond découvert si vente sur compte
    if (method === 'account' && customer) {
      const balanceAgg = await prisma.customerLedger.aggregate({
        where: { customerId: customer.id },
        _sum: { amount: true },
      });
      const currentBalance = BigInt(balanceAgg._sum.amount || 0n);
      const projected = currentBalance - BigInt(calc.total);
      if (projected < -customer.overdraftLimit) {
        throw new BusinessError(
          'OVERDRAFT_EXCEEDED',
          `Plafond de découvert dépassé (solde: ${currentBalance} FCFA, découvert max: ${customer.overdraftLimit} FCFA)`,
          400
        );
      }
    }

    // 7. Transaction atomique
    const createdSale = await prisma.$transaction(async (tx) => {
      const yymmdd = now.toISOString().slice(2, 10).replace(/-/g, '');
      const initials = req.user!.name
        .split(/\s+/)
        .map((w) => w[0] || '')
        .join('')
        .toUpperCase()
        .slice(0, 3) || 'USR';
      const countToday = await tx.sale.count({
        where: { number: { startsWith: `V${yymmdd}` } },
      });
      const number = `V${yymmdd}-${initials}-${String(countToday + 1).padStart(4, '0')}`;

      const sale = await tx.sale.create({
        data: {
          number,
          occurredAt: now,
          subtotal: BigInt(calc.subtotal),
          customerDiscountPct: customer ? customer.discountPct : 0,
          customerDiscount: BigInt(calc.customerDiscount),
          extraDiscount: BigInt(calc.extraDiscount),
          total: BigInt(calc.total),
          method,
          customerId: customer ? customer.id : null,
          bonus: BigInt(calc.bonus),
          cashReceived: BigInt(cashReceived || 0),
          changeGiven: BigInt(calc.changeGiven),
          status: 'ok',
          userId: req.user!.id,
          deviceId: req.deviceId ?? null,
          clientUuid,
          lines: {
            create: normalizedLines.map((l) => {
              const p = productMap.get(String(l.productId))!;
              return {
                productId: BigInt(l.productId),
                nameSnapshot: l.nameSnapshot,
                soldAs: l.soldAs,
                unitsPer: l.unitsPer,
                qty: l.qty,
                unitPrice: BigInt(l.unitPrice),
                unitCost: p.avgCost,
              };
            }),
          },
        },
        include: {
          user: { select: { id: true, name: true, login: true } },
          customer: true,
          lines: true,
        },
      });

      // Décrément stock (append-only, qty négative)
      for (const line of sale.lines) {
        await tx.stockMovement.create({
          data: {
            productId: line.productId,
            type: 'sale',
            qty: -(line.qty * line.unitsPer),
            unitCost: line.unitCost,
            refType: 'sale',
            refId: sale.id,
            userId: req.user!.id,
            deviceId: req.deviceId ?? null,
            note: `Vente ${sale.number}`,
            occurredAt: now,
          },
        });
      }

      // Ledger client (vente à compte + bonus fidélité)
      if (customer) {
        if (method === 'account' && calc.total > 0) {
          await tx.customerLedger.create({
            data: {
              customerId: customer.id,
              type: 'account_sale',
              amount: -BigInt(calc.total),
              method: 'account',
              saleId: sale.id,
              userId: req.user!.id,
              deviceId: req.deviceId ?? null,
              note: `Vente ${sale.number}`,
              occurredAt: now,
            },
          });
        }
        if (calc.bonus > 0) {
          await tx.customerLedger.create({
            data: {
              customerId: customer.id,
              type: 'loyalty_bonus',
              amount: BigInt(calc.bonus),
              saleId: sale.id,
              userId: req.user!.id,
              deviceId: req.deviceId ?? null,
              note: `Bonus fidélité ${sale.number}`,
              occurredAt: now,
            },
          });
        }
      }

      return sale;
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'create',
      entity: 'Sale',
      entityId: Number(createdSale.id),
      message: `Vente ${createdSale.number} : ${calc.total} FCFA (${method})`,
    });

    res.status(201).json({ data: serializeSale(createdSale) });
  })
);

/**
 * POST /api/sales/:id/cancel
 * Annulation par écritures inverses (stock + ledger client)
 */
router.post(
  '/:id/cancel',
  requirePermission('cancelSale'),
  validateParams(productIdSchema),
  validateBody(cancelSaleSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const { reason } = req.body;

    const sale = await prisma.sale.findUnique({
      where: { id },
      include: { lines: true, customerLedger: true },
    });
    if (!sale) throw BusinessError.notFound('Vente');
    if (sale.status === 'cancelled') {
      throw new BusinessError('ALREADY_CANCELLED', 'Cette vente est déjà annulée', 400);
    }

    const now = new Date();
    const cancelled = await prisma.$transaction(async (tx) => {
      const updated = await tx.sale.update({
        where: { id },
        data: {
          status: 'cancelled',
          cancelledAt: now,
          cancelledBy: req.user!.id,
          cancelReason: reason,
        },
        include: {
          user: { select: { id: true, name: true, login: true } },
          customer: true,
          lines: true,
        },
      });

      for (const line of sale.lines) {
        await tx.stockMovement.create({
          data: {
            productId: line.productId,
            type: 'sale_cancel',
            qty: line.qty * line.unitsPer,
            unitCost: line.unitCost,
            refType: 'sale_cancel',
            refId: sale.id,
            userId: req.user!.id,
            deviceId: req.deviceId ?? null,
            note: `Annulation ${sale.number}: ${reason}`,
            occurredAt: now,
          },
        });
      }

      for (const entry of sale.customerLedger) {
        await tx.customerLedger.create({
          data: {
            customerId: entry.customerId,
            type: 'sale_cancel',
            amount: -entry.amount,
            method: entry.method,
            saleId: sale.id,
            reversesId: entry.id,
            userId: req.user!.id,
            deviceId: req.deviceId ?? null,
            note: `Annulation ${sale.number}: ${reason}`,
            occurredAt: now,
          },
        });
      }

      return updated;
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'reject_sale',
      entity: 'Sale',
      entityId: Number(id),
      message: `Annulé vente ${sale.number} (${reason})`,
    });

    res.json({ data: serializeSale(cancelled) });
  })
);

export default router;
