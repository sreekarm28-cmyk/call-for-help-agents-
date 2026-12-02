import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = process.env.DOCKER_SMOKE_URL ?? 'http://127.0.0.1:8080';
const request = (path, options = {}) => fetch(base + path, {
  ...options, signal: AbortSignal.timeout(15_000),
});
const post = (path, body, cookie) => request(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body),
});

for (const path of ['/', '/activity']) {
  const response = await request(path);
  assert.equal(response.status, 200, path);
  assert.match(await response.text(), /id="root"/);
}
assert.equal((await request('/api/health')).status, 200);
assert.equal((await request('/api/auth/me')).status, 401);
assert.equal((await request('/api/me/requests')).status, 401);
assert.equal((await post('/api/internal/test-calls/claim', {})).status, 404);
console.log('PASS UI, activity route, API proxy, and private endpoint isolation.');

const credentials = { email: `docker-smoke-${randomUUID()}@example.test`, password: randomUUID() };
const registration = await post('/api/auth/register', credentials);
assert.equal(registration.status, 201, await registration.text());
const setCookie = registration.headers.get('set-cookie');
const cookie = setCookie?.split(';')[0];
assert.ok(cookie, 'The local HTTP deployment must return a session cookie.');
assert.match(setCookie, /;\s*HttpOnly/i);
assert.match(setCookie, /;\s*SameSite=Lax/i);
if (new URL(base).protocol === 'http:') {
  assert.doesNotMatch(setCookie, /;\s*Secure(?:;|$)/i, 'Local HTTP cookies must be usable by the browser.');
}
const profile = await request('/api/auth/me', { headers: { cookie } });
assert.equal(profile.status, 200);
assert.equal((await profile.json()).user.email, credentials.email);
const dashboard = await request('/api/me/requests', { headers: { cookie } });
assert.equal(dashboard.status, 200);
assert.deepEqual((await dashboard.json()).requests, []);
assert.equal((await post('/api/auth/logout', {}, cookie)).status, 204);
assert.equal((await request('/api/auth/me', { headers: { cookie } })).status, 401);
assert.equal((await post('/api/auth/login', credentials)).status, 200);
console.log('PASS PostgreSQL-backed registration, session cookie, dashboard, logout, and login.');
console.log('PASS Docker smoke test; no provider search or phone call was started.');
