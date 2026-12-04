import mongoose, { Schema } from 'mongoose';

export interface IdempotencyRecordDoc {
  tenantId: string;
  actorId: string;
  method: string;
  path: string;
  key: string;
  statusCode: number;
  responseBody: unknown;
  expiresAt: Date;
}

const idempotencySchema = new Schema<IdempotencyRecordDoc>(
  {
    tenantId: { type: String, required: true },
    actorId: { type: String, required: true },
    method: { type: String, required: true },
    path: { type: String, required: true },
    key: { type: String, required: true },
    statusCode: { type: Number, required: true },
    responseBody: { type: Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);

idempotencySchema.index(
  { tenantId: 1, actorId: 1, method: 1, path: 1, key: 1 },
  { unique: true }
);
idempotencySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const IdempotencyRecordModel =
  (mongoose.models.IdempotencyRecord as mongoose.Model<IdempotencyRecordDoc>) ||
  mongoose.model<IdempotencyRecordDoc>('IdempotencyRecord', idempotencySchema);
