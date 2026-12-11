// Lifecycle contracts use a small DOM/animation fake. Real layout is verified in
// the browser; these tests exercise cancellation and accessibility state changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initMotion } from '../motion.js';

class Target {
  listeners = new Map();
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
  emit(type, properties = {}) {
    for (const listener of this.listeners.get(type) || []) listener({ type, target:this, ...properties });
  }
  get listenerCount() { return [...this.listeners.values()].reduce((sum, group) => sum + group.size, 0); }
}

class Style {
  overflow = '';
  boxSizing = '';
  properties = new Map();
  setProperty(name, value) { this.properties.set(name, value); }
  getPropertyValue(name) { return this.properties.get(name) || ''; }
  removeProperty(name) { this.properties.delete(name); }
}

class Animation {
  state = 'running';
  constructor() {
    this.finished = new Promise((resolve, reject) => { this.resolve = resolve; this.reject = reject; });
  }
  finish() { if (this.state === 'running') { this.state = 'finished'; this.resolve(); } }
  cancel() { if (this.state === 'running') this.reject(new Error('cancelled')); this.state = 'cancelled'; }
}

class Element {
  isConnected = true;
  hidden = false;
  style = new Style();
  attributes = new Map();
  animations = [];
  nodes = [];
  parent = null;
  constructor(classes = []) {
    const values = new Set(classes);
    this.classList = { add:value => values.add(value), remove:value => values.delete(value), contains:value => values.has(value) };
  }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  setAttribute(name, value) { this.attributes.set(name, value); }
  getClientRects() { return this.hidden ? [] : [this.getBoundingClientRect()]; }
  getBoundingClientRect() { return { left:0, top:0, width:100, height:40, right:100, bottom:40 }; }
  contains(target) { return target === this; }
  closest(selector) {
    if (selector === '[hidden]') return this.hidden ? this : this.parent?.closest(selector);
    if (selector.includes('.button-primary')) return this.classList.contains('button-primary') ? this : null;
    return null;
  }
  matches() { return false; }
  querySelector(selector) { return selector === '.record-detail' ? this.inner || null : null; }
  querySelectorAll() { return this.nodes; }
  animate(keyframes, options) {
    const animation = new Animation();
    animation.keyframes = keyframes;
    animation.options = options;
    this.animations.push(animation);
    return animation;
  }
}

function environment(t, { reduced = false, precise = true } = {}) {
  const doc = new Target();
  const win = new Target();
  const reducedQuery = Object.assign(new Target(), { matches:reduced });
  const preciseQuery = Object.assign(new Target(), { matches:precise });
  const frames = new Map();
  const timers = new Map();
  let sequence = 0;
  let clock = 0;
  doc.defaultView = win;
  doc.hidden = false;
  doc.querySelector = () => null;
  doc.querySelectorAll = () => [];
  win.matchMedia = query => query.includes('reduced') ? reducedQuery : preciseQuery;
  win.getComputedStyle = () => ({ paddingTop:'12px', paddingBottom:'12px', opacity:'1' });
  win.requestAnimationFrame = callback => { frames.set(++sequence, callback); return sequence; };
  win.cancelAnimationFrame = id => frames.delete(id);
  win.setTimeout = (callback, duration) => { timers.set(++sequence, { callback, duration }); return sequence; };
  win.clearTimeout = id => timers.delete(id);
  const priorDocument = globalThis.document;
  globalThis.document = doc;
  const motion = initMotion();
  t.after(() => { motion.destroy(); globalThis.document = priorDocument; });
  function frame() {
    const callbacks = [...frames.values()];
    frames.clear();
    clock += 16.667;
    callbacks.forEach(callback => callback(clock));
  }
  return { doc, win, motion, reducedQuery, preciseQuery, frames, timers, frame };
}

function disclosure() {
  const row = new Element();
  row.hidden = true;
  row.inner = new Element();
  row.inner.parent = row;
  const button = new Element();
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-label', 'Show details for TXT record 1');
  return { row, button, inner:row.inner };
}

