import mongoose, { Schema } from 'mongoose';

export interface RevokedTokenDoc {
  sid: string;
  tenantId: string;
  expiresAt: Date;
}

const revokedTokenSchema = new Schema<RevokedTokenDoc>(
  {
    sid: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);

revokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RevokedTokenModel =
  (mongoose.models.RevokedToken as mongoose.Model<RevokedTokenDoc>) ||
  mongoose.model<RevokedTokenDoc>('RevokedToken', revokedTokenSchema);
