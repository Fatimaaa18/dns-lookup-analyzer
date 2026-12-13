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

test('live lookup and compare reject ALL without issuing requests and accept single types including SOA', async () => {
  api.setMode('live');
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    return json({});
  };

  await assert.rejects(api.lookup('example.com', 'ALL'), codeIs('invalid_record_type'));
  await assert.rejects(api.compare('example.com', 'ALL'), codeIs('invalid_record_type'));
  assert.equal(fetchCalled, false);

  let sentBody;
  globalThis.fetch = async (_, options) => {
    sentBody = JSON.parse(options.body);
    return json({
      status: 'success',
      query: {
        domain: 'example.com',
        record_type: 'SOA',
        resolver: '8.8.8.8',
        resolver_source: 'custom',
        nameservers: ['8.8.8.8'],
        timeout: 5.0,
      },
      response_time_ms: 19.4,
      ttl: 3600,
      record_count: 1,
      records: [{
        type: 'SOA',
        value: 'ns1.example.com hostmaster.example.com (serial=1, refresh=7200, retry=900, expire=1209600, minimum=300)',
        ttl: 3600,
      }],
      analysis: { status: 'success', record_count: 1, notes: [] },
      history_id: 7,
    });
  };

  const result = await api.lookup('example.com', 'SOA');
  assert.deepEqual(sentBody, { domain: 'example.com', record_type: 'SOA' });
  assert.equal(result.id, '7');
  assert.equal(result.historyId, '7');
  assert.equal(result.domain, 'example.com');
  assert.equal(result.recordType, 'SOA');
  assert.equal(result.resolver.name, 'Google Public DNS');
  assert.equal(result.resolver.address, '8.8.8.8');
  assert.equal(result.recordStatus.SOA.status, 'success');
});

test('live lookup normalizes structured DNS error payloads while rejecting HTTP validation/server errors', async () => {
  api.setMode('live');

  globalThis.fetch = async () => json({
    status: 'error',
    message: "Domain 'missing.example' does not exist (NXDOMAIN).",
    error: { code: 'NXDOMAIN', message: "Domain 'missing.example' does not exist (NXDOMAIN)." },
    query: { domain: 'missing.example', record_type: 'A', resolver: '8.8.8.8', resolver_source: 'custom' },
    response_time_ms: 18.2,
    records: [],
    analysis: { status: 'error', error_code: 'NXDOMAIN', summary: 'Failed with NXDOMAIN.', notes: ['Check spelling.'] },
    history_id: 11,
  }, 404);

  const nxdomain = await api.lookup('missing.example', 'A');
  assert.equal(nxdomain.status, 'nxdomain');
  assert.equal(nxdomain.domain, 'missing.example');
  assert.equal(nxdomain.id, '11');
  assert.equal(nxdomain.historyId, '11');
  assert.equal(nxdomain.resolver.address, '8.8.8.8');
  assert.equal(nxdomain.error.code, 'NXDOMAIN');
  assert.equal(nxdomain.analysis.error_code, 'NXDOMAIN');
  assert.equal(nxdomain.isDemo, false);

  globalThis.fetch = async () => json({
    status: 'error',
    message: "No AAAA records found for 'example.com' (NoAnswer).",
    error: { code: 'NO_ANSWER', message: "No AAAA records found for 'example.com' (NoAnswer)." },
    query: { domain: 'example.com', record_type: 'AAAA', resolver: '1.1.1.1', resolver_source: 'custom' },
    response_time_ms: 12.0,
    records: [],
    analysis: { status: 'error', error_code: 'NO_ANSWER', notes: [] },
    history_id: 12,
  }, 422);
  assert.equal((await api.lookup('example.com', 'AAAA')).status, 'no_records');

  globalThis.fetch = async () => json({
    status: 'error',
    message: 'DNS query timed out.',
    error: { code: 'TIMEOUT', message: 'DNS query timed out.' },
    query: { domain: 'example.com', record_type: 'A', resolver: '8.8.8.8', resolver_source: 'custom' },
    response_time_ms: 5000.0,
    records: [],
    analysis: { status: 'error', error_code: 'TIMEOUT', notes: [] },
    history_id: 13,
  }, 504);
  assert.equal((await api.lookup('example.com', 'A')).status, 'timeout');

  globalThis.fetch = async () => json({ status: 'error', message: "Field 'domain' is required." }, 400);
  await assert.rejects(api.lookup('example.com', 'A'), (err) => err.code === 'http' && err.status === 400);

  globalThis.fetch = async () => json({ status: 'error', message: 'Failed to save DNS lookup history.' }, 500);
  await assert.rejects(api.lookup('example.com', 'A'), (err) => err.code === 'http' && err.status === 500);
});

test('live history list preserves entries when summary status and record_count are omitted', async () => {
  api.setMode('live');
  globalThis.fetch = async () => json({
    status: 'success',
    count: 1,
    items: [
      {
        id: 4,
        domain: 'example.com',
        record_type: 'A',
        resolver: '8.8.8.8',
        response_time_ms: 24.5,
        created_at: '2026-12-09T17:00:00Z',
      },
    ],
  });

  const items = await api.history();
  assert.equal(items.length, 1);
  assert.deepEqual(items[0], {
    id: '4',
    domain: 'example.com',
    recordType: 'A',
    resolver: '8.8.8.8',
    queriedAt: '2026-12-09T17:00:00Z',
    status: 'unknown',
    recordCount: null,
    durationMs: 24.5,
    isDemo: false,
  });

  assert.throws(
    () => normalizeHistory([{ id: 1, domain: 'example.com', status: 'bogus_status' }]),
    codeIs('invalid_response'),
  );
});

