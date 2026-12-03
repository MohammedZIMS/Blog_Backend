import { Router } from 'express';
import * as comments from '../controllers/comment.controller.js';
import { authenticate } from '../middleware/auth.js';
import { checkOwnership } from '../middleware/ownership.js';
import { validate } from '../middleware/validate.js';
import { Comment } from '../models/Comment.js';
import { idParamSchema } from '../validators/common.validator.js';
import { updateCommentSchema } from '../validators/comment.validator.js';

const router = Router();

// Editing is limited to the comment's author (admins cannot rewrite others' words).
router.put(
  '/:id',
  authenticate,
  validate(updateCommentSchema),
  checkOwnership(Comment, { resourceName: 'Comment', allowAdmin: false }),
  comments.updateComment,
);

// Deletion: comment author, post author or admin (checked in the service).
router.delete('/:id', authenticate, validate(idParamSchema), comments.deleteComment);

export default router;
