import { Router } from 'express';
import { prisma, writeAuditLog } from '../prisma/client.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validation.js';
import { BusinessError, asyncHandler } from '../middleware/errorHandler.js';
import {
  createCustomerSchema,
  updateCustomerSchema,
  depositSchema,
  withdrawSchema,
  reversalSchema,
  productIdSchema,
} from '@icecask/shared/schemas';

const router = Router();

function serializeCustomer(c: any, balance: bigint = 0n) {
  return {
    ...c,
    id: c.id.toString(),
    discountPct: Number(c.discountPct),
    overdraftLimit: c.overdraftLimit.toString(),
    createdBy: c.createdBy.toString(),
    balance: balance.toString(),
  };
}

function serializeLedger(entry: any) {
  return {
    ...entry,
    id: entry.id.toString(),
    customerId: entry.customerId.toString(),
    amount: entry.amount.toString(),
    saleId: entry.saleId?.toString() ?? null,
    reversesId: entry.reversesId?.toString() ?? null,
    userId: entry.userId.toString(),
    user: entry.user ? { ...entry.user, id: entry.user.id.toString() } : undefined,
  };
}

/**
 * GET /api/customers
 */
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const activeParam = req.query.active;
    const debtor = req.query.debtor === 'true';
    const creditor = req.query.creditor === 'true';
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(200, Math.max(1, Number(req.query.pageSize || req.query.limit || 50)));

    const where: Record<string, unknown> = {};
    if (activeParam === 'true') where.active = true;
    if (activeParam === 'false') where.active = false;
    if (q) {
      where.OR = [
        { name: { contains: q } },
        { phone: { contains: q } },
        { cardCode: { contains: q } },
      ];
    }

    const [customers, balances] = await Promise.all([
      prisma.customer.findMany({
        where,
        orderBy: { name: 'asc' },
      }),
      prisma.customerLedger.groupBy({
        by: ['customerId'],
        _sum: { amount: true },
      }),
    ]);

    const balanceMap = new Map<bigint, bigint>(
      balances.map((b) => [b.customerId, BigInt(b._sum.amount || 0n)])
    );

    let enriched = customers.map((c) => serializeCustomer(c, balanceMap.get(c.id) || 0n));

    if (debtor) {
      enriched = enriched.filter((c) => BigInt(c.balance) < 0n);
    } else if (creditor) {
      enriched = enriched.filter((c) => BigInt(c.balance) > 0n);
    }

    const total = enriched.length;
    const paged = enriched.slice((page - 1) * limit, page * limit);

    res.json({
      data: paged,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  })
);

/**
 * GET /api/customers/:id
 */
router.get(
  '/:id',
  requireAuth,
  validateParams(productIdSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const [customer, agg, ledger] = await Promise.all([
      prisma.customer.findUnique({ where: { id } }),
      prisma.customerLedger.aggregate({
        where: { customerId: id },
        _sum: { amount: true },
      }),
      prisma.customerLedger.findMany({
        where: { customerId: id },
        include: { user: { select: { id: true, name: true, login: true } } },
        orderBy: { occurredAt: 'desc' },
        take: 50,
      }),
    ]);

    if (!customer) throw BusinessError.notFound('Client');

    const balance = BigInt(agg._sum.amount || 0n);
    res.json({
      data: {
        ...serializeCustomer(customer, balance),
        ledger: ledger.map(serializeLedger),
      },
    });
  })
);

/**
 * GET /api/customers/:id/ledger
 */
