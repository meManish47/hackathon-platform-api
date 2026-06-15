import { describe, expect, it, afterAll, beforeEach } from '@jest/globals';
import { api, loginAs, withToken } from './helpers/request';
import { cleanDb, createTestUser } from './helpers/db';

// Disconnect Redis and Prisma after all tests in this suite
afterAll(async () => {
  const { redisClient, publisherClient } = await import('@/config/redis');
  await redisClient.quit();
  await publisherClient.quit();
  const { prisma } = await import('@/config/db');
  await prisma.$disconnect();
});

describe('Auth — POST /auth/register', () => {
  beforeEach(async () => {
    await cleanDb();
  });

  // Test 1
  it('should create a user and return profile without password_hash', async () => {
    const res = await api.post('/api/v1/auth/register').send({
      email: 'newuser@test.com',
      password: 'password123',
      full_name: 'New User',
      username: 'newuser',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.email).toBe('newuser@test.com');
    expect(res.body.data.role).toBe('participant');
    expect(res.body.data.password_hash).toBeUndefined();
    expect(res.body.data.refresh_token).toBeUndefined();
  });

  // Test 2
  it('should return 409 when email is already taken', async () => {
    await createTestUser({ email: 'dup@test.com', username: 'dup1' });

    const res = await api.post('/api/v1/auth/register').send({
      email: 'dup@test.com',
      password: 'password123',
      full_name: 'Duplicate',
      username: 'dup2',
    });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFLICT');
  });

  // Test 3
  it('should return 400 when email is invalid', async () => {
    const res = await api.post('/api/v1/auth/register').send({
      email: 'not-an-email',
      password: 'password123',
      full_name: 'Bad Email',
      username: 'bademail',
    });

    expect(res.status).toBe(400);
  });
});

describe('Auth — POST /auth/login', () => {
  beforeEach(async () => {
    await cleanDb();
  });

  // Test 4
  it('should return access token and user profile on valid credentials', async () => {
    const { user, password } = await createTestUser({ email: 'login@test.com', username: 'loginuser' });

    const res = await api.post('/api/v1/auth/login').send({
      email: user.email,
      password,
    });

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.user.email).toBe(user.email);
    expect(res.body.data.user.password_hash).toBeUndefined();
    // refresh_token cookie should be set
    expect(res.headers['set-cookie']).toBeDefined();
  });

  // Test 5
  it('should return 401 when password is wrong', async () => {
    const { user } = await createTestUser({ email: 'wrong@test.com', username: 'wrongpass' });

    const res = await api.post('/api/v1/auth/login').send({
      email: user.email,
      password: 'completelyWrongPassword!',
    });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });
});

describe('Auth — GET /auth/me', () => {
  beforeEach(async () => {
    await cleanDb();
  });

  // Test 6
  it('should return 401 when no Bearer token is provided', async () => {
    const res = await api.get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });
});

describe('Auth — POST /auth/refresh', () => {
  beforeEach(async () => {
    await cleanDb();
  });

  // Test 7
  it('should return a new access token when refresh cookie is valid', async () => {
    const { user, password } = await createTestUser({ email: 'refresh@test.com', username: 'refreshuser' });

    // Login to get the refresh_token cookie
    const loginRes = await api.post('/api/v1/auth/login').send({
      email: user.email,
      password,
    });

    expect(loginRes.status).toBe(200);
    const cookies = loginRes.headers['set-cookie'] as unknown as string[];
    const refreshCookie = cookies.find((c: string) => c.startsWith('refresh_token='));
    expect(refreshCookie).toBeDefined();

    // Use the cookie to refresh
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const refreshRes = await api
      .post('/api/v1/auth/refresh')
      .set('Cookie', refreshCookie!);

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeDefined();
    // New token should differ from original
    expect(refreshRes.body.data.accessToken).not.toBe(loginRes.body.data.accessToken);
  });
});
