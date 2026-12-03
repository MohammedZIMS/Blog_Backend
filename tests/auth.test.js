import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { setupTestApp } from './helpers/testApp.js';

let t;
before(async () => {
  t = await setupTestApp();
});
after(() => t.teardown());

const creds = { name: 'Manish Kumar', email: 'manish@test.com', password: 'secret123' };

describe('Authentication', () => {
  let agent;

  it('registers a user, returns an access token and sets an httpOnly refresh cookie', async () => {
    agent = request.agent(t.app);
    const res = await agent.post('/api/v1/auth/register').send(creds);
    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data.accessToken);
    assert.equal(res.body.data.user.email, creds.email);
    assert.equal(res.body.data.user.role, 'user');
    assert.equal(res.body.data.user.password, undefined, 'password hash must never be returned');

    const cookie = res.headers['set-cookie'].join(';');
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /Path=\/api\/v1\/auth/);
  });

  it('rejects duplicate emails (case-insensitive) with 409', async () => {
    const res = await t.api().post('/api/v1/auth/register').send({ ...creds, email: 'MANISH@test.com' });
    assert.equal(res.status, 409);
  });

  it('rejects a wrong password with 401 and a generic message', async () => {
    const res = await t.api().post('/api/v1/auth/login').send({ email: creds.email, password: 'wrongpass1' });
    assert.equal(res.status, 401);
    const unknown = await t.api().post('/api/v1/auth/login').send({ email: 'nobody@test.com', password: 'wrongpass1' });
    assert.equal(unknown.status, 401);
    assert.equal(res.body.message, unknown.body.message, 'must not reveal whether the email exists');
  });

  it('logs in and returns the current user from /auth/me', async () => {
    const login = await agent.post('/api/v1/auth/login').send(creds);
    assert.equal(login.status, 200);
    const me = await t.api().get('/api/v1/auth/me').set('Authorization', `Bearer ${login.body.data.accessToken}`);
    assert.equal(me.status, 200);
    assert.equal(me.body.data.user.email, creds.email);
  });

  it('rejects missing, malformed and tampered access tokens', async () => {
    assert.equal((await t.api().get('/api/v1/auth/me')).status, 401);
    assert.equal((await t.api().get('/api/v1/auth/me').set('Authorization', 'Bearer abc.def.ghi')).status, 401);
    assert.equal((await t.api().get('/api/v1/auth/me').set('Authorization', 'Token xyz')).status, 401);
  });

  it('rotates refresh tokens and detects reuse of an old token (revokes the whole family)', async () => {
    const login = await agent.post('/api/v1/auth/login').send(creds);
    const oldCookie = login.headers['set-cookie'][0].split(';')[0];

    const rotated = await agent.post('/api/v1/auth/refresh');
    assert.equal(rotated.status, 200);
    assert.ok(rotated.body.data.accessToken);

    const reused = await t.api().post('/api/v1/auth/refresh').set('Cookie', oldCookie);
    assert.equal(reused.status, 401);
    assert.equal(reused.body.code, 'REFRESH_REUSED');

    const afterRevoke = await agent.post('/api/v1/auth/refresh');
    assert.equal(afterRevoke.status, 401, 'the newest token in the family is revoked too');
  });

  it('logout revokes the refresh token and clears the cookie', async () => {
    await agent.post('/api/v1/auth/login').send(creds);
    const out = await agent.post('/api/v1/auth/logout');
    assert.equal(out.status, 200);
    assert.equal((await agent.post('/api/v1/auth/refresh')).status, 401);
  });

  it('refresh without a cookie returns 401', async () => {
    const res = await t.api().post('/api/v1/auth/refresh');
    assert.equal(res.status, 401);
  });

  it('logout-all revokes every session of the user', async () => {
    const a1 = request.agent(t.app);
    const a2 = request.agent(t.app);
    const l1 = await a1.post('/api/v1/auth/login').send(creds);
    await a2.post('/api/v1/auth/login').send(creds);
    const res = await t.api().post('/api/v1/auth/logout-all').set('Authorization', `Bearer ${l1.body.data.accessToken}`);
    assert.equal(res.status, 200);
    assert.equal((await a1.post('/api/v1/auth/refresh')).status, 401);
    assert.equal((await a2.post('/api/v1/auth/refresh')).status, 401);
  });
});

describe('Profile', () => {
  it('updates own profile and strips HTML', async () => {
    const u = await t.createUser({ name: 'Profile User' });
    const res = await t.api().patch('/api/v1/users/me').set(u.auth).send({ name: 'New <b>Name</b>', bio: 'Hello' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.name, 'New Name');
    assert.equal(res.body.data.user.bio, 'Hello');
  });

  it('ignores attempts to escalate role through the profile endpoint', async () => {
    const u = await t.createUser();
    const res = await t.api().patch('/api/v1/users/me').set(u.auth).send({ name: 'Sneaky', role: 'admin' });
    assert.ok([200, 400].includes(res.status));
    const db = await t.models.User.findById(u.user._id).lean();
    assert.equal(db.role, 'user');
  });

  it('returns a public profile without private fields', async () => {
    const u = await t.createUser();
    const res = await t.api().get(`/api/v1/users/${u.user._id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.email, undefined);
    assert.equal(res.body.data.user.password, undefined);
    assert.ok(res.body.data.user.stats);
  });

  it('returns 404 for an unknown user and 400 for an invalid id', async () => {
    assert.equal((await t.api().get('/api/v1/users/64b7f0000000000000000000')).status, 404);
    assert.equal((await t.api().get('/api/v1/users/not-an-id')).status, 400);
  });
});
