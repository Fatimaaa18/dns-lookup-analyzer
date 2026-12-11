// Run from the project root: node --test frontend/tests/api.test.mjs
// Uses only Node's standard library. All network responses are mocked.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  api, ApiError, validateDomain, normalizeLookup, normalizeCompare,
  normalizeHistory, normalizeHealth,
} from '../api.js';

const originalFetch = globalThis.fetch;
const originalConfig = globalThis.DNS_ATLAS_CONFIG;
const sampleRecord = { type: 'A', name: 'example.com', value: '192.0.2.1', ttl: 300 };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const codeIs = (code) => (error) => error instanceof ApiError && error.code === code;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalConfig === undefined) delete globalThis.DNS_ATLAS_CONFIG;
  else globalThis.DNS_ATLAS_CONFIG = originalConfig;
  api.setMode('demo');
});

test('normalizes domain casing, a trailing dot, and international domains', () => {
  assert.equal(validateDomain(' Example.COM. ').domain, 'example.com');
  assert.equal(validateDomain('bücher.de').domain, 'xn--bcher-kva.de');
});

test('rejects URLs, IP literals, empty labels, whitespace, and invalid label lengths', () => {
  for (const input of ['', 'localhost', 'https://example.com', 'example.com/path', 'a b.com',
    '192.0.2.1', '127.1', '0x7f000001', '[::1]', '-a.com', 'a-.com', 'a..com', 'a.123', `${'a'.repeat(64)}.com`]) {
    assert.equal(validateDomain(input).valid, false, input);
  }
});

test('adapts supported lookup schemas and preserves zero and unavailable metadata', () => {
  const result = normalizeLookup({ status: 'NOERROR', record_type: 'A', records: [{ ...sampleRecord, ttl: 0 }], duration_ms: 0 });
  assert.equal(result.status, 'success');
  assert.equal(result.durationMs, 0);
  assert.equal(result.records[0].ttl, 0);
  assert.equal(result.records[0].priority, null);
  assert.equal(result.queriedAt, null);
  assert.equal(result.recordStatus.MX.status, 'not_queried');
  assert.equal(result.isDemo, false);
});

test('record-level failures remain failures even if the outer request says success', () => {
  const partial = normalizeLookup({ status: 'success', records: {
    A: { status: 'ok', ttl: 300, records: ['192.0.2.1'] }, MX: { status: 'timeout', records: [] },
  } });
  assert.equal(partial.status, 'partial');
  assert.equal(partial.records[0].ttl, 300);
  assert.equal(partial.recordStatus.MX.status, 'timeout');
  assert.equal(partial.recordStatus.TXT.status, 'unknown');
  assert.equal(normalizeLookup({ status: 'success', record_type: 'MX', records: { MX: { status: 'timeout', records: [] } } }).status, 'timeout');
});

test('empty successful answers differ from NXDOMAIN and query failures', () => {
  assert.equal(normalizeLookup({ status: 'success', records: [] }).status, 'no_records');
  assert.equal(normalizeLookup({ status: 'NXDOMAIN' }).status, 'nxdomain');
  assert.equal(normalizeLookup({ status: 'SERVFAIL' }).status, 'error');
});

test('unsupported, unknown, and contradictory schemas reject with invalid_response', () => {
  for (const input of [{}, 'html', { status: 'success' }, { status: 'mystery', records: [] },
    { records: { unexpected: [] } }, { records: [{ type: 'A', value: {} }] },
    { status: 'no_records', records: [sampleRecord] }]) {
    assert.throws(() => normalizeLookup(input), codeIs('invalid_response'));
  }
  assert.throws(() => normalizeCompare({}), codeIs('invalid_response'));
  assert.throws(() => normalizeHistory([{ domain: 'example.com', status: 'success' }]), codeIs('invalid_response'));
});

test('comparison and history adapters retain missing timing and count information', () => {
  const comparison = normalizeCompare({ results: [{ name: 'Google', status: 'success', records: [sampleRecord], duration_ms: 18 }, { name: 'Quad9', status: 'timeout' }] });
  assert.equal(comparison.results[0].durationMs, 18);
  assert.equal(comparison.results[1].durationMs, null);
  const history = normalizeHistory([{ id: 0, domain: 'example.com', status: 'error' }]);
  assert.equal(history[0].id, '0');
  assert.equal(history[0].recordCount, null);
});

