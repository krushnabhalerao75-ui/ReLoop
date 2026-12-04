import mongoose, { Schema } from 'mongoose';
import type { ListingRequest } from '../../src/types/reloop.ts';

const requestSchema = new Schema<ListingRequest>(
  {
    id: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    listingId: { type: String, required: true },
    listingTitle: { type: String, required: true },
    listingCode: { type: String, required: true },
    listingType: { type: String, enum: ['Sell', 'Donate', 'Exchange'], required: true },
    listingFormat: { type: String, enum: ['single', 'bundle'], required: true },
    listingPriceInr: { type: Number, required: true, default: 0 },
    listingImage: { type: String, default: '' },
    sellerId: { type: String, required: true },
    sellerName: { type: String, required: true },
    requesterId: { type: String, required: true },
    requesterName: { type: String, required: true },
    requesterBatch: { type: String, required: true },
    requesterVerified: { type: Boolean, required: true, default: true },
    handoverSlot: { type: String, required: true },
    swapOffer: { type: String, default: null },
    note: { type: String, default: '' },
    status: {
      type: String,
      enum: ['Pending', 'Accepted', 'Rejected', 'Cancelled', 'Closed'],
      required: true,
      default: 'Pending',
    },
    decisionReason: { type: String, default: null },
    isDemo: { type: Boolean, required: true, default: false },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);

requestSchema.index({ tenantId: 1, id: 1 }, { unique: true });
requestSchema.index({ tenantId: 1, listingId: 1, status: 1 });
requestSchema.index({ tenantId: 1, requesterId: 1, createdAt: -1 });
requestSchema.index({ tenantId: 1, sellerId: 1, createdAt: -1 });
// Persistence-level one-buyer invariant & duplicate active request safeguard
requestSchema.index(
  { tenantId: 1, listingId: 1 },
  { unique: true, partialFilterExpression: { status: 'Accepted' } }
);
requestSchema.index(
  { tenantId: 1, listingId: 1, requesterId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['Pending', 'Accepted'] } } }
);

export const RequestModel =
  (mongoose.models.ListingRequest as mongoose.Model<ListingRequest>) ||
  mongoose.model<ListingRequest>('ListingRequest', requestSchema);
