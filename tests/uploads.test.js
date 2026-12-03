import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JPEG, PNG, WEBP } from './helpers/cloudinaryMock.js';
import { setupTestApp } from './helpers/testApp.js';

let t;
let A;
let B;
let admin;

const postFields = (req, o = {}) => {
  const f = {
    title: 'Post with a cover image',
    content: 'Cover image content that is comfortably longer than the fifty character minimum.',
    category: 'Design',
    status: 'published',
    ...o,
  };
  return Object.entries(f).reduce((r, [k, v]) => r.field(k, v), req);
};

/** Makes every Post save (incl. Model.create) fail until restored. */
function failPostSaves() {
  const proto = t.models.Post.prototype;
  const original = { save: proto.save, $save: proto.$save };
  const failing = async function failingSave() {
    throw new Error('Simulated database failure');
  };
  proto.save = failing;
  proto.$save = failing;
  return () => Object.assign(proto, original);
}

before(async () => {
  t = await setupTestApp();
  A = await t.createUser({ name: 'Uploader A' });
  B = await t.createUser({ name: 'Uploader B' });
  admin = await t.createUser({ name: 'Admin', role: 'admin' });
});
afterEach(() => t.cloudinaryMock.reset());
after(() => t.teardown());

describe('Image upload — success paths', () => {
  it('uploads PNG, JPEG and WebP into the user’s own folder', async () => {
    for (const [buf, name] of [[PNG, 'a.png'], [JPEG, 'a.jpg'], [WEBP, 'a.webp']]) {
      const res = await t.api().post('/api/v1/uploads/image?type=cover').set(A.auth).attach('image', buf, name);
      assert.equal(res.status, 201, `${name}: ${res.body.message}`);
      assert.match(res.body.data.image.url, /^https:\/\//);
      assert.ok(res.body.data.image.publicId.startsWith(`infozatech/users/${A.user._id}/covers/`));
    }
  });

  it('creates a post with a cover image', async () => {
    const res = await postFields(t.api().post('/api/v1/posts').set(A.auth)).attach('coverImage', PNG, 'cover.png');
    assert.equal(res.status, 201);
    assert.ok(res.body.data.post.coverImage.publicId.includes(`/users/${A.user._id}/covers/`));
  });

  it('replacing a cover deletes the old image only after a successful save', async () => {
    const created = await postFields(t.api().post('/api/v1/posts').set(A.auth), { title: 'Replace my cover' }).attach('coverImage', PNG, 'c.png');
    const oldId = created.body.data.post.coverImage.publicId;
    t.cloudinaryMock.reset();

    const res = await t.api().put(`/api/v1/posts/${created.body.data.post._id}`).set(A.auth).attach('coverImage', JPEG, 'new.jpg');
    assert.equal(res.status, 200);
    assert.notEqual(res.body.data.post.coverImage.publicId, oldId);
    assert.deepEqual(t.cloudinaryMock.state.destroyed, [oldId]);
  });

  it('removeCoverImage clears the cover and deletes it from Cloudinary', async () => {
    const created = await postFields(t.api().post('/api/v1/posts').set(A.auth), { title: 'Remove my cover' }).attach('coverImage', PNG, 'c.png');
    const oldId = created.body.data.post.coverImage.publicId;
    const res = await t.api().put(`/api/v1/posts/${created.body.data.post._id}`).set(A.auth).send({ removeCoverImage: true });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.post.coverImage.url, '');
    assert.ok(t.cloudinaryMock.state.destroyed.includes(oldId));
  });

  it('deleting a post deletes its cover image', async () => {
    const created = await postFields(t.api().post('/api/v1/posts').set(A.auth), { title: 'Delete me and my cover' }).attach('coverImage', PNG, 'c.png');
    const id = created.body.data.post.coverImage.publicId;
    await t.api().delete(`/api/v1/posts/${created.body.data.post._id}`).set(A.auth);
    assert.ok(t.cloudinaryMock.state.destroyed.includes(id));
  });

  it('updates and removes the avatar, deleting the previous one', async () => {
    const first = await t.api().patch('/api/v1/users/me/avatar').set(B.auth).attach('avatar', PNG, 'me.png');
    assert.equal(first.status, 200);
    const firstId = first.body.data.user.avatar.publicId;
    assert.ok(firstId.includes(`/users/${B.user._id}/avatars/`));

    const second = await t.api().patch('/api/v1/users/me/avatar').set(B.auth).attach('avatar', JPEG, 'me2.jpg');
    assert.equal(second.status, 200);
    assert.ok(t.cloudinaryMock.state.destroyed.includes(firstId));

    const removed = await t.api().delete('/api/v1/users/me/avatar').set(B.auth);
    assert.equal(removed.status, 200);
    assert.equal((await t.api().delete('/api/v1/users/me/avatar').set(B.auth)).status, 404);
  });
});

