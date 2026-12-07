#!/usr/bin/env node
// Ronde 6 Taak 11, Stap 2: waarom gaf de getekende route in GPX-proef (b) meer checkpoints? Per bankgebied het aantal checkpoints
// (zoals de app: findJunctions op de wegen binnen route + 100 m, matchToleranceM 12, mergeM 5) met
//   waar   = de echte bankroute; getekend = getekend() uit hmm-gpx-proef.js (verschoven 4,5 ± 1,5 m + Douglas-Peucker 5 m);
//   weg    = de getekende route na legOpWegennet; en ter diagnose: alleen-verschoven (zonder DP) en alleen-DP (niet verschoven).
// "gedeeld" = checkpoints binnen 12 m van een checkpoint van de echte route; "extra" = de rest.
//   node scripts/onderzoek/route-op-wegennet-analyse.js
import { OMGEVINGEN, laadOmgeving } from '../simulatie/omgevingen.js';
import { getekend, dp } from './hmm-gpx-proef.js';
import { projector, lijn, rng } from '../vergelijk-adaptief.js';
import { legOpWegennet } from './route-op-wegennet.js';
import { findJunctions } from '../../server/geo/junctions.js';
import { routeBbox, clipToBbox } from '../../server/geo/osm.js';
import { buildWalkGraph } from '../../server/services/walkGraph.js';
import { haversineM } from '../../server/geo/geo.js';

const JUNCTIE = { matchToleranceM: 12, mergeM: 5 };
const cps = (route, wegen) => findJunctions(route, clipToBbox(wegen, routeBbox(route, 100)), JUNCTIE);

/** Zelfde verschuiving als getekend(), met of zonder DP (diagnose). */
function verschoven(route, naam, metDp) {
  const P = projector(route[0]); const R = lijn(route.map(P.xy));
  const r = rng('getekend', naam); const kant = r.u() < 0.5 ? -1 : 1, fase = 2 * Math.PI * r.u();
  const pts = [];
  for (let s = 0; s <= R.length; s += 2) {
    const a = R.at(Math.max(0, s - 5)), b = R.at(Math.min(R.length, s + 5)), n = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const off = kant * (4.5 + 1.5 * Math.sin((2 * Math.PI * s) / 400 + fase)), q = R.at(s);
    pts.push({ x: q.x - ((b.y - a.y) / n) * off, y: q.y + ((b.x - a.x) / n) * off });
  }
  return (metDp ? dp(pts, 5) : pts).map(P.ll);
}
function alleenDp(route) { const P = projector(route[0]); return dp(route.map(P.xy), 5).map(P.ll); }
const gedeeld = (A, W) => A.filter((c) => W.some((w) => haversineM(c, w) <= 12)).length;
/** Soort van elk checkpoint: bron (osm-node / crossing / roundabout) + highway-typen van de ways bij die knoop of de overgestoken way. */
function redenen(A, wegen) {
  const tags = new Map(), bijKnoop = new Map();
  for (const e of wegen.elements) if (e.type === 'way') {
    const h = e.tags?.highway + (e.tags?.footway ? `/${e.tags.footway}` : '');
    tags.set(e.id, h);
    for (const n of e.nodes ?? []) { if (!bijKnoop.has(n)) bijKnoop.set(n, new Set()); bijKnoop.get(n).add(h); }
  }
  const t = {};
  for (const c of A) {
    const w = c.osmWayId != null ? tags.get(c.osmWayId) : [...(bijKnoop.get(c.osmNodeId) ?? [])].sort().join('+');
    const k = `${c.source} ${w ?? '?'}`; t[k] = (t[k] ?? 0) + 1;
  }
  return t;
}

const rijen = [];
for (const { naam } of OMGEVINGEN) {
  const b = laadOmgeving(naam);
  const waar = cps(b.route, b.wegen);
  const get = getekend(b.route, naam);
  const G = buildWalkGraph(clipToBbox(b.wegen, routeBbox(get, 100)));
  const t0 = Date.now();
  const w = legOpWegennet(get, G);
  const ms = Date.now() - t0;
  const c = { waar, getekend: cps(get, b.wegen), weg: cps(w.route, b.wegen), verschoven: cps(verschoven(b.route, naam, false), b.wegen),
    dp: cps(alleenDp(b.route), b.wegen), wegVanWaar: cps(legOpWegennet(b.route, G).route, b.wegen) };
  const rij = { naam, punten: { waar: b.route.length, getekend: get.length, weg: w.route.length }, afwijkingM: w.afwijkingM, stukkenZonderWeg: w.stukkenZonderWeg, ms };
  for (const [k, A] of Object.entries(c)) rij[k] = { n: A.length, gedeeld: gedeeld(A, waar), extra: A.length - gedeeld(A, waar), gemist: waar.length - gedeeld(waar, A) };
  rij.soortenExtraGetekend = redenen(c.getekend.filter((x) => !waar.some((y) => haversineM(x, y) <= 12)), b.wegen);
  // Dubbel geteld: echte checkpoints met meer dan één getekend checkpoint binnen 12 m.
  rij.dubbelGetekend = waar.filter((w) => c.getekend.filter((x) => haversineM(x, w) <= 12).length > 1).length;
  rijen.push(rij);
  console.log(JSON.stringify(rij));
}
