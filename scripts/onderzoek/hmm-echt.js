#!/usr/bin/env node
// Ronde 4 Taak 8: HMM-afstrepen op echte hikes (alleen op een KOPIE van de productiedatabase). Vergelijkt per team de hits van de
// huidige code (replay-hike.js) met die van elke HMM-variant/modus en bekijkt elk verschil automatisch:
// - kleinste afstand van een bruikbare fix (accuracy ≤ 50 m) tot het checkpoint;
// - of de huidige code dat checkpoint ook in een latere/eerdere volgorde wel had.
// Uitvoer: ALLEEN opgetelde aantallen (geen namen, coördinaten of tijden).
//   node scripts/onderzoek/hmm-echt.js --db <kopie.db> [--hikes 1,2]
import { DatabaseSync } from 'node:sqlite';
import { createRepo } from '../../server/db/repo.js';
import { haversineM } from '../../server/geo/geo.js';
import { replay } from '../replay-hike.js';
import { puntTotStuk } from './parallelCheck.js';
import { bereidGraaf, hmmAfstrepen, HMM, HMM_VARIANTEN, MODI } from './hmm-afstrepen.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const db = arg('db');
const src = createRepo(new DatabaseSync(db, { readOnly: true }));
const hikes = arg('hikes') ? arg('hikes').split(',').map(Number) : src.listHikes().map((h) => h.id);
const band = (d) => (d <= 15 ? '≤ 15 m' : d <= 30 ? '15–30 m' : d <= 50 ? '30–50 m' : '> 50 m');
const tel = {}; const meta = { hikes: 0, teams: 0, cps: 0, refHits: 0, zonderGraaf: 0, ms: [], fixes: 0 };
for (const id of hikes) {
  const hike = src.getHike(id); const cps = src.listCheckpoints(id);
  if (!hike || !cps.length) continue;
  const row = src.getHikeGraph(id); const graph = row ? JSON.parse(row.json) : null;
  if (!graph) { meta.zonderGraaf++; continue; }
  const G = bereidGraaf(graph, hike.route.map((p) => [p.lat, p.lon]));
  const rp = replay({ db, hikeId: id });
  const teams = src.listTeams(id);
  meta.hikes++; meta.cps += cps.length;
  rp.teams.forEach((rt, i) => {
    const t = teams[i];
    const fixes = src.listFixes({ hikeId: id, teamId: t.id }).map((f) => ({ ...f, rcv: f.receivedAt ?? f.ts }));
    if (!fixes.length) return;
    meta.teams++; meta.refHits += rt.hits.length; meta.fixes += fixes.length;
    const refSet = new Set(rt.hits.map((h) => h.seq));
    const goed = fixes.filter((f) => f.accuracy <= 50).sort((a, b) => a.ts - b.ts);
    const minFix = (c) => Math.min(...goed.map((f) => haversineM(f, c)));
    // ligt het checkpoint in een GPS-gat? het lijnstuk tussen twee opeenvolgende fixes dat het dichtst langs het checkpoint gaat, duurt > 60 s
    const k = Math.cos((goed[0]?.lat ?? 52) * Math.PI / 180) * 111_195, xy = (p) => ({ x: p.lon * k, y: p.lat * 111_195 });
    const inGat = (c) => {
      let best = Infinity, gat = false;
      for (let i = 1; i < goed.length; i++) {
        const a = goed[i - 1], b = goed[i], d = puntTotStuk(xy(c), xy(a), xy(b)).d;
        if (d < best) { best = d; gat = b.ts - a.ts > 60_000; }
      }
      return gat;
    };
    const soort = (c) => `${band(minFix(c))}${inGat(c) ? ', in een GPS-gat' : ''}`;
    for (const naam of Object.keys(HMM_VARIANTEN)) {
      const h = hmmAfstrepen(G, fixes, cps, { ...HMM_VARIANTEN[naam], P: HMM });
      meta.ms.push(h.ms / fixes.length);
      for (const m of MODI) {
        const k = `${naam} ${m}`; const x = (tel[k] ??= { hits: 0, alleenHmm: {}, alleenRef: {}, zelfde: 0 });
        const hs = new Set(h[m].map((q) => q.seq)); x.hits += hs.size;
        for (const c of cps) {
          const a = hs.has(c.seq), b = refSet.has(c.seq);
          if (a && b) x.zelfde++;
          else if (a) { const bd = soort(c); x.alleenHmm[bd] = (x.alleenHmm[bd] ?? 0) + 1; }
          else if (b) { const bd = soort(c); x.alleenRef[bd] = (x.alleenRef[bd] ?? 0) + 1; }
        }
      }
    }
  });
}
meta.ms.sort((a, b) => a - b);
console.log(JSON.stringify({ hikes: meta.hikes, teams: meta.teams, checkpoints: meta.cps, refHits: meta.refHits, zonderGraaf: meta.zonderGraaf,
  msPerFixMed: meta.ms[meta.ms.length >> 1], msPerFixMax: meta.ms.at(-1), tel }, null, 1));
