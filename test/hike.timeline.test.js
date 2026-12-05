// Ronde 2 Taak 7: archief — spoor loopt mee met de tijdlijn, afspeelsnelheid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spoorTot, stapVoor, padMetTijden, SNELHEDEN } from '../public/js/hike/tijdlijn.js';

const punten = [[52.0, 4.0, 1000], [52.0, 4.1, 2000], [52.1, 4.1, 3000]];

test('spoorTot: vóór het eerste punt leeg', () => {
  assert.deepEqual(spoorTot(punten, 999), []);
  assert.deepEqual(spoorTot([], 5000), []);
});

test('spoorTot: ertussen een geïnterpoleerd eindpunt op t', () => {
  const s = spoorTot(punten, 1500);
  assert.equal(s.length, 2);
  assert.deepEqual(s[0], punten[0]);
  assert.ok(Math.abs(s[1][0] - 52.0) < 1e-9 && Math.abs(s[1][1] - 4.05) < 1e-9);
  assert.equal(s[1][2], 1500);
  // precies op een punt: geen extra punt
  assert.deepEqual(spoorTot(punten, 2000), punten.slice(0, 2));
});

test('spoorTot: na het laatste punt alles (zelfde array-inhoud)', () => {
  assert.deepEqual(spoorTot(punten, 3000), punten);
  assert.deepEqual(spoorTot(punten, 99999), punten);
});

test('stapVoor schaalt lineair met de snelheid', () => {
  assert.deepEqual(SNELHEDEN, [1, 2, 5, 10, 30]);
  const b = stapVoor(1, 1234);
  assert.equal(b, 1234);
  assert.equal(stapVoor(10, 1234), 10 * b);
  assert.equal(stapVoor(30, 1234), 30 * b);
  assert.equal(stapVoor(2), 2 * stapVoor(1));
});

test('padMetTijden geeft wegpunten oplopende tijden tussen de GPS-tijden', () => {
  const pad = [[52.0, 4.0], [52.0, 4.05], [52.0, 4.1], [52.05, 4.1], [52.1, 4.1]];
  const p = padMetTijden(pad, punten, { maxSpeedMps: 1e6 }); // punten liggen km's uit elkaar binnen 1 s
  assert.equal(p.length, pad.length);
  assert.deepEqual(p.map((q) => q[2]), [1000, 1500, 2000, 2500, 3000]);
  for (let i = 1; i < p.length; i++) assert.ok(p[i][2] >= p[i - 1][2]);
  assert.deepEqual(spoorTot(p, 3000).map((q) => [q[0], q[1]]), pad);
});

// --- Review-fix 1: plausibele koppeling GPS → spoor over de weg ---
import { brugMetTijden } from '../public/js/hike/tijdlijn.js';
const mPerLat = 111320;
const afst = (a, b) => Math.hypot((a[0] - b[0]) * mPerLat, (a[1] - b[1]) * mPerLat * Math.cos((a[0] * Math.PI) / 180));
// Heen langs lon 4.0000, keerpunt, terug langs lon 4.0003 (ca. 20 m ernaast).
const heenTerug = () => {
  const pad = [];
  for (let i = 0; i <= 50; i++) pad.push([52 + i * 0.0001, 4.0]);
  for (let i = 1; i <= 3; i++) pad.push([52.005, 4.0 + i * 0.0001]);
  for (let i = 49; i >= 0; i--) pad.push([52 + i * 0.0001, 4.0003]);
  return pad;
};
const heenTerugFixes = ({ ruis = false, pauze = false } = {}) => {
  const fixes = []; let ts = 0;
  for (let i = 0; i <= 50; i += 2) {
    const ruisHier = ruis && (i === 10 || i === 30);
    fixes.push([52 + i * 0.0001, ruisHier ? 4.00019 : 4.0, ts]); ts += 10000;
    if (pauze && i === 20) for (let k = 0; k < 60; k++) { fixes.push([52.002, 4.0, ts]); ts += 10000; }
  }
  for (let i = 1; i <= 3; i++) { fixes.push([52.005, 4.0 + i * 0.0001, ts]); ts += 10000; }
  for (let i = 48; i >= 0; i -= 2) { fixes.push([52 + i * 0.0001, 4.0003, ts]); ts += 10000; }
  return fixes;
};
const grootsteAfwijking = (pad, fixes) => {
  const p = padMetTijden(pad, fixes);
  let worst = 0;
  for (const f of fixes) worst = Math.max(worst, afst(spoorTot(p, f[2]).at(-1), f));
  return worst;
};

