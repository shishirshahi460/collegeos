'use strict';
const { existsSync, readFileSync } = require('fs');
const { join } = require('path');

// apps/api/.env.test bata TEST_MONGODB_URI padhne (asal .env kahile chhuinna).
const file = join(__dirname, '..', '.env.test');
if (existsSync(file)) {
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 0) continue;
    const key = line.slice(0, i).trim();
    const value = line.slice(i + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!(key in process.env)) process.env[key] = value;
  }
}

const uri = process.env.TEST_MONGODB_URI;
if (!uri) {
  throw new Error('TEST_MONGODB_URI is missing. Create apps/api/.env.test first.');
}

let dbName = '';
try {
  dbName = new URL(uri).pathname.replace(/^\//, '');
} catch {
  throw new Error('TEST_MONGODB_URI is not a valid connection string.');
}
// Surakshya: asal database ma test kahile pani chalna dinna.
if (!/_test$/.test(dbName)) {
  throw new Error(`Refusing to run: the test database name must end with "_test" (got "${dbName}").`);
}

Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: uri,
  REDIS_URL: 'redis://localhost:6379',
  SESSION_SECRET: 'test-session-secret-at-least-16-chars',
  APP_BASE_DOMAIN: 'localhost',
  FRONTEND_URL: 'http://localhost:3000',
});