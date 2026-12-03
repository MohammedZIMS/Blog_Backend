import { z } from 'zod';
import { sanitizeMultiline } from '../utils/sanitize.js';
import { objectId, paginationQuery } from './common.validator.js';

const content = z
  .string({ required_error: 'Comment is required', invalid_type_error: 'Comment must be text' })
  .transform(sanitizeMultiline)
  .pipe(z.string().min(1, 'Comment cannot be empty').max(1000, 'Comment must be at most 1000 characters'));

export const listCommentsSchema = z.object({
  params: z.object({ id: objectId('post id') }),
  query: z.object({ ...paginationQuery(10, 50) }),
});

export const createCommentSchema = z.object({
  params: z.object({ id: objectId('post id') }),
  body: z.object({
    content,
    parentComment: objectId('parent comment id').nullable().optional(),
  }),
});

export const updateCommentSchema = z.object({
  params: z.object({ id: objectId('comment id') }),
  body: z.object({ content }),
});
