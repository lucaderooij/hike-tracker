// Ronde 6 Taak 5 (J2–J4, J9, Q1–Q3, Q5, Q7, Q8): automatisch pauzeren bij een post — service.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { normaliseerPost } from '../server/logic/post.js';
import { clockState } from '../server/logic/clock.js';
import { createPostPauze } from '../server/services/postPauze.js';
import { createTimingService } from '../server/services/timingService.js';
import { createTracking } from '../server/services/tracking.js';
import { createAlertLoop } from '../server/services/alertLoop.js';
import { describeAction } from '../public/js/hike/logTekst.js';

const M = 60_000, T0 = 1_000_000_000;
const POST = { lat: 52.2872, lon: 4.9651 };
const noord = (m) => ({ lat: POST.lat + m / 111_195, lon: POST.lon });

function setup({ inst = {}, settings = {}, start = true } = {}) {
  const repo = createRepo(openDb(':memory:'));
  const hikeId = repo.createHike({ name: 'P', settings });
  repo.replaceCheckpoints(hikeId, [
    { seq: 0, lat: 52.28, lon: 4.96, routeDistanceM: 0 },
    { seq: 1, ...POST, routeDistanceM: 800 },
    { seq: 2, lat: 52.29, lon: 4.97, routeDistanceM: 1600 },
  ]);
  const cp = repo.listCheckpoints(hikeId).find((c) => c.seq === 1);
  repo.setCheckpointPost(cp.id, true, normaliseerPost({ pauze: true, ...inst }));
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  repo.setHikeStatus(hikeId, 'active', T0);
  if (start) repo.insertClockEvent({ teamId, type: 'start', at: T0, by: 'auto' });
  const clock = { t: T0 };
  const pp = [], alerts = [], klok = [];
  const realtime = {
    emitPostPauze: (h, tId, p) => pp.push(p), emitAlert: (h, a) => alerts.push(a), emitClock: (h, tId, c) => klok.push(c), emitTotals: () => {},
  };
  const now = () => clock.t;
  const svc = createPostPauze({ repo, realtime, now });
  const timing = createTimingService({ repo, realtime, postPauze: svc, now });
  const team = () => repo.getTeam(teamId), hike = () => repo.getHike(hikeId);
  /** Fixes elke 5 s op `plek(i)` vanaf t0, n stuks; de klok van de server staat daarna op de laatste fix. */
  const fixes = (t0, n, plek = () => POST, accuracy = 5) => {
    const fs = Array.from({ length: n }, (_, i) => ({ ...plek(i), accuracy, ts: t0 + i * 5000 }));
    clock.t = fs.at(-1).ts;
    svc.verwerkFixes(team(), hike(), fs);
    return fs;
  };
  const events = () => repo.listClockEvents(teamId);
  const status = () => clockState(events(), clock.t).status;
  const bezoeken = () => repo.listPostBezoeken(hikeId).map((b) => `${b.soort}:${b.reden}`);
  return { repo, hikeId, cp, teamId, clock, svc, timing, pp, alerts, klok, fixes, events, status, bezoeken,
    at: (min) => { clock.t = T0 + min * M; }, tick: () => svc.tick(hike(), team(), clock.t) };
}
const laatste = (s) => s.events().at(-1);

// ---- start-regels ----

test('GPS-start: aankomen bij de post pauzeert de klok met by post:<id> op het teruggezette moment', () => {
  const s = setup();
  const fs = s.fixes(T0 + 5 * M, 6);
  assert.equal(s.status(), 'paused');
  const p = laatste(s);
  assert.equal(p.type, 'pause'); assert.equal(p.by, `post:${s.cp.id}`);
  assert.equal(p.at, fs[0].ts, 'at = eerste fix van de reeks (teruggezet)');
  assert.deepEqual(s.bezoeken(), ['aan:gps']);
  const aan = s.pp.find((x) => x.status === 'aan');
  assert.equal(aan.reden, 'gps'); assert.equal(aan.at, fs[0].ts); assert.ok(aan.bevestigdOp > aan.at);
  assert.equal(aan.postNaam, 'Post 2'); assert.equal(aan.eindigtOm, null); assert.equal(aan.checkpointId, s.cp.id);
});

