import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { api, RECORD_TYPES, normalizeLookup } from '../api.js';
import { aggregateLookup, ALL_CONCURRENCY } from '../all-lookup.js';
import { buildConstellationModel, layoutConstellation, DOMAIN_SELECTION, selectConstellation } from '../constellation-model.js';
import { recordRdata } from '../record-utils.js';

const domain = 'example.com';
const values = {A:'192.0.2.1', AAAA:'2001:db8::1', MX:'10 mail.example.com', NS:'ns1.example.com', CNAME:'alias.example.com', TXT:'<img src=x onerror=alert(1)>', SOA:'ns1.example.com hostmaster.example.com (serial=2026010101, refresh=3600, retry=600, expire=86400, minimum=300)'};
const codes = {NXDOMAIN:404,NO_ANSWER:422,TIMEOUT:504,NO_NAMESERVERS:502,DNS_ERROR:502};
const raw = (type, code=null) => ({status:code?'error':'success',query:{domain,record_type:type,resolver:'192.0.2.53',resolver_source:'system',nameservers:['192.0.2.53'],timeout:5},response_time_ms:10+RECORD_TYPES.indexOf(type),records:code?[]:[{type,value:values[type],ttl:type==='TXT'?0:300}],analysis:{notes:[`Returned ${type}`]},history_id:100+RECORD_TYPES.indexOf(type),...(code?{error:{code,message:`${code} for ${type}`},message:`${code} for ${type}`}:{record_count:1,ttl:300})});
const json = (data,status=200)=>new Response(JSON.stringify(data),{status});
const response = (type,code=null)=>json(raw(type,code),code?codes[code]:200);
const origFetch=globalThis.fetch, origConfig=globalThis.DNS_ATLAS_CONFIG;
afterEach(()=>{globalThis.fetch=origFetch;globalThis.DNS_ATLAS_CONFIG=origConfig;api.setMode('demo');});
function live(fetch){api.setMode('live');globalThis.fetch=fetch;}
const typeOf = options => JSON.parse(options.body).record_type;
const nextTick = () => new Promise(resolve=>setImmediate(resolve));

test('live ALL sends only seven supported requests; preserves values, analysis, resolver metadata, zero TTL, and actual IDs',async()=>{
  const calls=[];live(async(path,options)=>{assert.equal(path,'/api/lookup');assert.equal(options.method,'POST');const body=JSON.parse(options.body);assert.equal(body.domain,domain);calls.push(body.record_type);return response(body.record_type);});
  const result=await api.lookup('EXAMPLE.COM.','ALL');
  assert.deepEqual(calls,RECORD_TYPES);assert.equal(result.status,'success');assert.equal(result.recordType,'ALL');assert.equal(result.isDemo,false);
  assert.equal(result.id,null);assert.equal(result.historyId,null);assert.equal(result.durationMs,null);assert.ok(result.elapsedMs>=0);
  assert.equal(result.records.length,7);assert.deepEqual(result.historyIds,RECORD_TYPES.map((_,i)=>100+i));
  assert.equal(result.aggregation.concurrency,1);assert.equal(result.aggregation.successful,7);
  for(const entry of result.aggregation.outcomes){const r=entry.result;assert.equal(r.recordType,entry.type);assert.deepEqual(r.query,raw(entry.type).query);assert.deepEqual(r.analysis,raw(entry.type).analysis);assert.equal(r.historyId,raw(entry.type).history_id);assert.equal(r.durationMs,raw(entry.type).response_time_ms);assert.equal(r.records[0].name,null);assert.equal(recordRdata(r.records[0]),values[entry.type]);assert.deepEqual(r.resolver.nameservers,['192.0.2.53']);assert.equal(result.recordStatus[entry.type].status,'success');}
  assert.equal(result.records.find(r=>r.type==='TXT').ttl,0);assert.equal(result.records.find(r=>r.type==='MX').priority,10);assert.equal(result.records.find(r=>r.type==='SOA').soa.serial,2026010101);
});

test('sequential pool dispatches one request at a time and retains order',async()=>{
  const held=new Map(),calls=[];let active=0,max=0;
  live((path,o)=>{const t=typeOf(o);calls.push(t);active++;max=Math.max(max,active);return new Promise(resolve=>held.set(t,()=>{active--;resolve(response(t));}));});
  const pending=api.lookup(domain,'ALL');assert.equal(ALL_CONCURRENCY,1);assert.equal(calls.length,1);assert.equal(active,1);
  for(let i=0;i<RECORD_TYPES.length;i++){const t=RECORD_TYPES[i];assert.deepEqual(calls,RECORD_TYPES.slice(0,i+1));assert.equal(active,1);assert.deepEqual([...held.keys()],[t]);await nextTick();assert.equal(calls.length,i+1);const finish=held.get(t);held.delete(t);finish();await nextTick();}
  const result=await pending;
  assert.equal(max,1);assert.equal(active,0);assert.deepEqual(result.records.map(r=>r.type),RECORD_TYPES);assert.deepEqual(result.aggregation.outcomes.map(r=>r.type),RECORD_TYPES);assert.equal(new Set(calls).size,7);
});

