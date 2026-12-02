import assert from 'node:assert/strict';
import { startProcess, waitFor, type FlowContext } from './flow-helpers';

export async function testDiagnosticsFlow({ database,schema,baseUrl,env }: FlowContext) {
  const t=(name:string)=>`"${schema}".${name}`;
  const password='diagnostics-test-password-with-enough-length';
  const monitor=startProcess('../server/diagnostics/server.ts',{
    ...env,DIAGNOSTICS_PORT:'0',DIAGNOSTICS_HOST:'127.0.0.1',DIAGNOSTICS_USER:'developer',DIAGNOSTICS_PASSWORD:password,
    DIAGNOSTICS_API_URL:baseUrl+'/api/health',DIAGNOSTICS_VOICE_URL:'http://127.0.0.1:1/',
  });
  try {
    const url=await waitFor('developer diagnostics server',async()=>{
      monitor.check();return monitor.output().match(/Developer diagnostics listening at (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
    });
    assert.equal((await fetch(url+'/')).status,401);
    assert.equal((await fetch(url+'/status')).status,401);
    const headers={Authorization:'Basic '+Buffer.from('developer:'+password).toString('base64')};
    const page=await fetch(url+'/',{headers});
    assert.equal(page.status,200);
    assert.ok(page.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"));
    assert.match(await page.text(),/Developer diagnostics/);
    const post=(path:string,body:object,token=env.CALL_TRANSCRIPT_TOKEN)=>fetch(baseUrl+path,{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),
    });
    const pulse='/api/internal/diagnostics/heartbeat';
    assert.equal((await post(pulse,{service:'dispatcher',state:'waiting'},'wrong')).status,401);
    assert.equal((await post(pulse,{service:'anything',state:'waiting'})).status,400);
    assert.equal((await post(pulse,{service:'dispatcher',state:'waiting',detail:'Polling backend'})).status,204);
    const {rows:[request]}=await database.query<{id:string}>(`INSERT INTO ${t('service_requests')}
      (user_id,service_type,description,contact_name,contact_phone,service_address,preferred_date,preferred_time_window)
      SELECT id,'plumber','private description','Private name','+919999900001','private address',CURRENT_DATE+2,'any'
      FROM ${t('users')} WHERE email='provider-flow@example.test' RETURNING id`);
    const {rows:[call]}=await database.query<{id:string}>(`INSERT INTO ${t('call_attempts')}(request_id,google_place_id,status)
      VALUES ($1,'diagnostics-place','failed') RETURNING id`,[request.id]);
    const path=`/api/internal/call-attempts/${call.id}/diagnostics`;
    assert.equal((await post(path,{stage:'bogus'})).status,400);
    assert.equal((await post(path,{stage:'failure',code:'403',message:'SIP Forbidden +919999900001 token=secret-value',
      refs:{room:'call-test',dispatchId:'AD_test',sipCallId:'test-call@vobiz.invalid',password:'never-store'}})).status,201);
    const response=await fetch(url+'/status',{headers});
    assert.equal(response.status,200);
    const text=await response.text();const data=JSON.parse(text);
    assert.equal(data.probes.api.ready,true);
    assert.equal(data.probes.voice.ready,false);
    assert.equal(data.heartbeats.find((h:{service:string})=>h.service==='dispatcher').fresh,true);
    const event=data.events.find((e:{callAttemptId:string})=>e.callAttemptId===call.id);
    assert.equal(event.code,'403');assert.equal(event.refs.room,'call-test');
    for(const secret of ['+919999900001','secret-value','never-store','private address','Private name',password,env.CALL_TRANSCRIPT_TOKEN]) {
      assert.ok(!text.includes(secret),'Developer snapshot must not expose customer data or credentials.');
    }
    assert.equal((await database.query(`SELECT status FROM ${t('call_attempts')} WHERE id=$1`,[call.id])).rows[0].status,'failed');
    await database.query(`UPDATE ${t('service_heartbeats')} SET seen_at=clock_timestamp()-interval '1 minute' WHERE service='dispatcher'`);
    const stale=await(await fetch(url+'/status',{headers})).json();
    assert.equal(stale.heartbeats.find((h:{service:string})=>h.service==='dispatcher').fresh,false);
    console.log('PASS separate developer login, readiness probes, stale heartbeat detection, SIP evidence, and secret redaction; no call is triggered.');
  } finally {await monitor.stop();}
}