test('health metadata accepts status strings and healthy booleans without fabricating DNS health', () => {
  assert.equal(normalizeHealth({ status: 'ok' }).status, 'ok');
  assert.equal(normalizeHealth({ healthy: true }).status, 'healthy');
  assert.equal(normalizeHealth({ healthy: false }).status, 'unhealthy');
  assert.throws(() => normalizeHealth({}), codeIs('invalid_response'));
});

test('demonstration mode performs no network I/O and its history retrieves the sample', async () => {
  globalThis.fetch = () => { throw new Error('Unexpected network request'); };
  const result = await api.lookup('EXAMPLE.com', 'ALL');
  assert.equal(result.isDemo, true);
  assert.equal(result.records.length, 9);
  assert.equal(result.recordStatus.CNAME.status, 'no_records');
  assert.equal((await api.lookup('missing.test')).status, 'nxdomain');
  assert.equal((await api.lookup('example.com', 'CNAME')).status, 'no_records');
  assert.ok((await api.history({ query: 'example.com' })).some((entry) => entry.id === result.id));
  assert.deepEqual(await api.historyDetail(result.id), result);
  const comparison = await api.compare('atlas.test', 'A');
  assert.notEqual(comparison.results[0].records[0].value, comparison.results[2].records[0].value);
});

test('live lookup sends the proposed body and preserves an explicit server demo label', async () => {
  api.setMode('live');
  globalThis.DNS_ATLAS_CONFIG = { apiBaseUrl: 'https://api.example.test/' };
  let sent;
  globalThis.fetch = async (url, options) => { sent = { url, options }; return json({ status: 'ok', records: [sampleRecord], isDemo: true }); };
  const result = await api.lookup('example.com', 'A');
  assert.equal(sent.url, 'https://api.example.test/api/lookup');
  assert.equal(sent.options.method, 'POST');
  assert.deepEqual(JSON.parse(sent.options.body), { domain: 'example.com', record_type: 'A' });
  assert.equal(result.isDemo, true);
  assert.equal(api.mode, 'live');
  globalThis.fetch = async () => json({ status: 'ok', records: [sampleRecord] });
  assert.equal((await api.lookup('example.com', 'A')).isDemo, false);
});

test('network and HTTP failures never silently substitute demo results or change mode', async () => {
  api.setMode('live');
  globalThis.fetch = async () => { throw new TypeError('Network failure'); };
  await assert.rejects(api.lookup('example.com'), codeIs('network'));
  assert.equal(api.mode, 'live');
  globalThis.fetch = async () => json({ message: 'Service unavailable' }, 503);
  await assert.rejects(api.compare('example.com'), (error) => error.code === 'http' && error.status === 503);
  assert.equal(api.mode, 'live');
});

test('live HTML and unsupported JSON responses fail instead of becoming empty successful results', async () => {
  api.setMode('live');
  globalThis.fetch = async () => new Response('<html>Frontend fallback</html>');
  await assert.rejects(api.lookup('example.com'), codeIs('invalid_response'));
  globalThis.fetch = async () => json({ unrelated: 'payload' });
  await assert.rejects(api.lookup('example.com'), codeIs('invalid_response'));
});

test('request timeout and caller cancellation remain distinguishable', async () => {
  api.setMode('live');
  globalThis.DNS_ATLAS_CONFIG = { requestTimeoutMs: 5 };
  globalThis.fetch = (_, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
  });
  await assert.rejects(api.lookup('example.com'), codeIs('timeout'));
  globalThis.DNS_ATLAS_CONFIG = { requestTimeoutMs: 1000 };
  const controller = new AbortController();
  const pending = api.lookup('example.com', 'A', { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, (error) => error.name === 'AbortError');
  await assert.rejects(api.history({ signal: controller.signal }), (error) => error.name === 'AbortError');
});
