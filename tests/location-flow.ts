import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { waitFor, type FlowContext } from './flow-helpers.js';

export async function testLocationFlow({ database, schema, post, cookie, startWorker, baseUrl }: FlowContext) {
  const body = { serviceType: 'plumber', description: 'Location test', contactName: 'Test User',
    contactPhone: '+919999900000', addressDoor: 'Flat 12', addressBuilding: 'Test Building', addressStreet: 'Test street',
    addressAreaCity: 'Bengaluru', addressPinCode: '560038',
    preferredDate: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date()),
    preferredTimeWindow: 'any', maxVisitFee: null, bookingPermission: 'approval',
    pinLocation: { latitude: 13, longitude: 77.6 }, locationChoice: null };
  const counts = async () => (await database.query(`SELECT
    (SELECT count(*)::int FROM "${schema}".service_requests) AS requests,
    (SELECT count(*)::int FROM "${schema}".scheduled_jobs) AS jobs`)).rows[0];
  const before = await counts();
  const unauthenticated = await post('/api/service-location', body);
  assert.equal(unauthenticated.status, 401);
  const preview = await post('/api/service-location', body, cookie);
  assert.equal(preview.status, 200);
  const checked=await preview.json();assert.equal(checked.candidates.length,1);assert.equal(checked.candidates[0].latitude,12.97);assert.ok(checked.proof);
  for(const patch of [{locationConfirmed:false},{selectedCandidateId:'unknown'},{addressStreet:'Other street'},{locationProof:'tampered'}]){
    const rejected=await post('/api/service-requests',{...body,locationProof:checked.proof,selectedCandidateId:checked.candidates[0].id,locationConfirmed:true,...patch},cookie,randomUUID());
    assert.equal(rejected.status,409);await rejected.text();
  }
  for (const pinLocation of [null, { latitude: 91, longitude: 77 }, { latitude: '12', longitude: 77 }]) {
    assert.equal((await post('/api/service-requests', { ...body, pinLocation }, cookie, randomUUID())).status, 400);
  }
  const id = randomUUID();
  const mismatch = await post('/api/service-requests', { ...body, distanceMetres: 0 }, cookie, id);
  assert.equal(mismatch.status, 409);
  const problem = await mismatch.json();
  assert.equal(problem.errorCode, 'location_mismatch');
  assert.ok(problem.distanceMetres > 500);
  assert.deepEqual(await counts(), before, 'Neither preview nor mismatch may save a request or job.');
  const unresolved = await post('/api/service-requests', { ...body, addressPinCode: '560039', locationChoice: 'pin' }, cookie, randomUUID());
  assert.equal(unresolved.status, 422, 'A pin choice cannot bypass address verification.');
  assert.deepEqual(await counts(), before);
  for (const choice of ['pin', 'address'] as const) {
    const response = await post('/api/service-requests', { ...body, locationChoice: choice }, cookie, choice === 'pin' ? id : randomUUID());
    assert.equal(response.status, 201);
    const { requestId } = await response.json();
    const { rows: [stored] } = await database.query(`SELECT latitude, longitude, address_latitude,
      pin_latitude, location_source, location_distance_metres, service_address
      FROM "${schema}".service_requests WHERE id = $1`, [requestId]);
    assert.equal(stored.latitude, choice === 'pin' ? 13 : 12.97);
    assert.equal(stored.longitude, 77.6);
    assert.equal(stored.address_latitude, 12.97);
    assert.equal(stored.pin_latitude, 13);
    assert.equal(stored.location_source, choice);
    assert.ok(stored.location_distance_metres > 500);
    assert.ok(stored.service_address.startsWith('Flat 12\nTest Building\nTest street\n'));
    if (choice === 'pin') {
      const replay = await post('/api/service-requests', { ...body, locationChoice: choice }, cookie, id);
      assert.equal(replay.status, 200);
      assert.equal((await replay.json()).requestId, requestId);
    }
    // The mocked Google search returns one strict pass at latitude 13, seven at 12.97.
    // Different outcomes prove that the worker actually searched using the chosen coordinates.
    await database.query(`UPDATE "${schema}".request_rate_limits SET count = 1`);
    const worker = startWorker();
    const result = await waitFor('location-selected provider search', async () => {
      worker.check();
      const response = await fetch(baseUrl + `/api/me/requests/${requestId}/provider-search`, { headers: { cookie } });
      const search = await response.json();
      return search.status === 'completed' || search.status === 'failed' ? search : undefined;
    });
    assert.equal(result.status, 'completed');
    assert.equal(result.strictPassCount, choice === 'pin' ? 1 : 7);
  }
  const nearby = await post('/api/service-requests', { ...body, pinLocation: { latitude: 12.97, longitude: 77.6001 } }, cookie, randomUUID());
  assert.equal(nearby.status, 201);
  const { requestId } = await nearby.json();
  const { rows: [stored] } = await database.query(`SELECT longitude, location_source FROM "${schema}".service_requests WHERE id=$1`, [requestId]);
  assert.deepEqual(stored, { longitude: 77.6001, location_source: 'pin' });
  const reused=await post('/api/service-location',body,cookie);
  const saved=await reused.json();assert.equal(saved.reused,true);assert.equal(saved.savedPin.longitude,77.6001);
  console.log('PASS location preview, validation, mismatch without writes, both choices, idempotency, near-pin selection and worker search');
}
