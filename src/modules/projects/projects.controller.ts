import { Request, Response } from 'express';
import { prisma } from '@/config/db';
import { successResponse, errorResponse } from '@/utils/apiResponse';
import { upload, mockS3Upload } from '@/utils/upload';

const PROJECT_SELECT = {
  id: true,
  title: true,
  description: true,
  tech_stack: true,
  demo_url: true,
  repo_url: true,
  deck_url: true,
  video_url: true,
  status: true,
  submitted_at: true,
  created_at: true,
  updated_at: true,
  event_id: true,
  team_id: true,
  team: { select: { id: true, name: true, event_id: true } },
};

/** Verify caller is a member of the team */
const assertTeamMember = async (team_id: string, user_id: string) => {
  const member = await prisma.teamMember.findUnique({
    where: { team_id_user_id: { team_id, user_id } },
  });
  return !!member;
};

// POST /teams/:id/project
export const createProject = async (req: Request, res: Response) => {
  try {
    const team_id = req.params.id as string;
    const user_id = req.user!.id;

    if (!(await assertTeamMember(team_id, user_id))) {
      return res.status(403).json(errorResponse('You are not a member of this team', 'FORBIDDEN', 403));
    }

    const team = await prisma.team.findUnique({ where: { id: team_id } });
    if (!team) return res.status(404).json(errorResponse('Team not found', 'NOT_FOUND', 404));

    const { title, description, tech_stack, demo_url, repo_url, video_url } = req.body;

    const project = await prisma.project.create({
      data: {
        event_id: team.event_id,
        team_id,
        title,
        description,
        tech_stack: tech_stack ?? [],
        demo_url,
        repo_url,
        video_url,
        status: 'draft',
      },
      select: PROJECT_SELECT,
    });

    return res.status(201).json(successResponse(project, 'Project created'));
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json(errorResponse('This team already has a project for this event', 'CONFLICT', 409));
    }
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// GET /teams/:id/project
export const getTeamProject = async (req: Request, res: Response) => {
  try {
    const team_id = req.params.id as string;
    const user_id = req.user!.id;

    if (!(await assertTeamMember(team_id, user_id))) {
      return res.status(403).json(errorResponse('You are not a member of this team', 'FORBIDDEN', 403));
    }

    const project = await prisma.project.findFirst({
      where: { team_id },
      select: PROJECT_SELECT,
    });

    if (!project) return res.status(404).json(errorResponse('No project found for this team', 'NOT_FOUND', 404));

    return res.status(200).json(successResponse(project));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// PATCH /teams/:id/project
export const updateProject = async (req: Request, res: Response) => {
  try {
    const team_id = req.params.id as string;
    const user_id = req.user!.id;

    if (!(await assertTeamMember(team_id, user_id))) {
      return res.status(403).json(errorResponse('You are not a member of this team', 'FORBIDDEN', 403));
    }

    const project = await prisma.project.findFirst({ where: { team_id } });
    if (!project) return res.status(404).json(errorResponse('No project found', 'NOT_FOUND', 404));

    if (project.status !== 'draft') {
      return res.status(403).json(errorResponse('Cannot edit project after submission', 'FORBIDDEN', 403));
    }

    const { title, description, tech_stack, demo_url, repo_url, video_url } = req.body;

    const updated = await prisma.project.update({
      where: { id: project.id },
      data: {
        ...(title !== undefined && { title }),
        ...(description !== undefined && { description }),
        ...(tech_stack !== undefined && { tech_stack }),
        ...(demo_url !== undefined && { demo_url }),
        ...(repo_url !== undefined && { repo_url }),
        ...(video_url !== undefined && { video_url }),
      },
      select: PROJECT_SELECT,
    });

    return res.status(200).json(successResponse(updated, 'Project updated'));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// POST /teams/:id/project/submit
export const submitProject = async (req: Request, res: Response) => {
  try {
    const team_id = req.params.id as string;
    const user_id = req.user!.id;

    if (!(await assertTeamMember(team_id, user_id))) {
      return res.status(403).json(errorResponse('You are not a member of this team', 'FORBIDDEN', 403));
    }

    const project = await prisma.project.findFirst({
      where: { team_id },
      include: { event: { select: { submission_deadline: true } } },
    });

    if (!project) return res.status(404).json(errorResponse('No project found', 'NOT_FOUND', 404));

    // Application-layer deadline enforcement
    if (project.event.submission_deadline && new Date() > project.event.submission_deadline) {
      return res.status(403).json(errorResponse('Submission deadline has passed', 'DEADLINE_PASSED', 403));
    }

    if (project.status !== 'draft') {
      return res.status(400).json(errorResponse('Project is already submitted', 'BAD_REQUEST', 400));
    }

    const submitted = await prisma.project.update({
      where: { id: project.id },
      data: { status: 'submitted', submitted_at: new Date() },
      select: PROJECT_SELECT,
    });

    return res.status(200).json(successResponse(submitted, 'Project submitted successfully'));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// POST /teams/:id/project/deck  (multer middleware applied in router)
export const uploadDeck = async (req: Request, res: Response) => {
  try {
    const team_id = req.params.id as string;
    const user_id = req.user!.id;

    if (!(await assertTeamMember(team_id, user_id))) {
      return res.status(403).json(errorResponse('You are not a member of this team', 'FORBIDDEN', 403));
    }

    if (!req.file) {
      return res.status(400).json(errorResponse('PDF file is required', 'BAD_REQUEST', 400));
    }

    const project = await prisma.project.findFirst({ where: { team_id } });
    if (!project) return res.status(404).json(errorResponse('No project found', 'NOT_FOUND', 404));

    const deck_url = mockS3Upload(req.file, 'decks');

    const updated = await prisma.project.update({
      where: { id: project.id },
      data: { deck_url },
      select: PROJECT_SELECT,
    });

    return res.status(200).json(successResponse({ deck_url, project: updated }, 'Deck uploaded successfully'));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// GET /events/:id/projects
export const listEventProjects = async (req: Request, res: Response) => {
  try {
    const event_id = req.params.id as string;
    const user_id = req.user!.id;
    const role = req.user!.role;

    // Only organizer of this event or admin
    if (role !== 'admin') {
      const event = await prisma.event.findUnique({ where: { id: event_id } });
      if (!event) return res.status(404).json(errorResponse('Event not found', 'NOT_FOUND', 404));

      const isOrganizerOfEvent = event.organizer_id === user_id;
      const isAssignedJudge = await prisma.eventJudge.findUnique({
        where: { event_id_judge_id: { event_id, judge_id: user_id } },
      });

      if (!isOrganizerOfEvent && !isAssignedJudge) {
        return res.status(403).json(errorResponse('Forbidden', 'FORBIDDEN', 403));
      }
    }

    const projects = await prisma.project.findMany({
      where: {
        event_id,
        status: { in: ['submitted', 'under_review', 'scored'] },
      },
      include: {
        team: { select: { id: true, name: true, track: true } },
        scores: {
          select: { id: true, judge_id: true, total: true, submitted_at: true },
        },
      },
      orderBy: { submitted_at: 'asc' },
    });

    return res.status(200).json(successResponse(projects));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};