test('GPS-start uit: aankomen pauzeert niet, maar het bezoek staat wel in post_bezoeken', () => {
  const s = setup({ inst: { start: { gps: false } } });
  s.fixes(T0 + 5 * M, 6);
  assert.equal(s.status(), 'running');
  assert.deepEqual(s.bezoeken(), ['aan:gps']);
});

test('post zonder pauze: GPS houdt het bezoek bij (aan en af), de klok loopt door', () => {
  const s = setup({ inst: { pauze: false } });
  s.fixes(T0 + 5 * M, 6);
  s.fixes(T0 + 6 * M, 20, () => noord(200));
  assert.equal(s.status(), 'running');
  assert.deepEqual(s.bezoeken(), ['aan:gps', 'af:weg']);
});

test('QR-start: start.qr aan pauzeert, uit niet', () => {
  const s = setup();
  s.at(5); assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr').gepauzeerd, true);
  assert.equal(laatste(s).by, `post:${s.cp.id}`); assert.equal(laatste(s).at, T0 + 5 * M);
  const u = setup({ inst: { start: { qr: false } } });
  u.at(5); assert.equal(u.svc.start(u.teamId, u.cp.id, { reden: 'qr' }, 'qr').gepauzeerd, false);
  assert.equal(u.status(), 'running');
});

test('leiding-start: start.leiding aan pauzeert, uit niet', () => {
  const s = setup();
  s.at(5); assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'leiding' }, 'Anna').gepauzeerd, true);
  assert.equal(s.repo.listPostBezoeken(s.hikeId)[0].by, 'Anna');
  const u = setup({ inst: { start: { leiding: false } } });
  u.at(5); assert.equal(u.svc.start(u.teamId, u.cp.id, { reden: 'leiding' }, 'Anna').gepauzeerd, false);
});

test('geen start als de klok niet loopt (niet gestart, handmatig gepauzeerd, gestopt)', () => {
  const a = setup({ start: false });
  a.fixes(T0 + 5 * M, 6); assert.equal(a.status(), 'not_started');
  assert.equal(a.events().length, 0);
  const b = setup();
  b.repo.insertClockEvent({ teamId: b.teamId, type: 'pause', at: T0 + M, by: 'Anna' });
  b.fixes(T0 + 5 * M, 6);
  assert.equal(laatste(b).by, 'Anna', 'handmatige pauze blijft, geen tweede pauze');
  const c = setup();
  c.repo.insertClockEvent({ teamId: c.teamId, type: 'stop', at: T0 + M, by: 'auto' });
  c.at(5); assert.equal(c.svc.start(c.teamId, c.cp.id, { reden: 'leiding' }, 'Anna').gepauzeerd, false);
  assert.equal(c.status(), 'finished');
});

// ---- einde-regels ----

test('einde door weglopen: hervat op het teruggezette moment (pauze niet 60 s te lang), twijfel vooraf gemeld', () => {
  const s = setup();
  const bij = s.fixes(T0 + 5 * M, 60); // 5 min bij de post
  const weg = s.fixes(bij.at(-1).ts + 5000, 20, () => noord(200));
  assert.equal(s.status(), 'running');
  const r = laatste(s);
  assert.equal(r.type, 'resume'); assert.equal(r.by, `post:${s.cp.id}`);
  assert.equal(r.at, bij.at(-1).ts, 'at = laatste fix nog binnen de straal');
  assert.ok(weg.at(-1).ts - r.at >= 60_000);
  assert.deepEqual(s.bezoeken(), ['aan:gps', 'af:weg']);
  const st = s.pp.map((x) => x.status);
  assert.deepEqual(st, ['aan', 'vertrek_twijfel', 'uit']);
  const uit = s.pp.at(-1); assert.equal(uit.reden, 'weg'); assert.equal(uit.at, r.at); assert.ok(uit.bevestigdOp > uit.at);
  // Looptijd telt de postpauze niet mee.
  const c = clockState(s.events(), s.clock.t);
  assert.equal(c.pausedMs, r.at - bij[0].ts);
  assert.equal(c.elapsedMs, s.clock.t - T0 - c.pausedMs);
});

