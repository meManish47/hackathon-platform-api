import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({
  datasources: {
    db: { url: process.env.DATABASE_URL ?? 'postgresql://manishkumar@localhost:5432/hackathon_db?schema=public' },
  },
});

module.exports = async () => {
  // Ensure we are connected and migrations are applied
  await prisma.$connect();
  console.log('\n[Test] Connected to test database');
  (global as any).__PRISMA__ = prisma;
};
