/**
 * Point d'entrée principal du package @icecask/shared.
 * Expose : permissions, schémas, calculs, constantes, types.
 */

// Explicit exports to avoid conflicts
export * from './permissions.js';
export * from './schemas/index.js';
export * from './calculations/index.js';
export * from './constants.js';
export * from './types/index.js';

// Re-export specific types to avoid duplicate export warnings
export type { AuthUser } from './permissions.js';
export type { OutboxItem, SaleLineInput } from './schemas/index.js';
export type { CashflowLine } from './calculations/index.js';