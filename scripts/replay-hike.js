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
// - Uitbreiding Taak 16: staat er in de kopie een wegennet (hike_graph, bv. via de server of een andere kopie), dan
//   rekent de replay de afstand over de weg (map-matching) en toont ook de gefilterde GPS-afstand (Taak 14).
//   Dan ook per team: routedekking (route ≤ 25 m van het ruwe spoor), meters gematcht spoor buiten de route (> 25 m),
//   criterium c op 25 m in beide richtingen (gematcht → ruw, ruw → gematcht; aandeel meters), punten zonder kandidaat,
//   bruggen en rekentijd van de matching.
// - Uitvoer per team: klokevents, gelopen afstand (+ ruwe som), hits en meldingen (met soort: no_checkpoint | off_route) met UTC-tijden. Nooit echte GPS-data naar git.
// Herbruikbaar: `replay({ db, hikeId, settings })` geeft { teams: [{ name, clock, hits, alerts }] } terug.
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

// Ronde 4 Taak 12: adaptief afstrepen (variant `aan`) werkt alleen met HT_GPS_ADAPTIEF=1; deze meting draait altijd met de vlag.
// Gelezen bij elke aanroep, dus hier zetten volstaat (ook voor de werkers, die dit bestand opnieuw laden).
process.env.HT_GPS_ADAPTIEF = '1';
import { resolve } from 'node:path';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { createTracking } from '../server/services/tracking.js';
import { createAlertLoop } from '../server/services/alertLoop.js';
import { haversineM } from '../server/geo/geo.js';
import { walkedDistanceM, teamWindow, cleanFixes } from '../server/logic/distance.js';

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
  let graph = null;
  try { const row = src.getHikeGraph(hikeId); graph = row ? JSON.parse(row.json) : null; } catch { /* oude kopie zonder hike_graph */ }
  const walkGraph = graph ? { get: () => graph, ensure: async () => graph } : null;
  const tracking = createTracking({ repo, realtime, now: () => clock.t, walkGraph });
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
      match: graph ? matchReport(tracking, repo, repo.getTeam(t.id), repo.getHike(id), clock.t) : null, // eerst: koude rekentijd
      ...tracking.distanceInfo(repo.getTeam(t.id), repo.getHike(id), clock.t),
      gpsDistanceM: ((all) => walkedDistanceM(all, teamWindow(all, repo.listClockEvents(t.id), repo.getHike(id).settings, clock.t)))(
        repo.listFixes({ hikeId: id, teamId: t.id })),
      rawSumM: Math.round(fixes.filter((f) => f.teamId === t.srcId).sort((a, b) => a.ts - b.ts)
        .reduce((s, f, i, a) => s + (i ? haversineM(a[i - 1], f) : 0), 0)),
      alerts: alerts.filter((a) => a.teamId === t.id).map((a) => ({ at: a.createdAt, kind: a.kind, minutes: a.minutes })),
    })),
  };
}

