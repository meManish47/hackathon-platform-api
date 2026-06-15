import { describe, expect, it, afterAll, beforeEach } from '@jest/globals';
import { api, loginAs, withToken } from './helpers/request';
import { cleanDb, createTestUser, createTestEvent, prisma } from './helpers/db';

afterAll(async () => {
  const { redisClient, publisherClient } = await import('@/config/redis');
  await redisClient.quit();
  await publisherClient.quit();
  const { prisma: dbClient } = await import('@/config/db');
  await dbClient.$disconnect();
});

describe('Registrations', () => {
  beforeEach(async () => {
    await cleanDb();
  });

  // Test 11
  it('should return 409 on duplicate registration', async () => {
    const { user: org } = await createTestUser({ role: 'organizer', username: 'org3', email: 'org3@test.com' });
    const { user: participant, password } = await createTestUser({
      role: 'participant',
      username: 'p2',
      email: 'p2@test.com',
    });
    const event = await createTestEvent(org.id, { status: 'open' });
    const token = await loginAs(participant.email, password);

    // First registration
    const first = await api
      .post(`/api/v1/events/${event.id}/register`)
      .set(withToken(token));
    expect(first.status).toBe(201);

    // Duplicate registration
    const second = await api
      .post(`/api/v1/events/${event.id}/register`)
      .set(withToken(token));
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('CONFLICT');
  });

  // Test 12
  it('should return 401 when unauthenticated user tries to register', async () => {
    const { user: org } = await createTestUser({ role: 'organizer', username: 'org4', email: 'org4@test.com' });
    const event = await createTestEvent(org.id, { status: 'open' });

    const res = await api.post(`/api/v1/events/${event.id}/register`);
    expect(res.status).toBe(401);
  });
});
