import { z } from 'zod';

export const createProjectSchema = z.object({
  title: z.string().min(2).max(255),
  description: z.string().max(2000),
  tech_stack: z.array(z.string()).optional(),
  demo_url: z.string().url().optional(),
  repo_url: z.string().url().optional(),
  video_url: z.string().url().optional(),
});

export const updateProjectSchema = createProjectSchema.partial();
