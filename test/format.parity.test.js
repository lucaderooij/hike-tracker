import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDuration as serverFmt } from '../server/services/export.js';
import { formatDuration, formatAgo } from '../public/js/shared/format.js';

test('formatDuration frontend == server', () => {
  for (const ms of [0, 999, 1000, 59_999, 60_000, 3_599_999, 3_600_000, 36_000_000 + 61_000, -500, -1000, -3_723_000]) {
    assert.equal(formatDuration(ms), serverFmt(ms), `ms=${ms}`);
  }
  assert.equal(formatDuration(3_723_000), '1:02:03');
});

test('formatAgo', () => {
  assert.equal(formatAgo(12_400), '12 s geleden');
  assert.equal(formatAgo(180_000), '3 min geleden');
});
