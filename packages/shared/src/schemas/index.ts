/**
 * Schémas Zod partagés — validation entrée/sortie API et formulaires.
 * Source unique pour le backend (validation requêtes) et le frontend (react-hook-form).
 */

import { z } from 'zod';
import {
  ROLES, Role,
  PAYMENT_METHODS, PaymentMethod,
  SALE_STATUS, SaleStatus,
  STOCK_MOVEMENT_TYPES, StockMovementType,
  ADJUSTMENT_REASONS, AdjustmentReason,
  SOLD_AS, SoldAs,
  CUSTOMER_LEDGER_TYPES, CustomerLedgerType,
  PO_STATUS, POStatus,
  EXPENSE_STATUS, ExpenseStatus,
  REOPEN_REASONS, ReopenReason,
  AUDIT_KINDS, AuditKind,
  PERMISSION_KEYS, PermissionKey,
  DEFAULT_UNIT_LABEL,
  NUMBER_PREFIXES,
  ERROR_CODES
} from '../constants.js';

/** Helpers communs */
export const bigIntString = z.string().regex(/^\d+$/, 'Entier positif requis (FCFA en centimes)');
export const positiveInt = z.coerce.number().int().positive();
export const nonNegativeInt = z.coerce.number().int().nonnegative();
export const optionalNonNegativeInt = z.coerce.number().int().nonnegative().optional().nullable();
export const optionalPositiveInt = z.coerce.number().int().positive().optional().nullable();
export const decimalPct = z.coerce.number().min(0).max(50); // 0-50%
export const dateTimeISO = z.string().datetime({ offset: true });
export const dateISO = z.string().date();
export const uuid = z.string().uuid();

/** Pagination */
export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(300).default(50)
});

export type PaginationInput = z.infer<typeof paginationSchema>;

/** Filtres date */
export const dateRangeSchema = z.object({
  from: dateTimeISO.optional(),
  to: dateTimeISO.optional()
});

export type DateRangeInput = z.infer<typeof dateRangeSchema>;

/* ─── Auth ─── */

export const loginSchema = z.object({
  login: z.string().min(1, 'Identifiant requis'),
  password: z.string().min(1, 'Mot de passe requis'),
  deviceId: uuid.optional(),
  deviceLabel: z.string().max(120).optional()
});

export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'Minimum 8 caractères')
});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const setupAdminSchema = z.object({
  login: z.string().min(3).max(50),
  name: z.string().min(2).max(120),
  password: z.string().min(8),
  recoveryCode: z.string().length(12).optional() // fourni par le serveur
});

export type SetupAdminInput = z.infer<typeof setupAdminSchema>;

export const recoverAdminSchema = z.object({
  recoveryCode: z.string().length(12),
  newPassword: z.string().min(8)
});

export type RecoverAdminInput = z.infer<typeof recoverAdminSchema>;

/* ─── Users ─── */

