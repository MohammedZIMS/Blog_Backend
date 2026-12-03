import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { setupTestApp } from './helpers/testApp.js';

let t;
let A; // author A
let B; // author B
let admin;

const body = (o = {}) => ({
  title: 'Exploring the Mountains',
  content: 'A journey through the hills. '.repeat(20),
  category: 'Travel',
  tags: ['Hiking', 'nature', 'hiking'],
  status: 'published',
  ...o,
});

before(async () => {
  t = await setupTestApp();
  A = await t.createUser({ name: 'Manish Kumar' });
  B = await t.createUser({ name: 'Sneha Sharma' });
  admin = await t.createUser({ name: 'Admin User', role: 'admin' });
});
after(() => t.teardown());

describe('Blog CRUD', () => {
  const s = {};

  it('requires authentication to create', async () => {
    assert.equal((await t.api().post('/api/v1/posts').send(body())).status, 401);
  });

  it('creates a published post with sanitized content and derived fields', async () => {
    const res = await t
      .api()
      .post('/api/v1/posts')
      .set(A.auth)
      .send(body({ content: '<script>alert(1)</script>' + 'Hello world paragraph. '.repeat(10) }));
    assert.equal(res.status, 201);
    const p = res.body.data.post;
    assert.equal(p.slug, 'exploring-the-mountains');
    assert.deepEqual(p.tags, ['hiking', 'nature'], 'tags lower-cased and de-duplicated');
    assert.ok(!p.content.includes('<script'));
    assert.ok(p.publishedAt);
    assert.ok(p.readingTime >= 1);
    assert.ok(p.excerpt);
    assert.equal(p.author.name, 'Manish Kumar');
    s.p1 = p;
  });

  it('creates a draft with a unique slug and no publishedAt', async () => {
    const res = await t.api().post('/api/v1/posts').set(A.auth).send(body({ status: 'draft' }));
    assert.equal(res.status, 201);
    assert.notEqual(res.body.data.post.slug, s.p1.slug);
    assert.equal(res.body.data.post.publishedAt, null);
    s.draft = res.body.data.post;
  });

  it('accepts multipart/form-data with comma-separated tags', async () => {
    const res = await t
      .api()
      .post('/api/v1/posts')
      .set(B.auth)
      .field('title', 'Why I Love Coding')
      .field('content', 'Coding is not just a skill, it is a superpower. '.repeat(5))
      .field('category', 'Coding')
      .field('tags', 'javascript, react')
      .field('status', 'published');
    assert.equal(res.status, 201);
    assert.deepEqual(res.body.data.post.tags, ['javascript', 'react']);
    s.p2 = res.body.data.post;
    s.p3 = await t.createPost(B.auth, body({ title: 'A Peaceful Evening', category: 'Mindset', tags: ['calm'] }));
  });

  it('public feed lists only published posts, without full content', async () => {
    const res = await t.api().get('/api/v1/posts');
    assert.equal(res.status, 200);
    assert.equal(res.body.meta.total, 3);
    for (const p of res.body.data.posts) {
      assert.equal(p.status, 'published');
      assert.equal(p.content, undefined);
      assert.ok(p.author.name);
      assert.equal(typeof p.commentCount, 'number');
    }
  });

  it('gets a post by slug and counts views (not the author’s own)', async () => {
    const r1 = await t.api().get(`/api/v1/posts/${s.p2.slug}`);
    assert.equal(r1.status, 200);
    assert.ok(r1.body.data.post.content);
    assert.equal(r1.body.data.post.viewCount, 1);
    await t.api().get(`/api/v1/posts/${s.p2.slug}`);
    await t.api().get(`/api/v1/posts/${s.p2.slug}`);
    const own = await t.api().get(`/api/v1/posts/${s.p2.slug}`).set(B.auth);
    assert.equal(own.body.data.post.viewCount, 3);
  });

  it('updates own post, regenerates the slug and ignores protected fields', async () => {
    const res = await t
      .api()
      .put(`/api/v1/posts/${s.p1._id}`)
      .set(A.auth)
      .send({ title: 'Exploring the Himalayas', author: B.user._id, viewCount: 999, slug: 'hijack' });
    assert.equal(res.status, 200);
    const p = res.body.data.post;
    assert.equal(p.slug, 'exploring-the-himalayas');
    assert.equal(p.author._id, A.user._id);
    assert.equal(p.viewCount, 0);
  });

  it('publishes and unpublishes a draft', async () => {
    const pub = await t.api().put(`/api/v1/posts/${s.draft._id}`).set(A.auth).send({ status: 'published' });
    assert.ok(pub.body.data.post.publishedAt);
    const unpub = await t.api().put(`/api/v1/posts/${s.draft._id}`).set(A.auth).send({ status: 'draft' });
    assert.equal(unpub.body.data.post.publishedAt, null);
  });

  it('lists my posts including drafts, with a status filter, and my stats', async () => {
    const all = await t.api().get('/api/v1/posts/my-posts').set(A.auth);
    assert.equal(all.body.meta.total, 2);
    const drafts = await t.api().get('/api/v1/posts/my-posts?status=draft').set(A.auth);
    assert.equal(drafts.body.meta.total, 1);
    const stats = await t.api().get('/api/v1/posts/my-stats').set(B.auth);
    assert.equal(stats.body.data.stats.total, 2);
    assert.equal(stats.body.data.stats.views, 3);
  });

  it('deletes own post; it is then 404', async () => {
    const tmp = await t.createPost(A.auth, { title: 'Temporary post to delete' });
    assert.equal((await t.api().delete(`/api/v1/posts/${tmp._id}`).set(A.auth)).status, 200);
    assert.equal((await t.api().get(`/api/v1/posts/${tmp.slug}`)).status, 404);
  });

  describe('Authorization & ownership', () => {
    it('hides drafts from guests and other users, shows them to the author and admins', async () => {
      assert.equal((await t.api().get(`/api/v1/posts/${s.draft.slug}`)).status, 404);
      assert.equal((await t.api().get(`/api/v1/posts/${s.draft.slug}`).set(B.auth)).status, 404);
      assert.equal((await t.api().get(`/api/v1/posts/${s.draft.slug}`).set(A.auth)).status, 200);
      assert.equal((await t.api().get(`/api/v1/posts/${s.draft.slug}`).set(admin.auth)).status, 200);
    });

    it('blocks editing, deleting and loading another user’s post for edit (403)', async () => {
      assert.equal((await t.api().put(`/api/v1/posts/${s.p1._id}`).set(B.auth).send({ title: 'Hacked title here' })).status, 403);
      assert.equal((await t.api().delete(`/api/v1/posts/${s.p1._id}`).set(B.auth)).status, 403);
      assert.equal((await t.api().get(`/api/v1/posts/${s.p1._id}/edit`).set(B.auth)).status, 403);
      const still = await t.models.Post.findById(s.p1._id).lean();
      assert.equal(still.title, 'Exploring the Himalayas');
    });

    it('allows the author to load their post for edit (includes drafts)', async () => {
      const res = await t.api().get(`/api/v1/posts/${s.draft._id}/edit`).set(A.auth);
      assert.equal(res.status, 200);
      assert.ok(res.body.data.post.content);
    });

    it('allows admins to edit and delete any post', async () => {
      const res = await t.api().put(`/api/v1/posts/${s.p3._id}`).set(admin.auth).send({ category: 'Growth' });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.post.category, 'Growth');
      const tmp = await t.createPost(B.auth, { title: 'Post the admin will remove' });
      assert.equal((await t.api().delete(`/api/v1/posts/${tmp._id}`).set(admin.auth)).status, 200);
    });

    it('returns 404 for a non-existent post id', async () => {
      const res = await t.api().put('/api/v1/posts/64b7f0000000000000000000').set(A.auth).send({ title: 'Whatever title' });
      assert.equal(res.status, 404);
    });

    it('requires authentication for my-posts and my-stats', async () => {
      assert.equal((await t.api().get('/api/v1/posts/my-posts')).status, 401);
      assert.equal((await t.api().get('/api/v1/posts/my-stats')).status, 401);
    });
  });

  describe('Search, filtering & discovery', () => {
    it('paginates with correct meta', async () => {
      const res = await t.api().get('/api/v1/posts?limit=2&page=2');
      assert.equal(res.body.data.posts.length, 1);
      assert.deepEqual(
        { page: res.body.meta.page, total: res.body.meta.total, next: res.body.meta.hasNextPage, prev: res.body.meta.hasPrevPage },
        { page: 2, total: 3, next: false, prev: true },
      );
    });

    it('filters by category, tag and author', async () => {
      assert.equal((await t.api().get('/api/v1/posts?category=Coding')).body.meta.total, 1);
      assert.equal((await t.api().get('/api/v1/posts?tag=hiking')).body.meta.total, 1);
      assert.equal((await t.api().get(`/api/v1/posts?author=${B.user._id}`)).body.meta.total, 2);
    });

    it('searches title, content and author name case-insensitively', async () => {
      const content = await t.api().get('/api/v1/posts?q=superpower');
      assert.equal(content.body.meta.total, 1);
      assert.equal(content.body.data.posts[0].title, 'Why I Love Coding');
      assert.equal((await t.api().get('/api/v1/posts?q=HIMALAYAS')).body.meta.total, 1);
      assert.equal((await t.api().get('/api/v1/posts?q=sneha')).body.meta.total, 2);
    });

    it('combines search with filters', async () => {
      const res = await t.api().get('/api/v1/posts?q=sneha&category=Coding');
      assert.equal(res.body.meta.total, 1);
    });

    it('escapes regex characters in search queries', async () => {
      const res = await t.api().get(`/api/v1/posts?q=${encodeURIComponent('(.*')}`);
      assert.equal(res.status, 200);
      assert.equal(res.body.meta.total, 0);
    });

    it('sorts by popularity and oldest', async () => {
      const popular = await t.api().get('/api/v1/posts?sort=popular');
      assert.equal(popular.body.data.posts[0].title, 'Why I Love Coding');
      const oldest = await t.api().get('/api/v1/posts?sort=oldest');
      assert.equal(oldest.body.data.posts[0]._id, s.p1._id);
    });

    it('returns trending posts, popular tags and top authors', async () => {
      const trending = await t.api().get('/api/v1/posts/trending?limit=2');
      assert.equal(trending.body.data.posts.length, 2);
      assert.equal(trending.body.data.posts[0].title, 'Why I Love Coding');

      const tags = await t.api().get('/api/v1/posts/tags?limit=10');
      assert.ok(tags.body.data.tags.length >= 4);

      const authors = await t.api().get('/api/v1/users/top-authors');
      assert.equal(authors.body.data.authors[0].name, 'Sneha Sharma');
      assert.equal(authors.body.data.authors[0].postCount, 2);
    });

    it('excludes drafts from search results', async () => {
      await t.createPost(A.auth, { title: 'Secret unpublished zebra draft', status: 'draft' });
      assert.equal((await t.api().get('/api/v1/posts?q=zebra')).body.meta.total, 0);
    });

    it('returns public categories', async () => {
      const res = await t.api().get('/api/v1/categories');
      assert.equal(res.status, 200);
    });
  });
});
