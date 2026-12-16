/**
 * Routes d'authentification — PRD §9.1, §12, §13.
 * POST /auth/login, /auth/refresh, /auth/logout, /auth/unlock, /auth/recover-admin
 * GET /auth/me, PATCH /auth/password, POST /setup (premier admin)
 */

import { Router, Request, Response } from 'express';
import { prisma, writeAuditLog, generateAuditMessage, computeAuditDiff, AUDIT_FIELD_LABELS } from '../prisma/client.js';
import { verifyPassword, hashPassword, signAccessToken, signRefreshToken, hashRefreshToken, generateRecoveryCode, hashRecoveryCode, verifyRecoveryCode, extractRefreshToken, cookieOptions, accessCookieOptions } from '../utils/auth.js';
import { requireAuth, authRateLimit } from '../middleware/auth.js';
import { validateBody } from '../middleware/validation.js';
import { asyncHandler, BusinessError } from '../middleware/errorHandler.js';
import { loginSchema, changePasswordSchema, setupAdminSchema, recoverAdminSchema } from '@icecask/shared/schemas';
import { logger } from '../utils/logger.js';

const router = Router();

// Appliquer rate limiting sur toutes les routes auth
router.use(authRateLimit);

/**
 * POST /auth/login
 * Connexion par identifiant + mot de passe.
 * 5 échecs → attente 30s ; compte désactivé = refus.
 * Retourne access token (body) + refresh token (cookie httpOnly).
 */
router.post('/login',
  validateBody(loginSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { login, password, deviceId, deviceLabel } = req.body;
    const clientDeviceId = deviceId || req.deviceId || crypto.randomUUID();

    // Trouver l'utilisateur
    const user = await prisma.user.findUnique({ where: { login } });

    if (!user) {
      // Log échec (ne pas révéler si user existe)
      await writeAuditLog({
        userId: null,
        userName: login,
        role: null,
        deviceId: clientDeviceId,
        deviceLabel: deviceLabel || req.headers['user-agent'] || null,
        kind: 'login_fail',
        entity: 'User',
        entityId: null,
        message: `Échec de connexion pour "${login}" (utilisateur inexistant)`
      });

      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Identifiant ou mot de passe incorrect' });
      return;
    }

    // Vérifier compte actif
    if (!user.active) {
      await writeAuditLog({
        userId: Number(user.id),
        userName: user.login,
        role: user.role,
        deviceId: clientDeviceId,
        deviceLabel: deviceLabel || req.headers['user-agent'] || null,
        kind: 'login_fail',
        entity: 'User',
        entityId: Number(user.id),
        message: `Tentative de connexion sur compte désactivé : ${user.login}`
      });

      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Compte désactivé' });
      return;
    }

    // Vérifier verrouillage
    if (user.lockedUntil && new Date(user.lockedUntil) > new Date()) {
      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Compte temporairement verrouillé' });
      return;
    }

    // Vérifier mot de passe
    const valid = await verifyPassword(password, user.passwordHash);

    if (!valid) {
      // Incrémenter failedCount
      const newFailedCount = user.failedCount + 1;
      const updateData: any = { failedCount: newFailedCount };

      // Verrouiller après 5 échecs
      if (newFailedCount >= 5) {
        updateData.lockedUntil = new Date(Date.now() + 30 * 1000); // 30 secondes
      }

      await prisma.user.update({
        where: { id: user.id },
        data: updateData
      });

      await writeAuditLog({
        userId: Number(user.id),
        userName: user.login,
        role: user.role,
        deviceId: clientDeviceId,
        deviceLabel: deviceLabel || req.headers['user-agent'] || null,
        kind: 'login_fail',
        entity: 'User',
        entityId: Number(user.id),
        message: `Échec de connexion (${newFailedCount}/5)` + (newFailedCount >= 5 ? ' — compte verrouillé 30s' : '')
      });

      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Identifiant ou mot de passe incorrect' });
      return;
    }

    // Succès : reset failedCount, mettre à jour lastLoginAt
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedCount: 0,
        lockedUntil: null,
        lastLoginAt: new Date()
      }
    });

    // Générer tokens
    const accessToken = await signAccessToken({
      sub: user.id.toString(),
      login: user.login,
      role: user.role,
      deviceId: clientDeviceId
    });

    const refreshToken = await signRefreshToken({
      sub: user.id.toString(),
      login: user.login,
      role: user.role,
      deviceId: clientDeviceId
    });

    // Stocker refresh token hashé en base
    const refreshTokenHash = hashRefreshToken(refreshToken);
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: refreshTokenHash,
        deviceId: clientDeviceId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 jours
      }
    });

    // Cookies httpOnly
    res.cookie('refreshToken', refreshToken, cookieOptions);
    res.cookie('accessToken', accessToken, accessCookieOptions);

    // Audit
    await writeAuditLog({
      userId: Number(user.id),
      userName: user.login,
      role: user.role,
      deviceId: clientDeviceId,
      deviceLabel: deviceLabel || req.headers['user-agent'] || null,
      kind: 'login',
      entity: 'User',
      entityId: Number(user.id),
      message: `${user.name} (${user.login}) s'est connecté(e)`
    });

    logger.info({ userId: user.id, login: user.login }, 'User logged in');

    res.json({
      accessToken,
      user: {
        id: Number(user.id),
        login: user.login,
        name: user.name,
        role: user.role
      }
    });
  })
);

