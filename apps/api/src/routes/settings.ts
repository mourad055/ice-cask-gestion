/**
 * Routes des réglages — PRD §9.12, §12.
 * GET/PATCH /api/settings
 */

import { Router, Request, Response } from 'express';
import { prisma, writeAuditLog, computeAuditDiff } from '../prisma/client.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { validateBody } from '../middleware/validation.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { settingsSchema } from '@icecask/shared/schemas';
import { logger } from '../utils/logger.js';
import { AuthUser } from '@icecask/shared/permissions';

// Étendre Request localement pour inclure user et deviceId
interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  deviceId?: string;
}

const router = Router();

// Toutes les routes nécessitent auth + permission settings (admin seulement)
router.use(requireAuth);
router.use(requirePermission('settings'));

/**
 * GET /api/settings
 * Retourne tous les réglages fusionnés.
 */
router.get('/',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const settings = await prisma.settings.findMany();
    const merged = settings.reduce((acc, s) => {
      acc[s.key] = s.value;
      return acc;
    }, {} as Record<string, unknown>);

    res.json(merged);
  })
);

/**
 * PATCH /api/settings
 * Met à jour un ou plusieurs réglages.
 * Valide avec settingsSchema (partiel).
 */
router.patch('/',
  validateBody(settingsSchema.partial()),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const updates = req.body as Record<string, unknown>;

    for (const [key, value] of Object.entries(updates)) {
      const before = await prisma.settings.findUnique({ where: { key } });

      await prisma.settings.upsert({
        where: { key },
        update: { value: value as any, updatedAt: new Date() },
        create: { key, value: value as any }
      });

      // Audit
      await writeAuditLog({
        userId: req.user!.id,
        userName: req.user!.login,
        role: req.user!.role,
        deviceId: req.deviceId || null,
        deviceLabel: req.headers['user-agent'] ? (Array.isArray(req.headers['user-agent']) ? req.headers['user-agent'][0] : req.headers['user-agent']) : null,
        kind: 'setting',
        entity: 'Settings',
        entityId: null,
        message: `${req.user!.name} a modifié le réglage « ${key} »`,
        changes: computeAuditDiff(
          before?.value as Record<string, unknown> || null,
          value as Record<string, unknown>
        )
      });
    }

    // Retourner les settings mis à jour
    const settings = await prisma.settings.findMany();
    const merged = settings.reduce((acc, s) => {
      acc[s.key] = s.value;
      return acc;
    }, {} as Record<string, unknown>);

    logger.info({ updatedKeys: Object.keys(updates), userId: req.user!.id }, 'Settings updated');

    res.json(merged);
  })
);

export default router;