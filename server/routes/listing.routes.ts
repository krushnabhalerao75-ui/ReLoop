import express from 'express';
import * as listingController from '../controllers/listing.controller.ts';
import { optionalAuthMiddleware, requireVerifiedStudentMiddleware } from '../middlewares/auth.ts';
import { idempotencyMiddleware } from '../middlewares/idempotency.ts';
import { rateLimitMiddleware } from '../middlewares/rateLimiter.ts';
import { validateBody, validateQuery } from '../middlewares/validate.ts';
import { asyncHandler } from '../utils/asyncHandler.ts';
import {
  createListingSchema,
  listingQuerySchema,
  updateListingSchema,
} from '../validators/listing.validator.ts';
import { uploadImageSchema } from '../validators/verification.validator.ts';

export function createListingAndUploadRouter(): express.Router {
  const router = express.Router();

  router.post(
    '/uploads/listing-image',
    rateLimitMiddleware(20),
    requireVerifiedStudentMiddleware,
    validateBody(uploadImageSchema),
    asyncHandler(listingController.uploadImage)
  );
  router.get('/uploads/:filename', listingController.serveImage);

  router.get(
    '/listings',
    optionalAuthMiddleware,
    validateQuery(listingQuerySchema),
    asyncHandler(listingController.browseListings)
  );
  router.get('/listings/:id', optionalAuthMiddleware, asyncHandler(listingController.getListingDetail));
  router.post(
    '/listings',
    rateLimitMiddleware(20),
    requireVerifiedStudentMiddleware,
    idempotencyMiddleware,
    validateBody(createListingSchema),
    asyncHandler(listingController.createListing)
  );
  router.patch(
    '/listings/:id',
    requireVerifiedStudentMiddleware,
    validateBody(updateListingSchema),
    asyncHandler(listingController.editListing)
  );

  return router;
}
