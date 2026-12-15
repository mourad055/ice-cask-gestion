import { Router } from 'express';
import { prisma } from '../prisma/client.js';
import { requirePermission } from '../middleware/auth.js';
import { validateBody, validateQuery, validateParams } from '../middleware/validation.js';
import { BusinessError, asyncHandler } from '../middleware/errorHandler.js';
import {
  createSupplierSchema,
  updateSupplierSchema,
  supplierQuerySchema,
  supplierIdSchema,
} from '@icecask/shared/schemas';
import { writeAuditLog } from '../prisma/client.js';

const router = Router();

router.use(requirePermission('products'));

/**
 * GET /api/suppliers
 * List all suppliers
 */
router.get(
  '/',
  validateQuery(supplierQuerySchema),
  asyncHandler(async (req, res) => {
    const { active, q, page = 1, limit = 100, sort = 'name', order = 'asc' } = req.query;

    const where: Record<string, unknown> = {};
    if (active !== undefined) where.active = active === 'true';
    if (q) where.name = { contains: q, mode: 'insensitive' };

    const [suppliers, total] = await Promise.all([
      prisma.supplier.findMany({
        where,
        include: { _count: { select: { products: true } } },
        orderBy: { [sort as string]: order },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.supplier.count({ where }),
    ]);

    res.json({
      data: suppliers.map((s) => ({
        ...s,
        id: s.id.toString(),
        productsCount: s._count.products,
      })),
      meta: { total, page: Number(page), limit: Number(limit), totalPages: Math.ceil(total / Number(limit)) },
    });
  })
);

/**
 * GET /api/suppliers/:id
 * Get single supplier
 */
router.get(
  '/:id',
  validateParams(supplierIdSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const supplier = await prisma.supplier.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    });

    if (!supplier) throw BusinessError.notFound('Fournisseur');

    res.json({ ...supplier, id: supplier.id.toString(), productsCount: supplier._count.products });
  })
);

/**
 * POST /api/suppliers
 * Create supplier
 */
router.post(
  '/',
  requirePermission('products'),
  validateBody(createSupplierSchema),
  asyncHandler(async (req, res) => {
    const supplier = await prisma.supplier.create({ data: req.body });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'create',
      entity: 'Supplier',
      entityId: Number(supplier.id),
      message: `Créé fournisseur "${supplier.name}"`,
      changes: [{ field: 'name', label: 'Nom', before: null, after: supplier.name }],
    });

    res.status(201).json({ ...supplier, id: supplier.id.toString() });
  })
);

/**
 * PATCH /api/suppliers/:id
 * Update supplier
 */
router.patch(
  '/:id',
  requirePermission('products'),
  validateParams(supplierIdSchema),
  validateBody(updateSupplierSchema),
  asyncHandler(async (req, res) => {
    const id = BigInt(req.params.id!);
    const before = await prisma.supplier.findUnique({ where: { id } });
    const supplier = await prisma.supplier.update({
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
      entity: 'Supplier',
      entityId: Number(supplier.id),
      message: `Modifié fournisseur "${supplier.name}"`,
      changes: [{ field: 'name', label: 'Nom', before: before?.name ?? null, after: supplier.name }],
    });

    res.json({ ...supplier, id: supplier.id.toString() });
  })
);

/**
 * DELETE /api/suppliers/:id
 * Delete supplier (only if no products)
 */
router.delete(
  '/:id',
  requirePermission('products'),
  validateParams(supplierIdSchema),
  asyncHandler(async (req, res) => {
    const supplierId = BigInt(req.params.id!);
    const supplier = await prisma.supplier.findUnique({
      where: { id: supplierId },
      include: { _count: { select: { products: true } } },
    });

    if (!supplier) throw BusinessError.notFound('Fournisseur');
    if (supplier._count.products > 0) {
      throw BusinessError.conflict('Impossible de supprimer: des produits utilisent ce fournisseur');
    }

    await prisma.supplier.delete({ where: { id: supplierId } });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'delete',
      entity: 'Supplier',
      entityId: Number(supplierId),
      message: `Supprimé fournisseur "${supplier.name}"`,
      changes: [{ field: 'name', label: 'Nom', before: supplier.name, after: null }],
    });

    res.json({ success: true });
  })
);

export default router;