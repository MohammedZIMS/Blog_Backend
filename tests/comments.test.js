import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { setupTestApp } from './helpers/testApp.js';

let t;
let A; // commenter
let B; // post author
let C; // unrelated user
let admin;
let post;
let draft;
let otherPost;

before(async () => {
  t = await setupTestApp();
  A = await t.createUser({ name: 'Commenter A' });
  B = await t.createUser({ name: 'Post Author B' });
  C = await t.createUser({ name: 'Stranger C' });
  admin = await t.createUser({ name: 'Admin', role: 'admin' });
  post = await t.createPost(B.auth, { title: 'Post with comments' });
  draft = await t.createPost(B.auth, { title: 'Unpublished draft post', status: 'draft' });
  otherPost = await t.createPost(A.auth, { title: 'Another published post' });
});
after(() => t.teardown());

describe('Comments', () => {
  const s = {};
  const url = () => `/api/v1/posts/${post._id}/comments`;

  it('requires authentication to comment', async () => {
    assert.equal((await t.api().post(url()).send({ content: 'hi' })).status, 401);
  });

  it('rejects empty and over-long comments', async () => {
    assert.equal((await t.api().post(url()).set(A.auth).send({ content: '   ' })).status, 400);
    assert.equal((await t.api().post(url()).set(A.auth).send({ content: 'x'.repeat(2001) })).status, 400);
  });

  it('does not allow comments on drafts', async () => {
    const res = await t.api().post(`/api/v1/posts/${draft._id}/comments`).set(A.auth).send({ content: 'hi' });
    assert.equal(res.status, 404);
  });

  it('creates a sanitized comment with populated author', async () => {
    const res = await t.api().post(url()).set(A.auth).send({ content: 'Great post <b>!</b>' });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.comment.content, 'Great post !');
    assert.equal(res.body.data.comment.author.name, 'Commenter A');
    s.c1 = res.body.data.comment;
  });

  it('creates replies and flattens reply-to-reply onto the root', async () => {
    const reply = await t.api().post(url()).set(B.auth).send({ content: 'Thanks!', parentComment: s.c1._id });
    assert.equal(reply.status, 201);
    assert.equal(reply.body.data.comment.parentComment, s.c1._id);
    s.reply = reply.body.data.comment;

    const nested = await t.api().post(url()).set(A.auth).send({ content: 'Nested', parentComment: s.reply._id });
    assert.equal(nested.body.data.comment.parentComment, s.c1._id);
  });

  it('rejects a parent comment that belongs to another post', async () => {
    const res = await t
      .api()
      .post(`/api/v1/posts/${otherPost._id}/comments`)
      .set(A.auth)
      .send({ content: 'x', parentComment: s.c1._id });
    assert.equal(res.status, 400);
  });

  it('lists root comments paginated with nested replies and totals', async () => {
    for (let i = 0; i < 3; i += 1) {
      await t.api().post(url()).set(admin.auth).send({ content: `Comment ${i}` });
    }
    const p1 = await t.api().get(`${url()}?limit=2`);
    assert.equal(p1.status, 200);
    assert.equal(p1.body.data.comments.length, 2);
    assert.equal(p1.body.meta.total, 4, 'four root comments');
    assert.equal(p1.body.meta.totalComments, 6, 'roots + replies');

    const p2 = await t.api().get(`${url()}?page=2&limit=2`);
    const root = p2.body.data.comments.find((c) => c._id === s.c1._id);
    assert.ok(root, 'oldest root is on page 2 (newest first)');
    assert.equal(root.replies.length, 2);
  });

  it('shows commentCount in the feed and on the post', async () => {
    const feed = await t.api().get('/api/v1/posts');
    assert.equal(feed.body.data.posts.find((p) => p._id === post._id).commentCount, 6);
  });

  it('only the comment author can edit (not other users, not even admins)', async () => {
    assert.equal((await t.api().put(`/api/v1/comments/${s.c1._id}`).set(B.auth).send({ content: 'edit' })).status, 403);
    assert.equal((await t.api().put(`/api/v1/comments/${s.c1._id}`).set(admin.auth).send({ content: 'edit' })).status, 403);
    const ok = await t.api().put(`/api/v1/comments/${s.c1._id}`).set(A.auth).send({ content: 'Great post, edited' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.comment.isEdited, true);
  });

  it('blocks unrelated users from deleting comments', async () => {
    assert.equal((await t.api().delete(`/api/v1/comments/${s.c1._id}`).set(C.auth)).status, 403);
  });

  it('lets the comment author delete a reply', async () => {
    const res = await t.api().delete(`/api/v1/comments/${s.reply._id}`).set(B.auth);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.deletedCount, 1);
  });

  it('lets the post author delete any comment on their post, cascading to replies', async () => {
    const res = await t.api().delete(`/api/v1/comments/${s.c1._id}`).set(B.auth);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.deletedCount, 2);
  });

  it('lets an admin delete any comment', async () => {
    const c = await t.api().post(url()).set(C.auth).send({ content: 'Spam' });
    assert.equal((await t.api().delete(`/api/v1/comments/${c.body.data.comment._id}`).set(admin.auth)).status, 200);
  });

  it('returns 404 for comments on a missing post and for a missing comment', async () => {
    assert.equal((await t.api().get('/api/v1/posts/64b7f0000000000000000000/comments')).status, 404);
    assert.equal((await t.api().delete('/api/v1/comments/64b7f0000000000000000000').set(A.auth)).status, 404);
  });

  it('deleting a post removes its comments', async () => {
    assert.equal((await t.api().delete(`/api/v1/posts/${post._id}`).set(B.auth)).status, 200);
    assert.equal(await t.models.Comment.countDocuments({ post: post._id }), 0);
  });
});
