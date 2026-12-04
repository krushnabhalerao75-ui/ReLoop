import mongoose, { Schema } from 'mongoose';
import type { Report } from '../../src/types/reloop.ts';

const reportSchema = new Schema<Report>(
  {
    id: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    targetType: { type: String, enum: ['listing', 'user', 'review'], required: true },
    targetId: { type: String, required: true },
    targetLabel: { type: String, required: true },
    reporterId: { type: String, required: true },
    reporterName: { type: String, required: true },
    reasonCategory: { type: String, required: true },
    details: { type: String, default: '' },
    status: { type: String, enum: ['Open', 'Resolved', 'Dismissed'], required: true, default: 'Open' },
    resolutionNote: { type: String, default: null },
    resolvedBy: { type: String, default: null },
    resolvedAt: { type: String, default: null },
    isDemo: { type: Boolean, required: true, default: false },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

reportSchema.index({ tenantId: 1, id: 1 }, { unique: true });
reportSchema.index({ tenantId: 1, status: 1, createdAt: -1 });

export const ReportModel =
  (mongoose.models.Report as mongoose.Model<Report>) ||
  mongoose.model<Report>('Report', reportSchema);
