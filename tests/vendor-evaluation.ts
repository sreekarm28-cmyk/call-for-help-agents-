import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { searchProvidersAt } from '../server/providers/search-providers.js';

process.env.LANGFUSE_SECRET_KEY = '';
process.env.LANGFUSE_PUBLIC_KEY = '';
const { createEvaluationApp } = await import('../server/evaluation/app.js');

test('vendor evaluation runs the product search with the confirmed pin and never searches before consent', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'helpfully-vendor-eval-'));
  const calls: unknown[][] = [];
  const candidate = { placeId: 'google-1', name: 'Test Plumbing', address: 'Test road', area: 'Bengaluru', phoneNumber: '+911234567890', rating: 4.6, ratingCount: 20, primaryType: 'plumber', types: ['plumber'], businessStatus: 'OPERATIONAL', location: { latitude: 12.9, longitude: 77.6 }, serviceMatch: 'match', distanceMeters: 0 };
  const result = { fetched: 1, withinRadius: 1, strictPassCount: 1, strictPassRate: 1, ratingCutoff: 4, eligibleCount: 1, target: 5, shortfall: 4, selected: [candidate], candidates: [candidate] };
  const searchVendors: typeof searchProvidersAt = async (...args) => { calls.push(args); return result as Awaited<ReturnType<typeof searchProvidersAt>>; };
  const service = await createEvaluationApp({ directory, searchVendors });
  const server = service.app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}`;
  try {
    const page = await fetch(url + '/vendors.html'); assert.equal(page.status, 200);
    assert.match(await page.text(), /Vendor selection/);
    assert.equal(calls.length, 0);
    const token = (await (await fetch(url + '/api/config')).json()).token;
    const post = (body: object, origin?: string) => fetch(url + '/api/vendors/search', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Evaluation-Token': token, ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) });
    const input = { serviceType: 'plumber', latitude: 12.9, longitude: 77.6 };
    assert.equal((await post(input)).status, 400);
    assert.equal((await post({ ...input, confirmApiUsage: true }, 'https://example.com')).status, 403);
    assert.equal((await post({ ...input, latitude: 91, confirmApiUsage: true })).status, 400);
    assert.equal(calls.length, 0);
    const response = await post({ ...input, confirmApiUsage: true });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), result);
    assert.deepEqual(calls, [['plumber', { latitude: 12.9, longitude: 77.6 }, 5, false, []]]);
    assert.equal((await post({ ...input, serviceType: 'other', customService: 'locksmith', confirmApiUsage: true })).status, 200);
    assert.deepEqual(calls[1], ['locksmith', { latitude: 12.9, longitude: 77.6 }, 5, true, []]);
  } finally {
    await service.stop(); await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(directory, { recursive: true, force: true });
  }
});
