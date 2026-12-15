/**
 * Calculs de stock et coût moyen pondéré (PMP) — fonctions pures.
 * PRD §8 : Stock et coût moyen, ajustements, inventaire, statuts d'affichage.
 * Le stock = SUM(stock_movements.qty) — jamais saisi directement.
 * avg_cost = Σ(qty_reçue × coût) / Σ qty_reçue sur toutes réceptions + stock initial.
 */

import { StockMovementType, AdjustmentReason } from '../constants.js';

export interface StockMovementInput {
  id?: number;
  productId: number;
  type: StockMovementType;
  reason?: AdjustmentReason | null;
  qty: number;              // signé : + entrée, - sortie
  unitCost: number;         // coût unitaire au moment du mouvement
  occurredAt: string;       // ISO 8601 UTC
}

export interface ProductStockState {
  productId: number;
  qty: number;              // stock actuel (peut être négatif)
  avgCost: number;          // coût moyen pondéré par unité
  refCost: number;          // coût de référence
  minStock: number | null;  // NULL = défaut settings
  movements: StockMovementInput[];
  onOrder: number;          // colis en commande × pack_size
  sold30d: number;          // unités vendues 30 derniers jours
}

/** Statut d'affichage stock — PRD §8 */
export type StockStatus = 'en_commande' | 'pas_en_stock' | 'rupture' | 'stock_bas' | 'ok';

export interface StockStatusResult {
  status: StockStatus;
  label: string;
  color: string; // pour UI
}

/**
 * Calcule le stock actuel à partir des mouvements.
 * Append-only : somme simple des qty signées.
 */
export function calculateCurrentStock(movements: StockMovementInput[]): number {
  return movements.reduce((sum, m) => sum + m.qty, 0);
}

/**
 * Calcule le coût moyen pondéré (PMP) — formule du prototype.
 * avg_cost = Σ(qty_reçue × coût) / Σ qty_reçue sur réceptions + stock initial.
 * Les SORTIES (ventes, ajustements négatifs) ne changent PAS le PMP.
 * Si aucune réception/stock initial : retourne refCost.
 */
export function calculateAvgCost(
  movements: StockMovementInput[],
  refCost: number
): number {
  let totalQty = 0;
  let totalValue = 0;

  for (const m of movements) {
    // Seules les ENTRÉES comptent pour le PMP
    if (m.type === 'initial' || m.type === 'reception') {
      if (m.qty > 0 && m.unitCost > 0) {
        totalQty += m.qty;
        totalValue += m.qty * m.unitCost;
      }
    }
    // Les sorties n'affectent pas le PMP (cumul historique)
  }

  if (totalQty === 0) return refCost;
  return Math.round(totalValue / totalQty); // arrondi à l'entier FCFA
}

/**
 * Met à jour le PMP après une nouvelle réception.
 * Utilisé dans la même transaction que l'insertion du mouvement de réception.
 * PRD : "maintenu dans la même transaction que la réception"
 */
export function updateAvgCostAfterReception(
  currentAvgCost: number,
  currentStockQty: number,  // stock AVANT la réception (peut être négatif)
  receptionQty: number,     // en unités (positif)
  receptionUnitCost: number,
  refCost: number
): number {
  // Si pas de stock antérieur ni réception précédente, le nouveau coût = receptionUnitCost
  if (currentStockQty <= 0 && currentAvgCost === refCost) {
    return receptionUnitCost;
  }

  // Sinon moyenne pondérée : (stock_actuel × avg_cost + réception × coût_réception) / (stock_actuel + réception)
  // Note : on utilise le stock AVANT réception (qui peut être négatif)
  // Mais le PMP ne doit pas devenir négatif ni aberrant
  const previousValue = Math.max(0, currentStockQty) * currentAvgCost;
  const receptionValue = receptionQty * receptionUnitCost;
  const newTotalQty = Math.max(0, currentStockQty) + receptionQty;

  if (newTotalQty === 0) return refCost;

  return Math.round((previousValue + receptionValue) / newTotalQty);
}

/**
 * Détermine le statut d'affichage du stock — PRD §8.
 * - En commande : stock ≤ 0 ET quantité en commande > 0
 * - Pas en stock : jamais de mouvement (stock = 0, pas de mouvement initial/réception)
 * - Rupture : stock ≤ 0
 * - Stock bas : stock ≤ min
 * - OK : sinon
 */
export function getStockStatus(state: ProductStockState, minDefault: number): StockStatusResult {
  const min = state.minStock ?? minDefault;
  const hasMovements = state.movements.some(m => m.type === 'initial' || m.type === 'reception');
  const qty = state.qty;
  const onOrderUnits = state.onOrder;

  if (qty <= 0 && onOrderUnits > 0) {
    return { status: 'en_commande', label: 'En commande', color: 'blue' };
  }
  if (!hasMovements) {
    return { status: 'pas_en_stock', label: 'Pas en stock', color: 'gray' };
  }
  if (qty <= 0) {
    return { status: 'rupture', label: 'Rupture', color: 'red' };
  }
  if (qty <= min) {
    return { status: 'stock_bas', label: 'Stock bas', color: 'orange' };
  }
  return { status: 'ok', label: 'OK', color: 'green' };
}