test('reduced motion settles disclosure semantics immediately and never animates data', t => {
  const { motion, frames } = environment(t, { reduced:true });
  const { row, button, inner } = disclosure();
  assert.equal(motion.toggleDisclosure(row, button), true);
  assert.equal(row.hidden, false);
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.equal(button.getAttribute('aria-label'), 'Hide details for TXT record 1');
  motion.toggleDisclosure(row, button);
  assert.equal(row.hidden, true);
  assert.equal(button.getAttribute('aria-label'), 'Show details for TXT record 1');
  assert.equal(inner.animations.length, 0);
  const view = new Element();
  view.nodes = [new Element(['chart-fill'])];
  motion.viewChanged(view);
  assert.equal(view.animations.length, 0);
  assert.equal(view.nodes[0].animations.length, 0);
  assert.equal(frames.size, 0);
});

test('rapid disclosure reversals cancel stale completions without hiding the reopened row', async t => {
  const { motion } = environment(t);
  const { row, button, inner } = disclosure();
  motion.toggleDisclosure(row, button);
  const opening = inner.animations[0];
  motion.toggleDisclosure(row, button);
  const closing = inner.animations[1];
  assert.equal(opening.state, 'cancelled');
  assert.equal(row.hidden, false, 'closing stays rendered until its presentation completes');
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  motion.toggleDisclosure(row, button);
  assert.equal(closing.state, 'cancelled');
  inner.animations[2].finish();
  await Promise.resolve();
  assert.equal(row.hidden, false);
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.equal(inner.style.overflow, '');
  motion.toggleDisclosure(row, button);
  inner.animations[3].finish();
  await Promise.resolve();
  assert.equal(row.hidden, true);
  assert.equal(inner.style.boxSizing, '');
});

test('missing or failing Web Animations leaves disclosure controls fully functional', t => {
  const { motion } = environment(t);
  const { row, button, inner } = disclosure();
  inner.animate = undefined;
  motion.toggleDisclosure(row, button);
  assert.equal(row.hidden, false);
  motion.toggleDisclosure(row, button);
  assert.equal(row.hidden, true);
  inner.animate = () => { throw new Error('unsupported animation'); };
  motion.toggleDisclosure(row, button);
  assert.equal(row.hidden, false);
  assert.equal(inner.style.overflow, '');
  motion.toggleDisclosure(row, button);
  assert.equal(row.hidden, true);
});

test('refresh waits for hidden panels and uses returned chart width without changing it', t => {
  const { motion } = environment(t);
  const panel = new Element();
  panel.hidden = true;
  const chart = new Element(['chart-fill']);
  chart.parent = panel;
  chart.style.setProperty('--bar', '37.5%');
  panel.nodes = [chart];
  motion.refresh(panel);
  assert.equal(chart.animations.length, 0);
  panel.hidden = false;
  motion.refresh(panel);
  assert.equal(chart.animations.length, 1);
  assert.equal(chart.style.getPropertyValue('--bar'), '37.5%');
  assert.deepEqual(chart.animations[0].keyframes, [{ transform:'scaleX(0)' }, { transform:'scaleX(1)' }]);
  motion.refresh(panel);
  assert.equal(chart.animations.length, 1, 'the same visible data is revealed only once');
  panel.nodes = Array.from({ length:24 }, () => new Element(['reveal-row']));
  motion.refresh(panel);
  assert.ok(panel.nodes.every(node => node.animations[0].options.delay <= 140));
});

test('hidden tabs settle closing semantics and cancel view/reveal animations', t => {
  const { motion, doc } = environment(t);
  const first = new Element();
  motion.viewChanged(first);
  const second = new Element();
  motion.viewChanged(second);
  assert.equal(first.animations[0].state, 'cancelled');
  const { row, button, inner } = disclosure();
  motion.toggleDisclosure(row, button);
  motion.toggleDisclosure(row, button);
  doc.hidden = true;
  doc.emit('visibilitychange');
  assert.equal(row.hidden, true);
  assert.equal(inner.style.overflow, '');
  assert.equal(second.animations[0].state, 'cancelled');
});

