import mongoose, { Schema } from 'mongoose';
import type { Handover } from '../../src/types/reloop.ts';

const handoverSchema = new Schema<Handover>(
  {
    id: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    code: { type: String, required: true },
    requestId: { type: String, required: true },
    listingId: { type: String, required: true },
    listingTitle: { type: String, required: true },
    listingType: { type: String, enum: ['Sell', 'Donate', 'Exchange'], required: true },
    listingPriceInr: { type: Number, required: true, default: 0 },
    listingImage: { type: String, default: '' },
    buyerId: { type: String, required: true },
    buyerName: { type: String, required: true },
    sellerId: { type: String, required: true },
    sellerName: { type: String, required: true },
    campusLocation: { type: String, required: true },
    plannedWindow: { type: String, required: true },
    notes: { type: String, default: '' },
    status: {
      type: String,
      enum: ['Planned', 'AwaitingSeller', 'AwaitingBuyer', 'Completed', 'Cancelled', 'Failed', 'NoShow'],
      required: true,
      default: 'Planned',
    },
    buyerConfirmedAt: { type: String, default: null },
    sellerConfirmedAt: { type: String, default: null },
    outcomeReason: { type: String, default: null },
    adminForceReason: { type: String, default: null },
    isDemo: { type: Boolean, required: true, default: false },
    createdAt: { type: String, required: true },
    completedAt: { type: String, default: null },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);

handoverSchema.index({ tenantId: 1, id: 1 }, { unique: true });
handoverSchema.index({ tenantId: 1, requestId: 1 }, { unique: true });
handoverSchema.index({ tenantId: 1, buyerId: 1, createdAt: -1 });
handoverSchema.index({ tenantId: 1, sellerId: 1, createdAt: -1 });

export const HandoverModel =
  (mongoose.models.Handover as mongoose.Model<Handover>) ||
  mongoose.model<Handover>('Handover', handoverSchema);