// Uitbreiding Taak 16: meetbare vergelijking gematcht spoor ↔ ruw spoor ↔ route (25 m).
const C_M = 25;
const llOf = (q) => (Array.isArray(q) ? { lat: q[0], lon: q[1] } : q);
function distToLineM(p, line) {
  const k = Math.cos((p.lat * Math.PI) / 180) * 111_195; let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = llOf(line[i - 1]), b = llOf(line[i]);
    const bx = (b.lon - a.lon) * k, by = (b.lat - a.lat) * 111_195, px = (p.lon - a.lon) * k, py = (p.lat - a.lat) * 111_195;
    const L2 = bx * bx + by * by, t = L2 ? Math.max(0, Math.min(1, (px * bx + py * by) / L2)) : 0;
    best = Math.min(best, Math.hypot(px - t * bx, py - t * by));
  }
  return best;
}
/** Meters van lijn a binnen r m van lijn b (monsters per ≤ 5 m): { inM, totalM }. */
function metersWithin(a, b, r) {
  let inM = 0, totalM = 0;
  for (let i = 1; i < a.length; i++) {
    const p = llOf(a[i - 1]), q = llOf(a[i]), L = haversineM(p, q), n = Math.max(1, Math.ceil(L / 5));
    for (let s = 0; s < n; s++) {
      const f = (s + 0.5) / n;
      totalM += L / n;
      if (b.length > 1 && distToLineM({ lat: p.lat + f * (q.lat - p.lat), lon: p.lon + f * (q.lon - p.lon) }, b) <= r) inM += L / n;
    }
  }
  return { inM, totalM };
}
/** Criterium c gematcht → ruw zonder de bruggen (kortste pad over een GPS-gat ligt per definitie niet bij het ruwe spoor). */
function withoutBridges(m, raw) {
  const key = (a, b) => `${a[0]},${a[1]}|${b[0]},${b[1]}`;
  const inBridge = new Set(m.bridges.flatMap((b) => b.slice(1).flatMap((q, i) => [key(b[i], q), key(q, b[i])])));
  let inM = 0, totalM = 0;
  for (let i = 1; i < m.path.length; i++) {
    if (inBridge.has(key(m.path[i - 1], m.path[i]))) continue;
    const r = metersWithin([m.path[i - 1], m.path[i]], raw, C_M);
    inM += r.inM; totalM += r.totalM;
  }
  return { inM, totalM };
}
function matchReport(tracking, repo, team, hike, t) {
  const t0 = performance.now();
  const m = tracking.matchedOf(team, hike, t).match;
  const ms = Math.round(performance.now() - t0);
  if (!m) return null;
  const fixes = repo.listFixes({ hikeId: hike.id, teamId: team.id });
  const o = teamWindow(fixes, repo.listClockEvents(team.id), hike.settings, t);
  const raw = cleanFixes(fixes, o.maxAccuracyM).filter((f) => f.ts >= (o.fromTs ?? -Infinity) && f.ts <= (o.toTs ?? Infinity));
  const pct = (x) => (x.totalM ? (100 * x.inM) / x.totalM : 100);
  const cover = metersWithin(hike.route, raw, C_M), onRoute = metersWithin(m.path, hike.route, C_M);
  return { coverM: Math.round(cover.inM), coverPct: Math.round(pct(cover)), outsideRouteM: Math.round(onRoute.totalM - onRoute.inM),
    cMatchedToRaw: pct(metersWithin(m.path, raw, C_M)), cMatchedToRawNoBridges: pct(withoutBridges(m, raw)), cRawToMatched: pct(metersWithin(raw, m.path, C_M)),
    noCandidate: m.stats.noCandidate, bridges: m.stats.bridges, ms };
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
    console.log(`  afstand: ${t.distanceM} m gelopen${t.distanceSource === 'weg' ? ` over de weg (gefilterd GPS ${t.gpsDistanceM} m)` : ''} (ruwe som alle fixes ${t.rawSumM} m)`);
    const m = t.match;
    if (m) {
      console.log(`  over de weg: routedekking ${m.coverM} m (${m.coverPct} %), buiten de route ${m.outsideRouteM} m, ` +
        `criterium c ${C_M} m gematcht→ruw ${m.cMatchedToRaw.toFixed(1)} % (zonder bruggen ${m.cMatchedToRawNoBridges.toFixed(1)} %), ruw→gematcht ${m.cRawToMatched.toFixed(1)} %, ` +
        `zonder kandidaat ${m.noCandidate}, bruggen ${m.bridges}, rekentijd ${m.ms} ms`);
    }
    console.log(`  hits: ${t.hits.map((h) => `cp${h.seq + 1} ${utc(h.at)}`).join(', ') || '–'}`);
    for (const a of t.alerts) console.log(`  melding ${a.kind} ${utc(a.at)} (${a.minutes} min ${a.kind === 'off_route' ? 'buiten de route' : 'zonder checkpoint'})`);
  }
}
