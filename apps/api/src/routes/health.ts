/**
 * Routes de santé et pilotage — PRD §12, §15.
 * GET /api/health, GET /api/events (SSE), GET /api/backup, POST /api/restore
 */

import { Router, Request, Response } from 'express';
import { prisma } from '../prisma/client.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { logger } from '../utils/logger.js';
import SseChannel from 'sse-channel';
import { AuthUser } from '@icecask/shared/permissions';

// Étendre Request localement pour inclure user et deviceId
interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  deviceId?: string;
}

// Canal SSE global pour invalider le cache React Query
export const sseChannel = new SseChannel({ cors: { origins: ['*'] } });

const router = Router();

/**
 * GET /api/health
 * Vérification santé API + base de données.
 * Utilisé par Docker healthcheck et monitoring.
 */
router.get('/health',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      // Test connexion DB
      await prisma.$queryRaw`SELECT 1`;
      const migrations = await prisma.$queryRaw<{ migration_name: string }[]>`
        SELECT migration_name FROM _prisma_migrations ORDER BY finished_at DESC LIMIT 1
      `;

      res.json({
        status: 'ok',
        db: true,
        migrations: migrations.length,
        timestamp: new Date().toISOString(),
        version: process.env.npm_package_version || '0.0.0'
      });
    } catch (error) {
      logger.error({ err: error }, 'Health check failed');
      res.status(503).json({
        status: 'error',
        db: false,
        message: 'Base de données inaccessible'
      });
    }
  })
);

/**
 * GET /api/events
 * Server-Sent Events pour temps réel.
 * Envoie des événements pour invalider le cache React Query côté client.
 * PRD : SSE qui invalide le cache React Query.
 */
router.get('/events',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    // Headers SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // Disable nginx buffering

    // Ajouter le client au canal
    const clientId = `${req.user!.id}-${req.deviceId || 'unknown'}`;
    sseChannel.addClient(res, clientId);

    // Envoyer un événement de connexion
    res.write(`data: ${JSON.stringify({ type: 'connected', clientId })}\n\n`);

    // Heartbeat toutes les 30s
    const heartbeat = setInterval(() => {
      res.write(`: heartbeat\n\n`);
    }, 30000);

    // Nettoyage à la déconnexion
    req.on('close', () => {
      clearInterval(heartbeat);
      sseChannel.removeClient(clientId);
    });
  })
);

/**
 * POST /api/events/emit
 * Émet un événement SSE (internel, pour les autres routes).
 * Body: { event: string, data: any, targetUsers?: number[] }
 */
router.post('/events/emit',
  requireAuth,
  requirePermission('settings'), // admin seulement pour tester
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { event, data, targetUsers } = req.body;

    const payload = JSON.stringify({ type: event, data, timestamp: new Date().toISOString() });

    if (targetUsers && targetUsers.length > 0) {
      // Envoyer seulement aux utilisateurs ciblés
      for (const userId of targetUsers) {
        sseChannel.send(`data: ${payload}\n\n`, `${userId}`);
      }
    } else {
      // Broadcast à tous
      sseChannel.send(`data: ${payload}\n\n`, undefined);
    }

    res.json({ sent: true });
  })
);

/**
 * GET /api/backup
 * Télécharge un export JSON complet (admin).
 * PRD §9.12 F-113.
 */
