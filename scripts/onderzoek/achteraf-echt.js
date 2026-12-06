#!/usr/bin/env node
// Ronde 4 Taak 9: achteraf corrigeren op echte hikes (alleen op een KOPIE van de productiedatabase). Per team: live = replay-hike.js
// (huidige code), achteraf = m1–m4 (achteraf.js; m2 alleen met wegennet). Elk voorstel (toevoegen: achteraf wel, live niet; schrappen:
// live wel, achteraf niet) wordt automatisch bekeken: kleinste afstand van een bruikbare fix tot het checkpoint, in een GPS-gat of niet,
// en de kans. Ook: hoeveel handmatige keuzes van leiding er zijn en dat die blijven staan. Uitvoer: ALLEEN opgetelde aantallen.
//   node scripts/onderzoek/achteraf-echt.js --db <kopie.db> [--hikes 1,2]
import { DatabaseSync } from 'node:sqlite';
import { createRepo } from '../../server/db/repo.js';
import { haversineM } from '../../server/geo/geo.js';
import { replay } from '../replay-hike.js';
import { puntTotStuk } from './parallelCheck.js';
import { bereidGraaf } from './hmm-afstrepen.js';
import { achteraf } from './achteraf.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const db = arg('db');
const src = createRepo(new DatabaseSync(db, { readOnly: true }));
const hikes = arg('hikes') ? arg('hikes').split(',').map(Number) : src.listHikes().map((h) => h.id);
const band = (d) => (d <= 15 ? '≤ 15 m' : d <= 30 ? '15–30 m' : d <= 50 ? '30–50 m' : '> 50 m');
const kb = (k) => (k >= 0.9 ? 'kans ≥ 90 %' : k <= 0.1 ? 'kans ≤ 10 %' : 'kans 10–90 %');
const tel = {}; const meta = { hikes: 0, teams: 0, teamCps: 0 /* team × checkpoint */, liveHits: 0, metWegennet: 0, overrides: 0, overridesBehouden: 0, ms: 0, fixes: 0 };
const plus = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
for (const id of hikes) {
  const hike = src.getHike(id); const cps = src.listCheckpoints(id);
  if (!hike || !cps.length) continue;
  const row = src.getHikeGraph(id); const G = row ? bereidGraaf(JSON.parse(row.json), hike.route.map((p) => [p.lat, p.lon])) : null;
  const rp = replay({ db, hikeId: id });
  const teams = src.listTeams(id);
  meta.hikes++; if (G) meta.metWegennet++;
  rp.teams.forEach((rt, i) => {
    const t = teams[i];
    const fixes = src.listFixes({ hikeId: id, teamId: t.id });
    if (!fixes.length) return;
    const overrides = src.listOverrides(t.id);
    meta.teams++; meta.teamCps += cps.length; meta.liveHits += rt.hits.length; meta.fixes += fixes.length; meta.overrides += overrides.length;
    const t0 = performance.now();
    const r = achteraf({ cps, fixes, G, overrides, alleOordelen: true });
    meta.ms += performance.now() - t0;
    const ov = new Map(overrides.map((o) => [o.checkpointSeq, o.status]));
    for (const o of r.oordeel) if (ov.has(o.seq) && o.handmatig && o.status === (ov.get(o.seq) === 'hit' ? 'gehaald' : 'niet')) meta.overridesBehouden++;
    const live = new Set(rt.hits.map((h) => h.seq));
    const goed = fixes.filter((f) => f.accuracy <= 50).sort((a, b) => a.ts - b.ts);
    const minFix = (c) => Math.min(...goed.map((f) => haversineM(f, c)));
    const k = Math.cos((goed[0]?.lat ?? 52) * Math.PI / 180) * 111_195, xy = (p) => ({ x: p.lon * k, y: p.lat * 111_195 });
    const inGat = (c) => { let best = Infinity, gat = false;
      for (let j = 1; j < goed.length; j++) { const d = puntTotStuk(xy(c), xy(goed[j - 1]), xy(goed[j])).d; if (d < best) { best = d; gat = goed[j].ts - goed[j - 1].ts > 60_000; } }
      return gat; };
    for (const [m, oordeel] of Object.entries(r.oordelen)) {
      const x = (tel[m] ??= { gehaald: 0, zelfde: 0, toevoegen: {}, schrappen: {}, toevoegenKans: {}, schrappenKans: {}, handmatigGewonnen: 0 });
      for (const o of oordeel) {
        const c = cps.find((q) => q.seq === o.seq);
        if (o.status === 'gehaald') x.gehaald++;
        if (o.handmatig) { if ((o.uitleg.script === 'gehaald') !== (o.status === 'gehaald')) x.handmatigGewonnen++; continue; }
        const a = o.status === 'gehaald', b = live.has(o.seq);
        if (a === b) { x.zelfde++; continue; }
        const soort = `${band(minFix(c))}${inGat(c) ? ', in een GPS-gat' : ''}`;
        if (a) { plus(x.toevoegen, soort); plus(x.toevoegenKans, kb(o.kans)); } else { plus(x.schrappen, soort); plus(x.schrappenKans, kb(o.kans)); }
      }
    }
  });
}
console.log(JSON.stringify({ ...meta, msPerFix: meta.fixes ? +(meta.ms / meta.fixes).toFixed(4) : null, tel }, null, 1));