export const createUserSchema = z.object({
  login: z.string().min(3).max(50).regex(/^[a-zA-Z0-9_.-]+$/),
  name: z.string().min(2).max(120),
  role: z.enum(ROLES),
  password: z.string().min(8),
  active: z.boolean().default(true)
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional()
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const resetPasswordSchema = z.object({
  newPassword: z.string().min(8).optional() // si absent, génère un temporaire
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/* ─── Settings ─── */

export const settingsSchema = z.object({
  shop: z.object({
    name: z.string().max(120).default('Ice & Cask'),
    slogan: z.string().max(200).default(''),
    address: z.string().max(255).default(''),
    phone: z.string().max(40).default(''),
    email: z.string().email().optional().nullable(),
    niu: z.string().max(60).default(''),
    rccm: z.string().max(60).default('')
  }),
  invoiceNote: z.string().max(500).default(''),
  ticketNote: z.string().max(200).default(''),
  autoTicket: z.boolean().default(true),
  bonusRate: z.coerce.number().min(0).max(100).default(2),
  defaultMargin: z.coerce.number().min(0).max(10).default(0.25),
  minDefault: z.coerce.number().int().min(0).default(2),
  coverDays: z.coerce.number().int().min(1).max(365).default(30),
  lockMin: z.coerce.number().int().min(1).max(60).default(5),
  float: bigIntString.default('0'),
  opening: z.record(z.enum(PAYMENT_METHODS), bigIntString).default({}),
  methods: z.array(z.enum(PAYMENT_METHODS)).default([...PAYMENT_METHODS])
});

export type SettingsInput = z.infer<typeof settingsSchema>;

/* ─── Categories ─── */

export const createCategorySchema = z.object({
  name: z.string().min(1).max(80),
  sort: z.coerce.number().int().default(0),
  active: z.boolean().default(true)
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = createCategorySchema.partial();

export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const categoryQuerySchema = paginationSchema.extend({
  q: z.string().optional(),
  active: z.coerce.boolean().optional(),
  sort: z.enum(['name', 'sort', 'createdAt']).default('sort'),
  order: z.enum(['asc', 'desc']).default('asc')
});

export type CategoryQueryInput = z.infer<typeof categoryQuerySchema>;

export const categoryIdSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID invalide')
});

export type CategoryIdParams = z.infer<typeof categoryIdSchema>;

/* ─── Suppliers ─── */

export const createSupplierSchema = z.object({
  name: z.string().min(1).max(120),
  phone: z.string().max(40).optional().nullable(),
  note: z.string().max(255).optional().nullable(),
  active: z.boolean().default(true)
});

export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;

export const updateSupplierSchema = createSupplierSchema.partial();

export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;

export const supplierQuerySchema = paginationSchema.extend({
  q: z.string().optional(),
  active: z.coerce.boolean().optional(),
  sort: z.enum(['name', 'createdAt']).default('name'),
  order: z.enum(['asc', 'desc']).default('asc')
});

export type SupplierQueryInput = z.infer<typeof supplierQuerySchema>;

export const supplierIdSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID invalide')
});

export type SupplierIdParams = z.infer<typeof supplierIdSchema>;

/* ─── Products ─── */

export const createProductSchema = z.object({
  name: z.string().min(1).max(160),
  categoryId: positiveInt,
  supplierId: optionalPositiveInt,
  barcode: z.string().max(64).optional().nullable(),
  country: z.string().length(3).optional().nullable(),
  unitLabel: z.string().max(20).default(DEFAULT_UNIT_LABEL),
  packSize: z.coerce.number().int().positive().default(1),
  price: bigIntString.default('0'),
  pricePack: bigIntString.optional().nullable(),
  refCost: bigIntString.default('0'),
  minStock: optionalNonNegativeInt,
  note: z.string().max(255).optional().nullable(),
  active: z.boolean().default(true),
  legacyId: z.string().max(20).optional().nullable(),
  // Pour stock initial
  initialStock: z.coerce.number().int().default(0),
  initialCost: bigIntString.optional()
});

export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = createProductSchema.partial().omit({ legacyId: true, initialStock: true, initialCost: true });

export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const adjustStockSchema = z.object({
  type: z.enum(STOCK_MOVEMENT_TYPES),
  reason: z.enum(ADJUSTMENT_REASONS).optional().nullable(),
  qty: z.coerce.number().int(), // signé
  unitCost: bigIntString.optional(), // si omission, utilise avg_cost actuel
  note: z.string().max(255).optional().nullable(),
  clientUuid: uuid.optional()
}).refine(
  data => data.type !== 'adjustment' || data.reason !== null,
  { message: 'Motif requis pour un ajustement', path: ['reason'] }
);

export type AdjustStockInput = z.infer<typeof adjustStockSchema>;

export const inventorySchema = z.object({
  items: z.array(z.object({
    productId: positiveInt,
    countedQty: z.coerce.number().int().nonnegative()
  })).min(1),
  note: z.string().max(255).optional().nullable(),
  clientUuid: uuid.optional()
});

export type InventoryInput = z.infer<typeof inventorySchema>;

export const stockMovementQuerySchema = paginationSchema.merge(dateRangeSchema).extend({
  productId: z.string().regex(/^\d+$/).optional(),
  type: z.enum(STOCK_MOVEMENT_TYPES).optional(),
  reason: z.enum(ADJUSTMENT_REASONS).optional(),
  userId: z.string().regex(/^\d+$/).optional(),
  sort: z.enum(['occurredAt', 'createdAt', 'type']).default('occurredAt'),
  order: z.enum(['asc', 'desc']).default('desc')
});

export type StockMovementQueryInput = z.infer<typeof stockMovementQuerySchema>;

export const importProductsSchema = z.object({
  products: z.array(createProductSchema.omit({ legacyId: true }).extend({
    legacyId: z.string().max(20)
  })),
  clearExisting: z.boolean().default(false)
});

export type ImportProductsInput = z.infer<typeof importProductsSchema>;

/* ─── Product Queries ─── */

export const productQuerySchema = paginationSchema.merge(dateRangeSchema).extend({
  q: z.string().optional(),
  categoryId: optionalPositiveInt,
  supplierId: optionalPositiveInt,
  active: z.coerce.boolean().optional(),
  lowStock: z.coerce.boolean().optional(),
  sort: z.enum(['name', 'createdAt', 'updatedAt', 'price']).default('name'),
  order: z.enum(['asc', 'desc']).default('asc')
});

export type ProductQueryInput = z.infer<typeof productQuerySchema>;

export const productIdSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID invalide')
});