test('even buiten de post en weer terug → vertrek_twijfel en dan vertrek_vervalt; klok blijft op pauze', () => {
  const s = setup();
  const bij = s.fixes(T0 + 5 * M, 30);
  const uit = s.fixes(bij.at(-1).ts + 5000, 4, () => noord(200));
  s.fixes(uit.at(-1).ts + 5000, 10);
  assert.equal(s.status(), 'paused');
  assert.deepEqual(s.pp.map((x) => x.status), ['aan', 'vertrek_twijfel', 'vertrek_vervalt']);
});

test('weglopen uit: GPS beëindigt de pauze niet', () => {
  const s = setup({ inst: { einde: { weglopen: false } } });
  const bij = s.fixes(T0 + 5 * M, 30);
  s.fixes(bij.at(-1).ts + 5000, 20, () => noord(200));
  assert.equal(s.status(), 'paused');
  assert.deepEqual(s.pp.map((x) => x.status), ['aan'], 'geen twijfel en geen vertrek_vervalt als weglopen uit staat');
});

test('einde door leiding: aan beëindigt, uit niet', () => {
  const s = setup();
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'leiding' }, 'Anna');
  s.at(9); assert.equal(s.svc.einde(s.teamId, { reden: 'leiding' }, 'Anna').ok, true);
  assert.equal(s.status(), 'running'); assert.deepEqual(s.bezoeken(), ['aan:leiding', 'af:leiding']);
  const u = setup({ inst: { einde: { leiding: false } } });
  u.at(5); u.svc.start(u.teamId, u.cp.id, { reden: 'leiding' }, 'Anna');
  u.at(9); assert.equal(u.svc.einde(u.teamId, { reden: 'leiding' }, 'Anna').ok, false);
  assert.equal(u.status(), 'paused');
});

test('maximale tijd: einde precies op sinds + maxMin, waarschuwing 2 min vooraf (standaard)', () => {
  const s = setup({ inst: { maxMin: 10 } });
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  assert.equal(s.pp[0].eindigtOm, T0 + 15 * M);
  s.at(12.9); s.tick(); assert.ok(!s.pp.some((x) => x.status === 'waarschuwing'));
  s.at(13); s.tick(); s.at(13.5); s.tick();
  assert.equal(s.pp.filter((x) => x.status === 'waarschuwing').length, 1);
  assert.equal(s.pp.find((x) => x.status === 'waarschuwing').eindigtOm, T0 + 15 * M);
  s.at(15.2); s.tick();
  assert.equal(s.status(), 'running');
  assert.equal(laatste(s).at, T0 + 15 * M);
  assert.deepEqual(s.bezoeken(), ['aan:qr', 'af:max']);
  assert.equal(s.pp.at(-1).reden, 'max');
});

test('postWaarschuwMin 5 → waarschuwing 5 min vóór het einde', () => {
  const s = setup({ inst: { maxMin: 10 }, settings: { postWaarschuwMin: 5 } });
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  s.at(9.9); s.tick(); assert.ok(!s.pp.some((x) => x.status === 'waarschuwing'));
  s.at(10); s.tick(); assert.ok(s.pp.some((x) => x.status === 'waarschuwing'));
});

test('handmatige pauze van leiding wordt nooit automatisch beëindigd (weg, max, leiding-einde)', () => {
  const s = setup({ inst: { maxMin: 1 } });
  const bij = s.fixes(T0 + 5 * M, 3); // GPS: aangekomen → pauze bij de post
  s.svc.einde(s.teamId, { reden: 'leiding' }, 'Anna');
  s.repo.insertClockEvent({ teamId: s.teamId, type: 'pause', at: s.clock.t + 1000, by: 'Anna' });
  s.clock.t += 2000;
  s.fixes(bij.at(-1).ts + 10_000, 20, () => noord(200));
  s.at(60); s.tick();
  assert.equal(s.svc.einde(s.teamId, { reden: 'leiding' }, 'Piet').ok, false);
  assert.equal(laatste(s).by, 'Anna'); assert.equal(s.status(), 'paused');
});

// ---- klok stopt tijdens een postpauze (Review Focus 3) ----

