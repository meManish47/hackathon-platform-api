import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { requestLogger, assignRequestId } from '@/middleware/requestLogger';
import { errorHandler } from '@/middleware/errorHandler';
import { successResponse } from '@/utils/apiResponse';

// Route imports
import authRoutes from '@/modules/auth/auth.routes';
import eventRoutes from '@/modules/events/events.routes';
import registrationRoutes from '@/modules/registrations/registrations.routes';
import { eventTeamsRouter, teamsRouter } from '@/modules/teams/teams.routes';
import projectRoutes from '@/modules/projects/projects.routes';
import judgingRoutes from '@/modules/judging/judging.routes';
import announcementRoutes from '@/modules/announcements/announcements.routes';
import leaderboardRoutes from '@/modules/leaderboard/leaderboard.routes';
import { listEventScores } from '@/modules/judging/judging.controller';
import { listEventProjects } from '@/modules/projects/projects.controller';
import { authenticateToken } from '@/middleware/auth';
import { requireRole } from '@/middleware/role';
import { globalRateLimiter } from '@/middleware/rateLimit';
import swaggerUi from 'swagger-ui-express';
import { swaggerSpec } from '@/config/swagger';

const app = express();

// Swagger Documentation Route
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
  customSiteTitle: "BeetleX API Docs"
}));

// Middlewares
app.use(assignRequestId);
app.use(requestLogger);
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
// Global rate limiter — 100 req/min per IP
app.use(globalRateLimiter);

// Health Check
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ──────────────────────────────────────────────
// Auth
// ──────────────────────────────────────────────
app.use('/api/v1/auth', authRoutes);

// ──────────────────────────────────────────────
// Events + nested sub-resources
// ──────────────────────────────────────────────
app.use('/api/v1/events', eventRoutes);
app.use('/api/v1/events/:id', registrationRoutes);
app.use('/api/v1/events/:id/teams', eventTeamsRouter);
app.use('/api/v1/events/:id/announcements', announcementRoutes);
app.use('/api/v1/events/:id/leaderboard', leaderboardRoutes);

// Event-scoped scores (organizer only) and projects (organizer/judge)
app.get('/api/v1/events/:id/scores', authenticateToken, requireRole('organizer', 'admin'), listEventScores);
app.get('/api/v1/events/:id/projects', authenticateToken, listEventProjects);

// ──────────────────────────────────────────────
// Teams + nested project
// ──────────────────────────────────────────────
app.use('/api/v1/teams', teamsRouter);
app.use('/api/v1/teams/:id/project', projectRoutes);

// ──────────────────────────────────────────────
// Judging (judge-facing)
// ──────────────────────────────────────────────
app.use('/api/v1/judge', judgingRoutes);

// ──────────────────────────────────────────────
// Global Error Handler (must be last)
// ──────────────────────────────────────────────
app.use(errorHandler);

export default app;
