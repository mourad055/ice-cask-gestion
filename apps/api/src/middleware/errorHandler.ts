/**
 * Gestionnaire d'erreurs global — PRD §12 : erreurs `{code, message}`.
 * Codes d'erreur métier stables : CASH_CLOSED, INSUFFICIENT_CREDIT, TOTAL_MISMATCH, etc.
 */

import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { logger } from '../utils/logger.js';
import { ERROR_CODES } from '@icecask/shared/constants';

export interface AppError extends Error {
  code?: string;
  statusCode?: number;
  details?: unknown;
}

/**
 * Classe d'erreur applicative avec code métier.
 */
export class BusinessError extends Error implements AppError {
  code: string;
  statusCode: number;
  details?: unknown;

  constructor(code: string, message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.name = 'BusinessError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }

  static cashClosed() {
    return new BusinessError(ERROR_CODES.CASH_CLOSED, 'Caisse clôturée, vente impossible', 409);
  }

  static insufficientCredit() {
    return new BusinessError(ERROR_CODES.INSUFFICIENT_CREDIT, 'Plafond de découvert dépassé', 400);
  }

  static totalMismatch() {
    return new BusinessError(ERROR_CODES.TOTAL_MISMATCH, 'Total incohérent', 400);
  }

  static forbidden(message = 'Action non autorisée') {
    return new BusinessError(ERROR_CODES.FORBIDDEN, message, 403);
  }

  static notFound(entity = 'Ressource') {
    return new BusinessError(ERROR_CODES.NOT_FOUND, `${entity} non trouvé(e)`, 404);
  }

  static conflict(message = 'Conflit') {
    return new BusinessError(ERROR_CODES.CONFLICT, message, 409);
  }

  static duplicateBarcode() {
    return new BusinessError(ERROR_CODES.DUPLICATE_BARCODE, 'Code-barres déjà utilisé', 409);
  }

  static duplicateCard() {
    return new BusinessError(ERROR_CODES.DUPLICATE_CARD, 'Code carte déjà utilisé', 409);
  }

  static unauthorized(message = 'Non authentifié') {
    return new BusinessError(ERROR_CODES.UNAUTHORIZED, message, 401);
  }
}

/**
 * Middleware global de gestion d'erreurs.
 * Doit être le dernier middleware ajouté.
 */
export function errorHandler(err: Error, req: Request, res: Response, next: NextFunction): void {
  // Erreur métier connue
  if (err instanceof BusinessError) {
    res.status(err.statusCode).json({
      code: err.code,
      message: err.message,
      details: err.details
    });
    return;
  }

  // Erreur de validation Zod
  if (err instanceof ZodError) {
    res.status(400).json({
      code: 'VALIDATION_ERROR',
      message: 'Données invalides',
      details: err.errors.map(e => ({
        field: e.path.join('.'),
        message: e.message
      }))
    });
    return;
  }

  // Erreur Prisma
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    handlePrismaError(err, res);
    return;
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    res.status(400).json({
      code: 'VALIDATION_ERROR',
      message: 'Données invalides pour la base de données'
    });
    return;
  }

  // Erreur non gérée
  const requestId = req.requestId || 'unknown';
  logger.error({ err, requestId, path: req.path, method: req.method }, 'Unhandled error');

  res.status(500).json({
    code: 'INTERNAL_ERROR',
    message: 'Erreur interne du serveur',
    requestId
  });
}

/**
 * Gère les erreurs Prisma connues (contraintes uniques, FK, etc.)
 */
function handlePrismaError(err: Prisma.PrismaClientKnownRequestError, res: Response): void {
  switch (err.code) {
    case 'P2002': { // Unique constraint violation
      const target = (err.meta?.['target'] as string[])?.join(', ') || 'champ';
      if (target.includes('barcode')) {
        res.status(409).json({ code: ERROR_CODES.DUPLICATE_BARCODE, message: 'Code-barres déjà utilisé' });
      } else if (target.includes('cardCode')) {
        res.status(409).json({ code: ERROR_CODES.DUPLICATE_CARD, message: 'Code carte déjà utilisé' });
      } else if (target.includes('login')) {
        res.status(409).json({ code: ERROR_CODES.CONFLICT, message: 'Identifiant déjà utilisé' });
      } else {
        res.status(409).json({ code: ERROR_CODES.CONFLICT, message: `${target} doit être unique` });
      }
      break;
    }
    case 'P2003': { // Foreign key constraint
      const field = (err.meta?.['field_name'] as string) || 'champ';
      res.status(400).json({ code: 'VALIDATION_ERROR', message: `Référence invalide : ${field}` });
      break;
    }
    case 'P2025': { // Record not found
      res.status(404).json({ code: ERROR_CODES.NOT_FOUND, message: 'Enregistrement non trouvé' });
      break;
    }
    default:
      logger.error({ err }, 'Unhandled Prisma error');
      res.status(500).json({ code: 'INTERNAL_ERROR', message: 'Erreur de base de données' });
  }
}

/**
 * Wrapper pour async route handlers — propage les erreurs au errorHandler.
 */
export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}