test('stoppen door leiding tijdens een postpauze → pauze netjes dicht, geen fout, geen waarschuwing meer', () => {
  const s = setup({ inst: { maxMin: 10 } });
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  s.at(7); s.timing.teamClock(s.teamId, 'stop', 'Anna');
  assert.equal(s.status(), 'finished');
  assert.deepEqual(s.bezoeken(), ['aan:qr', 'af:klok']);
  const uit = s.pp.at(-1); assert.equal(uit.status, 'uit'); assert.equal(uit.reden, 'klok'); assert.equal(uit.eindigtOm, null);
  const n = s.pp.length, ev = s.events().length;
  s.at(13); s.tick(); s.at(16); s.tick();
  assert.equal(s.pp.length, n, 'geen waarschuwing en geen einde na de stop');
  assert.equal(s.events().length, ev, 'geen klokevent na de stop');
  assert.equal(s.svc.status(s.teamId), null);
});

test('stop-event tijdens een postpauze (sync na de klokwijziging) → af klok, één keer', () => {
  const s = setup();
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  s.repo.insertClockEvent({ teamId: s.teamId, type: 'stop', at: T0 + 6 * M, by: 'auto' });
  s.at(6); s.svc.sync(s.teamId);
  assert.deepEqual(s.bezoeken(), ['aan:qr', 'af:klok']);
  s.svc.sync(s.teamId); assert.equal(s.bezoeken().length, 2, 'één keer');
});

test('Hervat door leiding (klokknop) tijdens een postpauze → af leiding', () => {
  const s = setup();
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  s.at(6); s.timing.teamClock(s.teamId, 'resume', 'Anna');
  assert.deepEqual(s.bezoeken(), ['aan:qr', 'af:leiding']);
});

// ---- Q7 ----

test('Q7: na het einde start de GPS geen tweede pauze bij dezelfde post, leiding wel', () => {
  const s = setup();
  const bij = s.fixes(T0 + 5 * M, 30);
  const weg = s.fixes(bij.at(-1).ts + 5000, 20, () => noord(200));
  assert.equal(s.status(), 'running');
  s.fixes(weg.at(-1).ts + 5000, 10); // terug bij de post
  assert.equal(s.status(), 'running');
  assert.deepEqual(s.bezoeken(), ['aan:gps', 'af:weg', 'aan:gps']);
  assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr').gepauzeerd, false, 'ook QR niet');
  assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'leiding' }, 'Anna').gepauzeerd, true);
  assert.equal(s.status(), 'paused');
});

