/**
 * Factory pour créer l'app Express — utilisée par le serveur principal et les tests.
 * Permet d'injecter un PrismaClient (ex: testPrisma).
 */

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import { requestLogger } from './utils/logger.js';
import { errorHandler, asyncHandler } from './middleware/errorHandler.js';
import { extractDeviceId } from './middleware/auth.js';
import { apiRateLimit, authRateLimit } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import usersRoutes from './routes/users.js';
import settingsRoutes from './routes/settings.js';
import healthRoutes from './routes/health.js';
import productsRoutes from './routes/products.js';
import categoriesRoutes from './routes/categories.js';
import suppliersRoutes from './routes/suppliers.js';
import stockRoutes from './routes/stock.js';
import receptionsRoutes from './routes/receptions.js';
import purchaseOrdersRoutes, { reorderRouter } from './routes/purchaseOrders.js';
import salesRoutes from './routes/sales.js';
import customersRoutes from './routes/customers.js';
import closuresRoutes from './routes/closures.js';
import expensesRoutes, { expenseCategoriesRouter } from './routes/expenses.js';
import accountingRoutes, { exportsRouter } from './routes/accounting.js';
import dashboardRoutes from './routes/dashboard.js';
import auditRoutes from './routes/audit.js';
import { prisma as defaultPrisma } from './prisma/client.js';

export interface AppDependencies {
  prisma?: PrismaClient;
  appOrigin?: string;
}

export function buildApp(deps: AppDependencies = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const APP_ORIGIN = deps.appOrigin || process.env['APP_ORIGIN'] || 'http://localhost:5173';

  const app = express();
  const PORT = Number(process.env['PORT']) || 3000;

  // ─── Middlewares globaux ───
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'", APP_ORIGIN],
        frameAncestors: ["'none'"]
      }
    },
    crossOriginEmbedderPolicy: false
  }));

  app.use(cors({
    origin: APP_ORIGIN,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Device-ID', 'X-Request-ID']
  }));

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(extractDeviceId);
  app.use(requestLogger());
  app.use(apiRateLimit);

  // ─── Routes ───
  app.use('/api/auth', authRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/products', productsRoutes);
  app.use('/api/categories', categoriesRoutes);
  app.use('/api/suppliers', suppliersRoutes);
  app.use('/api/stock', stockRoutes);
  app.use('/api/receptions', receptionsRoutes);
  app.use('/api/purchase-orders', purchaseOrdersRoutes);
  app.use('/api/reorder-suggestions', reorderRouter);
  app.use('/api/sales', salesRoutes);
  app.use('/api/customers', customersRoutes);
  app.use('/api/closures', closuresRoutes);
  app.use('/api/expenses', expensesRoutes);
  app.use('/api/expense-categories', expenseCategoriesRouter);
  app.use('/api/accounting', accountingRoutes);
  app.use('/api/exports', exportsRouter);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/audit', auditRoutes);
  app.use('/api', healthRoutes);

  // ─── 404 ───
  app.use((req, res) => {
    res.status(404).json({
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.path} non trouvée`
    });
  });

  // ─── Error handler ───
  app.use(errorHandler);

  return app;
}

// Export pour le serveur principal
export function createServer(deps: AppDependencies = {}) {
  const app = buildApp(deps);
  const PORT = Number(process.env['PORT']) || 3000;

  const server = app.listen(PORT, () => {
    console.log(`✓ API listening on http://localhost:${PORT}`);
    console.log(`  Environment: ${process.env['NODE_ENV'] || 'development'}`);
  });

  return { app, server };
}