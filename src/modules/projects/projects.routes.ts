import { Router } from 'express';
import { validate } from '@/middleware/validate';
import { authenticateToken } from '@/middleware/auth';
import { createProjectSchema, updateProjectSchema } from './projects.schema';
import {
  createProject,
  getTeamProject,
  updateProject,
  submitProject,
  uploadDeck,
} from './projects.controller';
import { upload } from '@/utils/upload';

const router = Router({ mergeParams: true }); // :id = team_id

/**
 * @openapi
 * /api/v1/teams/{id}/project:
 *   get:
 *     tags: [Projects]
 *     summary: Get team's project
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Project data }
 *       404: { description: Project not found }
 *   post:
 *     tags: [Projects]
 *     summary: Create project draft for the team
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
 *             required: [title, description]
 *             properties:
 *               title: { type: string }
 *               description: { type: string }
 *               tech_stack: { type: array, items: { type: string } }
 *               demo_url: { type: string, format: uri }
 *               repo_url: { type: string, format: uri }
 *               video_url: { type: string, format: uri }
 *     responses:
 *       201: { description: Project created }
 *       409: { description: Project already exists }
 *   patch:
 *     tags: [Projects]
 *     summary: Update project draft (blocked after submission)
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Project updated }
 *       403: { description: Cannot edit after submission }
 */
router.post('/', authenticateToken, validate(createProjectSchema), createProject);
router.get('/', authenticateToken, getTeamProject);
router.patch('/', authenticateToken, validate(updateProjectSchema), updateProject);

/**
 * @openapi
 * /api/v1/teams/{id}/project/submit:
 *   post:
 *     tags: [Projects]
 *     summary: Submit project for judging. Validates against event submission_deadline.
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Submitted successfully }
 *       403: { description: Deadline passed }
 */
router.post('/submit', authenticateToken, submitProject);

/**
 * @openapi
 * /api/v1/teams/{id}/project/deck:
 *   post:
 *     tags: [Projects]
 *     summary: Upload pitch deck (PDF, max 10MB) via mock S3
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               deck: { type: string, format: binary }
 *     responses:
 *       200: { description: Deck uploaded, returns mock S3 URL }
 */
router.post('/deck', authenticateToken, upload.single('deck'), uploadDeck);

export default router;
