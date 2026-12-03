/**
 * Test harness: boots the Express app against an isolated database.
 *
 * Database selection:
 *  - MONGODB_URI_TEST set → that server is used with a unique database per test file
 *  - otherwise            → an in-memory MongoDB (mongodb-memory-server) is started
 *
 * Environment variables are set BEFORE the app is imported, because
 * src/config/env.js validates them at import time. Values from backend/.env
 * never override these (dotenv does not overwrite existing variables).
 */
import crypto from 'node:crypto';
import request from 'supertest';
import { installCloudinaryMock } from './cloudinaryMock.js';

const TEST_ENV = {
  NODE_ENV: 'test',
  CLIENT_URL: 'http://localhost:5173,http://localhost:4173', // dev server + vite preview
  JWT_ACCESS_SECRET: 'test_access_secret_'.padEnd(48, 'a'),
  JWT_REFRESH_SECRET: 'test_refresh_secret_'.padEnd(48, 'b'),
  JWT_ACCESS_EXPIRES_IN: '15m',
  JWT_REFRESH_EXPIRES_IN_DAYS: '7',
  BCRYPT_SALT_ROUNDS: '10',
  CLOUDINARY_CLOUD_NAME: 'test-cloud',
  CLOUDINARY_API_KEY: 'test-key',
  CLOUDINARY_API_SECRET: 'test-secret',
  CLOUDINARY_FOLDER: 'infozatech',
};

let memoryServer;

async function resolveMongoUri() {
  const dbName = `infozatech_test_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  if (process.env.MONGODB_URI_TEST) {
    const url = new URL(process.env.MONGODB_URI_TEST);
    url.pathname = `/${dbName}`;
    return url.toString();
  }
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  memoryServer = await MongoMemoryServer.create();
  return memoryServer.getUri(dbName);
}

export async function setupTestApp() {
  Object.assign(process.env, TEST_ENV, { MONGODB_URI: await resolveMongoUri() });

  const mongoose = (await import('mongoose')).default;
  const { connectDB } = await import('../../src/config/db.js');
  const app = (await import('../../src/app.js')).default;
  const models = await import('../../src/models/index.js');
  const cloudinaryMock = installCloudinaryMock((await import('../../src/config/cloudinary.js')).default);

  await connectDB();
  await Promise.all(Object.values(models).map((m) => m.init().catch(() => {})));

  const api = () => request(app);

  /** Registers a user and returns { user, token, auth, agent }. */
  async function createUser({ name = 'Test User', email, password = 'secret123', role } = {}) {
    const agent = request.agent(app);
    const finalEmail = email || `user_${crypto.randomBytes(4).toString('hex')}@test.com`;
    const res = await agent.post('/api/v1/auth/register').send({ name, email: finalEmail, password });
    if (res.status !== 201) throw new Error(`createUser failed: ${res.status} ${res.body.message}`);

    let { user, accessToken } = res.body.data;
    if (role) {
      await models.User.updateOne({ _id: user._id }, { role });
      const login = await agent.post('/api/v1/auth/login').send({ email: finalEmail, password });
      ({ user, accessToken } = login.body.data);
    }
    return { user, token: accessToken, auth: { Authorization: `Bearer ${accessToken}` }, agent, password };
  }

  /** Creates a post through the API. */
  async function createPost(auth, overrides = {}) {
    const res = await api()
      .post('/api/v1/posts')
      .set(auth)
      .send({
        title: 'A Perfectly Valid Title',
        content: 'This is valid post content that is comfortably longer than fifty characters.',
        category: 'Coding',
        status: 'published',
        ...overrides,
      });
    if (res.status !== 201) throw new Error(`createPost failed: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body.data.post;
  }

  async function teardown() {
    try {
      await mongoose.connection.dropDatabase();
    } catch {
      /* ignore */
    }
    await mongoose.connection.close();
    if (memoryServer) await memoryServer.stop();
  }

  return { app, api, models, mongoose, cloudinaryMock, createUser, createPost, teardown };
}