/**
 * POST /auth/refresh
 * Renouvelle le access token via refresh token (rotation).
 * Le refresh token utilisé est révoqué, un nouveau est émis.
 */
router.post('/refresh',
  asyncHandler(async (req: Request, res: Response) => {
    const refreshToken = extractRefreshToken(req);

    if (!refreshToken) {
      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Refresh token manquant' });
      return;
    }

    const refreshTokenHash = hashRefreshToken(refreshToken);

    // Trouver le token en base
    const storedToken = await prisma.refreshToken.findUnique({
      where: { tokenHash: refreshTokenHash },
      include: { user: true }
    });

    if (!storedToken || storedToken.revokedAt || storedToken.expiresAt < new Date()) {
      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Refresh token invalide ou expiré' });
      return;
    }

    if (!storedToken.user.active) {
      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Utilisateur inactif' });
      return;
    }

    // Révoquer l'ancien token
    await prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: { revokedAt: new Date() }
    });

    // Générer nouveaux tokens
    const newAccessToken = await signAccessToken({
      sub: storedToken.user.id.toString(),
      login: storedToken.user.login,
      role: storedToken.user.role,
      deviceId: storedToken.deviceId
    });

    const newRefreshToken = await signRefreshToken({
      sub: storedToken.user.id.toString(),
      login: storedToken.user.login,
      role: storedToken.user.role,
      deviceId: storedToken.deviceId
    });

    // Stocker nouveau refresh token
    const newRefreshTokenHash = hashRefreshToken(newRefreshToken);
    await prisma.refreshToken.create({
      data: {
        userId: storedToken.user.id,
        tokenHash: newRefreshTokenHash,
        deviceId: storedToken.deviceId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      }
    });

    // Cookies
    res.cookie('refreshToken', newRefreshToken, cookieOptions);
    res.cookie('accessToken', newAccessToken, accessCookieOptions);

    res.json({ accessToken: newAccessToken });
  })
);

/**
 * POST /auth/logout
 * Révoque le refresh token courant.
 */
router.post('/logout',
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const refreshToken = extractRefreshToken(req);

    if (refreshToken) {
      const refreshTokenHash = hashRefreshToken(refreshToken);
      await prisma.refreshToken.updateMany({
        where: { tokenHash: refreshTokenHash, userId: req.user!.id },
        data: { revokedAt: new Date() }
      });
    }

    // Clear cookies
    res.clearCookie('refreshToken', { ...cookieOptions, maxAge: 0 });
    res.clearCookie('accessToken', { ...accessCookieOptions, maxAge: 0 });

    await writeAuditLog({
      userId: req.user!.id,
      userName: req.user!.login,
      role: req.user!.role,
      deviceId: req.deviceId || null,
      deviceLabel: (Array.isArray(req.headers['user-agent']) ? req.headers['user-agent'][0] : req.headers['user-agent']) || null,
      kind: 'login',
      entity: 'User',
      entityId: req.user!.id,
      message: `${req.user!.name} s'est déconnecté(e)`
    });

    res.json({ message: 'Déconnexion réussie' });
  })
);

/**
 * GET /auth/me
 * Retourne l'utilisateur courant (depuis access token).
 */
router.get('/me',
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { id: true, login: true, name: true, role: true, active: true, lastLoginAt: true, createdAt: true }
    });

    if (!user) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Utilisateur non trouvé' });
      return;
    }

    res.json({
      id: Number(user.id),
      login: user.login,
      name: user.name,
      role: user.role,
      active: user.active,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt
    });
  })
);

/**
 * POST /auth/unlock
 * Déverrouillage de session (verrouillage auto).
 * Mot de passe ou "Ce n'est pas moi" (→ logout).
 * 5 échecs de déverrouillage = session fermée.
 */
