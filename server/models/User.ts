import mongoose, { Schema } from 'mongoose';
import type { UserRole, VerificationStatus } from '../../src/types/reloop.ts';

export interface UserDoc {
  id: string;
  tenantId: string;
  fullName: string;
  enrolmentNumber: string;
  email: string;
  programBatch: string;
  role: UserRole;
  passwordHash: string;
  verificationStatus: VerificationStatus;
  isBlocked: boolean;
  blockReason: string | null;
  preferredSpot: string;
  bio: string;
  isDemo: boolean;
  createdAt: string;
}

const userSchema = new Schema<UserDoc>(
  {
    id: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    fullName: { type: String, required: true },
    enrolmentNumber: { type: String, required: true },
    email: { type: String, required: true },
    programBatch: { type: String, required: true },
    role: { type: String, enum: ['student', 'admin'], required: true, default: 'student' },
    passwordHash: { type: String, required: true },
    verificationStatus: {
      type: String,
      enum: ['Unsubmitted', 'Pending', 'Verified', 'Rejected'],
      required: true,
      default: 'Unsubmitted',
    },
    isBlocked: { type: Boolean, required: true, default: false },
    blockReason: { type: String, default: null },
    preferredSpot: { type: String, required: true, default: 'MET Canteen' },
    bio: { type: String, default: '' },
    isDemo: { type: Boolean, required: true, default: false },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

userSchema.index({ tenantId: 1, id: 1 }, { unique: true });
userSchema.index({ tenantId: 1, email: 1 }, { unique: true });
userSchema.index({ tenantId: 1, enrolmentNumber: 1 }, { unique: true });
userSchema.index({ tenantId: 1, verificationStatus: 1, isBlocked: 1 });

export const UserModel =
  (mongoose.models.User as mongoose.Model<UserDoc>) || mongoose.model<UserDoc>('User', userSchema);
