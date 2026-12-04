import { z } from 'zod';

export const verificationSubmitSchema = z.object({
  enrolmentNumber: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((s) => (s ? s.toUpperCase() : undefined)),
  programBatch: z.string().trim().max(60).optional(),
  idCardImage: z.string().min(1, 'Please upload a valid college ID card image (JPG, PNG, or WEBP under 5 MB).'),
});

export const uploadImageSchema = z.object({
  image: z.string().min(1, 'Invalid image file. Upload JPG, PNG, or WEBP under 5 MB.'),
});
