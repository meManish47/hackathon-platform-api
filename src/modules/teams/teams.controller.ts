import { Request, Response } from 'express';
import { prisma } from '@/config/db';
import { successResponse, errorResponse } from '@/utils/apiResponse';
import { parsePagination, buildPaginatedResponse, getPrismaSkip } from '@/utils/pagination';
import crypto from 'crypto';

const generateInviteCode = (): string =>
  crypto.randomBytes(6).toString('hex').toUpperCase();

// POST /events/:id/teams
export const createTeam = async (req: Request, res: Response) => {
  try {
    const event_id = req.params.id as string;
    const user_id = req.user!.id;
    const { name, track, is_open } = req.body;

    const registration = await prisma.registration.findUnique({
      where: { event_id_user_id: { event_id, user_id } },
    });
    if (!registration || registration.status !== 'confirmed') {
      return res.status(403).json(errorResponse('You must be a confirmed registrant to create a team', 'FORBIDDEN', 403));
    }

    const event = await prisma.event.findUnique({ where: { id: event_id } });
    if (!event) {
      return res.status(404).json(errorResponse('Event not found', 'NOT_FOUND', 404));
    }

    const invite_code = generateInviteCode();

    const team = await prisma.team.create({
      data: {
        event_id,
        name,
        invite_code,
        leader_id: user_id,
        track: track ?? null,
        is_open: is_open ?? true,
        members: {
          create: { user_id, role: 'leader' },
        },
      },
      include: {
        members: {
          include: { user: { select: { id: true, full_name: true, username: true } } },
        },
      },
    });

    await prisma.registration.update({
      where: { event_id_user_id: { event_id, user_id } },
      data: { team_id: team.id },
    });

    return res.status(201).json(successResponse(team, 'Team created'));
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json(errorResponse('A team with this name already exists for this event', 'CONFLICT', 409));
    }
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// GET /events/:id/teams
export const listTeams = async (req: Request, res: Response) => {
  try {
    const event_id = req.params.id as string;
    const is_open = req.query.is_open as string | undefined;
    const track = req.query.track as string | undefined;
    const pagination = parsePagination(req.query as Record<string, string>);

    const where: any = { event_id };
    if (is_open !== undefined) where.is_open = is_open === 'true';
    if (track) where.track = track;

    const [teams, total] = await Promise.all([
      prisma.team.findMany({
        where,
        include: {
          _count: { select: { members: true } },
          leader: { select: { id: true, full_name: true, username: true } },
        },
        skip: getPrismaSkip(pagination),
        take: pagination.limit,
        orderBy: { created_at: 'desc' },
      }),
      prisma.team.count({ where }),
    ]);

    return res.status(200).json(successResponse(buildPaginatedResponse(teams, total, pagination)));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// GET /teams/:id
export const getTeam = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    const team = await prisma.team.findUnique({
      where: { id },
      include: {
        leader: { select: { id: true, full_name: true, username: true, avatar_url: true } },
        members: {
          include: {
            user: { select: { id: true, full_name: true, username: true, avatar_url: true } },
          },
        },
        event: { select: { id: true, slug: true, title: true, max_team_size: true } },
      },
    });

    if (!team) {
      return res.status(404).json(errorResponse('Team not found', 'NOT_FOUND', 404));
    }

    return res.status(200).json(successResponse(team));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// PATCH /teams/:id
export const updateTeam = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const user_id = req.user!.id;

    const team = await prisma.team.findUnique({ where: { id } });
    if (!team) {
      return res.status(404).json(errorResponse('Team not found', 'NOT_FOUND', 404));
    }

    if (team.leader_id !== user_id) {
      return res.status(403).json(errorResponse('Only the team leader can update the team', 'FORBIDDEN', 403));
    }

    const { name, track, is_open } = req.body;

    const updated = await prisma.team.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(track !== undefined && { track }),
        ...(is_open !== undefined && { is_open }),
      },
    });

    return res.status(200).json(successResponse(updated, 'Team updated'));
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json(errorResponse('A team with this name already exists for this event', 'CONFLICT', 409));
    }
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// POST /teams/join
export const joinTeam = async (req: Request, res: Response) => {
  try {
    const user_id = req.user!.id;
    const { invite_code } = req.body;

    const team = await prisma.team.findUnique({
      where: { invite_code },
      include: { event: { select: { id: true, max_team_size: true } } },
    });

    if (!team) {
      return res.status(404).json(errorResponse('Invalid invite code', 'NOT_FOUND', 404));
    }

    if (!team.is_open) {
      return res.status(409).json(errorResponse('This team is not accepting new members', 'TEAM_CLOSED', 409));
    }

    const event_id = team.event.id;

    const registration = await prisma.registration.findUnique({
      where: { event_id_user_id: { event_id, user_id } },
    });
    if (!registration || registration.status !== 'confirmed') {
      return res.status(403).json(errorResponse('You must be a confirmed registrant of this event to join a team', 'FORBIDDEN', 403));
    }

    await prisma.$transaction(async (tx) => {
      const count = await tx.teamMember.count({ where: { team_id: team.id } });
      if (count >= team.event.max_team_size) {
        throw Object.assign(new Error('Team is full'), { statusCode: 409, code: 'TEAM_FULL' });
      }
      await tx.teamMember.create({ data: { team_id: team.id, user_id, role: 'member' } });
      await tx.registration.update({
        where: { event_id_user_id: { event_id, user_id } },
        data: { team_id: team.id },
      });
    });

    const updatedTeam = await prisma.team.findUnique({
      where: { id: team.id },
      include: {
        members: { include: { user: { select: { id: true, full_name: true, username: true } } } },
      },
    });

    return res.status(200).json(successResponse(updatedTeam, 'Joined team successfully'));
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json(errorResponse('You are already a member of this team', 'CONFLICT', 409));
    }
    if (error.statusCode) {
      return res.status(error.statusCode).json(errorResponse(error.message, error.code, error.statusCode));
    }
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// DELETE /teams/:id/members/:userId
export const removeMember = async (req: Request, res: Response) => {
  try {
    const team_id = req.params.id as string;
    const target_user_id = req.params.userId as string;
    const requester_id = req.user!.id;

    const team = await prisma.team.findUnique({ where: { id: team_id } });
    if (!team) {
      return res.status(404).json(errorResponse('Team not found', 'NOT_FOUND', 404));
    }

    if (team.leader_id !== requester_id) {
      return res.status(403).json(errorResponse('Only the team leader can remove members', 'FORBIDDEN', 403));
    }

    if (target_user_id === requester_id) {
      return res.status(400).json(errorResponse('Leader cannot remove themselves. Disband the team instead.', 'BAD_REQUEST', 400));
    }

    const member = await prisma.teamMember.findUnique({
      where: { team_id_user_id: { team_id, user_id: target_user_id } },
    });
    if (!member) {
      return res.status(404).json(errorResponse('Member not found', 'NOT_FOUND', 404));
    }

    await prisma.teamMember.delete({
      where: { team_id_user_id: { team_id, user_id: target_user_id } },
    });

    return res.status(200).json(successResponse(null, 'Member removed'));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

// DELETE /teams/:id
export const disbandTeam = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const user_id = req.user!.id;

    const team = await prisma.team.findUnique({
      where: { id },
      include: { event: { select: { submission_deadline: true } } },
    });

    if (!team) {
      return res.status(404).json(errorResponse('Team not found', 'NOT_FOUND', 404));
    }

    if (team.leader_id !== user_id) {
      return res.status(403).json(errorResponse('Only the team leader can disband the team', 'FORBIDDEN', 403));
    }

    if (team.event.submission_deadline && new Date() >= team.event.submission_deadline) {
      return res.status(400).json(errorResponse('Cannot disband team after submission deadline', 'BAD_REQUEST', 400));
    }

    await prisma.$transaction([
      prisma.teamMember.deleteMany({ where: { team_id: id } }),
      prisma.registration.updateMany({ where: { team_id: id }, data: { team_id: null } }),
      prisma.team.delete({ where: { id } }),
    ]);

    return res.status(200).json(successResponse(null, 'Team disbanded'));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};
