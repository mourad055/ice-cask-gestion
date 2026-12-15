import { Router } from 'express';
import { prisma } from '../prisma/client.js';
import { requirePermission } from '../middleware/auth.js';
import { validateBody, validateQuery, validateParams } from '../middleware/validation.js';
import { BusinessError, asyncHandler } from '../middleware/errorHandler.js';
import {
  createCategorySchema,
  updateCategorySchema,
  categoryQuerySchema,
  categoryIdSchema,
} from '@icecask/shared/schemas';
import { writeAuditLog } from '../prisma/client.js';

const router = Router();

router.use(requirePermission('products'));

/**
 * GET /api/categories
 * List all categories
 */
router.get(
  '/',
  validateQuery(categoryQuerySchema),
  asyncHandler(async (req, res) => {
    const { active, q, page = 1, limit = 100, sort = 'sort', order = 'asc' } = req.query;

    const where: Record<string, unknown> = {};
    if (active !== undefined) where.active = active === 'true';
    if (q) where.name = { contains: q, mode: 'insensitive' };

    const [categories, total] = await Promise.all([
      prisma.category.findMany({
        where,
        include: { _count: { select: { products: true } } },
        orderBy: { [sort as string]: order },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.category.count({ where }),
    ]);

    res.json({
      data: categories.map((c) => ({
        ...c,
        id: c.id.toString(),
        productsCount: c._count.products,
      })),
      meta: { total, page: Number(page), limit: Number(limit), totalPages: Math.ceil(total / Number(limit)) },
    });
  })
);

/**
 * GET /api/categories/:id
 * Get single category
 */
router.get(
  '/:id',
  validateParams(categoryIdSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const category = await prisma.category.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    });

    if (!category) throw BusinessError.notFound('Catégorie');

    res.json({
      ...category,
      id: category.id.toString(),
      productsCount: category._count.products,
    });
  })
);

/**
 * POST /api/categories
 * Create category
 */
router.post(
  '/',
  requirePermission('products'),
  validateBody(createCategorySchema),
  asyncHandler(async (req, res) => {
    const category = await prisma.category.create({
      data: { ...req.body, sort: req.body.sort ?? 0 },
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'create',
      entity: 'Category',
      entityId: Number(category.id),
      message: `Créé catégorie "${category.name}"`,
      changes: [{ field: 'name', label: 'Nom', before: null, after: category.name }],
    });

    res.status(201).json({ ...category, id: category.id.toString() });
  })
);

/**
 * PATCH /api/categories/:id
 * Update category
 */
router.patch(
  '/:id',
  requirePermission('products'),
  validateParams(categoryIdSchema),
  validateBody(updateCategorySchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const before = await prisma.category.findUnique({ where: { id } });
    const category = await prisma.category.update({
      where: { id },
      data: req.body,
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'update',
      entity: 'Category',
      entityId: Number(category.id),
      message: `Modifié catégorie "${category.name}"`,
      changes: [{ field: 'name', label: 'Nom', before: before?.name ?? null, after: category.name }],
    });

    res.json({ ...category, id: category.id.toString() });
  })
);

/**
 * DELETE /api/categories/:id
 * Delete category (only if no products)
 */
router.delete(
  '/:id',
  requirePermission('products'),
  validateParams(categoryIdSchema),
  asyncHandler(async (req, res) => {
    const categoryId = BigInt(req.params.id!);
    const category = await prisma.category.findUnique({
      where: { id: categoryId },
      include: { _count: { select: { products: true } } },
    });

    if (!category) throw BusinessError.notFound('Catégorie');
    if (category._count.products > 0) {
      throw BusinessError.conflict('Impossible de supprimer: des produits utilisent cette catégorie');
    }

    await prisma.category.delete({ where: { id: categoryId } });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'delete',
      entity: 'Category',
      entityId: Number(categoryId),
      message: `Supprimé catégorie "${category.name}"`,
      changes: [{ field: 'name', label: 'Nom', before: category.name, after: null }],
    });

    res.json({ success: true });
  })
);

export default router;