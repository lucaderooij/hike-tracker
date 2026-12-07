#!/usr/bin/env node
// Ronde 5 Taak 10: GPX-proef voor het wegennet (HMM), vooraf vastgelegd in docs/DECISIONS.md ("Ronde 5 Taak 10, Stap 1").
// (a) gpx-a: de echte GPX-routes als waar looppad (de 8 looppaden van de bank lopen langs deze route), ruis van de bank. Wegen en vlakken
//     uit de offline kaartdata (osm.db, alleen lezen); checkpoints zoals de app: findJunctions op de wegen binnen route + 100 m
//     (clipToBbox/routeBbox, matchToleranceM 12, mergeM 5 = DEFAULT_SETTINGS). Ruisklasse per plek zoals de bank: omgevingsKaart op de
//     vlakken; basissoort 'dorp' en geen bereiksgaten (alle vijf routes liggen bij Abcoude, gelijk aan bankgebied abcoude).
// (b) gpx-b: de 7 bankgebieden met een "getekende route": de app krijgt het ware pad (de bankroute) 3–6 m zijwaarts verschoven
//     (per gebied één vaste kant; afstand 4,5 ± 1,5 m, golvend over 400 m) en vereenvoudigd met Douglas-Peucker 5 m. De wandelaars
//     lopen langs de echte route; checkpoints, routeafstand en wegennet-gang komen uit de getekende route.
//   node scripts/onderzoek/hmm-gpx-proef.js --maak --osmdb <osm.db> --uit <gpx-omgevingen.json>
//   node scripts/onderzoek/hmm-gpx-proef.js --bron gpx-a|gpx-b --omg <gpx-omgevingen.json> [--seeds 20] [--werkers 4] --json uit.json
//   node scripts/onderzoek/hmm-gpx-proef.js --rapport uit.json
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { projector, lijn, rng } from '../vergelijk-adaptief.js';
import { OMGEVINGEN, laadOmgeving, ROOT, HALF_M, bboxVan } from '../simulatie/omgevingen.js';
import { maakGraaf } from '../simulatie/routes.js';
import { omgevingsKaart } from '../simulatie/ruis.js';
import { bereidVoor } from '../simulatie/paden.js';
import { ruimVariantenOp } from '../simulatie/varianten.js';
import { findJunctions } from '../../server/geo/junctions.js';
import { routeIndex } from '../../server/geo/route.js';
import { routeBbox, clipToBbox } from '../../server/geo/osm.js';
import { parseGpx } from '../../server/geo/gpx.js';

export const GPX_ROUTES = { speeltuin: 'routes/abcoude-speeltuin-4km.gpx', komoot: 'test/fixtures/route-komoot.gpx', trk: 'test/fixtures/route-trk.gpx',
  rte: 'test/fixtures/route-rte.gpx', demo: 'test/fixtures/demo-route.gpx' };
const JUNCTIE = { matchToleranceM: 12, mergeM: 5 }; // DEFAULT_SETTINGS (server/db/repo.js)
const checkpointsApp = (route, wegen) => findJunctions(route, clipToBbox(wegen, routeBbox(route, 100)), JUNCTIE);