/**
 * Simplified version for when you just have stock qty and minStock.
 * Assumes hasMovements = true if stock > 0 or minStock > 0.
 */
export function getSimpleStockStatus(
  qty: number,
  minStock: number,
  hasMovements: boolean = true,
  onOrderUnits: number = 0
): StockStatusResult {
  const min = minStock > 0 ? minStock : 2; // fallback default

  if (qty <= 0 && onOrderUnits > 0) {
    return { status: 'en_commande', label: 'En commande', color: 'blue' };
  }
  if (!hasMovements) {
    return { status: 'pas_en_stock', label: 'Pas en stock', color: 'gray' };
  }
  if (qty <= 0) {
    return { status: 'rupture', label: 'Rupture', color: 'red' };
  }
  if (qty <= min) {
    return { status: 'stock_bas', label: 'Stock bas', color: 'orange' };
  }
  return { status: 'ok', label: 'OK', color: 'green' };
}

/**
 * Calcule la valeur du stock au coût et au prix de vente.
 */
export function calculateStockValue(
  qty: number,
  avgCost: number,
  salePrice: number
): { atCost: number; atPrice: number } {
  const atCost = qty * avgCost;
  const atPrice = qty * salePrice;
  return { atCost, atPrice };
}

/**
 * Calcule le besoin de réassort — PRD §8.
 * besoin = ceil(vendus_30j / 30 × coverDays)
 * cible = max(2 × min, besoin, 1)
 * suggestion = max(0, cible − stock − en_commande)
 * Résultat en COLIS (division par pack_size avec arrondi supérieur)
 */
export interface ReorderCalculation {
  need: number;           // en unités
  target: number;         // en unités
  suggestedUnits: number; // en unités
  suggestedPacks: number; // en colis (arrondi supérieur)
}

export function calculateReorderSuggestion(
  stock: number,
  minStock: number,
  onOrderUnits: number,
  sold30d: number,
  coverDays: number,
  packSize: number
): ReorderCalculation {
  const min = minStock > 0 ? minStock : 2; // fallback
  const besoin = Math.ceil((sold30d / 30) * coverDays);
  const cible = Math.max(2 * min, besoin, 1);
  const suggestedUnits = Math.max(0, cible - stock - onOrderUnits);
  const suggestedPacks = packSize > 0 ? Math.ceil(suggestedUnits / packSize) : 0;

  return {
    need: besoin,
    target: cible,
    suggestedUnits,
    suggestedPacks
  };
}

/**
 * Vérifie si un produit est concerné par le réassort.
 * PRD : "au moins un mouvement ET stock ≤ min"
 */
export function isReorderCandidate(state: ProductStockState, minDefault: number): boolean {
  const min = state.minStock ?? minDefault;
  const hasMovements = state.movements.some(m => m.type === 'initial' || m.type === 'reception');
  return hasMovements && state.qty <= min;
}

/**
 * Calcule le coût unitaire d'une réception (prix par colis / pack_size).
 * PRD : "mouvement reception au coût unit_cost_colis / pack_size"
 */
export function calculateReceptionUnitCost(packCost: number, packSize: number): number {
  if (packSize <= 0) return 0;
  return Math.round(packCost / packSize);
}

/**
 * Calcule les écarts de stock pour le compte de résultat.
 * PRD : "Σ (qty × coût) des ajustements hors initial (négatif en cas de casse, offert, vol…)"
 * Seuls les ajustements (type=adjustment) hors 'initial' comptent.
 * correction peut être positif ou négatif.
 */
export function calculateStockVariances(movements: StockMovementInput[]): number {
  let total = 0;
  for (const m of movements) {
    if (m.type === 'adjustment' && m.reason !== 'correction') {
      // casse, offert, vol, inventaire, retour : sorties négatives → écart négatif
      // qty est déjà signé (négatif pour sortie)
      total += m.qty * m.unitCost;
    } else if (m.type === 'adjustment' && m.reason === 'correction') {
      // correction : signe libre
      total += m.qty * m.unitCost;
    }
  }
  return total; // négatif = perte, positif = gain
}

/**
 * Génère les mouvements d'ajustement pour un inventaire.
 * Compare quantités comptées vs stock système, crée un mouvement par écart non nul.
 */
export interface InventoryAdjustment {
  productId: number;
  countedQty: number;
  systemQty: number;
  difference: number;       // counted - system
  unitCost: number;         // avg_cost actuel
  reason: AdjustmentReason; // 'inventaire'
}

export function generateInventoryAdjustments(
  items: Array<{ productId: number; countedQty: number; systemQty: number; avgCost: number }>
): InventoryAdjustment[] {
  return items
    .filter(item => item.countedQty !== item.systemQty)
    .map(item => ({
      productId: item.productId,
      countedQty: item.countedQty,
      systemQty: item.systemQty,
      difference: item.countedQty - item.systemQty,
      unitCost: item.avgCost,
      reason: 'inventaire' as AdjustmentReason
    }));
}