test('Q7 blijft gelden na een herstart van de server (nieuwe service)', () => {
  const s = setup();
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  s.at(6); s.svc.einde(s.teamId, { reden: 'leiding' }, 'Anna');
  const opnieuw = createPostPauze({ repo: s.repo, realtime: null, now: () => s.clock.t });
  s.at(7); assert.equal(opnieuw.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr').gepauzeerd, false);
});

// ---- teruggezette tijd en het laatste klokevent ----

test('een teruggezet moment vóór het laatste klokevent wordt dat klokevent', () => {
  const s = setup();
  s.repo.insertClockEvent({ teamId: s.teamId, type: 'pause', at: T0 + 2 * M, by: 'Anna' });
  s.repo.insertClockEvent({ teamId: s.teamId, type: 'resume', at: T0 + 3 * M + 7000, by: 'Anna' });
  s.clock.t = T0 + 3 * M + 7000;
  const fs = Array.from({ length: 4 }, (_, i) => ({ ...POST, accuracy: 5, ts: T0 + 3 * M + i * 5000 }));
  s.clock.t = fs.at(-1).ts;
  s.svc.verwerkFixes(s.repo.getTeam(s.teamId), s.repo.getHike(s.hikeId), fs);
  assert.equal(laatste(s).type, 'pause');
  assert.equal(laatste(s).at, T0 + 3 * M + 7000, 'niet vóór de resume van leiding');
  assert.ok(fs[0].ts < laatste(s).at);
});

// ---- 30 min zonder einde-regel (Review Focus 1) ----

test('30 min op pauze zonder maximale tijd → één melding aan leiding, ook niet dubbel na een herstart', () => {
  const s = setup({ inst: { einde: { weglopen: true, leiding: false } } });
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  s.at(34.9); s.tick(); assert.equal(s.alerts.length, 0);
  s.at(35); s.tick(); s.at(36); s.tick();
  assert.equal(s.alerts.length, 1);
  assert.equal(s.alerts[0].kind, 'post_pauze');
  assert.equal(s.alerts[0].tekst, 'Patrouille Rood staat al 30 minuten op pauze bij post 2');
  const opnieuw = createPostPauze({ repo: s.repo, realtime: { emitAlert: (h, a) => s.alerts.push(a) }, now: () => s.clock.t });
  s.at(40); opnieuw.tick(s.repo.getHike(s.hikeId), s.repo.getTeam(s.teamId), s.clock.t);
  assert.equal(s.alerts.length, 1);
});

// ---- Q8: geen stilstandmelding tijdens een postpauze ----

test('Q8: geen routeminuten uit een postpauze — van de route tijdens de pauze telt na het einde niet mee', () => {
  const s = setup({ inst: { straalM: 100, einde: { weglopen: false } } });
  s.repo.setRoute(s.hikeId, [[POST.lat - 0.01, POST.lon + 0.001], [POST.lat + 0.01, POST.lon + 0.001]], 2200); // ~68 m oostelijk
  const realtime = { emitAlert: (h, a) => s.alerts.push(a), emitPostPauze: () => {}, emitClock: () => {} };
  const tracking = createTracking({ repo: s.repo, realtime, now: () => s.clock.t });
  const loop = createAlertLoop({ repo: s.repo, realtime, tracking, postPauze: s.svc, now: () => s.clock.t, startupGraceMs: 0 });
  s.at(1); s.svc.start(s.teamId, s.cp.id, { reden: 'leiding' }, 'Anna');
  // 20 min op de post (68 m van de route, > offRouteM 50), fix elke 30 s.
  const rij = (van, tot) => { const r = []; for (let t = van; t <= tot; t += 30_000) r.push({ ...POST, accuracy: 5, ts: t, hikeId: s.hikeId, teamId: s.teamId, receivedAt: t }); return r; };
  s.repo.insertFixes(rij(T0 + M, T0 + 21 * M));
  for (let m = 2; m <= 21; m++) { s.at(m); loop.tick(); }
  s.at(21); s.svc.einde(s.teamId, { reden: 'leiding' }, 'Anna');
  s.repo.insertFixes(rij(T0 + 21 * M + 30_000, T0 + 23 * M));
  s.at(23); loop.tick();
  assert.deepEqual(s.alerts.filter((a) => a.kind === 'off_route'), [], 'geen routemelding direct na het einde');
  s.repo.insertFixes(rij(T0 + 23 * M + 30_000, T0 + 25 * M));
  s.at(25); loop.tick();
  const r = s.alerts.filter((a) => a.kind === 'off_route');
  assert.equal(r.length, 1, 'na het einde telt van de route gewoon weer');
  assert.ok(r[0].minutes <= 4, `minuten vanaf het einde, niet uit de pauze: ${r[0].minutes}`);
});

test('Q8: geen stilstand- of routemelding tijdens een postpauze (alertLoop)', () => {
  const s = setup();
  const realtime = { emitAlert: (h, a) => s.alerts.push(a), emitPostPauze: () => {}, emitClock: () => {} };
  const tracking = createTracking({ repo: s.repo, realtime, now: () => s.clock.t });
  const loop = createAlertLoop({ repo: s.repo, realtime, tracking, postPauze: s.svc, now: () => s.clock.t, startupGraceMs: 0 });
  s.at(1); s.svc.start(s.teamId, s.cp.id, { reden: 'leiding' }, 'Anna');
  for (let m = 2; m <= 25; m++) { s.at(m); loop.tick(); }
  assert.deepEqual(s.alerts.filter((a) => a.kind !== 'post_pauze'), []);
});

test('postPauze-status voor de patrouille: postNaam (ingestelde naam), sinds, eindigtOm', () => {
  const s = setup({ inst: { naam: 'Knopen', maxMin: 15 } });
  assert.equal(s.svc.status(s.teamId), null);
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  const st = s.svc.status(s.teamId);
  assert.equal(st.postNaam, 'Knopen'); assert.equal(st.sinds, T0 + 5 * M); assert.equal(st.eindigtOm, T0 + 20 * M);
});

// ---- Fixronde 1 ----

test('leiding: geweigerde start schrijft geen bezoek; post zonder pauze → bezoek bevestigd (aan en af)', () => {
  const s = setup({ inst: { start: { leiding: false } } });
  s.at(5); assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'leiding' }, 'Anna').gepauzeerd, false);
  assert.deepEqual(s.bezoeken(), []);
  const k = setup({ start: false });
  k.at(5); assert.equal(k.svc.start(k.teamId, k.cp.id, { reden: 'leiding' }, 'Anna').reden, 'klok_loopt_niet');
  assert.deepEqual(k.bezoeken(), []);
  const z = setup({ inst: { pauze: false } });
  z.at(5); const r = z.svc.start(z.teamId, z.cp.id, { reden: 'leiding' }, 'Anna');
  assert.equal(r.bezocht, true); assert.equal(r.gepauzeerd, false);
  assert.deepEqual(z.bezoeken(), ['aan:leiding', 'af:leiding']);
  assert.equal(z.status(), 'running');
});

