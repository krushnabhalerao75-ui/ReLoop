import crypto from 'node:crypto';
import { getRepository } from '../repositories/index.ts';
import { NotFoundError } from '../utils/appError.ts';

export async function listUserFavorites(tenantId: string, userId: string) {
  const repo = getRepository();
  const [favoriteIds, items] = await Promise.all([
    repo.listFavoriteListingIdsByUser(tenantId, userId),
    repo.listFavoriteListingsByUser(tenantId, userId),
  ]);
  return { favoriteIds, items };
}

export async function addUserFavorite(tenantId: string, userId: string, listingId: string) {
  const repo = getRepository();
  const listing = await repo.findListingById(tenantId, listingId);
  if (!listing || listing.moderationStatus !== 'Approved') {
    throw new NotFoundError('Listing not found.');
  }
  await repo.addFavorite(tenantId, {
    id: `fav-${crypto.randomUUID().slice(0, 8)}`,
    tenantId,
    userId,
    listingId,
    createdAt: new Date().toISOString(),
  });
  return { favorited: true };
}

export async function removeUserFavorite(tenantId: string, userId: string, listingId: string) {
  const repo = getRepository();
  await repo.removeFavorite(tenantId, userId, listingId);
  return { favorited: false };
}
