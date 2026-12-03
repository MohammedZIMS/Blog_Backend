import * as commentService from '../services/comment.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/** GET /api/v1/posts/:id/comments */
export const listComments = asyncHandler(async (req, res) => {
  const { comments, meta } = await commentService.listComments(req.params.id, req.validatedQuery);
  sendSuccess(res, { message: 'Comments', data: { comments }, meta });
});

/** POST /api/v1/posts/:id/comments */
export const createComment = asyncHandler(async (req, res) => {
  const comment = await commentService.createComment(req.user, req.params.id, req.body);
  sendSuccess(res, { statusCode: 201, message: 'Comment added', data: { comment } });
});

/** PUT /api/v1/comments/:id (comment author only) */
export const updateComment = asyncHandler(async (req, res) => {
  const comment = await commentService.updateComment(req.resource, req.body.content);
  sendSuccess(res, { message: 'Comment updated', data: { comment } });
});

/** DELETE /api/v1/comments/:id (comment author, post author or admin) */
export const deleteComment = asyncHandler(async (req, res) => {
  const result = await commentService.deleteComment(req.user, req.params.id);
  sendSuccess(res, { message: 'Comment deleted', data: result });
});
