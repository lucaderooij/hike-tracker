// Ronde 6 Taak 8 (J11, Q6 keuze B met beveiligingen): verplichte post — services, melding, uitslag, voorstellen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { normaliseerPost, postWaarschuwing } from '../server/logic/post.js';
import { createPostPauze } from '../server/services/postPauze.js';
import { createTimingService } from '../server/services/timingService.js';
import { createTracking } from '../server/services/tracking.js';
import { createVoorstelService } from '../server/services/voorstelService.js';
import { controleerVerplicht, patrouilleWacht, livePostVoorstel, verrijkAlerts, VERPLICHT_KIND } from '../server/services/postVerplicht.js';
import { buildResults, buildCsv, statusTimeline } from '../server/services/export.js';
import { voorstellenVoorTeam } from '../server/logic/voorstellen.js';
import { klokVenster } from '../server/services/nauwkeurigheidKaart.js';

const M = 60_000, T0 = 1_000_000_000;
const LAT0 = 52.28, LON0 = 4.96;
const opM = (m) => ({ lat: LAT0 + m / 111_195, lon: LON0 }); // punt m meter noordelijk
const PATROUILLE = 'We hebben jullie nog niet bij post Knopen gezien. Scan de QR-code van de post of vraag het de postleiding.';

function setup({ verplicht = true, inst = {}, teams = 1 } = {}) {
  const repo = createRepo(openDb(':memory:'));
  const hikeId = repo.createHike({ name: 'V' });
  repo.replaceCheckpoints(hikeId, [0, 1, 2, 3, 4, 5].map((seq) => ({ seq, ...opM(seq * 400), routeDistanceM: seq * 400 })));
  const cps = () => repo.listCheckpoints(hikeId);
  const cp = cps().find((c) => c.seq === 1);
  repo.setCheckpointPost(cp.id, true, normaliseerPost({ naam: 'Knopen', verplicht, ...inst }));
  const teamIds = Array.from({ length: teams }, (_, i) => repo.createTeam({ hikeId, name: `T${i}`, color: ['rood', 'geel', 'blauw'][i], code: `AAAAA${i}` }));
  const teamId = teamIds[0];
  repo.setHikeStatus(hikeId, 'active', T0);
  for (const id of teamIds) repo.insertClockEvent({ teamId: id, type: 'start', at: T0, by: 'auto' });
  const clock = { t: T0 + 60 * M };
  const now = () => clock.t;
  const alerts = [], dismissed = [], patrol = [], progress = [];
  const realtime = { emitAlert: (h, a) => alerts.push(a), emitAlertDismissed: (h, a) => dismissed.push(a.id), emitPostVerplicht: (h, tId, p) => patrol.push(p),
    emitProgress: (h, p) => progress.push(p), emitPostPauze: () => {}, emitClock: () => {}, emitTotals: () => {}, emitPostBezoek: () => {} };
  const postPauze = createPostPauze({ repo, realtime, now });
  const tracking = createTracking({ repo, realtime, now, postPauze });
  const timing = createTimingService({ repo, realtime, tracking, postPauze, now });
  const team = () => repo.getTeam(teamId);
  const st = () => tracking.progressOf(team(), cps()).statuses;
  const hit = (seq, at) => { repo.insertHit({ teamId, checkpointSeq: seq, at }); controleerVerplicht({ repo, realtime, teamId, t: clock.t }); };
  return { repo, hikeId, cp, cps, teamId, teamIds, clock, alerts, dismissed, patrol, progress, postPauze, tracking, timing, team, st, hit };
}
const loopt = (s) => { s.hit(0, T0 + 5 * M); s.hit(2, T0 + 20 * M); s.hit(3, T0 + 25 * M); };

test('niet-bezochte verplichte post: de checkpoints erna wachten op de post; niets wordt weggegooid', () => {
  const s = setup();
  loopt(s);
  assert.deepEqual(s.st(), ['hit', 'skipped_open', 'wacht_op_post', 'wacht_op_post', 'pending', 'pending']);
  assert.equal(s.repo.listHits(s.teamId).length, 3);
  assert.deepEqual(s.tracking.progressOf(s.team(), s.cps()).wachtOpPost, { checkpointId: s.cp.id, seq: 1, postLabel: 'Knopen' });
});

