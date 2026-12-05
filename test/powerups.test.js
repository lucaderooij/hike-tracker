// Ronde 2 Taak 11: power-up-antwoorden (pure logica) op de demoroute door Abcoude.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseGpx } from '../server/geo/gpx.js';
import { routeIndex } from '../server/geo/route.js';
import { makeProjector, haversineM } from '../server/geo/geo.js';
import { buildWalkGraph } from '../server/services/walkGraph.js';
import { opRoute, welkKruispunt, terugNaarLaatste, POWERUP_NAMEN, powerupSettings } from '../server/logic/powerups.js';

const route = parseGpx(readFileSync(new URL('./fixtures/demo-route.gpx', import.meta.url), 'utf8')).points;
const overpass = JSON.parse(readFileSync(new URL('./fixtures/demo-overpass.json', import.meta.url), 'utf8'));
const graph = buildWalkGraph(overpass);
const idx = routeIndex(route);
const P = (p) => (Array.isArray(p) ? { lat: p[0], lon: p[1] } : p);
const pts = route.map(P);
// Checkpoints: elk 10e routepunt.
const cps = pts.filter((_, i) => i % 10 === 0).map((p, seq) => ({ seq, lat: p.lat, lon: p.lon }));

/** Punt `m` meter loodrecht naast het routesegment i→i+1 (midden). */
function naast(i, m) {
  const pr = makeProjector(pts[i]);
  const a = pr.toXY(pts[i]), b = pr.toXY(pts[i + 1]);
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
  return pr.toLatLon({ x: (a.x + b.x) / 2 - (dy / L) * m, y: (a.y + b.y) / 2 + (dx / L) * m });
}

test('opRoute: op de route → ja; 120 m ernaast → nee, ongeveer 120 m', () => {
  const op = opRoute({ routeIndex: idx, pos: pts[5], offRouteM: 50 });
  assert.equal(op.opRoute, true); assert.ok(op.afstandM <= 1);
  // Kies een segment waar 120 m opzij ver genoeg van de rest van de route ligt.
  let found = false;
  for (let i = 0; i < pts.length - 1 && !found; i++) {
    if (haversineM(pts[i], pts[i + 1]) < 5) continue;
    for (const side of [120, -120]) {
      const p = naast(i, side);
      const r = opRoute({ routeIndex: idx, pos: p, offRouteM: 50 });
      if (Math.abs(r.afstandM - 120) <= 3) { assert.equal(r.opRoute, false); found = true; break; }
    }
  }
  assert.ok(found, 'punt op 120 m van de route gevonden');
});

test('welkKruispunt: dichtstbijzijnde kruispunt met routeboeknummer (seq + 1)', () => {
  const r = welkKruispunt({ checkpoints: cps, pos: { lat: cps[3].lat + 0.00005, lon: cps[3].lon } });
  assert.equal(r.nummer, 4); assert.ok(r.afstandM >= 4 && r.afstandM <= 7, String(r.afstandM));
  assert.deepEqual(welkKruispunt({ checkpoints: [], pos: pts[0] }), { nummer: null, afstandM: null });
});

test('terugNaarLaatste: pad over het wegennet naar het laatst afgestreepte kruispunt', () => {
  const statuses = cps.map((_, i) => (i <= 2 ? 'hit' : 'pending'));
  const pos = pts[45];
  const r = terugNaarLaatste({ checkpoints: cps, statuses, route, graph, pos });
  assert.equal(r.nummer, 3);
  assert.equal(r.bijbenadering, undefined);
  assert.ok(r.pad.length > 2);
  assert.ok(haversineM(P(r.pad.at(-1)), cps[2]) < 20, 'eindigt bij kruispunt 3');
  assert.ok(r.afstandM >= Math.round(haversineM(pos, cps[2])) - 1);
});

test('terugNaarLaatste: zonder wegennet een rechte lijn met bijbenadering', () => {
  const statuses = cps.map((_, i) => (i <= 1 ? 'hit' : 'pending'));
  const pos = pts[30];
  const r = terugNaarLaatste({ checkpoints: cps, statuses, route, graph: null, pos });
  assert.equal(r.nummer, 2); assert.equal(r.bijbenadering, true);
  assert.deepEqual(r.pad, [[pos.lat, pos.lon], [cps[1].lat, cps[1].lon]]);
  assert.equal(r.afstandM, Math.round(haversineM(pos, cps[1])));
});

test('terugNaarLaatste: nog niets afgestreept → naar het begin van de route, nummer null', () => {
  const r = terugNaarLaatste({ checkpoints: cps, statuses: cps.map(() => 'pending'), route, graph: null, pos: pts[20] });
  assert.equal(r.nummer, null);
  assert.deepEqual(r.pad.at(-1), [pts[0].lat, pts[0].lon]);
});

test('namen en instellingen: oude hike zonder powerups = alles uit; gedeeltelijke instelling aangevuld', () => {
  assert.equal(POWERUP_NAMEN.opRoute, 'Zit ik goed?');
  assert.equal(POWERUP_NAMEN.welkKruispunt, 'Bij welk kruispunt ben ik?');
  assert.equal(POWERUP_NAMEN.terugNaarLaatste, 'Breng mij terug');
  const s = powerupSettings({});
  assert.deepEqual(s.opRoute, { aan: false, strafMin: 5 });
  assert.deepEqual(s.terugNaarLaatste, { aan: false, strafMin: 10 });
  assert.deepEqual(powerupSettings({ powerups: { opRoute: { aan: true } } }).opRoute, { aan: true, strafMin: 5 });
});