describe('Image upload — failure handling', () => {
  it('requires authentication', async () => {
    const res = await t.api().post('/api/v1/uploads/image').attach('image', PNG, 'a.png');
    assert.equal(res.status, 401);
    assert.equal(t.cloudinaryMock.state.uploads.length, 0);
  });

  it('requires a file', async () => {
    const res = await t.api().post('/api/v1/uploads/image').set(A.auth);
    assert.equal(res.status, 400);
  });

  it('rejects disallowed MIME types (e.g. GIF, PDF)', async () => {
    const gif = await t.api().post('/api/v1/uploads/image').set(A.auth).attach('image', Buffer.from('GIF89a....'), { filename: 'a.gif', contentType: 'image/gif' });
    assert.equal(gif.status, 400);
    const pdf = await t.api().post('/api/v1/uploads/image').set(A.auth).attach('image', Buffer.from('%PDF-1.4'), { filename: 'a.pdf', contentType: 'application/pdf' });
    assert.equal(pdf.status, 400);
    assert.equal(t.cloudinaryMock.state.uploads.length, 0);
  });

  it('rejects spoofed files (image MIME type but non-image bytes)', async () => {
    const res = await t
      .api()
      .post('/api/v1/uploads/image')
      .set(A.auth)
      .attach('image', Buffer.from('<?php echo "pwned"; ?>'), { filename: 'evil.png', contentType: 'image/png' });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /not a valid/i);
    assert.equal(t.cloudinaryMock.state.uploads.length, 0);
  });

  it('rejects files over 5 MB with 413', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024 + 10)]);
    const res = await t.api().post('/api/v1/uploads/image').set(A.auth).attach('image', big, 'big.png');
    assert.equal(res.status, 413);
    assert.equal(t.cloudinaryMock.state.uploads.length, 0);
  });

  it('rejects an unexpected field name', async () => {
    const res = await t.api().post('/api/v1/uploads/image').set(A.auth).attach('photo', PNG, 'a.png');
    assert.equal(res.status, 400);
  });

  it('returns 502 when Cloudinary fails, and does not create the post', async () => {
    t.cloudinaryMock.failNextUpload();
    const before = await t.models.Post.countDocuments();
    const res = await postFields(t.api().post('/api/v1/posts').set(A.auth), { title: 'Cloudinary is down today' }).attach('coverImage', PNG, 'c.png');
    assert.equal(res.status, 502);
    assert.match(res.body.message, /upload failed/i);
    assert.equal(await t.models.Post.countDocuments(), before);
  });

  it('returns 502 on a direct upload when Cloudinary fails', async () => {
    t.cloudinaryMock.failNextUpload();
    const res = await t.api().post('/api/v1/uploads/image').set(A.auth).attach('image', PNG, 'a.png');
    assert.equal(res.status, 502);
  });

  it('validates post fields before uploading (no orphan image on invalid input)', async () => {
    const res = await postFields(t.api().post('/api/v1/posts').set(A.auth), { title: 'x' }).attach('coverImage', PNG, 'c.png');
    assert.equal(res.status, 400);
    assert.equal(t.cloudinaryMock.state.uploads.length, 0);
  });

  it('deletes the new upload when the database save fails', async () => {
    const restore = failPostSaves();
    try {
      const res = await postFields(t.api().post('/api/v1/posts').set(A.auth), { title: 'Database will fail now' }).attach('coverImage', PNG, 'c.png');
      assert.equal(res.status, 500);
    } finally {
      restore();
    }
    assert.equal(t.cloudinaryMock.state.uploads.length, 1);
    assert.deepEqual(t.cloudinaryMock.state.destroyed, [t.cloudinaryMock.state.uploads[0].publicId]);
  });

  it('keeps the old cover when replacing fails at the database step', async () => {
    const created = await postFields(t.api().post('/api/v1/posts').set(A.auth), { title: 'Keep the old cover' }).attach('coverImage', PNG, 'c.png');
    const post = created.body.data.post;
    t.cloudinaryMock.reset();

    const restore = failPostSaves();
    try {
      const res = await t.api().put(`/api/v1/posts/${post._id}`).set(A.auth).attach('coverImage', JPEG, 'n.jpg');
      assert.equal(res.status, 500);
    } finally {
      restore();
    }
    const newId = t.cloudinaryMock.state.uploads[0].publicId;
    assert.deepEqual(t.cloudinaryMock.state.destroyed, [newId], 'only the new upload is cleaned up');
    const db = await t.models.Post.findById(post._id).lean();
    assert.equal(db.coverImage.publicId, post.coverImage.publicId);
  });

  it('does not let another user upload a cover to someone else’s post', async () => {
    const res = await t.api().put(`/api/v1/posts/${(await t.createPost(A.auth, { title: 'Owned by A only' }))._id}`).set(B.auth).attach('coverImage', PNG, 'x.png');
    assert.equal(res.status, 403);
    assert.equal(t.cloudinaryMock.state.uploads.length, 0, 'ownership is checked before uploading');
  });

  it('only lets users delete images in their own folder (admins can delete any)', async () => {
    const up = await t.api().post('/api/v1/uploads/image').set(A.auth).attach('image', PNG, 'a.png');
    const { publicId } = up.body.data.image;
    assert.equal((await t.api().delete('/api/v1/uploads/image').set(B.auth).send({ publicId })).status, 403);
    assert.equal((await t.api().delete('/api/v1/uploads/image').set(A.auth).send({ publicId: '../../etc' })).status, 400);
    assert.equal((await t.api().delete('/api/v1/uploads/image').set(admin.auth).send({ publicId })).status, 200);
    assert.equal((await t.api().delete('/api/v1/uploads/image').set(A.auth).send({ publicId })).status, 404);
  });

  it('saves, serves and deletes local fallback images when enabled after Cloudinary failure', async () => {
    const { uploadImageBuffer, deleteImage } = await import('../src/services/upload.service.js');
    t.cloudinaryMock.failNextUpload();

    const uploaded = await uploadImageBuffer(PNG, {
      folder: `infozatech/users/${A.user._id}/covers`,
      allowLocalFallback: true,
    });

    try {
      assert.match(uploaded.url, /^\/api\/v1\/uploads\/files\/infozatech\/users\//);
      assert.ok(uploaded.publicId.startsWith(`infozatech/users/${A.user._id}/covers/`));

      const fetched = await t.api().get(uploaded.url);
      assert.equal(fetched.status, 200);
      assert.equal(fetched.headers['content-type'], 'image/png');
      assert.equal(fetched.headers['cross-origin-resource-policy'], 'cross-origin');

      const traversal = await t.api().get('/api/v1/uploads/files/../../package.json');
      assert.equal(traversal.status, 404);
    } finally {
      const deleted = await deleteImage(uploaded.publicId);
      assert.equal(deleted, true);
    }

    const afterDelete = await t.api().get(uploaded.url);
    assert.equal(afterDelete.status, 404);
  });
});