test('leiding start terwijl al op pauze bij deze post → al_op_pauze, niets geschreven', () => {
  const s = setup();
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  s.at(6); assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'leiding' }, 'Anna').reden, 'al_op_pauze');
  assert.deepEqual(s.bezoeken(), ['aan:qr']);
});

test('na een herstart sluit een stop door leiding het open bezoek toch (afgeleid uit de opgeslagen bezoeken)', () => {
  const s = setup();
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  const opnieuw = createPostPauze({ repo: s.repo, realtime: { emitPostPauze: (h, t, p) => s.pp.push(p) }, now: () => s.clock.t });
  const timing = createTimingService({ repo: s.repo, realtime: { emitClock: () => {}, emitTotals: () => {} }, postPauze: opnieuw, now: () => s.clock.t });
  s.at(6); timing.teamClock(s.teamId, 'stop', 'Anna');
  assert.deepEqual(s.bezoeken(), ['aan:qr', 'af:klok']);
  assert.equal(s.pp.at(-1).status, 'uit');
});

test('logtekst noemt de post', () => {
  const s = setup({ inst: { naam: 'Knopen' } });
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'gps', at: T0 + 5 * M }, 'gps');
  s.at(6); s.svc.einde(s.teamId, { reden: 'leiding' }, 'Anna');
  const log = s.repo.listLog(s.hikeId).filter((l) => l.action.startsWith('post.'));
  assert.deepEqual(log.map((l) => describeAction(l, () => 'Rood')),
    ['Rood: Pauze bij post Knopen (GPS)', 'Rood: Pauze bij post Knopen voorbij (leiding: Anna)']);
});

// ---- Fixronde 2: sync herhaalt zich niet ----

test('rescan na Hervat door leiding: vijf ticks schrijven en sturen niets extra', () => {
  const s = setup();
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  s.at(8); s.timing.teamClock(s.teamId, 'resume', 'Anna');
  s.at(9); assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr').gepauzeerd, false);
  const rijen = s.bezoeken(), n = s.pp.length;
  assert.deepEqual(rijen, ['aan:qr', 'af:leiding', 'aan:qr']);
  for (let i = 0; i < 6; i++) { s.at(9 + i / 10); s.tick(); }
  assert.deepEqual(s.bezoeken(), rijen); assert.equal(s.pp.length, n);
  assert.deepEqual(s.pp.map((x) => x.status), ['aan', 'uit']);
});

test('scan na een stop: het bezoek gaat één keer dicht, vijf ticks schrijven en sturen niets extra', () => {
  const s = setup();
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  s.at(7); s.timing.teamClock(s.teamId, 'stop', 'Anna');
  s.at(9); s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  for (let i = 0; i < 6; i++) { s.at(9 + i / 10); s.tick(); }
  const b = s.repo.listPostBezoeken(s.hikeId).map((x) => `${x.soort}:${x.reden}@${(x.at - T0) / M}`);
  assert.deepEqual(b, ['aan:qr@5', 'af:klok@7', 'aan:qr@9', 'af:klok@9'], 'bezoek van na de stop blijft niet open');
  assert.deepEqual(s.pp.map((x) => x.status), ['aan', 'uit']);
});

test('Q8-grens: een handmatige pauze na een postpauze laat de grens op het einde van de postpauze', async () => {
  const { laatstePostpauze } = await import('../server/services/postPauze.js');
  const lp = laatstePostpauze([{ type: 'start', at: 0 }, { type: 'pause', at: 10, by: 'post:3' }, { type: 'resume', at: 20, by: 'post:3' },
    { type: 'pause', at: 30, by: 'Anna' }, { type: 'resume', at: 40, by: 'Anna' }]);
  assert.equal(lp.checkpointId, 3); assert.equal(lp.eind, 20);
});

