import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  full_name: z.string().min(1),
  username: z.string().min(3),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const updateProfileSchema = z.object({
  full_name: z.string().min(1).optional(),
  username: z.string().min(3).optional(),
  bio: z.string().max(500).optional(),
  avatar_url: z.string().url().optional(),
  github_url: z.string().url().optional(),
  linkedin_url: z.string().url().optional(),
});
