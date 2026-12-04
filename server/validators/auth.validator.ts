import { z } from 'zod';

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(80),
  enrolmentNumber: z
    .string()
    .trim()
    .transform((s) => s.toUpperCase())
    .refine(
      (s) => /^[A-Z0-9-]{6,32}$/.test(s),
      'Enter a valid MET IOM enrolment number (e.g. MET-2026-MBA-0214).'
    ),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(120)
    .refine((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s), 'Enter a valid college email address.'),
  programBatch: z
    .string()
    .trim()
    .max(60)
    .optional()
    .transform((s) => (s && s.length > 0 ? s : 'MBA Batch 2026–2028')),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, 'Email and password are required.').max(120),
  password: z.string().min(1, 'Email and password are required.').max(128),
});

export const demoLoginSchema = z.object({
  userId: z.string().trim().min(1, 'Demo student ID is required.').max(50),
});

export const adminClaimSchema = z.object({
  password: z.string().min(8, 'Admin password must be at least 8 characters.').max(128),
});

export const adminLoginSchema = z.object({
  password: z.string().min(1, 'Admin password is required.').max(128),
});

export const profileUpdateSchema = z.object({
  preferredSpot: z.string().trim().max(60).optional(),
  bio: z.string().trim().max(240).optional(),
});
