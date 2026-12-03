import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';
import { IMAGE_RULES } from '../utils/constants.js';
import { detectImageType } from '../utils/fileSignature.js';

// Files are kept in memory and streamed straight to Cloudinary —
// nothing is written to the server's disk (Render has an ephemeral FS).
const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: IMAGE_RULES.MAX_SIZE_BYTES, files: 1 },
  fileFilter(req, file, cb) {
    if (!IMAGE_RULES.ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      return cb(ApiError.badRequest('Only JPEG, PNG and WebP images are allowed'));
    }
    return cb(null, true);
  },
});

/** Step 2: verify the actual bytes are a real JPEG/PNG/WebP image. */
function verifyImageContents(fieldName) {
  return (req, res, next) => {
    if (!req.file) {
      return next(ApiError.badRequest(`An image file is required in the "${fieldName}" field`));
    }

    const detectedType = detectImageType(req.file.buffer);
    if (!detectedType) {
      return next(ApiError.badRequest('File content is not a valid JPEG, PNG or WebP image'));
    }

    req.file.detectedMimeType = detectedType;
    return next();
  };
}

/**
 * Like uploadSingleImage but the file is optional (e.g. post cover image).
 * Works with both multipart/form-data and plain JSON requests.
 */
export function uploadOptionalImage(fieldName = 'image') {
  const verify = verifyImageContents(fieldName);
  return [multerUpload.single(fieldName), (req, res, next) => (req.file ? verify(req, res, next) : next())];
}

/**
 * Returns middleware that accepts exactly one image in `fieldName`,
 * enforces the 5 MB limit, MIME whitelist and magic-byte validation.
 */
export function uploadSingleImage(fieldName = 'image') {
  return [multerUpload.single(fieldName), verifyImageContents(fieldName)];
}
