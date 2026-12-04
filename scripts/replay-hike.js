#!/usr/bin/env node
// Lokale replay van een hike uit een DB-KOPIE door de echte tracking + alertLoop (Uitbreiding Taak 1).
//
// Gebruik:
//   node scripts/replay-hike.js --db <pad-naar-kopie.db> --hike <id> [--settings '{"radiusM":10}'] [--tick 5]
//
// - De bron wordt alleen-lezen geopend; alles gebeurt in een verse in-memory database (route, checkpoints,
//   instellingen en teams worden gekopieerd; handmatige klokacties, overrides en hits van de bron NIET).
// - Teamfixes gaan in volgorde van ontvangst (received_at, dan ts) als uploadbatches door tracking.ingest, met een
//   geïnjecteerde klok = ontvangsttijd. Tussen batches tikt de alertLoop elke --tick seconden (standaard 5) gesimuleerde tijd.
// - --settings overschrijft hike-instellingen (bv. startRadiusM, radiusM, alertMinutes).
// - Uitvoer per team: klokevents, gelopen afstand (+ ruwe som), hits en meldingen (met soort: no_checkpoint | off_route) met UTC-tijden. Nooit echte GPS-data naar git.
// Herbruikbaar: `replay({ db, hikeId, settings })` geeft { teams: [{ name, clock, hits, alerts }] } terug.
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { createTracking } from '../server/services/tracking.js';
import { createAlertLoop } from '../server/services/alertLoop.js';
import { haversineM } from '../server/geo/geo.js';

const utc = (ms) => new Date(ms).toISOString().slice(11, 19);

export function replay({ db: file, hikeId, settings = {}, tickMs = 5000 }) {
  const src = createRepo(new DatabaseSync(file, { readOnly: true }));
  const hike = src.getHike(hikeId);
  if (!hike) throw new Error(`Hike ${hikeId} niet gevonden`);
  const repo = createRepo(openDb(':memory:'));
  const id = repo.createHike({ name: hike.name, settings: { ...hike.settings, ...settings } });
  repo.setRoute(id, hike.route, hike.routeLengthM);
  repo.replaceCheckpoints(id, src.listCheckpoints(hikeId));
  const teamMap = new Map();
  for (const t of src.listTeams(hikeId)) {
    teamMap.set(t.id, { srcId: t.id, id: repo.createTeam({ hikeId: id, name: t.name, color: t.color, code: `R${t.id}` }), name: t.name });
  }
  const fixes = src.listFixes({ hikeId }).filter((f) => f.teamId != null && teamMap.has(f.teamId))
    .sort((a, b) => (a.receivedAt ?? a.ts) - (b.receivedAt ?? b.ts) || a.ts - b.ts || a.id - b.id);
  if (!fixes.length) return { teams: [] };
  const clock = { t: fixes[0].ts };
  repo.setHikeStatus(id, 'active', clock.t);
  const alerts = [];
  const noop = () => {};
  const realtime = { emitLocation: noop, emitProgress: noop, emitClock: noop, emitHike: noop,
    emitAlert: (_h, a) => alerts.push(a) };
  const tracking = createTracking({ repo, realtime, now: () => clock.t });
  const loop = createAlertLoop({ repo, realtime, tracking, now: () => clock.t, startupGraceMs: 0 });
  // Vast tikschema (los van de batchtijden), zoals setInterval in productie.
  let nextTick = clock.t + tickMs;
  const advance = (to) => {
    while (nextTick <= to) { clock.t = nextTick; loop.tick(); nextTick += tickMs; }
    clock.t = Math.max(clock.t, to);
  };
  // Batches: zelfde team + zelfde ontvangsttijd.
  for (let i = 0; i < fixes.length;) {
    const f0 = fixes[i];
    const rcv = f0.receivedAt ?? f0.ts;
    let j = i;
    while (j < fixes.length && fixes[j].teamId === f0.teamId && (fixes[j].receivedAt ?? fixes[j].ts) === rcv) j++;
    advance(rcv);
    const team = teamMap.get(f0.teamId);
    tracking.ingest({ role: 'team', teamId: team.id, hikeId: id },
      fixes.slice(i, j).map(({ lat, lon, accuracy, ts }) => ({ lat, lon, accuracy, ts })));
    i = j;
  }
  advance(fixes.at(-1).receivedAt ?? fixes.at(-1).ts);
  const log = repo.listLog(id);
  return {
    teams: [...teamMap.values()].map((t) => ({
      name: t.name,
      fixes: fixes.filter((f) => f.teamId === t.srcId).length,
      clock: repo.listClockEvents(t.id).map((e) => ({ type: e.type, at: e.at, by: e.by,
        fallback: !!log.find((l) => l.action === `clock.${e.type}` && l.detail?.teamId === t.id && l.detail?.at === e.at)?.detail?.fallback })),
      hits: repo.listHits(t.id).map((h) => ({ seq: h.checkpointSeq, at: h.at })),
      // Uitbreiding Taak 14: gelopen afstand (klokvenster, gefilterd) en ter vergelijking de ruwe som van alle fixes.
      distanceM: tracking.distanceOf(repo.getTeam(t.id), repo.getHike(id), clock.t),
      rawSumM: Math.round(fixes.filter((f) => f.teamId === t.srcId).sort((a, b) => a.ts - b.ts)
        .reduce((s, f, i, a) => s + (i ? haversineM(a[i - 1], f) : 0), 0)),
      alerts: alerts.filter((a) => a.teamId === t.id).map((a) => ({ at: a.createdAt, kind: a.kind, minutes: a.minutes })),
    })),
  };
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const db = arg('db'), hikeId = Number(arg('hike'));
  if (!db || !Number.isInteger(hikeId)) {
    console.error('Gebruik: node scripts/replay-hike.js --db <kopie.db> --hike <id> [--settings \'{…}\'] [--tick s]');
    process.exit(1);
  }
  const settings = arg('settings') ? JSON.parse(arg('settings')) : {};
  const { teams } = replay({ db, hikeId, settings, tickMs: 1000 * Number(arg('tick') ?? 5) });
  console.log(`Replay hike ${hikeId}${Object.keys(settings).length ? ` met ${JSON.stringify(settings)}` : ''} (tijden UTC)`);
  for (const t of teams) {
    console.log(`\n${t.name} — ${t.fixes} fixes, ${t.hits.length} hits, ${t.alerts.length} meldingen`);
    for (const c of t.clock) console.log(`  klok ${c.type} ${utc(c.at)} (${c.by}${c.fallback ? ', terugval' : ''})`);
    console.log(`  afstand: ${t.distanceM} m gelopen (ruwe som alle fixes ${t.rawSumM} m)`);
    console.log(`  hits: ${t.hits.map((h) => `cp${h.seq + 1} ${utc(h.at)}`).join(', ') || '–'}`);
    for (const a of t.alerts) console.log(`  melding ${a.kind} ${utc(a.at)} (${a.minutes} min ${a.kind === 'off_route' ? 'buiten de route' : 'zonder checkpoint'})`);
  }
}
