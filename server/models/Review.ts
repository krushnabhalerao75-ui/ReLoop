import mongoose, { Schema } from 'mongoose';
import type { Review } from '../../src/types/reloop.ts';

const reviewSchema = new Schema<Review>(
  {
    id: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    handoverId: { type: String, required: true },
    listingId: { type: String, required: true },
    listingTitle: { type: String, required: true },
    reviewerId: { type: String, required: true },
    reviewerName: { type: String, required: true },
    targetUserId: { type: String, required: true },
    targetUserName: { type: String, required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, required: true },
    isHidden: { type: Boolean, required: true, default: false },
    moderationReason: { type: String, default: null },
    moderatedBy: { type: String, default: null },
    isDemo: { type: Boolean, required: true, default: false },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

reviewSchema.index({ tenantId: 1, id: 1 }, { unique: true });
reviewSchema.index({ tenantId: 1, handoverId: 1, reviewerId: 1 }, { unique: true });
reviewSchema.index({ tenantId: 1, targetUserId: 1, isHidden: 1 });

export const ReviewModel =
  (mongoose.models.Review as mongoose.Model<Review>) ||
  mongoose.model<Review>('Review', reviewSchema);
