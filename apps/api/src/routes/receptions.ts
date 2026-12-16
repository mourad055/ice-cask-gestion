import { Router } from 'express';
import { prisma } from '../prisma/client.js';
import { requirePermission } from '../middleware/auth.js';
import { validateBody } from '../middleware/validation.js';
import { BusinessError, asyncHandler } from '../middleware/errorHandler.js';
import {
  createReceptionSchema,
  ReceptionLineInput,
} from '@icecask/shared/schemas';
import { writeAuditLog } from '../prisma/client.js';
import { updateAvgCostAfterReception } from '@icecask/shared/calculations/stock.js';

const router = Router();

router.use(requirePermission('products'));

/**
 * POST /api/receptions
 * Create simplified supplier reception (stock entry with cost)
 * Updates average cost (PMP) for each product
 */
router.post(
  '/',
  validateBody(createReceptionSchema),
  asyncHandler(async (req, res) => {
    const { supplierId, supplierName, receptionDate, reference, note, lines, clientUuid } = req.body;

    // Idempotency check if clientUuid provided
    if (clientUuid) {
      const existing = await prisma.stockMovement.findUnique({ where: { clientUuid } });
      if (existing) {
        return res.status(200).json({ data: [], duplicate: true });
      }
    }

    // If supplierId provided, verify it exists
    if (supplierId) {
      const supplier = await prisma.supplier.findUnique({ where: { id: BigInt(supplierId) } });
      if (!supplier) throw BusinessError.notFound('Fournisseur');
    }

    // Verify all products exist
    const uniqueProductIds = Array.from(
      new Set<bigint>(lines.map((l: ReceptionLineInput) => BigInt(l.productId)))
    );
    const products = await prisma.product.findMany({
      where: { id: { in: uniqueProductIds } },
      select: { id: true, name: true, avgCost: true, refCost: true },
    });

    if (products.length !== uniqueProductIds.length) {
      throw BusinessError.notFound('Un ou plusieurs produits introuvables');
    }

    // Create stock movements for each line in a transaction
    const results = await prisma.$transaction(async (tx) => {
      const createdMovements = [];
      let clientUuidUsed = false;

      for (const line of lines) {
        const productId = BigInt(line.productId);
        const qty = line.qty;
        const unitCost = BigInt(line.unitCost);

        const product = products.find((p) => p.id === productId)!;

        // Get current stock for PMP calculation
        const currentStockAgg = await tx.stockMovement.aggregate({
          where: { productId },
          _sum: { qty: true },
        });
        const currentStock = Number(currentStockAgg._sum.qty || 0);
        const currentAvgCost = Number(product.avgCost);
        const refCost = Number(product.refCost);

        // Create stock movement (reason is null for 'reception' type)
        const movement = await tx.stockMovement.create({
          data: {
            productId,
            type: 'reception',
            reason: null,
            qty,
            unitCost,
            userId: req.user!.id,
            deviceId: req.deviceId,
            clientUuid: !clientUuidUsed && clientUuid ? clientUuid : null,
            note: note || `Réception${supplierName ? ` de ${supplierName}` : ''}${reference ? ` (${reference})` : ''}`,
            occurredAt: new Date(receptionDate),
          },
        });
        clientUuidUsed = true;

        // Update product avgCost (PMP)
        const newAvgCost = updateAvgCostAfterReception(
          currentAvgCost,
          currentStock,
          qty,
          Number(unitCost),
          refCost
        );

        await tx.product.update({
          where: { id: productId },
          data: { avgCost: BigInt(newAvgCost) },
        });
        product.avgCost = BigInt(newAvgCost);

        createdMovements.push({
          ...movement,
          id: movement.id.toString(),
          productId: movement.productId.toString(),
          userId: movement.userId.toString(),
          unitCost: movement.unitCost.toString(),
          qty: Number(movement.qty),
          productName: product.name,
        });
      }

      return createdMovements;
    });

    await writeAuditLog({
      userId: Number(req.user!.id),
      userName: req.user!.name,
      role: req.user!.role,
      deviceId: req.deviceId ?? null,
      deviceLabel: req.deviceId ? 'Device' : null,
      kind: 'create',
      entity: 'StockMovement',
      entityId: null,
      message: `Réception fournisseur: ${results.length} lignes créées${supplierName ? ` (${supplierName})` : ''}`,
      changes: [
        { field: 'lines', label: 'Lignes', before: 0, after: results.length },
        { field: 'supplier', label: 'Fournisseur', before: null, after: supplierName ?? 'N/A' },
      ],
    });

    res.status(201).json({ data: results });
  })
);

export default router;