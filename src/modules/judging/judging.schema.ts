import { z } from 'zod';

export const submitScoreSchema = z.object({
  innovation: z.number().int().min(1).max(10),
  technical: z.number().int().min(1).max(10),
  impact: z.number().int().min(1).max(10),
  presentation: z.number().int().min(1).max(10),
  comments: z.string().optional(),
});

export const updateScoreSchema = submitScoreSchema.partial().extend({
  comments: z.string().optional(),
});
