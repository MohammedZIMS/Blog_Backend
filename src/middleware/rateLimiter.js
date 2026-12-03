import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const handler = (req, res, _next, options) =>
  res.status(options.statusCode).json({ success: false, message: options.message });

const base = {
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler,
  skip: () => env.isTest,
};

/** General limit for every API route. */
export const apiLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 300,
  message: 'Too many requests. Please try again later.',
});

/** Strict limit for login / register to slow down brute force attempts. */
export const authLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  message: 'Too many authentication attempts. Please try again in 15 minutes.',
});

/** Limits image uploads per client. */
export const uploadLimiter = rateLimit({
  ...base,
  windowMs: 60 * 60 * 1000,
  limit: 30,
  message: 'Upload limit reached. Please try again later.',
});
