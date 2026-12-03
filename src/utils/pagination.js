/** Builds skip/limit from an already-validated { page, limit }. */
export function toSkip({ page, limit }) {
  return (page - 1) * limit;
}

/** Standard pagination metadata returned in `meta`. */
export function buildMeta({ page, limit, total }) {
  const totalPages = Math.ceil(total / limit) || 0;
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}
