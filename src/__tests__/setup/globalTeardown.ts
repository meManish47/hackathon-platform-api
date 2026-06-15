import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({
  datasources: {
    db: { url: process.env.DATABASE_URL ?? 'postgresql://manishkumar@localhost:5432/hackathon_db?schema=public' },
  },
});

module.exports = async () => {
  await prisma.$disconnect();
  console.log('\n[Test] Disconnected from test database');
};
