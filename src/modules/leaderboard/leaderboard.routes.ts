import { Router } from 'express';
import { authenticateToken } from '@/middleware/auth';
import { getLeaderboard, liveLeaderboard } from './leaderboard.controller';

const router = Router({ mergeParams: true }); // :id = event_id

/**
 * @openapi
 * /api/v1/events/{id}/leaderboard/live:
 *   get:
 *     tags: [Leaderboard]
 *     summary: Live SSE stream for leaderboard updates
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Server-Sent Events stream
 *         content:
 *           text/event-stream:
 *             schema:
 *               type: string
 */
router.get('/live', authenticateToken, liveLeaderboard);

/**
 * @openapi
 * /api/v1/events/{id}/leaderboard:
 *   get:
 *     tags: [Leaderboard]
 *     summary: Get ranked leaderboard (Redis cached for 60s)
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 50 }
 *     responses:
 *       200:
 *         description: Paginated leaderboard
 *       403:
 *         description: Leaderboard not published yet
 */
router.get('/', authenticateToken, getLeaderboard);

export default router;
