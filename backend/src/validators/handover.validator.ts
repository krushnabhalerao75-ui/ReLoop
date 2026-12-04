import { z } from 'zod';
import { HANDOVER_OUTCOMES } from '../constants/domain.ts';

export const updateHandoverPlanSchema = z.object({
  campusLocation: z.string().trim().max(60).optional(),
  plannedWindow: z.string().trim().min(1).max(100).optional(),
  notes: z.string().trim().max(400).optional(),
});

export const handoverOutcomeSchema = z.object({
  outcome: z.enum(HANDOVER_OUTCOMES as unknown as [string, ...string[]], {
    errorMap: () => ({ message: 'Invalid handover outcome.' }),
  }),
  reason: z.string().trim().min(4, 'Please provide a brief reason (at least 4 characters).').max(300),
});

export const createReviewSchema = z.object({
  handoverId: z.string().trim().min(1, 'Valid handover and rating (1–5) are required.').max(50),
  rating: z.coerce
    .number()
    .min(1, 'Valid handover and rating (1–5) are required.')
    .max(5, 'Valid handover and rating (1–5) are required.'),
  comment: z.string().trim().min(3, 'Please include a short review note.').max(500),
});

export const createReportSchema = z.object({
  targetType: z.enum(['listing', 'user', 'review'], {
    errorMap: () => ({ message: 'Target and reason category are required.' }),
  }),
  targetId: z.string().trim().min(1, 'Target and reason category are required.').max(50),
  reasonCategory: z.string().trim().min(2, 'Target and reason category are required.').max(80),
  details: z.string().trim().max(500).optional().default(''),
});
