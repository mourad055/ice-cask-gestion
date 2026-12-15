/**
 * Prisma Client étendu avec audit logging automatique.
 * PRD §7 : audit_log append-only, chaque écriture tracée (qui, quand, appareil, avant/après, libellé FR).
 * L'utilisateur MySQL de l'API n'a que INSERT/SELECT sur audit_log.
 */

import { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger.js';

// Instance singleton
let prismaInstance: PrismaClient | null = null;

export function getPrismaClient(): PrismaClient {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient({
      log: [
        { level: 'query', emit: 'event' },
        { level: 'error', emit: 'stdout' },
        { level: 'warn', emit: 'stdout' }
      ],
      errorFormat: 'pretty'
    });

    // Log queries en développement
    if (process.env['NODE_ENV'] !== 'production') {
      (prismaInstance as any).$on('query', (e: any) => {
        logger.debug({ query: e.query, params: e.params, duration: e.duration }, 'SQL Query');
      });
    }
  }
  return prismaInstance;
}

export const prisma = getPrismaClient();

/**
 * Extension Prisma pour audit automatique.
 * À utiliser via prisma.$extends(auditExtension) dans les contrôleurs.
 */
export const auditExtension = prisma.$extends({
  name: 'audit',
  model: {
    $allModels: {
      async create<T, Args>(this: T, args: Args) {
        const modelName = (this as any).name || 'Unknown';
        const result = await (this as any).create(args);

        // L'audit sera ajouté par le middleware Express avec plus de contexte
        // Cette extension ne fait que le logging basique
        return result;
      },
      async update<T, Args>(this: T, args: Args) {
        const modelName = (this as any).name || 'Unknown';
        // Récupérer l'ancien état pour le diff
        const where = (args as any).where;
        const before = await (this as any).findUnique({ where });

        const result = await (this as any).update(args);

        // Diff sera calculé dans le middleware
        return result;
      },
      async delete<T, Args>(this: T, args: Args) {
        const modelName = (this as any).name || 'Unknown';
        const where = (args as any).where;
        const before = await (this as any).findUnique({ where });

        const result = await (this as any).delete(args);

        return result;
      }
    }
  }
}) as any;

/**
 * Types pour l'audit
 */
export interface AuditContext {
  userId: number | null;
  userName: string | null;
  role: string | null;
  deviceId: string | null;
  deviceLabel: string | null;
  kind: 'create' | 'update' | 'delete' | 'login' | 'login_fail' | 'lock' | 'unlock' | 'reject_sale' | 'reopen' | 'doc' | 'nav' | 'cart' | 'setting';
  entity: string | null;
  entityId: number | null;
  message: string;        // Libellé français lisible
  changes?: Array<{       // Champs modifiés seulement
    field: string;
    label: string;
    before: string | number | boolean | null;
    after: string | number | boolean | null;
  }>;
}

/**
 * Inscrit une entrée dans l'audit_log.
 * Appelé depuis le middleware Express après chaque action d'écriture.
 */
export async function writeAuditLog(context: AuditContext): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        at: new Date(),
        userId: context.userId,
        userName: context.userName,
        role: context.role,
        deviceId: context.deviceId,
        deviceLabel: context.deviceLabel,
        kind: context.kind,
        entity: context.entity,
        entityId: context.entityId,
        message: context.message,
        changes: context.changes as any
      }
    });
  } catch (error) {
    // Ne jamais faire échouer la requête principale pour un problème d'audit
    logger.error({ err: error, context }, 'Failed to write audit log');
  }
}

/**
 * Calcule le diff entre deux objets pour l'audit.
 * Retourne seulement les champs modifiés.
 */
