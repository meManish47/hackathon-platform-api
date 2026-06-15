import { z } from 'zod';

export const createEventSchema = z.object({
  title: z.string().min(3).max(255),
  description: z.string().min(10),
  banner_url: z.string().url().optional(),
  max_team_size: z.number().int().min(1).max(20).optional(),
  min_team_size: z.number().int().min(1).optional(),
  max_registrations: z.number().int().positive().optional(),
  registration_open: z.string().datetime().optional(),
  registration_close: z.string().datetime().optional(),
  event_start: z.string().datetime().optional(),
  event_end: z.string().datetime().optional(),
  submission_deadline: z.string().datetime().optional(),
  timezone: z.string().optional(),
  prize_pool: z.any().optional(),
  tags: z.array(z.string()).optional(),
  is_public: z.boolean().optional(),
  status: z.enum(['draft', 'open', 'active', 'judging', 'closed']).optional(),
});

export const updateEventSchema = createEventSchema.partial();

export const listEventsQuerySchema = z.object({
  status: z.enum(['draft', 'open', 'active', 'judging', 'closed']).optional(),
  tag: z.string().optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
  sortBy: z.enum(['date', 'registrationCount']).optional(),
});