router.post('/unlock',
  validateBody(z.object({
    login: z.string().min(1),
    password: z.string().min(1),
    deviceId: z.string().uuid().optional()
  })),
  asyncHandler(async (req: Request, res: Response) => {
    const { password, deviceId } = req.body;
    const clientDeviceId = deviceId || req.deviceId;

    // L'utilisateur doit être identifié via le access token (même expiré)
    // Pour simplifier, on demande le login en plus
    const { login } = req.body;
    if (!login) {
      res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Identifiant requis' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { login } });
    if (!user || !user.active) {
      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Utilisateur invalide' });
      return;
    }

    const valid = await verifyPassword(password, user.passwordHash);

    if (!valid) {
      // Incrémenter failedCount pour déverrouillage
      const newFailedCount = user.failedCount + 1;
      if (newFailedCount >= 5) {
        await prisma.user.update({
          where: { id: user.id },
          data: { failedCount: newFailedCount, lockedUntil: new Date(Date.now() + 30 * 1000) }
        });

        await writeAuditLog({
          userId: Number(user.id),
          userName: user.login,
          role: user.role,
          deviceId: clientDeviceId,
          deviceLabel: req.headers['user-agent'] || null,
          kind: 'lock',
          entity: 'User',
          entityId: Number(user.id),
          message: `5 échecs de déverrouillage — session fermée`
        });

        res.status(401).json({ code: 'UNAUTHORIZED', message: 'Trop d\'échecs, session fermée' });
        return;
      }

      await prisma.user.update({
        where: { id: user.id },
        data: { failedCount: newFailedCount }
      });

      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Mot de passe incorrect' });
      return;
    }

    // Succès
    await prisma.user.update({
      where: { id: user.id },
      data: { failedCount: 0, lockedUntil: null }
    });

    // Nouveau access token
    const accessToken = await signAccessToken({
      sub: user.id.toString(),
      login: user.login,
      role: user.role,
      deviceId: clientDeviceId
    });

    res.cookie('accessToken', accessToken, accessCookieOptions);

    await writeAuditLog({
      userId: Number(user.id),
      userName: user.login,
      role: user.role,
      deviceId: clientDeviceId,
      deviceLabel: req.headers['user-agent'] || null,
      kind: 'unlock',
      entity: 'User',
      entityId: Number(user.id),
      message: `${user.name} a déverrouillé sa session`
    });

    res.json({ accessToken, user: { id: Number(user.id), login: user.login, name: user.name, role: user.role } });
  })
);

/**
 * POST /auth/recover-admin
 * Réinitialisation mot de passe admin via code de secours (12 caractères).
 * L'ancien mot de passe cesse de fonctionner.
 */
router.post('/recover-admin',
  validateBody(recoverAdminSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { recoveryCode, newPassword } = req.body;

    // Trouver l'admin avec recoveryHash
    const admin = await prisma.user.findFirst({
      where: { role: 'admin', recoveryHash: { not: null } }
    });

    if (!admin || !admin.recoveryHash) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Aucun admin avec code de secours' });
      return;
    }

    const valid = await verifyRecoveryCode(recoveryCode, admin.recoveryHash);

    if (!valid) {
      await writeAuditLog({
        userId: Number(admin.id),
        userName: admin.login,
        role: admin.role,
        deviceId: req.deviceId || null,
        deviceLabel: req.headers['user-agent'] ? (Array.isArray(req.headers['user-agent']) ? req.headers['user-agent'][0] : req.headers['user-agent']) : null,
        kind: 'login_fail',
        entity: 'User',
        entityId: Number(admin.id),
        message: `Échec récupération admin (code secours invalide)`
      });

      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Code de secours invalide' });
      return;
    }

    // Nouveau hash mot de passe, invalider code secours (usage unique)
    const newPasswordHash = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: admin.id },
      data: { passwordHash: newPasswordHash, recoveryHash: null, failedCount: 0, lockedUntil: null }
    });

    // Révoquer tous les refresh tokens
    await prisma.refreshToken.updateMany({
      where: { userId: admin.id, revokedAt: null },
      data: { revokedAt: new Date() }
    });

    await writeAuditLog({
      userId: Number(admin.id),
      userName: admin.login,
      role: admin.role,
      deviceId: req.deviceId || null,
      deviceLabel: (Array.isArray(req.headers['user-agent']) ? req.headers['user-agent'][0] : req.headers['user-agent']) || null,
      kind: 'setting',
      entity: 'User',
      entityId: Number(admin.id),
      message: `Mot de passe admin réinitialisé via code de secours`
    });

    res.json({ message: 'Mot de passe réinitialisé avec succès' });
  })
);

/**
 * PATCH /auth/password
 * Changement de mot de passe (utilisateur connecté).
 */
