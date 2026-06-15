import { PrismaClient, UserRole, EventStatus } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');
  
  // Create password hash
  const password_hash = await bcrypt.hash('password123', 10);

  // Users
  const admin = await prisma.user.upsert({
    where: { email: 'admin@hackathon.local' },
    update: {},
    create: {
      email: 'admin@hackathon.local',
      username: 'admin',
      password_hash,
      full_name: 'Admin User',
      role: UserRole.admin,
      is_verified: true,
    },
  });

  const organizer = await prisma.user.upsert({
    where: { email: 'organizer@hackathon.local' },
    update: {},
    create: {
      email: 'organizer@hackathon.local',
      username: 'organizer1',
      password_hash,
      full_name: 'Main Organizer',
      role: UserRole.organizer,
      is_verified: true,
    },
  });

  const judge = await prisma.user.upsert({
    where: { email: 'judge@hackathon.local' },
    update: {},
    create: {
      email: 'judge@hackathon.local',
      username: 'expertjudge',
      password_hash,
      full_name: 'Expert Judge',
      role: UserRole.judge,
      is_verified: true,
    },
  });

  const participant1 = await prisma.user.upsert({
    where: { email: 'p1@hackathon.local' },
    update: {},
    create: {
      email: 'p1@hackathon.local',
      username: 'coder_p1',
      password_hash,
      full_name: 'Participant One',
      role: UserRole.participant,
      is_verified: true,
    },
  });

  const participant2 = await prisma.user.upsert({
    where: { email: 'p2@hackathon.local' },
    update: {},
    create: {
      email: 'p2@hackathon.local',
      username: 'coder_p2',
      password_hash,
      full_name: 'Participant Two',
      role: UserRole.participant,
      is_verified: true,
    },
  });

  // Event
  const event = await prisma.event.upsert({
    where: { slug: 'global-hackathon-2026' },
    update: {},
    create: {
      slug: 'global-hackathon-2026',
      title: 'Global Hackathon 2026',
      description: 'The biggest hackathon of the year.',
      organizer_id: organizer.id,
      status: EventStatus.active,
      max_team_size: 4,
      min_team_size: 1,
      is_public: true,
      tags: ['AI', 'Web3', 'Open Source'],
    },
  });

  // Teams
  const team1 = await prisma.team.upsert({
    where: { invite_code: 'TEAM-ALPHA-123' },
    update: {},
    create: {
      event_id: event.id,
      name: 'Alpha Team',
      invite_code: 'TEAM-ALPHA-123',
      leader_id: participant1.id,
      track: 'AI',
      members: {
        create: [
          {
            user_id: participant1.id,
            role: 'leader',
          },
        ],
      },
    },
  });

  const team2 = await prisma.team.upsert({
    where: { invite_code: 'TEAM-BETA-456' },
    update: {},
    create: {
      event_id: event.id,
      name: 'Beta Squad',
      invite_code: 'TEAM-BETA-456',
      leader_id: participant2.id,
      track: 'Web3',
      members: {
        create: [
          {
            user_id: participant2.id,
            role: 'leader',
          },
        ],
      },
    },
  });

  console.log('Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
