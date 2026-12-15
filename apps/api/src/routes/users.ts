/**
 * Routes utilisateurs (admin) — PRD §9.12 F-110.
 * GET/POST/PATCH /api/users, POST /api/users/:id/reset-password
 */

import { Router, Request, Response } from 'express';
import { prisma, writeAuditLog, computeAuditDiff } from '../prisma/client.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validation.js';
import { asyncHandler, BusinessError } from '../middleware/errorHandler.js';
import { createUserSchema, updateUserSchema, resetPasswordSchema } from '@icecask/shared/schemas';
import { hashPassword, generateRecoveryCode, hashRecoveryCode } from '../utils/auth.js';
import { logger } from '../utils/logger.js';
import { z } from 'zod';
import { AuthUser } from '@icecask/shared/permissions';

// Étendre Request localement pour inclure user et deviceId
interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  deviceId?: string;
}

const router = Router();

router.use(requireAuth);
router.use(requirePermission('users'));

/**
 * GET /api/users
 * Liste tous les utilisateurs (admin).
 */
router.get('/',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const users = await prisma.user.findMany({
      select: {
        id: true, login: true, name: true, role: true, active: true,
        lastLoginAt: true, createdAt: true, updatedAt: true
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(users.map(u => ({
      ...u,
      id: Number(u.id)
    })));
  })
);

/**
 * POST /api/users
 * Crée un nouvel utilisateur (admin).
 * Génère un mot de passe temporaire si non fourni.
 */
router.post('/',
  validateBody(createUserSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { login, name, role, password, active } = req.body;

    const passwordHash = await hashPassword(password);

    // Générer code de secours pour les admins
    let recoveryHash: string | null = null;
    if (role === 'admin') {
      const recoveryCode = generateRecoveryCode();
      recoveryHash = await hashRecoveryCode(recoveryCode);
    }

    const user = await prisma.user.create({
      data: {
        login,
        name,
        role,
        passwordHash,
        recoveryHash,
        active: active ?? true,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    });

    await writeAuditLog({
      userId: req.user!.id,
      userName: req.user!.login,
      role: req.user!.role,
      deviceId: req.deviceId || null,
      deviceLabel: req.headers['user-agent'] ? (Array.isArray(req.headers['user-agent']) ? req.headers['user-agent'][0] : req.headers['user-agent']) : null,
      kind: 'create',
      entity: 'User',
      entityId: Number(user.id),
      message: `${req.user!.name} a créé l'utilisateur ${user.name} (${user.login}) — rôle ${user.role}`
    });

    logger.info({ newUserId: user.id, createdBy: req.user!.id }, 'User created');

    res.status(201).json({
      id: Number(user.id),
      login: user.login,
      name: user.name,
      role: user.role,
      active: user.active,
      createdAt: user.createdAt
    });
  })
);

/**
 * PATCH /api/users/:id
 * Modifie un utilisateur (admin).
 * Ne permet pas de se modifier soi-même (rôle, active).
 */
router.patch('/:id',
  validateParams(z.object({ id: z.string().regex(/^\d+$/) })),
  validateBody(updateUserSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const targetId = BigInt(req.params.id!);
    const { name, role, active } = req.body;

    const target = await prisma.user.findUnique({ where: { id: targetId } });
    if (!target) {
      throw BusinessError.notFound('Utilisateur');
    }

    // Empêcher l'admin de se désactiver ou changer son propre rôle
    if (Number(target.id) === req.user!.id) {
      if (role !== undefined || active === false) {
        throw BusinessError.forbidden('Impossible de modifier son propre rôle ou de se désactiver');
      }
    }

    // Empêcher de supprimer le dernier admin
    if (target.role === 'admin' && role !== undefined && role !== 'admin') {
      const adminCount = await prisma.user.count({ where: { role: 'admin', active: true } });
      if (adminCount <= 1) {
        throw BusinessError.forbidden('Il doit rester au moins un administrateur actif');
      }
    }

    const before = { name: target.name, role: target.role, active: target.active };
    const data: any = {};
    if (name !== undefined) data.name = name;
    if (role !== undefined) data.role = role;
    if (active !== undefined) data.active = active;
    data.updatedAt = new Date();

    const user = await prisma.user.update({
      where: { id: targetId },
      data
    });

    await writeAuditLog({
      userId: req.user!.id,
      userName: req.user!.login,
      role: req.user!.role,
      deviceId: req.deviceId || null,
      deviceLabel: req.headers['user-agent'] ? (Array.isArray(req.headers['user-agent']) ? req.headers['user-agent'][0] : req.headers['user-agent']) : null,
      kind: 'update',
      entity: 'User',
      entityId: Number(target.id),
      message: `${req.user!.name} a modifié l'utilisateur ${target.name} (${target.login})`,
      changes: computeAuditDiff(before, { name: user.name, role: user.role, active: user.active }, {
        name: 'Nom', role: 'Rôle', active: 'Actif'
      })
    });

    res.json({
      id: Number(user.id),
      login: user.login,
      name: user.name,
      role: user.role,
      active: user.active,
      updatedAt: user.updatedAt
    });
  })
);

/**
 * POST /api/users/:id/reset-password
 * Réinitialise le mot de passe d'un utilisateur (admin).
 * Génère un mot de passe temporaire si non fourni.
 */
router.post('/:id/reset-password',
  validateParams(z.object({ id: z.string().regex(/^\d+$/) })),
  validateBody(resetPasswordSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const targetId = BigInt(req.params.id!);
    const { newPassword } = req.body;

    const target = await prisma.user.findUnique({ where: { id: targetId } });
    if (!target) {
      throw BusinessError.notFound('Utilisateur');
    }

    // Générer mot de passe temporaire si non fourni
    const tempPassword = newPassword || generateTempPassword();
    const passwordHash = await hashPassword(tempPassword);

    await prisma.user.update({
      where: { id: targetId },
      data: { passwordHash, failedCount: 0, lockedUntil: null, updatedAt: new Date() }
    });

    // Révoquer tous les refresh tokens
    await prisma.refreshToken.updateMany({
      where: { userId: targetId, revokedAt: null },
      data: { revokedAt: new Date() }
    });

    await writeAuditLog({
      userId: req.user!.id,
      userName: req.user!.login,
      role: req.user!.role,
      deviceId: req.deviceId || null,
      deviceLabel: req.headers['user-agent'] ? (Array.isArray(req.headers['user-agent']) ? req.headers['user-agent'][0] : req.headers['user-agent']) : null,
      kind: 'setting',
      entity: 'User',
      entityId: Number(target.id),
      message: `${req.user!.name} a réinitialisé le mot de passe de ${target.name} (${target.login})`
    });

    logger.info({ targetId: Number(targetId), by: req.user!.id }, 'Password reset');

    res.json({
      message: 'Mot de passe réinitialisé',
      temporaryPassword: newPassword ? undefined : tempPassword
    });
  })
);

/**
 * Génère un mot de passe temporaire lisible (12 caractères).
 */
function generateTempPassword(): string {
  const charset = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%';
  let password = '';
  for (let i = 0; i < 12; i++) {
    password += charset[Math.floor(Math.random() * charset.length)];
  }
  return password;
}

export default router;