test('late QR-scan zet de checkpoints erna terug op hit, met hun eigen tijd; melding wordt afgehandeld, geen tweede', () => {
  const s = setup();
  loopt(s);
  assert.equal(s.alerts.length, 1);
  s.clock.t = T0 + 70 * M;
  s.postPauze.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  assert.deepEqual(s.st(), ['hit', 'hit', 'hit', 'hit', 'pending', 'pending']);
  assert.deepEqual(s.repo.listHits(s.teamId).map((h) => h.at), [T0 + 5 * M, T0 + 20 * M, T0 + 25 * M], 'eigen tijden blijven');
  assert.deepEqual(s.dismissed, [s.alerts[0].id], 'open melding vanzelf afgehandeld');
  assert.ok(s.progress.some((p) => p.statuses[2] === 'hit'), 'nieuwe voortgang naar leiding');
  s.hit(4, T0 + 75 * M);
  assert.equal(s.alerts.length, 1); assert.equal(s.patrol.length, 1);
  assert.equal(patrouilleWacht(s.repo, s.team()), null);
});

test('akkoord van leiding ("Post bezocht" = override hit) zet de checkpoints erna terug op hit', () => {
  const s = setup();
  loopt(s);
  s.timing.setOverride(s.teamId, 1, { status: 'hit' }, 'Anna');
  assert.deepEqual(s.st().slice(0, 4), ['hit', 'hit', 'hit', 'hit']);
  assert.equal(s.repo.listAlerts(s.hikeId, { open: true }).length, 0);
});

test('elk van de vijf bronnen van "bezocht" werkt', () => {
  const bronnen = {
    'hit op de post': (s) => s.repo.insertHit({ teamId: s.teamId, checkpointSeq: 1, at: T0 + 10 * M }),
    'GPS-aanwezigheid': (s) => s.postPauze.verwerkFixes(s.team(), s.repo.getHike(s.hikeId),
      Array.from({ length: 12 }, (_, i) => ({ ...opM(400), accuracy: 5, ts: T0 + 10 * M + i * 5000 }))),
    'QR-scan van de post': (s) => s.postPauze.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr'),
    postleiding: (s) => s.postPauze.start(s.teamId, s.cp.id, { reden: 'leiding' }, 'Anna'),
    'override hit': (s) => s.timing.setOverride(s.teamId, 1, { status: 'hit' }, 'Anna'),
    'goedgekeurd voorstel': (s) => s.repo.insertHit({ teamId: s.teamId, checkpointSeq: 1, at: T0 + 10 * M, bron: 'voorstel' }),
  };
  for (const [naam, doe] of Object.entries(bronnen)) {
    const s = setup();
    loopt(s);
    assert.equal(s.st()[2], 'wacht_op_post', naam);
    doe(s);
    assert.deepEqual(s.st().slice(0, 4), ['hit', 'hit', 'hit', 'hit'], naam);
  }
});

test('de regel van drie op rij keurt een verplichte post nooit vanzelf goed', () => {
  const s = setup();
  for (const [q, m] of [[0, 5], [2, 20], [3, 25], [4, 30], [5, 35]]) s.hit(q, T0 + m * M);
  assert.notEqual(s.st()[1], 'skipped_approved');
  const g = setup({ verplicht: false });
  for (const [q, m] of [[0, 5], [2, 20], [3, 25], [4, 30]]) g.hit(q, T0 + m * M);
  assert.equal(g.st()[1], 'skipped_approved', 'gewone post: zoals nu');
});

test('"Vrijgeven zonder bezoek": de hits erna tellen; de post blijft niet gehaald; alleen op een verplichte post', () => {
  const s = setup();
  loopt(s);
  s.timing.setOverride(s.teamId, 1, { status: 'vrijgegeven' }, 'Anna');
  const st = s.st();
  assert.deepEqual(st.slice(2, 4), ['hit', 'hit']);
  assert.notEqual(st[1], 'hit'); assert.notEqual(st[1], 'skipped_approved');
  assert.equal(s.repo.listAlerts(s.hikeId, { open: true }).length, 0);
  assert.throws(() => s.timing.setOverride(s.teamId, 2, { status: 'vrijgegeven' }, 'Anna'), /verplichte post/);
});

