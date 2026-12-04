import mongoose, { Schema } from 'mongoose';
import type { Category } from '../../src/types/reloop.ts';

const categorySchema = new Schema<Category>(
  {
    id: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    slug: { type: String, required: true },
    isActive: { type: Boolean, required: true, default: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

categorySchema.index({ tenantId: 1, id: 1 }, { unique: true });
categorySchema.index({ tenantId: 1, slug: 1 }, { unique: true });

export const CategoryModel =
  (mongoose.models.Category as mongoose.Model<Category>) ||
  mongoose.model<Category>('Category', categorySchema);
