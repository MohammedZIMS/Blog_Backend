/**
 * API server for browser (Playwright) tests.
 *
 * Boots the real Express app with a throw-away database and the fake
 * Cloudinary uploader, seeds demo data, and listens on E2E_API_PORT (5000).
 * Never touches real MongoDB or Cloudinary accounts.
 *
 *   node tests/e2e-server.js
 *   MONGODB_URI_TEST=mongodb://127.0.0.1:27017 node tests/e2e-server.js
 */
import { setupTestApp } from './helpers/testApp.js';

const PORT = Number(process.env.E2E_API_PORT || 5000);
const t = await setupTestApp();

const PASSWORD = 'demo1234';
const manish = await t.createUser({ name: 'Manish Kumar', email: 'manish@demo.com', password: PASSWORD });
const sneha = await t.createUser({ name: 'Sneha Sharma', email: 'sneha@demo.com', password: PASSWORD });

const para = (s) => `${s} `.repeat(6).trim();
const mountains = await t.createPost(manish.auth, {
  title: 'Exploring the Mountains',
  content: `${para('The trail climbed through pine forests and open meadows.')}\n\n${para('At the top the view made every step worth it.')}`,
  category: 'Travel',
  tags: ['hiking', 'nature'],
});
await t.createPost(manish.auth, {
  title: 'Notes for my next trip',
  content: para('A private list of places, gear and ideas for the next journey.'),
  category: 'Travel',
  status: 'draft',
});
await t.createPost(sneha.auth, {
  title: 'Why I Love Coding',
  content: para('Coding is not just a skill, it is a superpower for builders.'),
  category: 'Coding',
  tags: ['javascript', 'react'],
});
await t.createPost(sneha.auth, {
  title: 'A Peaceful Evening',
  content: para('Slow evenings, warm tea and a calm mind make for good thinking.'),
  category: 'Mindset',
  tags: ['calm'],
});
await t
  .api()
  .post(`/api/v1/posts/${mountains._id}/comments`)
  .set(sneha.auth)
  .send({ content: 'Beautiful write-up! Which trek was this?' });

const server = t.app.listen(PORT, () => console.log(`E2E API ready on http://localhost:${PORT}`));

const shutdown = async () => {
  server.close();
  await t.teardown();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
