import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
} else {
  // Reuse client across warm Vercel Serverless invocations to avoid exhausting Neon pools
  globalForPrisma.prisma = prisma;
}

export async function connectDatabase() {
  try {
    await prisma.$connect();
    console.log('[PostgreSQL] Database connection established successfully.');
  } catch (err) {
    console.warn('[PostgreSQL] Could not connect to PostgreSQL server. Running in decoupled mode.');
  }
}
