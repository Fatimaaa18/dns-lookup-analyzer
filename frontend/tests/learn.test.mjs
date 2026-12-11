// These tests verify lesson state, routing, and animation lifecycle. Pixel layout
// remains a separate browser check; the fixture intentionally does not render HTML.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initLearn } from '../learn.js';

class Element {
  attributes = new Map();
  listeners = new Map();
  dataset = {};
  style = { values: new Map(), setProperty(name, value) { this.values.set(name, value); } };
  hidden = false;
  transforms = 0;
  constructor(selector = '') {
    this.selector = selector;
    const classes = new Set();
    this.classList = {
      contains: name => classes.has(name),
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); }
    };
  }
  addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(fn); }
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
  emit(type, target = this) { for (const fn of this.listeners.get(type) || []) fn({ type, target }); }
  closest(selector) { return selector === this.selector ? this : null; }
  setAttribute(name, value) { this.attributes.set(name, value); if (name === 'transform') this.transforms++; }
  getAttribute(name) { return this.attributes.get(name); }
  get listenerCount() { return [...this.listeners.values()].reduce((count, set) => count + set.size, 0); }
}

function environment(t, { reduced = false, width = 1064 } = {}) {
  const globals = new Map(['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', 'IntersectionObserver', 'MutationObserver', 'ResizeObserver'].map(name => [name, globalThis[name]]));
  const frames = new Map();
  let sequence = 0;
  let clock = 1;
  const observers = {};
  function observer(type) {
    return class {
      disconnected = false;
      constructor(callback) { this.callback = callback; observers[type] = this; }
      observe() {}
      disconnect() { this.disconnected = true; }
      emit(entries) { this.callback(entries); }
    };
  }
  const doc = new Element();
  const win = new Element();
  const media = new Element();
  media.matches = reduced;
  win.matchMedia = () => media;
  win.innerWidth = width;
  const container = new Element();
  const fields = new Map();
  for (const selector of ['.learn-packet', '.learn-explanation', '.learn-lab', '[data-learn-play]', '[data-learn-next]', '[data-learn-reset]', '[data-learn-playback]', '[data-learn-tag]', '[data-learn-title]', '[data-learn-description]', '[data-learn-detail]']) fields.set(selector, new Element(selector));
  const diagram = new Element();
  const svg = new Element();
  diagram.clientWidth = width;
  diagram.querySelector = () => svg;
  fields.set('.learn-diagram', diagram);
  const nodes = Array.from({ length:5 }, () => new Element());
  const stages = nodes.map((_, index) => {
    const button = new Element('[data-learn-stage]');
    button.dataset.learnStage = String(index);
    button.parentElement = new Element();
    return button;
  });
  const connections = ['0-1', '1-0', '1-2', '2-1', '1-3', '3-1', '1-4', '4-1'].map(key => {
    const connection = new Element();
    connection.dataset.learnConnection = key;
    connection.paths = [new Element(), new Element()];
    connection.querySelectorAll = () => connection.paths;
    return connection;
  });
  container.querySelector = selector => fields.get(selector);
  container.querySelectorAll = selector => ({ '[data-learn-node]':nodes, '[data-learn-stage]':stages, '[data-learn-connection]':connections })[selector];
  globalThis.document = doc;
  globalThis.window = win;
  for (const type of ['Intersection', 'Mutation', 'Resize']) globalThis[`${type}Observer`] = win[`${type}Observer`] = observer(type);
  globalThis.requestAnimationFrame = fn => { frames.set(++sequence, fn); return sequence; };
  globalThis.cancelAnimationFrame = id => frames.delete(id);
  const lesson = initLearn(container);
  observers.Intersection.emit([{ isIntersecting:true }]);
  let disposed = false;
  function destroy() { if (!disposed) lesson.destroy(); disposed = true; }
  t.after(() => { destroy(); for (const [name, value] of globals) { if (value === undefined) delete globalThis[name]; else globalThis[name] = value; } });
  function advance(milliseconds) {
    const end = clock + milliseconds;
    while (clock < end) {
      clock += Math.min(1000 / 60, end - clock);
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach(callback => callback(clock));
    }
  }
  function click(target) { container.emit('click', typeof target === 'string' ? fields.get(target) : target); }
  return { container, diagram, svg, fields, nodes, stages, connections, doc, media, frames, observers, advance, click, destroy };
}

