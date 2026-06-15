import { Request, Response } from 'express';
import { prisma } from '@/config/db';
import { successResponse, errorResponse } from '@/utils/apiResponse';
import { parsePagination, buildPaginatedResponse, getPrismaSkip } from '@/utils/pagination';
import slugify from 'slugify';

const generateSlug = (title: string): string => {
  const base = slugify(title, { lower: true, strict: true });
  const suffix = Math.random().toString(36).substring(2, 7);
  return `${base}-${suffix}`;
};

const EVENT_SAFE_SELECT = {
  id: true,
  slug: true,
  title: true,
  description: true,
  banner_url: true,
  status: true,
  max_team_size: true,
  min_team_size: true,
  max_registrations: true,
  registration_open: true,
  registration_close: true,
  event_start: true,
  event_end: true,
  submission_deadline: true,
  timezone: true,
  prize_pool: true,
  tags: true,
  is_public: true,
  created_at: true,
  updated_at: true,
  organizer_id: true,
  organizer: {
    select: { id: true, full_name: true, username: true, avatar_url: true },
  },
};

// GET /events
export const listEvents = async (req: Request, res: Response) => {
  try {
    const { status, tag, sortBy } = req.query as Record<string, string>;
    const pagination = parsePagination(req.query);

    const where: any = { is_public: true };
    if (status) where.status = status;
    if (tag) where.tags = { has: tag };

    const orderBy: any =
      sortBy === 'registrationCount'
        ? { registrations: { _count: 'desc' } }
        : { event_start: 'desc' };

    const [events, total] = await Promise.all([
      prisma.event.findMany({
        where,
        select: {
          ...EVENT_SAFE_SELECT,
          _count: { select: { registrations: true } },
        },
        orderBy,
        skip: getPrismaSkip(pagination),
        take: pagination.limit,
      }),
      prisma.event.count({ where }),
    ]);

    return res.status(200).json(successResponse(buildPaginatedResponse(events, total, pagination)));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// POST /events
export const createEvent = async (req: Request, res: Response) => {
  try {
    const { title, ...rest } = req.body;
    const slug = generateSlug(title);

    const event = await prisma.event.create({
      data: {
        title,
        slug,
        organizer_id: req.user!.id,
        ...rest,
      },
      select: EVENT_SAFE_SELECT,
    });

    return res.status(201).json(successResponse(event, 'Event created'));
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json(errorResponse('Event with this slug already exists', 'CONFLICT', 409));
    }
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// GET /events/:slug
export const getEventBySlug = async (req: Request, res: Response) => {
  try {
    const slug = req.params.slug as string;

    const event = await prisma.event.findUnique({
      where: { slug },
      select: {
        ...EVENT_SAFE_SELECT,
        _count: { select: { registrations: true } },
      },
    });

    if (!event) {
      return res.status(404).json(errorResponse('Event not found', 'NOT_FOUND', 404));
    }

    let userRegistration = null;
    if (req.user) {
      userRegistration = await prisma.registration.findUnique({
        where: {
          event_id_user_id: {
            event_id: event.id,
            user_id: req.user.id,
          },
        },
        select: { id: true, status: true, registered_at: true, team_id: true },
      });
    }

    return res.status(200).json(successResponse({ ...event, userRegistration }));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// PATCH /events/:id
export const updateEvent = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const isAdmin = req.user!.role === 'admin';

    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) {
      return res.status(404).json(errorResponse('Event not found', 'NOT_FOUND', 404));
    }

    if (!isAdmin && event.organizer_id !== req.user!.id) {
      return res.status(403).json(errorResponse('Forbidden', 'FORBIDDEN', 403));
    }

    const updated = await prisma.event.update({
      where: { id },
      data: req.body,
      select: EVENT_SAFE_SELECT,
    });

    return res.status(200).json(successResponse(updated, 'Event updated'));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// DELETE /events/:id (soft delete via is_public = false flag workaround since no is_active on Event)
export const deleteEvent = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) {
      return res.status(404).json(errorResponse('Event not found', 'NOT_FOUND', 404));
    }

    // Soft delete: set is_active false and status to closed
    await prisma.event.update({
      where: { id },
      data: { is_active: false, status: 'closed' },
    });

    return res.status(200).json(successResponse(null, 'Event deleted'));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// GET /events/:id/stats
export const getEventStats = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) {
      return res.status(404).json(errorResponse('Event not found', 'NOT_FOUND', 404));
    }

    if (req.user!.role !== 'admin' && event.organizer_id !== req.user!.id) {
      return res.status(403).json(errorResponse('Forbidden', 'FORBIDDEN', 403));
    }

    const [registrations, teams, submissions, judges] = await Promise.all([
      prisma.registration.count({ where: { event_id: id, status: { not: 'cancelled' } } }),
      prisma.team.count({ where: { event_id: id } }),
      prisma.project.count({ where: { event_id: id, status: { in: ['submitted', 'under_review', 'scored'] } } }),
      prisma.eventJudge.count({ where: { event_id: id } }),
    ]);

    return res.status(200).json(successResponse({ registrations, teams, submissions, judges }));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};