test('Taak 6 fix: postLabel (naam, anders nummer) in emit en status voor een post zonder naam', () => {
  const s = setup();
  s.fixes(T0 + 5 * M, 6);
  const aan = s.pp.find((x) => x.status === 'aan');
  assert.equal(aan.postLabel, '2'); assert.equal(aan.postNaam, 'Post 2');
  assert.equal(s.svc.status(s.teamId, s.clock.t).postLabel, '2');
});

// ---- Uitspraak R7 (Task 9-fix): late QR ver van de post; QR/leiding-pauze eindigt bij weglopen ----

const fixOp = (s, plek, ts) => s.repo.insertFixes([{ ...plek, accuracy: 5, ts, hikeId: s.hikeId, teamId: s.teamId, receivedAt: ts }]);

test('R7: late QR-scan, verse fix ver van de post → geen pauze, bezoek (aan+af) vastgelegd', () => {
  const s = setup();
  fixOp(s, noord(400), T0 + 10 * M - 30_000);
  s.at(10); const r = s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  assert.equal(r.gepauzeerd, false); assert.equal(r.bezocht, true); assert.equal(r.reden, 'ver_weg');
  assert.equal(s.status(), 'running');
  assert.deepEqual(s.bezoeken(), ['aan:qr', 'af:qr']);
});

test('R7: QR-scan zonder verse fix (oude fix ver weg) → pauze zoals voorheen', () => {
  const s = setup();
  fixOp(s, noord(400), T0 + 10 * M - 3 * M);
  s.at(10); assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr').gepauzeerd, true);
});

test('R7: QR-scan met verse fix bij de post → pauze', () => {
  const s = setup();
  fixOp(s, noord(20), T0 + 10 * M - 10_000);
  s.at(10); assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr').gepauzeerd, true);
});

for (const [reden, by] of [['qr', 'qr'], ['leiding', 'Anna']]) {
  test(`R7: ${reden}-pauze en daarna weglopen (GPS) → pauze eindigt via de weg-regel, niet vóór de start`, () => {
    const s = setup();
    s.at(10); assert.equal(s.svc.start(s.teamId, s.cp.id, { reden }, by).gepauzeerd, true);
    const sinds = laatste(s).at;
    s.fixes(T0 + 10 * M + 5000, 25, () => noord(300)); // telefoon pas nu weer GPS, ver weg
    assert.equal(s.status(), 'running');
    const r = laatste(s);
    assert.equal(r.type, 'resume'); assert.equal(r.by, `post:${s.cp.id}`);
    assert.ok(r.at >= sinds, 'einde niet vóór de start');
    assert.deepEqual(s.bezoeken(), [`aan:${reden}`, 'af:weg']);
  });
}

test('R7: handmatige klokpauze van leiding wordt door weglopen niet beëindigd', () => {
  const s = setup();
  s.at(10); s.timing.teamClock(s.teamId, 'pause', 'Anna');
  s.fixes(T0 + 10 * M + 5000, 25, () => noord(300));
  assert.equal(s.status(), 'paused'); assert.equal(laatste(s).by, 'Anna');
});

test('R7: late QR ver weg bij een verplichte post → wachtende checkpoints tellen weer', async () => {
  const { teamVoortgang } = await import('../server/services/postVerplicht.js');
  const s = setup({ inst: { verplicht: true } });
  s.repo.insertHit({ teamId: s.teamId, checkpointSeq: 2, at: T0 + 8 * M });
  const st = () => teamVoortgang(s.repo, s.repo.getTeam(s.teamId), s.repo.listCheckpoints(s.hikeId)).statuses[2];
  assert.equal(st(), 'wacht_op_post');
  fixOp(s, noord(400), T0 + 10 * M - 30_000);
  s.at(10); assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr').gepauzeerd, false);
  assert.equal(st(), 'hit');
});

// ---- Uitspraak R7 deel 3: GPS-finish tijdens een postpauze ----

