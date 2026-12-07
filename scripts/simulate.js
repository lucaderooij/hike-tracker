#!/usr/bin/env node
// Locatiesimulator (ontwikkeltool, Task 17). Laat 1–6 patrouilles een GPX-route lopen tegen een draaiende server.
//
// Gebruik:
//   node scripts/simulate.js --url http://localhost:3001 --codes ABC123,DEF456 --gpx test/fixtures/demo-route.gpx
//        [--speed 10] [--noise 3] [--scenario grondig] [--skip team:a-b] [--stall team:s]
//        [--bad-gps team:from-to] [--offline team:from-to]
//        [--setup --leiding-code test [--settings '{"alertMinutes":1}']]
//        [--teams N]  (alleen met --setup: 1–150 patrouilles, standaard 4; boven 6 of met --wedstrijd een wedstrijdhike)
//        [--wedstrijd] [--interval-ms 3000] [--stagger-s 120] [--max-s 900] [--setup-only] [--codes-out f] [--codes-file f]
//   `team` = teamkleur (rood/geel/blauw/groen/oranje/paars); de kleur komt uit het login-antwoord van elke code.
//   In de wedstrijdmodus (kleur 'geen') is `team` het wedstrijdnummer (bv. --stall 12:300).
//
// Ronde 2 Taak 16 (wedstrijdmodus, 100+ patrouilles):
//   --wedstrijd / --teams > 6: --setup zet de wedstrijdmodus aan en maakt de patrouilles in één keer (POST teams/bulk, nummers 1..N).
//   --interval-ms N: vast fix-interval per team (bv. 3000 = 1 fix per 3 s) i.p.v. het automatische interval.
//   --stagger-s S: teams starten gespreid over S seconden wandtijd (team i na i·S/N s); vóór hun start sturen ze niets.
//   --max-s S: stop na S seconden wandtijd (ook als nog niet iedereen klaar is).
//   --setup-only: alleen de hike opzetten (en codes wegschrijven met --codes-out), niet lopen.
//   --codes-file f: codes uit een bestand (één per regel of komma's) i.p.v. --codes.
//   Logging met meer dan 6 teams: één samenvattingsregel per 10 % gemiddelde voortgang (niet per team per stap).
//   Opties mogen herhaald worden (bv. twee --skip voor hetzelfde team).
//
// Tijdmodel:
//   - De simulator draait in ECHTE tijd, versneld met --speed: per seconde wandtijd verstrijkt `speed` gesimuleerde
//     seconden en loopt een team speed × 1,39 m (5 km/u). Elk team stuurt ~1 fix per seconde wandtijd (vaker bij hoge speed: max. ~6 m tussen fixes, min. 150 ms).
//   - Fix-`ts` is altijd de echte wandklok (Date.now()): de server weigert toekomstige ts en meldingen draaien op servertijd.
//   - Vensters van --bad-gps en --offline zijn in GESIMULEERDE seconden sinds de start van het team.
//   - --stall s is in gesimuleerde seconden, maar duurt in wandtijd minstens 90 s, zodat een melding
//     echt kan ontstaan (servertijd). Bij --speed 20 is daarvoor alertMinutes 1 nodig (--settings '{"alertMinutes":1}').
//   - De voortgangspoort van de server (hike-instelling maxSpeedMps, standaard 3) moet >= 3 x speed zijn:
//     --setup zet die zelf (max. 100); anders waarschuwt de simulator, of zet hem met --set-speed-setting --leiding-code X.
//   - Gelopen afstand: bij --speed > ~4 loopt een team sneller dan de sprongdrempel van 6 m/s uit de afstandsberekening
//     (Taak 14); de afstand op de leidingkaart valt dan te laag uit. Dat is verwacht, geen fout.
//   - Uploadfouten: opnieuw bij een volgende tick met backoff 1 s -> 10 s; bij 401/403 of 30 fouten op rij stopt de
//     simulator met exitcode 1.
//   - Start: elk team staat 3 fixes op het startpunt (binnen de cirkel) en loopt dan weg → klok start automatisch.
//
// --skip team:a-b: alternatieve route via Dijkstra over de demo-graaf (test/fixtures/demo-overpass.json) die graafnodes
//   binnen 16 m van checkpoints a..b en b+2..b+8 mijdt en daarna weer op de route aansluit (b+1 wordt gewoon gehaald).
//   Geen alternatief -> waarschuwing en 40 m loodrechte omweg. In --scenario grondig is die fallback niet toegestaan en
//   moet de omweg bovendien > 24 m (2 x matchToleranceM) van niet-aangrenzende routestukken (> 100 m verderop) blijven.
// --scenario posten (ronde 6 Taak 9; alleen met --setup, bv. --teams 10): twee posten op ± 30 % en ± 60 % van de route.
//   Post 1: pauze, maximaal 5 min, alle start- en eind-regels aan. Post 2: verplicht, pauze, QR en postleiding aan.
//   Patrouille 2 blijft 420 s bij post 1 (maximale tijd), 3 = telefoonklasse T3 (slechte GPS, ruis uit scripts/simulatie/ruis.js),
//   4 = T1 (referentie), 5 slaat post 2 over (leiding drukt daarna "Post bezocht"), 6 slaat post 2 over en komt na 3 checkpoints terug.
//   Iedereen staat 120 s (echt) bij post 1 en 75 s bij post 2: posttijden zijn wandtijd, want de server rekent met echte tijd.
//   Na afloop: pauzes per post (aantal, fout t.o.v. de echte stilstand), statussen, meldingen, uitslag en CSV.
// --setup: maakt via de API een nieuwe hike (GPX upload, checkpoints via de server-compute, 4 teams, instellingen
//   incl. maxSpeedMps, activeren), drukt de codes af en simuleert daarmee. Start de server dan met
//   OVERPASS_FILE=test/fixtures/demo-overpass.json (R16) voor exacte, offline checkpoints.
//   Een andere actieve hike wordt alleen afgerond met --force-finish-active (anders exit 1).
//   --manual-checkpoints: alleen als compute faalt, de fixture-checkpoints handmatig zetten (benadering).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseGpx } from '../server/geo/gpx.js';
import { buildGraph } from '../server/geo/osm.js';
import { findJunctions } from '../server/geo/junctions.js';
import { haversineM, makeProjector, polylineLengths } from '../server/geo/geo.js';
import { ruisVoor } from './simulatie/ruis.js';
import { rng } from './vergelijk-adaptief.js';
import { qrSleutel } from '../server/logic/qr.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WALK_MS = 5 / 3.6;
const COLORS = ['rood', 'geel', 'blauw', 'groen', 'oranje', 'paars'];
/** Sleutel voor gedrag en logging: teamkleur, of in de wedstrijdmodus (kleur 'geen') het nummer. */
const teamKey = (team) => (team.color === 'geen' ? String(team.name) : team.color);

