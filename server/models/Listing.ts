import mongoose, { Schema } from 'mongoose';
import type { Listing } from '../../src/types/reloop.ts';

const listingSchema = new Schema<Listing>(
  {
    id: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    code: { type: String, required: true },
    ownerId: { type: String, required: true },
    ownerName: { type: String, required: true },
    ownerBatch: { type: String, required: true },
    ownerVerified: { type: Boolean, required: true, default: true },
    ownerRating: { type: Number, required: true, default: 5.0 },
    ownerCompletedCount: { type: Number, required: true, default: 0 },
    title: { type: String, required: true },
    description: { type: String, required: true },
    format: { type: String, enum: ['single', 'bundle'], required: true, default: 'single' },
    type: { type: String, enum: ['Sell', 'Donate', 'Exchange'], required: true },
    priceInr: { type: Number, required: true, default: 0 },
    swapFor: { type: String, default: null },
    category: { type: String, required: true },
    condition: { type: String, enum: ['Like New', 'Good', 'Fair'], required: true },
    handoverSpot: { type: String, required: true },
    images: { type: [String], required: true, default: [] },
    bundleItems: { type: [String], required: true, default: [] },
    isClearance: { type: Boolean, required: true, default: false },
    moderationStatus: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected', 'Removed'],
      required: true,
      default: 'Pending',
    },
    moderationReason: { type: String, default: null },
    moderatedBy: { type: String, default: null },
    moderatedAt: { type: String, default: null },
    availability: {
      type: String,
      enum: ['Open', 'Committed', 'Completed', 'Closed'],
      required: true,
      default: 'Open',
    },
    acceptedRequestId: { type: String, default: null },
    isDemo: { type: Boolean, required: true, default: false },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
    approvedAt: { type: String, default: null },
  },
  { versionKey: false }
);

listingSchema.index({ tenantId: 1, id: 1 }, { unique: true });
listingSchema.index({ tenantId: 1, moderationStatus: 1, availability: 1, isClearance: 1, approvedAt: -1 });
listingSchema.index({ tenantId: 1, ownerId: 1, createdAt: -1 });
listingSchema.index({ title: 'text', description: 'text', category: 'text', bundleItems: 'text' });

export const ListingModel =
  (mongoose.models.Listing as mongoose.Model<Listing>) ||
  mongoose.model<Listing>('Listing', listingSchema);
