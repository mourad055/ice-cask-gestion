import { Router } from 'express';
import { prisma, writeAuditLog } from '../prisma/client.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validation.js';
import { BusinessError, asyncHandler } from '../middleware/errorHandler.js';
import {
  closeCashSchema,
  reopenCashSchema,
  productIdSchema,
} from '@icecask/shared/schemas';
import {
  generateClosurePreview,
  generateClosureNumber,
  extractInitials,
} from '@icecask/shared/calculations/closure.js';
import { hasPermission } from '@icecask/shared/constants.js';

const router = Router();

function serializeClosure(c: any) {
  return {
    ...c,
    id: c.id.toString(),
    userId: c.userId.toString(),
    revenue: c.revenue.toString(),
    depositsTotal: c.depositsTotal.toString(),
    customerDiscounts: c.customerDiscounts.toString(),
    extraDiscounts: c.extraDiscounts.toString(),
    bonusTotal: c.bonusTotal.toString(),
    cancelledAmount: c.cancelledAmount.toString(),
    floatAmount: c.floatAmount.toString(),
    cashExpected: c.cashExpected.toString(),
    cashCounted: c.cashCounted.toString(),
    variance: c.variance.toString(),
    reopenedBy: c.reopenedBy?.toString() ?? null,
    user: c.user ? { ...c.user, id: c.user.id.toString() } : undefined,
  };
}

async function computeUserClosurePreview(userId: number, userName: string, cashCounted: number) {
  const now = new Date();

  const [lastClosure, settingsRow] = await Promise.all([
    prisma.cashClosure.findFirst({
      where: { userId: BigInt(userId), reopenedAt: null },
      orderBy: { periodTo: 'desc' },
    }),
    prisma.settings.findUnique({ where: { key: 'app' } }),
  ]);

  const appSettings = (settingsRow?.value as Record<string, unknown>) || {};
  const floatAmount = Number(appSettings.floatAmount ?? 0);
  const lastClosureAt = lastClosure ? lastClosure.periodTo.toISOString() : null;

  const sinceFilter = lastClosure ? { gt: lastClosure.periodTo, lte: now } : { lte: now };

  const [sales, ledgerEntries, previousClosuresToday] = await Promise.all([
    prisma.sale.findMany({
      where: { userId: BigInt(userId), occurredAt: sinceFilter },
      include: { lines: true },
      orderBy: { occurredAt: 'asc' },
    }),
    prisma.customerLedger.findMany({
      where: { userId: BigInt(userId), occurredAt: sinceFilter },
      orderBy: { occurredAt: 'asc' },
    }),
    prisma.cashClosure.count({
      where: {
        userId: BigInt(userId),
        closedAt: {
          gte: new Date(now.toISOString().slice(0, 10) + 'T00:00:00.000Z'),
        },
      },
    }),
  ]);

  const mappedSales = sales.map((s) => ({
    id: Number(s.id),
    total: Number(s.total),
    occurredAt: s.occurredAt.toISOString(),
    status: s.status as 'ok' | 'cancelled',
    lines: s.lines.map((l) => ({
      qty: l.qty,
      unitsPer: l.unitsPer,
      unitCost: Number(l.unitCost),
    })),
    method: s.method,
    customerId: s.customerId ? Number(s.customerId) : null,
    bonus: Number(s.bonus),
    customerDiscount: Number(s.customerDiscount),
    extraDiscount: Number(s.extraDiscount),
  }));

  const mappedLedger = ledgerEntries.map((e) => ({
    type: e.type,
    method: e.method,
    amount: Number(e.amount),
    occurredAt: e.occurredAt.toISOString(),
  }));

  const userInitials = extractInitials(userName);
  const preview = generateClosurePreview({
    userId,
    userInitials,
    lastClosureAt,
    now: now.toISOString(),
    cashCounted,
    floatAmount,
    sales: mappedSales,
    customerLedger: mappedLedger,
    previousClosuresToday,
  });

  return { preview, now, userInitials, previousClosuresToday };
}

/**
 * GET /api/closures/preview
 */
router.get(
  '/preview',
  requireAuth,
  asyncHandler(async (req, res) => {
    const cashCounted = Number(req.query.cashCounted || 0);
    const { preview } = await computeUserClosurePreview(
      req.user!.id,
      req.user!.name,
      cashCounted
    );
    res.json({ data: preview });
  })
);

