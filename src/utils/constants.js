export const ROLES = Object.freeze({
  USER: 'user',
  ADMIN: 'admin',
});

export const POST_STATUS = Object.freeze({
  DRAFT: 'draft',
  PUBLISHED: 'published',
});

export const CATEGORIES = Object.freeze([
  'Engineering',
  'Coding',
  'Design',
  'Productivity',
  'Lifestyle',
  'Travel',
  'Mindset',
  'Growth',
]);

export const IMAGE_RULES = Object.freeze({
  MAX_SIZE_BYTES: 5 * 1024 * 1024, // 5 MB
  ALLOWED_MIME_TYPES: ['image/jpeg', 'image/png', 'image/webp'],
  ALLOWED_FORMATS: ['jpg', 'jpeg', 'png', 'webp'],
});

export const REFRESH_COOKIE_NAME = 'refreshToken';
export const AUTH_COOKIE_PATH = '/api/v1/auth';
export const JWT_ISSUER = 'infozatech-api';
