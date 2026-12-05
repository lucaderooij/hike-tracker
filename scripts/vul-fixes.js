#!/usr/bin/env node
// Prestatiemeting (ronde 2 Taak 16, ontwikkeltool): vult een SCRATCH-database vooraf met fixes langs de route, zodat een
// meting het volume van ~2 uur lopen heeft (100 teams × 1 fix per 3 s × 2 u ≈ 240 000). Nooit op de productiedatabase.
// De server moet dan uit staan (één schrijver).
//
// Gebruik: node scripts/vul-fixes.js --db <pad/hike-tracker.db> --hike <id> --gpx <route.gpx> [--per-team 2000] [--interval-ms 3000]
//   Elk aangezet team krijgt --per-team fixes, eindigend 5 min vóór nu, lopend (5 km/u, heen en weer) langs de route met
//   ~4 m GPS-ruis en een eigen startpunt.
import { readFileSync } from 'node:fs';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { parseGpx } from '../server/geo/gpx.js';
import { polylineLengths } from '../server/geo/geo.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const dbPad = arg('--db'); const hikeId = Number(arg('--hike')); const gpx = arg('--gpx');
const perTeam = Number(arg('--per-team', 2000)); const stapMs = Number(arg('--interval-ms', 3000));
if (!dbPad || !hikeId || !gpx) { console.error('--db, --hike en --gpx zijn verplicht'); process.exit(1); }
if (/[\\/]app[\\/]data/.test(dbPad)) { console.error('Weigert: lijkt de productiedatabase'); process.exit(1); }

const pts = parseGpx(readFileSync(gpx, 'utf8')).points;
const cum = polylineLengths(pts); const len = cum.at(-1);
const op = (d) => {
  d = ((d % (2 * len)) + 2 * len) % (2 * len); if (d > len) d = 2 * len - d; // heen en weer
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
  const f = cum[hi] > cum[lo] ? (d - cum[lo]) / (cum[hi] - cum[lo]) : 0;
  return { lat: pts[lo].lat + f * (pts[hi].lat - pts[lo].lat), lon: pts[lo].lon + f * (pts[hi].lon - pts[lo].lon) };
};
const ruis = () => (Math.random() + Math.random() + Math.random() - 1.5) * 4 / 111320;

const repo = createRepo(openDb(dbPad));
const teams = repo.actieveTeams(hikeId);
if (!teams.length) { console.error(`Geen aangezette teams in hike ${hikeId}`); process.exit(1); }
const eind = Date.now() - 5 * 60_000; const begin = eind - (perTeam - 1) * stapMs;
let n = 0;
teams.forEach((team, ti) => {
  const start = (ti / teams.length) * len * 0.3;
  const rijen = [];
  for (let i = 0; i < perTeam; i++) {
    const ts = begin + i * stapMs;
    const p = op(start + (i * stapMs / 1000) * (5 / 3.6));
    rijen.push({ hikeId, teamId: team.id, lat: p.lat + ruis(), lon: p.lon + ruis(), accuracy: 8, ts, receivedAt: ts });
  }
  repo.transaction(() => repo.insertFixes(rijen));
  n += rijen.length;
});
const totaal = repo.listFixes({ hikeId }).length;
console.log(`[vul] ${n} fixes toegevoegd voor ${teams.length} teams; hike ${hikeId} heeft nu ${totaal} fixes`);
