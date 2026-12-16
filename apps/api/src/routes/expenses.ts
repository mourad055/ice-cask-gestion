import { Router } from 'express';
import { prisma, writeAuditLog } from '../prisma/client.js';
import { requireAnyPermission, requirePermission } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validation.js';
import { BusinessError, asyncHandler } from '../middleware/errorHandler.js';
import {
  createExpenseSchema,
  updateExpenseSchema,
  productIdSchema,
} from '@icecask/shared/schemas';

const router = Router();
export const expenseCategoriesRouter = Router();

function serializeExpense(e: any) {
  return {
    ...e,
    id: e.id.toString(),
    categoryId: e.categoryId.toString(),
    amount: e.amount.toString(),
    createdBy: e.createdBy.toString(),
    validatedBy: e.validatedBy?.toString() ?? null,
    category: e.category ? { ...e.category, id: e.category.id.toString() } : undefined,
    creator: e.creator ? { ...e.creator, id: e.creator.id.toString() } : undefined,
    validator: e.validator ? { ...e.validator, id: e.validator.id.toString() } : undefined,
  };
}

/**
 * GET /api/expense-categories
 */
expenseCategoriesRouter.get(
  '/',
  requireAnyPermission('expenses', 'expValidate'),
  asyncHandler(async (_req, res) => {
    const categories = await prisma.expenseCategory.findMany({
      where: { active: true },
      orderBy: { accountCode: 'asc' },
    });
    res.json({
      data: categories.map((c) => ({ ...c, id: c.id.toString() })),
    });
  })
);

/**
 * GET /api/expenses
 */
router.get(
  '/',
  requireAnyPermission('expenses', 'expValidate'),
  asyncHandler(async (req, res) => {
    const { status, categoryId, from, to } = req.query;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.pageSize || req.query.limit || 50)));

    const where: Record<string, unknown> = {};
    if (typeof status === 'string' && ['pending', 'validated', 'rejected'].includes(status)) {
      where.status = status;
    }
    if (typeof categoryId === 'string' && categoryId) {
      where.categoryId = BigInt(categoryId);
    }
    if (typeof from === 'string' || typeof to === 'string') {
      const range: { gte?: Date; lte?: Date } = {};
      if (typeof from === 'string' && from) range.gte = new Date(from);
      if (typeof to === 'string' && to) range.lte = new Date(to);
      where.expenseDate = range;
    }

    const [expenses, total] = await Promise.all([
      prisma.expense.findMany({
        where,
        include: {
          category: true,
          creator: { select: { id: true, name: true, login: true } },
          validator: { select: { id: true, name: true, login: true } },
        },
        orderBy: { expenseDate: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.expense.count({ where }),
    ]);

    res.json({
      data: expenses.map(serializeExpense),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  })
);

/**
 * GET /api/expenses/:id
 */
router.get(
  '/:id',
  requireAnyPermission('expenses', 'expValidate'),
  validateParams(productIdSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const expense = await prisma.expense.findUnique({
      where: { id },
      include: {
        category: true,
        creator: { select: { id: true, name: true } },
        validator: { select: { id: true, name: true } },
      },
    });
    if (!expense) throw BusinessError.notFound('Dépense');
    res.json({ data: serializeExpense(expense) });
  })
);

/**
 * POST /api/expenses
 */
router.post(
  '/',
  requirePermission('expenses'),
  validateBody(createExpenseSchema),
  asyncHandler(async (req, res) => {
    const { expenseDate, categoryId, label, beneficiary, reference, amount, method, clientUuid } =
      req.body;

    if (clientUuid) {
      const dup = await prisma.expense.findUnique({
        where: { clientUuid },
        include: { category: true },
      });
      if (dup) return res.status(200).json({ data: serializeExpense(dup), duplicate: true });
    }

    const cat = await prisma.expenseCategory.findUnique({ where: { id: BigInt(categoryId) } });
    if (!cat) throw BusinessError.notFound('Catégorie de dépense');

    const expense = await prisma.expense.create({
      data: {
        expenseDate: new Date(expenseDate),
        categoryId: BigInt(categoryId),
        label: label ?? null,
        beneficiary: beneficiary ?? null,
        reference: reference ?? null,
        amount: BigInt(amount),
        method,
        status: 'pending',
        createdBy: req.user!.id,
        clientUuid: clientUuid ?? null,
      },
      include: {
        category: true,
        creator: { select: { id: true, name: true } },
      },
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'create',
      entity: 'Expense',
      entityId: Number(expense.id),
      message: `Dépense créée (${cat.label}): ${amount} FCFA`,
    });

    res.status(201).json({ data: serializeExpense(expense) });
  })
);

/**
 * PATCH /api/expenses/:id
 */
router.patch(
  '/:id',
  requirePermission('expenses'),
  validateParams(productIdSchema),
  validateBody(updateExpenseSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const existing = await prisma.expense.findUnique({ where: { id } });
    if (!existing) throw BusinessError.notFound('Dépense');
    if (existing.status !== 'pending') {
      throw new BusinessError('INVALID_STATUS', 'Seule une dépense en attente peut être modifiée', 400);
    }

    const { expenseDate, categoryId, amount, ...rest } = req.body;
    const updated = await prisma.expense.update({
      where: { id },
      data: {
        ...rest,
        ...(expenseDate !== undefined ? { expenseDate: new Date(expenseDate) } : {}),
        ...(categoryId !== undefined ? { categoryId: BigInt(categoryId) } : {}),
        ...(amount !== undefined ? { amount: BigInt(amount) } : {}),
      },
      include: { category: true, creator: { select: { id: true, name: true } } },
    });

    res.json({ data: serializeExpense(updated) });
  })
);

