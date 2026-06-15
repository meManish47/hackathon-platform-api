import { Request, Response } from 'express';
import { prisma } from '@/config/db';
import { redisClient } from '@/config/redis';
import { successResponse, errorResponse } from '@/utils/apiResponse';
import { broadcastScoreUpdate } from '@/config/websocket';

const LEADERBOARD_CACHE_KEY = (event_id: string) => `leaderboard:${event_id}`;

const computeTotal = (
  innovation: number,
  technical: number,
  impact: number,
  presentation: number
): number => parseFloat(((innovation + technical + impact + presentation) / 4).toFixed(2));

/** Invalidate leaderboard cache and trigger pub/sub notification */
const invalidateLeaderboard = async (event_id: string) => {
  await redisClient.del(LEADERBOARD_CACHE_KEY(event_id));
  // broadcastScoreUpdate publishes to Redis leaderboard:{event_id} channel
  // and directly notifies WebSocket clients in-process
};

// GET /judge/projects
export const getAssignedProjects = async (req: Request, res: Response) => {
  try {
    const judge_id = req.user!.id;

    const assignments = await prisma.eventJudge.findMany({
      where: { judge_id },
      select: { event_id: true, track: true },
    });

    if (assignments.length === 0) {
      return res.status(200).json(successResponse([]));
    }

    const eventIds = assignments.map((a) => a.event_id);

    const projects = await prisma.project.findMany({
      where: {
        event_id: { in: eventIds },
        status: { in: ['submitted', 'under_review', 'scored'] },
      },
      include: {
        team: { select: { id: true, name: true, track: true } },
        event: { select: { id: true, title: true, slug: true } },
        scores: {
          where: { judge_id },
          select: { id: true, total: true, submitted_at: true },
        },
      },
      orderBy: { submitted_at: 'asc' },
    });

    const annotated = projects.map((p) => ({
      ...p,
      review_status: p.scores.length > 0 ? 'scored' : 'pending',
    }));

    return res.status(200).json(successResponse(annotated));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// GET /judge/projects/:id
export const getProjectForJudge = async (req: Request, res: Response) => {
  try {
    const project_id = req.params.id as string;
    const judge_id = req.user!.id;

    const project = await prisma.project.findUnique({
      where: { id: project_id },
      include: {
        team: { select: { id: true, name: true, track: true } },
        event: { select: { id: true, title: true, slug: true } },
        scores: { where: { judge_id } },
      },
    });

    if (!project) return res.status(404).json(errorResponse('Project not found', 'NOT_FOUND', 404));

    const assignment = await prisma.eventJudge.findUnique({
      where: { event_id_judge_id: { event_id: project.event_id, judge_id } },
    });
    if (!assignment) {
      return res.status(403).json(errorResponse('You are not assigned to judge this event', 'FORBIDDEN', 403));
    }

    return res.status(200).json(successResponse(project));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// POST /judge/projects/:id/score
export const submitScore = async (req: Request, res: Response) => {
  try {
    const project_id = req.params.id as string;
    const judge_id = req.user!.id;
    const { innovation, technical, impact, presentation, comments } = req.body;

    const project = await prisma.project.findUnique({
      where: { id: project_id },
      include: { event: { select: { id: true, is_leaderboard_published: true } } },
    });
    if (!project) return res.status(404).json(errorResponse('Project not found', 'NOT_FOUND', 404));

    const assignment = await prisma.eventJudge.findUnique({
      where: { event_id_judge_id: { event_id: project.event_id, judge_id } },
    });
    if (!assignment) {
      return res.status(403).json(errorResponse('You are not assigned to judge this event', 'FORBIDDEN', 403));
    }

    const total = computeTotal(innovation, technical, impact, presentation);

    const score = await prisma.score.create({
      data: { project_id, judge_id, innovation, technical, impact, presentation, total, comments },
    });

    // Transition project to under_review on first score
    if (project.status === 'submitted') {
      await prisma.project.update({ where: { id: project_id }, data: { status: 'under_review' } });
    }

    // Invalidate leaderboard cache + publish to Redis + broadcast via WS
    await invalidateLeaderboard(project.event_id);
    broadcastScoreUpdate(project.event_id, { project_id, judge_id, total });

    return res.status(201).json(successResponse(score, 'Score submitted'));
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json(errorResponse('You have already scored this project', 'CONFLICT', 409));
    }
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// PATCH /judge/projects/:id/score
export const updateScore = async (req: Request, res: Response) => {
  try {
    const project_id = req.params.id as string;
    const judge_id = req.user!.id;

    const project = await prisma.project.findUnique({
      where: { id: project_id },
      include: { event: { select: { id: true, is_leaderboard_published: true } } },
    });
    if (!project) return res.status(404).json(errorResponse('Project not found', 'NOT_FOUND', 404));

    if (project.event.is_leaderboard_published) {
      return res.status(403).json(
        errorResponse('Scores are locked after leaderboard is published', 'FORBIDDEN', 403)
      );
    }

    const existingScore = await prisma.score.findUnique({
      where: { project_id_judge_id: { project_id, judge_id } },
    });
    if (!existingScore) return res.status(404).json(errorResponse('Score not found', 'NOT_FOUND', 404));

    const { innovation, technical, impact, presentation, comments } = req.body;
    const inn = innovation ?? existingScore.innovation;
    const tech = technical ?? existingScore.technical;
    const imp = impact ?? existingScore.impact;
    const pres = presentation ?? existingScore.presentation;
    const total = computeTotal(inn, tech, imp, pres);

    const updated = await prisma.score.update({
      where: { project_id_judge_id: { project_id, judge_id } },
      data: {
        innovation: inn,
        technical: tech,
        impact: imp,
        presentation: pres,
        total,
        ...(comments !== undefined && { comments }),
      },
    });

    // Invalidate + publish + WS
    await invalidateLeaderboard(project.event_id);
    broadcastScoreUpdate(project.event_id, { project_id, judge_id, total });

    return res.status(200).json(successResponse(updated, 'Score updated'));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// GET /events/:id/scores
export const listEventScores = async (req: Request, res: Response) => {
  try {
    const event_id = req.params.id as string;

    const event = await prisma.event.findUnique({ where: { id: event_id } });
    if (!event) return res.status(404).json(errorResponse('Event not found', 'NOT_FOUND', 404));

    if (req.user!.role !== 'admin' && event.organizer_id !== req.user!.id) {
      return res.status(403).json(errorResponse('Forbidden', 'FORBIDDEN', 403));
    }

    const projects = await prisma.project.findMany({
      where: { event_id },
      include: {
        team: { select: { id: true, name: true } },
        scores: {
          include: { judge: { select: { id: true, full_name: true } } },
        },
      },
    });

    return res.status(200).json(successResponse(projects));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};
