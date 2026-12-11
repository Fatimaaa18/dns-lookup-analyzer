import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initSphere } from '../sphere.js';

/** Minimal platform doubles: tests exercise public lifecycle, not pixel artwork. */
function environment({ reduced = false, contextAvailable = true, dpr = 3 } = {}) {
  const previous = new Map();
  const listeners = () => {
    const events = new Map();
    return {
      events,
      addEventListener(type, callback) { events.set(type, callback); },
      removeEventListener(type, callback) { if (events.get(type) === callback) events.delete(type); },
      dispatch(type, value = {}) { events.get(type)?.(value); },
    };
  };
  const gradient = () => ({ addColorStop() {} });
  let framesDrawn = 0;
  const context = {
    setTransform() {}, clearRect() { framesDrawn += 1; },
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
    fill() {}, stroke() {}, drawImage() {},
    createRadialGradient: gradient, createLinearGradient: gradient,
  };
  const fallback = { hidden: false };
  const classes = new Set();
  const bounds = { left: 0, top: 0, width: 620, height: 580 };
  const stage = Object.assign(listeners(), {
    querySelector: () => fallback,
    classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) },
    getBoundingClientRect: () => bounds,
  });
  const canvas = {
    dataset: {}, parentElement: stage,
    getContext: () => contextAvailable ? context : null,
    getBoundingClientRect: () => bounds,
  };
  const label = { textContent: '' };
  const button = Object.assign(listeners(), {
    attrs: {}, disabled: false,
    setAttribute(name, value) { this.attrs[name] = value; },
    querySelector: () => label,
  });
  const preference = Object.assign(listeners(), { matches: reduced });
  const document = Object.assign(listeners(), {
    hidden: false,
    createElement: () => ({ getContext: () => context, width: 0, height: 0 }),
  });
  const window = Object.assign(listeners(), { devicePixelRatio: dpr, matchMedia: () => preference });
  const queued = new Map();
  let nextFrame = 1;
  let intersection;
  let resize;
  const globals = {
    window, document,
    requestAnimationFrame(callback) { const id = nextFrame++; queued.set(id, callback); return id; },
    cancelAnimationFrame(id) { queued.delete(id); },
    IntersectionObserver: class {
      constructor(callback) { intersection = this; this.callback = callback; }
      observe() {} disconnect() { this.disconnected = true; }
    },
    ResizeObserver: class {
      constructor(callback) { resize = this; this.callback = callback; }
      observe() {} disconnect() { this.disconnected = true; }
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  return {
    canvas, stage, button, label, fallback, classes, document, preference, bounds, queued,
    get framesDrawn() { return framesDrawn; },
    get intersection() { return intersection; }, get resize() { return resize; },
    tick(timestamp) {
      const callbacks = [...queued.values()]; queued.clear();
      for (const callback of callbacks) callback(timestamp);
    },
    restore() {
      for (const [name, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete globalThis[name];
      }
    },
  };
}

test('sphere caps resolution and render frequency, exposes measured diagnostics, and preserves controls', () => {
  const env = environment();
  let sphere;
  try {
    sphere = initSphere(env.canvas, { toggleButton: env.button });
    assert.equal(env.canvas.width, 1085);
    assert.equal(env.canvas.height, 1015);
    assert.equal(env.canvas.dataset.dpr, '1.75');
    assert.equal(env.canvas.dataset.motionState, 'running');
    assert.equal(env.canvas.dataset.ready, 'true');
    assert.equal(env.fallback.hidden, true);
    assert.equal(env.button.attrs['aria-pressed'], 'false');
    const initial = env.framesDrawn;
    for (let frame = 0; frame < 60; frame += 1) env.tick(frame * 1000 / 60);
    const drawn = env.framesDrawn - initial;
    assert.ok(drawn >= 28 && drawn <= 31, `30 fps cap: observed ${drawn} draws over 60 refreshes`);
    assert.ok(Number(env.canvas.dataset.renderCount) > 0);
    assert.ok(Number.isFinite(Number(env.canvas.dataset.renderMs)));
    sphere.pause();
    assert.equal(env.canvas.dataset.motionState, 'paused');
    assert.equal(env.button.attrs['aria-pressed'], 'true');
    assert.equal(env.label.textContent, 'Resume motion');
    assert.equal(env.queued.size, 0);
    env.button.dispatch('click');
    assert.equal(env.canvas.dataset.motionState, 'running');
    assert.equal(env.queued.size, 1);
  } finally { sphere?.destroy(); env.restore(); }
});

test('hidden tabs and offscreen canvases stop scheduling and drawing until visible', () => {
  const env = environment();
  let sphere;
  try {
    sphere = initSphere(env.canvas, { toggleButton: env.button });
    env.document.hidden = true;
    env.document.dispatch('visibilitychange');
    const count = env.framesDrawn;
    env.tick(1000);
    assert.equal(env.framesDrawn, count);
    assert.equal(env.queued.size, 0);
    assert.equal(env.canvas.dataset.motionState, 'hidden');
    env.document.hidden = false;
    env.document.dispatch('visibilitychange');
    assert.equal(env.queued.size, 1);
    env.intersection.callback([{ isIntersecting: false }]);
    assert.equal(env.canvas.dataset.motionState, 'offscreen');
    assert.equal(env.queued.size, 0);
    env.tick(2000);
    assert.equal(env.framesDrawn, count);
    env.intersection.callback([{ isIntersecting: true }]);
    env.tick(3000);
    assert.ok(env.framesDrawn > count);
    assert.equal(env.canvas.dataset.motionState, 'running');
  } finally { sphere?.destroy(); env.restore(); }
});

test('system reduced motion draws a still sculpture and cannot be overridden by resume', () => {
  const env = environment({ reduced: true });
  let sphere;
  try {
    sphere = initSphere(env.canvas, { toggleButton: env.button });
    assert.ok(env.framesDrawn > 0);
    assert.equal(env.canvas.dataset.motionState, 'reduced');
    assert.equal(env.button.disabled, true);
    assert.equal(env.label.textContent, 'Reduced motion');
    assert.equal(env.queued.size, 0);
    sphere.resume();
    assert.equal(env.queued.size, 0);
    env.preference.matches = false;
    env.preference.dispatch('change');
    assert.equal(env.button.disabled, false);
    assert.equal(env.queued.size, 1);
    env.preference.matches = true;
    env.preference.dispatch('change');
    assert.equal(env.queued.size, 0);
  } finally { sphere?.destroy(); env.restore(); }
});

test('a zero-size canvas pauses and resumes through resize without IntersectionObserver', () => {
  const env = environment();
  delete globalThis.IntersectionObserver;
  let sphere;
  try {
    sphere = initSphere(env.canvas, { toggleButton: env.button });
    assert.equal(env.queued.size, 1);
    env.bounds.width = 0;
    env.bounds.height = 0;
    env.resize.callback();
    const hiddenCount = env.framesDrawn;
    for (let frame = 0; frame < 60; frame += 1) env.tick(frame * 1000 / 60);
    assert.equal(env.queued.size, 0);
    assert.equal(env.framesDrawn, hiddenCount);
    assert.equal(env.canvas.dataset.motionState, 'offscreen');
    env.bounds.width = 320;
    env.bounds.height = 280;
    env.resize.callback();
    assert.equal(env.canvas.dataset.motionState, 'running');
    assert.equal(env.queued.size, 1);
    env.tick(2000);
    assert.ok(env.framesDrawn > hiddenCount);
  } finally { sphere?.destroy(); env.restore(); }
});

test('destroy removes listeners and restores the static fallback; unavailable Canvas leaves it visible', () => {
  const env = environment();
  try {
    const sphere = initSphere(env.canvas, { toggleButton: env.button });
    sphere.destroy();
    assert.equal(env.queued.size, 0);
    assert.equal(env.stage.events.size, 0);
    assert.equal(env.document.events.size, 0);
    assert.equal(env.preference.events.size, 0);
    assert.equal(env.button.events.size, 0);
    assert.equal(env.intersection.disconnected, true);
    assert.equal(env.resize.disconnected, true);
    assert.equal(env.fallback.hidden, false);
    assert.equal(env.classes.has('sphere-ready'), false);
    assert.deepEqual(env.canvas.dataset, {});
    sphere.resume();
    assert.equal(env.queued.size, 0);
  } finally { env.restore(); }

  const unavailable = environment({ contextAvailable: false });
  try {
    const sphere = initSphere(unavailable.canvas, { toggleButton: unavailable.button });
    assert.equal(unavailable.fallback.hidden, false);
    assert.equal(unavailable.button.disabled, true);
    assert.equal(unavailable.label.textContent, 'Static view');
    assert.equal(unavailable.queued.size, 0);
    sphere.pause(); sphere.resume(); sphere.destroy();
  } finally { unavailable.restore(); }
});

test('lookup convergence ramps on the existing capped loop and settlement resets immediately', () => {
  const env = environment();
  let sphere;
  try {
    sphere = initSphere(env.canvas, {toggleButton:env.button});
    sphere.setLookupPending(true);
    assert.equal(env.queued.size,1);
    assert.equal(env.canvas.dataset.lookupEnergy,'0.000');
    sphere.setLookupPending(false); // Fast response, no frame needed.
    assert.equal(env.canvas.dataset.lookupEnergy,'0.000');
    sphere.setLookupPending(true);
    const initial = env.framesDrawn;
    for(let i=0;i<66;i++) env.tick(i*1000/60);
    assert.ok(Number(env.canvas.dataset.lookupEnergy)>.5);
    assert.ok(env.framesDrawn-initial<=34);
    assert.equal(env.queued.size,1);
    sphere.setLookupPending(false);
    assert.equal(env.canvas.dataset.lookupEnergy,'0.000');
    sphere.setLookupPending(true);
    env.intersection.callback([{isIntersecting:false}]);
    assert.equal(env.queued.size,0);
    assert.equal(env.canvas.dataset.lookupEnergy,'0.000');
  } finally {sphere?.destroy();env.restore();}
});

test('pending lookup never overrides reduced motion or user-paused artwork', () => {
  const env = environment({reduced:true});
  let sphere;
  try {
    sphere=initSphere(env.canvas,{toggleButton:env.button});
    const count=env.framesDrawn;
    sphere.setLookupPending(true); env.tick(1000);
    assert.equal(env.framesDrawn,count); assert.equal(env.queued.size,0);
    assert.equal(env.canvas.dataset.lookupEnergy,'0.000');
    env.preference.matches=false;env.preference.dispatch('change');sphere.pause();
    sphere.setLookupPending(true);env.tick(2000);
    assert.equal(env.queued.size,0); assert.equal(env.canvas.dataset.lookupEnergy,'0.000');
    sphere.destroy();sphere.setLookupPending(true);assert.deepEqual(env.canvas.dataset,{});
  } finally {env.restore();}
});
