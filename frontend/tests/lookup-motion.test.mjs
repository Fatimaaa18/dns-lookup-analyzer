import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLookupMotion } from '../lookup-motion.js';

const setup = () => {
  const events = [];
  return { events, motion:createLookupMotion(event => events.push(event)) };
};

test('validated owner starts and immediately settles presentation without a timer', () => {
  const { events, motion } = setup(), request = new AbortController();
  assert.equal(motion.begin(request,{isDemo:true}),true);
  assert.equal(motion.owns(request),true);
  assert.deepEqual(events,[{pending:true,outcome:'pending',isDemo:true}]);
  assert.equal(motion.settle(request,'response'),true);
  assert.equal(motion.owns(request),false);
  assert.deepEqual(events.at(-1),{pending:false,outcome:'response',isDemo:true});
  request.abort(); assert.equal(events.length,2,'settled request listener was removed');
});

test('duplicate begin and repeated settlement are idempotent', () => {
  const { events, motion } = setup(), request = new AbortController();
  motion.begin(request);
  assert.equal(motion.begin(request),false);
  assert.equal(motion.settle(request,'failed'),true);
  assert.equal(motion.settle(request),false);
  assert.deepEqual(events.map(e=>e.outcome),['pending','failed']);
});

test('abort clears the pending state synchronously, including navigation and mode changes', () => {
  const { events, motion } = setup(), request = new AbortController();
  motion.begin(request); request.abort();
  assert.equal(motion.owns(request),false);
  assert.deepEqual(events.at(-1),{pending:false,outcome:'cancelled',isDemo:false});
  assert.equal(motion.settle(request,'response'),false);
});

test('replacement ownership prevents stale success, failure or abort affecting newer state', () => {
  const { events, motion } = setup(), first = new AbortController(), second = new AbortController();
  motion.begin(first); motion.begin(second,{isDemo:true});
  first.abort();
  assert.equal(motion.owns(first),false); assert.equal(motion.owns(second),true);
  assert.equal(motion.settle(first,'failed'),false);
  assert.equal(motion.settle(first,'response'),false);
  assert.deepEqual(events.map(e=>e.outcome),['pending','cancelled','pending']);
  motion.settle(second,'response'); assert.equal(events.at(-1).isDemo,true);
});

test('failed lookup allows retry immediately and preserves failure outcome', () => {
  const { events, motion } = setup(), first = new AbortController(), second = new AbortController();
  motion.begin(first); motion.settle(first,'failed'); motion.begin(second); motion.settle(second,'response');
  assert.deepEqual(events.map(e=>e.outcome),['pending','failed','pending','response']);
});

test('pre-aborted controller and destroyed motion never enter pending', () => {
  const { events, motion } = setup(), aborted = new AbortController();
  aborted.abort(); assert.equal(motion.begin(aborted),false); assert.deepEqual(events,[]);
  const request = new AbortController(); motion.begin(request); motion.destroy();
  request.abort(); assert.equal(events.length,2); assert.equal(events.at(-1).outcome,'cancelled');
  assert.equal(motion.begin(new AbortController()),false);
});
