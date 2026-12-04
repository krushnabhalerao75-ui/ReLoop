import { z } from 'zod';
import { MODERATION_DECISIONS } from '../constants/domain.ts';

export const adminVerificationDecisionSchema = z
  .object({
    decision: z.enum(['Verified', 'Rejected'], {
      errorMap: () => ({ message: 'Decision must be Verified or Rejected.' }),
    }),
    reason: z.string().trim().max(300).optional().default(''),
  })
  .refine(
    (d) => d.decision !== 'Rejected' || d.reason.length >= 4,
    'Rejection requires a clear reason for the student.'
  );

export const adminListingDecisionSchema = z
  .object({
    decision: z.enum(MODERATION_DECISIONS as unknown as [string, ...string[]], {
      errorMap: () => ({ message: 'Invalid moderation decision.' }),
    }),
    reason: z.string().trim().max(300).optional().default(''),
  })
  .refine(
    (d) => d.decision === 'Approved' || d.reason.length >= 4,
    'Rejection or removal requires an auditable reason.'
  );

export const adminStudentBlockSchema = z.object({
  isBlocked: z.boolean(),
  reason: z
    .string()
    .trim()
    .min(4, 'An auditable reason is required to block or unblock a student.')
    .max(300),
});

export const adminReportResolveSchema = z.object({
  status: z.enum(['Resolved', 'Dismissed'], {
    errorMap: () => ({ message: 'Status (Resolved/Dismissed) and resolution note are required.' }),
  }),
  resolutionNote: z
    .string()
    .trim()
    .min(4, 'Status (Resolved/Dismissed) and resolution note are required.')
    .max(300),
  removeTargetListing: z.boolean().optional().default(false),
});

export const adminHandoverForceActionSchema = z.object({
  action: z.enum(['force_complete', 'reopen_listing'], {
    errorMap: () => ({
      message: 'Force-action and documented reason (min 5 chars) are required.',
    }),
  }),
  reason: z
    .string()
    .trim()
    .min(5, 'Force-action and documented reason (min 5 chars) are required.')
    .max(300),
});

export const adminReviewModerateSchema = z.object({
  isHidden: z.boolean(),
  reason: z.string().trim().min(4, 'Moderation reason is required.').max(300),
});

export const adminCreateCategorySchema = z.object({
  name: z.string().trim().min(2, 'Category name must be at least 2 characters.').max(50),
});

export const adminUpdateCategorySchema = z.object({
  isActive: z.boolean().optional(),
  name: z.string().trim().min(2, 'Category name must be at least 2 characters.').max(50).optional(),
});
