import mongoose, { Schema } from 'mongoose';
import type { AuditLog } from '../../src/types/reloop.ts';

const auditLogSchema = new Schema<AuditLog>(
  {
    id: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    requestId: { type: String, default: null },
    actorId: { type: String, required: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true },
    targetType: { type: String, required: true },
    targetId: { type: String, required: true },
    previousState: { type: String, default: null },
    newState: { type: String, default: null },
    reason: { type: String, default: null },
    timestamp: { type: String, required: true },
  },
  { versionKey: false }
);

auditLogSchema.index({ tenantId: 1, id: 1 }, { unique: true });
auditLogSchema.index({ tenantId: 1, timestamp: -1 });
auditLogSchema.index({ tenantId: 1, targetType: 1, targetId: 1, timestamp: -1 });

export const AuditLogModel =
  (mongoose.models.AuditLog as mongoose.Model<AuditLog>) ||
  mongoose.model<AuditLog>('AuditLog', auditLogSchema);
