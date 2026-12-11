import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTTLModel, createLabTicker, MAX_TTL, EVENT_LIMIT } from '../ttl-model.js';

function setup(initialTTL=60) {
  let time=1000;
  const model=createTTLModel({initialTTL,now:()=>time});
  return { model, elapse(ms) { time+=ms; }, time(ms) { time=ms; } };
}
test('lab starts cold, paused and isolated with no simulated queries',()=>{
  const {model}=setup(); const s=model.read();
  assert.deepEqual([s.cacheState,s.running,s.elapsed,s.remaining,s.percent,s.hits,s.misses,s.events.length],['empty',false,0,0,0,0,0,0]);
  assert.equal(s.storedTTL,null);
});
test('cold miss initializes cache at configured TTL and elapsed time',()=>{
  const {model}=setup(90);model.advance(11);const s=model.query();
  assert.deepEqual([s.cacheState,s.remaining,s.percent,s.storedTTL,s.storedAt,s.misses,s.hits],['valid',90,100,90,11,1,0]);
  assert.deepEqual(s.events,[{id:1,kind:'miss',at:11,ttl:90}]);
});
test('repeated hits never reset the stored lifetime',()=>{
  const {model}=setup(60);model.query();model.advance(20);let s=model.query();
  assert.equal(s.remaining,40);assert.equal(s.storedAt,0);assert.equal(s.percent,40/60*100);
  for(let i=0;i<4;i++)s=model.query();
  assert.deepEqual([s.hits,s.misses,s.remaining,s.events.length],[5,1,40,6]);
});
test('expiration at exact TTL boundary precedes a same-time miss',()=>{
  const {model}=setup(10);model.query();model.advance(10);let s=model.read();
  assert.equal(s.cacheState,'expired');assert.equal(s.remaining,0);assert.equal(s.percent,0);
  assert.deepEqual(s.events.at(-1),{id:2,kind:'expired',at:10,ttl:10});
  s=model.query();assert.equal(s.cacheState,'valid');assert.equal(s.remaining,10);assert.equal(s.misses,2);
  assert.deepEqual(s.events.map(e=>e.kind),['miss','expired','miss']);
});
test('a delayed sample logs one expiration at the actual simulated boundary',()=>{
  const {model,elapse}=setup(5);model.query();model.play();elapse(17023);
  let s=model.read();assert.equal(s.elapsed,17.023);assert.equal(s.cacheState,'expired');assert.equal(s.events.at(-1).at,5);
  elapse(3000);s=model.read();assert.equal(s.events.filter(e=>e.kind==='expired').length,1);
});
test('zero TTL never produces a reusable cached answer',()=>{
  const {model}=setup(0);let s=model.query();assert.equal(s.cacheState,'zero');assert.equal(s.storedAt,null);
  s=model.query();assert.deepEqual([s.remaining,s.percent,s.hits,s.misses,s.events.length],[0,0,0,2,2]);
  assert.ok(s.events.every(e=>e.kind==='miss'&&e.ttl===0));
});
test('configuration changes apply only on next miss, including zero changes',()=>{
  const {model}=setup(60);model.query();model.advance(25);let s=model.setTTL(0);
  assert.deepEqual([s.configuredTTL,s.storedTTL,s.remaining],[0,60,35]);
  s=model.query();assert.equal(s.hits,1);assert.equal(s.remaining,35);
  model.advance(35);s=model.query();assert.equal(s.cacheState,'zero');assert.equal(s.misses,2);
  model.setTTL(120);s=model.query();assert.equal(s.remaining,120);assert.equal(s.misses,3);
});
test('play/pause/resume use elapsed clock not tick counts and preserve manual adjustments',()=>{
  const {model,elapse}=setup();model.query();model.play();elapse(2400);
  assert.equal(model.pause().remaining,57.6);elapse(30000);assert.equal(model.read().elapsed,2.4);
  model.advance(8);model.play();elapse(300);assert.equal(model.read().elapsed,10.7);
  model.advance(5);elapse(100);assert.equal(model.pause().elapsed,15.8);
});
test('many fractional clock samples do not accumulate countdown drift',()=>{
  const {model,time}=setup(1);model.query();model.play();
  for(let i=1;i<=1000;i++){time(1000+i);model.read();}
  const s=model.read();assert.equal(s.elapsed,1);assert.equal(s.cacheState,'expired');assert.equal(s.events.at(-1).at,1);
});
test('repeated play/pause are idempotent, a regressing injected clock does not rewind',()=>{
  const {model,time}=setup();model.play();time(2100);assert.equal(model.play().elapsed,1.1);
  time(2000);assert.equal(model.read().elapsed,1.1);assert.equal(model.pause().elapsed,1.1);assert.equal(model.pause().elapsed,1.1);
});
test('reset pauses, clears cache/counters/events, and retains configured TTL',()=>{
  const {model,elapse}=setup();model.query();model.play();model.setTTL(123);elapse(3000);
  const s=model.reset();assert.deepEqual([s.configuredTTL,s.elapsed,s.running,s.cacheState,s.hits,s.misses,s.sequence,s.events.length],[123,0,false,'empty',0,0,0,0]);
  elapse(100000);assert.equal(model.query().remaining,123);
});
test('invalid TTL/time input is rejected without mutation',()=>{
  const {model}=setup();model.query();const before=model.read();
  for(const invalid of [-1,NaN,Infinity,1.5,MAX_TTL+1,'5']){assert.throws(()=>model.setTTL(invalid),RangeError);assert.throws(()=>model.advance(invalid),RangeError);}
  assert.deepEqual(model.read(),before);
  assert.equal(model.setTTL(MAX_TTL).configuredTTL,MAX_TTL);
});
test('bounded timeline preserves exact counters and model snapshots cannot mutate state',()=>{
  const {model}=setup();for(let i=0;i<EVENT_LIMIT+10;i++)model.query();
  const s=model.read();assert.equal(s.events.length,EVENT_LIMIT);assert.equal(s.hits,EVENT_LIMIT+9);assert.equal(s.misses,1);
  s.events[0].kind='bad';s.events.pop();assert.equal(model.read().events.length,EVENT_LIMIT);assert.equal(model.read().events[0].kind,'hit');
});
test('independent models do not share cache or event state',()=>{
  const a=setup().model,b=setup().model;a.query();a.advance(4);assert.equal(b.read().cacheState,'empty');assert.equal(b.read().events.length,0);
});
test('one display timer, cancelled on hidden/navigation/pause; stale queued callbacks inert',()=>{
  const jobs=new Map();let id=0,paints=0,old;
  const ticker=createLabTicker({tick:()=>paints++,schedule(fn,ms){assert.equal(ms,200);jobs.set(++id,fn);return id;},cancel(key){jobs.delete(key);}});
  ticker.setActive(true);ticker.setActive(true);assert.equal(jobs.size,1);old=jobs.get(1);old();assert.equal(paints,1);
  ticker.setActive(false);assert.equal(jobs.size,0);assert.equal(ticker.active,false);old();assert.equal(paints,1);
  ticker.setActive(true);assert.equal(jobs.size,1);old();jobs.get(2)();assert.equal(paints,2);
  ticker.destroy();ticker.setActive(true);assert.equal(jobs.size,0);assert.equal(ticker.active,false);
});
