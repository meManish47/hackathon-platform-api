import { Router } from 'express';
import { validate } from '@/middleware/validate';
import { authenticateToken } from '@/middleware/auth';
import { requireRole } from '@/middleware/role';
import { createAnnouncementSchema } from './announcements.schema';
import {
  createAnnouncement,
  publishAnnouncement,
  listAnnouncements,
  markRead,
  getUnreadCount,
} from './announcements.controller';

const router = Router({ mergeParams: true }); // :id = event_id

/**
 * @openapi
 * /api/v1/events/{id}/announcements/unread-count:
 *   get:
 *     tags: [Announcements]
 *     summary: Get count of unread announcements for current user
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Unread count }
 */
router.get('/unread-count', authenticateToken, getUnreadCount);

/**
 * @openapi
 * /api/v1/events/{id}/announcements:
 *   get:
 *     tags: [Announcements]
 *     summary: List published announcements visible to the user's role
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: List of announcements }
 *   post:
 *     tags: [Announcements]
 *     summary: Create draft announcement (organizer/admin only)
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
 *             required: [title, body]
 *             properties:
 *               title: { type: string }
 *               body: { type: string }
 *               priority: { type: string, enum: [info, warning, urgent] }
 *               target: { type: string, enum: [all, participants, judges, organizers] }
 *     responses:
 *       201: { description: Draft created }
 */
router.get('/', authenticateToken, listAnnouncements);
router.post('/', authenticateToken, requireRole('organizer', 'admin'), validate(createAnnouncementSchema), createAnnouncement);

/**
 * @openapi
 * /api/v1/events/{id}/announcements/{annId}/publish:
 *   post:
 *     tags: [Announcements]
 *     summary: Publish a draft announcement and trigger WebSocket broadcast
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *       - in: path
 *         name: annId
 *         required: true
 *     responses:
 *       200: { description: Published successfully }
 */
router.post('/:annId/publish', authenticateToken, requireRole('organizer', 'admin'), publishAnnouncement);

/**
 * @openapi
 * /api/v1/events/{id}/announcements/{annId}/read:
 *   post:
 *     tags: [Announcements]
 *     summary: Mark an announcement as read for the current user
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *       - in: path
 *         name: annId
 *         required: true
 *     responses:
 *       200: { description: Marked as read }
 */
router.post('/:annId/read', authenticateToken, markRead);

export default router;
