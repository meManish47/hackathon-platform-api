import { z } from 'zod';

export const createTeamSchema = z.object({
  name: z.string().min(2).max(100),
  track: z.string().optional(),
  is_open: z.boolean().optional(),
});

export const updateTeamSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  track: z.string().optional(),
  is_open: z.boolean().optional(),
});

export const joinTeamSchema = z.object({
  invite_code: z.string().length(12),
});
