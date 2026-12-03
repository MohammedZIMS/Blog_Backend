import mongoose from 'mongoose';
import { z } from 'zod';
import { stripHtml, plainText } from '../utils/sanitize.js';

export const updateProfileSchema = z.object({
  body: z
    .object({
      name: plainText('Name', 2, 50).optional(),
      bio: z
        .string({ invalid_type_error: 'Bio must be text' })
        .transform(stripHtml)
        .pipe(z.string().max(280, 'Bio must be at most 280 characters'))
        .optional(),
    })
    .refine((data) => data.name !== undefined || data.bio !== undefined, {
      message: 'Provide at least one field to update (name or bio)',
    }),
});

export const userIdParamSchema = z.object({
  params: z.object({
    id: z.string().refine((id) => mongoose.isValidObjectId(id), 'Invalid user id'),
  }),
});