// ---------- argumenten ----------
function parseArgs(argv) {
  const o = { teams: 4, speed: 10, noise: null, skip: [], stall: [], badGps: [], offline: [], staggerS: 0 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => argv[++i];
    switch (k) {
      case '--url': o.url = v().replace(/\/$/, ''); break;
      case '--codes': o.codes = v().split(',').map((s) => s.trim()).filter(Boolean); break;
      case '--gpx': o.gpx = v(); break;
      case '--speed': o.speed = Number(v()); break;
      case '--noise': o.noise = Number(v()); break;
      case '--scenario': o.scenario = v(); break;
      case '--skip': o.skip.push(v()); break;
      case '--stall': o.stall.push(v()); break;
      case '--bad-gps': o.badGps.push(v()); break;
      case '--offline': o.offline.push(v()); break;
      case '--setup': o.setup = true; break;
      case '--manual-checkpoints': o.manualCheckpoints = true; break;
      case '--force-finish-active': o.forceFinishActive = true; break;
      case '--set-speed-setting': o.setSpeedSetting = true; break;
      case '--leiding-code': o.leidingCode = v(); break;
      case '--settings': o.settings = JSON.parse(v()); break;
      case '--overpass': o.overpass = v(); break;
      case '--teams': o.teams = Number(v()); break;
      case '--wedstrijd': o.wedstrijd = true; break;
      case '--interval-ms': o.intervalMs = Number(v()); break;
      case '--stagger-s': o.staggerS = Number(v()); break;
      case '--max-s': o.maxS = Number(v()); break;
      case '--setup-only': o.setupOnly = true; break;
      case '--codes-out': o.codesOut = v(); break;
      case '--codes-file': o.codesFile = v(); break;
      case '--uitvoer': o.uitvoer = v(); break;
      case '--qr-db': o.qrDb = v(); break; // alleen dev: scratch-database om de QR-sleutel van de post te lezen (late QR-scan)
      default: throw new Error(`Onbekende optie ${k}`);
    }
  }
  if (!o.url || !o.gpx) throw new Error('--url en --gpx zijn verplicht');
  if (o.codesFile) o.codes = readFileSync(o.codesFile, 'utf8').split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
  if (!o.setup && !o.codes?.length) throw new Error('--codes, --codes-file of --setup is verplicht');
  if ((o.setup || o.setSpeedSetting) && !o.leidingCode) throw new Error('--leiding-code is verplicht bij --setup/--set-speed-setting');
  if (!(Number.isInteger(o.teams) && o.teams >= 1 && o.teams <= 150)) throw new Error('--teams moet 1–150 zijn');
  if (o.teams > 6) o.wedstrijd = true; // meer dan 6 kleuren bestaan niet: wedstrijdmodus
  if (o.intervalMs != null && !(o.intervalMs >= 100)) throw new Error('--interval-ms moet >= 100 zijn');
  if (!(o.staggerS >= 0)) throw new Error('--stagger-s moet >= 0 zijn');
  if (!(o.speed > 0)) throw new Error('--speed moet > 0 zijn');
  o.noise ??= o.scenario === 'grondig' ? 3 : 5;
  o.overpass ??= join(ROOT, 'test/fixtures/demo-overpass.json');
  return o;
}
const splitTeam = (s) => { const [t, r] = s.split(':'); if (!t || r == null) throw new Error(`Ongeldig: ${s}`); return [t, r]; };
const range = (r) => { const [a, b] = r.split('-').map(Number); if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error(`Ongeldig bereik ${r}`); return [a, b]; };

// ---------- HTTP ----------
async function api(base, method, path, { token, body, raw, type } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = type ?? 'application/json';
  const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(180000) });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  if (!res.ok) throw Object.assign(new Error(`${method} ${path} → ${res.status} ${typeof json === 'object' ? json.error : text}`), { status: res.status });
  return json;
}

const speedSetting = (speed) => Math.min(100, Math.ceil(3 * speed));

async function setupHike(o, gpxXml, fallbackCps) {
  const { token } = await api(o.url, 'POST', '/api/auth/leiding', { body: { code: o.leidingCode, name: 'Simulator', phone: '0600000000' } });
  // Eerst controleren op een andere actieve hike, zodat er bij een afbreuk geen wees-hike achterblijft.
  for (const h of await api(o.url, 'GET', "/api/hikes", { token })) {
    if (h.status !== 'active') continue;
    if (!o.forceFinishActive) throw new Error(`hike ${h.id} is al actief; rond die af of gebruik --force-finish-active`);
    await api(o.url, 'POST', `/api/hikes/${h.id}/finish`, { token });
    console.log(`[setup] vorige actieve hike ${h.id} afgerond (--force-finish-active)`);
  }
  const { id } = await api(o.url, 'POST', '/api/hikes', { token, body: { name: `Simulatie ${new Date().toISOString().slice(0, 16)}` } });
  await api(o.url, 'POST', `/api/hikes/${id}/gpx`, { token, body: gpxXml, raw: true, type: 'application/gpx+xml' });
  try {
    await api(o.url, 'POST', `/api/hikes/${id}/checkpoints/compute`, { token });
  } catch (e) {
    // Overpass onbereikbaar: zet de checkpoints uit de demo-fixture handmatig (in volgorde) via de API.
    if (!fallbackCps?.length) throw e;
    console.warn(`[waarschuwing] compute mislukt (${e.message}); ${fallbackCps.length} checkpoints uit de demo-fixture handmatig toegevoegd`);
    let afterSeq;
    for (const c of fallbackCps) {
      await api(o.url, 'POST', `/api/hikes/${id}/checkpoints`, { token, body: { lat: c.lat, lon: c.lon, ...(afterSeq != null && { afterSeq }) } });
      afterSeq = afterSeq == null ? 0 : afterSeq + 1;
    }
  }
  if (o.scenario === 'posten') await zetPosten(o, id, token);
  const codes = [];
  if (o.wedstrijd) {
    // Ronde 2 Taak 16: wedstrijdmodus aan (concept zonder teams), dan alle patrouilles in één keer (nummers 1..N).
    await api(o.url, 'PATCH', `/api/hikes/${id}`, { token, body: { settings: { wedstrijd: true } } });
    const r = await api(o.url, 'POST', `/api/hikes/${id}/teams/bulk`, { token, body: { aantal: o.teams, vanNummer: 1 } });
    codes.push(...r.teams.map((t) => t.code));
  } else {
    for (const color of COLORS.slice(0, o.teams)) {
      const t = await api(o.url, 'POST', `/api/hikes/${id}/teams`, { token, body: { name: `Patrouille ${color}`, color } });
      codes.push(t.code);
    }
  }
  // voortgangspoort (R15): max. loopsnelheid moet de versnelde simulatie toelaten
  const settings = { maxSpeedMps: speedSetting(o.speed), ...(o.wedstrijd && { wedstrijd: true }), ...(o.settings ?? {}) };
  await api(o.url, 'PATCH', `/api/hikes/${id}`, { token, body: { settings } });
  console.log(`[setup] instellingen ${JSON.stringify(settings)}`);
  // Ronde 2 Taak 9: patrouilles melden zich aan vóór activeren (wie niet aangemeld is, doet niet mee).
  for (const code of codes) await api(o.url, 'POST', '/api/auth/team', { body: { code, name: 'Simulator', phone: '0600000000' } });
  await api(o.url, 'POST', `/api/hikes/${id}/activate`, { token });
  const detail = await api(o.url, 'GET', `/api/hikes/${id}`, { token });
  console.log(`[setup] hike ${id} actief${o.wedstrijd ? ' (wedstrijdmodus)' : ''}, ${detail.checkpoints.length} checkpoints, ${codes.length} codes${codes.length <= 6 ? `: ${codes.join(',')}` : ''}`);
  if (o.codesOut) { writeFileSync(o.codesOut, `${codes.join('\n')}\n`); console.log(`[setup] codes geschreven naar ${o.codesOut}`); }
  return { hikeId: id, codes, leidingToken: token, checkpoints: detail.checkpoints };
}

// ---------- scenario posten (ronde 6 Taak 9) ----------
const POST1 = { naam: 'Knopen', pauze: true, maxMin: 5, start: { gps: true, qr: true, leiding: true }, einde: { weglopen: true, leiding: true },
  alleenOpLocatie: true, bedienAfstandM: 100 };
const POST2 = { naam: 'Kompas', pauze: true, verplicht: true, start: { gps: true, qr: true, leiding: true }, einde: { weglopen: true, leiding: true } };

