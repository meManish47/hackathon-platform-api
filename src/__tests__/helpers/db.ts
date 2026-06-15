import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

export const prisma = new PrismaClient({
  datasources: {
    db: { url: process.env.DATABASE_URL ?? 'postgresql://manishkumar@localhost:5432/hackathon_db?schema=public' },
  },
});

/**
 * Wipe all test data in reverse dependency order.
 * Keeps schema intact — only clears rows.
 */
export const cleanDb = async () => {
  await prisma.announcementRead.deleteMany();
  await prisma.announcement.deleteMany();
  await prisma.score.deleteMany();
  await prisma.project.deleteMany();
  await prisma.teamMember.deleteMany();
  await prisma.registration.deleteMany();
  await prisma.team.deleteMany();
  await prisma.eventJudge.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
};

/** Create a user and return them + a plain-text password */
export const createTestUser = async (
  overrides: Partial<{
    email: string;
    username: string;
    full_name: string;
    role: 'participant' | 'organizer' | 'judge' | 'admin';
  }> = {}
) => {
  const password = 'testPassword123';
  const password_hash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: {
      email: overrides.email ?? `user_${Date.now()}@test.com`,
      username: overrides.username ?? `user_${Date.now()}`,
      full_name: overrides.full_name ?? 'Test User',
      password_hash,
      role: overrides.role ?? 'participant',
      is_verified: true,
    },
  });
  return { user, password };
};

/** Create an event owned by the given user */
export const createTestEvent = async (organizer_id: string, overrides: Record<string, any> = {}) => {
  return prisma.event.create({
    data: {
      slug: `test-event-${Date.now()}`,
      title: 'Test Event',
      description: 'A test event',
      organizer_id,
      status: 'open',
      max_team_size: 4,
      min_team_size: 1,
      ...overrides,
    },
  });
};

import crypto from 'crypto';

/** Create a team with the given leader inside an event */
export const createTestTeam = async (event_id: string, leader_id: string, memberCount = 1) => {
  const team = await prisma.team.create({
    data: {
      event_id,
      name: `Team ${Date.now()}`,
      invite_code: crypto.randomBytes(6).toString('hex').toUpperCase(),
      leader_id,
      is_open: true,
      members: {
        create: { user_id: leader_id, role: 'leader' },
      },
    },
  });
  return team;
};
