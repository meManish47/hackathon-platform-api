import { Request, Response } from 'express';
import { prisma } from '@/config/db';
import { successResponse, errorResponse } from '@/utils/apiResponse';
import { broadcastAnnouncement } from '@/config/websocket';

const assertOrganizer = async (event_id: string, user_id: string, role: string): Promise<boolean> => {
  if (role === 'admin') return true;
  const event = await prisma.event.findUnique({ where: { id: event_id } });
  return event?.organizer_id === user_id;
};

// POST /events/:id/announcements
export const createAnnouncement = async (req: Request, res: Response) => {
  try {
    const event_id = req.params.id as string;
    const user_id = req.user!.id;

    if (!(await assertOrganizer(event_id, user_id, req.user!.role))) {
      return res.status(403).json(errorResponse('Forbidden', 'FORBIDDEN', 403));
    }

    const { title, body, priority, target } = req.body;

    const announcement = await prisma.announcement.create({
      data: {
        event_id,
        author_id: user_id,
        title,
        body,
        priority: priority ?? 'info',
        target: target ?? 'all',
        is_published: false,
      },
    });

    return res.status(201).json(successResponse(announcement, 'Announcement created as draft'));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// POST /events/:id/announcements/:annId/publish
export const publishAnnouncement = async (req: Request, res: Response) => {
  try {
    const event_id = req.params.id as string;
    const ann_id = req.params.annId as string;
    const user_id = req.user!.id;

    if (!(await assertOrganizer(event_id, user_id, req.user!.role))) {
      return res.status(403).json(errorResponse('Forbidden', 'FORBIDDEN', 403));
    }

    const ann = await prisma.announcement.findUnique({ where: { id: ann_id } });
    if (!ann || ann.event_id !== event_id) {
      return res.status(404).json(errorResponse('Announcement not found', 'NOT_FOUND', 404));
    }

    if (ann.is_published) {
      return res.status(400).json(errorResponse('Announcement already published', 'BAD_REQUEST', 400));
    }

    const published = await prisma.announcement.update({
      where: { id: ann_id },
      data: { is_published: true, published_at: new Date() },
      include: { author: { select: { id: true, full_name: true } } },
    });

    // Broadcast via WebSocket filtered by target role
    broadcastAnnouncement(event_id, published, published.target);

    return res.status(200).json(successResponse(published, 'Announcement published'));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// GET /events/:id/announcements
export const listAnnouncements = async (req: Request, res: Response) => {
  try {
    const event_id = req.params.id as string;
    const role = req.user?.role ?? 'participant';

    // Map role -> visible targets
    const visibleTargets: Record<string, string[]> = {
      participant: ['all', 'participants'],
      judge: ['all', 'judges'],
      organizer: ['all', 'organizers'],
      admin: ['all', 'participants', 'judges', 'organizers'],
    };

    const targets = visibleTargets[role] ?? ['all'];

    const announcements = await prisma.announcement.findMany({
      where: {
        event_id,
        is_published: true,
        target: { in: targets as any },
      },
      include: {
        author: { select: { id: true, full_name: true } },
        _count: { select: { reads: true } },
      },
      orderBy: { published_at: 'desc' },
    });

    return res.status(200).json(successResponse(announcements));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// POST /events/:id/announcements/:annId/read
export const markRead = async (req: Request, res: Response) => {
  try {
    const ann_id = req.params.annId as string;
    const user_id = req.user!.id;

    const ann = await prisma.announcement.findUnique({ where: { id: ann_id } });
    if (!ann) return res.status(404).json(errorResponse('Announcement not found', 'NOT_FOUND', 404));

    await prisma.announcementRead.upsert({
      where: { announcement_id_user_id: { announcement_id: ann_id, user_id } },
      update: { read_at: new Date() },
      create: { announcement_id: ann_id, user_id },
    });

    return res.status(200).json(successResponse(null, 'Marked as read'));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// GET /events/:id/announcements/unread-count
export const getUnreadCount = async (req: Request, res: Response) => {
  try {
    const event_id = req.params.id as string;
    const user_id = req.user!.id;
    const role = req.user!.role;

    const visibleTargets: Record<string, string[]> = {
      participant: ['all', 'participants'],
      judge: ['all', 'judges'],
      organizer: ['all', 'organizers'],
      admin: ['all', 'participants', 'judges', 'organizers'],
    };
    const targets = visibleTargets[role] ?? ['all'];

    const allVisible = await prisma.announcement.findMany({
      where: {
        event_id,
        is_published: true,
        target: { in: targets as any },
      },
      select: { id: true },
    });

    const visibleIds = allVisible.map((a) => a.id);

    const readCount = await prisma.announcementRead.count({
      where: {
        announcement_id: { in: visibleIds },
        user_id,
      },
    });

    const unread = visibleIds.length - readCount;

    return res.status(200).json(successResponse({ unread, total: visibleIds.length }));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};
