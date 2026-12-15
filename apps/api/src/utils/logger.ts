/**
 * Logger Pino — logs JSON structurés, pretty en développement.
 * PRD §15 : logs pino JSON, rotation Docker.
 */

import pino from 'pino';
import { env } from 'process';

const isDev = env.NODE_ENV !== 'production';

export const logger = pino({
  level: env.LOG_LEVEL || (isDev ? 'debug' : 'info'),
  transport: isDev ? {
    target: 'pino-pretty',
    options: {
      colorize: true,
      translateTime: 'HH:MM:ss Z',
      ignore: 'pid,hostname'
    }
  } : undefined,
  formatters: {
    level: (label) => ({ level: label })
  },
  timestamp: () => `,"time":"${new Date().toISOString()}"`,
  base: {
    service: 'icecask-api',
    env: env.NODE_ENV || 'development'
  }
}) as pino.Logger & {
  child: (bindings: Record<string, unknown>) => pino.Logger;
};

/**
 * Crée un logger enfant avec contexte lié (requestId, userId, etc.)
 */
export function createChildLogger(bindings: Record<string, unknown>) {
  return logger.child(bindings);
}

/**
 * Middleware Express pour logger les requêtes HTTP.
 */
export function requestLogger() {
  return (req: any, res: any, next: any) => {
    const start = Date.now();
    const requestId = req.headers['x-request-id'] || crypto.randomUUID();

    req.requestId = requestId;
    req.log = logger.child({ requestId, method: req.method, url: req.originalUrl, ip: req.ip });

    res.on('finish', () => {
      const duration = Date.now() - start;
      const log = req.log || logger;
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';

      log[level]({
        statusCode: res.statusCode,
        durationMs: duration,
        userAgent: req.headers['user-agent'],
        userId: req.user?.id
      }, `${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`);
    });

    next();
  };
}

/**
 * Wrapper pour logger les erreurs avec stack trace.
 */
export function logError(logger: pino.Logger, error: Error, context?: Record<string, unknown>) {
  logger.error({ err: error, ...context }, error.message);
}