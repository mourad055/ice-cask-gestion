/**
 * Constantes partagées — source unique pour la matrice de permissions, rôles, statuts, etc.
 * Toutes les valeurs sont synchronisées avec le PRD §6, §7, §8.
 */

export const ROLES = [
  'admin',
  'gestionnaire',
  'stock',
  'comptable',
  'vendeur'
] as const;

export type Role = (typeof ROLES)[number];

export const PERMISSION_KEYS = [
  'sell',
  'allSales',
  'cancelSale',
  'priceEdit',
  'products',
  'inventory',
  'receive',
  'orders',
  'payOrder',
  'seeCosts',
  'custTerms',
  'deposit',
  'withdraw',
  'delPayment',
  'expenses',
  'expValidate',
  'closuresAll',
  'closuresInbox',
  'reopenAny',
  'export',
  'logs',
  'users',
  'settings'
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

/** Matrice permissions × rôles — PRD §6 */
export const PERMISSION_MATRIX: Record<PermissionKey, Role[]> = {
  sell: ['admin', 'gestionnaire', 'vendeur'],
  allSales: ['admin', 'gestionnaire', 'comptable'],
  cancelSale: ['admin', 'gestionnaire'],
  priceEdit: ['admin', 'gestionnaire'],
  products: ['admin', 'stock'],
  inventory: ['admin', 'stock'],
  receive: ['admin', 'stock'],
  orders: ['admin', 'gestionnaire', 'stock'],
  payOrder: ['admin', 'gestionnaire'],
  seeCosts: ['admin', 'gestionnaire', 'comptable', 'stock'],
  custTerms: ['admin', 'gestionnaire'],
  deposit: ['admin', 'gestionnaire', 'vendeur'],
  withdraw: ['admin', 'gestionnaire'],
  delPayment: ['admin'],
  expenses: ['admin', 'gestionnaire'],
  expValidate: ['admin', 'comptable'],
  closuresAll: ['admin', 'gestionnaire', 'comptable'],
  closuresInbox: ['admin', 'gestionnaire'],
  reopenAny: ['admin', 'gestionnaire'],
  export: ['admin', 'comptable'],
  logs: ['admin'],
  users: ['admin'],
  settings: ['admin']
};

/** Vérifie si un rôle a une permission */
export function hasPermission(role: Role, permission: PermissionKey): boolean {
  return PERMISSION_MATRIX[permission].includes(role);
}

/** Écrans visibles par rôle — PRD §6 */
export const ROLE_VIEWS: Record<Role, string[]> = {
  admin: ['accueil', 'vendre', 'ventes', 'stock', 'achats', 'clients', 'depenses', 'comptabilite', 'clotures', 'journal', 'reglages'],
  gestionnaire: ['accueil', 'vendre', 'ventes', 'stock', 'achats', 'clients', 'depenses', 'clotures'],
  stock: ['stock', 'achats'],
  comptable: ['accueil', 'ventes', 'clients', 'depenses', 'comptabilite', 'clotures'],
  vendeur: ['vendre', 'ventes', 'clients', 'clotures']
};

/** Méthodes de paiement — PRD §7, §8 */
export const PAYMENT_METHODS = ['cash', 'momo', 'om', 'bank', 'account'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Statuts de vente — PRD §7 */
export const SALE_STATUS = ['ok', 'cancelled'] as const;
export type SaleStatus = (typeof SALE_STATUS)[number];

/** Types de mouvement de stock — PRD §7 */
export const STOCK_MOVEMENT_TYPES = ['initial', 'reception', 'sale', 'sale_cancel', 'adjustment'] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

/** Motifs d'ajustement — PRD §8 */
export const ADJUSTMENT_REASONS = ['casse', 'offert', 'vol', 'inventaire', 'retour', 'correction'] as const;
export type AdjustmentReason = (typeof ADJUSTMENT_REASONS)[number];

/** Types de ligne de vente — PRD §7 */
export const SOLD_AS = ['unit', 'pack'] as const;
export type SoldAs = (typeof SOLD_AS)[number];

/** Types de compte client — PRD §7 */
export const CUSTOMER_LEDGER_TYPES = ['deposit', 'withdrawal', 'account_sale', 'loyalty_bonus', 'sale_cancel', 'reversal'] as const;
export type CustomerLedgerType = (typeof CUSTOMER_LEDGER_TYPES)[number];

/** Statuts de bon de commande — PRD §7 */
export const PO_STATUS = ['draft', 'ordered', 'cancelled'] as const;
export type POStatus = (typeof PO_STATUS)[number];

/** Statuts de dépense — PRD §8 */
export const EXPENSE_STATUS = ['pending', 'validated', 'rejected'] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUS)[number];

/** Motifs de réouverture de caisse — PRD §8 */
export const REOPEN_REASONS = [
  'client_arrive_apres_cloture',
  'vente_oubliee',
  'depot_client_oublie',
  'cloture_trop_tot',
  'autre'
] as const;
export type ReopenReason = (typeof REOPEN_REASONS)[number];

/** Types d'audit — PRD §7 */
export const AUDIT_KINDS = [
  'create', 'update', 'delete',
  'login', 'login_fail', 'lock', 'unlock',
  'reject_sale', 'reopen', 'doc', 'nav', 'cart', 'setting'
] as const;
export type AuditKind = (typeof AUDIT_KINDS)[number];

/** Catégories de dépenses par défaut — PRD §8 */
export const DEFAULT_EXPENSE_CATEGORIES = [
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
] as const;

/** Catégories de produits par défaut — PRD §8 */
export const DEFAULT_PRODUCT_CATEGORIES = [
  'Vin rouge', 'Vin blanc', 'Vin rosé', 'Vin moelleux', 'Vin mousseux',
  'Champagne', 'Porto', 'Vin (assortiment)', 'Whisky', 'Whisky aromatisé',
  'Whisky français', 'Rhum', 'Gin', 'Vodka', 'Cognac / Brandy',
  'Liqueur', 'Coffrets cadeaux', 'Bière', 'Soft', 'Autre'
] as const;

/** Unités de vente par défaut */
export const DEFAULT_UNIT_LABEL = 'Btl';

/** Configuration par défaut — PRD §7, §8 */
export const DEFAULT_SETTINGS = {
  bonusRate: 2,
  defaultMargin: 0.25,
  minDefault: 2,
  coverDays: 30,
  lockMin: 5,
  float: 0,
  opening: {},
  methods: ['cash', 'momo', 'om', 'bank', 'account'],
  autoTicket: true,
  invoiceNote: '',
  ticketNote: '',
  shop: {
    name: 'Ice & Cask',
    slogan: '',
    address: '',
    phone: '',
    email: '',
    niu: '',
    rccm: ''
  }
} as const;

/** Fuseau horaire Cameroun */
export const TIMEZONE = 'Africa/Douala';

/** Séparateur de milliers pour affichage FCFA */
export const FCFA_SEPARATOR = ' '; // espace insécable

/** Longueur code secours admin */
export const RECOVERY_CODE_LENGTH = 12;

/** Préfixes numérotation */
export const NUMBER_PREFIXES = {
  sale: 'V',
  purchaseOrder: 'BC',
  closure: 'Z',
  customerCard: 'C'
} as const;

/** Limites pagination */
export const PAGINATION = {
  default: 50,
  max: 300
} as const;

/** Messages d'erreur métier stables — PRD §12 */
export const ERROR_CODES = {
  CASH_CLOSED: 'CASH_CLOSED',
  INSUFFICIENT_CREDIT: 'INSUFFICIENT_CREDIT',
  TOTAL_MISMATCH: 'TOTAL_MISMATCH',
  FORBIDDEN: 'FORBIDDEN',
  DUPLICATE_BARCODE: 'DUPLICATE_BARCODE',
  DUPLICATE_CARD: 'DUPLICATE_CARD',
  UNAUTHORIZED: 'UNAUTHORIZED',
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED'
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];