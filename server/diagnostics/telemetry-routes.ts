import { json, type Express, type RequestHandler } from 'express';
import type { Pool } from 'pg';
import { redactDiagnostic, writeHeartbeat } from './store';

const stages = new Set(['dispatched','agent_started','dialing','connected','failure','transcript_saved']);
export function registerTelemetryRoutes(app: Express, pool: Pool, authenticate: RequestHandler) {
  app.post('/api/internal/diagnostics/heartbeat', authenticate, json({ limit: '4kb' }), async (req, res) => {
    const { service, state, detail } = req.body ?? {};
    if (service !== 'dispatcher' || !['ready','waiting','busy','error','stopped'].includes(state)) return res.sendStatus(400);
    await writeHeartbeat(pool, service, state, redactDiagnostic(detail));
    return res.sendStatus(204);
  });
  app.post('/api/internal/call-attempts/:id/diagnostics', authenticate, json({ limit: '8kb' }), async (req, res) => {
    const { id } = req.params;
    const { stage, code, message, refs } = req.body ?? {};
    if (typeof id !== 'string' || !/^[1-9]\d{0,18}$/.test(id) || BigInt(id)>9223372036854775807n || !stages.has(stage) ||
        (code != null && (typeof code !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(code)))) return res.sendStatus(400);
    const safeRefs: Record<string,string> = {};
    for (const key of ['room','dispatchId','jobId','sipCallId']) {
      if (typeof refs?.[key] === 'string' && /^[A-Za-z0-9_.:@/\-]{1,180}$/.test(refs[key])) safeRefs[key] = refs[key];
    }
    const result = await pool.query(`INSERT INTO call_diagnostic_events(call_attempt_id,stage,code,message,refs)
      SELECT id,$2,$3,$4,$5 FROM call_attempts WHERE id=$1 RETURNING id`,
    [id,stage,code ?? null,redactDiagnostic(message),safeRefs]);
    return res.sendStatus(result.rowCount ? 201 : 404);
  });
}
