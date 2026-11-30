import mongoose, { Schema, Document } from 'mongoose';

export interface DeletedProductDocument extends Document {
  identifier: string;
  deletedAt: Date;
}

const DeletedProductSchema = new Schema(
  {
    identifier: { type: String, required: true, unique: true, index: true },
    deletedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const DeletedProductModel =
  mongoose.models.DeletedProduct ||
  mongoose.model<DeletedProductDocument>('DeletedProduct', DeletedProductSchema);