test('partial DNS results preserve NXDOMAIN, NO_ANSWER, timeout, DNS errors and history IDs',async()=>{
  const failures={AAAA:'NO_ANSWER',NS:'NXDOMAIN',TXT:'TIMEOUT',CNAME:'DNS_ERROR',SOA:'NO_NAMESERVERS'};live(async(_,o)=>response(typeOf(o),failures[typeOf(o)]));
  const r=await api.lookup(domain,'ALL');assert.equal(r.status,'partial');assert.deepEqual(r.records.map(x=>x.type),['A','MX']);assert.equal(r.aggregation.successful,2);assert.equal(r.aggregation.empty,1);assert.equal(r.aggregation.failed,4);assert.equal(r.historyIds.length,7);
  for(const entry of r.aggregation.outcomes.filter(x=>failures[x.type])){assert.equal(entry.result.error.code,failures[entry.type]);assert.equal(entry.result.httpStatus,codes[failures[entry.type]]);assert.equal(entry.requestError,null);assert.equal(entry.result.backendStatus,'error');}
  assert.equal(r.recordStatus.AAAA.status,'no_records');assert.equal(r.recordStatus.NS.status,'nxdomain');assert.equal(r.recordStatus.TXT.status,'timeout');
});

test('all successful empty outcomes are no_records, not a total failure',async()=>{live(async(_,o)=>response(typeOf(o),'NO_ANSWER'));const r=await api.lookup(domain,'ALL');assert.equal(r.status,'no_records');assert.equal(r.records.length,0);assert.equal(r.aggregation.empty,7);assert.equal(r.aggregation.failed,0);assert.equal(r.historyIds.length,7);});

test('mixed empty and failure outcomes without records remain partial',async()=>{live(async(_,o)=>response(typeOf(o),typeOf(o)==='A'?'NO_ANSWER':'TIMEOUT'));const r=await api.lookup(domain,'ALL');assert.equal(r.status,'partial');assert.equal(r.records.length,0);assert.equal(r.aggregation.empty,1);assert.equal(r.aggregation.failed,6);});

for(const [code,status] of [['NXDOMAIN','nxdomain'],['TIMEOUT','timeout'],['DNS_ERROR','error']])test(`all ${code} outcomes preserve the correct total failure status`,async()=>{live(async(_,o)=>response(typeOf(o),code));const r=await api.lookup(domain,'ALL');assert.equal(r.status,status);assert.equal(r.aggregation.failed,7);assert.equal(r.records.length,0);assert.equal(r.historyIds.length,7);assert.ok(r.aggregation.outcomes.every(x=>x.result.error.code===code));});

test('mixed total DNS and transport failures are error, not NXDOMAIN or an empty answer',async()=>{live(async(_,o)=>{if(typeOf(o)==='A')return response('A','NXDOMAIN');throw new TypeError('offline');});const r=await api.lookup(domain,'ALL');assert.equal(r.status,'error');assert.equal(r.aggregation.failed,7);assert.deepEqual(r.historyIds,[100]);assert.ok(r.aggregation.outcomes.slice(1).every(x=>x.requestError.code==='network'&&x.result===null));assert.equal(api.mode,'live');});

test('HTTP 500, invalid JSON and missing metadata remain distinct; no invented IDs or resolver timings',async()=>{
  live(async(_,o)=>{const type=typeOf(o);if(type==='AAAA')return json({status:'error',message:'Database failure'},500);if(type==='MX')return new Response('not json');if(type==='A'){const data=raw(type);delete data.history_id;delete data.response_time_ms;delete data.analysis;data.query={domain,record_type:type};data.records[0].ttl=null;return json(data);}return response(type);});
  const r=await api.lookup(domain,'ALL'),[a,aaaa,mx]=r.aggregation.outcomes;
  assert.equal(r.status,'partial');assert.equal(a.result.historyId,null);assert.equal(a.result.durationMs,null);assert.equal(a.result.resolver.address,'');assert.equal(a.result.records[0].ttl,null);assert.deepEqual(aaaa.requestError,{code:'http',message:'Database failure',httpStatus:500});assert.equal(mx.requestError.code,'invalid_response');assert.equal(r.historyIds.length,4);
});

test('response mismatch, wrong record type and server-labeled samples cannot enter live ALL',async()=>{
  live(async(_,o)=>{const type=typeOf(o);if(type==='A'){const a=raw(type);a.query.domain='another.example';return json(a);}if(type==='AAAA'){const a=raw(type);a.records=[{type:'A',value:'192.0.2.1',ttl:300}];return json(a);}if(type==='MX')return json({...raw(type),isDemo:true});return response(type);});
  const r=await api.lookup(domain,'ALL');assert.equal(r.status,'partial');assert.equal(r.records.length,4);assert.ok(r.aggregation.outcomes.slice(0,3).every(x=>x.requestError.code==='invalid_response'&&x.result===null));assert.equal(r.isDemo,false);
});

