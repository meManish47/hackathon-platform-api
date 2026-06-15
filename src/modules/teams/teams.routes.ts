import { Router } from 'express';
import { validate } from '@/middleware/validate';
import { authenticateToken } from '@/middleware/auth';
import { requireRole } from '@/middleware/role';
import { createTeamSchema, joinTeamSchema, updateTeamSchema } from './teams.schema';
import {
  listTeams,
  createTeam,
  joinTeam,
  getTeam,
  updateTeam,
  removeMember,
  disbandTeam,
} from './teams.controller';

const eventTeamsRouter = Router({ mergeParams: true }); // Mounted at /events/:id/teams

/**
 * @openapi
 * /api/v1/events/{id}/teams:
 *   get:
 *     tags: [Teams]
 *     summary: List all teams for an event
 *     security: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: track
 *         schema: { type: string }
 *     responses:
 *       200: { description: Paginated list of teams }
 *   post:
 *     tags: [Teams]
 *     summary: Create a new team (must be a registered participant)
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
 *             required: [name]
 *             properties:
 *               name: { type: string }
 *               track: { type: string }
 *               is_open: { type: boolean, default: true }
 *     responses:
 *       201: { description: Team created }
 *       403: { description: Not registered or already in a team }
 */
eventTeamsRouter.get('/', listTeams);
eventTeamsRouter.post('/', authenticateToken, requireRole('participant'), validate(createTeamSchema), createTeam);

const teamsRouter = Router(); // Mounted at /teams

/**
 * @openapi
 * /api/v1/teams/join:
 *   post:
 *     tags: [Teams]
 *     summary: Join a team using an invite code
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [invite_code]
 *             properties:
 *               invite_code: { type: string }
 *     responses:
 *       200: { description: Joined team successfully }
 *       404: { description: Team not found }
 *       409: { description: Team full or already in a team }
 */
teamsRouter.post('/join', authenticateToken, requireRole('participant'), validate(joinTeamSchema), joinTeam);

/**
 * @openapi
 * /api/v1/teams/{id}:
 *   get:
 *     tags: [Teams]
 *     summary: Get team detail (including members)
 *     security: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Team detail }
 *       404: { description: Not found }
 *   patch:
 *     tags: [Teams]
 *     summary: Update team info (leader only)
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Team updated }
 *       403: { description: Not team leader }
 *   delete:
 *     tags: [Teams]
 *     summary: Delete team (leader or admin only)
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Team deleted }
 */
teamsRouter.get('/:id', getTeam);
teamsRouter.patch('/:id', authenticateToken, validate(updateTeamSchema), updateTeam);
teamsRouter.delete('/:id', authenticateToken, disbandTeam);

/**
 * @openapi
 * /api/v1/teams/{id}/members/{userId}:
 *   delete:
 *     tags: [Teams]
 *     summary: Remove a member or leave team
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: userId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Member removed }
 */
teamsRouter.delete('/:id/members/:userId', authenticateToken, removeMember);

export { eventTeamsRouter, teamsRouter };
