// Ronde 6 Taak 3 (J1–J4, J11, J15, Q3, Q6): checkpoint als post — normaliseren, waarschuwing en QR-code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseerPost, postWaarschuwing, POST_WAARSCHUWING_VERPLICHT } from '../server/logic/post.js';
import { scanUrl, controleerCode } from '../server/logic/qr.js';

test('normaliseerPost vult de standaarden in', () => {
  assert.deepEqual(normaliseerPost({}), { naam: null, straalM: 30, pauze: false, start: { gps: true, qr: true, leiding: true },
    einde: { weglopen: true, leiding: true }, maxMin: null, verplicht: false, alleenOpLocatie: false, bedienAfstandM: 100 });
  const p = normaliseerPost({ naam: '  Knopen  ', straalM: 50, pauze: true, start: { gps: false }, maxMin: 20, bedienAfstandM: 25 });
  assert.equal(p.naam, 'Knopen'); assert.equal(p.straalM, 50); assert.deepEqual(p.start, { gps: false, qr: true, leiding: true });
  assert.equal(p.maxMin, 20); assert.equal(p.bedienAfstandM, 25);
  assert.equal(normaliseerPost({ naam: '' }).naam, null);
});

test('normaliseerPost weigert met een duidelijke tekst', () => {
  for (const straalM of [9, 101, 'x']) assert.throws(() => normaliseerPost({ straalM }), /straal.*10.*100/i);
  for (const maxMin of [0, 121, 2.5]) assert.throws(() => normaliseerPost({ maxMin }), /1.*120/);
  for (const bedienAfstandM of [24, 501]) assert.throws(() => normaliseerPost({ bedienAfstandM }), /25.*500/);
  assert.throws(() => normaliseerPost({ pauze: true, start: { gps: false, qr: false, leiding: false } }),
    { message: 'Kies minstens één manier waarop de pauze begint' });
  assert.doesNotThrow(() => normaliseerPost({ pauze: false, start: { gps: false, qr: false, leiding: false } }));
});

test('verplichte post zonder QR en postleiding geeft een waarschuwing', () => {
  assert.equal(POST_WAARSCHUWING_VERPLICHT,
    'Bij een verplichte post kan de patrouille alleen via GPS bezocht worden. Zet de QR-code of de postleiding aan.');
  const p = normaliseerPost({ verplicht: true, start: { qr: false, leiding: false } });
  assert.equal(postWaarschuwing(p), POST_WAARSCHUWING_VERPLICHT);
  assert.equal(postWaarschuwing(normaliseerPost({ verplicht: true, start: { qr: false } })), null);
  assert.equal(postWaarschuwing(normaliseerPost({ start: { qr: false, leiding: false } })), null);
});

test('QR-code post: verkeerd checkpoint-id wordt geweigerd', () => {
  const u = new URL(scanUrl('https://x.test', { hikeId: 3, soort: 'post', sleutel: 'S', checkpointId: 12 })).searchParams;
  assert.equal(u.get('s'), 'post'); assert.equal(u.get('cp'), '12');
  const k = u.get('k');
  assert.ok(controleerCode({ sleutel: 'S', hikeId: 3, soort: 'post', k, checkpointId: 12, nu: 1 }));
  assert.ok(!controleerCode({ sleutel: 'S', hikeId: 3, soort: 'post', k, checkpointId: 13, nu: 1 }), 'ander checkpoint');
  assert.ok(!controleerCode({ sleutel: 'S', hikeId: 3, soort: 'post', k, nu: 1 }), 'zonder checkpoint');
  assert.ok(!controleerCode({ sleutel: 'S', hikeId: 3, soort: 'start', k, nu: 1 }), 'andere soort');
});
