import mongoose, { Schema } from 'mongoose';
import type { NotificationItem } from '../../src/types/reloop.ts';

const notificationSchema = new Schema<NotificationItem>(
  {
    id: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    userId: { type: String, required: true },
    eventKey: { type: String, required: true },
    type: {
      type: String,
      enum: ['verification', 'moderation', 'request', 'handover', 'review', 'system'],
      required: true,
    },
    title: { type: String, required: true },
    body: { type: String, required: true },
    linkTab: { type: String, required: true },
    linkId: { type: String, default: null },
    isRead: { type: Boolean, required: true, default: false },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

notificationSchema.index({ tenantId: 1, id: 1 }, { unique: true });
notificationSchema.index({ tenantId: 1, userId: 1, eventKey: 1 }, { unique: true });
notificationSchema.index({ tenantId: 1, userId: 1, isRead: 1, createdAt: -1 });

export const NotificationModel =
  (mongoose.models.Notification as mongoose.Model<NotificationItem>) ||
  mongoose.model<NotificationItem>('Notification', notificationSchema);
