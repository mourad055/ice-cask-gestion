/**
 * Middleware de validation Zod — PRD : validation zod de toutes les entrées.
 */

import { Request, Response, NextFunction } from 'express';
import { AnyZodObject, ZodError, ZodTypeAny } from 'zod';
import { logger } from '../utils/logger.js';

/**
 * Middleware factory : valide req.body, req.query, req.params selon schémas Zod.
 * Renvoie 400 avec détails si invalide.
 */
export function validate(schema: AnyZodObject) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params
      });
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const details = error.errors.map(e => ({
          field: e.path.join('.'),
          message: e.message,
          code: e.code
        }));

        logger.warn({ details, path: req.path }, 'Validation failed');

        res.status(400).json({
          code: 'VALIDATION_ERROR',
          message: 'Données invalides',
          details
        });
        return;
      }
      next(error);
    }
  };
}

/**
 * Valide seulement req.body.
 */
export function validateBody(schema: ZodTypeAny) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      req.body = await schema.parseAsync(req.body);
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const details = error.errors.map(e => ({
          field: e.path.join('.'),
          message: e.message,
          code: e.code
        }));

        res.status(400).json({
          code: 'VALIDATION_ERROR',
          message: 'Données invalides',
          details
        });
        return;
      }
      next(error);
    }
  };
}

/**
 * Valide seulement req.query.
 */
export function validateQuery(schema: AnyZodObject) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      req.query = await schema.parseAsync(req.query);
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const details = error.errors.map(e => ({
          field: e.path.join('.'),
          message: e.message,
          code: e.code
        }));

        res.status(400).json({
          code: 'VALIDATION_ERROR',
          message: 'Paramètres invalides',
          details
        });
        return;
      }
      next(error);
    }
  };
}

/**
 * Valide seulement req.params.
 */
export function validateParams(schema: AnyZodObject) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      req.params = await schema.parseAsync(req.params);
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const details = error.errors.map(e => ({
          field: e.path.join('.'),
          message: e.message,
          code: e.code
        }));

        res.status(400).json({
          code: 'VALIDATION_ERROR',
          message: 'Paramètres d\'URL invalides',
          details
        });
        return;
      }
      next(error);
    }
  };
}