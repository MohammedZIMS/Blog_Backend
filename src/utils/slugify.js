import crypto from 'node:crypto';

export function slugify(text = '') {
  return String(text)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // strip accents
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/**
 * Builds a slug that is unique within the given Mongoose model.
 * Tries the clean slug first, then appends a short random suffix.
 */
export async function generateUniqueSlug(Model, title, excludeId) {
  const base = slugify(title) || 'post';
  let candidate = base;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const filter = { slug: candidate };
    if (excludeId) filter._id = { $ne: excludeId };
    // eslint-disable-next-line no-await-in-loop
    const exists = await Model.exists(filter);
    if (!exists) return candidate;
    candidate = `${base}-${crypto.randomBytes(3).toString('hex')}`;
  }

  return `${base}-${Date.now().toString(36)}`;
}
