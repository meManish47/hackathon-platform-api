import { Request, Response } from 'express';
import { prisma } from '@/config/db';
import { successResponse, errorResponse } from '@/utils/apiResponse';
import { parsePagination, buildPaginatedResponse, getPrismaSkip } from '@/utils/pagination';
import {
  getEventRegistrationCount,
  incrementEventRegistrationCount,
} from '@/middleware/rateLimit';

// POST /events/:id/register
export const registerToEvent = async (req: Request, res: Response) => {
  try {
    const event_id = req.params.id as string;
    const user_id = req.user!.id;

    const event = await prisma.event.findUnique({ where: { id: event_id } });
    if (!event) {
      return res.status(404).json(errorResponse('Event not found', 'NOT_FOUND', 404));
    }

    if (event.status !== 'open') {
      return res.status(400).json(errorResponse('Event is not open for registration', 'BAD_REQUEST', 400));
    }

    const now = new Date();
    if (event.registration_open && now < event.registration_open) {
      return res.status(400).json(errorResponse('Registration has not started yet', 'BAD_REQUEST', 400));
    }
    if (event.registration_close && now > event.registration_close) {
      return res.status(400).json(errorResponse('Registration has closed', 'BAD_REQUEST', 400));
    }

    // Fast Redis pre-check to avoid hitting the DB for obviously-full events
    if (event.max_registrations !== null) {
      const cachedCount = await getEventRegistrationCount(event_id);
      if (cachedCount >= event.max_registrations) {
        return res.status(409).json(errorResponse('Event is full', 'EVENT_FULL', 409));
      }
    }

    const registration = await prisma.$transaction(async (tx) => {
      if (event.max_registrations !== null) {
        const count = await tx.registration.count({
          where: { event_id, status: { not: 'cancelled' } },
        });
        if (count >= event.max_registrations) {
          throw Object.assign(new Error('Event is full'), { statusCode: 409, code: 'EVENT_FULL' });
        }
      }

      return tx.registration.create({
        data: { event_id, user_id, status: 'confirmed' },
      });
    });

    // Update Redis counter after successful registration
    await incrementEventRegistrationCount(event_id);

    return res.status(201).json(successResponse(registration, 'Registered successfully'));
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json(errorResponse('You are already registered for this event', 'CONFLICT', 409));
    }
    if (error.statusCode) {
      return res.status(error.statusCode).json(errorResponse(error.message, error.code, error.statusCode));
    }
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};


// GET /events/:id/registration
export const getMyRegistration = async (req: Request, res: Response) => {
  try {
    const event_id = req.params.id as string;
    const user_id = req.user!.id;

    const registration = await prisma.registration.findUnique({
      where: { event_id_user_id: { event_id, user_id } },
      include: {
        team: { select: { id: true, name: true, invite_code: true, track: true } },
      },
    });

    if (!registration) {
      return res.status(404).json(errorResponse('Registration not found', 'NOT_FOUND', 404));
    }

    return res.status(200).json(successResponse(registration));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// DELETE /events/:id/registration
export const cancelRegistration = async (req: Request, res: Response) => {
  try {
    const event_id = req.params.id as string;
    const user_id = req.user!.id;

    const event = await prisma.event.findUnique({ where: { id: event_id } });
    if (!event) {
      return res.status(404).json(errorResponse('Event not found', 'NOT_FOUND', 404));
    }

    if (event.event_start && new Date() >= event.event_start) {
      return res.status(400).json(errorResponse('Cannot cancel after event has started', 'BAD_REQUEST', 400));
    }

    const registration = await prisma.registration.findUnique({
      where: { event_id_user_id: { event_id, user_id } },
    });

    if (!registration) {
      return res.status(404).json(errorResponse('Registration not found', 'NOT_FOUND', 404));
    }

    if (registration.status === 'cancelled') {
      return res.status(400).json(errorResponse('Registration already cancelled', 'BAD_REQUEST', 400));
    }

    await prisma.registration.update({
      where: { event_id_user_id: { event_id, user_id } },
      data: { status: 'cancelled', cancelled_at: new Date() },
    });

    return res.status(200).json(successResponse(null, 'Registration cancelled'));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// GET /events/:id/registrations — organizer only, supports ?format=csv
export const listRegistrations = async (req: Request, res: Response) => {
  try {
    const event_id = req.params.id as string;
    const format = req.query.format as string | undefined;

    const event = await prisma.event.findUnique({ where: { id: event_id } });
    if (!event) {
      return res.status(404).json(errorResponse('Event not found', 'NOT_FOUND', 404));
    }

    if (req.user!.role !== 'admin' && event.organizer_id !== req.user!.id) {
      return res.status(403).json(errorResponse('Forbidden', 'FORBIDDEN', 403));
    }

    const pagination = parsePagination(req.query as Record<string, string>);

    const [registrations, total] = await Promise.all([
      prisma.registration.findMany({
        where: { event_id },
        include: {
          user: { select: { id: true, full_name: true, email: true, username: true } },
          team: { select: { id: true, name: true } },
        },
        skip: getPrismaSkip(pagination),
        take: pagination.limit,
        orderBy: { registered_at: 'desc' },
      }),
      prisma.registration.count({ where: { event_id } }),
    ]);

    if (format === 'csv') {
      const header = 'id,user_email,user_name,team_name,status,registered_at\n';
      const rows = registrations
        .map((r) =>
          [r.id, r.user.email, r.user.full_name, r.team?.name ?? '', r.status, r.registered_at.toISOString()].join(',')
        )
        .join('\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="registrations-${event_id}.csv"`);
      return res.status(200).send(header + rows);
    }

    return res.status(200).json(successResponse(buildPaginatedResponse(registrations, total, pagination)));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};
