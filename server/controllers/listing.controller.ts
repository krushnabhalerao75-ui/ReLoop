import type { Request, Response } from 'express';
import { getVerifiedStudentFromReq } from '../middlewares/auth.ts';
import type { RequestWithContext } from '../middlewares/requestContext.ts';
import type { ListingDiscoveryQuery } from '../repositories/types.ts';
import * as listingService from '../services/listing.service.ts';

export async function uploadImage(req: RequestWithContext, res: Response): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = listingService.uploadListingImage(student, req.body.image);
  res.status(201).json(result);
}

export function serveImage(req: Request, res: Response): void {
  const filePath = listingService.getListingImageFilePath(String(req.params.filename));
  res.sendFile(filePath);
}

export async function browseListings(req: RequestWithContext, res: Response): Promise<void> {
  const q = req.validatedQuery as {
    q: string;
    category: string;
    type: string;
    condition: string;
    clearance?: string;
    sort: string;
    minPrice: number | null;
    maxPrice: number | null;
    page: number;
    limit: number;
  };

  const query: ListingDiscoveryQuery = {
    q: q.q,
    category: q.category || 'all',
    type: q.type || 'all',
    condition: q.condition || 'all',
    clearanceOnly: q.clearance === 'true',
    sort: q.sort || 'newest',
    minPrice: q.minPrice,
    maxPrice: q.maxPrice,
    page: q.page,
    limit: q.limit,
  };

  const result = await listingService.discoverListings(req.tenantId, req.auth, query);
  res.json(result);
}

export async function getListingDetail(req: RequestWithContext, res: Response): Promise<void> {
  const result = await listingService.getListingDetail(
    req.tenantId,
    String(req.params.id),
    req.auth
  );
  res.json(result);
}

export async function createListing(req: RequestWithContext, res: Response): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = await listingService.createListing(
    req.tenantId,
    req.requestId,
    student,
    req.body
  );
  res.status(201).json(result);
}

export async function editListing(req: RequestWithContext, res: Response): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = await listingService.editListing(
    req.tenantId,
    req.requestId,
    student,
    String(req.params.id),
    req.body
  );
  res.json(result);
}
