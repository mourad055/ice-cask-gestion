import { Router } from 'express';
import { prisma } from '../prisma/client.js';
import { requirePermission } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = Router();

/**
 * GET /api/audit
 * Journal d'audit append-only (admin uniquement)
 */
router.get(
  '/',
  requirePermission('logs'),
  asyncHandler(async (req, res) => {
    const { from, to, userId, kind, q, hideNav } = req.query;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(200, Math.max(1, Number(req.query.pageSize || req.query.limit || 50)));

    const where: Record<string, unknown> = {};
    if (typeof userId === 'string' && userId) {
      where.userId = BigInt(userId);
    }
    if (typeof kind === 'string' && kind) {
      where.kind = kind;
    } else if (hideNav === 'true') {
      where.kind = { not: 'nav' };
    }
    if (typeof q === 'string' && q.trim()) {
      where.OR = [
        { message: { contains: q.trim() } },
        { userName: { contains: q.trim() } },
        { entity: { contains: q.trim() } },
      ];
    }
    if (typeof from === 'string' || typeof to === 'string') {
      const range: { gte?: Date; lte?: Date } = {};
      if (typeof from === 'string' && from) range.gte = new Date(`${from}T00:00:00.000Z`);
      if (typeof to === 'string' && to) range.lte = new Date(`${to}T23:59:59.999Z`);
      where.at = range;
    }

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { at: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.auditLog.count({ where }),
    ]);

    res.json({
      data: logs.map((l) => ({
        ...l,
        id: l.id.toString(),
        userId: l.userId?.toString() ?? null,
        entityId: l.entityId?.toString() ?? null,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  })
);

export default router;
