import { z } from 'zod';
import { plainText } from '../utils/sanitize.js';

const email = z
  .string({ required_error: 'Email is required', invalid_type_error: 'Email must be text' })
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long')
  .email('Enter a valid email address');

// bcrypt only uses the first 72 bytes, so cap the length there.
const newPassword = z
  .string({ required_error: 'Password is required', invalid_type_error: 'Password must be text' })
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter')
  .regex(/\d/, 'Password must contain at least one number');

export const registerSchema = z.object({
  body: z.object({
    name: plainText('Name', 2, 50),
    email,
    password: newPassword,
  }),
});

export const loginSchema = z.object({
  body: z.object({
    email,
    password: z
      .string({ required_error: 'Password is required', invalid_type_error: 'Password must be text' })
      .min(1, 'Password is required')
      .max(72, 'Password must be at most 72 characters'),
  }),
});
