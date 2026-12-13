import {
  RECORD_TYPES, demoLookup, demoCompare, demoHistory,
  demoHistoryDetail, rememberDemoLookup,
} from './fixtures.js';

export { RECORD_TYPES };

const LIVE_RECORD_TYPES = Object.freeze([...RECORD_TYPES, 'SOA']);
const KNOWN_RESOLVER_NAMES = Object.freeze({
  '1.1.1.1': 'Cloudflare DNS',
  '8.8.8.8': 'Google Public DNS',
  '9.9.9.9': 'Quad9 DNS',
});

/** UI-facing errors; a live failure never switches the service to demo mode. */
export class ApiError extends Error {
  constructor(code, message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'ApiError';
    this.code = code;
    this.status = options.status || null;
  }
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const string = (value, fallback = '') => typeof value === 'string' ? value : typeof value === 'number' ? String(value) : fallback;
const nonnegative = (value) => (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
const schemaError = (detail) => new ApiError('invalid_response', `The API returned an unsupported response format. ${detail}`);
const demoFlag = (raw) => raw?.isDemo === true || raw?.is_demo === true || raw?.data_source === 'demo';

const unwrap = (raw) => {
  if (!isObject(raw) || own(raw, 'records')) return raw;
  if (isObject(raw.item)) return raw.item;
  if (isObject(raw.data)) return raw.data;
  return raw;
};

const isIpLiteral = (value) => {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(trimmed) || trimmed.includes(':');
};

const STATUS_ALIASES = Object.freeze({
  success: 'success', ok: 'success', noerror: 'success', completed: 'success',
  partial: 'partial', partial_success: 'partial',
  no_records: 'no_records', no_answer: 'no_records', nodata: 'no_records', empty: 'no_records',
  nxdomain: 'nxdomain', not_found: 'nxdomain', nonexistent: 'nxdomain',
  timeout: 'timeout', timed_out: 'timeout',
  error: 'error', failed: 'error', failure: 'error', servfail: 'error', refused: 'error',
  no_nameservers: 'error', dns_error: 'error',
  not_queried: 'not_queried', unknown: 'unknown',
});

function normalizedStatus(value) {
  return typeof value === 'string' ? STATUS_ALIASES[value.trim().toLowerCase().replace(/[\s-]+/g, '_')] || null : null;
}

function statusOf(raw) {
  const given = raw.status ?? raw.query_status ?? raw.rcode;
  if (given !== undefined && given !== null) {
    const status = normalizedStatus(given);
    if (!status) throw schemaError(`Unknown query status: ${string(given, 'unrecognized value')}.`);
    return status;
  }
  if (raw.success === true) return 'success';
  if (raw.success === false) return 'error';
  return null;
}

/** Domain-only input: intentionally refuses URLs, ports, paths, and IP literals. */
export function validateDomain(raw) {
  const invalid = (error) => ({ valid: false, domain: '', error });
  if (typeof raw !== 'string' || !raw.trim()) return invalid('Enter a domain name, such as example.com.');
  let input = raw.trim();
  if (/\s/u.test(input)) return invalid('A domain name cannot contain spaces.');
  if (/[:/\\?#@\[\]%]/u.test(input)) return invalid('Enter only a domain name, without a protocol, path, port, or email address.');
  if (input.endsWith('.')) input = input.slice(0, -1);
  if (!input || input.startsWith('.') || input.endsWith('.') || input.includes('..')) return invalid('Enter a complete domain without empty labels.');
  let domain;
  try {
    const parsed = new URL(`https://${input}`);
    domain = parsed.hostname.toLowerCase();
  } catch {
    return invalid('This domain contains unsupported characters.');
  }
  if (/^\d+(?:\.\d+){3}$/.test(domain) || domain.includes(':')) return invalid('Enter a domain name, not an IP address.');
  if (domain.length > 253) return invalid('A domain name must be no longer than 253 characters.');
  const labels = domain.split('.');
  if (labels.length < 2) return invalid('Include a domain extension, such as .com or .org.');
  if (labels.some((label) => label.length > 63 || !/^[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?$/i.test(label))) {
    return invalid('Each domain label must be 1–63 letters, numbers, underscores, or hyphens, with no hyphen at either end.');
  }
  if (/^\d+$/.test(labels.at(-1))) return invalid('A domain extension cannot contain only numbers.');
  return { valid: true, domain, error: null };
}

function validRequest(domain, type, { allowAll = true, supportedTypes = RECORD_TYPES } = {}) {
  const checked = validateDomain(domain);
  if (!checked.valid) throw new ApiError('invalid_domain', checked.error);
  const recordType = string(type).trim().toUpperCase();
  if (recordType === 'ALL') {
    if (!allowAll) {
      throw new ApiError(
        'invalid_record_type',
        'Live API mode queries one record type at a time. Choose A, AAAA, MX, NS, CNAME, TXT, or SOA.',
      );
    }
    return { domain: checked.domain, recordType };
  }
  if (!supportedTypes.includes(recordType)) {
    throw new ApiError('invalid_record_type', 'Choose a supported DNS record type.');
  }
  return { domain: checked.domain, recordType };
}

function recordValue(record, type) {
  let value = record.value ?? record.data ?? record.address ?? record.exchange ?? record.target ?? record.text ?? record.strings ?? record.host;
  if (Array.isArray(value) && value.every((part) => typeof part === 'string')) value = value.join('');
  if (value === undefined || value === null || (typeof value !== 'string' && typeof value !== 'number')) {
    throw schemaError(`A ${type} record is missing its readable value.`);
  }
  return String(value);
}

function normalizeRecord(input, fallbackType, domain, index, defaults = {}) {
  const raw = typeof input === 'string' || typeof input === 'number' ? { value: input } : input;
  if (!isObject(raw)) throw schemaError('A record is not an object or a string.');
  const type = string(raw.type ?? raw.record_type ?? fallbackType).toUpperCase();
  if (!LIVE_RECORD_TYPES.includes(type)) throw schemaError('A returned record has no supported record type.');
  return {
    id: string(raw.id, `${type.toLowerCase()}-${index}`),
    type,
    name: string(raw.name ?? raw.owner ?? raw.domain, domain),
    value: recordValue(raw, type),
    ttl: nonnegative(raw.ttl ?? defaults.ttl),
    priority: nonnegative(raw.priority ?? raw.preference),
  };
}

function extractRecords(raw, domain, recordType) {
  const container = raw.records ?? raw.answers;
  const fallbackType = recordType !== 'ALL' ? recordType : undefined;
  if (container === undefined || container === null) return { records: [], present: false, grouped: {} };
  if (Array.isArray(container)) {
    return { records: container.map((item, index) => normalizeRecord(item, fallbackType, domain, index)), present: true, grouped: {} };
  }
  if (!isObject(container)) throw schemaError('The records field must be an array or a record-type map.');
  const records = [];
  const grouped = {};
  for (const [rawType, entry] of Object.entries(container)) {
    const type = rawType.toUpperCase();
    if (!LIVE_RECORD_TYPES.includes(type)) continue;
    let values = entry;
    let defaults = {};
    if (isObject(entry)) {
      grouped[type] = entry;
      defaults = entry;
      values = entry.records ?? entry.answers ?? entry.values ?? entry.data;
      if (values === undefined && own(entry, 'value')) values = [entry];
      if (values === undefined && statusOf(entry)) values = [];
    }
    if (values === null) values = [];
    if (!Array.isArray(values)) throw schemaError(`The ${type} record group must contain an array.`);
    for (const value of values) records.push(normalizeRecord(value, type, domain, records.length, defaults));
  }
  if (Object.keys(container).length && !Object.keys(container).some((type) => LIVE_RECORD_TYPES.includes(type.toUpperCase()))) {
    throw schemaError('The records map contains no supported DNS record types.');
  }
  return { records, present: true, grouped };
}

function normalizeResolver(input, raw = {}, queryObj = null) {
  const candidate = input ?? queryObj?.resolver;
  const explicitAddress = string(raw.resolver_address);
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed) return { name: 'Not reported', address: explicitAddress };
    if (isIpLiteral(trimmed)) {
      const fallbackName = queryObj?.resolver_source === 'system' ? 'System resolver' : 'Custom resolver';
      return {
        name: string(raw.resolver_name, KNOWN_RESOLVER_NAMES[trimmed] || fallbackName),
        address: explicitAddress || trimmed,
      };
    }
    return { name: trimmed, address: explicitAddress };
  }
  return {
    name: string(candidate?.name ?? raw.resolver_name, 'Not reported'),
    address: string(candidate?.address ?? candidate?.ip ?? raw.resolver_address),
  };
}

/** The only lookup response adapter. Adapt this boundary when Flask is finalized. */
export function normalizeLookup(input, context = {}) {
  const raw = unwrap(input);
  if (!isObject(raw)) throw schemaError('Expected a lookup object.');
  const queryObj = isObject(raw.query) ? raw.query : null;
  const domain = string(
    raw.domain ?? queryObj?.domain ?? (typeof raw.query === 'string' ? raw.query : undefined),
    context.domain || '',
  );
  const recordType = string(
    raw.recordType ?? raw.record_type ?? queryObj?.recordType ?? queryObj?.record_type,
    context.recordType || 'ALL',
  ).toUpperCase();
  const extracted = extractRecords(raw, domain, recordType);
  let status = statusOf(raw);
  const errorCode = isObject(raw.error) ? raw.error.code : raw.error_code;
  if ((!status || status === 'error') && typeof errorCode === 'string') {
    const mappedErrorStatus = normalizedStatus(errorCode);
    if (mappedErrorStatus) status = mappedErrorStatus;
  }
  if (!status && !extracted.present) throw schemaError('Neither a query status nor records were returned.');
  if (!status) status = extracted.records.length ? 'success' : 'no_records';
  if (status === 'success' && !extracted.present) throw schemaError('A successful query omitted its records field.');
  if (status === 'unknown' || status === 'not_queried') throw schemaError('The lookup has no final query status.');
  const explicit = raw.recordStatus ?? raw.record_status ?? raw.type_statuses ?? {};
  if (!isObject(explicit)) throw schemaError('Per-record status must be a map.');
  const trackedTypes = [...new Set([
    ...RECORD_TYPES,
    ...(LIVE_RECORD_TYPES.includes(recordType) ? [recordType] : []),
    ...extracted.records.map((record) => record.type),
  ])];
  const reported = Object.fromEntries(trackedTypes.map((type) => {
    const entry = explicit[type] ?? explicit[type.toLowerCase()] ?? extracted.grouped[type];
    const supplied = typeof entry === 'string' ? normalizedStatus(entry) : isObject(entry) ? statusOf(entry) : null;
    if (typeof entry === 'string' && !supplied) throw schemaError(`Unknown ${type} record status.`);
    return [type, { entry, status: supplied }];
  }));
  // Transport-level "success" cannot erase an explicitly failed record query.
  const reportedStates = Object.values(reported).map((entry) => entry.status).filter(Boolean);
  const failedStates = reportedStates.filter((value) => ['error', 'timeout', 'nxdomain'].includes(value));
  if (['success', 'no_records'].includes(status) && failedStates.length) {
    const hasCompleted = extracted.records.length || reportedStates.some((value) => ['success', 'no_records'].includes(value));
    status = hasCompleted ? 'partial' : failedStates.every((value) => value === failedStates[0]) ? failedStates[0] : 'error';
  }
  if (status === 'success' && !extracted.records.length) status = 'no_records';
  if (status === 'no_records' && extracted.records.length) throw schemaError('The response reports no records but includes record values.');
  const recordStatus = Object.fromEntries(trackedTypes.map((type) => {
    const { entry, status: supplied } = reported[type];
    let state = supplied;
    if (state === 'success' && !extracted.records.some((record) => record.type === type)) state = 'no_records';
    if (!state) {
      if (extracted.records.some((record) => record.type === type)) state = 'success';
      else if (recordType !== 'ALL' && recordType !== type) state = 'not_queried';
      else if (status === 'success' || status === 'no_records') state = 'no_records';
      else if (status === 'partial') state = 'unknown';
      else state = status;
    }
    return [type, { status: state, ...(isObject(entry) && entry.message ? { message: string(entry.message) } : {}) }];
  }));
  const rawId = raw.id ?? raw.query_id ?? raw.history_id;
  return {
    id: rawId == null ? null : string(rawId),
    historyId: raw.history_id == null ? null : string(raw.history_id),
    domain, recordType, status,
    durationMs: nonnegative(raw.durationMs ?? raw.duration_ms ?? raw.response_time_ms ?? raw.query_time_ms ?? raw.elapsed_ms),
    resolver: normalizeResolver(raw.resolver, raw, queryObj),
    queriedAt: string(raw.queriedAt ?? raw.queried_at ?? raw.timestamp ?? raw.created_at) || null,
    records: extracted.records,
    recordStatus,
    analysis: isObject(raw.analysis) ? raw.analysis : null,
    error: isObject(raw.error) ? raw.error : null,
    // A server that explicitly identifies fixture data must never look live.
    // This label does not change the selected mode or trigger a mock fallback.
    isDemo: context.isDemo === true || demoFlag(raw) || demoFlag(input),
    message: string((raw.message ?? raw.error?.message ?? (typeof raw.error === 'string' ? raw.error : '')) || raw.analysis?.summary),
  };
}

/** Resolver times are retained as returned; selecting the fastest belongs to UI. */
export function normalizeCompare(input, context = {}) {
  const raw = unwrap(input);
  if (!isObject(raw)) throw schemaError('Expected a comparison object.');
  const entries = raw.results ?? raw.resolvers ?? raw.comparisons;
  if (!Array.isArray(entries)) throw schemaError('A comparison must include a results array.');
  const queryObj = isObject(raw.query) ? raw.query : null;
  const domain = string(raw.domain ?? queryObj?.domain, context.domain || '');
  const recordType = string(
    raw.recordType ?? raw.record_type ?? queryObj?.recordType ?? queryObj?.record_type,
    context.recordType || 'A',
  ).toUpperCase();
  const results = entries.map((entry, index) => {
    if (!isObject(entry)) throw schemaError('Each resolver result must be an object.');
    const lookup = normalizeLookup(entry, { domain, recordType, isDemo: context.isDemo });
    const resolver = normalizeResolver(entry.resolver, entry);
    return {
      id: string(entry.id ?? entry.resolver_id, `resolver-${index}`),
      name: string(entry.name, resolver.name),
      address: string(entry.address ?? entry.ip, resolver.address),
      status: lookup.status, durationMs: lookup.durationMs,
      records: lookup.records, message: lookup.message,
    };
  });
  return {
    domain, recordType,
    queriedAt: string(raw.queriedAt ?? raw.queried_at ?? raw.timestamp) || null,
    isDemo: context.isDemo === true || demoFlag(raw) || demoFlag(input),
    summary: isObject(raw.summary) ? raw.summary : null,
    results,
  };
}

/** Missing counts/times/statuses stay null or unknown; a historical query must provide its real ID. */
export function normalizeHistory(input, context = {}) {
  const raw = unwrap(input);
  const entries = Array.isArray(raw) ? raw : raw?.history ?? raw?.items ?? raw?.results;
  if (!Array.isArray(entries)) throw schemaError('Expected a history array.');
  return entries.map((entry) => {
    if (!isObject(entry) || (entry.id == null && entry.query_id == null)) throw schemaError('A history entry is missing its query ID.');
    const status = statusOf(entry) ?? 'unknown';
    return {
      id: string(entry.id ?? entry.query_id),
      domain: string(entry.domain),
      recordType: string(entry.recordType ?? entry.record_type, 'ALL').toUpperCase(),
      resolver: entry.resolver == null ? null : string(entry.resolver),
      queriedAt: string(entry.queriedAt ?? entry.queried_at ?? entry.timestamp ?? entry.created_at) || null,
      status,
      recordCount: nonnegative(entry.recordCount ?? entry.record_count ?? entry.total_records ?? (Array.isArray(entry.records) ? entry.records.length : null)),
      durationMs: nonnegative(entry.durationMs ?? entry.duration_ms ?? entry.response_time_ms),
      isDemo: context.isDemo === true || demoFlag(entry) || demoFlag(raw) || demoFlag(input),
    };
  });
}

/** Service reachability metadata only; this is not DNS health analysis. */
export function normalizeHealth(input) {
  const raw = unwrap(input);
  if (!isObject(raw)) throw schemaError('The health endpoint must return an object.');
  if (typeof raw.status === 'string' && raw.status.trim()) return { ...raw, isDemo: false };
  if (typeof raw.healthy === 'boolean') return { ...raw, status: raw.healthy ? 'healthy' : 'unhealthy', isDemo: false };
  throw schemaError('The health endpoint must report a status or a healthy boolean.');
}

function aborted(signal) {
  if (signal?.aborted) throw new DOMException('The request was cancelled.', 'AbortError');
}

function configuration() {
  const config = globalThis.DNS_ATLAS_CONFIG || {};
  const timeout = nonnegative(config.requestTimeoutMs);
  return {
    mode: config.mode === 'live' ? 'live' : 'demo',
    baseUrl: string(config.apiBaseUrl ?? config.baseURL).replace(/\/$/, ''),
    timeoutMs: timeout && timeout >= 1 ? timeout : 10000,
  };
}

function isStructuredDnsErrorPayload(data) {
  return isObject(data) && isObject(data.query) && Array.isArray(data.records) && isObject(data.error);
}

class ApiService {
  constructor() {
    this.mode = configuration().mode;
  }

  setMode(mode) {
    if (mode !== 'demo' && mode !== 'live') throw new ApiError('invalid_mode', 'Choose demonstration or live API mode.');
    this.mode = mode;
  }

  async request(path, { method = 'GET', body, signal, acceptDnsErrorPayload = false } = {}) {
    aborted(signal);
    const config = configuration();
    const controller = new AbortController();
    let timedOut = false;
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, config.timeoutMs);
    try {
      const response = await fetch(`${config.baseUrl}${path}`, {
        method,
        credentials: 'same-origin',
        headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });
      let data;
      try { data = await response.json(); } catch (error) {
        if (controller.signal.aborted) throw error;
        if (!response.ok) throw new ApiError('http', `The API returned HTTP ${response.status}. Check the Flask service and try again.`, { status: response.status });
        throw schemaError('Expected JSON; verify that the Flask API is running at the configured address.');
      }
      if (!response.ok) {
        if (acceptDnsErrorPayload && isStructuredDnsErrorPayload(data)) {
          return data;
        }
        const serverMessage = string(data?.message ?? data?.error?.message ?? data?.error).slice(0, 500);
        throw new ApiError('http', serverMessage || `The API returned HTTP ${response.status}. Try again when the service is available.`, { status: response.status });
      }
      return data;
    } catch (error) {
      if (timedOut) throw new ApiError('timeout', `The API did not respond within ${config.timeoutMs / 1000} seconds. Check the connection and try again.`, { cause: error });
      if (signal?.aborted) throw new DOMException('The request was cancelled.', 'AbortError');
      if (error instanceof ApiError) throw error;
      throw new ApiError('network', 'Unable to reach the DNS API. Check that the Flask service is running and allows this frontend origin.', { cause: error });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }

  async lookup(domain, recordType, { signal } = {}) {
    aborted(signal);
    if (this.mode === 'demo') {
      const effectiveType = recordType ?? 'ALL';
      const request = validRequest(domain, effectiveType, { allowAll: true, supportedTypes: RECORD_TYPES });
      const result = demoLookup(request.domain, request.recordType);
      rememberDemoLookup(result);
      return result;
    }
    const effectiveType = recordType ?? 'A';
    const request = validRequest(domain, effectiveType, { allowAll: false, supportedTypes: LIVE_RECORD_TYPES });
    const response = await this.request('/api/lookup', {
      method: 'POST',
      body: { domain: request.domain, record_type: request.recordType },
      signal,
      acceptDnsErrorPayload: true,
    });
    return normalizeLookup(response, request);
  }

  async compare(domain, recordType = 'A', { signal } = {}) {
    aborted(signal);
    if (this.mode === 'demo') {
      const request = validRequest(domain, recordType, { allowAll: true, supportedTypes: RECORD_TYPES });
      return demoCompare(request.domain, request.recordType);
    }
    const request = validRequest(domain, recordType, { allowAll: false, supportedTypes: LIVE_RECORD_TYPES });
    const response = await this.request('/api/compare', {
      method: 'POST',
      body: { domain: request.domain, record_type: request.recordType },
      signal,
    });
    return normalizeCompare(response, request);
  }

  async history({ query = '', status = 'all', signal } = {}) {
    aborted(signal);
    if (this.mode === 'demo') return demoHistory({ query, status });
    // Query/filter in the UI until the backend's pagination and filter contract is confirmed.
    const response = await this.request('/api/history', { signal });
    const needle = String(query).trim().toLowerCase();
    return normalizeHistory(response).filter((entry) => (!needle || entry.domain.toLowerCase().includes(needle)) && (status === 'all' || entry.status === 'unknown' || entry.status === status));
  }

  async historyDetail(id, { signal } = {}) {
    aborted(signal);
    if (id === null || id === undefined || !String(id).trim()) throw new ApiError('invalid_id', 'Choose a saved lookup to retrieve.');
    if (this.mode === 'demo') {
      const result = demoHistoryDetail(id);
      if (!result) throw new ApiError('not_found', 'This sample lookup is no longer available in the current demonstration session.');
      return result;
    }
    const response = await this.request(`/api/history/${encodeURIComponent(String(id))}`, { signal });
    return normalizeLookup(response);
  }

  async health({ signal } = {}) {
    aborted(signal);
    if (this.mode === 'demo') return { status: 'demo', isDemo: true, message: 'Demonstration mode. No backend connection is required.' };
    return normalizeHealth(await this.request('/api/health', { signal }));
  }
}

export const api = new ApiService();
