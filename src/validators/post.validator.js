import { z } from 'zod';
import { CATEGORIES, POST_STATUS } from '../utils/constants.js';
import { plainText, sanitizeRichHtml, stripHtml } from '../utils/sanitize.js';
import { objectId, paginationQuery } from './common.validator.js';

/**
 * Tags may arrive as an array (JSON body), a JSON string or a comma-separated
 * string (multipart/form-data). Normalised to unique lowercase strings.
 */
const tagsField = z.preprocess(
  (value) => {
    if (value === '') return [];
    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        /* not JSON — treat as comma separated */
      }
      return value.split(',');
    }
    return value;
  },
  z
    .array(z.string({ invalid_type_error: 'Tags must be text' }).transform(stripHtml))
    .transform((tags) => [...new Set(tags.map((t) => t.toLowerCase().replace(/^#/, '')).filter(Boolean))])
    .pipe(
      z
        .array(z.string().max(30, 'Each tag must be at most 30 characters'))
        .max(10, 'A post can have at most 10 tags'),
    ),
);

const booleanish = z.preprocess((v) => {
  if (v === 'true' || v === '1') return true;
  if (v === 'false' || v === '0' || v === '') return false;
  return v;
}, z.boolean());

const postFields = {
  title: plainText('Title', 5, 150),
  excerpt: z
    .string({ invalid_type_error: 'Excerpt must be text' })
    .transform(stripHtml)
    .pipe(z.string().max(300, 'Excerpt must be at most 300 characters')),
  content: z
    .string({ required_error: 'Content is required', invalid_type_error: 'Content must be text' })
    .transform(sanitizeRichHtml)
    .pipe(
      z
        .string()
        .max(50000, 'Content must be at most 50,000 characters')
        .refine((val) => stripHtml(val).length >= 50, 'Content must be at least 50 characters'),
    ),
  category: z.enum([...CATEGORIES], {
    errorMap: () => ({ message: 'Choose a valid category' }),
  }),
  tags: tagsField,
  status: z.enum([POST_STATUS.DRAFT, POST_STATUS.PUBLISHED], {
    errorMap: () => ({ message: 'Status must be draft or published' }),
  }),
};

export const createPostSchema = z.object({
  body: z.object({
    title: postFields.title,
    excerpt: postFields.excerpt.optional(),
    content: postFields.content,
    category: postFields.category,
    tags: postFields.tags.optional(),
    status: postFields.status.optional(),
  }),
});

export const updatePostSchema = z.object({
  body: z.object({
    title: postFields.title.optional(),
    excerpt: postFields.excerpt.optional(),
    content: postFields.content.optional(),
    category: postFields.category.optional(),
    tags: postFields.tags.optional(),
    status: postFields.status.optional(),
    removeCoverImage: booleanish.optional(),
  }),
});

export const listPostsSchema = z.object({
  query: z.object({
    ...paginationQuery(10, 50),
    q: z.string().trim().max(100, 'Search query is too long').optional(),
    category: z.enum([...CATEGORIES]).optional().catch(undefined),
    tag: z.string().trim().toLowerCase().max(30).optional(),
    author: objectId('author id').optional(),
    sort: z.enum(['latest', 'oldest', 'popular']).catch('latest').default('latest'),
  }),
});

export const myPostsSchema = z.object({
  query: z.object({
    ...paginationQuery(10, 50),
    status: z.enum(['all', POST_STATUS.DRAFT, POST_STATUS.PUBLISHED]).catch('all').default('all'),
    q: z.string().trim().max(100).optional(),
  }),
});

export const limitQuerySchema = z.object({
  query: z.object({
    limit: z.coerce.number().int().min(1).max(20).catch(5).default(5),
  }),
});

export const slugParamSchema = z.object({
  params: z.object({
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .max(120, 'Invalid slug')
      .regex(/^[a-z0-9-]+$/, 'Invalid slug'),
  }),
});
