import mongoose, { Schema } from 'mongoose';

export interface FavoriteDoc {
  id: string;
  tenantId: string;
  userId: string;
  listingId: string;
  createdAt: string;
}

const favoriteSchema = new Schema<FavoriteDoc>(
  {
    id: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    userId: { type: String, required: true },
    listingId: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

favoriteSchema.index({ tenantId: 1, id: 1 }, { unique: true });
favoriteSchema.index({ tenantId: 1, userId: 1, listingId: 1 }, { unique: true });

export const FavoriteModel =
  (mongoose.models.Favorite as mongoose.Model<FavoriteDoc>) ||
  mongoose.model<FavoriteDoc>('Favorite', favoriteSchema);
