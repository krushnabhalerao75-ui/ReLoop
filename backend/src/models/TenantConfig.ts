import mongoose, { Schema } from 'mongoose';

export interface TenantConfigDoc {
  id: string;
  name: string;
  shortName: string;
  campusZones: string[];
  adminCredentialHash: string | null;
}

const tenantConfigSchema = new Schema<TenantConfigDoc>(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    shortName: { type: String, required: true },
    campusZones: { type: [String], required: true, default: [] },
    adminCredentialHash: { type: String, default: null },
  },
  { versionKey: false }
);

export const TenantConfigModel =
  (mongoose.models.TenantConfig as mongoose.Model<TenantConfigDoc>) ||
  mongoose.model<TenantConfigDoc>('TenantConfig', tenantConfigSchema);
