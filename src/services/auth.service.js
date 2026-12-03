import crypto from 'node:crypto';
import { RefreshToken } from '../models/RefreshToken.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import {
  hashToken,
  refreshTokenExpiryDate,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/tokens.js';

/** Issues an access token and a new refresh token (stored hashed). */
async function issueTokens(user, { family = crypto.randomUUID(), meta = {} } = {}) {
  const refreshToken = signRefreshToken(user._id, family);

  await RefreshToken.create({
    user: user._id,
    tokenHash: hashToken(refreshToken),
    family,
    expiresAt: refreshTokenExpiryDate(),
    userAgent: meta.userAgent?.slice(0, 300),
    ip: meta.ip?.slice(0, 64),
  });

  return { accessToken: signAccessToken(user), refreshToken };
}

export async function registerUser({ name, email, password }, meta) {
  const exists = await User.exists({ email });
  if (exists) throw ApiError.conflict('An account with this email already exists');

  const user = await User.create({ name, email, password });
  const tokens = await issueTokens(user, { meta });
  return { user, ...tokens };
}

export async function loginUser({ email, password }, meta) {
  const user = await User.findOne({ email }).select('+password');

  // Same message for unknown email and wrong password (no user enumeration).
  if (!user || !(await user.comparePassword(password))) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  const tokens = await issueTokens(user, { meta });
  return { user, ...tokens };
}

/**
 * Refresh token rotation:
 *  - every refresh revokes the presented token and issues a new one
 *  - presenting an already-revoked token = theft/reuse → revoke the whole family
 */
export async function refreshSession(presentedToken, meta) {
  if (!presentedToken) throw ApiError.unauthorized('Refresh token missing', { code: 'REFRESH_MISSING' });

  try {
    verifyRefreshToken(presentedToken);
  } catch {
    throw ApiError.unauthorized('Invalid or expired refresh token', { code: 'REFRESH_INVALID' });
  }

  const stored = await RefreshToken.findOne({ tokenHash: hashToken(presentedToken) });
  if (!stored || stored.expiresAt < new Date()) {
    throw ApiError.unauthorized('Invalid or expired refresh token', { code: 'REFRESH_INVALID' });
  }

  if (stored.revokedAt) {
    await RefreshToken.updateMany(
      { family: stored.family, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    throw ApiError.unauthorized('Session is no longer valid. Please log in again.', {
      code: 'REFRESH_REUSED',
    });
  }

  const user = await User.findById(stored.user);
  if (!user) throw ApiError.unauthorized('User no longer exists', { code: 'REFRESH_INVALID' });

  const tokens = await issueTokens(user, { family: stored.family, meta });

  stored.revokedAt = new Date();
  stored.replacedByHash = hashToken(tokens.refreshToken);
  await stored.save();

  return { user, ...tokens };
}

/** Revokes the refresh token for the current session. */
export async function logoutSession(presentedToken) {
  if (!presentedToken) return;
  await RefreshToken.updateOne(
    { tokenHash: hashToken(presentedToken), revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
}

/** Revokes every active session of a user (logout from all devices). */
export async function logoutAllSessions(userId) {
  await RefreshToken.updateMany({ user: userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}
