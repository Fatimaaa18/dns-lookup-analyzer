/**
 * Explicitly fabricated demonstration fixtures. These are NOT live DNS records.
 * Address values use documentation ranges. This module does no DNS or network I/O.
 */
export const RECORD_TYPES = Object.freeze(['A', 'AAAA', 'MX', 'NS', 'CNAME', 'TXT', 'SOA']);

export const DEMO_RESOLVERS = Object.freeze([
  { id: 'google', name: 'Google Public DNS', address: '8.8.8.8', durationMs: 28.4 },
  { id: 'cloudflare', name: 'Cloudflare DNS', address: '1.1.1.1', durationMs: 18.7 },
  { id: 'quad9', name: 'Quad9 DNS', address: '9.9.9.9', durationMs: 36.2 },
]);

const clone = (value) => JSON.parse(JSON.stringify(value));
let sequence = 100;

function record(type, name, value, ttl, priority = null) {
  return { type, name, value, ttl, priority };
}

function recordsFor(domain) {
  const alias = domain === 'atlas.test' || domain === 'seven.atlas.test';
  const owner = alias ? 'edge.atlas.test' : domain;
  const records = [
    record('A', owner, '192.0.2.10', 300),
    record('A', owner, '192.0.2.11', 300),
    record('AAAA', owner, '2001:db8:85a3:0:0:8a2e:370:7334', 300),
    record('MX', owner, 'mx1.example.net.', 3600, 10),
    record('MX', owner, 'mx2.example.net.', 3600, 20),
    record('NS', owner, 'ns1.example.net.', 86400),
    record('NS', owner, 'ns2.example.net.', 86400),
    record('TXT', owner, 'v=spf1 include:_spf.example.net -all', 3600),
    record('TXT', owner, 'atlas-demo-verification=illustrative-data-only', 600),
  ];
  if (domain === 'example.org') {
    records[0].value = '198.51.100.24';
    records[1].value = '198.51.100.25';
    records[2].value = '2001:db8:abcd:12:34:56:78:90';
  }
  if (alias) {
    records.push(record('CNAME', domain, 'edge.atlas.test.', 1800));
    records.push(record('TXT', '_verification.edge.atlas.test',
      'dns-atlas-demonstration=This deliberately long sample text record exercises wrapping and copying in the DNS Atlas interface. It is illustrative test data, not a real verification token or a live DNS response. Segment two continues to ensure that long record values remain accessible on narrow screens without horizontal page overflow.', 7200));
  }
  // Preserve the original sample scenarios; this dedicated sample includes all seven types.
  if (domain === 'seven.atlas.test') records.push(record('SOA', domain, 'ns1.example.net hostmaster.example.net (serial=2026121101, refresh=3600, retry=600, expire=86400, minimum=300)', 300));
  return records;
}

export function demoLookup(domain, recordType = 'ALL', options = {}) {
  const failure = {
    'empty.test': ['no_records', 'This demonstration query completed, but no records of the requested type were returned.'],
    'missing.test': ['nxdomain', 'Demonstration response: this domain does not exist (NXDOMAIN).'],
    'timeout.test': ['timeout', 'Demonstration response: the DNS resolver did not answer within its query deadline.'],
    'failure.test': ['error', 'Demonstration response: the resolver returned SERVFAIL.'],
  }[domain];
  const records = failure ? [] : recordsFor(domain).filter((item) => recordType === 'ALL' || item.type === recordType);
  const status = failure?.[0] || (records.length ? 'success' : 'no_records');
  const id = options.id || `demo-${++sequence}`;
  const recordStatus = Object.fromEntries(RECORD_TYPES.map((type) => [type, {
    status: recordType !== 'ALL' && recordType !== type
      ? 'not_queried'
      : failure?.[0] || (records.some((item) => item.type === type) ? 'success' : 'no_records'),
  }]));
  return {
    id, domain, recordType, status,
    durationMs: status === 'timeout' ? null : domain === 'example.org' ? 31.8 : 24.6,
    resolver: { name: 'Cloudflare DNS · sample', address: '1.1.1.1' },
    queriedAt: options.queriedAt || new Date().toISOString(),
    records: records.map((item, index) => ({ id: `${id}-${item.type.toLowerCase()}-${index}`, ...item })),
    recordStatus,
    isDemo: true,
    message: failure?.[1] || 'Illustrative sample data. No DNS request was sent.',
  };
}

export function demoCompare(domain, recordType = 'A') {
  const lookup = demoLookup(domain, recordType);
  return {
    domain, recordType, queriedAt: new Date().toISOString(), isDemo: true,
    results: DEMO_RESOLVERS.map((resolver, index) => {
      const records = clone(lookup.records);
      // A documented scenario for the response-difference view, not a live claim.
      if (domain === 'atlas.test' && index === 2) {
        const firstAddress = records.find((item) => item.type === 'A');
        if (firstAddress) firstAddress.value = '192.0.2.12';
      }
      return {
        id: resolver.id, name: resolver.name, address: resolver.address,
        status: lookup.status,
        durationMs: lookup.status === 'timeout' ? null : resolver.durationMs,
        records,
        message: lookup.message,
      };
    }),
  };
}

const seeded = [
  demoLookup('example.com', 'ALL', { id: 'demo-001', queriedAt: '2026-12-09T09:24:00.000Z' }),
  demoLookup('example.org', 'A', { id: 'demo-002', queriedAt: '2026-12-09T08:52:00.000Z' }),
  demoLookup('atlas.test', 'TXT', { id: 'demo-003', queriedAt: '2026-12-08T16:10:00.000Z' }),
  demoLookup('empty.test', 'MX', { id: 'demo-004', queriedAt: '2026-12-08T15:40:00.000Z' }),
  demoLookup('missing.test', 'ALL', { id: 'demo-005', queriedAt: '2026-12-08T14:05:00.000Z' }),
];

// Deliberately memory-only: the Flask history endpoint owns real persistence.
const sessionHistory = new Map(seeded.map((entry) => [entry.id, entry]));

export function rememberDemoLookup(lookup) {
  sessionHistory.set(lookup.id, clone(lookup));
  if (sessionHistory.size > 100) sessionHistory.delete(sessionHistory.keys().next().value);
}

export function demoHistory({ query = '', status = 'all' } = {}) {
  const needle = String(query).trim().toLowerCase();
  return [...sessionHistory.values()]
    .filter((item) => (!needle || item.domain.includes(needle)) && (status === 'all' || item.status === status))
    .sort((a, b) => Date.parse(b.queriedAt) - Date.parse(a.queriedAt))
    .map(({ id, domain, recordType, queriedAt, status: entryStatus, durationMs, records }) => ({
      id, domain, recordType, queriedAt, status: entryStatus,
      recordCount: records.length, durationMs, isDemo: true,
    }));
}

export function demoHistoryDetail(id) {
  const item = sessionHistory.get(String(id));
  return item ? clone(item) : null;
}