test('live history detail unwraps {status, item} for both saved successful and failed lookups', async () => {
  api.setMode('live');
  globalThis.fetch = async () => json({
    status: 'success',
    item: {
      id: 9,
      domain: 'example.com',
      record_type: 'A',
      resolver: '8.8.8.8',
      status: 'success',
      response_time_ms: 24.5,
      record_count: 1,
      records: [{ type: 'A', value: '93.184.216.34', ttl: 3600 }],
      analysis: { record_count: 1, min_ttl: 3600, max_ttl: 3600, ttl_category: 'standard', notes: [] },
      error: null,
      created_at: '2026-12-09T17:00:00Z',
    },
  });

  const successItem = await api.historyDetail(9);
  assert.equal(successItem.id, '9');
  assert.equal(successItem.domain, 'example.com');
  assert.equal(successItem.recordType, 'A');
  assert.equal(successItem.status, 'success');
  assert.equal(successItem.resolver.name, 'Google Public DNS');
  assert.equal(successItem.resolver.address, '8.8.8.8');
  assert.equal(successItem.durationMs, 24.5);
  assert.equal(successItem.records[0].value, '93.184.216.34');

  globalThis.fetch = async () => json({
    status: 'success',
    item: {
      id: 10,
      domain: 'missing.example',
      record_type: 'A',
      resolver: '1.1.1.1',
      status: 'error',
      response_time_ms: 15.0,
      record_count: 0,
      records: [],
      analysis: { error_code: 'NXDOMAIN', notes: [] },
      error: { code: 'NXDOMAIN', message: "Domain 'missing.example' does not exist (NXDOMAIN)." },
      created_at: '2026-12-09T17:05:00Z',
    },
  });

  const errorItem = await api.historyDetail(10);
  assert.equal(errorItem.id, '10');
  assert.equal(errorItem.status, 'nxdomain');
  assert.equal(errorItem.resolver.address, '1.1.1.1');
  assert.equal(errorItem.error.code, 'NXDOMAIN');
  assert.match(errorItem.message, /NXDOMAIN/);
});

test('live resolver comparison maps resolver IP to address while preserving provider name and error statuses', async () => {
  api.setMode('live');
  globalThis.fetch = async () => json({
    status: 'success',
    query: {
      domain: 'example.com',
      record_type: 'A',
      resolvers: ['1.1.1.1', '8.8.8.8', '9.9.9.9'],
      timeout: 5.0,
    },
    results: [
      {
        name: 'Cloudflare',
        resolver: '1.1.1.1',
        status: 'success',
        response_time_ms: 14.2,
        ttl: 3600,
        record_count: 1,
        records: [{ type: 'A', value: '93.184.216.34', ttl: 3600 }],
        error: null,
      },
      {
        name: 'Quad9',
        resolver: '9.9.9.9',
        status: 'error',
        response_time_ms: 5000.0,
        ttl: null,
        record_count: 0,
        records: [],
        error: { code: 'TIMEOUT', message: 'Timed out.' },
      },
    ],
    summary: {
      total_resolvers: 2,
      successful_resolvers: 1,
      failed_resolvers: 1,
      consistent_answers: false,
      fastest_resolver: '1.1.1.1',
    },
  });

  const comparison = await api.compare('example.com', 'A');
  assert.equal(comparison.domain, 'example.com');
  assert.equal(comparison.recordType, 'A');
  assert.equal(comparison.results[0].name, 'Cloudflare');
  assert.equal(comparison.results[0].address, '1.1.1.1');
  assert.equal(comparison.results[0].status, 'success');
  assert.equal(comparison.results[1].name, 'Quad9');
  assert.equal(comparison.results[1].address, '9.9.9.9');
  assert.equal(comparison.results[1].status, 'timeout');
  assert.equal(comparison.results[1].message, 'Timed out.');
  assert.equal(comparison.summary.fastest_resolver, '1.1.1.1');
});

test('accepts underscore-prefixed DNS labels while preserving validation safeguards', () => {
  assert.deepEqual(validateDomain(' _dmarc.EXAMPLE.com. '), {
    valid: true,
    domain: '_dmarc.example.com',
    error: null,
  });
  assert.deepEqual(validateDomain('_sip._tcp.example.org'), {
    valid: true,
    domain: '_sip._tcp.example.org',
    error: null,
  });
  assert.equal(validateDomain('-_bad.example.com').valid, false);
  assert.equal(validateDomain('_bad-.example.com').valid, false);
});

test('live history does not filter out entries with unknown summary status', async () => {
  api.setMode('live');
  globalThis.fetch = async () => json({
    status: 'success',
    count: 1,
    items: [
      {
        id: 15,
        domain: 'example.com',
        record_type: 'TXT',
        resolver: '8.8.8.8',
        response_time_ms: 16.0,
        created_at: '2026-12-13T08:00:00Z',
      },
    ],
  });

  const items = await api.history({ status: 'success' });
  assert.equal(items.length, 1);
  assert.equal(items[0].id, '15');
  assert.equal(items[0].status, 'unknown');
});
