import { Schema } from 'mongoose';

/** Embedded image reference stored alongside users and posts. */
export const imageSchema = new Schema(
  {
    url: { type: String, default: '' },
    publicId: { type: String, default: '' },
  },
  { _id: false },
);
