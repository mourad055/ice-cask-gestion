/**
 * Middleware d'authentification et RBAC — PRD §6, §12, §13.
 * - requireAuth : vérifie access token JWT
 * - requirePermission(key) : vérifie permission selon matrice
 * - attachUser : attache req.user
 * - rateLimit : limite /auth/* (5 essais/30s)
 */

import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, extractAccessToken } from '../utils/auth.js';
import { prisma } from '../prisma/client.js';
import { requirePermission, requireAnyPermission, requireAllPermissions, AuthUser } from '@icecask/shared/permissions';
import { logger } from '../utils/logger.js';
import rateLimit from 'express-rate-limit';

// Étendre Request pour inclure user et deviceId
declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      deviceId?: string;
      requestId?: string;
    }
  }
}

// Helper pour caster req vers le type attendu par extractAccessToken
function toAuthRequest(req: Request): { headers: Record<string, string | undefined>; cookies?: Record<string, string> } {
  return {
    headers: req.headers as Record<string, string | undefined>,
    cookies: req.cookies as Record<string, string> | undefined
  };
}

/**
 * Middleware : authentification requise.
 * Vérifie le access token, attache l'utilisateur à req.user.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractAccessToken(toAuthRequest(req));

    if (!token) {
      res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Token d\'accès manquant'
      });
      return;
    }

    const payload = await verifyAccessToken(token);

    if (!payload) {
      res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Token invalide ou expiré'
      });
      return;
    }

    // Récupérer l'utilisateur complet depuis la base
    const user = await prisma.user.findUnique({
      where: { id: BigInt(payload.sub) },
      select: {
        id: true,
        login: true,
        name: true,
        role: true,
        active: true,
        failedCount: true,
        lockedUntil: true
      }
    });

    if (!user || !user.active) {
      res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Utilisateur inactif ou inexistant'
      });
      return;
    }

    // Vérifier si le compte est verrouillé
    if (user.lockedUntil && new Date(user.lockedUntil) > new Date()) {
      res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Compte temporairement verrouillé'
      });
      return;
    }

    req.user = {
      id: Number(user.id),
      login: user.login,
      name: user.name,
      role: user.role,
      deviceId: req.deviceId
    };

    next();
  } catch (error) {
    logger.error({ err: error }, 'Auth middleware error');
    res.status(500).json({
      code: 'INTERNAL_ERROR',
      message: 'Erreur d\'authentification'
    });
  }
}

/**
 * Middleware optionnel : attache l'utilisateur s'il y a un token valide.
 * Ne renvoie pas 401 si pas de token.
 */
export async function optionalAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractAccessToken(toAuthRequest(req));

    if (token) {
      const payload = await verifyAccessToken(token);
      if (payload) {
        const user = await prisma.user.findUnique({
          where: { id: BigInt(payload.sub) },
          select: { id: true, login: true, name: true, role: true, active: true }
        });
        if (user && user.active) {
          req.user = {
            id: Number(user.id),
            login: user.login,
            name: user.name,
            role: user.role,
            deviceId: req.deviceId
          };
        }
      }
    }
    next();
  } catch {
    next(); // Ignore errors, continue without auth
  }
}

/**
 * Middleware : extraction deviceId depuis header ou cookie.
 */
export function extractDeviceId(req: Request, res: Response, next: NextFunction): void {
  req.deviceId = (req.headers['x-device-id'] as string) || (req.cookies as Record<string, string> | undefined)?.deviceId || crypto.randomUUID();
  next();
}

/**
 * Rate limiting pour /auth/* — PRD : 5 échecs → 30s par identifiant ET par IP.
 * Utilise express-rate-limit avec clé combinée.
 */
export const authRateLimit = rateLimit({
  windowMs: 30 * 1000, // 30 secondes
  max: 5,
  keyGenerator: (req) => {
    const ip = req.ip || 'unknown';
    const login = req.body?.login || 'unknown';
    return `${ip}:${login}`;
  },
  handler: (req, res) => {
    res.status(429).json({
      code: 'RATE_LIMITED',
      message: 'Trop de tentatives, réessayez dans 30 secondes'
    });
  },
  standardHeaders: true,
  legacyHeaders: false
});

/**
 * Rate limiting général pour l'API.
 */
export const apiRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 300,
  keyGenerator: (req) => req.ip || 'unknown',
  handler: (req, res) => {
    res.status(429).json({
      code: 'RATE_LIMITED',
      message: 'Trop de requêtes, veuillez patienter'
    });
  }
});

/**
 * Re-exporte les middlewares de permission depuis @icecask/shared
 * pour utilisation directe dans les routes.
 */
export { requirePermission, requireAnyPermission, requireAllPermissions };