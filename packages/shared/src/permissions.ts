/**
 * Matrice de permissions et helper `requirePermission` pour le serveur.
 * Source unique : PRD §6. Utilisé par le middleware Express et l'interface (masquage).
 */

import { PERMISSION_MATRIX, PermissionKey, Role, hasPermission } from './constants.js';
import { Request, Response, NextFunction as ExpressNextFunction } from 'express';

/** Contexte utilisateur attaché à la requête par le middleware d'auth */
export interface AuthUser {
  id: number;
  login: string;
  name: string;
  role: Role;
  deviceId?: string;
}

/** Étend Express Request avec user et deviceId */
export interface AuthRequest<P = any> extends Request {
  user?: AuthUser;
  deviceId?: string;
  // params is inherited from Request as ParamsDictionary
}

/** Type pour Response (compat Express) */
export type AuthResponse = Response;

/** Type pour NextFunction (compat Express) */
export type NextFunction = ExpressNextFunction;

/**
 * Middleware factory : vérifie que l'utilisateur a la permission requise.
 * Renvoie 403 avec message standardisé si refus.
 *
 * @param permission Clé de permission (ex: 'sell', 'products', 'expenses')
 * @returns Middleware function
 */
export function requirePermission(permission: PermissionKey) {
  return (req: Request, res: Response, next: ExpressNextFunction): void => {
    const user = (req as Request & { user?: AuthUser }).user;

    if (!user) {
      res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Authentification requise'
      });
      return;
    }

    if (!hasPermission(user.role, permission)) {
      const allowedRoles = PERMISSION_MATRIX[permission].join(', ');
      res.status(403).json({
        code: 'FORBIDDEN',
        message: `Action réservée aux rôles : ${allowedRoles}`
      });
      return;
    }

    next();
  };
}

/**
 * Middleware : vérifie l'une des permissions (OR).
 */
export function requireAnyPermission(...permissions: PermissionKey[]) {
  return (req: Request, res: Response, next: ExpressNextFunction): void => {
    const user = (req as Request & { user?: AuthUser }).user;

    if (!user) {
      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Authentification requise' });
      return;
    }

    const hasAny = permissions.some(p => hasPermission(user.role, p));
    if (!hasAny) {
      const allAllowed = permissions.flatMap(p => PERMISSION_MATRIX[p]);
      const uniqueRoles = [...new Set(allAllowed)].join(', ');
      res.status(403).json({
        code: 'FORBIDDEN',
        message: `Action réservée aux rôles : ${uniqueRoles}`
      });
      return;
    }

    next();
  };
}

/**
 * Middleware : vérifie toutes les permissions (AND).
 */
export function requireAllPermissions(...permissions: PermissionKey[]) {
  return (req: Request, res: Response, next: ExpressNextFunction): void => {
    const user = (req as Request & { user?: AuthUser }).user;

    if (!user) {
      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Authentification requise' });
      return;
    }

    const hasAll = permissions.every(p => hasPermission(user.role, p));
    if (!hasAll) {
      const missing = permissions.filter(p => !hasPermission(user.role, p));
      const allAllowed = missing.flatMap(p => PERMISSION_MATRIX[p]);
      const uniqueRoles = [...new Set(allAllowed)].join(', ');
      res.status(403).json({
        code: 'FORBIDDEN',
        message: `Permissions manquantes. Rôles requis : ${uniqueRoles}`
      });
      return;
    }

    next();
  };
}

/**
 * Vérifie si l'utilisateur peut voir les coûts/marges (permission `seeCosts`).
 * Utilisé pour filtrer les réponses API.
 */
export function canSeeCosts(user: AuthUser | undefined): boolean {
  return user !== undefined && hasPermission(user.role, 'seeCosts');
}

/**
 * Vérifie si l'utilisateur peut voir toutes les ventes (permission `allSales`).
 */
export function canSeeAllSales(user: AuthUser | undefined): boolean {
  return user !== undefined && hasPermission(user.role, 'allSales');
}

/**
 * Filtre les champs de coûts d'un objet si l'utilisateur n'a pas la permission seeCosts.
 * Gère à la fois camelCase (TypeScript) et snake_case (base de données/API).
 */
export function filterCostFields<T extends Record<string, any>>(obj: T, user: AuthUser | undefined): T {
  if (canSeeCosts(user)) return obj;

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { refCost, avgCost, unitCost, margin, marginPct, cost,
    ref_cost, avg_cost, unit_cost, margin_pct,
    ...rest } = obj;
  return rest as T;
}

/**
 * Filtre un tableau d'objets selon `seeCosts`.
 */
export function filterCostFieldsArray<T extends Record<string, unknown>>(
  arr: T[],
  user: AuthUser | undefined
): T[] {
  return arr.map(o => filterCostFields(o, user));
}