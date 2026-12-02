import assert from 'node:assert/strict';
import pg from 'pg';
import { queueNextProvider } from '../server/scheduler/outreach';
import { type FlowContext } from './flow-helpers';

export async function testRequestCallLimitFlow({ database, schema, baseUrl, env }: FlowContext) {
  const t = (name: string) => `"${schema}".${name}`;
  await database.query(`INSERT INTO ${t('users')} (email,password_hash) VALUES ('request-call-limit@example.test','test-only')`);
  const { rows: [request] } = await database.query<{ id: string }>(
    `INSERT INTO ${t('service_requests')} (user_id,service_type,description,contact_name,contact_phone,
      service_address,preferred_date,preferred_time_window,collect_offers,preferred_language)
     SELECT id,'plumber','Three-call test','Tester','+919999900001','Strict test address',CURRENT_DATE+2,'any',true,'te'
     FROM ${t('users')} WHERE email='request-call-limit@example.test' RETURNING id`,
  );
  for (let rank = 1; rank <= 5; rank++) {
    await database.query(`INSERT INTO ${t('request_providers')} (request_id,google_place_id,rank,expires_at)
      VALUES ($1,$2,$3,clock_timestamp()+interval '3 days')`, [request.id, `three-call-${rank}`, rank]);
  }
  const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
  const queue = async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM service_requests WHERE id=$1 FOR UPDATE', [request.id]);
      const result = await queueNextProvider(client, request.id);
      await client.query('COMMIT');
      return result.rows[0]?.id as string | undefined;
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  };
  const claim = (id: string) => fetch(baseUrl + '/api/internal/test-calls/claim', {
    method: 'POST', headers: { Authorization: `Bearer ${env.CALL_TRANSCRIPT_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ callAttemptId: id }),
  });
  try {
    for (let index = 0; index < 3; index++) {
      const id = await queue();
      assert.ok(id);
      assert.equal((await claim(id)).status, 200);
      await database.query(`UPDATE ${t('call_attempts')} SET status='failed',ended_at=clock_timestamp() WHERE id=$1`, [id]);
    }
    assert.equal(await queue(), undefined, 'The scheduler must not queue a fourth provider.');
    const { rows: [extra] } = await database.query<{ id: string }>(
      `INSERT INTO ${t('call_attempts')} (request_id,google_place_id) VALUES ($1,'three-call-4') RETURNING id`, [request.id]);
    assert.equal((await claim(extra.id)).status, 204, 'The dispatcher must also reject old or manually queued fourth providers.');
    assert.equal((await database.query(`SELECT status FROM ${t('call_attempts')} WHERE id=$1`, [extra.id])).rows[0].status, 'cancelled');
    assert.equal((await database.query(`SELECT count(*)::int AS count FROM ${t('call_attempts')} WHERE request_id=$1 AND started_at IS NOT NULL`, [request.id])).rows[0].count, 3);
    assert.equal((await database.query(`SELECT count(*)::int AS count FROM ${t('request_providers')} WHERE request_id=$1`, [request.id])).rows[0].count, 5);
    const { rows: [repeat] } = await database.query<{ id: string }>(
      `INSERT INTO ${t('call_attempts')} (request_id,google_place_id) VALUES ($1,'three-call-1') RETURNING id`, [request.id]);
    assert.equal((await claim(repeat.id)).status, 200, 'An explicitly requested repeat to a contacted provider remains allowed.');
    await database.query(`UPDATE ${t('call_attempts')} SET status='failed',ended_at=clock_timestamp() WHERE id=$1`, [repeat.id]);
    console.log('PASS only three initial providers can be called; the five-provider shortlist is retained and a fourth queued call is blocked.');
    console.log('PASS explicit repeat calls to a previously contacted provider remain allowed.');
  } finally { await pool.end(); }
}
