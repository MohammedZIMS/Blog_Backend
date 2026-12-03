import { User } from '../models/User.js';
import * as postService from '../services/post.service.js';
import {
  deleteImage,
  uploadImageBuffer,
  userFolder,
  withUploadCleanup,
} from '../services/upload.service.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/** GET /api/v1/users/:id — public profile with published-post stats */
export const getUserProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('name avatar bio role createdAt').lean();
  if (!user) throw ApiError.notFound('User not found');

  const stats = await postService.getPublicAuthorStats(user._id);
  sendSuccess(res, { message: 'User profile', data: { user: { ...user, stats } } });
});

/** GET /api/v1/users/top-authors — "who to follow" suggestions */
export const getTopAuthors = asyncHandler(async (req, res) => {
  const authors = await postService.getTopAuthors(req.validatedQuery.limit, req.user?._id);
  sendSuccess(res, { message: 'Top authors', data: { authors } });
});

/** PATCH /api/v1/users/me — update name / bio */
export const updateMe = asyncHandler(async (req, res) => {
  const { name, bio } = req.body;
  if (name !== undefined) req.user.name = name;
  if (bio !== undefined) req.user.bio = bio;
  await req.user.save();
  sendSuccess(res, { message: 'Profile updated', data: { user: req.user } });
});

/**
 * PATCH /api/v1/users/me/avatar — multipart field "avatar"
 * Image replacement flow:
 *   1. upload new image
 *   2. save new URL/publicId (if this fails → delete the new upload)
 *   3. delete the previous image
 */
export const updateAvatar = asyncHandler(async (req, res) => {
  const user = req.user;
  const previousPublicId = user.avatar?.publicId;

  const uploaded = await uploadImageBuffer(req.file.buffer, {
    folder: userFolder(user._id, 'avatars'),
    transformation: [{ width: 400, height: 400, crop: 'fill', gravity: 'face', quality: 'auto' }],
  });

  await withUploadCleanup(uploaded, async () => {
    user.avatar = { url: uploaded.url, publicId: uploaded.publicId };
    await user.save();
  });

  if (previousPublicId && previousPublicId !== uploaded.publicId) {
    await deleteImage(previousPublicId);
  }

  sendSuccess(res, { message: 'Avatar updated', data: { user } });
});

/** DELETE /api/v1/users/me/avatar */
export const removeAvatar = asyncHandler(async (req, res) => {
  const user = req.user;
  const previousPublicId = user.avatar?.publicId;
  if (!previousPublicId) throw ApiError.notFound('You do not have an avatar to remove');

  user.avatar = { url: '', publicId: '' };
  await user.save();
  await deleteImage(previousPublicId);

  sendSuccess(res, { message: 'Avatar removed', data: { user } });
});