/**
 * GET /api/closures
 */
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const canSeeAll = hasPermission(req.user!.role, 'closuresAll');
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.pageSize || req.query.limit || 25)));

    const where = canSeeAll ? {} : { userId: BigInt(req.user!.id) };

    const [closures, total] = await Promise.all([
      prisma.cashClosure.findMany({
        where,
        include: { user: { select: { id: true, name: true, login: true } } },
        orderBy: { closedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.cashClosure.count({ where }),
    ]);

    res.json({
      data: closures.map(serializeClosure),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  })
);

/**
 * POST /api/closures
 */
router.post(
  '/',
  requireAuth,
  validateBody(closeCashSchema),
  asyncHandler(async (req, res) => {
    const { cashCounted, note, clientUuid } = req.body;

    if (clientUuid) {
      const dup = await prisma.cashClosure.findUnique({ where: { clientUuid } });
      if (dup) return res.status(200).json({ data: serializeClosure(dup), duplicate: true });
    }

    const { preview, now, userInitials, previousClosuresToday } =
      await computeUserClosurePreview(req.user!.id, req.user!.name, Number(cashCounted));

    const seq = previousClosuresToday + 1;
    const numParts = generateClosureNumber(userInitials, now, seq);

    const closure = await prisma.cashClosure.create({
      data: {
        number: numParts.full,
        seq: numParts.seq,
        userId: req.user!.id,
        periodFrom: preview.periodFrom ? new Date(preview.periodFrom) : null,
        periodTo: new Date(preview.periodTo),
        ticketsCount: preview.ticketsCount,
        revenue: BigInt(preview.revenue),
        byMethod: preview.byMethod as any,
        depositsByMethod: preview.depositsByMethod as any,
        depositsTotal: BigInt(preview.depositsTotal),
        customerDiscounts: BigInt(preview.customerDiscounts),
        extraDiscounts: BigInt(preview.extraDiscounts),
        bonusTotal: BigInt(preview.bonusTotal),
        cancelledCount: preview.cancelledCount,
        cancelledAmount: BigInt(preview.cancelledAmount),
        topProducts: preview.topProducts as any,
        tickets: preview.tickets as any,
        floatAmount: BigInt(preview.floatAmount),
        cashExpected: BigInt(preview.cashExpected),
        cashCounted: BigInt(preview.cashCounted),
        variance: BigInt(preview.variance),
        note: note ?? null,
        seenBy: [req.user!.id] as any,
        clientUuid: clientUuid ?? null,
        closedAt: now,
      },
      include: { user: { select: { id: true, name: true, login: true } } },
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'create',
      entity: 'CashClosure',
      entityId: Number(closure.id),
      message: `Clôture ${closure.number} : CA ${preview.revenue} FCFA, écart ${preview.variance} FCFA`,
    });

    res.status(201).json({ data: serializeClosure(closure) });
  })
);

/**
 * POST /api/closures/:id/reopen
 */
router.post(
  '/:id/reopen',
  requireAuth,
  validateParams(productIdSchema),
  validateBody(reopenCashSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const { reason, otherReason } = req.body;

    const closure = await prisma.cashClosure.findUnique({ where: { id } });
    if (!closure) throw BusinessError.notFound('Clôture');
    if (closure.reopenedAt) {
      throw new BusinessError('ALREADY_REOPENED', 'Cette clôture est déjà rouverte', 400);
    }

    const canReopenAny = hasPermission(req.user!.role, 'reopenAny');
    if (Number(closure.userId) !== req.user!.id && !canReopenAny) {
      throw new BusinessError('FORBIDDEN', 'Vous ne pouvez rouvrir que vos propres clôtures', 403);
    }

    const finalReason = reason === 'autre' ? otherReason : reason;
    const updated = await prisma.cashClosure.update({
      where: { id },
      data: {
        reopenedAt: new Date(),
        reopenedBy: req.user!.id,
        reopenReason: finalReason,
      },
      include: { user: { select: { id: true, name: true, login: true } } },
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'reopen',
      entity: 'CashClosure',
      entityId: Number(id),
      message: `Réouverture clôture ${closure.number} (${finalReason})`,
    });

    res.json({ data: serializeClosure(updated) });
  })
);

/**
 * POST /api/closures/:id/seen
 */
router.post(
  '/:id/seen',
  requirePermission('closuresInbox'),
  validateParams(productIdSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const closure = await prisma.cashClosure.findUnique({ where: { id } });
    if (!closure) throw BusinessError.notFound('Clôture');

    const seen = Array.isArray(closure.seenBy) ? (closure.seenBy as number[]) : [];
    if (!seen.includes(req.user!.id)) {
      seen.push(req.user!.id);
    }

    const updated = await prisma.cashClosure.update({
      where: { id },
      data: { seenBy: seen as any },
    });

    res.json({ data: serializeClosure(updated) });
  })
);

export default router;
