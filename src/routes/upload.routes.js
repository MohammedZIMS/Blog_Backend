import { Router } from 'express';
import * as uploads from '../controllers/upload.controller.js';
import { authenticate } from '../middleware/auth.js';
import { uploadLimiter } from '../middleware/rateLimiter.js';
import { uploadSingleImage } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { deleteImageSchema, uploadImageSchema } from '../validators/upload.validator.js';

const router = Router();

router.post(
  '/image',
  authenticate,
  uploadLimiter,
  validate(uploadImageSchema),
  ...uploadSingleImage('image'),
  uploads.uploadImage,
);

router.get('/files/*', uploads.serveLocalImage);

router.delete('/image', authenticate, validate(deleteImageSchema), uploads.removeImage);

export default router;
