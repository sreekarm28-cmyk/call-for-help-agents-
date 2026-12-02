import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProviderOffers } from '../src/provider-offers';
import { ProviderOfferCard } from '../src/offers/provider-offer-card';
import type { Offer } from '../src/offers/types';
import type { FlowContext } from './flow-helpers';

export async function testFailedCallVisibilityFlow({ database, schema, baseUrl, cookie }: FlowContext) {
  const t = (name: string) => `"${schema}".${name}`;
  const { rows: [request] } = await database.query<{ id: string }>(
    `INSERT INTO ${t('service_requests')} (user_id,service_type,description,contact_name,contact_phone,
      service_address,preferred_date,preferred_time_window)
     SELECT id,'plumber','Failed call visibility','Tester','+919999900001','Strict test address',CURRENT_DATE+2,'any'
     FROM ${t('users')} WHERE email='provider-flow@example.test' RETURNING id`,
  );
  const dashboard = async () => {
    const response = await fetch(baseUrl + '/api/me/requests', { headers: { cookie } });
    assert.equal(response.status, 200);
    return (await response.json()).requests.find((r: { id: string | number }) => String(r.id) === request.id);
  };
  assert.equal((await dashboard()).hasCallAttempts, false);
  const states = ['failed', 'no_answer', 'rejected', 'declined'];
  for (const [index, status] of states.entries()) {
    await database.query(`INSERT INTO ${t('call_attempts')} (request_id,google_place_id,status,started_at,ended_at)
      VALUES ($1,$2,$3,clock_timestamp(),clock_timestamp())`, [request.id, `failed-visibility-${index}`, status]);
  }
  const current = await dashboard();
  assert.equal(current.hasCallAttempts, true, 'Attempted calls must expose the offers action without an extraction or booking.');
  assert.equal(current.callDetailsStatus, 'failed');
  assert.equal(current.callWorkRemaining, false);
  assert.deepEqual(current.bookings, []);
  const response = await fetch(baseUrl + `/api/me/requests/${request.id}/offers`, { headers: { cookie } });
  assert.equal(response.status, 200);
  const result = await response.json() as { offers: Offer[] };
  assert.deepEqual(result.offers.map(({ callStatus }) => callStatus), states);
  assert.ok(result.offers.every((offer) => !offer.selectable && !offer.summary && !offer.transcript && offer.visitFee === null));
  assert.match(renderToStaticMarkup(createElement(ProviderOffers, { requestId: Number(request.id) })), /View offers/);
  const labels = ['Call failed — no offer collected', 'No answer', 'Call rejected', 'Provider declined'];
  for (const [index, offer] of result.offers.entries()) {
    const html = renderToStaticMarkup(createElement(ProviderOfferCard, {
      offer, selecting: null, retrying: false, recalling: null, hasPrimary: false,
      onOpen: () => {}, onPrimary: () => {}, onBackup: () => {},
      callAgain: async () => {}, changeChoices: async () => {}, retryConfirmation: async () => {},
    }));
    assert.ok(html.includes(labels[index]));
  }
  assert.equal((await database.query(`SELECT count(*)::int AS count FROM ${t('call_extractions')} e
    JOIN ${t('call_attempts')} c ON c.id=e.call_attempt_id WHERE c.request_id=$1`, [request.id])).rows[0].count, 0);
  console.log('PASS failed, unanswered, rejected, and declined calls remain visible without transcripts, quotes, or bookings.');
}
