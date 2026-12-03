import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AUTH_COOKIE_PATH, JWT_ISSUER } from './constants.js';

const REFRESH_TTL_MS = env.JWT_REFRESH_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000;

export function signAccessToken(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
    issuer: JWT_ISSUER,
  });
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: JWT_ISSUER });
}

/**
 * Refresh tokens carry a `family` id so a whole rotation chain can be
 * revoked if an old (already used) token is ever replayed.
 */
export function signRefreshToken(userId, family) {
  return jwt.sign(
    { sub: userId.toString(), family, jti: crypto.randomUUID() },
    env.JWT_REFRESH_SECRET,
    { expiresIn: `${env.JWT_REFRESH_EXPIRES_IN_DAYS}d`, issuer: JWT_ISSUER },
  );
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, env.JWT_REFRESH_SECRET, { issuer: JWT_ISSUER });
}

/** Only a SHA-256 hash of each refresh token is stored in the database. */
export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function refreshTokenExpiryDate() {
  return new Date(Date.now() + REFRESH_TTL_MS);
}

export function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.isProduction,
    // Frontend (Vercel) and backend (Render) are on different sites in production.
    sameSite: env.isProduction ? 'none' : 'lax',
    path: AUTH_COOKIE_PATH,
    maxAge: REFRESH_TTL_MS,
  };
}

export function clearRefreshCookieOptions() {
  const { maxAge, ...rest } = refreshCookieOptions();
  return rest;
}