async function zetPosten(o, hikeId, token) {
  let cps = [];
  for (let i = 0; i < 60 && !cps.length; i++) {
    cps = (await api(o.url, 'GET', `/api/hikes/${hikeId}`, { token })).checkpoints;
    if (!cps.length) await new Promise((r) => setTimeout(r, 500));
  }
  if (cps.length < 12) throw new Error(`posten: te weinig checkpoints (${cps.length})`);
  const [p1, p2] = postSeqs(cps);
  for (const [seq, inst] of [[p1, POST1], [p2, POST2]]) {
    const cp = cps.find((c) => c.seq === seq);
    const r = await api(o.url, 'PUT', `/api/checkpoints/${cp.id}/post`, { token, body: { post: true, instellingen: inst } });
    console.log(`[posten] post ${inst.naam} op checkpoint ${seq} (${Math.round(cp.routeDistanceM)} m)${r.waarschuwing ? ` waarschuwing: ${r.waarschuwing}` : ''}`);
  }
}
/**
 * Post 1 op ± 30 % van de checkpoints; post 2 het eerste checkpoint vanaf ± 60 % met ≥ 100 m route naar beide buren, zodat de
 * omweg van de patrouille die hem overslaat niet per ongeluk een buur-checkpoint vlak naast de post raakt (eerste run: post op
 * 19 m van het vorige checkpoint → de omweg streepte de post toch af).
 */
function postSeqs(cps) {
  const n = cps.length, p1 = Math.round(n * 0.3), d = (s) => cps.find((c) => c.seq === s).routeDistanceM;
  for (let s = Math.round(n * 0.6); s < n - 5; s++) if (d(s) - d(s - 1) >= 100 && d(s + 1) - d(s) >= 100) return [p1, s];
  console.warn('[waarschuwing] posten: geen checkpoint met ≥ 100 m naar beide buren; post 2 ligt dicht bij een ander checkpoint, '
    + 'dus een hit op de post kan ook door een patrouille komen die hem overslaat');
  return [p1, Math.round(n * 0.6)];
}

function postenScenario(checkpoints, ctx, route) {
  const posten = checkpoints.filter((c) => c.post).sort((a, b) => a.seq - b.seq);
  if (posten.length !== 2) throw new Error('posten: verwacht 2 posten (gebruik --setup)');
  const [c1, c2] = posten;
  const overslaan = ['5', '6', '11', '12'];
  const st1 = (t) => ({ '2': 420, '11': 180 })[t] ?? 120;
  const naast = (t) => (t === '7' ? 22 : 0); // 7 staat 22 m naast het postpunt (post naast het kruispunt, Task 4-bank)
  const na = c2.seq + 5; // acties na de overgeslagen post: de melding is er dan zeker
  const bijPost = (cp, s) => (t) => t.staat?.cpId === cp.id && Date.now() - t.staat.in >= s * 1000;
  const voorbij = (t) => t.moved >= t.b.dNa;
  // Leiding deelt zijn locatie bij de post (nodig met "Alleen bedienen op de post"), dan de actie.
  const leidingBij = (env, cp) => api(env.o.url, 'POST', '/api/locations', { token: env.setup.leidingToken,
    body: { fixes: [{ lat: cp.lat + 0.00005, lon: cp.lon, accuracy: 5, ts: Date.now() }] } });
  const postPauze = (env, t, actie, cp) => api(env.o.url, 'POST', `/api/teams/${t.team.id}/post-pauze`,
    { token: env.setup.leidingToken, body: { actie, checkpointId: cp.id } });
  const stand = async (env, t) => {
    const r = (await api(env.o.url, 'GET', `/api/hikes/${env.setup.hikeId}/results`, { token: env.setup.leidingToken })).teams.find((x) => x.id === t.team.id);
    return `${r.statuses.filter((x) => x === 'wacht_op_post').length} wacht_op_post, post ${r.statuses[c2.seq]}`;
  };
  const acties = {
    '11': [
      { wat: 'leiding Verder zonder locatie (verwacht 403)', wanneer: bijPost(c1, 40), doe: (env, t) => postPauze(env, t, 'einde', c1) },
      { wat: 'leiding Verder bij de post', wanneer: bijPost(c1, 45), doe: async (env, t) => { await leidingBij(env, c1); return postPauze(env, t, 'einde', c1); } },
      { wat: 'leiding Pauze aan bij de post', wanneer: bijPost(c1, 75), doe: async (env, t) => { await leidingBij(env, c1); return postPauze(env, t, 'start', c1); } },
      { wat: 'leiding Verder bij de post', wanneer: bijPost(c1, 130), doe: async (env, t) => { await leidingBij(env, c1); return postPauze(env, t, 'einde', c1); } },
      { wat: 'leiding Vrijgeven zonder bezoek (post 2)', wanneer: voorbij, doe: async (env, t) => {
        const voor = await stand(env, t);
        await api(env.o.url, 'PUT', `/api/teams/${t.team.id}/checkpoints/${c2.seq}`, { token: env.setup.leidingToken, body: { status: 'vrijgegeven' } });
        return { voor, na: await stand(env, t) };
      } },
    ],
    '12': [{ wat: 'late QR-scan van post 2', wanneer: voorbij, doe: async (env, t) => {
      if (!env.o.qrDb) return { overgeslagen: 'geen --qr-db' };
      const voor = await stand(env, t);
      await fetch(`${env.o.url}/api/hikes/${env.setup.hikeId}/qr/post/${c2.id}.svg`, { headers: { authorization: `Bearer ${env.setup.leidingToken}` } }); // maakt de sleutel
      const { DatabaseSync } = await import('node:sqlite');
      const db = new DatabaseSync(env.o.qrDb, { readOnly: true });
      const sleutel = db.prepare('SELECT qr_sleutel FROM hikes WHERE id = ?').get(env.setup.hikeId)?.qr_sleutel; db.close();
      const k = qrSleutel(sleutel, `${env.setup.hikeId}:post:${c2.id}`);
      const r = await api(env.o.url, 'POST', '/api/scan', { token: t.token, body: { h: env.setup.hikeId, s: 'post', k, cp: c2.id } });
      return { resultaat: r.resultaat, voor, na: await stand(env, t) };
    } }],
    '10': [{ wat: 'leiding stopt de klok tijdens de pauze bij post 2', wanneer: bijPost(c2, 30),
      doe: (env, t) => api(env.o.url, 'POST', `/api/teams/${t.team.id}/clock`, { token: env.setup.leidingToken, body: { action: 'stop' } }) }],
  };
  const sc = { skip: Object.fromEntries(overslaan.map((t) => [t, [[c2.seq, c2.seq]]])), stall: {}, badGps: {}, offline: {},
    klasse: { '3': 'T3', '4': 'T1', '7': 'T5' }, omgeving: { '3': 'bos', '7': 'bos' }, posten: [c1, c2], naSeq: na,
    standen: (t) => [{ cp: c1, wallS: st1(t), offsetM: naast(t) }, ...(overslaan.includes(t) ? [] : [{ cp: c2, wallS: 75, offsetM: naast(t) }])],
    terug: { '6': { cp: c2, na: checkpoints.find((c) => c.seq === c2.seq + 3), wallS: 75 } }, acties: (t) => acties[t] ?? [] };
  console.log(`[posten] post 1 = checkpoint ${c1.seq} (alleen bedienen op de post), post 2 (verplicht) = checkpoint ${c2.seq}; `
    + `2: 420 s bij post 1; 3: T3 bos; 4: T1; 7: T5 bos, 22 m naast de post; 5: slaat post 2 over ("Post bezocht"); 6: komt terug na ${c2.seq + 3}; `
    + `10: leiding stopt de klok tijdens de pauze bij post 2; 11: leiding bedient post 1 en geeft post 2 vrij; 12: late QR-scan van post 2`);
  return sc;
}

