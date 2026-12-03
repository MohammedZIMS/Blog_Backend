import mongoose from 'mongoose';
import { z } from 'zod';

export const objectId = (label = 'id') =>
  z
    .string({ required_error: `${label} is required`, invalid_type_error: `${label} must be text` })
    .refine((v) => mongoose.isValidObjectId(v), `Invalid ${label}`);

export const idParamSchema = z.object({
  params: z.object({ id: objectId('id') }),
});

/** `?page=&limit=` with safe defaults and an upper bound. */
export const paginationQuery = (defaultLimit = 10, maxLimit = 50) => ({
  page: z.coerce.number().int().min(1).max(10000).catch(1).default(1),
  limit: z.coerce.number().int().min(1).max(maxLimit).catch(defaultLimit).default(defaultLimit),
});
