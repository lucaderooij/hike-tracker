// Ronde 5 Taak 8 (I16): label bij algoritme-afstrepen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bronLabel } from '../public/js/shared/bron.js';

test('bronLabel', () => {
  assert.equal(bronLabel(null), null);
  assert.equal(bronLabel(undefined), null);
  assert.equal(bronLabel('voorstel'), 'na controle');
  assert.equal(bronLabel('wegennet'), 'via wegennet');
  assert.equal(bronLabel('iets'), null);
});