function metFinish(s) {
  const F = { lat: 52.295, lon: 4.975 };
  s.repo.setRoute(s.hikeId, [[52.28, 4.96], [POST.lat, POST.lon], [52.29, 4.97], [F.lat, F.lon]], 2000);
  s.repo.insertHit({ teamId: s.teamId, checkpointSeq: 2, at: T0 + 15 * M });
  const tracking = createTracking({ repo: s.repo, realtime: { emitClock: () => {}, emitLocation: () => {}, emitProgress: () => {},
    emitPostPauze: (h, t, p) => s.pp.push(p) }, now: () => s.clock.t, postPauze: s.svc });
  return (min) => { s.at(min); return tracking.ingest({ role: 'team', teamId: s.teamId }, [{ ...F, accuracy: 5, ts: s.clock.t }]); };
}

test('GPS-finish tijdens een postpauze → klok gefinisht, pauze netjes dicht, geen late waarschuwing', () => {
  const s = setup({ inst: { maxMin: 30, einde: { weglopen: false } } });
  s.at(5); s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr');
  const finish = metFinish(s);
  const r = finish(20);
  assert.equal(r.clock.status, 'finished');
  assert.equal(laatste(s).type, 'stop'); assert.equal(laatste(s).at, T0 + 20 * M);
  assert.deepEqual(s.bezoeken(), ['aan:qr', 'af:klok']);
  assert.equal(s.pp.at(-1).status, 'uit'); assert.equal(s.pp.at(-1).reden, 'klok');
  const n = s.pp.length, ev = s.events().length;
  for (const m of [33, 36, 40]) { s.at(m); s.tick(); }
  assert.equal(s.pp.length, n, 'geen waarschuwing of einde na de finish'); assert.equal(s.events().length, ev);
  assert.equal(clockState(s.events(), s.clock.t).pausedMs, 15 * M, 'pauze 5→20 telt niet als looptijd');
});

test('GPS bij de finish tijdens een handmatige pauze van leiding → geen automatische finish', () => {
  const s = setup();
  s.at(5); s.timing.teamClock(s.teamId, 'pause', 'Anna');
  const r = metFinish(s)(20);
  assert.equal(r.clock.status, 'paused'); assert.equal(laatste(s).by, 'Anna');
});

// ---- R7 fixronde 1 ----

test('R7f1: QR-pauze en daarna een wachtrij met oude fixes (ver, dan dichtbij) → klok blijft op pauze', () => {
  const s = setup();
  const T = T0 + 10 * M;
  s.at(10); assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr').gepauzeerd, true);
  const fs = [];
  for (let ts = T - 240_000; ts < T - 60_000; ts += 5000) fs.push({ ...noord(300), accuracy: 5, ts });
  for (let ts = T - 60_000; ts <= T + 60_000; ts += 5000) fs.push({ ...POST, accuracy: 5, ts });
  s.clock.t = T + 60_000;
  s.svc.verwerkFixes(s.repo.getTeam(s.teamId), s.repo.getHike(s.hikeId), fs);
  assert.equal(s.status(), 'paused');
});

test('R7f1: fix 60 m van de post en 60 s oud → toch pauze (marge voor lopen)', () => {
  const s = setup();
  fixOp(s, noord(60), T0 + 10 * M - 60_000);
  s.at(10); assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr').gepauzeerd, true);
});

test('R7f1: fix 400 m van de post en 20 s oud → geen pauze', () => {
  const s = setup();
  fixOp(s, noord(400), T0 + 10 * M - 20_000);
  s.at(10); assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr').gepauzeerd, false);
});

test('R7f1: positie van de scan zelf (bij de post) wint van een oude fix ver weg', () => {
  const s = setup();
  fixOp(s, noord(400), T0 + 10 * M - 20_000);
  s.at(10); assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'qr', pos: { ...noord(5), accuracy: 8 } }, 'qr').gepauzeerd, true);
});

test('R7f1: fix zonder accuracy telt niet als duidelijk buiten', () => {
  const s = setup();
  s.repo.insertFixes([{ ...noord(400), accuracy: null, ts: T0 + 10 * M - 20_000, hikeId: s.hikeId, teamId: s.teamId, receivedAt: 0 }]);
  s.at(10); assert.equal(s.svc.start(s.teamId, s.cp.id, { reden: 'qr' }, 'qr').gepauzeerd, true);
});
