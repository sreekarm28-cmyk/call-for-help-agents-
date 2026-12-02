const $ = (id) => document.getElementById(id);
let snapshot = null;
let selected = null;
let timer;
let loading = false;
const stamp = (value) => value ? new Date(value).toLocaleString() : '—';
function node(tag,text,cls) {
  const result=document.createElement(tag);
  if(text!=null) result.textContent=String(text);
  if(cls) result.className=cls;
  return result;
}
function service(name,ready,status,detail) {
  const card=node('article',null,'service');
  card.dataset.ready=String(ready);
  card.append(node('h2',name),node('strong',status),node('p',detail));
  return card;
}
function renderTimeline() {
  const call=snapshot?.calls.find((item)=>item.id===selected);
  $('timeline').replaceChildren(); $('refs').textContent='';
  if(!call) {$('timeline').append(node('li','Select a call to inspect its progress.'));return;}
  $('detail-title').textContent=`Attempt #${call.id} · Request #${call.requestId}`;
  const events=snapshot.events.filter((event)=>event.callAttemptId===call.id).reverse();
  const rows=[{createdAt:call.availableAt,stage:'Queued / available for dispatch',message:''}];
  if(call.startedAt) rows.push({createdAt:call.startedAt,stage:'Backend claimed the attempt',message:''});
  rows.push(...events);
  if(call.endedAt) rows.push({createdAt:call.endedAt,stage:`Saved outcome: ${call.status}`,message:''});
  if(call.hasTranscript) rows.push({createdAt:call.extractedAt,stage:`Transcript saved (${call.transcriptLength} characters) · extraction ${call.extraction ?? 'not queued'}`,message:''});
  rows.sort((a,b)=>Date.parse(a.createdAt??0)-Date.parse(b.createdAt??0));
  for(const event of rows) {
    const li=node('li'); const time=node('time',stamp(event.createdAt));
    if(event.createdAt) time.dateTime=event.createdAt;
    li.append(time,node('strong',event.stage+(event.code?` · ${event.code}`:'')),node('div',event.message));
    if(event.source==='imported_log') li.append(node('small','Historical evidence imported from Docker logs.'));
    $('timeline').append(li);
  }
  const refs=Object.assign({},...events.map((event)=>event.refs));
  $('refs').textContent=Object.keys(refs).length ? JSON.stringify(refs,null,2) : 'No external call identifiers were captured for this attempt.';
}
function renderCalls() {
  if(!snapshot) return;
  const requestId=$('request').value;
  const calls=snapshot.calls.filter((call)=>!requestId||call.requestId===requestId);
  $('calls').replaceChildren(); $('empty').hidden=calls.length>0;
  const request=snapshot.requests.find((item)=>item.id===requestId);
  $('request-summary').textContent=request ? `${request.service} · search ${request.searchStatus??'not started'} · ${request.providers} unexpired providers · created ${stamp(request.createdAt)}` : 'Latest 100 attempts across the latest requests.';
  if(!calls.some((call)=>call.id===selected)) selected=calls[0]?.id??null;
  for(const call of calls) {
    const row=node('tr');row.dataset.selected=String(call.id===selected);
    const cell=node('td');const button=node('button',`#${call.id}`);button.type='button';
    button.onclick=()=>{selected=call.id;renderCalls();};cell.append(button);row.append(cell);
    row.append(node('td',`#${call.requestId}`),node('td',call.purpose.replaceAll('_',' ')));
    const status=node('td');const badge=node('span',call.status.replaceAll('_',' '),'badge');badge.dataset.status=call.status;status.append(badge);row.append(status);
    row.append(node('td',`${call.hasTranscript?`${call.transcriptLength} characters`:'No transcript'} / ${call.extraction??'not started'}`));
    const error=snapshot.events.find((event)=>event.callAttemptId===call.id&&event.stage==='failure');
    row.append(node('td',error?`${error.code??'Error'} · ${error.message}`:call.status==='failed'?'Failed; no structured error captured for this older attempt.':'—'));
    $('calls').append(row);
  }
  renderTimeline();
}
function render() {
  const beats=new Map(snapshot.heartbeats.map((item)=>[item.service,item]));
  const heartbeatCard=(key,label)=>{const beat=beats.get(key);const ready=!!beat?.fresh&&beat.state!=='error';
    return service(label,ready,ready?beat.state:beat?.fresh?'Error':'Offline / stale',
      `${beat?.detail||'No current heartbeat'}${beat?` · last seen ${stamp(beat.seenAt)}`:''}`);};
  $('services').replaceChildren(service('API + database',snapshot.probes.api.ready,snapshot.probes.api.ready?'Ready':'Unavailable',`HTTP ${snapshot.probes.api.httpStatus??'unreachable'} · ${snapshot.probes.api.latencyMs} ms`),
    heartbeatCard('worker','Search / extraction worker'),heartbeatCard('dispatcher','Call dispatcher'),
    service('LiveKit voice agent',snapshot.probes.voice.ready,snapshot.probes.voice.ready?'Registered / ready':'Unavailable / unregistered',`HTTP ${snapshot.probes.voice.httpStatus??'unreachable'} · readiness probe`));
  $('configuration').textContent=`Calling ${snapshot.callingEnabled?'enabled':'disabled'} · initial outreach cap ${snapshot.initialProviderLimit} providers per request.`;
  const value=$('request').value;
  $('request').replaceChildren(node('option','All recent requests'));
  $('request').firstChild.value='';
  for(const item of snapshot.requests) {const option=node('option',`#${item.id} · ${item.service}`);option.value=item.id;$('request').append(option);}
  $('request').value=value;
  $('updated').textContent=`Updated ${stamp(snapshot.updatedAt)} · auto-refresh 3s`;
  renderCalls();
}
async function refresh() {
  if(loading) return;
  clearTimeout(timer);loading=true;
  try {
    const response=await fetch('/status',{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(!response.ok) throw new Error(response.status===401?'Developer login required. Reload this page.':'Diagnostics unavailable. Previous values may be stale.');
    snapshot=await response.json();$('error').hidden=true;render();
  } catch(error) {$('error').hidden=false;$('error').textContent=error.message||'Connection lost. Previous values may be stale.';}
  finally {loading=false;timer=setTimeout(refresh,3000);}
}
$('refresh').onclick=refresh;$('request').onchange=renderCalls;
refresh();
