// Ronde 6 Taak 11: route op het wegennet leggen (onderzoeksmodule scripts/onderzoek/route-op-wegennet.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legOpWegennet } from '../scripts/onderzoek/route-op-wegennet.js';
import { makeProjector, haversineM } from '../server/geo/geo.js';

const O = { lat: 52.0, lon: 5.0 };
const P = makeProjector(O);
const ll = (x, y) => P.toLatLon({ x, y });
/** Graaf uit XY-knopen (m) en randen [i, j]. */
function graaf(xy, randen) {
  const nodes = xy.map(([x, y]) => { const p = ll(x, y); return [p.lat, p.lon]; });
  const edges = randen.map(([a, b]) => [a, b, haversineM({ lat: nodes[a][0], lon: nodes[a][1] }, { lat: nodes[b][0], lon: nodes[b][1] })]);
  return { nodes, edges };
}
const xyVan = (r) => r.map((p) => P.toXY(p));
function afstandTotLijn(p, lijn) {
  let best = Infinity;
  for (let i = 1; i < lijn.length; i++) {
    const a = lijn[i - 1], b = lijn[i], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  }
  return best;
}
/** Lijn dicht bemonsterd (≤ 1 m) als XY. */
function dicht(xy) {
  const out = [xy[0]];
  for (let i = 1; i < xy.length; i++) {
    const a = xy[i - 1], b = xy[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
}
const hausdorff = (A, B) => Math.max(...dicht(A).map((p) => afstandTotLijn(p, B)), ...dicht(B).map((p) => afstandTotLijn(p, A)));

// Raster van wegen om de 100 m (0..400 × 0..400).
const RXY = [], RR = [];
for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) RXY.push([i * 100, j * 100]);
const id = (i, j) => i * 5 + j;
for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { if (i < 4) RR.push([id(i, j), id(i + 1, j)]); if (j < 4) RR.push([id(i, j), id(i, j + 1)]); }
const RASTER = graaf(RXY, RR);

test('een route die al op het wegennet ligt, blijft binnen 1 m gelijk', () => {
  const route = [[0, 0], [200, 0], [200, 200], [300, 200], [300, 400]].map(([x, y]) => ll(x, y));
  const r = legOpWegennet(route, RASTER);
  assert.ok(hausdorff(xyVan(route), xyVan(r.route)) <= 1, `hausdorff ${hausdorff(xyVan(route), xyVan(r.route))}`);
  assert.ok(r.afwijkingM.max <= 1);
  assert.equal(r.stukkenZonderWeg, 0);
});

test('een route 4,5 m naast de weg komt op de weg', () => {
  const route = [[0, 4.5], [195.5, 4.5], [195.5, 200], [300, 204.5], [304.5, 400]].map(([x, y]) => ll(x, y));
  const r = legOpWegennet(route, RASTER);
  const weg = xyVan([[0, 0], [200, 0], [200, 200], [300, 200], [300, 400]].map(([x, y]) => ll(x, y)));
  const uit = xyVan(r.route);
  assert.ok(Math.max(...dicht(uit).map((p) => afstandTotLijn(p, weg))) <= 0.5, 'alles op de weg');
  assert.ok(hausdorff(uit, weg) <= 1);
  assert.ok(r.afwijkingM.mediaan >= 4 && r.afwijkingM.mediaan <= 5, `mediaan ${r.afwijkingM.mediaan}`);
  assert.equal(r.stukkenZonderWeg, 0);
});

test('een stuk dwars door een weiland blijft zoals getekend en telt als stuk zonder weg', () => {
  // Twee losse wegen (x 0..200 op y 0, en x 0..200 op y 300); de route steekt het weiland over langs x = 150.
  const G = graaf([[0, 0], [100, 0], [200, 0], [0, 300], [100, 300], [200, 300]], [[0, 1], [1, 2], [3, 4], [4, 5]]);
  const route = [[0, 0], [150, 0], [150, 300], [0, 300]].map(([x, y]) => ll(x, y));
  const r = legOpWegennet(route, G);
  assert.equal(r.stukkenZonderWeg, 1);
  const uit = xyVan(r.route);
  // Het midden van het weiland (y 40..260) ligt nog precies op de getekende lijn x = 150.
  const midden = dicht(xyVan([ll(150, 40), ll(150, 260)]));
  assert.ok(Math.max(...midden.map((p) => afstandTotLijn(p, uit))) <= 0.5);
  assert.ok(hausdorff(uit, xyVan(route)) <= 1);
});

test('een lus en een rotonde blijven één doorlopende lijn', () => {
  // Lus: rondom het blok en terug naar het begin, 3 m naast de weg getekend.
  const lus = [[50, 3], [97, 3], [97, 97], [3, 97], [3, 3], [50, 3]].map(([x, y]) => ll(x, y));
  const r1 = legOpWegennet(lus, RASTER);
  const u1 = xyVan(r1.route);
  for (let i = 1; i < u1.length; i++) assert.ok(Math.hypot(u1[i].x - u1[i - 1].x, u1[i].y - u1[i - 1].y) <= 101, 'geen sprong');
  assert.ok(Math.hypot(u1[0].x - u1.at(-1).x, u1[0].y - u1.at(-1).y) <= 1, 'lus sluit');
  assert.ok(hausdorff(u1, xyVan([[50, 0], [100, 0], [100, 100], [0, 100], [0, 0], [50, 0]].map(([x, y]) => ll(x, y)))) <= 1);

  // Rotonde (straal 15 m, 16 knopen) met vier armen van 100 m; de route komt van west, gaat driekwart rond en verlaat naar zuid.
  const xy = [], E = [], N = 16;
  for (let k = 0; k < N; k++) { const a = (2 * Math.PI * k) / N; xy.push([200 + 15 * Math.cos(a), 200 + 15 * Math.sin(a)]); E.push([k, (k + 1) % N]); }
  xy.push([85, 200], [200, 315], [315, 200], [200, 85]); // armen W, N, O, Z
  E.push([16, 8], [17, 4], [18, 0], [19, 12]);
  const G = graaf(xy, E);
  const getekend = [[85, 202], [183, 202]];
  for (let k = 8; k >= -4; k--) { const a = (2 * Math.PI * k) / N; getekend.push([200 + 17 * Math.cos(a), 200 + 17 * Math.sin(a)]); }
  getekend.push([202, 85]);
  const r2 = legOpWegennet(getekend.map(([x, y]) => ll(x, y)), G);
  const u2 = xyVan(r2.route);
  for (let i = 1; i < u2.length; i++) assert.ok(Math.hypot(u2[i].x - u2[i - 1].x, u2[i].y - u2[i - 1].y) <= 101, 'geen sprong');
  // Langs de westkant, noord, oost (driekwart rond) en eruit naar zuid: komt langs de knopen 4 (N) en 0 (O).
  const dichtbij = (x, y) => Math.min(...dicht(u2).map((p) => Math.hypot(p.x - x, p.y - y)));
  assert.ok(dichtbij(200, 215) <= 1 && dichtbij(215, 200) <= 1, 'rondt de rotonde');
  assert.ok(dichtbij(200, 85) <= 1 && dichtbij(85, 200) <= 1, 'begin en eind op de armen');
  assert.equal(r2.stukkenZonderWeg, 0);
});

test('het eind blijft: route die net na een bocht eindigt, heen-en-terug, lus vanaf een hoek', () => {
  const eindOp = (pts, x, y, tol = 1) => {
    const u = xyVan(legOpWegennet(pts.map(([a, b]) => ll(a, b)), RASTER).route);
    assert.ok(Math.hypot(u.at(-1).x - x, u.at(-1).y - y) <= tol, `eind (${u.at(-1).x.toFixed(1)}, ${u.at(-1).y.toFixed(1)})`);
    return u;
  };
  // Eindigt < 10 m na een bocht: de lijn haalt de hoekknoop en eindigt hoogstens zo ver van het getekende eind als dat stukje lang is.
  for (const n of [5, 8]) {
    const u = eindOp([[0, 0], [200, 0], [200, n]], 200, n, n + 0.5);
    assert.ok(Math.min(...dicht(u).map((p) => Math.hypot(p.x - 200, p.y))) <= 0.5, 'langs de hoekknoop');
  }
  eindOp([[0, 0], [200, 0], [200, 30]], 200, 30);
  const u3 = eindOp([[0, 0], [150, 0], [0, 0]], 0, 0);
  assert.ok(Math.min(...dicht(u3).map((p) => Math.hypot(p.x - 150, p.y))) <= 1, 'keerpunt blijft');
  // Lus vanaf een hoek, op de weg getekend: sluit precies en is 400 m.
  const u5 = xyVan(legOpWegennet([[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]].map(([a, b]) => ll(a, b)), RASTER).route);
  assert.ok(Math.hypot(u5[0].x - u5.at(-1).x, u5[0].y - u5.at(-1).y) <= 1, 'lus op de weg sluit');
  let L5 = 0; for (let i = 1; i < u5.length; i++) L5 += Math.hypot(u5[i].x - u5[i - 1].x, u5[i].y - u5[i - 1].y);
  assert.ok(Math.abs(L5 - 400) <= 1, `lengte ${L5.toFixed(1)}`);
  const u4 = xyVan(legOpWegennet([[3, 3], [97, 3], [97, 97], [3, 97], [3, 3]].map(([a, b]) => ll(a, b)), RASTER).route);
  // Begin en eind liggen op de projectie van (3, 3) op een van beide wegen: hoogstens 3·√2 ≈ 4,3 m uit elkaar; samen ≤ 5 m.
  assert.ok(Math.hypot(u4[0].x - u4.at(-1).x, u4[0].y - u4.at(-1).y) <= 5, 'lus sluit binnen 5 m');
  let L = 0; for (let i = 1; i < u4.length; i++) L += Math.hypot(u4[i].x - u4[i - 1].x, u4[i].y - u4[i - 1].y);
  assert.ok(L >= 393.5, // 400 m min. twee keer 3 m (begin en eind op de projectie van (3, 3))
    `lengte ${L.toFixed(1)}`);
});
