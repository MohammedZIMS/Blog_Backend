/**
 * Replaces the Cloudinary uploader with an in-process fake so tests never
 * hit the network. Supports forcing failures to test error handling.
 */
/** Bytes that make the fake Cloudinary reject an upload (used by browser tests). */
export const FAIL_MARKER = Buffer.from('FAIL_UPLOAD');

export function installCloudinaryMock(cloudinary) {
  const state = {
    uploads: [], // { folder, publicId }
    destroyed: [], // publicIds
    failNextUpload: false,
    existing: new Set(),
    counter: 0,
  };

  cloudinary.uploader.upload_stream = (options, callback) => ({
    end(buffer) {
      setImmediate(() => {
        // E2E hook: files that end with the FAIL_UPLOAD marker simulate an outage.
        if (state.failNextUpload || buffer.includes(FAIL_MARKER)) {
          state.failNextUpload = false;
          callback(new Error('Simulated Cloudinary outage'));
          return;
        }
        state.counter += 1;
        const publicId = `${options.folder}/mock_${state.counter}`;
        state.uploads.push({ folder: options.folder, publicId, bytes: buffer.length });
        state.existing.add(publicId);
        callback(null, {
          secure_url: `https://res.cloudinary.com/test-cloud/image/upload/v1/${publicId}.png`,
          public_id: publicId,
          width: 1,
          height: 1,
          format: 'png',
          bytes: buffer.length,
        });
      });
    },
  });

  cloudinary.uploader.destroy = async (publicId) => {
    state.destroyed.push(publicId);
    const found = state.existing.delete(publicId);
    return { result: found ? 'ok' : 'not found' };
  };

  return {
    state,
    failNextUpload() {
      state.failNextUpload = true;
    },
    reset() {
      state.uploads.length = 0;
      state.destroyed.length = 0;
      state.failNextUpload = false;
    },
  };
}

// ─── Sample image buffers (valid magic bytes) ─────────────
// 1×1 transparent PNG
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
export const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 0)]);
export const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(40)]);
