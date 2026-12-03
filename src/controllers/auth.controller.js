import * as authService from '../services/auth.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { REFRESH_COOKIE_NAME } from '../utils/constants.js';
import { clearRefreshCookieOptions, refreshCookieOptions } from '../utils/tokens.js';

const requestMeta = (req) => ({ userAgent: req.get('user-agent'), ip: req.ip });

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, refreshCookieOptions());
}

/** POST /api/v1/auth/register */
export const register = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken } = await authService.registerUser(req.body, requestMeta(req));
  setRefreshCookie(res, refreshToken);
  sendSuccess(res, { statusCode: 201, message: 'Account created successfully', data: { user, accessToken } });
});

/** POST /api/v1/auth/login */
export const login = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken } = await authService.loginUser(req.body, requestMeta(req));
  setRefreshCookie(res, refreshToken);
  sendSuccess(res, { message: 'Logged in successfully', data: { user, accessToken } });
});

/** POST /api/v1/auth/refresh — reads the httpOnly cookie, rotates it */
export const refresh = asyncHandler(async (req, res) => {
  try {
    const { user, accessToken, refreshToken } = await authService.refreshSession(
      req.cookies?.[REFRESH_COOKIE_NAME],
      requestMeta(req),
    );
    setRefreshCookie(res, refreshToken);
    sendSuccess(res, { message: 'Token refreshed', data: { user, accessToken } });
  } catch (error) {
    res.clearCookie(REFRESH_COOKIE_NAME, clearRefreshCookieOptions());
    throw error;
  }
});

/** POST /api/v1/auth/logout */
export const logout = asyncHandler(async (req, res) => {
  await authService.logoutSession(req.cookies?.[REFRESH_COOKIE_NAME]);
  res.clearCookie(REFRESH_COOKIE_NAME, clearRefreshCookieOptions());
  sendSuccess(res, { message: 'Logged out successfully' });
});

/** POST /api/v1/auth/logout-all (protected) */
export const logoutAll = asyncHandler(async (req, res) => {
  await authService.logoutAllSessions(req.user._id);
  res.clearCookie(REFRESH_COOKIE_NAME, clearRefreshCookieOptions());
  sendSuccess(res, { message: 'Logged out from all devices' });
});

/** GET /api/v1/auth/me (protected) */
export const getMe = asyncHandler(async (req, res) => {
  sendSuccess(res, { message: 'Current user', data: { user: req.user } });
});
