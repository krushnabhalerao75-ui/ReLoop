import mongoose, { Schema } from 'mongoose';
import type { VerificationSubmission } from '../../src/types/reloop.ts';

export interface VerificationDoc extends VerificationSubmission {
  idImageFilename: string | null;
}

const verificationSchema = new Schema<VerificationDoc>(
  {
    id: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    userId: { type: String, required: true },
    studentName: { type: String, required: true },
    enrolmentNumber: { type: String, required: true },
    programBatch: { type: String, required: true },
    email: { type: String, required: true },
    status: { type: String, enum: ['Pending', 'Verified', 'Rejected'], required: true },
    submittedAt: { type: String, required: true },
    reviewedAt: { type: String, default: null },
    reviewedBy: { type: String, default: null },
    rejectionReason: { type: String, default: null },
    hasIdImage: { type: Boolean, required: true, default: true },
    idImageFilename: { type: String, default: null },
    isDemo: { type: Boolean, required: true, default: false },
  },
  { versionKey: false }
);

verificationSchema.index({ tenantId: 1, id: 1 }, { unique: true });
verificationSchema.index({ tenantId: 1, userId: 1, submittedAt: -1 });
verificationSchema.index({ tenantId: 1, status: 1, submittedAt: -1 });

export const VerificationModel =
  (mongoose.models.Verification as mongoose.Model<VerificationDoc>) ||
  mongoose.model<VerificationDoc>('Verification', verificationSchema);
