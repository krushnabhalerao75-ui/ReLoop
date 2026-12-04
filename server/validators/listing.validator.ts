import { z } from 'zod';
import {
  BUNDLE_MAX_ITEMS,
  BUNDLE_MIN_ITEMS,
  LISTING_CONDITIONS,
  LISTING_TYPES,
  MAX_LISTING_IMAGES,
  MAX_SELL_PRICE_INR,
} from '../constants/domain.ts';
import { isValidHttpOrLocalImageUrl } from '../utils/fileSecurity.ts';

export const listingQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional().default(''),
    category: z.string().trim().max(60).optional().default('all'),
    type: z.string().trim().max(30).optional().default('all'),
    condition: z.string().trim().max(30).optional().default('all'),
    clearance: z.string().optional(),
    sort: z.enum(['newest', 'price-asc', 'price-desc']).optional().default('newest'),
    minPrice: z
      .string()
      .optional()
      .transform((val) => (val !== undefined && val !== '' ? Number(val) : null))
      .refine((n) => n === null || (!Number.isNaN(n) && n >= 0), 'Invalid price filter range.'),
    maxPrice: z
      .string()
      .optional()
      .transform((val) => (val !== undefined && val !== '' ? Number(val) : null))
      .refine((n) => n === null || (!Number.isNaN(n) && n >= 0), 'Invalid price filter range.'),
    page: z
      .string()
      .optional()
      .transform((val) => Math.max(1, Number(val) || 1)),
    limit: z
      .string()
      .optional()
      .transform((val) => Math.min(24, Math.max(1, Number(val) || 8))),
  })
  .refine(
    (q) => q.minPrice === null || q.maxPrice === null || q.minPrice <= q.maxPrice,
    'Minimum price cannot exceed maximum price.'
  );

export const createListingSchema = z
  .object({
    format: z.enum(['single', 'bundle']).optional().default('single'),
    type: z.enum(LISTING_TYPES as [string, ...string[]], {
      errorMap: () => ({ message: 'Invalid listing type. Choose Sell, Donate, or Exchange.' }),
    }),
    title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(100),
    description: z
      .string()
      .trim()
      .min(10, 'Please add a helpful description (at least 10 characters).')
      .max(1200),
    category: z.string().trim().max(60).optional().default(''),
    condition: z.enum(LISTING_CONDITIONS as [string, ...string[]], {
      errorMap: () => ({ message: 'Select a valid item condition.' }),
    }),
    handoverSpot: z.string().trim().max(60).optional().default(''),
    isClearance: z.boolean().optional().default(false),
    priceInr: z.coerce.number().optional().default(0),
    swapFor: z.string().trim().max(160).nullable().optional().default(null),
    bundleItems: z
      .array(z.string().trim().max(120))
      .optional()
      .default([])
      .transform((arr) => arr.filter((it) => it.length > 0)),
    images: z
      .array(z.unknown())
      .optional()
      .default([])
      .transform((arr) => arr.filter(isValidHttpOrLocalImageUrl).slice(0, MAX_LISTING_IMAGES)),
  })
  .superRefine((data, ctx) => {
    if (
      data.type === 'Sell' &&
      (Number.isNaN(data.priceInr) || data.priceInr <= 0 || data.priceInr > MAX_SELL_PRICE_INR)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['priceInr'],
        message: 'Sell listings require a valid INR price greater than ₹0.',
      });
    }
    if (data.type === 'Exchange' && (!data.swapFor || data.swapFor.trim().length < 2)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['swapFor'],
        message: 'Exchange listings must specify what you want to swap for.',
      });
    }
    if (
      data.format === 'bundle' &&
      (data.bundleItems.length < BUNDLE_MIN_ITEMS || data.bundleItems.length > BUNDLE_MAX_ITEMS)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bundleItems'],
        message: 'Bundles must contain between 2 and 20 items.',
      });
    }
    if (data.images.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['images'],
        message: 'At least one valid item photo is required.',
      });
    }
  });

export const updateListingSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(100).optional(),
  description: z
    .string()
    .trim()
    .min(10, 'Please add a helpful description (at least 10 characters).')
    .max(1200)
    .optional(),
  priceInr: z.number().positive().max(MAX_SELL_PRICE_INR).optional(),
  handoverSpot: z.string().trim().max(60).optional(),
  isClearance: z.boolean().optional(),
  swapFor: z.string().trim().min(2).max(160).optional(),
  category: z.string().trim().max(60).optional(),
  condition: z.enum(LISTING_CONDITIONS as [string, ...string[]]).optional(),
  bundleItems: z
    .array(z.string().trim().max(120))
    .transform((arr) => arr.filter((it) => it.length > 0))
    .optional(),
  images: z
    .array(z.unknown())
    .transform((arr) => arr.filter(isValidHttpOrLocalImageUrl).slice(0, MAX_LISTING_IMAGES))
    .optional(),
});
