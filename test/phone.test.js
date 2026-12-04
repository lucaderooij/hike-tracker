import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone } from '../server/logic/phone.js';

test('normalizePhone: NL-varianten -> +31612345678', () => {
  for (const s of ['06 12345678', '+31 6 1234 5678', '0031612345678', '06-1234 5678', '(06) 12345678'])
    assert.equal(normalizePhone(s), '+31612345678', s);
});

test('normalizePhone: internationaal 8-15 cijfers', () => {
  assert.equal(normalizePhone('+32 470 12 34 56'), '+32470123456');
  assert.equal(normalizePhone('0049 1512 3456789'), '+4915123456789');
  assert.equal(normalizePhone('020 1234567'), '+31201234567');
});

test('normalizePhone: ongeldig -> null', () => {
  for (const s of ['123', 'abc', '', null, undefined, 42, '+1234567', '+1234567890123456', '06 1234', '06123456789', '+31 6 12 ab 34'])
    assert.equal(normalizePhone(s), null, String(s));
});
