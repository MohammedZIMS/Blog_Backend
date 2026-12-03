import { ApiError } from '../utils/ApiError.js';
import * as postService from '../services/post.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/** GET /api/v1/posts — public feed, search & filters */
export const listPosts = asyncHandler(async (req, res) => {
  const { posts, meta } = await postService.listPublishedPosts(req.validatedQuery);
  sendSuccess(res, { message: 'Posts', data: { posts }, meta });
});

/** GET /api/v1/posts/trending */
export const trendingPosts = asyncHandler(async (req, res) => {
  const posts = await postService.getTrendingPosts(req.validatedQuery.limit);
  sendSuccess(res, { message: 'Trending posts', data: { posts } });
});

/** GET /api/v1/posts/tags — popular tags (recommended topics) */
export const popularTags = asyncHandler(async (req, res) => {
  const tags = await postService.getPopularTags(req.validatedQuery.limit);
  sendSuccess(res, { message: 'Popular tags', data: { tags } });
});

/** GET /api/v1/posts/my-posts */
export const myPosts = asyncHandler(async (req, res) => {
  const { posts, meta } = await postService.listMyPosts(req.user, req.validatedQuery);
  sendSuccess(res, { message: 'Your posts', data: { posts }, meta });
});

/** GET /api/v1/posts/my-stats */
export const myStats = asyncHandler(async (req, res) => {
  const stats = await postService.getAuthorStats(req.user._id);
  sendSuccess(res, { message: 'Your stats', data: { stats } });
});

/** GET /api/v1/posts/:slug */
export const getPost = asyncHandler(async (req, res) => {
  const post = await postService.getPostBySlug(req.params.slug, req.user);
  sendSuccess(res, { message: 'Post', data: { post } });
});

/** GET /api/v1/posts/:id/edit — full post for the editor (owner/admin) */
export const getPostForEdit = asyncHandler(async (req, res) => {
  await req.resource.populate('author', postService.AUTHOR_FIELDS);
  sendSuccess(res, { message: 'Post', data: { post: req.resource } });
});

/** POST /api/v1/posts — JSON or multipart (optional "coverImage" file) */
export const createPost = asyncHandler(async (req, res) => {
  const post = await postService.createPost(req.user, req.body, req.file);
  sendSuccess(res, {
    statusCode: 201,
    message: post.status === 'published' ? 'Post published' : 'Draft saved',
    data: { post },
  });
});

/** PUT /api/v1/posts/:id (owner/admin) */
export const updatePost = asyncHandler(async (req, res) => {
  const hasChanges = Object.values(req.body || {}).some((v) => v !== undefined);
  if (!hasChanges && !req.file) throw ApiError.badRequest('Nothing to update');
  const post = await postService.updatePost(req.resource, req.body, req.file, req.user);
  sendSuccess(res, { message: 'Post updated', data: { post } });
});

/** DELETE /api/v1/posts/:id (owner/admin) */
export const deletePost = asyncHandler(async (req, res) => {
  await postService.deletePost(req.resource);
  sendSuccess(res, { message: 'Post deleted' });
});