/** Afstand op `line` van het dichtstbijzijnde punt bij p (vanaf dMin). */
function dOpLijn(line, p, dMin = 0) {
  let best = Infinity, bd = dMin;
  for (let d = dMin; d <= line.length; d += 2) { const m = haversineM(line.at(d), p); if (m < best) { best = m; bd = d; } }
  return bd;
}

// ---------- geometrie ----------
function makeLine(points) {
  const cum = polylineLengths(points);
  return {
    points, cum, length: cum.at(-1),
    at(d) {
      d = Math.max(0, Math.min(this.length, d));
      let lo = 0, hi = cum.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
      const len = cum[hi] - cum[lo], f = len > 0 ? (d - cum[lo]) / len : 0;
      return { lat: points[lo].lat + f * (points[hi].lat - points[lo].lat), lon: points[lo].lon + f * (points[hi].lon - points[lo].lon) };
    },
    slice(d0, d1) { // punten tussen d0 en d1 (inclusief interpolatie op de randen)
      const out = [this.at(d0)];
      for (let i = 0; i < points.length; i++) if (cum[i] > d0 && cum[i] < d1) out.push(points[i]);
      out.push(this.at(d1));
      return out;
    },
  };
}

function dijkstra(graph, from, to, blocked) {
  const dist = new Map([[from, 0]]), prev = new Map(), done = new Set();
  const heap = [[0, from]];
  const push = (x) => { heap.push(x); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) {
    const [d, u] = pop();
    if (done.has(u)) continue;
    done.add(u);
    if (u === to) break;
    for (const arm of graph.adj.get(u) ?? []) {
      const n = arm.neighbor;
      if (blocked.has(n) && n !== to) continue;
      const a = graph.nodes.get(u), b = graph.nodes.get(n);
      if (!a || !b) continue;
      const nd = d + haversineM(a, b);
      if (nd < (dist.get(n) ?? Infinity)) { dist.set(n, nd); prev.set(n, u); push([nd, n]); }
    }
  }
  if (!done.has(to)) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev.get(path[0]));
  return path;
}

/** Omweg (behalve de eerste/laatste 30 m) blijft > 24 m (2 x matchToleranceM) van routestukken die > 100 m buiten [d0, d1] liggen. */
function clearOfRoute(route, dl, d0, d1) {
  route.samples ??= Array.from({ length: Math.ceil(route.length / 4) + 1 }, (_, i) => ({ d: i * 4, p: route.at(i * 4) }));
  // aangrenzende stukken (±100 m) zijn al afgedekt door het mijden van checkpoints a..b+8
  const others = route.samples.filter((x) => x.d < d0 - 100 || x.d > d1 + 100);
  for (let d = 30; d <= dl.length - 30; d += 4) {
    const q = dl.at(d);
    if (others.some((x) => haversineM(q, x.p) <= 24)) return false;
  }
  return true;
}

/** Bouwt de geplande loopplijn voor een team met overgeslagen checkpoint-bereiken. */
function buildPlan(route, checkpoints, ctx, skips) {
  if (!skips.length) return { line: route, notes: [], segs: [] };
  const pts = [], notes = [], segs = [];
  let pos = 0;
  for (const [a, b] of [...skips].sort((x, y) => x[0] - y[0])) {
    const ca = checkpoints.find((c) => c.seq === a), cb = checkpoints.find((c) => c.seq === b);
    if (!ca || !cb) throw new Error(`Checkpoint ${a}-${b} bestaat niet`);
    let detour = null, d0, d1;
    if (ctx.graph && ctx.nodeIdx) {
      // Ingang: laatste routenode vóór a (na de vorige omweg); uitgang: eerste routenode na b die niet binnen
      // 18 m van checkpoint a..b ligt. Geblokkeerd: graafnodes binnen 16 m van checkpoints a..b en b+2..b+8 (lookahead).
      const ahead = checkpoints.filter((c) => c.seq >= a && c.seq <= b + 8); // binnen lookahead (8)
      const skipped = ahead.filter((c) => c.seq <= b);
      const minTo = (p, cps) => cps.reduce((m, c) => Math.min(m, haversineM(p, c)), Infinity);
      let iIn = -1, iOut = -1;
      for (let i = 0; i < ctx.nodeIdx.length; i++) {
        const di = route.cum[i];
        if (di > pos && di < ca.routeDistanceM - 18 && minTo(route.points[i], ahead) > 18) iIn = i;
        if (iOut < 0 && di > cb.routeDistanceM + 18 && minTo(route.points[i], skipped) > 18) iOut = i;
      }
      if (iIn >= 0 && iOut >= 0) {
        // te mijden: a..b en b+2..b+8; b+1 mag (daar sluit het team weer aan en haalt het in volgorde)
        const avoid = ahead.filter((c) => c.seq <= b || c.seq > b + 1);
        const blocked = new Set();
        for (const [id, n] of ctx.graph.nodes) if (minTo(n, avoid) <= 16) blocked.add(id);
        const path = dijkstra(ctx.graph, ctx.nodeIdx[iIn], ctx.nodeIdx[iOut], blocked);
        if (path) {
          const cand = path.map((id) => ctx.graph.nodes.get(id));
          const dl = makeLine(cand);
          let ok = true;
          for (let d = 0; d <= dl.length && ok; d += 2) if (minTo(dl.at(d), avoid) <= 16) ok = false;
          if (!ok) ctx.why = 'omweg komt binnen 16 m van een te mijden checkpoint';
          else if (ctx.noFallback && !clearOfRoute(route, dl, route.cum[iIn], route.cum[iOut])) {
            ok = false; ctx.why = 'omweg komt binnen 24 m van een ander routestuk';
          }
          if (ok) { detour = cand; d0 = route.cum[iIn]; d1 = route.cum[iOut]; }
        } else ctx.why = 'geen pad in de graaf zonder de geblokkeerde nodes';
      } else ctx.why = 'geen geschikte in-/uitstapnode op de route';
    }
    if (detour) {
      segs.push({ a, b, d0, d1 });
      notes.push(`skip ${a}-${b}: Dijkstra-omweg ${Math.round(polylineLengths(detour).at(-1))} m i.p.v. ${Math.round(d1 - d0)} m`);
    } else {
      if (ctx.noFallback) throw new Error(`geen Dijkstra-omweg voor ${a}-${b}: ${ctx.why}`);
      // fallback: 40 m loodrecht naast de route langs de checkpoints
      if (!ctx.quiet) console.warn(`[waarschuwing] geen alternatieve straat voor skip ${a}-${b}; 40 m loodrechte omweg`);
      d0 = Math.max(pos, ca.routeDistanceM - 40); d1 = cb.routeDistanceM + 40;
      const pr = makeProjector(route.at(d0));
      detour = [];
      for (let d = d0; d <= d1; d += 5) {
        const p = pr.toXY(route.at(d)), q = pr.toXY(route.at(Math.min(route.length, d + 2)));
        const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        const off = d === d0 || d + 5 > d1 ? 0 : 40;
        detour.push(pr.toLatLon({ x: p.x - ((q.y - p.y) / len) * off, y: p.y + ((q.x - p.x) / len) * off }));
      }
      notes.push(`skip ${a}-${b}: 40 m zijwaartse omweg`);
    }
    pts.push(...route.slice(pos, d0), ...detour);
    pos = d1;
  }
  pts.push(...route.slice(pos, route.length));
  return { line: makeLine(pts.filter((p, i) => i === 0 || haversineM(p, pts[i - 1]) > 0.01)), notes, segs };
}

