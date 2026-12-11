import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordRdata, recordSignature } from '../record-utils.js';

const record = (type, value, extra = {}) => ({ type, name: 'example.com', value, ...extra });

test('copied MX RDATA contains its priority, including zero', () => {
  assert.equal(recordRdata(record('MX', 'Mail.Example.NET.', { priority: 10 })), '10 Mail.Example.NET.');
  assert.equal(recordRdata(record('MX', 'mail.example.net.', { priority: 0 })), '0 mail.example.net.');
  assert.equal(recordRdata(record('MX', 'mail.example.net.', { priority: null })), 'mail.example.net.');
});

test('display/copy preserves returned address, target, and TXT presentation', () => {
  for (const item of [record('AAAA', '2001:0DB8:0000:0000:0000:0000:0000:0001'),
    record('NS', 'NS1.Example.NET.'), record('TXT', '  Case-Sensitive=Value\nsegment two  ')]) {
    assert.equal(recordRdata(item), item.value);
  }
});

test('comparison canonicalizes owner names and DNS hostname targets', () => {
  for (const type of ['NS', 'CNAME', 'MX']) {
    const first = record(type, 'MAIL.Example.NET.', { name: 'EXAMPLE.COM.', priority: 10 });
    const second = record(type, 'mail.example.net', { priority: 10 });
    assert.equal(recordSignature(first), recordSignature(second));
  }
});

test('equivalent IPv6 spellings compare equal, and invalid values stay distinguishable', () => {
  assert.equal(recordSignature(record('AAAA', '2001:0DB8:0000:0000:0000:0000:0000:0001')),
    recordSignature(record('AAAA', '2001:db8::1')));
  assert.notEqual(recordSignature(record('AAAA', '2001:db8::1')), recordSignature(record('AAAA', '2001:db8::2')));
  assert.notEqual(recordSignature(record('AAAA', 'invalid-a')), recordSignature(record('AAAA', 'invalid-b')));
});

test('TXT comparison preserves case and all whitespace while ignoring TTL', () => {
  assert.notEqual(recordSignature(record('TXT', 'Token=ABC')), recordSignature(record('TXT', 'Token=abc')));
  assert.notEqual(recordSignature(record('TXT', ' token ')), recordSignature(record('TXT', 'token')));
  assert.equal(recordSignature(record('TXT', 'token', { ttl: 60 })), recordSignature(record('TXT', 'token', { ttl: 300 })));
});

test('MX preference, owner, record type, and answer value remain meaningful differences', () => {
  assert.notEqual(recordSignature(record('MX', 'mail.example.net', { priority: 10 })), recordSignature(record('MX', 'mail.example.net', { priority: 20 })));
  assert.notEqual(recordSignature(record('A', '192.0.2.1')), recordSignature(record('A', '192.0.2.1', { name: 'other.example.com' })));
  assert.notEqual(recordSignature(record('NS', 'target.example.com')), recordSignature(record('CNAME', 'target.example.com')));
  assert.notEqual(recordSignature(record('A', '192.0.2.1')), recordSignature(record('A', '192.0.2.2')));
});
