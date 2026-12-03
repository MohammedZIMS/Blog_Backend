import { ApiError } from '../utils/ApiError.js';

/**
 * Validates `req.body`, `req.params` and `req.query` against a Zod schema
 * shaped like `z.object({ body, params, query })`. Unknown keys are stripped
 * and parsed (sanitized) values replace the originals.
 */
export const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse({
    body: req.body ?? {},
    params: req.params ?? {},
    query: req.query ?? {},
  });

  if (!result.success) {
    return next(
      ApiError.badRequest('Validation failed', {
        details: result.error.issues.map((issue) => ({
          field: issue.path.slice(1).join('.') || issue.path.join('.'),
          message: issue.message,
        })),
      }),
    );
  }

  if (result.data.body) req.body = result.data.body;
  if (result.data.params) req.params = result.data.params;
  if (result.data.query) req.validatedQuery = result.data.query;
  return next();
};
