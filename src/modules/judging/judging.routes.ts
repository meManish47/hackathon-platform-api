import { Router } from 'express';
import { validate } from '@/middleware/validate';
import { authenticateToken } from '@/middleware/auth';
import { requireRole } from '@/middleware/role';
import { submitScoreSchema, updateScoreSchema } from './judging.schema';
import {
  getAssignedProjects,
  getProjectForJudge,
  submitScore,
  updateScore,
} from './judging.controller';

const router = Router();

/**
 * @openapi
 * /api/v1/judge/projects:
 *   get:
 *     tags: [Judging]
 *     summary: List all projects assigned to the current judge
 *     security: [{ BearerAuth: [] }]
 *     responses:
 *       200: { description: List of assigned projects annotated with review status }
 */
router.get('/projects', authenticateToken, requireRole('judge'), getAssignedProjects);

/**
 * @openapi
 * /api/v1/judge/projects/{id}:
 *   get:
 *     tags: [Judging]
 *     summary: Get specific project detail for judging
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Project data with judge's current score }
 *       403: { description: Not assigned to judge this event }
 */
router.get('/projects/:id', authenticateToken, requireRole('judge'), getProjectForJudge);

/**
 * @openapi
 * /api/v1/judge/projects/{id}/score:
 *   post:
 *     tags: [Judging]
 *     summary: Submit initial score for a project
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [innovation, technical, impact, presentation]
 *             properties:
 *               innovation: { type: number, minimum: 1, maximum: 10 }
 *               technical: { type: number, minimum: 1, maximum: 10 }
 *               impact: { type: number, minimum: 1, maximum: 10 }
 *               presentation: { type: number, minimum: 1, maximum: 10 }
 *               comments: { type: string }
 *     responses:
 *       201: { description: Score submitted }
 *       400: { description: Invalid score values }
 *       409: { description: Score already exists, use PATCH }
 *   patch:
 *     tags: [Judging]
 *     summary: Update existing score (blocked if leaderboard published)
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Score updated }
 *       403: { description: Leaderboard already published }
 */
router.post('/projects/:id/score', authenticateToken, requireRole('judge'), validate(submitScoreSchema), submitScore);
router.patch('/projects/:id/score', authenticateToken, requireRole('judge'), validate(updateScoreSchema), updateScore);

export default router;
