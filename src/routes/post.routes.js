import { Router } from 'express';
import * as comments from '../controllers/comment.controller.js';
import * as posts from '../controllers/post.controller.js';
import { authenticate, optionalAuth } from '../middleware/auth.js';
import { checkOwnership } from '../middleware/ownership.js';
import { uploadLimiter } from '../middleware/rateLimiter.js';
import { uploadOptionalImage } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { Post } from '../models/Post.js';
import { createCommentSchema, listCommentsSchema } from '../validators/comment.validator.js';
import { idParamSchema } from '../validators/common.validator.js';
import {
  createPostSchema,
  limitQuerySchema,
  listPostsSchema,
  myPostsSchema,
  slugParamSchema,
  updatePostSchema,
} from '../validators/post.validator.js';

const router = Router();
const ownPost = checkOwnership(Post, { resourceName: 'Post' });

// Static paths first so they are not captured by "/:slug".
router.get('/', validate(listPostsSchema), posts.listPosts);
router.get('/trending', validate(limitQuerySchema), posts.trendingPosts);
router.get('/tags', validate(limitQuerySchema), posts.popularTags);
router.get('/my-posts', authenticate, validate(myPostsSchema), posts.myPosts);
router.get('/my-stats', authenticate, posts.myStats);

// Create / update accept JSON or multipart/form-data with an optional "coverImage".
// Multer runs before validation so multipart text fields are available to Zod.
router.post('/', authenticate, uploadLimiter, ...uploadOptionalImage('coverImage'), validate(createPostSchema), posts.createPost);
router.get('/:id/edit', authenticate, validate(idParamSchema), ownPost, posts.getPostForEdit);
router.put('/:id', authenticate, validate(idParamSchema), ownPost, ...uploadOptionalImage('coverImage'), validate(updatePostSchema), posts.updatePost);
router.delete('/:id', authenticate, validate(idParamSchema), ownPost, posts.deletePost);

// Comments on a post
router.get('/:id/comments', validate(listCommentsSchema), comments.listComments);
router.post('/:id/comments', authenticate, validate(createCommentSchema), comments.createComment);

router.get('/:slug', optionalAuth, validate(slugParamSchema), posts.getPost);

export default router;
