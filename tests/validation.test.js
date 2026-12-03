import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { setupTestApp } from './helpers/testApp.js';

let t;
let A;
before(async () => {
  t = await setupTestApp();
  A = await t.createUser();
});
after(() => t.teardown());

const fields = (res) => (res.body.errors || []).map((e) => e.field);

describe('Invalid input handling', () => {
  it('returns a consistent error envelope', async () => {
    const res = await t.api().post('/api/v1/auth/register').send({});
    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.equal(typeof res.body.message, 'string');
    assert.ok(Array.isArray(res.body.errors));
  });

  it('validates registration fields', async () => {
    const res = await t.api().post('/api/v1/auth/register').send({ name: 'A', email: 'not-an-email', password: '123' });
    assert.equal(res.status, 400);
    for (const f of ['name', 'email', 'password']) assert.ok(fields(res).includes(f), `missing error for ${f}`);
  });

  it('validates post fields (title, content, category)', async () => {
    const res = await t.api().post('/api/v1/posts').set(A.auth).send({ title: 'x', content: 'short', category: 'Nope' });
    assert.equal(res.status, 400);
    for (const f of ['title', 'content', 'category']) assert.ok(fields(res).includes(f), `missing error for ${f}`);
  });

  it('rejects an invalid status and too many tags', async () => {
    const base = { title: 'A valid title here', content: 'y'.repeat(80), category: 'Coding' };
    assert.equal((await t.api().post('/api/v1/posts').set(A.auth).send({ ...base, status: 'archived' })).status, 400);
    const tags = Array.from({ length: 20 }, (_, i) => `tag${i}`);
    assert.equal((await t.api().post('/api/v1/posts').set(A.auth).send({ ...base, tags })).status, 400);
  });

  it('rejects an empty update body', async () => {
    const p = await t.createPost(A.auth);
    const res = await t.api().put(`/api/v1/posts/${p._id}`).set(A.auth).send({});
    assert.equal(res.status, 400);
  });

  it('rejects invalid ObjectIds and slugs with 400', async () => {
    assert.equal((await t.api().put('/api/v1/posts/123').set(A.auth).send({ title: 'Valid title' })).status, 400);
    assert.equal((await t.api().delete('/api/v1/comments/xyz').set(A.auth)).status, 400);
    assert.equal((await t.api().get('/api/v1/posts/not a slug!')).status, 400);
  });

  it('falls back to safe defaults for bad list params (shareable URLs never break)', async () => {
    const res = await t.api().get('/api/v1/posts?limit=1000&page=0&sort=random&category=Unknown');
    assert.equal(res.status, 200);
    assert.equal(res.body.meta.page, 1);
    assert.equal(res.body.meta.limit, 10);
  });

  it('rejects an invalid author id filter and an over-long search query', async () => {
    assert.equal((await t.api().get('/api/v1/posts?author=bad')).status, 400);
    assert.equal((await t.api().get(`/api/v1/posts?q=${'a'.repeat(101)}`)).status, 400);
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await t.api().post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{"email": ');
    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
  });

  it('blocks NoSQL operator injection', async () => {
    const res = await t.api().post('/api/v1/auth/login').send({ email: { $gt: '' }, password: 'x' });
    assert.equal(res.status, 400);
    const q = await t.api().get('/api/v1/posts?author[$ne]=x');
    assert.equal(q.status, 400);
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await t.api().get('/api/v1/does-not-exist');
    assert.equal(res.status, 404);
    assert.equal(res.body.success, false);
  });

  it('reports health and sets security headers', async () => {
    const res = await t.api().get('/api/v1/health');
    assert.equal(res.status, 200);
    assert.ok(res.headers['x-content-type-options']);
    assert.equal(res.headers['x-powered-by'], undefined);
  });

  it('allows CORS only from the configured client origin', async () => {
    const ok = await t.api().get('/api/v1/health').set('Origin', 'http://localhost:5173');
    assert.equal(ok.headers['access-control-allow-origin'], 'http://localhost:5173');
    assert.equal(ok.headers['access-control-allow-credentials'], 'true');
    const bad = await t.api().get('/api/v1/health').set('Origin', 'https://evil.example');
    assert.notEqual(bad.headers['access-control-allow-origin'], 'https://evil.example');
  });
});
