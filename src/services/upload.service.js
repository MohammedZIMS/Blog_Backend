import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cloudinary from '../config/cloudinary.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { IMAGE_RULES, ROLES } from '../utils/constants.js';
import { detectImageType } from '../utils/fileSignature.js';

export const LOCAL_UPLOADS_DIR = fileURLToPath(new URL('../../uploads', import.meta.url));

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const EXT_TO_MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

/** Cloudinary folder that holds every image owned by a user. */
export function userFolder(userId, subFolder) {
  const base = `${env.CLOUDINARY_FOLDER}/users/${userId}`;
  return subFolder ? `${base}/${subFolder}` : base;
}

/** A user may only manage images inside their own folder (admins: any). */
export function canManageImage(user, publicId) {
  if (!user || typeof publicId !== 'string') return false;
  if (user.role === ROLES.ADMIN) return publicId.startsWith(`${env.CLOUDINARY_FOLDER}/`);
  return publicId.startsWith(`${userFolder(user._id)}/`);
}

function sanitizeRelativeSegments(relPath) {
  if (!relPath || typeof relPath !== 'string') return null;
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..') || normalized.includes('\0')) return null;
  return normalized;
}

/** Saves an image buffer to `backend/uploads/` as a local dev fallback. */
export async function saveLocalImage(buffer, { folder = env.CLOUDINARY_FOLDER } = {}) {
  const safeFolder = sanitizeRelativeSegments(folder) || env.CLOUDINARY_FOLDER;
  const detectedMime = detectImageType(buffer);
  const ext = MIME_TO_EXT[detectedMime] || 'png';
  const id = crypto.randomUUID().replace(/-/g, '');
  const publicId = `${safeFolder}/${id}`;
  const targetPath = path.resolve(LOCAL_UPLOADS_DIR, `${publicId}.${ext}`);

  if (!targetPath.startsWith(`${LOCAL_UPLOADS_DIR}${path.sep}`)) {
    throw ApiError.badRequest('Invalid upload folder');
  }

  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, buffer);

  return {
    url: `/api/v1/uploads/files/${publicId}.${ext}`,
    publicId,
    format: ext,
    bytes: buffer.length,
  };
}

/** Resolves a public relative path under `LOCAL_UPLOADS_DIR` safely. */
export async function resolveLocalFile(relativePath) {
  const clean = sanitizeRelativeSegments(relativePath);
  if (!clean) return null;

  const ext = path.extname(clean).slice(1).toLowerCase();
  const mimeType = EXT_TO_MIME[ext];
  if (!mimeType) return null;

  const filePath = path.resolve(LOCAL_UPLOADS_DIR, clean);
  if (!filePath.startsWith(`${LOCAL_UPLOADS_DIR}${path.sep}`)) return null;

  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return null;
    return { filePath, mimeType };
  } catch {
    return null;
  }
}

async function deleteLocalImage(publicId) {
  const clean = sanitizeRelativeSegments(publicId);
  if (!clean || !/^[\w\-/]+$/.test(clean)) return false;

  for (const ext of Object.keys(EXT_TO_MIME)) {
    const candidate = path.resolve(LOCAL_UPLOADS_DIR, `${clean}.${ext}`);
    if (!candidate.startsWith(`${LOCAL_UPLOADS_DIR}${path.sep}`)) continue;
    try {
      await fs.unlink(candidate);
      return true;
    } catch (err) {
      if (err?.code !== 'ENOENT') {
        console.error(`Local upload delete failed for "${candidate}":`, err?.message);
      }
    }
  }
  return false;
}

function logCloudinaryError(error) {
  const status = error?.http_code;
  const msg = error?.message || 'Unknown error';
  if (status === 403) {
    console.error(
      `Cloudinary upload failed (403 Forbidden): ${msg}. Check CLOUDINARY_API_KEY permissions ("create" action required) in Cloudinary Console.`,
    );
  } else {
    console.error('Cloudinary upload failed:', status ? `(${status}) ${msg}` : msg);
  }
}

/**
 * Streams an in-memory buffer to Cloudinary.
 * In development (`NODE_ENV === 'development'`), falls back to local disk
 * storage if Cloudinary rejects the upload (e.g. 403 key permissions or offline).
 * Cloudinary generates a unique public id for every upload.
 */
export function uploadImageBuffer(buffer, { folder, transformation, allowLocalFallback = env.NODE_ENV === 'development' } = {}) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
        unique_filename: true,
        use_filename: false,
        overwrite: false,
        allowed_formats: IMAGE_RULES.ALLOWED_FORMATS,
        transformation: transformation || [{ width: 2000, height: 2000, crop: 'limit', quality: 'auto' }],
      },
      async (error, result) => {
        if (!error && result) {
          return resolve({
            url: result.secure_url,
            publicId: result.public_id,
            width: result.width,
            height: result.height,
            format: result.format,
            bytes: result.bytes,
          });
        }

        logCloudinaryError(error);

        if (allowLocalFallback) {
          try {
            const localImage = await saveLocalImage(buffer, { folder });
            console.warn(`Using local upload fallback in development -> ${localImage.url}`);
            return resolve(localImage);
          } catch (localError) {
            console.error('Local upload fallback failed:', localError?.message);
          }
        }

        return reject(new ApiError(502, 'Image upload failed. Please try again.'));
      },
    );
    stream.end(buffer);
  });
}

/**
 * Deletes an image (from local dev fallback if present, otherwise Cloudinary).
 * Never throws: cleanup failures are logged so they don't break the main request.
 * @returns {Promise<boolean>} true if deletion was confirmed
 */
export async function deleteImage(publicId) {
  if (!publicId) return false;
  if (await deleteLocalImage(publicId)) return true;
  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    });
    return result?.result === 'ok';
  } catch (error) {
    console.error(`Cloudinary delete failed for "${publicId}":`, error?.message);
    return false;
  }
}

/**
 * Runs `operation` after an upload; if it throws (e.g. DB save fails),
 * the freshly uploaded image is deleted so no orphan files remain.
 */
export async function withUploadCleanup(uploadedImage, operation) {
  try {
    return await operation();
  } catch (error) {
    await deleteImage(uploadedImage?.publicId);
    throw error;
  }
}