test('magnetism schedules one frame at a time, stays within 3px and has no idle loop', t => {
  const { motion, doc, frames, frame, preciseQuery, reducedQuery } = environment(t);
  const button = new Element(['button-primary']);
  const event = { target:button, pointerType:'mouse', clientX:96, clientY:37 };
  for (let i = 0; i < 10; i++) doc.emit('pointermove', event);
  assert.equal(frames.size, 1);
  let count = 0;
  while (frames.size && count++ < 100) {
    frame();
    for (const axis of ['x','y']) assert.ok(Math.abs(parseFloat(button.style.getPropertyValue(`--magnet-${axis}`)) || 0) <= 3);
  }
  assert.ok(count < 100, 'the spring settles without an idle requestAnimationFrame loop');
  doc.emit('pointerout', { target:button, relatedTarget:null });
  while (frames.size && count++ < 200) frame();
  assert.equal(button.style.getPropertyValue('--magnet-x'), '');
  preciseQuery.matches = false;
  preciseQuery.emit('change');
  doc.emit('pointermove', event);
  assert.equal(frames.size, 0);
  preciseQuery.matches = true;
  doc.emit('pointermove', event);
  assert.equal(frames.size, 1);
  reducedQuery.matches = true;
  reducedQuery.emit('change');
  assert.equal(frames.size, 0);
  motion.destroy();
  assert.equal(doc.listenerCount, 0);
  assert.equal(reducedQuery.listenerCount, 0);
});

test('copy feedback preserves accessible names and destroy clears feedback timers', t => {
  const { motion, timers, win } = environment(t);
  const button = new Element();
  button.setAttribute('aria-label', 'Copy TXT record 1 value');
  motion.acknowledgeCopy(button);
  motion.acknowledgeCopy(button);
  assert.equal(timers.size, 1);
  assert.equal([...timers.values()][0].duration, 900);
  assert.equal(button.getAttribute('aria-label'), 'Copy TXT record 1 value');
  assert.equal(button.classList.contains('is-copied'), true);
  motion.destroy();
  assert.equal(timers.size, 0);
  assert.equal(button.classList.contains('is-copied'), false);
  assert.equal(win.listenerCount, 0);
  motion.acknowledgeCopy(button);
  assert.equal(timers.size, 0);
});

test('lookup result reveal starts readable and staggers only presentation', t => {
  const {motion}=environment(t);
  const result=new Element(), row=new Element(['reveal-row']);result.nodes=[row];
  motion.viewChanged(result,{lookupResponse:true});
  assert.equal(result.animations[0].keyframes[0].opacity,.94);
  assert.equal(row.animations[0].keyframes[0].opacity,.9);
  assert.equal(result.animations[0].options.duration,260);
  assert.equal(row.animations[0].options.duration,290);
});

test('returned DNS failure skips lookup result entrance', t => {
  const {motion}=environment(t);
  const result=new Element(), row=new Element(['reveal-row']);result.nodes=[row];
  motion.viewChanged(result,{lookupResponse:true,immediate:true});
  assert.equal(result.animations.length,0);assert.equal(row.animations.length,0);
  motion.refresh(result);assert.equal(row.animations.length,0);
});

test('navigating away interrupts outstanding lookup-specific row reveals', t => {
  const {motion}=environment(t);
  const result=new Element(), row=new Element(['reveal-row']); result.nodes=[row];
  motion.viewChanged(result,{lookupResponse:true});
  motion.viewChanged(new Element());
  assert.equal(result.animations[0].state,'cancelled');
  assert.equal(row.animations[0].state,'cancelled');
});