test('padMetTijden: heen-en-terug naast elkaar + een afwijkende fix springt niet naar de terugweg', () => {
  assert.ok(grootsteAfwijking(heenTerug(), heenTerugFixes({ ruis: true })) < 25);
});

test('padMetTijden: pauze halverwege + afwijkende fix na de pauze blijft op de heenweg', () => {
  assert.ok(grootsteAfwijking(heenTerug(), heenTerugFixes({ ruis: true, pauze: true })) < 25);
  assert.ok(grootsteAfwijking(heenTerug(), heenTerugFixes({ pauze: true })) < 25);
});

test('padMetTijden: pad van één punt krijgt de eindtijd; leeg pad blijft leeg', () => {
  const f = [[52, 4, 1000], [52.001, 4, 5000]];
  assert.deepEqual(padMetTijden([[52, 4]], f), [[52, 4, 5000]]);
  assert.deepEqual(padMetTijden([], f), []);
});

test('padMetTijden: sprong vooruit is begrensd op snelheid × tijd (+ marge)', () => {
  // Rechte lijn van 2 km (punt per ~11 m); de 2e fix ligt (ruis) bij het eind, maar 10 s later: max. 3 m/s × 10 s + 50 m.
  const pad = []; for (let i = 0; i <= 180; i++) pad.push([52 + i * 0.0001, 4.0]);
  const p = padMetTijden(pad, [[52, 4, 0], [52.018, 4, 10000], [52.0005, 4, 20000], [52.018, 4, 10000000]], { maxSpeedMps: 3 });
  const opT = spoorTot(p, 10000).at(-1);
  assert.ok(afst(opT, [52, 4]) <= 3 * 10 + 50 + 12, `sprong ${afst(opT, [52, 4])} m`);
});

test('brugMetTijden: brug op de terugweg krijgt tijden van de terugweg, niet van de heenweg', () => {
  // Pad: heen A→B, terug B→A over dezelfde punten.
  const heen = []; for (let i = 0; i <= 20; i++) heen.push([52 + i * 0.0001, 4.0]);
  const pad = [...heen, ...heen.slice(0, -1).reverse()];
  const padT = pad.map((q, i) => [q[0], q[1], i * 1000]);
  const brug = heen.slice(5, 10).reverse(); // ligt op de terugweg (richting A)
  const bt = brugMetTijden(brug, padT);
  assert.equal(bt.length, brug.length);
  assert.ok(bt[0][2] > 20000, `brug start ${bt[0][2]}`);
  for (let i = 1; i < bt.length; i++) assert.ok(bt[i][2] >= bt[i - 1][2]);
});

test('brugMetTijden: brugpunten die niet precies op het pad liggen krijgen de tijd van de dichtstbijzijnde plek', () => {
  const pad = []; for (let i = 0; i <= 20; i++) pad.push([52 + i * 0.0001, 4.0, i * 1000]);
  const brug = [[52.00101, 4.00001], [52.00151, 4.00002], [52.00199, 4.0]];
  const bt = brugMetTijden(brug, pad);
  assert.ok(bt[0][2] >= 9000 && bt.at(-1)[2] <= 21000 && bt[0][2] > 0);
});

// --- Review-fix 2: spoor mag niet vastlopen na een omweg over de weg ---
test('padMetTijden: afsteek door het veld vs. omweg over de weg — spoor haalt binnen enkele fixes weer in', () => {
  const Cc = Math.cos((52 * Math.PI) / 180); const P = (x, y) => [52 + y / mPerLat, 4 + x / (mPerLat * Cc)];
  const pad = [];
  for (let y = -300; y <= 0; y += 10) pad.push(P(0, y));
  for (let x = 10; x <= 300; x += 10) pad.push(P(x, 0));
  for (let y = 10; y <= 300; y += 10) pad.push(P(300, y));
  for (let x = 290; x >= 0; x -= 10) pad.push(P(x, 300));
  for (let y = 310; y <= 1300; y += 10) pad.push(P(0, y));
  const f = []; let t = 0; for (let y = -300; y <= 1300; y += 14) { f.push([...P(0, y), t]); t += 10000; }
  const p = padMetTijden(pad, f, { maxSpeedMps: 3 });
  // Vanaf 5 fixes na het terugkomen op de weg (y ≥ 370) ligt het spoor-eind dicht bij de patrouille.
  for (const x of f.filter((q) => (q[0] - 52) * mPerLat >= 370)) {
    const e = spoorTot(p, x[2]).at(-1);
    assert.ok(afst(e, x) < 30, `spoor ${Math.round(afst(e, x))} m achter bij y=${Math.round((x[0] - 52) * mPerLat)}`);
  }
});
