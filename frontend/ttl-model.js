/** Atlas Lab: one positive DNS answer, one monotonic simulation clock.
 * No DNS records, network requests, storage, or DOM access. Time is seconds;
 * the injected monotonic clock returns milliseconds. */
export const MAX_TTL = 86400; // teaching control limit, not a DNS protocol limit
export const EVENT_LIMIT = 40;

function wholeSeconds(value, label) {
  if (!Number.isInteger(value) || value < 0 || value > MAX_TTL) {
    throw new RangeError(`${label} must be a whole number from 0 to ${MAX_TTL} seconds.`);
  }
  return value;
}

export function createTTLModel({ now = () => performance.now(), initialTTL = 60 } = {}) {
  let configuredTTL = wholeSeconds(initialTTL, 'TTL');
  let elapsedMs = 0, baseMs = 0, running = false, anchor = null;
  let cache = null, lastFill = null, hits = 0, misses = 0, sequence = 0;
  let events = [];

  function log(kind, at, ttl) {
    events.push({ id: ++sequence, kind, at, ttl });
    if (events.length > EVENT_LIMIT) events.shift();
  }
  function expire() {
    if (cache && elapsedMs >= cache.atMs + cache.ttl * 1000) {
      log('expired', (cache.atMs + cache.ttl * 1000) / 1000, cache.ttl);
      cache = null;
    }
  }
  function sync() {
    if (running) {
      elapsedMs = Math.max(elapsedMs, baseMs + Math.max(0, now() - anchor));
    }
    expire();
  }
  function snapshot() {
    const remaining = cache ? Math.max(0, (cache.atMs + cache.ttl * 1000 - elapsedMs) / 1000) : 0;
    return {
      configuredTTL, elapsed: elapsedMs / 1000, running,
      cacheState: cache ? 'valid' : !lastFill ? 'empty' : lastFill.ttl === 0 ? 'zero' : 'expired',
      storedTTL: lastFill?.ttl ?? null,
      storedAt: cache ? cache.atMs / 1000 : null,
      remaining, percent: cache ? remaining / cache.ttl * 100 : 0,
      hits, misses, events: events.map(event => ({ ...event })), sequence,
    };
  }
  function read() { sync(); return snapshot(); }
  function setTTL(value) {
    const next = wholeSeconds(value, 'TTL');
    sync(); configuredTTL = next; return snapshot();
  }
  function play() {
    if (!running) { baseMs = elapsedMs; anchor = now(); running = true; }
    return read();
  }
  function pause() {
    sync(); running = false; anchor = null; return snapshot();
  }
  function advance(seconds) {
    const delta = wholeSeconds(seconds, 'Elapsed-time adjustment');
    sync(); elapsedMs += delta * 1000; baseMs += delta * 1000; expire(); return snapshot();
  }
  function query() {
    sync();
    if (cache) {
      hits++;
      // A hit reuses the answer; it NEVER renews its original expiry time.
      log('hit', elapsedMs / 1000, (cache.atMs + cache.ttl * 1000 - elapsedMs) / 1000);
    } else {
      misses++;
      lastFill = { atMs: elapsedMs, ttl: configuredTTL };
      // Zero TTL answers are returned to this simulated client only.
      cache = configuredTTL > 0 ? { ...lastFill } : null;
      log('miss', elapsedMs / 1000, configuredTTL);
    }
    return snapshot();
  }
  function reset() {
    elapsedMs = 0; baseMs = 0; running = false; anchor = null; cache = null; lastFill = null;
    hits = 0; misses = 0; sequence = 0; events = [];
    // Keep the learner's selected TTL for the next experiment.
    return snapshot();
  }
  return { read, setTTL, play, pause, advance, query, reset };
}

/** A single cancellable display sampler. The model, not this interval, owns time.
 * Guard queued callbacks with an identity token so old timers cannot repaint. */
export function createLabTicker({ tick, schedule = setInterval, cancel = clearInterval, interval = 200 }) {
  let handle = null, token = null, destroyed = false;
  function stop() {
    token = null;
    if (handle !== null) cancel(handle);
    handle = null;
  }
  function setActive(active) {
    if (destroyed || !active) { stop(); return; }
    if (handle !== null) return;
    const owner = {};
    token = owner;
    handle = schedule(() => { if (!destroyed && token === owner) tick(); }, interval);
  }
  return { setActive, destroy() { destroyed = true; stop(); }, get active() { return handle !== null; } };
}