router.get('/backup',
  requireAuth,
  requirePermission('settings'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    // Récupérer toutes les données
    const [
      users, categories, suppliers, products,
      customers, sales, saleLines, stockMovements,
      purchaseOrders, poLines, poReceptions, poReceptionItems, supplierPayments,
      expenseCategories, expenses, cashClosures, auditLogs, settings
    ] = await Promise.all([
      prisma.user.findMany({ select: { id: true, login: true, name: true, role: true, active: true, createdAt: true } }),
      prisma.category.findMany(),
      prisma.supplier.findMany(),
      prisma.product.findMany(),
      prisma.customer.findMany(),
      prisma.sale.findMany(),
      prisma.saleLine.findMany(),
      prisma.stockMovement.findMany(),
      prisma.purchaseOrder.findMany(),
      prisma.purchaseOrderLine.findMany(),
      prisma.pOReception.findMany(),
      prisma.pOReceptionItem.findMany(),
      prisma.supplierPayment.findMany(),
      prisma.expenseCategory.findMany(),
      prisma.expense.findMany(),
      prisma.cashClosure.findMany(),
      prisma.auditLog.findMany(),
      prisma.settings.findMany()
    ]);

    const exportData = {
      app: 'icecask',
      version: 1,
      exportedAt: new Date().toISOString(),
      exportedBy: req.user!.login,
      users: users.map(u => ({ ...u, id: Number(u.id) })),
      categories,
      suppliers,
      products,
      customers,
      sales: sales.map(s => ({ ...s, id: Number(s.id), customerId: s.customerId ? Number(s.customerId) : null, userId: Number(s.userId) })),
      saleLines: saleLines.map(l => ({ ...l, id: Number(l.id), saleId: Number(l.saleId), productId: Number(l.productId) })),
      stockMovements: stockMovements.map(m => ({ ...m, id: Number(m.id), productId: Number(m.productId), userId: Number(m.userId) })),
      purchaseOrders: purchaseOrders.map(p => ({ ...p, id: Number(p.id), supplierId: p.supplierId ? Number(p.supplierId) : null, createdBy: Number(p.createdBy) })),
      purchaseOrderLines: poLines.map(l => ({ ...l, id: Number(l.id), poId: Number(l.poId), productId: Number(l.productId) })),
      poReceptions: poReceptions.map(r => ({ ...r, id: Number(r.id), poId: Number(r.poId), userId: Number(r.userId) })),
      poReceptionItems: poReceptionItems.map(i => ({ ...i, receptionId: Number(i.receptionId), lineId: Number(i.lineId) })),
      supplierPayments: supplierPayments.map(p => ({ ...p, id: Number(p.id), poId: Number(p.poId), userId: Number(p.userId) })),
      expenseCategories,
      expenses: expenses.map(e => ({ ...e, id: Number(e.id), categoryId: Number(e.categoryId), createdBy: Number(e.createdBy), validatedBy: e.validatedBy ? Number(e.validatedBy) : null })),
      cashClosures: cashClosures.map(c => ({ ...c, id: Number(c.id), userId: Number(c.userId), reopenedBy: c.reopenedBy ? Number(c.reopenedBy) : null })),
      auditLogs: auditLogs.map(a => ({ ...a, id: Number(a.id), userId: a.userId ? Number(a.userId) : null, entityId: a.entityId ? Number(a.entityId) : null })),
      settings: settings.reduce((acc, s) => { acc[s.key] = s.value; return acc; }, {} as Record<string, unknown>)
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="icecask-backup-${new Date().toISOString().split('T')[0]}.json"`);
    res.send(JSON.stringify(exportData, null, 2));

    await prisma.auditLog.create({
      data: {
        at: new Date(),
        userId: req.user!.id,
        userName: req.user!.login,
        role: req.user!.role,
        deviceId: req.deviceId || null,
        deviceLabel: (Array.isArray(req.headers['user-agent']) ? req.headers['user-agent'][0] : req.headers['user-agent']) || null,
        kind: 'doc',
        entity: 'Backup',
        entityId: null,
        message: `${req.user!.name} a téléchargé une sauvegarde complète`
      }
    });
  })
);

/**
 * POST /api/restore
 * Restaure depuis un export JSON (admin).
 * PRD §9.12 F-113.
 */
router.post('/restore',
  requireAuth,
  requirePermission('settings'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    // Pour l'instant, retourne non implémenté
    // L'implémentation complète nécessite une transaction complexe
    // et la gestion des IDs (BigInt) et contraintes FK
    res.status(501).json({
      code: 'NOT_IMPLEMENTED',
      message: 'Restauration non implémentée en V1 — utiliser mysqldump / CLI import:legacy'
    });
  })
);

export default router;