router.patch('/password',
  requireAuth,
  validateBody(changePasswordSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { currentPassword, newPassword } = req.body;

    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Utilisateur non trouvé' });
      return;
    }

    const valid = await verifyPassword(currentPassword, user.passwordHash);
    if (!valid) {
      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Mot de passe actuel incorrect' });
      return;
    }

    const newPasswordHash = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newPasswordHash }
    });

    // Révoquer tous les refresh tokens (sécurité)
    await prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() }
    });

    await writeAuditLog({
      userId: Number(user.id),
      userName: user.login,
      role: user.role,
      deviceId: req.deviceId || null,
      deviceLabel: (Array.isArray(req.headers['user-agent']) ? req.headers['user-agent'][0] : req.headers['user-agent']) || null,
      kind: 'setting',
      entity: 'User',
      entityId: Number(user.id),
      message: `${user.name} a changé son mot de passe`
    });

    res.json({ message: 'Mot de passe modifié' });
  })
);

/**
 * POST /setup
 * Création du premier administrateur (une seule fois).
 * Génère un code de secours de 12 caractères affiché une seule fois.
 */
router.post('/setup',
  validateBody(setupAdminSchema),
  asyncHandler(async (req: Request, res: Response) => {
    // Vérifier qu'aucun utilisateur n'existe
    const userCount = await prisma.user.count();
    if (userCount > 0) {
      res.status(409).json({ code: 'CONFLICT', message: 'Installation déjà effectuée' });
      return;
    }

    const { login, name, password, recoveryCode: providedRecoveryCode } = req.body;

    const passwordHash = await hashPassword(password);
    const recoveryCode = providedRecoveryCode || generateRecoveryCode();
    const recoveryHash = await hashRecoveryCode(recoveryCode);

    const admin = await prisma.user.create({
      data: {
        login,
        name,
        role: 'admin',
        passwordHash,
        recoveryHash,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    });

    // Settings par défaut
    await prisma.settings.createMany({
      data: [
        { key: 'shop', value: { name: 'Ice & Cask', slogan: '', address: '', phone: '', email: '', niu: '', rccm: '' } },
        { key: 'invoiceNote', value: '' },
        { key: 'ticketNote', value: '' },
        { key: 'autoTicket', value: true },
        { key: 'bonusRate', value: 2 },
        { key: 'defaultMargin', value: 0.25 },
        { key: 'minDefault', value: 2 },
        { key: 'coverDays', value: 30 },
        { key: 'lockMin', value: 5 },
        { key: 'float', value: '0' },
        { key: 'opening', value: {} },
        { key: 'methods', value: ['cash', 'momo', 'om', 'bank', 'account'] }
      ]
    });

    // Catégories par défaut
    const defaultCategories = [
      'Vin rouge', 'Vin blanc', 'Vin rosé', 'Vin moelleux', 'Vin mousseux',
      'Champagne', 'Porto', 'Vin (assortiment)', 'Whisky', 'Whisky aromatisé',
      'Whisky français', 'Rhum', 'Gin', 'Vodka', 'Cognac / Brandy',
      'Liqueur', 'Coffrets cadeaux', 'Bière', 'Soft', 'Autre'
    ];

    for (let i = 0; i < defaultCategories.length; i++) {
      await prisma.category.create({
        data: { name: defaultCategories[i]!, sort: i, active: true }
      });
    }

    // Catégories de dépenses par défaut
    const defaultExpenseCategories = [
      { label: 'Loyer', accountCode: '622' },
      { label: 'Électricité/eau', accountCode: '605' },
      { label: 'Transport', accountCode: '618' },
      { label: 'Salaires', accountCode: '661' },
      { label: 'Impôts et taxes', accountCode: '641' },
      { label: 'Téléphone/internet', accountCode: '628' },
      { label: 'Entretien/réparations', accountCode: '624' },
      { label: 'Publicité', accountCode: '627' },
      { label: 'Frais bancaires/mobile money', accountCode: '631' },
      { label: 'Divers', accountCode: '658' }
    ];

    for (const cat of defaultExpenseCategories) {
      await prisma.expenseCategory.create({ data: { ...cat, active: true } });
    }

    await writeAuditLog({
      userId: Number(admin.id),
      userName: admin.login,
      role: admin.role,
      deviceId: req.deviceId || null,
      deviceLabel: (Array.isArray(req.headers['user-agent']) ? req.headers['user-agent'][0] : req.headers['user-agent']) || null,
      kind: 'create',
      entity: 'User',
      entityId: Number(admin.id),
      message: `Premier administrateur créé : ${admin.name} (${admin.login})`
    });

    logger.info({ adminId: admin.id }, 'First admin created');

    res.status(201).json({
      message: 'Installation terminée',
      recoveryCode: providedRecoveryCode ? undefined : recoveryCode // seulement si généré automatiquement
    });
  })
);

// Import z pour le schema unlock
import { z } from 'zod';

export default router;