/** Douglas–Peucker op XY-punten (open lijn). */
export function dp(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [i, j] = st.pop(); let md = 0, mk = -1;
    const a = pts[i], b = pts[j], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
    for (let k = i + 1; k < j; k++) {
      const d = L ? Math.abs(dy * (pts[k].x - a.x) - dx * (pts[k].y - a.y)) / L : Math.hypot(pts[k].x - a.x, pts[k].y - a.y);
      if (d > md) { md = d; mk = k; }
    }
    if (md > eps && mk > 0) { keep[mk] = 1; st.push([i, mk], [mk, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}
/** Getekende route: elk punt (om de 2 m bemonsterd) loodrecht verschoven over 3–6 m naar één kant, daarna Douglas-Peucker 5 m. */
export function getekend(route, naam) {
  const P = projector(route[0]); const R = lijn(route.map(P.xy));
  const r = rng('getekend', naam); const kant = r.u() < 0.5 ? -1 : 1, fase = 2 * Math.PI * r.u();
  const pts = [];
  for (let s = 0; s <= R.length; s += 2) {
    const a = R.at(Math.max(0, s - 5)), b = R.at(Math.min(R.length, s + 5)), n = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const off = kant * (4.5 + 1.5 * Math.sin((2 * Math.PI * s) / 400 + fase)), q = R.at(s);
    pts.push({ x: q.x - ((b.y - a.y) / n) * off, y: q.y + ((b.x - a.x) / n) * off });
  }
  return dp(pts, 5).map((q) => { const l = P.ll(q); return { lat: Math.round(l.lat * 1e6) / 1e6, lon: Math.round(l.lon * 1e6) / 1e6 }; });
}

// ---------- omgevingen maken (eenmalig, uit osm.db) ----------
async function maak(osmdb, uitFile) {
  const { openOsmDb } = await import('../../server/services/osmLocal.js');
  const osm = openOsmDb(osmdb);
  const uit = { bron: `© OpenStreetMap-bijdragers (ODbL), osm.db van ${osm.meta.replicationTimestamp ? new Date(osm.meta.replicationTimestamp * 1000).toISOString().slice(0, 10) : '?'}`, a: {} };
  for (const [naam, file] of Object.entries(GPX_ROUTES)) {
    const route = parseGpx(readFileSync(join(ROOT, file), 'utf8')).points.map((p) => ({ lat: p.lat, lon: p.lon }));
    const la = route.map((p) => p.lat), lo = route.map((p) => p.lon);
    const midden = { lat: (Math.min(...la) + Math.max(...la)) / 2, lon: (Math.min(...lo) + Math.max(...lo)) / 2 };
    const P = projector(midden);
    const half = Math.max(...route.map((p) => { const q = P.xy(p); return Math.max(Math.abs(q.x), Math.abs(q.y)); })) + HALF_M;
    const bbox = bboxVan(midden, half);
    const wegen = osm.query(bbox);
    const vlakken = osm.vlakkenRond(midden.lat, midden.lon, half * Math.SQRT2)
      .map((v) => { const xy = v.ring.map(([a, b]) => P.xy({ lat: a, lon: b }));
        const opp = Math.abs(xy.reduce((s, p, i) => { const q = xy[(i + 1) % xy.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2); return { ...v, opp }; })
      .sort((a, b) => b.opp - a.opp).map(({ soort, ring }) => ({ soort, ring }));
    uit.a[naam] = { file, midden, half, bbox, wegen, vlakken, route: route.map((p) => [p.lat, p.lon]) };
    const cps = checkpointsApp(route, wegen);
    console.log(`${naam}: ${route.length} punten, ${Math.round(routeIndex(route).cum.at(-1))} m, ${wegen.elements.length} wegen, ${vlakken.length} vlakken, ${cps.length} checkpoints`);
  }
  osm.close();
  writeFileSync(uitFile, JSON.stringify(uit));
}

// ---------- gebied voor de bank (zelfde vorm als gebiedD in run.js) ----------
const omgCache = new Map(), dCache = new Map();
function maakD(o, Rwaar) {
  const P = projector(o.route[0]);
  const R = Rwaar ?? lijn(o.route.map(P.xy));
  const G = maakGraaf(o.wegen, o.route[0]);
  const kaart = omgevingsKaart(o);
  const Rapp = lijn(o.route.map(P.xy));
  const cpsXY = o.checkpoints.map((c) => ({ ...P.xy(c), seq: c.seq, routeDistanceM: c.routeDistanceM }));
  const straatRichting = (lat, lon) => {
    const q = P.xy({ lat, lon }); let best = 0, bd = Infinity;
    for (let i = 1; i < Rapp.pts.length; i++) {
      const a = Rapp.pts[i - 1], b = Rapp.pts[i], bx = b.x - a.x, by = b.y - a.y, L2 = bx * bx + by * by;
      const t = L2 ? Math.max(0, Math.min(1, ((q.x - a.x) * bx + (q.y - a.y) * by) / L2)) : 0;
      const d = Math.hypot(q.x - a.x - t * bx, q.y - a.y - t * by); if (d < bd) { bd = d; best = Math.atan2(by, bx); }
    }
    return best;
  };
  return { o, P, R, G, kaart, straatRichting, route: o.route.map((p) => [p.lat, p.lon]), routeLengthM: o.routeLengthM, cps: o.checkpoints, cpsXY,
    ...bereidVoor(G, R, cpsXY) };
}
/** bron 'gpx-a' (naam uit GPX_ROUTES, omgevingen uit omgFile) of 'gpx-b' (naam = bankgebied). */
export function gebiedGpx(bron, naam, omgFile) {
  const k = `${bron}:${naam}`;
  if (dCache.has(k)) return dCache.get(k);
  let D;
  if (bron === 'gpx-a') {
    if (!omgCache.has(omgFile)) omgCache.set(omgFile, JSON.parse(readFileSync(omgFile, 'utf8')));
    const x = omgCache.get(omgFile).a[naam];
    const route = x.route.map(([lat, lon]) => ({ lat, lon }));
    const o = { naam: k, soort: 'dorp', gaten: false, rijbaan: true, midden: x.midden, bbox: x.bbox, wegen: x.wegen, vlakken: x.vlakken, route,
      routeLengthM: routeIndex(route).cum.at(-1), checkpoints: checkpointsApp(route, x.wegen) };
    D = maakD(o);
  } else if (bron === 'gpx-b') {
    const b = laadOmgeving(naam);
    const route = getekend(b.route, naam);
    const o = { ...b, naam: k, route, routeLengthM: routeIndex(route).cum.at(-1), checkpoints: checkpointsApp(route, b.wegen) };
    const P = projector(route[0]);
    D = maakD(o, lijn(b.route.map(P.xy))); // wandelaars lopen langs de echte route
  } else throw new Error(`onbekende bron ${bron}`);
  dCache.set(k, D);
  return D;
}

function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; }
if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.includes('--maak')) maak(arg('osmdb'), arg('uit')).catch((e) => { console.error(e); process.exitCode = 1; });
  else if (process.argv.includes('--info')) {
    const bron = arg('bron'); const namen = bron === 'gpx-a' ? Object.keys(GPX_ROUTES) : OMGEVINGEN.map((o) => o.naam);
    for (const n of namen) { const D = gebiedGpx(bron, n, arg('omg') && resolve(arg('omg')));
      const orig = bron === 'gpx-b' ? laadOmgeving(n) : null;
      console.log(`${n}: ${Math.round(D.routeLengthM)} m, ${D.route.length} punten, ${D.cps.length} checkpoints${orig ? ` (echte route: ${orig.route.length} punten, ${orig.checkpoints.length} checkpoints)` : ''}`); }
  } else {
    const { hoofd } = await import('./wegennet-bank.js');
    hoofd({ script: 'hmm-gpx-proef.js', standaardGebieden: (bron) => (bron === 'gpx-a' ? Object.keys(GPX_ROUTES) : OMGEVINGEN.map((o) => o.naam)) })
      .catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => ruimVariantenOp(arg('tmp', tmpdir())));
  }
}
