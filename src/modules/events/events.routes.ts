import { Router } from 'express';
import { validate } from '@/middleware/validate';
import { authenticateToken } from '@/middleware/auth';
import { requireRole } from '@/middleware/role';
import { createEventSchema, updateEventSchema } from './events.schema';
import {
  listEvents, createEvent, getEventBySlug, updateEvent, deleteEvent, getEventStats,
} from './events.controller';

const router = Router();

/**
 * @openapi
 * /api/v1/events:
 *   get:
 *     tags: [Events]
 *     summary: List all public events (paginated)
 *     security: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [draft, open, active, judging, closed] }
 *       - in: query
 *         name: tag
 *         schema: { type: string }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *       - in: query
 *         name: sortBy
 *         schema: { type: string, enum: [date, registrationCount] }
 *     responses:
 *       200:
 *         description: Paginated event list
 *   post:
 *     tags: [Events]
 *     summary: Create a new event (organizer/admin only)
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [title, description]
 *             properties:
 *               title: { type: string }
 *               description: { type: string }
 *               status: { type: string, enum: [draft, open, active, judging, closed] }
 *               max_team_size: { type: integer }
 *               registration_open: { type: string, format: date-time }
 *               registration_close: { type: string, format: date-time }
 *     responses:
 *       201:
 *         description: Created event with auto-generated slug
 *       403: { description: Role insufficient }
 */
router.get('/', listEvents);
router.post('/', authenticateToken, requireRole('organizer', 'admin'), validate(createEventSchema), createEvent);

/**
 * @openapi
 * /api/v1/events/{slug}:
 *   get:
 *     tags: [Events]
 *     summary: Get event detail by slug. Includes userRegistration if authenticated.
 *     security: []
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Event detail with registration count }
 *       404: { description: Event not found }
 */
router.get('/:slug', authenticateToken, getEventBySlug);

/**
 * @openapi
 * /api/v1/events/{id}:
 *   patch:
 *     tags: [Events]
 *     summary: Update event (organizer of own event or admin)
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Updated event }
 *       403: { description: Not owner or insufficient role }
 *   delete:
 *     tags: [Events]
 *     summary: Soft-delete an event (admin only). Sets is_public=false, status=closed.
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Event deleted }
 *       403: { description: Admin only }
 */
router.patch('/:id', authenticateToken, requireRole('organizer', 'admin'), validate(updateEventSchema), updateEvent);
router.delete('/:id', authenticateToken, requireRole('admin'), deleteEvent);

/**
 * @openapi
 * /api/v1/events/{id}/stats:
 *   get:
 *     tags: [Events]
 *     summary: Live event stats (registrations, teams, submissions, judges). Organizer only.
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             example:
 *               data: { registrations: 42, teams: 12, submissions: 8, judges: 4 }
 */
router.get('/:id/stats', authenticateToken, requireRole('organizer', 'admin'), getEventStats);

export default router;