export type ProductIdParams = z.infer<typeof productIdSchema>;

export const stockAdjustmentSchema = z.object({
  qty: z.coerce.number().int(), // signé
  reason: z.enum(ADJUSTMENT_REASONS),
  note: z.string().max(255).optional().nullable(),
  clientUuid: uuid.optional()
});

export type StockAdjustmentInput = z.infer<typeof stockAdjustmentSchema>;

/* ─── Customers ─── */

export const createCustomerSchema = z.object({
  name: z.string().min(1).max(120),
  phone: z.string().max(40).optional().nullable(),
  note: z.string().max(255).optional().nullable(),
  cardCode: z.string().max(20).regex(/^C\d{6}$/, 'Format C + 6 chiffres'),
  discountPct: decimalPct.default(0),
  overdraftLimit: bigIntString.default('0'),
  bonusEnabled: z.boolean().default(true),
  active: z.boolean().default(true)
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;

export const updateCustomerSchema = createCustomerSchema.partial().omit({ cardCode: true });

export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;

export const depositSchema = z.object({
  amount: bigIntString,
  method: z.enum(PAYMENT_METHODS),
  note: z.string().max(255).optional().nullable(),
  clientUuid: uuid.optional()
});

export type DepositInput = z.infer<typeof depositSchema>;

export const withdrawSchema = z.object({
  amount: bigIntString,
  method: z.enum(PAYMENT_METHODS),
  note: z.string().max(255).optional().nullable(),
  clientUuid: uuid.optional()
});

export type WithdrawInput = z.infer<typeof withdrawSchema>;

export const reversalSchema = z.object({
  ledgerId: positiveInt,
  reason: z.string().min(1).max(255),
  clientUuid: uuid.optional()
});

export type ReversalInput = z.infer<typeof reversalSchema>;

/* ─── Sales ─── */

export const saleLineSchema = z.object({
  productId: positiveInt,
  nameSnapshot: z.string().max(160),
  soldAs: z.enum(SOLD_AS).default('unit'),
  unitsPer: z.coerce.number().int().positive().default(1),
  qty: z.coerce.number().int().positive(),
  unitPrice: bigIntString,
  unitCost: bigIntString
});

export type SaleLineInput = z.infer<typeof saleLineSchema>;

export const createSaleSchema = z.object({
  lines: z.array(saleLineSchema).min(1, 'Au moins une ligne'),
  customerId: optionalPositiveInt,
  customerDiscountPct: decimalPct.default(0),
  extraDiscount: bigIntString.default('0'),
  method: z.enum(PAYMENT_METHODS),
  cashReceived: bigIntString.default('0'),
  bonus: bigIntString.default('0'),
  clientUuid: uuid
}).refine(
  data => {
    if (data.method === 'account' && !data.customerId) return false;
    return true;
  },
  { message: 'Client requis pour paiement sur compte', path: ['customerId'] }
).refine(
  data => {
    if (data.method === 'cash' && data.cashReceived) {
      const subtotal = data.lines.reduce((sum, l) => sum + Number(l.unitPrice) * l.qty * l.unitsPer, 0);
      const custDisc = Math.round(subtotal * data.customerDiscountPct / 100);
      const total = subtotal - custDisc - Number(data.extraDiscount);
      return Number(data.cashReceived) >= total;
    }
    return true;
  },
  { message: 'Montant reçu insuffisant', path: ['cashReceived'] }
);

export type CreateSaleInput = z.infer<typeof createSaleSchema>;

export const cancelSaleSchema = z.object({
  reason: z.string().min(1).max(255),
  clientUuid: uuid.optional()
});

export type CancelSaleInput = z.infer<typeof cancelSaleSchema>;

export const salesFiltersSchema = paginationSchema.merge(dateRangeSchema).extend({
  userId: optionalPositiveInt
});

export type SalesFiltersInput = z.infer<typeof salesFiltersSchema>;

/* ─── Purchase Orders ─── */

export const poLineSchema = z.object({
  productId: positiveInt,
  qtyOrdered: z.coerce.number().int().positive(),
  unitCost: bigIntString
});

export type POLineInput = z.infer<typeof poLineSchema>;

export const createPOSchema = z.object({
  supplierId: optionalPositiveInt,
  supplierName: z.string().max(120).optional().nullable(),
  orderDate: dateISO,
  reference: z.string().max(120).optional().nullable(),
  note: z.string().max(255).optional().nullable(),
  lines: z.array(poLineSchema).min(1),
  clientUuid: uuid.optional()
});

export type CreatePOInput = z.infer<typeof createPOSchema>;

export const updatePOSchema = createPOSchema.partial().omit({ lines: true });

export type UpdatePOInput = z.infer<typeof updatePOSchema>;

export const receivePOSchema = z.object({
  items: z.array(z.object({
    lineId: positiveInt,
    qty: z.coerce.number().int().positive()
  })).min(1),
  clientUuid: uuid.optional()
});

export type ReceivePOInput = z.infer<typeof receivePOSchema>;

export const payPOSchema = z.object({
  amount: bigIntString,
  method: z.enum(PAYMENT_METHODS),
  paidAt: dateTimeISO.optional()
});

export type PayPOInput = z.infer<typeof payPOSchema>;

/* ─── Simplified Receptions (MVP) ─── */

export const receptionLineSchema = z.object({
  productId: positiveInt,
  qty: z.coerce.number().int().positive(),
  unitCost: bigIntString
});

export type ReceptionLineInput = z.infer<typeof receptionLineSchema>;

export const createReceptionSchema = z.object({
  supplierId: optionalPositiveInt,
  supplierName: z.string().max(120).optional().nullable(),
  receptionDate: dateISO,
  reference: z.string().max(120).optional().nullable(),
  note: z.string().max(255).optional().nullable(),
  lines: z.array(receptionLineSchema).min(1, 'Au moins une ligne'),
  clientUuid: uuid.optional()
});

export type CreateReceptionInput = z.infer<typeof createReceptionSchema>;

/* ─── Expenses ─── */

export const createExpenseSchema = z.object({
  expenseDate: dateISO,
  categoryId: positiveInt,
  label: z.string().max(200).optional().nullable(),
  beneficiary: z.string().max(120).optional().nullable(),
  reference: z.string().max(60).optional().nullable(),
  amount: bigIntString,
  method: z.enum(PAYMENT_METHODS),
  status: z.enum(EXPENSE_STATUS).default('pending'),
  clientUuid: uuid.optional()
});

export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;

export const updateExpenseSchema = createExpenseSchema.partial();

export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;

export const validateExpenseSchema = z.object({
  status: z.enum(['validated', 'rejected']),
  rejectReason: z.string().max(255).optional().nullable()
}).refine(
  data => data.status !== 'rejected' || data.rejectReason,
  { message: 'Motif obligatoire pour le rejet', path: ['rejectReason'] }
);

export type ValidateExpenseInput = z.infer<typeof validateExpenseSchema>;

export const expenseFiltersSchema = paginationSchema.merge(dateRangeSchema).extend({
  status: z.enum(EXPENSE_STATUS).optional(),
  categoryId: optionalPositiveInt
});

export type ExpenseFiltersInput = z.infer<typeof expenseFiltersSchema>;

/* ─── Cash Closures ─── */

export const closeCashSchema = z.object({
  cashCounted: bigIntString,
  note: z.string().max(255).optional().nullable(),
  clientUuid: uuid.optional()
});

export type CloseCashInput = z.infer<typeof closeCashSchema>;

export const reopenCashSchema = z.object({
  reason: z.enum(REOPEN_REASONS),
  otherReason: z.string().max(255).optional().nullable(),
  clientUuid: uuid.optional()
}).refine(
  data => data.reason !== 'autre' || data.otherReason,
  { message: 'Précision obligatoire pour "autre"', path: ['otherReason'] }
);

export type ReopenCashInput = z.infer<typeof reopenCashSchema>;

/* ─── Accounting ─── */

export const accountingPeriodSchema = z.object({
  from: dateISO,
  to: dateISO
});

export type AccountingPeriodInput = z.infer<typeof accountingPeriodSchema>;

/* ─── Audit ─── */

export const auditFiltersSchema = paginationSchema.merge(dateRangeSchema).extend({
  userId: optionalPositiveInt,
  kind: z.enum(AUDIT_KINDS).optional(),
  q: z.string().optional(),
  hideNav: z.boolean().default(false)
});

export type AuditFiltersInput = z.infer<typeof auditFiltersSchema>;

/* ─── Offline / Sync ─── */

export const outboxItemSchema = z.object({
  id: uuid,
  type: z.enum(['sale', 'deposit', 'closure']),
  payload: z.unknown(),
  userId: positiveInt,
  deviceId: uuid,
  timestamp: z.coerce.number().int().positive(),
  status: z.enum(['pending', 'syncing', 'error', 'synced']),
  error: z.string().optional(),
  retryCount: z.coerce.number().int().nonnegative().default(0)
});

export type OutboxItem = z.infer<typeof outboxItemSchema>;

export const syncRequestSchema = z.object({
  items: z.array(outboxItemSchema)
});

export type SyncRequestInput = z.infer<typeof syncRequestSchema>;

/* ─── Legacy Import ─── */

export const legacyImportSchema = z.object({
  app: z.literal('cave'),
  version: z.number().int().positive(),
  config: z.unknown(),
  products: z.array(z.unknown()),
  orders: z.array(z.unknown()),
  sales: z.array(z.unknown()),
  adjust: z.array(z.unknown()),
  expenses: z.array(z.unknown()),
  customers: z.array(z.unknown()),
  payments: z.array(z.unknown()),
  users: z.array(z.unknown()),
  closures: z.array(z.unknown()),
  logs: z.array(z.unknown())
});

export type LegacyImportInput = z.infer<typeof legacyImportSchema>;