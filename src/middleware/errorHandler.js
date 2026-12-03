import mongoose from 'mongoose';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { IMAGE_RULES } from '../utils/constants.js';

/** Converts known library errors into ApiErrors with sensible status codes. */
function normalizeError(err) {
  if (err instanceof ApiError) return err;

  if (err instanceof ZodError) {
    return ApiError.badRequest('Validation failed', {
      details: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    });
  }

  if (err instanceof mongoose.Error.ValidationError) {
    return ApiError.badRequest('Validation failed', {
      details: Object.values(err.errors).map((e) => ({ field: e.path, message: e.message })),
    });
  }

  if (err instanceof mongoose.Error.CastError) {
    return ApiError.badRequest(`Invalid value for "${err.path}"`);
  }

  if (err?.code === 11000) {
    const field = Object.keys(err.keyValue || err.keyPattern || {})[0] || 'field';
    const message =
      field === 'email' ? 'An account with this email already exists' : `Duplicate value for "${field}"`;
    return ApiError.conflict(message);
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const mb = IMAGE_RULES.MAX_SIZE_BYTES / (1024 * 1024);
      return new ApiError(413, `Image is too large. Maximum size is ${mb} MB`);
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return ApiError.badRequest(`Unexpected file field "${err.field}"`);
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      return ApiError.badRequest('Only one image can be uploaded at a time');
    }
    return ApiError.badRequest(err.message);
  }

  if (err?.name === 'TokenExpiredError') {
    return ApiError.unauthorized('Token expired', { code: 'TOKEN_EXPIRED' });
  }
  if (err?.name === 'JsonWebTokenError') {
    return ApiError.unauthorized('Invalid token', { code: 'TOKEN_INVALID' });
  }

  if (err?.type === 'entity.parse.failed') {
    return ApiError.badRequest('Malformed JSON in request body');
  }
  if (err?.type === 'entity.too.large') {
    return new ApiError(413, 'Request body is too large');
  }

  return null;
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const apiError = normalizeError(err);

  if (!apiError) {
    // Unexpected/programming error: log details, hide them from the client.
    console.error('💥 Unhandled error:', err);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      ...(env.isProduction ? {} : { stack: err?.stack }),
    });
  }

  if (apiError.statusCode >= 500) {
    console.error(`❗ ${apiError.statusCode} ${req.method} ${req.originalUrl}:`, apiError.message);
  }

  return res.status(apiError.statusCode).json({
    success: false,
    message: apiError.message,
    ...(apiError.code && { code: apiError.code }),
    ...(apiError.details && { errors: apiError.details }),
  });
}
