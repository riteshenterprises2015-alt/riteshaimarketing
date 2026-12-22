import { PrismaClient } from '@prisma/client';

// Singleton Prisma client to prevent multiple connections in dev (hot reload)
declare global {
  var __prisma: PrismaClient | undefined;
}

export const db =
  globalThis.__prisma ||
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['query', 'info', 'warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalThis.__prisma = db;

  // Graceful shutdown
  process.on('beforeExit', async () => {
    await db.$disconnect();
  });
}

export default db;