/**
 * POST /api/expenses/:id/validated
 * POST /api/expenses/:id/rejected
 */
async function handleValidation(req: any, res: any, nextStatus: 'validated' | 'rejected') {
  const id = BigInt(req.params.id!);
  const expense = await prisma.expense.findUnique({
    where: { id },
    include: { category: true },
  });
  if (!expense) throw BusinessError.notFound('Dépense');
  if (expense.status !== 'pending') {
    throw new BusinessError('INVALID_STATUS', 'Cette dépense a déjà été traitée', 400);
  }
  if (Number(expense.createdBy) === req.user!.id && req.user!.role !== 'admin') {
    throw new BusinessError(
      'FORBIDDEN',
      'Vous ne pouvez pas valider ou rejeter votre propre dépense',
      403
    );
  }

  const rejectReason = typeof req.body?.rejectReason === 'string' ? req.body.rejectReason.trim() : null;
  if (nextStatus === 'rejected' && !rejectReason) {
    throw new BusinessError('VALIDATION_ERROR', 'Motif obligatoire pour le rejet', 400);
  }

  const updated = await prisma.expense.update({
    where: { id },
    data: {
      status: nextStatus,
      validatedBy: req.user!.id,
      validatedAt: new Date(),
      rejectReason: nextStatus === 'rejected' ? rejectReason : null,
    },
    include: {
      category: true,
      creator: { select: { id: true, name: true } },
      validator: { select: { id: true, name: true } },
    },
  });

  await writeAuditLog({
    userId: Number(req.user!.id),
    userName: req.user!.name,
    role: req.user!.role,
    deviceId: req.deviceId ?? null,
    deviceLabel: req.deviceId ? 'Device' : null,
    kind: 'update',
    entity: 'Expense',
    entityId: Number(id),
    message: `Dépense ${nextStatus === 'validated' ? 'validée' : 'rejetée'} (${expense.category.label})`,
  });

  res.json({ data: serializeExpense(updated) });
}

router.post(
  '/:id/validated',
  requirePermission('expValidate'),
  validateParams(productIdSchema),
  asyncHandler(async (req, res) => handleValidation(req, res, 'validated'))
);

router.post(
  '/:id/rejected',
  requirePermission('expValidate'),
  validateParams(productIdSchema),
  asyncHandler(async (req, res) => handleValidation(req, res, 'rejected'))
);

export default router;
