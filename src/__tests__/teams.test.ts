import { describe, expect, it, afterAll, beforeEach } from '@jest/globals';
import { api, loginAs, withToken } from './helpers/request';
import { cleanDb, createTestUser, createTestEvent, createTestTeam, prisma } from './helpers/db';

afterAll(async () => {
  const { redisClient, publisherClient } = await import('@/config/redis');
  await redisClient.quit();
  await publisherClient.quit();
  const { prisma: dbClient } = await import('@/config/db');
  await dbClient.$disconnect();
});

describe('Teams', () => {
  beforeEach(async () => {
    await cleanDb();
  });

  // Test 13: joining a full team returns 409
  it('should return 409 when joining a team that is already at max capacity', async () => {
    const { user: org } = await createTestUser({ role: 'organizer', username: 'org5', email: 'org5@test.com' });
    // max_team_size = 1 → team is full after leader joins
    const event = await createTestEvent(org.id, { status: 'open', max_team_size: 1 });

    const { user: leader, password: leaderPass } = await createTestUser({
      role: 'participant',
      username: 'leader1',
      email: 'leader1@test.com',
    });
    // Register leader
    await prisma.registration.create({
      data: { event_id: event.id, user_id: leader.id, status: 'confirmed' },
    });
    const team = await createTestTeam(event.id, leader.id);

    // Create a second participant and register them
    const { user: joiner, password: joinerPass } = await createTestUser({
      role: 'participant',
      username: 'joiner1',
      email: 'joiner1@test.com',
    });
    await prisma.registration.create({
      data: { event_id: event.id, user_id: joiner.id, status: 'confirmed' },
    });
    const joinerToken = await loginAs(joiner.email, joinerPass);

    const res = await api
      .post('/api/v1/teams/join')
      .set(withToken(joinerToken))
      .send({ invite_code: team.invite_code });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TEAM_FULL');
  });

  // Test 14: non-registrant cannot create a team
  it('should return 403 when a non-registrant tries to create a team', async () => {
    const { user: org } = await createTestUser({ role: 'organizer', username: 'org6', email: 'org6@test.com' });
    const event = await createTestEvent(org.id, { status: 'open' });

    // Participant with NO registration
    const { user: p, password } = await createTestUser({
      role: 'participant',
      username: 'notreg1',
      email: 'notreg1@test.com',
    });
    const token = await loginAs(p.email, password);

    const res = await api
      .post(`/api/v1/events/${event.id}/teams`)
      .set(withToken(token))
      .send({ name: 'Sneaky Team', is_open: true });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });
});
