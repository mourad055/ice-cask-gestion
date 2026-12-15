/**
 * Utilitaires d'authentification — argon2id, JWT, refresh tokens.
 * PRD §13 : Sécurité, mots de passe argon2id, JWT court + refresh rotatif.
 */

import argon2 from 'argon2';
import { SignJWT, jwtVerify, JWTPayload } from 'jose';
import { randomBytes } from 'crypto';

// Configuration depuis variables d'environnement
const JWT_SECRET = new TextEncoder().encode(process.env['JWT_SECRET'] || 'dev-secret-change-me-32-chars-min');
const REFRESH_SECRET = new TextEncoder().encode(process.env['REFRESH_SECRET'] || 'dev-refresh-secret-change-me-32-chars');
const ACCESS_TTL = Number(process.env['ACCESS_TOKEN_TTL']) || 900000;      // 15 min
const REFRESH_TTL = Number(process.env['REFRESH_TOKEN_TTL']) || 604800000; // 7 jours

export interface TokenPayload extends JWTPayload {
  sub: string;        // user ID
  login: string;
  role: string;
  deviceId: string;
  type: 'access' | 'refresh';
}

/**
 * Hache un mot de passe avec argon2id.
 * PRD : argon2id, minimum 8 caractères, jamais journalisés.
 */
export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 2 ** 16, // 64 MB
    timeCost: 3,
    parallelism: 1
  });
}

/**
 * Vérifie un mot de passe contre son hash argon2id.
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

/**
 * Génère un access token JWT (15 min).
 */
export async function signAccessToken(payload: Omit<TokenPayload, 'type' | 'exp' | 'iat'>): Promise<string> {
  return new SignJWT({ ...payload, type: 'access' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(Math.floor((Date.now() + ACCESS_TTL) / 1000))
    .sign(JWT_SECRET);
}

/**
 * Génère un refresh token JWT (7 jours) — haché en base.
 */
export async function signRefreshToken(payload: Omit<TokenPayload, 'type' | 'exp' | 'iat'>): Promise<string> {
  return new SignJWT({ ...payload, type: 'refresh' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(Math.floor((Date.now() + REFRESH_TTL) / 1000))
    .sign(REFRESH_SECRET);
}

/**
 * Vérifie et décode un access token.
 */
export async function verifyAccessToken(token: string): Promise<TokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    if (payload.type !== 'access') return null;
    return payload as unknown as TokenPayload;
  } catch {
    return null;
  }
}

/**
 * Vérifie et décode un refresh token.
 */
export async function verifyRefreshToken(token: string): Promise<TokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, REFRESH_SECRET);
    if (payload.type !== 'refresh') return null;
    return payload as unknown as TokenPayload;
  } catch {
    return null;
  }
}

/**
 * Génère un hash SHA-256 pour stocker le refresh token en base.
 */
export function hashRefreshToken(token: string): string {
  // Note: en production, utiliser un hash plus lent ou pepper
  const { createHash } = require('crypto');
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Génère un token aléatoire sécurisé (pour clientUuid, deviceId, etc.)
 */
export function generateSecureToken(bytes = 32): string {
  return randomBytes(bytes).toString('hex');
}

/**
 * Génère un code de secours admin de 12 caractères (A-Z, 0-9 sans ambiguïtés).
 * PRD §9.1 F-03 : affiché une seule fois.
 */
export function generateRecoveryCode(): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans I, O, 0, 1
  let code = '';
  for (let i = 0; i < 12; i++) {
    code += charset[Math.floor(Math.random() * charset.length)];
  }
  return code;
}

/**
 * Génère un hash pour le code de secours (stocké en base).
 */
export async function hashRecoveryCode(code: string): Promise<string> {
  return hashPassword(code); // réutilise argon2id
}

/**
 * Vérifie un code de secours contre son hash.
 */
export async function verifyRecoveryCode(code: string, hash: string): Promise<boolean> {
  return verifyPassword(code, hash);
}

/**
 * Extrait le token d'accès depuis les headers (Authorization: Bearer ...) ou cookies.
 */
export function extractAccessToken(req: { headers: Record<string, string | undefined>; cookies?: Record<string, string> }): string | null {
  // 1. Header Authorization
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7);
  }

  // 2. Cookie (fallback pour navigateur)
  if (req.cookies?.accessToken) {
    return req.cookies.accessToken;
  }

  return null;
}

/**
 * Extrait le refresh token depuis les cookies (httpOnly).
 */
export function extractRefreshToken(req: { cookies?: Record<string, string> }): string | null {
  return req.cookies?.refreshToken || null;
}

/**
 * Options pour les cookies httpOnly.
 */
export const cookieOptions = {
  httpOnly: true,
  secure: process.env['NODE_ENV'] === 'production',
  sameSite: 'lax' as const,
  maxAge: REFRESH_TTL / 1000, // secondes
  path: '/'
};

export const accessCookieOptions = {
  ...cookieOptions,
  maxAge: ACCESS_TTL / 1000
};