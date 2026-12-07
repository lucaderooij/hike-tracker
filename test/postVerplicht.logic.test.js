// Ronde 6 Taak 8 (J11, Q6 beveiliging 2): "bezocht" uit vijf bronnen (pure functie).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bezochtOp } from '../server/logic/postVerplicht.js';

const cp = { id: 7, seq: 2 };
test('geen bron → null', () => assert.equal(bezochtOp({ cp, hits: [], overrides: [], bezoeken: [] }), null));
test('bron 1: hit op de post', () => assert.equal(bezochtOp({ cp, hits: [{ checkpointSeq: 2, at: 50 }], overrides: [], bezoeken: [] }), 50));
test('bron 2–4: aanmelding in post_bezoeken (GPS, QR, postleiding)', () => {
  for (const reden of ['gps', 'qr', 'leiding']) {
    assert.equal(bezochtOp({ cp, hits: [], overrides: [], bezoeken: [{ teamId: 1, checkpointId: 7, soort: 'aan', reden, at: 40 }] }), 40);
  }
  assert.equal(bezochtOp({ cp, hits: [], overrides: [], bezoeken: [{ checkpointId: 8, soort: 'aan', at: 40 }] }), null, 'andere post');
});
test('bron 5: override hit of goedgekeurd voorstel (hit met bron voorstel)', () => {
  assert.equal(bezochtOp({ cp, hits: [], overrides: [{ checkpointSeq: 2, status: 'hit', at: 70 }], bezoeken: [] }), 70);
  assert.equal(bezochtOp({ cp, hits: [{ checkpointSeq: 2, at: 30, bron: 'voorstel' }], overrides: [], bezoeken: [] }), 30);
});
test('vroegste moment; vrijgegeven of afgekeurd door leiding telt niet als bezocht', () => {
  assert.equal(bezochtOp({ cp, hits: [{ checkpointSeq: 2, at: 50 }], overrides: [], bezoeken: [{ checkpointId: 7, soort: 'aan', at: 20 }] }), 20);
  assert.equal(bezochtOp({ cp, hits: [], overrides: [{ checkpointSeq: 2, status: 'vrijgegeven', at: 70 }], bezoeken: [] }), null);
  assert.equal(bezochtOp({ cp, hits: [{ checkpointSeq: 2, at: 50 }], overrides: [{ checkpointSeq: 2, status: 'rejected', at: 70 }], bezoeken: [] }), null);
});