test('responsive lesson keeps all five native stages and reprojects the same nodes and routes', t => {
  const { container, diagram, svg, nodes, stages, connections, observers } = environment(t);
  assert.match(container.innerHTML, /this illustration does not trace your query/);
  assert.match(container.innerHTML, /Authoritative server/);
  assert.equal(svg.getAttribute('viewBox'), '0 0 1064 264');
  const wideTransform = nodes[4].getAttribute('transform');
  diagram.clientWidth = 290;
  observers.Resize.emit();
  assert.equal(svg.getAttribute('viewBox'), '0 0 420 464');
  assert.equal(diagram.classList.contains('is-compact'), true);
  assert.notEqual(nodes[4].getAttribute('transform'), wideTransform);
  for (const button of stages) {
    const label = button.parentElement.style.values;
    assert.ok(parseFloat(label.get('--stage-x')) > 0 && parseFloat(label.get('--stage-x')) < 100);
    assert.ok(parseFloat(label.get('--stage-y')) > 0 && parseFloat(label.get('--stage-y')) < 100);
  }
  for (const link of connections) {
    assert.equal(link.paths[0].getAttribute('d'), link.paths[1].getAttribute('d'));
    assert.ok(!/NaN|undefined/.test(link.paths[0].getAttribute('d')));
  }
  diagram.clientWidth = 1064;
  observers.Resize.emit();
  assert.equal(nodes[4].getAttribute('transform'), wideTransform);
});

test('referrals return through the recursive resolver and stage controls preserve their accessible state', t => {
  const { stages, connections, fields, click } = environment(t);
  const expected = [['0-1'], ['1-2'], ['2-1','1-3'], ['3-1','1-4'], ['4-1','1-0']];
  for (let index = 0; index < stages.length; index++) {
    click(stages[index]);
    assert.equal(stages[index].getAttribute('aria-pressed'), 'true');
    assert.equal(stages.filter(button => button.getAttribute('aria-pressed') === 'true').length, 1);
    assert.deepEqual(connections.filter(link => link.classList.contains('is-active')).map(link => link.dataset.learnConnection).sort(), expected[index].sort());
    assert.equal(fields.get('[data-learn-next]').disabled, index === 4);
  }
  assert.match(fields.get('[data-learn-description]').textContent, /recursive resolver returns the answer to the client/);
  click('[data-learn-reset]');
  assert.equal(stages[0].getAttribute('aria-pressed'), 'true');
  click('[data-learn-next]');
  assert.equal(stages[1].getAttribute('aria-pressed'), 'true');
});

test('educational playback caps packet painting at 30fps, resumes, completes, and replays', t => {
  const { fields, stages, frames, click, advance } = environment(t);
  const packet = fields.get('.learn-packet');
  packet.transforms = 0;
  click('[data-learn-play]');
  advance(1000);
  assert.ok(packet.transforms >= 28 && packet.transforms <= 31, `paint count: ${packet.transforms}`);
  assert.equal(frames.size, 1);
  click('[data-learn-play]');
  const stopped = packet.getAttribute('transform');
  advance(1000);
  assert.equal(packet.getAttribute('transform'), stopped);
  assert.equal(frames.size, 0);
  click('[data-learn-play]');
  advance(3000);
  assert.equal(stages[1].getAttribute('aria-pressed'), 'true');
  advance(15000);
  assert.equal(frames.size, 0);
  assert.match(fields.get('[data-learn-play]').innerHTML, /Replay the path/);
  assert.match(fields.get('[data-learn-playback]').textContent, /Conceptual path complete/);
  click('[data-learn-play]');
  assert.equal(stages[0].getAttribute('aria-pressed'), 'true');
});

test('hidden, offscreen, reduced-motion and destroyed lessons keep controls working without idle animation', t => {
  const { container, fields, stages, media, doc, frames, observers, click, advance, destroy } = environment(t, { reduced:true });
  const packet = fields.get('.learn-packet');
  packet.transforms = 0;
  click('[data-learn-play]');
  advance(1000);
  assert.equal(packet.transforms, 0, 'reduced motion does not paint travelling packets');
  advance(2500);
  assert.equal(stages[1].getAttribute('aria-pressed'), 'true');
  observers.Intersection.emit([{ isIntersecting:false }]);
  assert.equal(frames.size, 0);
  assert.equal(fields.get('[data-learn-play]').getAttribute('aria-pressed'), 'false');
  click('[data-learn-play]');
  doc.hidden = true;
  doc.emit('visibilitychange');
  assert.equal(frames.size, 0);
  doc.hidden = false;
  media.matches = false;
  fields.get('.learn-explanation').animate = () => { throw new Error('animation unsupported'); };
  assert.doesNotThrow(() => click(stages[3]));
  click('[data-learn-play]');
  container.hidden = true;
  observers.Mutation.emit();
  assert.equal(frames.size, 0);
  container.hidden = false;
  click('[data-learn-play]');
  destroy();
  assert.equal(frames.size, 0);
  assert.equal(container.listenerCount, 0);
  assert.equal(doc.listenerCount, 0);
  assert.equal(media.listenerCount, 0);
  for (const observer of Object.values(observers)) assert.equal(observer.disconnected, true);
});
