import {
  canManageImage,
  deleteImage,
  resolveLocalFile,
  uploadImageBuffer,
  userFolder,
} from '../services/upload.service.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * POST /api/v1/uploads/image?type=cover|general
 * multipart/form-data, field: "image"
 * Returns { url, publicId } to be stored on a post (Phase 5).
 */
export const uploadImage = asyncHandler(async (req, res) => {
  const type = req.validatedQuery?.type || 'general';
  const subFolder = type === 'cover' ? 'covers' : 'general';

  const transformation =
    type === 'cover'
      ? [{ width: 1600, height: 900, crop: 'limit', quality: 'auto' }]
      : undefined;

  const image = await uploadImageBuffer(req.file.buffer, {
    folder: userFolder(req.user._id, subFolder),
    transformation,
  });

  sendSuccess(res, { statusCode: 201, message: 'Image uploaded successfully', data: { image } });
});

/**
 * DELETE /api/v1/uploads/image
 * body: { publicId }
 * Users can only delete images inside their own folder; admins can delete any.
 */
export const removeImage = asyncHandler(async (req, res) => {
  const { publicId } = req.body;

  if (!canManageImage(req.user, publicId)) {
    throw ApiError.forbidden('You can only delete your own images');
  }

  const deleted = await deleteImage(publicId);
  if (!deleted) throw ApiError.notFound('Image not found or already deleted');

  sendSuccess(res, { message: 'Image deleted successfully' });
});

/**
 * GET /api/v1/uploads/files/*
 * Serves images saved by the local development fallback.
 */
export const serveLocalImage = asyncHandler(async (req, res) => {
  const resolved = await resolveLocalFile(req.params[0]);
  if (!resolved) throw ApiError.notFound('Image not found');

  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Content-Type', resolved.mimeType);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(resolved.filePath);
});
