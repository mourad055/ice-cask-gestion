/**
 * Types partagés entre frontend et backend.
 * Correspondent au schéma Prisma (PRD §7) et aux réponses API (PRD §12).
 */

import { Role, PermissionKey, PaymentMethod, SaleStatus, StockMovementType, AdjustmentReason, SoldAs, CustomerLedgerType, POStatus, ExpenseStatus, ReopenReason, AuditKind, ErrorCode } from '../constants.js';

/** Utilisateur (sans hash) */
export interface User {
  id: number;
  login: string;
  name: string;
  role: Role;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Utilisateur pour l'auth (avec deviceId) */
export interface AuthUser extends User {
  deviceId?: string;
}

/** Produit */
export interface Product {
  id: number;
  name: string;
  categoryId: number;
  categoryName?: string;
  supplierId: number | null;
  supplierName?: string;
  barcode: string | null;
  country: string | null;
  unitLabel: string;
  packSize: number;
  price: number;           // prix unité (FCFA)
  pricePack: number | null; // prix colis (FCFA)
  refCost: number;         // coût référence/unité
  avgCost: number;         // coût moyen pondéré/unité
  minStock: number | null;
  note: string | null;
  active: boolean;
  legacyId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Produit pour la caisse (léger) */
export interface ProductForPOS {
  id: number;
  name: string;
  categoryId: number;
  barcode: string | null;
  unitLabel: string;
  packSize: number;
  price: number;
  pricePack: number | null;
  avgCost: number;
  stock: number;
  active: boolean;
}

/** Catégorie */
export interface Category {
  id: number;
  name: string;
  sort: number;
  active: boolean;
}

/** Fournisseur */
export interface Supplier {
  id: number;
  name: string;
  phone: string | null;
  note: string | null;
  active: boolean;
}

/** Client */
export interface Customer {
  id: number;
  name: string;
  phone: string | null;
  note: string | null;
  cardCode: string;
  discountPct: number;       // 0-50 (décimal, ex: 10.5 = 10.5%)
  overdraftLimit: number;    // FCFA
  bonusEnabled: boolean;
  active: boolean;
  balance: number;           // calculé : SUM(customer_ledger.amount)
  createdBy: number;
  createdAt: string;
  updatedAt: string;
}

/** Ligne du ledger client */
export interface CustomerLedgerEntry {
  id: number;
  customerId: number;
  type: CustomerLedgerType;
  amount: number;            // signé
  method: PaymentMethod | null;
  saleId: number | null;
  reversesId: number | null;
  note: string | null;
  userId: number;
  userName: string;
  deviceId: string | null;
  clientUuid: string | null;
  occurredAt: string;
  createdAt: string;
}

/** Vente */
export interface Sale {
  id: number;
  number: string;
  occurredAt: string;
  subtotal: number;
  customerDiscountPct: number;
  customerDiscount: number;
  extraDiscount: number;
  total: number;
  method: PaymentMethod;
  customerId: number | null;
  customerName?: string;
  bonus: number;
  cashReceived: number;
  changeGiven: number;
  status: SaleStatus;
  cancelledAt: string | null;
  cancelledBy: number | null;
  cancelReason: string | null;
  userId: number;
  userName: string;
  deviceId: string | null;
  clientUuid: string;
  createdAt: string;
  lines: SaleLine[];
}

/** Ligne de vente */
export interface SaleLine {
  id: number;
  saleId: number;
  productId: number;
  nameSnapshot: string;
  soldAs: SoldAs;
  unitsPer: number;
  qty: number;
  unitPrice: number;
  unitCost: number;          // coût figé à la vente
}

/** Mouvement de stock */
export interface StockMovement {
  id: number;
  productId: number;
  productName?: string;
  type: StockMovementType;
  reason: AdjustmentReason | null;
  qty: number;               // signé
  unitCost: number;
  refType: string | null;
  refId: number | null;
  note: string | null;
  userId: number;
  userName: string;
  deviceId: string | null;
  clientUuid: string | null;
  occurredAt: string;
  createdAt: string;
}

/** Bon de commande fournisseur */
export interface PurchaseOrder {
  id: number;
  number: string;
  supplierId: number | null;
  supplierName: string | null;
  orderDate: string;
  reference: string | null;
  note: string | null;
  status: POStatus;
  createdBy: number;
  createdByName: string;
  clientUuid: string | null;
  createdAt: string;
  updatedAt: string;
  lines: PurchaseOrderLine[];
  receptions: POReception[];
  payments: SupplierPayment[];
}

/** Ligne de bon de commande */
export interface PurchaseOrderLine {
  id: number;
  poId: number;
  productId: number;
  productName?: string;
  qtyOrdered: number;        // en colis
  qtyReceived: number;       // en colis
  unitCost: number;          // prix par colis
}

/** Réception */
export interface POReception {
  id: number;
  poId: number;
  receivedAt: string;
  userId: number;
  userName: string;
  items: POReceptionItem[];
}

/** Item de réception */
export interface POReceptionItem {
  receptionId: number;
  lineId: number;
  qty: number;               // en colis
}

/** Paiement fournisseur */
export interface SupplierPayment {
  id: number;
  poId: number;
  amount: number;
  method: PaymentMethod;
  paidAt: string;
  userId: number;
  userName: string;
}

/** Dépense */
export interface Expense {
  id: number;
  expenseDate: string;
  categoryId: number;
  categoryLabel: string;
  categoryAccountCode: string;
  label: string | null;
  beneficiary: string | null;
  reference: string | null;
  amount: number;
  method: PaymentMethod;
  status: ExpenseStatus;
  createdBy: number;
  createdByName: string;
  validatedBy: number | null;
  validatedByName: string | null;
  validatedAt: string | null;
  rejectReason: string | null;
  rejectionSeenBy: number[];  // user IDs
  clientUuid: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Catégorie de dépense */
export interface ExpenseCategory {
  id: number;
  label: string;
  accountCode: string;
  active: boolean;
}

/** Clôture de caisse */
export interface CashClosure {
  id: number;
  number: string;
  seq: number;
  userId: number;
  userName: string;
  periodFrom: string | null;
  periodTo: string;
  ticketsCount: number;
  revenue: number;
  byMethod: Record<PaymentMethod, number>;
  depositsByMethod: Record<PaymentMethod, number>;
  depositsTotal: number;
  customerDiscounts: number;
  extraDiscounts: number;
  bonusTotal: number;
  cancelledCount: number;
  cancelledAmount: number;
  topProducts: TopProduct[];
  tickets: ClosureTicket[];
  floatAmount: number;
  cashExpected: number;
  cashCounted: number;
  variance: number;
  note: string | null;
  seenBy: number[];
  reopenedAt: string | null;
  reopenedBy: number | null;
  reopenReason: string | null;
  clientUuid: string | null;
  closedAt: string;
}

/** Top produit pour clôture */
export interface TopProduct {
  productId: number;
  name: string;
  qty: number;
  revenue: number;
}

/** Ticket pour clôture */
export interface ClosureTicket {
  saleId: number;
  number: string;
  occurredAt: string;
  total: number;
  method: PaymentMethod;
  customerName: string | null;
}

/** Aperçu de clôture (avant validation) */
export interface ClosurePreview {
  periodFrom: string | null;
  periodTo: string;
  ticketsCount: number;
  revenue: number;
  byMethod: Record<PaymentMethod, number>;
  depositsByMethod: Record<PaymentMethod, number>;
  depositsTotal: number;
  customerDiscounts: number;
  extraDiscounts: number;
  bonusTotal: number;
  cancelledCount: number;
  cancelledAmount: number;
  topProducts: TopProduct[];
  tickets: ClosureTicket[];
  floatAmount: number;
  cashExpected: number;
}

/** Entrée d'audit */
export interface AuditLogEntry {
  id: number;
  at: string;
  userId: number | null;
  userName: string | null;
  role: string | null;
  deviceId: string | null;
  deviceLabel: string | null;
  kind: AuditKind;
  entity: string | null;
  entityId: number | null;
  message: string;
  changes: AuditChange[] | null;
}

/** Changement d'audit */
export interface AuditChange {
  field: string;
  label: string;
  before: string | number | boolean | null;
  after: string | number | boolean | null;
}

/** Réglages */
export interface Settings {
  shop: {
    name: string;
    slogan: string;
    address: string;
    phone: string;
    email: string;
    niu: string;
    rccm: string;
  };
  invoiceNote: string;
  ticketNote: string;
  autoTicket: boolean;
  bonusRate: number;
  defaultMargin: number;
  minDefault: number;
  coverDays: number;
  lockMin: number;
  float: number;
  opening: Record<PaymentMethod, number>;
  methods: PaymentMethod[];
}

/** Stock calculé (vue) */
export interface StockLevel {
  productId: number;
  qty: number;
  valueAtCost: number;
  valueAtPrice: number;
  status: 'en_commande' | 'pas_en_stock' | 'rupture' | 'stock_bas' | 'ok';
  minStock: number;
  onOrder: number;
  sold30d: number;
}

/** Solde client (vue) */
export interface CustomerBalance {
  customerId: number;
  name: string;
  cardCode: string;
  balance: number;
  overdraftLimit: number;
  discountPct: number;
  bonusEnabled: boolean;
}

/** Dashboard données */
export interface DashboardData {
  todayRevenue: number;
  monthRevenue: number;
  monthMarginPct: number;
  todayTickets: number;
  revenue14d: { date: string; revenue: number }[];
  topProductsByMargin: { productId: number; name: string; margin: number; marginPct: number }[];
  stockAlerts: StockLevel[];
  purchaseOrders: { id: number; number: string; supplierName: string; status: POStatus; orderDate: string }[];
  cashflow: Record<PaymentMethod, number>;
  supplierDebt: number;
  customerDebtors: number;
  customerCredits: number;
  stockValueAtCost: number;
  stockValueAtPrice: number;
}

/** Résultat comptable */
export interface AccountingSummary {
  period: { from: string; to: string };
  revenue: number;
  costOfGoodsSold: number;
  grossMargin: number;
  stockVariances: number;
  expenses: number;
  loyaltyBonus: number;
  netResult: number;
  noCostSales: number;
  expensesByCategory: { categoryId: number; label: string; accountCode: string; amount: number }[];
}

/** Trésorerie */
export interface CashflowData {
  period: { from: string; to: string };
  openingBalances: Record<PaymentMethod, number>;
  inflows: Record<PaymentMethod, number>;
  outflows: Record<PaymentMethod, number>;
  closingBalances: Record<PaymentMethod, number>;
  details: CashflowLine[];
}

/** Ligne de trésorerie */
export interface CashflowLine {
  date: string;
  type: 'inflow' | 'outflow';
  method: PaymentMethod;
  amount: number;
  label: string;
  refType: string;
  refId: number;
}

/** Journal comptable (encaissements/décaissements) */
export interface LedgerEntry {
  date: string;
  type: 'encaissement' | 'decaissement';
  method: PaymentMethod;
  amount: number;
  label: string;
  category: string | null;
  refType: string;
  refId: number;
}

/** Suggestion de réassort */
export interface ReorderSuggestion {
  productId: number;
  name: string;
  categoryName: string;
  stock: number;
  minStock: number;
  onOrder: number;
  sold30d: number;
  need: number;
  target: number;
  suggestedQty: number;      // en colis
  unitCost: number;          // dernier prix d'achat connu
}

/** Panier (côté client) */
export interface CartItem {
  productId: number;
  name: string;
  unitLabel: string;
  packSize: number;
  price: number;
  pricePack: number | null;
  avgCost: number;
  stock: number;
  qty: number;
  soldAs: SoldAs;
}

export interface CartState {
  items: CartItem[];
  customerId: number | null;
  customerName: string | null;
  customerDiscountPct: number;
  customerOverdraftLimit: number;
  customerBonusEnabled: boolean;
  method: PaymentMethod;
  extraDiscount: number;
  cashReceived: number;
}

/** Éléments hors-ligne (outbox) */
export interface OutboxItem {
  id: string;                // clientUuid
  type: 'sale' | 'deposit' | 'closure';
  payload: unknown;
  userId: number;
  deviceId: string;
  timestamp: number;         // Date.now() local
  status: 'pending' | 'syncing' | 'error' | 'synced';
  error?: string;
  retryCount: number;
}

/** Réponse API standard */
export interface ApiResponse<T = unknown> {
  data?: T;
  error?: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
  meta?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

/** Pagination params */
export interface PaginationParams {
  page?: number;
  pageSize?: number;
}

/** Filtres date */
export interface DateRangeParams {
  from?: string;  // ISO 8601
  to?: string;    // ISO 8601
}

/** Filtres ventes */
export interface SalesFilters extends PaginationParams, DateRangeParams {
  userId?: number;
}

/** Filtres audit */
export interface AuditFilters extends PaginationParams, DateRangeParams {
  userId?: number;
  kind?: AuditKind;
  q?: string;
  hideNav?: boolean;
}