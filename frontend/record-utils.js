/** Preserve the returned value for display and copying; MX also needs preference. */
export function recordRdata(record) {
  const value = String(record.value ?? '');
  return String(record.type).toUpperCase() === 'MX' && record.priority != null
    ? `${record.priority} ${value}`
    : value;
}

const canonicalName = value => String(value ?? '').toLowerCase().replace(/\.$/, '');

/** DNS answer equality excludes TTL and presentation differences in names/IPv6. */
export function recordSignature(record) {
  const type = String(record.type ?? '').toUpperCase();
  let value = String(record.value ?? '');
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
    type === 'MX' && record.priority != null ? String(record.priority) : '',
  ]);
}
