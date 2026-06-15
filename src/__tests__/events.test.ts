import { describe, expect, it, afterAll, beforeEach } from '@jest/globals';
import { api, loginAs, withToken } from './helpers/request';
import { cleanDb, createTestUser, createTestEvent } from './helpers/db';

afterAll(async () => {
  const { redisClient, publisherClient } = await import('@/config/redis');
  await redisClient.quit();
  await publisherClient.quit();
  const { prisma } = await import('@/config/db');
  await prisma.$disconnect();
});

describe('Events — GET /events', () => {
  beforeEach(async () => {
    await cleanDb();
  });

  // Test 8
  it('should return a paginated list of public events', async () => {
    const { user } = await createTestUser({ role: 'organizer', username: 'org1', email: 'org1@test.com' });
    await createTestEvent(user.id, { status: 'open', is_public: true });
    await createTestEvent(user.id, { status: 'active', is_public: true, slug: `ev2-${Date.now()}` });

    const res = await api.get('/api/v1/events');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.meta.total).toBe(2);
    expect(Array.isArray(res.body.data.data)).toBe(true);
    expect(res.body.data.meta).toHaveProperty('page');
    expect(res.body.data.meta).toHaveProperty('limit');
    expect(res.body.data.meta).toHaveProperty('totalPages');
  });
});

describe('Events — POST /events', () => {
  beforeEach(async () => {
    await cleanDb();
  });

  // Test 9
  it('should return 403 when a participant tries to create an event', async () => {
    const { user, password } = await createTestUser({ role: 'participant', username: 'p1', email: 'p1@test.com' });
    const token = await loginAs(user.email, password);

    const res = await api
      .post('/api/v1/events')
      .set(withToken(token))
      .send({
        title: 'Sneaky Event',
        description: 'This should be rejected',
      });

    expect(res.status).toBe(403);
  });

  // Test 10
  it('should allow an organizer to create an event and return it with auto-generated slug', async () => {
    const { user, password } = await createTestUser({ role: 'organizer', username: 'org2', email: 'org2@test.com' });
    const token = await loginAs(user.email, password);

    const res = await api
      .post('/api/v1/events')
      .set(withToken(token))
      .send({
        title: 'My Hackathon',
        description: 'An awesome hackathon for everyone',
        status: 'open',
        max_team_size: 4,
        min_team_size: 1,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.title).toBe('My Hackathon');
    expect(res.body.data.slug).toBeDefined();
    expect(res.body.data.slug).toContain('my-hackathon');
    expect(res.body.data.organizer_id).toBe(user.id);
  });
});
