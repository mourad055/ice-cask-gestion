/**
 * Calculs de vente — fonctions pures, testées unitairement.
 * PRD §8 : Vente (panier), bonus, remises, validation.
 * Utilisées par le serveur (vérité) et le client (aperçu/hors-ligne).
 */

import { bigIntString, SaleLineInput, CreateSaleInput } from '../schemas/index.js';
import { PaymentMethod, ERROR_CODES } from '../constants.js';

/** Ligne de vente avec coût figé (nombre, pas string) */
export interface SaleLineWithCost {
  productId: number;
  nameSnapshot: string;
  soldAs: 'unit' | 'pack';
  unitsPer: number;
  qty: number;
  unitPrice: string;
  unitCost: number;
}

/** Résultat des calculs de vente */
export interface SaleCalculationResult {
  subtotal: number;
  customerDiscount: number;
  extraDiscount: number;
  total: number;
  bonus: number;
  changeGiven: number;
  linesWithCost: SaleLineWithCost[];
  errors: string[];
}

/**
 * Calcule les totaux d'une vente à partir des lignes et paramètres.
 * Ne fait PAS de vérification de stock (avertissement seulement côté UI).
 * Le serveur DOIT recalculer et comparer avec le total envoyé.
 */
export function calculateSaleTotals(
  lines: SaleLineInput[],
  customerDiscountPct: number,
  extraDiscount: number,
  bonusRate: number,
  customerBonusEnabled: boolean,
  method: PaymentMethod,
  cashReceived: number
): SaleCalculationResult {
  const errors: string[] = [];

  // 1. Subtotal = Σ qty × unit_price × units_per
  let subtotal = 0;
  for (const line of lines) {
    const lineTotal = Number(line.unitPrice) * line.qty * line.unitsPer;
    subtotal += lineTotal;
  }

  // 2. Remise fidélité client = round(subtotal × discount_pct / 100)
  const customerDiscount = Math.round(subtotal * customerDiscountPct / 100);

  // 3. Remise exceptionnelle (bornée)
  const maxExtraDiscount = subtotal - customerDiscount;
  const boundedExtraDiscount = Math.max(0, Math.min(extraDiscount, maxExtraDiscount));
  if (extraDiscount !== boundedExtraDiscount) {
    errors.push(`Remise exceptionnelle plafonnée à ${maxExtraDiscount} FCFA`);
  }

  // 4. Total = subtotal - customer_discount - extra_discount
  const total = subtotal - customerDiscount - boundedExtraDiscount;

  // 5. Bonus = floor(total × bonusRate / 100) si client éligible
  let bonus = 0;
  if (customerBonusEnabled && bonusRate > 0) {
    bonus = Math.floor(total * bonusRate / 100);
  }

  // 6. Monnaie (espèces seulement)
  let changeGiven = 0;
  if (method === 'cash' && cashReceived > 0) {
    if (cashReceived < total) {
      errors.push(`Montant reçu (${cashReceived}) < total (${total})`);
    } else {
      changeGiven = cashReceived - total;
    }
  }

  // 7. Lignes avec coût figé (le serveur injecte avg_cost au moment de l'enregistrement)
  const linesWithCost: SaleLineWithCost[] = lines.map(line => ({
    productId: line.productId,
    nameSnapshot: line.nameSnapshot,
    soldAs: line.soldAs,
    unitsPer: line.unitsPer,
    qty: line.qty,
    unitPrice: line.unitPrice,
    unitCost: 0 // sera remplacé par le serveur avec avg_cost du produit
  }));

  return {
    subtotal,
    customerDiscount,
    extraDiscount: boundedExtraDiscount,
    total,
    bonus,
    changeGiven,
    linesWithCost,
    errors
  };
}

/**
 * Vérifie que le total envoyé par le client correspond au recalcul serveur.
 * Utilisé dans POST /sales pour rejeter les totaux incohérents (TOTAL_MISMATCH).
 */
export function verifySaleTotal(
  clientTotal: number,
  serverTotal: number,
  tolerance = 0 // FCFA, tolérance 0 par défaut
): { valid: boolean; error?: string } {
  if (Math.abs(clientTotal - serverTotal) > tolerance) {
    return {
      valid: false,
      error: `Total incohérent : client=${clientTotal}, serveur=${serverTotal} (${ERROR_CODES.TOTAL_MISMATCH})`
    };
  }
  return { valid: true };
}

/**
 * Calcule le bonus pour un total donné.
 * Fonction pure, exportée pour tests et réutilisation.
 */
export function calculateBonus(total: number, bonusRate: number, bonusEnabled: boolean): number {
  if (!bonusEnabled || bonusRate <= 0) return 0;
  return Math.floor(total * bonusRate / 100);
}

/**
 * Vérifie si un paiement sur compte est autorisé (plafond de découvert).
 * PRD §8 : solde - total ≥ -overdraft_limit
 */
export function canPayOnAccount(
  currentBalance: number,
  total: number,
  overdraftLimit: number
): { allowed: boolean; newBalance: number; error?: string } {
  const newBalance = currentBalance - total;
  if (newBalance < -overdraftLimit) {
    return {
      allowed: false,
      newBalance,
      error: `Plafond de découvert dépassé (solde serait ${newBalance}, limite ${-overdraftLimit}) (${ERROR_CODES.INSUFFICIENT_CREDIT})`
    };
  }
  return { allowed: true, newBalance };
}

/**
 * Calcule la marge d'une ligne de vente (prix - coût) × quantité.
 * Coût figé au moment de la vente.
 */
export function calculateLineMargin(unitPrice: number, unitCost: number, qty: number, unitsPer: number): number {
  return (unitPrice - unitCost) * qty * unitsPer;
}

/**
 * Calcule la marge totale d'une vente.
 */
export function calculateSaleMargin(lines: Array<{ unitPrice: number; unitCost: number; qty: number; unitsPer: number }>): number {
  return lines.reduce((sum, line) => sum + calculateLineMargin(line.unitPrice, line.unitCost, line.qty, line.unitsPer), 0);
}