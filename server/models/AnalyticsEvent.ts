import mongoose, { Schema } from 'mongoose';
import type { AnalyticsEvent } from '../../src/types/reloop.ts';

const analyticsEventSchema = new Schema<AnalyticsEvent>(
  {
    id: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    eventName: { type: String, required: true },
    userId: { type: String, default: null },
    properties: { type: Schema.Types.Mixed, required: true, default: {} },
    isDemo: { type: Boolean, required: true, default: false },
    timestamp: { type: String, required: true },
  },
  { versionKey: false }
);

analyticsEventSchema.index({ tenantId: 1, id: 1 }, { unique: true });
analyticsEventSchema.index({ tenantId: 1, eventName: 1, timestamp: -1 });

export const AnalyticsEventModel =
  (mongoose.models.AnalyticsEvent as mongoose.Model<AnalyticsEvent>) ||
  mongoose.model<AnalyticsEvent>('AnalyticsEvent', analyticsEventSchema);
