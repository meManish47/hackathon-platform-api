import { Router } from 'express';
import { validate } from '@/middleware/validate';
import { authenticateToken } from '@/middleware/auth';
import { registerSchema, loginSchema, updateProfileSchema } from './auth.schema';
import { register, login, refresh, logout, getMe, updateMe } from './auth.controller';

const router = Router();

/**
 * @openapi
 * /api/v1/auth/register:
 *   post:
 *     tags: [Auth]
 *     summary: Register a new user
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password, full_name, username]
 *             properties:
 *               email: { type: string, format: email }
 *               password: { type: string, minLength: 8 }
 *               full_name: { type: string }
 *               username: { type: string, minLength: 3 }
 *     responses:
 *       201:
 *         description: User created. Returns profile without password_hash.
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/ApiResponse'
 *                 - properties:
 *                     data: { $ref: '#/components/schemas/User' }
 *       400: { description: Validation error }
 *       409: { description: Email or username already taken }
 */
router.post('/register', validate(registerSchema), register);

/**
 * @openapi
 * /api/v1/auth/login:
 *   post:
 *     tags: [Auth]
 *     summary: Login and receive access token + httpOnly refresh cookie
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email: { type: string }
 *               password: { type: string }
 *     responses:
 *       200:
 *         description: Returns accessToken and user profile
 *       401: { description: Invalid credentials }
 */
router.post('/login', validate(loginSchema), login);

/**
 * @openapi
 * /api/v1/auth/refresh:
 *   post:
 *     tags: [Auth]
 *     summary: Rotate refresh token and get new access token (uses httpOnly cookie)
 *     security: []
 *     responses:
 *       200: { description: Returns new accessToken }
 *       403: { description: Invalid or missing refresh token }
 */
router.post('/refresh', refresh);

/**
 * @openapi
 * /api/v1/auth/logout:
 *   post:
 *     tags: [Auth]
 *     summary: Invalidate refresh token and clear cookie
 *     security: []
 *     responses:
 *       200: { description: Logged out }
 */
router.post('/logout', logout);

/**
 * @openapi
 * /api/v1/auth/me:
 *   get:
 *     tags: [Auth]
 *     summary: Get current user profile
 *     security: [{ BearerAuth: [] }]
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/ApiResponse'
 *                 - properties:
 *                     data: { $ref: '#/components/schemas/User' }
 *       401: { description: Unauthorized }
 *   patch:
 *     tags: [Auth]
 *     summary: Update current user profile (partial update)
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               full_name: { type: string }
 *               username: { type: string }
 *               bio: { type: string, maxLength: 500 }
 *               avatar_url: { type: string, format: uri }
 *               github_url: { type: string, format: uri }
 *               linkedin_url: { type: string, format: uri }
 *     responses:
 *       200: { description: Updated user }
 *       409: { description: Username taken }
 */
router.get('/me', authenticateToken, getMe);
router.patch('/me', authenticateToken, validate(updateProfileSchema), updateMe);

export default router;