test('gewone post en gewoon checkpoint werken zoals nu (geen wachten, geen melding)', () => {
  const s = setup({ verplicht: false });
  loopt(s);
  assert.deepEqual(s.st(), ['hit', 'skipped_open', 'hit', 'hit', 'pending', 'pending']);
  assert.equal(s.alerts.length + s.patrol.length, 0);
  assert.equal(s.tracking.progressOf(s.team(), s.cps()).wachtOpPost, null);
});

test('melding aan patrouille en leiding: één keer per post per patrouille, pas na een checkpoint ná de post, niet na een bezoek', () => {
  const s = setup({ teams: 2 });
  s.hit(0, T0 + 5 * M);
  assert.equal(s.alerts.length, 0, 'nog geen checkpoint ná de post');
  s.hit(2, T0 + 20 * M);
  s.hit(3, T0 + 25 * M);
  controleerVerplicht({ repo: s.repo, realtime: { emitAlert: (h, a) => s.alerts.push(a), emitPostVerplicht: (h, t, p) => s.patrol.push(p) }, teamId: s.teamId, t: s.clock.t });
  assert.equal(s.alerts.length, 1); assert.equal(s.patrol.length, 1);
  assert.deepEqual(s.patrol[0], { teamId: s.teamId, checkpointId: s.cp.id, postLabel: 'Knopen', tekst: PATROUILLE });
  const a = s.alerts[0];
  assert.equal(a.kind, VERPLICHT_KIND); assert.equal(a.seq, 1); assert.equal(a.checkpointId, s.cp.id);
  assert.equal(a.tekst, 'Patrouille T0 is nog niet bij post Knopen gezien. Geen spoor bij de post gevonden.');
  assert.deepEqual(patrouilleWacht(s.repo, s.team()), { checkpointId: s.cp.id, postLabel: 'Knopen', tekst: PATROUILLE });
  // /live bouwt dezelfde tekst opnieuw op (na herladen).
  const live = verrijkAlerts(s.repo, s.repo.getHike(s.hikeId), s.repo.listAlerts(s.hikeId, { open: true }), s.clock.t);
  assert.equal(live[0].tekst, a.tekst); assert.equal(live[0].seq, 1);
  // Bezoek is al vastgelegd vóór de hits erna (late wachtrij): geen melding voor team 2.
  const t2 = s.teamIds[1];
  s.postPauze.start(t2, s.cp.id, { reden: 'qr' }, 'qr');
  s.repo.insertHit({ teamId: t2, checkpointSeq: 2, at: T0 + 20 * M });
  controleerVerplicht({ repo: s.repo, realtime: { emitAlert: (h, x) => s.alerts.push(x), emitPostVerplicht: (h, t, p) => s.patrol.push(p) }, teamId: t2, t: s.clock.t });
  assert.equal(s.alerts.length, 1); assert.equal(s.patrol.length, 1);
});

test('uitslag en export: "wacht op post" telt niet als gehaald', () => {
  const s = setup();
  loopt(s);
  const hike = s.repo.getHike(s.hikeId);
  const p = s.tracking.progressOf(s.team(), s.cps());
  const r = buildResults({ hike, checkpoints: s.cps(), alerts: [], log: [], now: s.clock.t,
    teams: [{ team: s.team(), statuses: p.statuses, events: s.repo.listClockEvents(s.teamId), corrections: [] }] });
  assert.equal(r.teams[0].counts.hit, 1); assert.equal(r.teams[0].counts.wacht_op_post, 2);
  const [kop, rij] = buildCsv(r.teams).slice(1).split('\r\n');
  const i = kop.split(';').indexOf('Wacht op post');
  assert.ok(i > 0); assert.equal(rij.split(';')[i], '2'); assert.equal(rij.split(';')[kop.split(';').indexOf('Gehaald')], '1');
  // Tijdlijn: vóór de late scan wachten, daarna gehaald.
  s.clock.t = T0 + 70 * M;
  s.postPauze.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  const tl = statusTimeline({ checkpointCount: 6, hits: s.repo.listHits(s.teamId), overrides: [], posten: [s.cp],
    bezoeken: s.repo.listPostBezoeken(s.hikeId) });
  assert.equal(tl.find((x) => x.at === T0 + 25 * M).statuses[2], 'wacht_op_post');
  assert.equal(tl.at(-1).statuses[2], 'hit');
});