test('client timeout is distinct from structured backend timeout and releases worker slots',async()=>{
  globalThis.DNS_ATLAS_CONFIG={requestTimeoutMs:15};let active=0,max=0,calls=0;
  live(async(_,o)=>{calls++;const type=typeOf(o);if(type==='A')return response(type,'TIMEOUT');active++;max=Math.max(max,active);return new Promise((_,reject)=>o.signal.addEventListener('abort',()=>{active--;reject(new DOMException('cancelled','AbortError'));},{once:true}));});
  const r=await api.lookup(domain,'ALL');assert.equal(r.status,'timeout');assert.equal(calls,7);assert.equal(max,1);assert.equal(active,0);assert.equal(r.aggregation.outcomes[0].result.error.code,'TIMEOUT');assert.ok(r.aggregation.outcomes.slice(1).every(x=>x.requestError.code==='timeout'&&x.result===null));assert.deepEqual(r.historyIds,[100]);
});

test('pre-aborted aggregate dispatches zero requests',async()=>{let calls=0;live(async()=>{calls++;});const c=new AbortController();c.abort();await assert.rejects(api.lookup(domain,'ALL',{signal:c.signal}),e=>e.name==='AbortError');assert.equal(calls,0);});

test('abort rejects promptly, cancels active fetch signals, stops queued requests, ignores late responses',async()=>{
  const held=[],signals=[];live((_,o)=>{signals.push(o.signal);return new Promise(resolve=>held.push(()=>resolve(response(typeOf(o)))));});
  const c=new AbortController(),pending=api.lookup(domain,'ALL',{signal:c.signal});assert.equal(held.length,1);c.abort();await assert.rejects(pending,e=>e.name==='AbortError');assert.ok(signals.every(s=>s.aborted));held.forEach(resolve=>resolve());await nextTick();assert.equal(held.length,1);
  live(async(_,o)=>response(typeOf(o)));assert.equal((await api.lookup(domain,'A')).status,'success');
});

test('cancellation after some completion stops later queued tasks',async()=>{const held=[];live((_,o)=>new Promise(resolve=>held.push(()=>resolve(response(typeOf(o))))));const c=new AbortController(),pending=api.lookup(domain,'ALL',{signal:c.signal});held[0]();await nextTick();assert.equal(held.length,2);c.abort();await assert.rejects(pending,e=>e.name==='AbortError');held.slice(1).forEach(f=>f());await nextTick();assert.equal(held.length,2);});

test('overall elapsed time uses monotonic wall time, never summed resolver durations',async()=>{const clocks=[100,150];const r=await aggregateLookup(domain,RECORD_TYPES,async type=>normalizeLookup(raw(type)),{now:()=>clocks.shift()});assert.equal(r.elapsedMs,50);assert.equal(r.durationMs,null);assert.notEqual(r.elapsedMs,r.aggregation.outcomes.reduce((sum,x)=>sum+x.result.durationMs,0));});

test('combined seven-type constellation preserves all records, no collisions at supported widths',async()=>{
  live(async(_,o)=>{const type=typeOf(o),data=raw(type);data.records=Array.from({length:3},()=>({...data.records[0]}));data.record_count=3;return json(data);});const r=await api.lookup(domain,'ALL');const model=buildConstellationModel(r);assert.equal(model.records.length,21);assert.equal(model.populated.length,7);
  for(const width of [240,320,390,768,1024,1440])for(const state of [DOMAIN_SELECTION,selectConstellation(model,DOMAIN_SELECTION,{kind:'group',type:'SOA'})]){const layout=layoutConstellation(model,state,width);for(const [i,a] of layout.nodes.entries()){assert.ok(a.size>=44);assert.ok(a.x-a.size/2>=0&&a.x+a.size/2<=layout.width&&a.y-a.size/2>=0&&a.y+a.size/2<=layout.height);for(const b of layout.nodes.slice(i+1))assert.ok(Math.hypot(a.x-b.x,a.y-b.y)+.001>=(a.size+b.size)/2);}}
});

test('partial constellation has only actual returned groups; no fabricated nodes for empty or failed types',async()=>{live(async(_,o)=>response(typeOf(o),typeOf(o)==='A'?null:typeOf(o)==='TXT'?'NO_ANSWER':'TIMEOUT'));const model=buildConstellationModel(await api.lookup(domain,'ALL'));assert.deepEqual(model.populated.map(g=>g.type),['A']);assert.equal(model.byType.get('TXT').status,'no_records');assert.equal(model.byType.get('MX').status,'timeout');});

test('demo ALL has no network calls; live compare ALL, DNS ANY and invalid domains never issue requests',async()=>{let count=0;live(async()=>{count++;throw Error('unexpected request');});await assert.rejects(api.compare(domain,'ALL'),e=>e.code==='unsupported_live_all');await assert.rejects(api.lookup(domain,'ANY'),e=>e.code==='invalid_record_type');await assert.rejects(api.lookup('invalid','ALL'),e=>e.code==='invalid_domain');api.setMode('demo');const r=await api.lookup('seven.atlas.test','ALL');assert.equal(r.isDemo,true);assert.equal(r.records.length,12);assert.equal(count,0);});
