import mongoose, { Schema } from 'mongoose';
import type { OutboxEvent } from '../../src/types/reloop.ts';

const outboxSchema = new Schema<OutboxEvent>(
  {
    id: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    eventType: { type: String, enum: ['deliver_notification'], required: true },
    eventKey: { type: String, required: true },
    payload: {
      userId: { type: String, required: true },
      type: {
        type: String,
        enum: ['verification', 'moderation', 'request', 'handover', 'review', 'system'],
        required: true,
      },
      title: { type: String, required: true },
      body: { type: String, required: true },
      linkTab: { type: String, required: true },
      linkId: { type: String, default: null },
    },
    status: { type: String, enum: ['Pending', 'Processed', 'DeadLetter'], required: true, default: 'Pending' },
    attempts: { type: Number, required: true, default: 0 },
    lastError: { type: String, default: null },
    createdAt: { type: String, required: true },
    processedAt: { type: String, default: null },
  },
  { versionKey: false }
);

outboxSchema.index({ tenantId: 1, id: 1 }, { unique: true });
outboxSchema.index({ tenantId: 1, status: 1, createdAt: 1 });
outboxSchema.index({ tenantId: 1, 'payload.userId': 1, eventKey: 1 });

export const OutboxEventModel =
  (mongoose.models.OutboxEvent as mongoose.Model<OutboxEvent>) ||
  mongoose.model<OutboxEvent>('OutboxEvent', outboxSchema);
