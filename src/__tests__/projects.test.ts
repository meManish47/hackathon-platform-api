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

describe('Projects', () => {
  beforeEach(async () => {
    await cleanDb();
  });

  // Test 15: submit after deadline returns 403
  it('should return 403 when submitting a project after the submission deadline', async () => {
    const { user: org } = await createTestUser({ role: 'organizer', username: 'org7', email: 'org7@test.com' });
    const pastDeadline = new Date(Date.now() - 60_000); // 1 minute ago
    const event = await createTestEvent(org.id, {
      status: 'active',
      submission_deadline: pastDeadline,
    });

    const { user: member, password } = await createTestUser({
      role: 'participant',
      username: 'member1',
      email: 'member1@test.com',
    });
    await prisma.registration.create({
      data: { event_id: event.id, user_id: member.id, status: 'confirmed' },
    });
    const team = await createTestTeam(event.id, member.id);

    // Create a draft project directly in DB
    await prisma.project.create({
      data: {
        event_id: event.id,
        team_id: team.id,
        title: 'Late Project',
        description: 'Description',
        status: 'draft',
      },
    });

    const token = await loginAs(member.email, password);

    const res = await api
      .post(`/api/v1/teams/${team.id}/project/submit`)
      .set(withToken(token));

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('DEADLINE_PASSED');
  });
});

describe('Judging — Score validation', () => {
  beforeEach(async () => {
    await cleanDb();
  });

  // Test 16: score outside 1-10 returns 400
  it('should return 400 when score values are outside 1-10 range', async () => {
    const { user: org } = await createTestUser({ role: 'organizer', username: 'org8', email: 'org8@test.com' });
    const event = await createTestEvent(org.id, { status: 'judging' });
    const { user: judge, password } = await createTestUser({
      role: 'judge',
      username: 'judge1',
      email: 'judge1@test.com',
    });

    // Assign judge to event
    await prisma.eventJudge.create({ data: { event_id: event.id, judge_id: judge.id, assigned_by: org.id } });

    const { user: member } = await createTestUser({ role: 'participant', username: 'mem2', email: 'mem2@test.com' });
    await prisma.registration.create({ data: { event_id: event.id, user_id: member.id, status: 'confirmed' } });
    const team = await createTestTeam(event.id, member.id);
    const project = await prisma.project.create({
      data: {
        event_id: event.id,
        team_id: team.id,
        title: 'Project X',
        description: 'Cool project',
        status: 'submitted',
        submitted_at: new Date(),
      },
    });

    const token = await loginAs(judge.email, password);

    const res = await api
      .post(`/api/v1/judge/projects/${project.id}/score`)
      .set(withToken(token))
      .send({
        innovation: 11,   // out of range
        technical: 8,
        impact: 7,
        presentation: 9,
      });

    expect(res.status).toBe(400);
  });
});