// ---------- ruis ----------
const gauss = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); };
function jitter(p, sigma) {
  const dLat = (gauss() * sigma) / 111320, dLon = (gauss() * sigma) / (111320 * Math.cos((p.lat * Math.PI) / 180));
  return { lat: p.lat + dLat, lon: p.lon + dLon };
}

// ---------- scenario grondig ----------
function grondig(checkpoints, ctx, route, speed) {
  const village = (c) => c.routeDistanceM < route.length * 0.6;
  const n = checkpoints.length;
  const cp = (seq) => checkpoints.find((c) => c.seq === seq);
  const tryPlan = (skips) => {
    ctx.noFallback = true;
    try { return buildPlan(route, checkpoints, ctx, skips); } catch { return null; } finally { ctx.noFallback = false; }
  };
  let geel = null, groen = null;
  // geel: 2 opeenvolgende checkpoints in de dorpskern (eerste 60% van de route), daarna nog >= 3 op rij
  for (let a = 2; a + 5 < n && !geel; a++) {
    if (!village(cp(a + 1))) continue;
    const p = tryPlan([[a, a + 1]]);
    if (p && p.segs[0].d1 <= cp(a + 2).routeDistanceM + 15) {
      geel = [[a, a + 1]];
      console.log(`[grondig] geel: ${a}-${a + 1} gekozen: ${p.notes[0]}; sluit aan vóór ${a + 2}`);
    }
  }
  // groen: skip c, haal c+1, skip c+2, dan >= 3 op rij; omwegen mogen c+1 niet overslaan
  for (let c = 2; c + 6 < n && !groen; c++) {
    const p = tryPlan([[c, c], [c + 2, c + 2]]);
    const mid = cp(c + 1)?.routeDistanceM;
    if (p && p.segs[0].d1 <= mid && p.segs[1].d0 >= mid && p.segs[1].d1 <= cp(c + 3).routeDistanceM + 15) {
      groen = [[c, c], [c + 2, c + 2]];
      console.log(`[grondig] groen: ${c} en ${c + 2} gekozen (${p.notes.join('; ')}); haalt ${c + 1} en ${c + 3}..${c + 5}`);
    }
  }
  if (!geel || !groen) throw new Error('grondig: geen geschikte Dijkstra-omweg gevonden voor geel/groen');
  const half = route.length / 2 / WALK_MS; // gesimuleerde seconden tot halverwege
  const sc = {
    skip: { geel, groen },
    stall: { blauw: 360 },
    badGps: { blauw: [[Math.round(half * 0.3), Math.round(half * 0.3) + 60]] },
    offline: { blauw: [[Math.round(half * 0.6), Math.round(half * 0.6) + 120]] },
  };
  console.log(`[grondig] geel slaat ${geel.map((r) => r.join('-')).join(', ')} over; groen slaat ${groen.map((r) => r[0]).join(' en ')} over`);
  console.log(`[grondig] blauw: slechte GPS ${sc.badGps.blauw[0].join('-')} s, offline ${sc.offline.blauw[0].join('-')} s, stilstand 360 s op de helft (speed ${speed})`);
  return sc;
}

// ---------- team ----------
class TeamSim {
  constructor({ o, login, line, behaviour }) {
    Object.assign(this, { o, token: login.token, team: login.team, line, b: behaviour, key: teamKey(login.team) });
    this.wachtWall = 0; // Taak 16: gespreide start (seconden wandtijd vóór het eerste bericht)
    this.simT = 0; this.moved = 0; this.standFixes = 3; this.buffer = []; this.sent = 0; this.lastPct = -1;
    this.failures = 0; this.nextTry = 0; this.fatal = null;
    this.stallLeftWall = null; this.stalled = false; this.done = false; this.badFixes = []; this.finishFixes = 2;
    // Taak 9: stilstaan bij posten ({ d, wallS, cpId }) en ruis per telefoonklasse
    this.standen = [...(behaviour.standen ?? [])].sort((a, b) => a.d - b.d); this.staat = null; this.waar = []; this.wx = 0; this.wy = 0;
    this.ruis = behaviour.klasse ? ruisVoor({ omgevingSoort: behaviour.omgeving ?? 'dorp', telefoonKlasse: behaviour.klasse, rng: rng('sim', this.key, behaviour.klasse) }) : null;
    this.t0 = null;
    // Taak 9 fixronde 1: bij posten echte loopsnelheid (binnen straalM + 20 m) en een fix per 3 s (binnen 150 m), zoals een telefoon.
    this.postPts = behaviour.postPts ?? []; this.lastFixAt = 0; this.binnen = {}; this.acties = [...(behaviour.acties ?? [])]; this.actieLog = [];
  }
  inWin(wins) { return wins.some(([a, b]) => this.simT >= a && this.simT < b); }
  log(msg) { if (!this.o.stil) console.log(`[${this.key.padEnd(5)}] ${msg}`); }
  async tick(dtWall) {
    if (this.done) return;
    if (this.wachtWall > 0) { this.wachtWall -= dtWall; return; }
    const speed = this.o.speed;
    this.t0 ??= Date.now();
    const hier = this.line.at(this.moved);
    const dPost = this.postPts.reduce((m, q) => Math.min(m, haversineM(hier, q) - q.straalM), Infinity);
    const echtTempo = dPost < 20; // binnen straalM + 20 m: 1× (echte tijd)
    if (this.staat) {
      this.staat.left -= dtWall; this.simT += dtWall * speed;
      this.wx = Math.max(-3, Math.min(3, this.wx + 0.3 * gauss())); this.wy = Math.max(-3, Math.min(3, this.wy + 0.3 * gauss()));
      if (this.staat.left <= 0) { this.waar.push({ cpId: this.staat.cpId, in: this.staat.in, uit: Date.now() }); this.log(`vertrekt bij post (cp ${this.staat.cpId})`); this.staat = null; this.wx = this.wy = 0; }
    } else if (this.standFixes > 0) this.standFixes--;
    else if (this.stallLeftWall != null && this.stallLeftWall > 0) { this.stallLeftWall -= dtWall; this.simT += dtWall * speed; }
    else {
      this.simT += dtWall * speed;
      let step = dtWall * (echtTempo ? 1 : speed) * WALK_MS;
      const half = this.line.length / 2;
      if (this.b.stall && !this.stalled && this.moved < half && this.moved + step >= half) {
        step = half - this.moved; this.stalled = true;
        this.stallLeftWall = Math.max(this.b.stall / speed, 90);
        this.log(`staat stil op de helft: ${this.b.stall} s gesimuleerd (${Math.round(this.stallLeftWall)} s echt)`);
      }
      const sd = this.standen[0];
      if (sd && this.moved + step >= sd.d) {
        step = Math.max(0, sd.d - this.moved); this.standen.shift();
        this.staat = { cpId: sd.cpId, left: sd.wallS, in: Date.now(), wallS: sd.wallS, offsetM: sd.offsetM ?? 0 };
        if (sd.snapshot) this.snapshotNodig = true;
        this.log(`staat ${sd.wallS} s (echt) bij post (cp ${sd.cpId})`);
      }
      this.moved = Math.min(this.line.length, this.moved + step);
    }
    const bad = this.inWin(this.b.badGps);
    const sigma = bad ? 40 : this.o.noise;
    let echt = this.line.at(this.moved);
    if (this.staat) {
      // offsetM: de patrouille staat zoveel meter naar het noorden (naast het postpunt); in 16 s erheen en terug (± 1,4 m/s)
      const al = this.staat.wallS - this.staat.left, f = Math.max(0, Math.min(1, al / 16, this.staat.left / 16));
      const k = 111195 * Math.cos((echt.lat * Math.PI) / 180);
      echt = { lat: echt.lat + (this.wy + f * this.staat.offsetM) / 111195, lon: echt.lon + this.wx / k };
    }
    // grondwaarheid: echte positie binnen de straal van een post (aaneengesloten stukken, gat < 5 s)
    for (const q of this.postPts) {
      if (haversineM(echt, q) > q.straalM) continue;
      const lijst = (this.binnen[q.id] ??= []), laatst = lijst.at(-1), nu = Date.now();
      if (laatst && nu - laatst.uit < 5000) laatst.uit = nu; else lijst.push({ in: nu, uit: nu });
    }
    if ((dPost < 150 || this.staat) && Date.now() - this.lastFixAt < 3000 && this.moved < this.line.length) { await this.flush(); return; }
    this.lastFixAt = Date.now();
    let p, acc;
    if (this.ruis && !bad) {
      const f = this.ruis.fout(echt.lat, echt.lon, (Date.now() - this.t0) / 1000);
      p = { lat: echt.lat + f.dLat, lon: echt.lon + f.dLon }; acc = this.ruis.gemeld(f);
    } else { p = jitter(echt, sigma); acc = bad ? 80 : this.o.noise + 3; }
    const fix = { lat: +p.lat.toFixed(7), lon: +p.lon.toFixed(7), accuracy: acc, ts: Date.now() };
    if (bad) this.badFixes.push(fix.ts);
    this.buffer.push(fix);
    const offline = this.inWin(this.b.offline);
    if (offline && !this.wasOffline) this.log(`offline (bufferen) vanaf ${Math.round(this.simT)} s`);
    if (!offline) {
      if (this.wasOffline) this.log(`weer online: ${this.buffer.length} gebufferde fixes in één batch`);
      await this.flush();
    }
    this.wasOffline = offline;
    const pct = Math.floor((this.moved / this.line.length) * 10);
    if (pct !== this.lastPct) { this.lastPct = pct; this.log(`${pct * 10}% (${Math.round(this.moved)} m, ${Math.round(this.simT)} s gesim.)`); }
    if (this.fatal) { this.done = true; return; }
    if (this.moved >= this.line.length && this.finishFixes-- <= 0 && !this.buffer.length) {
      this.done = true;
      this.log(`klaar: ${this.sent} fixes verstuurd`);
    }
  }
  /** Verstuurt de buffer in batches van max. 500. Bij een fout: stoppen en later opnieuw (backoff 1 s -> 10 s). */
  async flush() {
    if (this.fatal || Date.now() < this.nextTry) return;
    while (this.buffer.length) {
      const fixes = this.buffer.sort((a, b) => a.ts - b.ts).splice(0, 500);
      try {
        await api(this.o.url, 'POST', '/api/locations', { token: this.token, body: { fixes } });
        this.sent += fixes.length; this.failures = 0;
      } catch (e) {
        this.buffer.unshift(...fixes);
        this.failures++;
        if (e.status === 401 || e.status === 403 || this.failures >= 30) {
          this.fatal = `${e.message}${this.failures >= 30 ? ` (${this.failures} fouten op rij)` : ''}`;
          this.log(`STOPT: upload blijft mislukken: ${this.fatal}`);
          return;
        }
        const wait = Math.min(10000, 1000 * 2 ** (this.failures - 1));
        this.nextTry = Date.now() + wait;
        this.log(`upload mislukt (${e.message}); opnieuw over ${wait / 1000} s`);
        return;
      }
    }
  }
}

