import { z } from 'zod';

export const uploadImageSchema = z.object({
  query: z.object({
    type: z.enum(['cover', 'general']).default('general'),
  }),
});

export const deleteImageSchema = z.object({
  body: z.object({
    publicId: z
      .string({ required_error: 'publicId is required', invalid_type_error: 'publicId must be text' })
      .trim()
      .min(1, 'publicId is required')
      .max(255, 'publicId is too long')
      .regex(/^[\w\-/]+$/, 'publicId contains invalid characters'),
  }),
});
