import { z } from 'zod';

export const createRequestSchema = z.object({
  listingId: z.string().trim().min(1, 'Listing and preferred handover window are required.').max(50),
  handoverSlot: z
    .string()
    .trim()
    .min(1, 'Listing and preferred handover window are required.')
    .max(100),
  swapOffer: z.string().trim().max(160).optional().default(''),
  note: z.string().trim().max(400).optional().default(''),
});

export const rejectRequestSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((s) => (s && s.length > 0 ? s : 'Declined by seller')),
});
