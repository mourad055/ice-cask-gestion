import {
  calculateAvgCost,
  calculateCurrentStock,
  StockMovementInput,
} from '@icecask/shared/calculations/stock.js';
import { StockMovementType } from '@icecask/shared/constants.js';

export interface MovementRow {
  type: StockMovementType;
  qty: number;
  unitCost: bigint;
  occurredAt: Date;
}

/**
 * Calcule le stock actuel (somme des qty signées) et le PMP à partir des mouvements.
 * Délègue les règles métier aux fonctions pures de @icecask/shared.
 */
export function summarizeMovements(
  movements: MovementRow[],
  refCost: bigint = 0n
): { stock: number; avgCost: bigint; lastCost: bigint; hasMovements: boolean } {
  const inputs: StockMovementInput[] = movements.map((mv) => ({
    productId: 0,
    type: mv.type,
    qty: Number(mv.qty),
    unitCost: Number(mv.unitCost),
    occurredAt: mv.occurredAt.toISOString(),
  }));

  const stock = calculateCurrentStock(inputs);
  const avgCost = BigInt(calculateAvgCost(inputs, Number(refCost)));
  let lastCost = 0n;
  let hasMovements = false;

  for (const mv of movements) {
    if (mv.type === 'initial' || mv.type === 'reception') {
      hasMovements = true;
      if (mv.unitCost > 0n) {
        lastCost = mv.unitCost;
      }
    }
  }

  return { stock, avgCost, lastCost, hasMovements };
}
