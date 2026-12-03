import { Router } from 'express';
import * as users from '../controllers/user.controller.js';
import { authenticate, optionalAuth } from '../middleware/auth.js';
import { limitQuerySchema } from '../validators/post.validator.js';
import { uploadLimiter } from '../middleware/rateLimiter.js';
import { uploadSingleImage } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { updateProfileSchema, userIdParamSchema } from '../validators/user.validator.js';

const router = Router();

// "/me" routes must come before "/:id"
router.patch('/me', authenticate, validate(updateProfileSchema), users.updateMe);
router.patch('/me/avatar', authenticate, uploadLimiter, ...uploadSingleImage('avatar'), users.updateAvatar);
router.delete('/me/avatar', authenticate, users.removeAvatar);

router.get('/top-authors', optionalAuth, validate(limitQuerySchema), users.getTopAuthors);

router.get('/:id', validate(userIdParamSchema), users.getUserProfile);

export default router;
