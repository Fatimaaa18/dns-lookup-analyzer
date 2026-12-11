import {test,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {api,normalizeLookup,normalizeHistory,normalizeCompare,RECORD_TYPES} from '../api.js';
import {recordRdata,recordSignature,parseSOA} from '../record-utils.js';
import {buildConstellationModel,layoutConstellation,DOMAIN_SELECTION,selectConstellation} from '../constellation-model.js';
import {demoLookup} from '../fixtures.js';

// Contract-shaped fixtures from backend/routes, dns_lookup, resolver_comparison and history.
const originalFetch=globalThis.fetch, originalConfig=globalThis.DNS_ATLAS_CONFIG;
afterEach(()=>{globalThis.fetch=originalFetch;globalThis.DNS_ATLAS_CONFIG=originalConfig;api.setMode('demo');});
const domain='example.com';
const values={A:'192.0.2.1',AAAA:'2001:db8::1',MX:'10 mail.example.com',NS:'ns1.example.com',TXT:'<img src=x onerror=alert(1)>',CNAME:'target.example.com',SOA:'ns1.example.com hostmaster.example.com (serial=2026010101, refresh=3600, retry=600, expire=86400, minimum=300)'};
const query=type=>({domain,record_type:type,resolver:'192.0.2.53',resolver_source:'system',nameservers:['192.0.2.53'],timeout:5});
const success=type=>({status:'success',query:query(type),response_time_ms:12.5,ttl:300,record_count:1,records:[{type,value:values[type],ttl:300}],analysis:{status:'success',record_count:1,notes:['Backend note'],min_ttl:300,max_ttl:300,ttl_category:'standard'},history_id:42});
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
const failure=(code,type='A')=>({status:'error',message:code+' from resolver',error:{code,message:code+' from resolver'},query:query(type),response_time_ms:5,records:[],analysis:{status:'error',notes:['Resolver did not return records']},history_id:73});

for(const type of ['A','AAAA','MX','NS','TXT','CNAME','SOA'])test(`Flask lookup envelope: ${type}`,()=>{
  const raw=success(type),out=normalizeLookup(raw);
  assert.equal(out.domain,domain);assert.equal(out.recordType,type);assert.equal(out.status,'success');assert.equal(out.durationMs,12.5);assert.equal(out.historyId,42);assert.equal(out.id,'42');
  assert.deepEqual(out.query,raw.query);assert.deepEqual(out.analysis,raw.analysis);assert.equal(out.resolver.name,'System resolver');assert.equal(out.resolver.address,'192.0.2.53');assert.deepEqual(out.resolver.nameservers,['192.0.2.53']);
  assert.equal(out.records[0].name,null);assert.equal(out.records[0].ttl,300);assert.equal(recordRdata(out.records[0]),values[type]);assert.equal(out.queriedAt,null);
  for(const other of RECORD_TYPES)assert.equal(out.recordStatus[other].status,other===type?'success':'not_queried');
});
test('MX preference is parsed once; exact raw RDATA and comparison preserved',()=>{
  const r=normalizeLookup(success('MX')).records[0];assert.equal(r.value,'mail.example.com');assert.equal(r.priority,10);assert.equal(r.rawRdata,'10 mail.example.com');assert.equal(recordRdata(r),'10 mail.example.com');
  assert.equal(recordSignature(r),recordSignature({type:'MX',name:null,value:'MAIL.EXAMPLE.COM.',priority:10}));
  const raw=success('MX');raw.records=[{type:'MX',value:'0 ',ttl:0}];const n=normalizeLookup(raw).records[0];assert.equal(n.priority,0);assert.equal(n.value,'');assert.equal(recordRdata(n),'0 ');assert.equal(n.ttl,0);
});
test('SOA fields preserve backend format without inventing missing values',()=>{
 const r=normalizeLookup(success('SOA')).records[0];assert.deepEqual(r.soa,{primary:'ns1.example.com',contact:'hostmaster.example.com',serial:2026010101,refresh:3600,retry:600,expire:86400,minimum:300});assert.equal(parseSOA('unformatted value'),null);assert.equal(recordRdata(r),values.SOA);
});
test('missing query metadata stays missing; system token is not an IP',()=>{
 const raw=success('A');raw.query={domain,record_type:'A',resolver:'system'};raw.records=[{type:'A',value:values.A,ttl:null}];delete raw.response_time_ms;delete raw.history_id;delete raw.analysis;const r=normalizeLookup(raw);assert.equal(r.resolver.address,'');assert.equal(r.resolver.nameservers,null);assert.equal(r.records[0].ttl,null);assert.equal(r.historyId,null);assert.equal(r.analysis,null);assert.equal(r.durationMs,null);
});
for(const [code,status,http] of [['NXDOMAIN','nxdomain',404],['NO_ANSWER','no_records',422],['NO_NAMESERVERS','error',502],['DNS_ERROR','error',502],['TIMEOUT','timeout',504]])test(`structured ${code} survives HTTP ${http}`,async()=>{
 api.setMode('live');const raw=failure(code);globalThis.fetch=async()=>json(raw,http);const r=await api.lookup(domain,'A');assert.equal(r.status,status);assert.equal(r.backendStatus,'error');assert.equal(r.httpStatus,http);assert.deepEqual(r.error,raw.error);assert.deepEqual(r.analysis,raw.analysis);assert.equal(r.historyId,73);assert.equal(r.isDemo,false);assert.equal(r.recordStatus.AAAA.status,'not_queried');
});
test('structured HTTP acceptance is endpoint, status, domain, type and envelope specific',async()=>{
 api.setMode('live');for(const [body,http] of [[{message:'database failure'},500],[failure('NXDOMAIN'),502],[{...failure('NXDOMAIN'),query:{...query('A'),domain:'other.com'}},404],[{...failure('NXDOMAIN'),history_id:null},404],[{...failure('NXDOMAIN'),query:query('MX')},404]]){globalThis.fetch=async()=>json(body,http);await assert.rejects(api.lookup(domain,'A'),e=>e.code==='http');}
 globalThis.fetch=async()=>json(failure('NXDOMAIN'),404);await assert.rejects(api.historyDetail(73),e=>e.code==='http');await assert.rejects(api.compare(domain,'A'),e=>e.code==='http');
});
test('history summary fields unknown and saved detail unwrapped with real ID and timestamp',async()=>{
 api.setMode('live');const created_at='2026-01-01T12:00:00+00:00';const item={id:42,domain,record_type:'MX',resolver:'system',response_time_ms:12,created_at};const raw={status:'success',count:1,items:[item]};const list=normalizeHistory(raw);assert.equal(list[0].status,'unknown');assert.equal(list[0].recordCount,null);assert.equal(list[0].queriedAt,created_at);
 let calls=0;globalThis.fetch=async()=>{calls++;return json(raw)};assert.equal((await api.history({status:'success'})).length,0);assert.equal((await api.history({status:'unknown'})).length,1);assert.equal(calls,2);
 const saved={...item,status:'error',record_count:0,records:[],analysis:{notes:[]},error:{code:'NO_ANSWER',message:'No answer'}};globalThis.fetch=async()=>json({status:'success',item:saved});const r=await api.historyDetail(42);assert.equal(r.status,'no_records');assert.equal(r.backendStatus,'error');assert.equal(r.historyId,42);assert.equal(r.queriedAt,created_at);assert.deepEqual(r.error,saved.error);assert.deepEqual(r.analysis,saved.analysis);assert.equal(r.httpStatus,null);
});
const entry=(name,resolver,status='success',time=10,error=null)=>({name,resolver,status,response_time_ms:time,ttl:status==='success'?300:null,record_count:status==='success'?1:0,records:status==='success'?[{type:'MX',value:values.MX,ttl:300}]:[],error});
test('comparison preserves actual names, IPs, errors and backend summary for partial and total failure',()=>{
 for(const results of [[entry('Google','8.8.8.8'),entry('Cloudflare','1.1.1.1','error',1,{code:'NO_ANSWER',message:'empty'}),entry('Quad9','9.9.9.9','success',null)],[entry('Google','8.8.8.8','error',1,{code:'TIMEOUT',message:'timed out'})]]){
 const count=results.filter(r=>r.status==='success').length,summary={total_resolvers:results.length,successful_resolvers:count,failed_resolvers:results.length-count,consistent_answers:false,fastest_resolver:count?'8.8.8.8':null};const out=normalizeCompare({status:count?'success':'error',query:{domain,record_type:'MX',resolvers:results.map(r=>r.resolver)},results,summary});assert.deepEqual(out.summary,summary);assert.equal(out.domain,domain);assert.equal(out.recordType,'MX');assert.equal(out.results[0].address,'8.8.8.8');assert.equal(out.results[0].name,'Google');assert.equal(out.results[0].backendStatus,results[0].status);assert.equal(out.backendStatus,count?'success':'error');assert.equal(out.results.filter(r=>r.backendStatus==='success'&&r.durationMs!=null).length,count?1:0);}
});
test('all-success comparison keeps consistent_answers true and missing timings',()=>{
 const raw={status:'success',query:{domain,record_type:'MX'},results:[entry('Google','8.8.8.8','success',null),entry('Quad9','9.9.9.9')],summary:{total_resolvers:2,successful_resolvers:2,failed_resolvers:0,consistent_answers:true,fastest_resolver:'9.9.9.9'}};const out=normalizeCompare(raw);assert.equal(out.summary.consistent_answers,true);assert.equal(out.results[0].durationMs,null);assert.equal(recordRdata(out.results[0].records[0]),values.MX);
});
test('live default A; live comparison ALL and ANY blocked, demo ALL still seven types',async()=>{
 api.setMode('live');let requests=[];globalThis.fetch=async(url,o)=>{requests.push([url,JSON.parse(o.body)]);return json(success('A'));};await api.lookup(domain);assert.equal(requests[0][1].record_type,'A');await assert.rejects(api.compare(domain,'ALL'),e=>e.code==='unsupported_live_all');await assert.rejects(api.lookup(domain,'ANY'),e=>e.code==='invalid_record_type');assert.equal(requests.length,1);api.setMode('demo');const demo=await api.lookup('seven.atlas.test','ALL');assert.equal(new Set(demo.records.map(r=>r.type)).size,7);assert.equal(requests.length,1);
});
test('late fetch settlement after caller abort is rejected, even when fetch ignores abort',async()=>{
 api.setMode('live');let settle;globalThis.fetch=()=>new Promise(r=>settle=r);const c=new AbortController();const pending=api.lookup(domain,'A',{signal:c.signal});c.abort();settle(json(success('A')));await assert.rejects(pending,e=>e.name==='AbortError');
});
test('malformed JSON, HTTP 400, network failure and health are separate outcomes',async()=>{
 api.setMode('live');globalThis.fetch=async()=>new Response('not JSON');await assert.rejects(api.lookup(domain,'A'),e=>e.code==='invalid_response');globalThis.fetch=async()=>json({status:'error',message:'Invalid request'},400);await assert.rejects(api.lookup(domain,'A'),e=>e.code==='http'&&e.status===400);globalThis.fetch=async()=>{throw new TypeError('offline')};await assert.rejects(api.lookup(domain,'A'),e=>e.code==='network');globalThis.fetch=async()=>json({status:'ok',service:'dns-lookup-analyzer'});assert.equal((await api.health()).status,'ok');assert.equal(api.mode,'live');
});
test('all seven populated groups, three leaves each, no collision at compact and wide geometries',()=>{
 const records=RECORD_TYPES.flatMap(type=>Array.from({length:3},()=>({type,value:values[type],ttl:0})));const model=buildConstellationModel(normalizeLookup({domain,record_type:'ALL',status:'success',records}));assert.equal(model.populated.length,7);
 for(const width of [240,276,300,320,390,500,589,590,650,768,1024,1440])for(const state of [DOMAIN_SELECTION,selectConstellation(model,DOMAIN_SELECTION,{kind:'group',type:'SOA'})]){const layout=layoutConstellation(model,state,width);for(const [i,a] of layout.nodes.entries()){const r=a.size/2;assert.ok(a.size>=44&&a.x-r>=0&&a.y-r>=0&&a.x+r<=layout.width&&a.y+r<=layout.height,`${width}: ${a.key} bounds`);for(const b of layout.nodes.slice(i+1))assert.ok(Math.hypot(a.x-b.x,a.y-b.y)+.001>=r+b.size/2,`${width}: ${a.key} and ${b.key}`);}}
 assert.equal(buildConstellationModel(demoLookup('seven.atlas.test','ALL')).populated.length,7);
});
