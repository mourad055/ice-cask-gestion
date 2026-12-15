/**
 * Point d'entrée API — Ice & Cask Gestion.
 * Utilise la factory buildApp pour permettre l'injection de dépendances (tests).
 */

import 'dotenv/config';
import { buildApp } from './app.js';
import { prisma } from './prisma/client.js';

const PORT = Number(process.env['PORT']) || 3000;

const app = buildApp({ prisma });

let server: ReturnType<typeof app.listen>;

async function start() {
  try {
    await prisma.$connect();
    console.log('✓ Database connected');

    server = app.listen(PORT, () => {
      console.log(`✓ API listening on http://localhost:${PORT}`);
      console.log(`  Environment: ${process.env['NODE_ENV'] || 'development'}`);
    });
  } catch (error) {
    console.error('Failed to start:', error);
    process.exit(1);
  }
}

async function shutdown(signal: string) {
  console.log(`\n${signal} received, shutting down gracefully...`);

  if (server) {
    server.close(async () => {
      console.log('HTTP server closed');
      await prisma.$disconnect();
      console.log('Database disconnected');
      process.exit(0);
    });

    setTimeout(() => {
      console.error('Forced shutdown');
      process.exit(1);
    }, 10000);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  shutdown('uncaughtException');
});

start();

export { app };