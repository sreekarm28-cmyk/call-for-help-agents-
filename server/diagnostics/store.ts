import type { Pool } from 'pg';

export function redactDiagnostic(value: unknown) {
  if (typeof value !== 'string') return '';
  return value.slice(0, 2000)
    .replace(/Bearer\s+[^\s,]+/gi, 'Bearer [redacted]')
    .replace(/AIza[\w-]+/g, '[redacted-key]')
    .replace(/\+\d{7,15}/g, '[phone]')
    .replace(/(password|secret|token|api[_-]?key)\s*[:=]\s*[^\s,]+/gi, '$1=[redacted]');
}

export async function writeHeartbeat(pool: Pool, service: 'worker' | 'dispatcher', state: string, detail = '') {
  await pool.query(`INSERT INTO service_heartbeats(service,state,detail) VALUES ($1,$2,$3)
    ON CONFLICT(service) DO UPDATE SET state=EXCLUDED.state,detail=EXCLUDED.detail,seen_at=clock_timestamp()`,
  [service, state, redactDiagnostic(detail)]);
}

export async function diagnosticSnapshot(pool: Pool) {
  const [heartbeats, requests, calls, events] = await Promise.all([
    pool.query(`SELECT service,state,detail,seen_at AS "seenAt",
      (state <> 'stopped' AND seen_at > clock_timestamp()-interval '30 seconds') AS fresh FROM service_heartbeats`),
    pool.query(`SELECT r.id::text,r.service_type AS service,r.created_at AS "createdAt",
      (SELECT count(*)::int FROM request_providers p WHERE p.request_id=r.id AND p.expires_at>clock_timestamp()) AS providers,
      (SELECT j.status FROM scheduled_jobs j WHERE j.request_id=r.id ORDER BY j.id DESC LIMIT 1) AS "searchStatus"
      FROM service_requests r ORDER BY r.id DESC LIMIT 30`),
    pool.query(`SELECT c.id::text,c.request_id::text AS "requestId",c.status,
      CASE WHEN c.confirmation_booking_id IS NULL THEN 'collect_offer' ELSE 'confirmation' END AS purpose,
      c.started_at AS "startedAt",c.ended_at AS "endedAt",c.available_at AS "availableAt",
      (c.transcript IS NOT NULL) AS "hasTranscript",length(c.transcript) AS "transcriptLength",
      e.extraction_status AS extraction,e.attempt_count AS "extractionAttempts",e.extracted_at AS "extractedAt"
      FROM call_attempts c LEFT JOIN call_extractions e ON e.call_attempt_id=c.id ORDER BY c.id DESC LIMIT 100`),
    pool.query(`SELECT id::text,call_attempt_id::text AS "callAttemptId",stage,code,message,refs,source,created_at AS "createdAt"
      FROM call_diagnostic_events WHERE call_attempt_id IN (SELECT id FROM call_attempts ORDER BY id DESC LIMIT 100)
      ORDER BY id DESC LIMIT 500`),
  ]);
  return { updatedAt: new Date().toISOString(), heartbeats: heartbeats.rows,
    requests: requests.rows, calls: calls.rows, events: events.rows };
}