router.get(
  '/:id/ledger',
  requireAuth,
  validateParams(productIdSchema),
  asyncHandler(async (req, res) => {
    const customerId = BigInt(req.params.id!);
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.pageSize || req.query.limit || 50)));

    const [entries, total] = await Promise.all([
      prisma.customerLedger.findMany({
        where: { customerId },
        include: { user: { select: { id: true, name: true } } },
        orderBy: { occurredAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.customerLedger.count({ where: { customerId } }),
    ]);

    res.json({
      data: entries.map(serializeLedger),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  })
);

/**
 * GET /api/customers/:id/statement
 */
router.get(
  '/:id/statement',
  requireAuth,
  validateParams(productIdSchema),
  asyncHandler(async (req, res) => {
    const customerId = BigInt(req.params.id!);
    const customer = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw BusinessError.notFound('Client');

    const entries = await prisma.customerLedger.findMany({
      where: { customerId },
      orderBy: { occurredAt: 'asc' },
    });

    let running = 0n;
    const rows = entries.map((e) => {
      running += e.amount;
      return {
        ...serializeLedger(e),
        runningBalance: running.toString(),
      };
    });

    res.json({
      data: {
        customer: serializeCustomer(customer, running),
        entries: rows,
        closingBalance: running.toString(),
      },
    });
  })
);

/**
 * POST /api/customers
 */
router.post(
  '/',
  requirePermission('custTerms'),
  validateBody(createCustomerSchema),
  asyncHandler(async (req, res) => {
    const { cardCode, overdraftLimit, ...rest } = req.body;

    const existing = await prisma.customer.findUnique({ where: { cardCode } });
    if (existing) throw BusinessError.conflict('Ce code carte est déjà utilisé');

    const customer = await prisma.customer.create({
      data: {
        ...rest,
        cardCode,
        overdraftLimit: BigInt(overdraftLimit || 0),
        createdBy: req.user!.id,
      },
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'create',
      entity: 'Customer',
      entityId: Number(customer.id),
      message: `Créé client "${customer.name}" (${customer.cardCode})`,
    });

    res.status(201).json({ data: serializeCustomer(customer, 0n) });
  })
);

/**
 * PATCH /api/customers/:id
 */
router.patch(
  '/:id',
  requirePermission('custTerms'),
  validateParams(productIdSchema),
  validateBody(updateCustomerSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const existing = await prisma.customer.findUnique({ where: { id } });
    if (!existing) throw BusinessError.notFound('Client');

    const { overdraftLimit, ...rest } = req.body;
    const updated = await prisma.customer.update({
      where: { id },
      data: {
        ...rest,
        ...(overdraftLimit !== undefined ? { overdraftLimit: BigInt(overdraftLimit) } : {}),
      },
    });

    const agg = await prisma.customerLedger.aggregate({
      where: { customerId: id },
      _sum: { amount: true },
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'update',
      entity: 'Customer',
      entityId: Number(id),
      message: `Modifié client "${updated.name}"`,
    });

    res.json({ data: serializeCustomer(updated, BigInt(agg._sum.amount || 0n)) });
  })
);

/**
 * POST /api/customers/:id/deposit
 */
router.post(
  '/:id/deposit',
  requirePermission('deposit'),
  validateParams(productIdSchema),
  validateBody(depositSchema),
  asyncHandler(async (req, res) => {
    const customerId = BigInt(req.params.id!);
    const { amount, method, note, clientUuid } = req.body;

    if (BigInt(amount) <= 0n) {
      throw new BusinessError('INVALID_AMOUNT', 'Le montant doit être positif', 400);
    }

    if (clientUuid) {
      const dup = await prisma.customerLedger.findUnique({ where: { clientUuid } });
      if (dup) return res.status(200).json({ data: serializeLedger(dup), duplicate: true });
    }

    const customer = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer || !customer.active) throw BusinessError.notFound('Client');

    const entry = await prisma.customerLedger.create({
      data: {
        customerId,
        type: 'deposit',
        amount: BigInt(amount),
        method,
        note: note ?? 'Dépôt client',
        userId: req.user!.id,
        deviceId: req.deviceId ?? null,
        clientUuid: clientUuid ?? null,
        occurredAt: new Date(),
      },
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'create',
      entity: 'CustomerLedger',
      entityId: Number(entry.id),
      message: `Dépôt ${customer.name}: +${amount} FCFA (${method})`,
    });

    res.status(201).json({ data: serializeLedger(entry) });
  })
);

/**
 * POST /api/customers/:id/withdraw
 */
router.post(
  '/:id/withdraw',
  requirePermission('withdraw'),
  validateParams(productIdSchema),
  validateBody(withdrawSchema),
  asyncHandler(async (req, res) => {
    const customerId = BigInt(req.params.id!);
    const { amount, method, note, clientUuid } = req.body;

    if (BigInt(amount) <= 0n) {
      throw new BusinessError('INVALID_AMOUNT', 'Le montant doit être positif', 400);
    }

    if (clientUuid) {
      const dup = await prisma.customerLedger.findUnique({ where: { clientUuid } });
      if (dup) return res.status(200).json({ data: serializeLedger(dup), duplicate: true });
    }

    const customer = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer || !customer.active) throw BusinessError.notFound('Client');

    const entry = await prisma.customerLedger.create({
      data: {
        customerId,
        type: 'withdrawal',
        amount: -BigInt(amount),
        method,
        note: note ?? 'Retrait client',
        userId: req.user!.id,
        deviceId: req.deviceId ?? null,
        clientUuid: clientUuid ?? null,
        occurredAt: new Date(),
      },
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'create',
      entity: 'CustomerLedger',
      entityId: Number(entry.id),
      message: `Retrait ${customer.name}: -${amount} FCFA (${method})`,
    });

    res.status(201).json({ data: serializeLedger(entry) });
  })
);

/**
 * POST /api/customers/:id/reverse
 */
router.post(
  '/:id/reverse',
  requirePermission('delPayment'),
  validateParams(productIdSchema),
  validateBody(reversalSchema),
  asyncHandler(async (req, res) => {
    const customerId = BigInt(req.params.id!);
    const { ledgerId, reason, clientUuid } = req.body;

    if (clientUuid) {
      const dup = await prisma.customerLedger.findUnique({ where: { clientUuid } });
      if (dup) return res.status(200).json({ data: serializeLedger(dup), duplicate: true });
    }

    const target = await prisma.customerLedger.findFirst({
      where: { id: BigInt(ledgerId), customerId },
    });
    if (!target) throw BusinessError.notFound('Écriture');
    if (target.type === 'reversal') {
      throw new BusinessError('ALREADY_REVERSED', 'Impossible de contre-passer une contre-passation', 400);
    }

    const existingReversal = await prisma.customerLedger.findFirst({
      where: { reversesId: target.id },
    });
    if (existingReversal) {
      throw new BusinessError('ALREADY_REVERSED', 'Cette écriture a déjà été contre-passée', 400);
    }

    const reversal = await prisma.customerLedger.create({
      data: {
        customerId,
        type: 'reversal',
        amount: -target.amount,
        method: target.method,
        reversesId: target.id,
        note: `Contre-passation #${target.id}: ${reason}`,
        userId: req.user!.id,
        deviceId: req.deviceId ?? null,
        clientUuid: clientUuid ?? null,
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
      entity: 'CustomerLedger',
      entityId: Number(reversal.id),
      message: `Contre-passation écriture #${target.id} (${reason})`,
    });

    res.status(201).json({ data: serializeLedger(reversal) });
  })
);

export default router;