// ---------- main ----------
async function main() {
  const o = parseArgs(process.argv.slice(2));
  const gpxXml = readFileSync(o.gpx, 'utf8');
  const route = makeLine(parseGpx(gpxXml).points.map((p) => ({ lat: p.lat, lon: p.lon })));
  console.log(`[route] ${o.gpx}: ${route.points.length} punten, ${Math.round(route.length)} m; speed ${o.speed}× → ~${Math.round(route.length / (WALK_MS * o.speed))} s wandtijd`);

  // demo-graaf voor --skip
  const ctx = {};
  try {
    const json = JSON.parse(readFileSync(o.overpass, 'utf8'));
    ctx.graph = buildGraph(json);
    ctx.localCps = findJunctions(route.points, json);
    const byCoord = new Map();
    for (const [id, n] of ctx.graph.nodes) byCoord.set(`${n.lat.toFixed(7)},${n.lon.toFixed(7)}`, id);
    const idx = route.points.map((p) => byCoord.get(`${p.lat.toFixed(7)},${p.lon.toFixed(7)}`));
    if (idx.every((x) => x != null)) ctx.nodeIdx = idx;
    else console.warn('[waarschuwing] route valt niet samen met de demo-graaf; --skip gebruikt de zijwaartse omweg');
  } catch (e) { console.warn(`[waarschuwing] geen demo-graaf (${e.message})`); }

  let codes = o.codes, checkpoints = ctx.localCps ?? [], setup = null;
  if (o.setup) {
    setup = await setupHike(o, gpxXml, o.manualCheckpoints ? ctx.localCps : null);
    codes = setup.codes;
    if (o.setupOnly) { console.log(`[setup] klaar (--setup-only): hike ${setup.hikeId}`); return; }
    if (setup.checkpoints.length) checkpoints = setup.checkpoints;
  }
  if (ctx.localCps && checkpoints !== ctx.localCps && ctx.localCps.length !== checkpoints.length) {
    console.warn(`[waarschuwing] server berekende ${checkpoints.length} checkpoints, demo-fixture ${ctx.localCps.length}; skips gebruiken die van de server`);
  }
  console.log(`[checkpoints] ${checkpoints.length}: ${checkpoints.map((c) => `${c.seq}@${Math.round(c.routeDistanceM)}m`).join(' ')}`);

  const logins = [];
  for (const code of codes) {
    const l = await api(o.url, 'POST', '/api/auth/team', { body: { code, name: 'Simulator', phone: '0600000000' } });
    logins.push(l);
    if (codes.length <= 6) console.log(`[login] ${code} → ${l.team.name} (${l.team.color}), hike ${l.hike.id}`);
  }
  o.stil = logins.length > 6; // Taak 16: bij veel teams alleen samenvattingen
  if (o.stil) console.log(`[login] ${logins.length} patrouilles ingelogd (hike ${logins[0]?.hike.id})`);

  if (!setup) {
    const want = speedSetting(o.speed);
    if (o.setSpeedSetting) {
      const { token } = await api(o.url, 'POST', '/api/auth/leiding', { body: { code: o.leidingCode, name: 'Simulator', phone: '0600000000' } });
      const hikeId = logins[0].hike.id;
      const cur = (await api(o.url, 'GET', `/api/hikes/${hikeId}`, { token })).hike.settings ?? {};
      await api(o.url, 'PATCH', `/api/hikes/${hikeId}`, { token, body: { settings: { ...cur, maxSpeedMps: want } } });
      console.log(`[instellingen] hike ${hikeId}: maxSpeedMps = ${want}`);
    } else if (o.speed > 1) {
      console.warn(`[waarschuwing] zorg dat de hike-instelling maxSpeedMps >= ${want} is (standaard 3), anders blokkeert de voortgangspoort hits; gebruik eventueel --set-speed-setting --leiding-code X`);
    }
  }

  if (o.scenario === 'posten' && !setup) throw new Error('--scenario posten werkt alleen met --setup');
  const sc = o.scenario === 'grondig' ? grondig(checkpoints, ctx, route, o.speed) : o.scenario === 'posten' ? postenScenario(checkpoints, ctx, route) : o.scenario ? (() => { throw new Error(`Onbekend scenario ${o.scenario}`); })() : { skip: {}, stall: {}, badGps: {}, offline: {} };
  const beh = (color) => ({ skip: [...(sc.skip[color] ?? [])], stall: sc.stall[color] ?? 0, badGps: [...(sc.badGps[color] ?? [])], offline: [...(sc.offline[color] ?? [])],
    klasse: sc.klasse?.[color] ?? null, omgeving: sc.omgeving?.[color] ?? null });
  const behaviours = Object.fromEntries(logins.map((l) => [teamKey(l.team), beh(teamKey(l.team))]));
  for (const s of o.skip) { const [t, r] = splitTeam(s); (behaviours[t] ??= beh(t)).skip.push(range(r)); }
  for (const s of o.stall) { const [t, r] = splitTeam(s); (behaviours[t] ??= beh(t)).stall = Number(r); }
  for (const s of o.badGps) { const [t, r] = splitTeam(s); (behaviours[t] ??= beh(t)).badGps.push(range(r)); }
  for (const s of o.offline) { const [t, r] = splitTeam(s); (behaviours[t] ??= beh(t)).offline.push(range(r)); }

  const teams = logins.map((login) => {
    const b = behaviours[teamKey(login.team)];
    const plan = buildPlan(route, checkpoints, ctx, b.skip);
    if (sc.posten) {
      const k = teamKey(login.team);
      b.standen = sc.standen(k).map((s) => ({ d: dOpLijn(plan.line, s.cp, Math.max(0, s.cp.routeDistanceM - 300)), wallS: s.wallS, cpId: s.cp.id, offsetM: s.offsetM }));
      b.postPts = sc.posten.map((c) => ({ id: c.id, lat: c.lat, lon: c.lon, straalM: c.postInstellingen?.straalM ?? 30 }));
      b.acties = sc.acties(k);
      const cpNa = checkpoints.find((c) => c.seq === sc.naSeq);
      b.dNa = dOpLijn(plan.line, cpNa, Math.max(0, cpNa.routeDistanceM - 1500));
      const tr = sc.terug[k];
      if (tr) { // na checkpoint `na` rechtdoor terug naar de post, daar staan, en terug naar hetzelfde punt
        const dI = dOpLijn(plan.line, tr.na, b.standen.at(-1)?.d ?? 0), q = plan.line.at(dI);
        const pts = [...plan.line.slice(0, dI), { lat: tr.cp.lat, lon: tr.cp.lon }, q, ...plan.line.slice(dI, plan.line.length)];
        plan.line = makeLine(pts.filter((p, i) => i === 0 || haversineM(p, pts[i - 1]) > 0.01));
        b.standen.push({ d: dI + haversineM(q, tr.cp), wallS: tr.wallS, cpId: tr.cp.id, snapshot: true });
        b.dNa = dOpLijn(plan.line, checkpoints.find((c) => c.seq === sc.naSeq), dI + 2 * haversineM(q, tr.cp));
        plan.notes.push(`komt na checkpoint ${tr.na.seq} terug naar post ${tr.cp.seq} (${Math.round(haversineM(q, tr.cp))} m)`);
      }
    }
    const sim = new TeamSim({ o, login, line: plan.line, behaviour: b });
    plan.notes.forEach((n) => sim.log(n));
    return sim;
  });

  // Taak 9 fixronde 1: realtime-berichten aan leiding tellen (postPauze-standen, meldingen) per team.
  const live = { postPauze: {}, alert: {}, uit: [] };
  let sock = null;
  if (sc.posten && setup) {
    const { io } = await import('socket.io-client');
    sock = io(o.url, { auth: { token: setup.leidingToken }, transports: ['websocket'] });
    const tel = (soort, teamId, k) => { const m = (live[soort][teamId] ??= {}); m[k] = (m[k] ?? 0) + 1; };
    sock.on('postPauze', (p) => { tel('postPauze', p.teamId, p.status); if (p.status === 'uit') live.uit.push(p); });
    sock.on('alert', (a) => tel('alert', a.teamId, a.kind ?? 'route'));
  }
  // fix-interval: ~1 s, maar korter bij hoge speed zodat er max. ~6 m tussen fixes zit (dichte checkpoints); --interval-ms zet het vast.
  const tickMs = o.intervalMs ?? Math.max(150, Math.min(1000, (6 / (WALK_MS * o.speed)) * 1000));
  // Taak 16: gespreide start.
  teams.forEach((t, i) => { t.wachtWall = teams.length > 1 ? (i * o.staggerS) / teams.length : 0; });
  const begin = Date.now();
  let last = begin, vorigeTiental = -1;
  while (teams.some((t) => !t.done)) {
    const now = Date.now(), dt = (now - last) / 1000; last = now;
    await Promise.all(teams.map((t) => t.tick(Math.min(dt, Math.max(3, tickMs / 1000)))));
    for (const t of teams) { // Taak 9 fixronde 1: acties van leiding of patrouille op het juiste moment
      while (t.acties.length && t.acties[0].wanneer(t)) {
        const a = t.acties.shift();
        let uit;
        try { uit = { status: 200, antwoord: await a.doe({ o, setup }, t) }; } catch (e) { uit = { status: e.status ?? 'fout', fout: e.message }; }
        t.actieLog.push({ wat: a.wat, ...uit });
        console.log(`[actie] ${teamKey(t.team)}: ${a.wat} → ${JSON.stringify(uit)}`);
      }
    }
    for (const t of teams.filter((x) => x.snapshotNodig)) { // Taak 9: stand vlak vóór de late terugkeer
      t.snapshotNodig = false;
      const res = await api(o.url, 'GET', `/api/hikes/${setup.hikeId}/results`, { token: setup.leidingToken });
      t.voorTerug = res.teams.find((r) => r.id === t.team.id);
    }
    if (o.stil) {
      const gem = teams.reduce((s, t) => s + t.moved / t.line.length, 0) / teams.length;
      const tiental = Math.floor(gem * 10);
      if (tiental !== vorigeTiental) {
        vorigeTiental = tiental;
        console.log(`[voortgang] ${tiental * 10}% gemiddeld na ${Math.round((now - begin) / 1000)} s; ${teams.filter((t) => t.done).length}/${teams.length} klaar; ${teams.reduce((s, t) => s + t.sent, 0)} fixes verstuurd; ${teams.filter((t) => t.failures).length} met uploadfout`);
      }
    }
    if (o.maxS && now - begin >= o.maxS * 1000) { console.log(`[stop] --max-s ${o.maxS} bereikt`); break; }
    await new Promise((r) => setTimeout(r, Math.max(0, tickMs - (Date.now() - now))));
  }

  const fatal = teams.filter((t) => t.fatal);
  if (sc.posten && setup) { await postenVerslag(o, setup, sc, teams, live); sock?.close(); }

  console.log('\n[samenvatting]');
  if (o.stil) console.log(`  ${teams.length} teams: ${teams.reduce((s, t) => s + t.sent, 0)} fixes verstuurd, ${teams.filter((t) => t.done && !t.fatal).length} klaar`);
  for (const t of o.stil ? [] : teams) {
    const bad = t.badFixes.length ? `, slechte GPS ${new Date(t.badFixes[0]).toISOString()}–${new Date(t.badFixes.at(-1)).toISOString()}` : '';
    console.log(`  ${t.team.color}: ${Math.round(t.moved)} m gelopen (van ${Math.round(t.line.length)}), ${t.sent} fixes${bad}`);
  }
  if (setup && !o.stil) {
    const res = await api(o.url, 'GET', `/api/hikes/${setup.hikeId}/results`, { token: setup.leidingToken });
    for (const r of res.teams) {
      console.log(`  ${r.color}: klok ${r.clock.status} ${Math.round(r.clock.elapsedMs / 1000)} s; ${Object.entries(r.counts).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(' ')}`);
    }
    console.log(`  meldingen: ${res.alerts.length} (${res.alerts.map((a) => a.teamId).join(',')})`);
    for (const r of res.teams) {
      const other = r.statuses.map((st, i) => (st === 'hit' ? null : `${res.checkpoints[i]?.seq ?? i}:${st}`)).filter(Boolean);
      console.log(`  niet-hit ${r.color}: ${other.join(' ') || '-'}`);
    }
  }
  if (fatal.length) {
    console.error(`[fout] gestopt door uploadfouten: ${fatal.map((t) => `${t.key} (${t.fatal})`).join('; ')}`);
    process.exit(1);
  }
}

