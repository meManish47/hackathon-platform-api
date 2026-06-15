import { Router } from 'express';
import { authenticateToken } from '@/middleware/auth';
import { requireRole } from '@/middleware/role';
import { registrationRateLimiter } from '@/middleware/rateLimit';
import {
  registerToEvent, getMyRegistration, cancelRegistration, listRegistrations,
} from './registrations.controller';

const router = Router({ mergeParams: true });

/**
 * @openapi
 * /api/v1/events/{id}/register:
 *   post:
 *     tags: [Registrations]
 *     summary: Register authenticated participant for an event
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       201: { description: Registered successfully }
 *       400: { description: Event not open or window expired }
 *       401: { description: Unauthenticated }
 *       409: { description: Already registered or event full }
 *       429: { description: Rate limit exceeded (10 attempts/min/user) }
 */
router.post('/register', authenticateToken, requireRole('participant'), registrationRateLimiter, registerToEvent);

/**
 * @openapi
 * /api/v1/events/{id}/registration:
 *   get:
 *     tags: [Registrations]
 *     summary: Get current user's registration status for an event
 *     security: [{ BearerAuth: [] }]
 *     responses:
 *       200: { description: Registration record with team info }
 *       404: { description: Not registered }
 *   delete:
 *     tags: [Registrations]
 *     summary: Cancel registration (only before event_start)
 *     security: [{ BearerAuth: [] }]
 *     responses:
 *       200: { description: Cancelled }
 *       400: { description: Cannot cancel after event started }
 */
router.get('/registration', authenticateToken, getMyRegistration);
router.delete('/registration', authenticateToken, cancelRegistration);

/**
 * @openapi
 * /api/v1/events/{id}/registrations:
 *   get:
 *     tags: [Registrations]
 *     summary: List all registrations for an event (organizer only). Supports ?format=csv export.
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: format
 *         schema: { type: string, enum: [json, csv] }
 *     responses:
 *       200: { description: Paginated list or CSV file }
 *       403: { description: Organizer only }
 */
router.get('/registrations', authenticateToken, requireRole('organizer', 'admin'), listRegistrations);

export default router;
