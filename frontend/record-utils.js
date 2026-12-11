/** Parse the exact dnspython MX presentation, including the backend's empty
 * exchange for a root target (e.g. "0 "). Never invent a hostname. */
export function parseMX(value, explicitPriority = null) {
  const raw = String(value ?? '');
  const match = /^(\d{1,5})[ \t]+(\S*)$/.exec(raw);
  if (match && Number(match[1]) <= 65535) return { value: match[2], priority: Number(match[1]), rawRdata: raw };
  return { value: raw, priority: explicitPriority, rawRdata: null };
}

/** Backend-formatted SOA only; malformed/unrecognized RDATA remains literal. */
export function parseSOA(value) {
  const match = /^(\S+) (\S+) \(serial=(\d+), refresh=(\d+), retry=(\d+), expire=(\d+), minimum=(\d+)\)$/.exec(String(value ?? ''));
  if (!match) return null;
  const [, primary, contact, ...raw] = match;
  const values = raw.map(Number);
  if (values.some(n => !Number.isSafeInteger(n) || n > 4294967295)) return null;
  const [serial, refresh, retry, expire, minimum] = values;
  return { primary, contact, serial, refresh, retry, expire, minimum };
}

/** Preserve the returned value for display and copying; MX also needs preference. */
export function recordRdata(record) {
  const value = String(record.value ?? '');
  if (String(record.type).toUpperCase() !== 'MX') return value;
  const parsed = parseMX(value, record.priority);
  return record.rawRdata ?? parsed.rawRdata ?? (parsed.priority != null ? `${parsed.priority} ${parsed.value}` : parsed.value);
}

const canonicalName = value => String(value ?? '').toLowerCase().replace(/\.$/, '');

/** DNS answer equality excludes TTL and presentation differences in names/IPv6. */
export function recordSignature(record) {
  const type = String(record.type ?? '').toUpperCase();
  let value = String(record.value ?? '');
  const mx = type === 'MX' ? parseMX(value, record.priority) : null;
  if (mx) value = mx.value;
  if (['NS', 'CNAME', 'MX'].includes(type)) value = canonicalName(value);
  if (type === 'AAAA') {
    try {
      // URL parsing is entirely local. It normalizes equivalent IPv6 spellings.
      value = new URL(`http://[${value}]/`).hostname;
    } catch {
      // Preserve unexpected server data rather than inventing a valid address.
    }
  }
  return JSON.stringify([
    type,
    canonicalName(record.name),
    value,
    mx?.priority != null ? String(mx.priority) : '',
  ]);
}