// ---------- verslag scenario posten ----------
async function postenVerslag(o, setup, sc, teams, live = { postPauze: {}, alert: {} }) {
  const get = (p) => api(o.url, 'GET', p, { token: setup.leidingToken });
  const naam = (t) => teamKey(t.team);
  const telStat = (r) => Object.fromEntries(['hit', 'wacht_op_post', 'skipped_open', 'skipped_approved', 'rejected', 'pending']
    .map((k) => [k, r.statuses.filter((s) => s === k).length]));
  // wacht even op de alertLoop (maximale tijd, meldingen) en de laatste weg-regels
  await new Promise((r) => setTimeout(r, 5000));
  const [c1, c2] = sc.posten;
  const voor = await get(`/api/hikes/${setup.hikeId}/results`);
  const t5 = teams.find((t) => naam(t) === '5');
  const r5voor = voor.teams.find((r) => r.id === t5.team.id);
  console.log('\n[posten] vóór "Post bezocht" voor 5:', JSON.stringify(telStat(r5voor)), 'wachtOpPost', JSON.stringify(r5voor.wachtOpPost));
  await api(o.url, 'PUT', `/api/teams/${t5.team.id}/checkpoints/${c2.seq}`, { token: setup.leidingToken, body: { status: 'hit' } });
  const res = await get(`/api/hikes/${setup.hikeId}/results`);
  const overz = { [c1.id]: await get(`/api/hikes/${setup.hikeId}/posten/${c1.id}`), [c2.id]: await get(`/api/hikes/${setup.hikeId}/posten/${c2.id}`) };
  const uit = { posten: { p1: c1.seq, p2: c2.seq }, teams: [] };
  for (const t of teams) {
    const r = res.teams.find((x) => x.id === t.team.id);
    const perPost = [c1, c2].map((cp) => {
      const log = overz[cp.id].logboek.filter((b) => b.teamId === t.team.id).reverse();
      const aan = log.filter((b) => b.soort === 'aan');
      const paren = aan.map((a) => ({ reden: a.reden, aan: a.at, af: log.find((b) => b.soort === 'af' && b.at >= a.at && b.id > a.id) ?? null }));
      const ww = t.waar.filter((x) => x.cpId === cp.id).at(-1);
      // grondwaarheid 2: het stuk "echt binnen de straal" dat de stilstand bevat (of het laatste)
      const bn = (t.binnen[cp.id] ?? []).filter((x) => !ww || (x.uit >= ww.in && x.in <= ww.uit));
      const bin = bn.length ? { in: bn[0].in, uit: bn.at(-1).uit } : null;
      const p = paren[0], s = (x) => (x == null ? null : Math.round(x / 1000));
      return { post: cp.seq, aanmeldingen: aan.length, reden: paren.map((x) => `${x.reden}→${x.af?.reden ?? 'open'}`).join(','),
        duren: paren.map((x) => (x.af ? s(x.af.at - x.aan) : null)),
        duurS: p?.af ? s(p.af.at - p.aan) : null, staanS: ww ? s(ww.uit - ww.in) : null, binnenS: bin ? s(bin.uit - bin.in) : null,
        startVsStaan: p && ww ? s(p.aan - ww.in) : null, eindVsStaan: p?.af && ww ? s(p.af.at - ww.uit) : null,
        startVsBinnen: p && bin ? s(p.aan - bin.in) : null, eindVsBinnen: p?.af && bin ? s(p.af.at - bin.uit) : null,
        // hoe lang na het echte vertrek de server het einde (weglopen) bevestigde: bevestigdOp van het live 'uit'-bericht
        bevestigdNaVertrekS: (() => { const u = (live.uit ?? []).find((x) => x.teamId === t.team.id && x.checkpointId === cp.id && x.reden === 'weg');
          return u && ww ? s(u.bevestigdOp - ww.uit) : null; })() };
    });
    const al = res.alerts.filter((a) => a.teamId === t.team.id);
    const perKind = {};
    for (const a of al) { const k = a.kind === 'post_verplicht' ? `${a.kind}@cp${sc.posten.find((c) => c.id === a.refAt)?.seq ?? a.refAt}` : a.kind; perKind[k] = (perKind[k] ?? 0) + 1; }
    uit.teams.push({ team: naam(t), klasse: t.b.klasse ?? 'jitter', klok: r.clock.status, postPauzeS: Math.round((r.postPauzeMs ?? 0) / 1000),
      statussen: telStat(r), voorTerug: t.voorTerug ? telStat(t.voorTerug) : undefined, perPost, meldingen: perKind,
      live: { postPauze: live.postPauze[t.team.id] ?? {}, alert: live.alert[t.team.id] ?? {} }, acties: t.actieLog, nietGedaan: t.acties.map((a) => a.wat) });
  }
  for (const x of uit.teams) {
    console.log(`  ${x.team.padStart(2)} ${x.klasse.padEnd(6)} klok ${x.klok}; pauze bij posten ${x.postPauzeS} s; ${JSON.stringify(x.statussen)}${x.voorTerug ? ` (vóór terugkeer ${JSON.stringify(x.voorTerug)})` : ''}`);
    for (const p of x.perPost) console.log(`       post cp${p.post}: ${p.aanmeldingen}× aan [${p.reden}] duren ${JSON.stringify(p.duren)} s; staan ${p.staanS} s (start ${p.startVsStaan}, eind ${p.eindVsStaan}); binnen straal ${p.binnenS} s (start ${p.startVsBinnen}, eind ${p.eindVsBinnen}); weg bevestigd ${p.bevestigdNaVertrekS} s na vertrek`);
    console.log(`       meldingen ${JSON.stringify(x.meldingen)}; live ${JSON.stringify(x.live)}${x.nietGedaan.length ? `; NIET GEDAAN ${JSON.stringify(x.nietGedaan)}` : ''}`);
  }
  const csv = await api(o.url, 'GET', `/api/hikes/${setup.hikeId}/export.csv`, { token: setup.leidingToken });
  const regels = String(csv).trim().split(/\r?\n/);
  const kop = regels[0].replace(/^\uFEFF/, '').split(';'), iW = kop.indexOf('Wacht op post'), iP = kop.indexOf('Pauze bij posten');
  console.log(`  CSV: ${regels.length - 1} rijen; kolommen "Wacht op post" (${iW}) en "Pauze bij posten" (${iP})`);
  for (const rg of regels.slice(1)) { const v = rg.split(';'); console.log(`    team ${v[1]}: wacht ${v[iW]}, pauze ${v[iP]} min`); }
  if (o.uitvoer) writeFileSync(o.uitvoer, JSON.stringify(uit, null, 2));
}

main().catch((e) => { console.error(`[fout] ${e.message}`); process.exit(1); });