test('na de hike: een goedgekeurd voorstel voor de post maakt de checkpoints erna weer hit', () => {
  const s = setup();
  loopt(s);
  s.repo.setHikeStatus(s.hikeId, 'finished', T0 + 80 * M);
  const id = s.repo.insertVoorstel({ hikeId: s.hikeId, teamId: s.teamId, checkpointSeq: 1, at: T0 + 12 * M, kans: 0.94, afstandM: 8, locaties: 3 });
  const vs = createVoorstelService({ repo: s.repo, now: () => T0 + 90 * M });
  assert.equal(s.st()[2], 'wacht_op_post');
  vs.beslis(id, 'akkoord', 'Anna');
  assert.deepEqual(s.st().slice(0, 4), ['hit', 'hit', 'hit', 'hit']);
});

test('tijdens de hike: live postvoorstel = m1 achteraf op dezelfde fixes, ≤ 50 ms per patrouille', () => {
  const s = setup();
  // 3 uur fixes elke 3 s langs de lijn, met een passage langs de post op 9 m afstand.
  const fixes = [];
  for (let i = 0; i < 3600; i++) {
    const m = Math.min(2400, i * 0.7);
    const p = opM(m);
    fixes.push({ lat: p.lat, lon: p.lon + 9 / (111_195 * Math.cos(LAT0 * Math.PI / 180)), accuracy: 6 + (i % 5), ts: T0 + i * 3000 });
  }
  s.repo.insertFixes(fixes.map((f) => ({ ...f, hikeId: s.hikeId, teamId: s.teamId, receivedAt: f.ts })));
  s.clock.t = T0 + 3 * 3_600_000;
  livePostVoorstel(s.repo, s.team(), s.cps(), s.cp, s.clock.t); // warm (de server draait al)
  let ms = Infinity, live = null;
  for (let k = 0; k < 3; k++) {
    const t0 = performance.now();
    live = livePostVoorstel(s.repo, s.team(), s.cps(), s.cp, s.clock.t);
    ms = Math.min(ms, performance.now() - t0);
  }
  const v = klokVenster(s.repo.listClockEvents(s.teamId), fixes, s.clock.t);
  const achteraf = voorstellenVoorTeam({ cps: s.cps(), fixes, klokVan: v.van, klokTot: v.tot }).voorstellen.find((x) => x.seq === 1);
  assert.ok(live && achteraf);
  assert.equal(live.kans, achteraf.kans); assert.equal(live.at, achteraf.at);
  assert.equal(live.afstandM, Math.round(achteraf.afstandM * 10) / 10);
  assert.ok(ms <= 50, `live postvoorstel ${ms.toFixed(1)} ms`);
  if (process.env.HT_MS) console.log(`live postvoorstel ${ms.toFixed(1)} ms`);
  // De melding toont het voorstel.
  s.hit(0, T0 + 5 * M); s.hit(2, T0 + 20 * M);
  assert.match(s.alerts.at(-1).tekst, /Waarschijnlijk wel geweest \(kans \d+ %, dichtstbij \d+ m\)$/);
});

test('beveiliging 3: QR en postleiding standaard aan bij een verplichte post; waarschuwing als beide uit', () => {
  const p = normaliseerPost({ verplicht: true });
  assert.equal(p.start.qr, true); assert.equal(p.start.leiding, true);
  assert.equal(postWaarschuwing(p), null);
  assert.ok(postWaarschuwing(normaliseerPost({ verplicht: true, start: { qr: false, leiding: false } })));
});

test('fixronde 1: "Breng mij terug" stuurt een wachtende patrouille niet terug tot vóór de post', async () => {
  const { terugNaarLaatste } = await import('../server/logic/powerups.js');
  const s = setup();
  loopt(s);
  const r = terugNaarLaatste({ checkpoints: s.cps(), statuses: s.st(), route: [], graph: null, pos: opM(1300) });
  assert.equal(r.nummer, 4, 'laatste bereikte checkpoint (seq 3), niet seq 0');
});