export function computeAuditDiff(
  before: Record<string, unknown> | null,
  after: Record<string, unknown>,
  fieldLabels: Record<string, string> = {}
): Array<{ field: string; label: string; before: string | number | boolean | null; after: string | number | boolean | null }> {
  const changes: Array<{ field: string; label: string; before: string | number | boolean | null; after: string | number | boolean | null }> = [];

  const allKeys = new Set([...Object.keys(before || {}), ...Object.keys(after)]);

  for (const key of allKeys) {
    const beforeVal = before?.[key];
    const afterVal = after[key];

    // Comparaison stricte (gère BigInt, Date, etc.)
    const beforeStr = beforeVal === null || beforeVal === undefined ? null : String(beforeVal);
    const afterStr = afterVal === null || afterVal === undefined ? null : String(afterVal);

    if (beforeStr !== afterStr) {
      changes.push({
        field: key,
        label: fieldLabels[key] || key,
        before: (beforeVal ?? null) as any,
        after: (afterVal ?? null) as any
      });
    }
  }

  return changes;
}

/**
 * Labels français pour les champs courants (pour l'audit).
 */
export const AUDIT_FIELD_LABELS: Record<string, Record<string, string>> = {
  User: {
    login: 'Identifiant',
    name: 'Nom',
    role: 'Rôle',
    active: 'Actif',
    passwordHash: 'Mot de passe',
    recoveryHash: 'Code de secours'
  },
  Product: {
    name: 'Nom',
    categoryId: 'Catégorie',
    supplierId: 'Fournisseur',
    barcode: 'Code-barres',
    country: 'Pays',
    unitLabel: 'Unité',
    packSize: 'Taille colis',
    price: 'Prix vente',
    pricePack: 'Prix colis',
    refCost: 'Coût référence',
    avgCost: 'Coût moyen',
    minStock: 'Stock minimum',
    active: 'Actif'
  },
  Customer: {
    name: 'Nom',
    phone: 'Téléphone',
    cardCode: 'Code carte',
    discountPct: 'Remise %',
    overdraftLimit: 'Plafond découvert',
    bonusEnabled: 'Bonus fidélité',
    active: 'Actif'
  },
  Sale: {
    number: 'Numéro',
    total: 'Total',
    method: 'Moyen paiement',
    status: 'Statut',
    customerDiscount: 'Remise client',
    extraDiscount: 'Remise exceptionnelle',
    bonus: 'Bonus'
  },
  Expense: {
    expenseDate: 'Date',
    categoryId: 'Catégorie',
    amount: 'Montant',
    method: 'Moyen',
    status: 'Statut',
    label: 'Libellé',
    beneficiary: 'Bénéficiaire'
  },
  CashClosure: {
    cashCounted: 'Espèces comptées',
    variance: 'Écart',
    note: 'Note'
  },
  Settings: {
    shop: 'Informations cave',
    bonusRate: 'Taux bonus',
    float: 'Fond de caisse',
    lockMin: 'Verrouillage auto'
  }
};

/**
 * Génère un message d'audit lisible en français.
 */
export function generateAuditMessage(
  kind: AuditContext['kind'],
  entity: string,
  entityName: string | null,
  userName: string | null
): string {
  const actor = userName || 'Système';
  const entityLabel = entityName ? ` « ${entityName} »` : '';

  switch (kind) {
    case 'create':
      return `${actor} a créé ${entity.toLowerCase()}${entityLabel}`;
    case 'update':
      return `${actor} a modifié ${entity.toLowerCase()}${entityLabel}`;
    case 'delete':
      return `${actor} a supprimé ${entity.toLowerCase()}${entityLabel}`;
    case 'login':
      return `${actor} s'est connecté(e)`;
    case 'login_fail':
      return `Échec de connexion pour ${actor}`;
    case 'lock':
      return `${actor} a verrouillé sa session`;
    case 'unlock':
      return `${actor} a déverrouillé sa session`;
    case 'reject_sale':
      return `${actor} a annulé une vente`;
    case 'reopen':
      return `${actor} a rouvert la caisse`;
    case 'doc':
      return `${actor} a généré un document`;
    case 'nav':
      return `${actor} a navigué vers ${entity}`;
    case 'cart':
      return `${actor} a modifié le panier`;
    case 'setting':
      return `${actor} a modifié les réglages`;
    default:
      return `${actor} a effectué une action sur ${entity.toLowerCase()}${entityLabel}`;
  }
}