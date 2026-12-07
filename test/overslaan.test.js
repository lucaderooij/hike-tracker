// Ronde 5 Taak 7: uitkomst van gelopen checkpoints via computeProgress (scripts/onderzoek/overslaan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eindstatussen, uitkomstGelopen, telWandelingen } from '../scripts/onderzoek/overslaan.js';

const h = (...seqs) => seqs.map((seq, i) => ({ seq, at: 1000 * (i + 1) }));

test('hits op cp 1, 2, 4, 5, 6 (volgnummer 0, 1, 3, 4, 5) → cp 3 is "overgeslagen, goedgekeurd"', () => {
  const st = eindstatussen(6, h(0, 1, 3, 4, 5));
  assert.equal(st[2], 'skipped_approved');
  const u = uitkomstGelopen(st, 'gggggg');
  assert.deepEqual(u, { gehaald: 5, overgeslagenGoedgekeurd: 1, overgeslagenOpen: 0, afgekeurd: 0, open: 0, afgekeurdGelopen: false });
});

test('hits worden op tijd gesorteerd, niet op volgorde van de lijst', () => {
  const st = eindstatussen(3, [{ seq: 2, at: 30 }, { seq: 0, at: 10 }, { seq: 1, at: 20 }]);
  assert.deepEqual(st, ['hit', 'hit', 'hit']);
});

test('twee missers op rij met daarna maar één hit → "afgekeurd terwijl gelopen"', () => {
  const st = eindstatussen(7, h(0, 1, 4, 6));
  assert.deepEqual(st, ['hit', 'hit', 'rejected', 'rejected', 'hit', 'skipped_open', 'hit']);
  const u = uitkomstGelopen(st, 'ggggggg');
  assert.equal(u.afgekeurd, 2); assert.equal(u.overgeslagenOpen, 1); assert.equal(u.afgekeurdGelopen, true);
});

test('afgekeurd op een checkpoint dat níet gelopen is telt niet als "afgekeurd terwijl gelopen"; open = nooit bereikt', () => {
  const st = eindstatussen(7, h(0, 1, 4, 6));
  const u = uitkomstGelopen(st, 'ggnnggg');
  assert.equal(u.afgekeurd, 0); assert.equal(u.afgekeurdGelopen, false);
  const v = uitkomstGelopen(eindstatussen(4, h(0, 1)), 'gggg');
  assert.equal(v.open, 2);
});

test('telling per wandeling: aandeel wandelingen met ≥ 1 afgekeurd terwijl gelopen', () => {
  const t = telWandelingen([
    uitkomstGelopen(eindstatussen(7, h(0, 1, 4, 6)), 'ggggggg'),
    uitkomstGelopen(eindstatussen(6, h(0, 1, 3, 4, 5)), 'gggggg'),
    uitkomstGelopen(eindstatussen(3, h(0, 1, 2)), 'ggg'),
    uitkomstGelopen(eindstatussen(7, h(0, 3, 6)), 'ggggggg'),
  ]);
  assert.equal(t.wandelingen, 4); assert.equal(t.metAfgekeurd, 2);
  assert.equal(t.gehaald, 5 + 4 + 3 + 3); assert.equal(t.afgekeurd, 2 + 2);
});
