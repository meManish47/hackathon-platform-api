import { Request, Response } from 'express';
import { prisma } from '@/config/db';
import { redisClient, createSubscriber } from '@/config/redis';
import { successResponse, errorResponse } from '@/utils/apiResponse';
import { parsePagination } from '@/utils/pagination';

const CACHE_TTL = 60; // seconds
const cacheKey = (event_id: string) => `leaderboard:${event_id}`;

// ─────────────────────────────────────────────────────────────────────────────
// Shared computation + caching
// ─────────────────────────────────────────────────────────────────────────────

interface LeaderboardEntry {
  rank: number;
  project_id: string;
  project_title: string;
  team_id: string;
  team_name: string;
  average_score: number;
  submitted_at: string; // ISO string for JSON-safe caching
  score_count: number;
}

export const computeLeaderboard = async (event_id: string): Promise<LeaderboardEntry[]> => {
  const projects = await prisma.project.findMany({
    where: {
      event_id,
      status: { in: ['submitted', 'under_review', 'scored'] },
    },
    include: {
      team: { select: { id: true, name: true } },
      scores: { select: { total: true } },
    },
    orderBy: { submitted_at: 'asc' },
  });

  const entries = projects
    .filter((p) => p.scores.length > 0)
    .map((p) => ({
      project_id: p.id,
      project_title: p.title,
      team_id: p.team.id,
      team_name: p.team.name,
      average_score: parseFloat(
        (p.scores.reduce((sum, s) => sum + s.total, 0) / p.scores.length).toFixed(2)
      ),
      submitted_at: (p.submitted_at ?? p.created_at).toISOString(),
      score_count: p.scores.length,
    }));

  entries.sort((a, b) => {
    if (b.average_score !== a.average_score) return b.average_score - a.average_score;
    return new Date(a.submitted_at).getTime() - new Date(b.submitted_at).getTime();
  });

  return entries.map((e, i) => ({ rank: i + 1, ...e }));
};

const getFromCacheOrDB = async (event_id: string): Promise<{ data: LeaderboardEntry[]; cached: boolean }> => {
  const raw = await redisClient.get(cacheKey(event_id));
  if (raw) return { data: JSON.parse(raw), cached: true };

  const data = await computeLeaderboard(event_id);
  await redisClient.setex(cacheKey(event_id), CACHE_TTL, JSON.stringify(data));
  return { data, cached: false };
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /events/:id/leaderboard
// ─────────────────────────────────────────────────────────────────────────────
export const getLeaderboard = async (req: Request, res: Response) => {
  try {
    const event_id = req.params.id as string;
    const role = req.user?.role;

    const event = await prisma.event.findUnique({ where: { id: event_id } });
    if (!event) return res.status(404).json(errorResponse('Event not found', 'NOT_FOUND', 404));

    const isPrivileged = role === 'organizer' || role === 'admin' || role === 'judge';
    if (!isPrivileged && !event.is_leaderboard_published) {
      return res.status(403).json(errorResponse('Leaderboard is not yet published', 'FORBIDDEN', 403));
    }

    const pagination = parsePagination(req.query as Record<string, string>);
    const { data: leaderboard, cached } = await getFromCacheOrDB(event_id);

    const { page, limit } = pagination;
    const start = (page - 1) * limit;
    const paginated = leaderboard.slice(start, start + limit);

    return res.status(200).json(
      successResponse({
        data: paginated,
        meta: {
          total: leaderboard.length,
          page,
          limit,
          totalPages: Math.ceil(leaderboard.length / limit),
          cached,
          cache_ttl_seconds: CACHE_TTL,
        },
      })
    );
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /events/:id/leaderboard/live — SSE backed by Redis Pub/Sub
// ─────────────────────────────────────────────────────────────────────────────
export const liveLeaderboard = async (req: Request, res: Response) => {
  const event_id = req.params.id as string;

  const event = await prisma.event.findUnique({ where: { id: event_id } });
  if (!event) return res.status(404).json(errorResponse('Event not found', 'NOT_FOUND', 404));

  // SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const channel = `leaderboard:${event_id}`;

  // Each SSE client gets its own subscriber connection
  const sub = createSubscriber();

  const sendLeaderboard = async () => {
    try {
      const { data } = await getFromCacheOrDB(event_id);
      res.write(`event: leaderboard_update\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    } catch {
      res.write(`event: error\ndata: ${JSON.stringify({ message: 'Failed to compute leaderboard' })}\n\n`);
    }
  };

  // Send current snapshot immediately
  await sendLeaderboard();

  // Subscribe to Redis Pub/Sub — send update whenever a score changes
  sub.subscribe(channel, (err) => {
    if (err) {
      console.error('[SSE] subscribe error:', err.message);
      res.end();
    }
  });

  sub.on('message', (_chan: string, _msg: string) => {
    // Score changed — recompute and push to client
    sendLeaderboard();
  });

  sub.on('error', (err) => {
    console.error('[SSE] subscriber error:', err.message);
    res.end();
  });

  // Send keep-alive comments every 25s to prevent proxy timeouts
  const keepAlive = setInterval(() => {
    res.write(': keep-alive\n\n');
  }, 25_000);

  // Cleanup on client disconnect
  req.on('close', () => {
    clearInterval(keepAlive);
    sub.unsubscribe(channel).catch(() => {});
    sub.quit().catch(() => {});
    res.end();
  });
};
