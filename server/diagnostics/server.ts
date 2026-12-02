import 'dotenv/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import pg from 'pg';
import { diagnosticSnapshot } from './store';
import { maxInitialProvidersPerRequest } from '../call-limits';

if (!process.env.DATABASE_URL || (process.env.DIAGNOSTICS_PASSWORD?.length ?? 0) < 24) {
  throw new Error('DATABASE_URL and a DIAGNOSTICS_PASSWORD of at least 24 characters are required.');
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000 });
const app = express();
app.disable('x-powered-by');
const expected = 'Basic ' + Buffer.from(`${process.env.DIAGNOSTICS_USER ?? 'developer'}:${process.env.DIAGNOSTICS_PASSWORD}`).toString('base64');
const digest = (value: string) => createHash('sha256').update(value).digest();
app.use((req,res,next) => {
  res.set({ 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'" });
  if (!timingSafeEqual(digest(req.get('authorization') ?? ''),digest(expected))) {
    return res.set('WWW-Authenticate','Basic realm="Helpfully developer diagnostics"').sendStatus(401);
  }
  next();
});
async function probe(url: string) {
  const started = Date.now();
  try {
    const response = await fetch(url,{signal:AbortSignal.timeout(2500)});
    await response.body?.cancel();
    return { ready:response.ok,httpStatus:response.status,latencyMs:Date.now()-started };
  } catch { return { ready:false,httpStatus:null,latencyMs:Date.now()-started }; }
}
app.get('/status',async (_req,res) => {
  const [data,api,voice] = await Promise.all([diagnosticSnapshot(pool),
    probe(process.env.DIAGNOSTICS_API_URL ?? 'http://127.0.0.1:3001/api/health'),
    probe(process.env.DIAGNOSTICS_VOICE_URL ?? 'http://127.0.0.1:8081/')]);
  res.json({...data,probes:{api,voice},initialProviderLimit:maxInitialProvidersPerRequest,
    callingEnabled:process.env.TEST_CALLS_ENABLED === 'true'});
});
app.use(express.static(fileURLToPath(new URL('./public',import.meta.url)),{etag:false,lastModified:false}));
app.use((error: unknown,_req: express.Request,res: express.Response,_next: express.NextFunction) => {
  console.error('diagnostics_snapshot_failed');
  res.status(503).json({error:'Diagnostics database unavailable. Check the diagnostics container logs.'});
});
const server = app.listen(Number(process.env.DIAGNOSTICS_PORT ?? 3002),process.env.DIAGNOSTICS_HOST ?? '127.0.0.1',
  () => {
    const address=server.address();
    if (address && typeof address !== 'string') console.log(`Developer diagnostics listening at http://127.0.0.1:${address.port}`);
  });
const stop = () => server.close(() => { void pool.end(); });
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
