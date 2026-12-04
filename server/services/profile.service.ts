import { getRepository } from '../repositories/index.ts';
import type { StoredUser } from '../repositories/types.ts';
import { NotFoundError } from '../utils/appError.ts';
import { toPublicUser } from './shared.ts';

export async function updateStudentProfile(
  tenantId: string,
  user: StoredUser,
  input: { preferredSpot?: string; bio?: string }
) {
  const repo = getRepository();
  const tenantConfig = await repo.getTenantConfig(tenantId);

  const patch: Partial<StoredUser> = {};
  if (input.preferredSpot && tenantConfig.campusZones.includes(input.preferredSpot)) {
    patch.preferredSpot = input.preferredSpot;
  }
  if (input.bio !== undefined) {
    patch.bio = input.bio;
  }

  const updated = Object.keys(patch).length > 0 ? await repo.updateUser(tenantId, user.id, patch) : user;
  return { user: await toPublicUser(updated || user) };
}

export async function getPublicSellerProfile(tenantId: string, sellerId: string) {
  const repo = getRepository();
  const user = await repo.findUserById(tenantId, sellerId);
  if (!user || user.role !== 'student') {
    throw new NotFoundError('Seller not found.');
  }

  const [pub, ownerListings, reviews] = await Promise.all([
    toPublicUser(user),
    repo.listListingsByOwner(tenantId, user.id),
    repo.listVisibleReviewsForTarget(tenantId, user.id),
  ]);

  const activeListings = ownerListings.filter(
    (l) => l.moderationStatus === 'Approved' && l.availability === 'Open'
  );

  return {
    seller: {
      id: pub.id,
      fullName: pub.fullName,
      programBatch: pub.programBatch,
      verificationStatus: pub.verificationStatus,
      preferredSpot: pub.preferredSpot,
      bio: pub.bio,
      completedHandoversCount: pub.completedHandoversCount,
      averageRating: pub.averageRating,
      reviewsCount: pub.reviewsCount,
    },
    activeListings,
    reviews,
  };
}
