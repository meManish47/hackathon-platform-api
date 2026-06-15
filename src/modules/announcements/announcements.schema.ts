import { z } from 'zod';

export const createAnnouncementSchema = z.object({
  title: z.string().min(1).max(255),
  body: z.string().min(1),
  priority: z.enum(['info', 'warning', 'urgent']).optional(),
  target: z.enum(['all', 'participants', 'judges', 'organizers']).optional(),
});

export const updateAnnouncementSchema = createAnnouncementSchema.partial();
