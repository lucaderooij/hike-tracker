#!/usr/bin/env node
// Ronde 4 Taak 6 (H6, O6.2): prototype van een risicoscore per checkpoint (bos, open, hoogbouw, eigen gemeten fout).
// Puur rekenwerk op vlakken in de vorm van de simulatiebank-fixtures: [{ soort, ring: [[lat, lon], …] }],
// soort ∈ bos | heide | weiland | water | bebouwing | hoogbouw (zie soortVan in scripts/simulatie/maak-fixtures.js).
// De app (server/, public/) verandert niet. De vooraf gekozen drempels staan in docs/DECISIONS.md (ronde 4 taak 6).
//
//   node scripts/onderzoek/risicoscore.js gebieden [--json uit.json]           score per checkpoint van de 7 gebieden
//   node scripts/onderzoek/risicoscore.js speeltuin --pbf <map> [--json …]      Speeltuin-route (landgebruik uit de Utrecht-pbf)
//   node scripts/onderzoek/risicoscore.js bank [--seeds 20] [--json …]          echte fout van gesimuleerde fixes bij hoog/laag risico
//   node scripts/onderzoek/risicoscore.js echt --prod <kopie db> --pbf <map>    gemelde en gemeten fout per risicoklasse (alleen totalen)
//   node scripts/onderzoek/risicoscore.js analyse --bankjson <run.json>         meetlat en gemist/vals per risicoklasse uit een volle bankrun
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { OMGEVINGEN, laadOmgeving, ROOT } from '../simulatie/omgevingen.js';

/** Vooraf gekozen (DECISIONS ronde 4 taak 6), niet achteraf aangepast. */
export const DREMPELS = {
  straalBosM: 25, straalGebouwM: 50,
  bosHoog: 0.5, bosMidden: 0.2,   // aandeel bos binnen 25 m
  hoogbouwM: 50,                   // hoogbouw (≥ 6 lagen of ≥ 20 m) binnen 50 m → hoog
  bebouwingMidden: 0.5,            // aandeel bebouwing (gebouwen met hoogte/lagen, woonwijk) binnen 50 m → midden
  gemetenHoogBand: 3, gemetenMiddenBand: 2, // eigen kaart: mediaan "gemeten" in band 20–50 m (3) → hoog, 10–20 m (2) → midden
};
export const STAP_M = 2.5; // rasterstap voor de aandelen
const LANDSCHAP = new Set(['bos', 'heide', 'weiland', 'water', 'bebouwing']);

const proj = (o) => { const kx = 111195 * Math.cos((o.lat * Math.PI) / 180); return (lat, lon) => ({ x: (lon - o.lon) * kx, y: (lat - o.lat) * 111195 }); };

/** Punt in ring (even-oneven), ring als [{x,y}]. */
export function inRing(p, ring) {
  let binnen = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) binnen = !binnen;
  }
  return binnen;
}
/** Afstand (m) van p tot een vlak: 0 als p erin ligt. */
export function afstandTotRing(p, ring) {
  if (inRing(p, ring)) return 0;
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i], ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2)) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - t * ex, p.y - a.y - t * ey));
  }
  return best;
}

/**
 * Kenmerken rond een punt. vlakken in fixturevolgorde (groot → klein; een later vlak ligt bovenop).
 * → { bos25: aandeel bos binnen 25 m, bebouwing50: aandeel bebouwing binnen 50 m, hoogbouwM: afstand tot hoogbouw (Infinity = geen) }
 */
export function kenmerken(punt, vlakken, d = DREMPELS) {
  const P = proj(punt); const R = Math.max(d.straalBosM, d.straalGebouwM);
  const dichtbij = [];
  for (const v of vlakken) {
    const ring = v.ring.map(([la, lo]) => P(la, lo));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of ring) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    if (x0 > R || x1 < -R || y0 > R || y1 < -R) continue;
    dichtbij.push({ soort: v.soort, ring, x0, x1, y0, y1 });
  }
  const bovenste = (x, y) => { // soort van het bovenste landschapsvlak op (x, y)
    for (let i = dichtbij.length - 1; i >= 0; i--) {
      const v = dichtbij[i];
      if (!LANDSCHAP.has(v.soort) || x < v.x0 || x > v.x1 || y < v.y0 || y > v.y1) continue;
      if (inRing({ x, y }, v.ring)) return v.soort;
    }
    return null;
  };
  let nB = 0, bos = 0, nG = 0, beb = 0;
  for (let y = -R; y <= R; y += STAP_M) for (let x = -R; x <= R; x += STAP_M) {
    const r = Math.hypot(x, y); if (r > R) continue;
    const s = bovenste(x, y);
    if (r <= d.straalBosM) { nB++; if (s === 'bos') bos++; }
    if (r <= d.straalGebouwM) { nG++; if (s === 'bebouwing') beb++; }
  }
  let hoogbouwM = Infinity;
  for (const v of dichtbij) if (v.soort === 'hoogbouw') hoogbouwM = Math.min(hoogbouwM, afstandTotRing({ x: 0, y: 0 }, v.ring));
  return { bos25: nB ? bos / nB : 0, bebouwing50: nG ? beb / nG : 0, hoogbouwM };
}

/**
 * Risicoklasse uit de kenmerken (+ optioneel de mediaanband "gemeten" van het vak op de eigen nauwkeurigheidskaart, 0–4, of null).
 * → { klasse: 'laag' | 'midden' | 'hoog', redenen: [tekst] }
 */
export function score({ bos25 = 0, bebouwing50 = 0, hoogbouwM = Infinity, gemetenBand = null } = {}, d = DREMPELS) {
  const hoog = [], midden = [];
  if (bos25 >= d.bosHoog) hoog.push('onder bomen'); else if (bos25 >= d.bosMidden) midden.push('bosrand');
  if (hoogbouwM <= d.hoogbouwM) hoog.push('hoogbouw');
  if (bebouwing50 >= d.bebouwingMidden) midden.push('bebouwing');
  if (gemetenBand != null && gemetenBand >= d.gemetenHoogBand) hoog.push('eigen kaart: slecht');
  else if (gemetenBand != null && gemetenBand >= d.gemetenMiddenBand) midden.push('eigen kaart: matig');
  return hoog.length ? { klasse: 'hoog', redenen: hoog } : midden.length ? { klasse: 'midden', redenen: midden } : { klasse: 'laag', redenen: [] };
}

/** Score per checkpoint van een gebied uit de simulatiebank. → [{ seq, lat, lon, klasse, redenen, ...kenmerken }] */
export function scoreGebied(naam) {
  const o = laadOmgeving(naam);
  return o.checkpoints.map((c) => { const k = kenmerken(c, o.vlakken); return { seq: c.seq, lat: c.lat, lon: c.lon, ...k, ...score(k) }; });
}

/** Sleutel van een checkpoint op 6 decimalen (zoals de fixtures). */
export const cpSleutel = (c) => `${Number(c.lat).toFixed(6)},${Number(c.lon).toFixed(6)}`;
let hoogCache = null;
/** Sleutels van alle hoog-risico-checkpoints in de 7 gebieden (voor de variant "risico" in de simulatiebank). */
export function hoogRisicoSleutels() {
  hoogCache ??= OMGEVINGEN.flatMap((o) => scoreGebied(o.naam).filter((c) => c.klasse === 'hoog').map(cpSleutel)).sort();
  return hoogCache;
}

// ---------- hoofdprogramma ----------
const tel = (lijst) => { const t = { laag: 0, midden: 0, hoog: 0 }; for (const c of lijst) t[c.klasse]++; return t; };
const mediaan = (xs) => { if (!xs.length) return null; const a = [...xs].sort((p, q) => p - q); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const kw = (xs, p) => { if (!xs.length) return null; const a = [...xs].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * (a.length - 1) + 0.5))]; };
function arg(n, dflt) { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : dflt; }

function gebieden() {
  const uit = {};
  for (const o of OMGEVINGEN) {
    const s = scoreGebied(o.naam);
    uit[o.naam] = { aantal: s.length, klassen: tel(s), redenen: s.flatMap((c) => c.redenen).reduce((t, r) => ({ ...t, [r]: (t[r] ?? 0) + 1 }), {}) };
  }
  return uit;
}

/** Landgebruik rond een lijst punten uit een provinciebestand (zelfde lezer en indeling als de fixtures). */
async function vlakkenRond(punten, pbf, naam) {
  const { vlakkenUitPbf } = await import('../simulatie/maak-fixtures.js');
  const la = punten.map((p) => p.lat), lo = punten.map((p) => p.lon);
  const midden = { lat: (Math.min(...la) + Math.max(...la)) / 2, lon: (Math.min(...lo) + Math.max(...lo)) / 2 };
  const half = Math.max((Math.max(...la) - Math.min(...la)) * 111195, (Math.max(...lo) - Math.min(...lo)) * 111195 * Math.cos((midden.lat * Math.PI) / 180)) / 2 + 200;
  const { uit, meting } = vlakkenUitPbf(pbf, [{ naam, midden, half }]);
  return { vlakken: uit[naam], meting };
}

async function speeltuin() {
  const k = JSON.parse(readFileSync(join(ROOT, 'routes/speeltuin-hike/kruispunten.json'), 'utf8'));
  const { vlakken, meting } = await vlakkenRond(k.route, join(arg('pbf'), 'utrecht-latest.osm.pbf'), 'speeltuin');
  const s = k.cps.map((c) => ({ ...kenmerken(c, vlakken), ...score(kenmerken(c, vlakken)) }));
  return { aantal: s.length, klassen: tel(s), redenen: s.flatMap((c) => c.redenen).reduce((t, r) => ({ ...t, [r]: (t[r] ?? 0) + 1 }), {}),
    vlakken: vlakken.length, leestijd: meting.passes };
}

/**
 * Echte fout van gesimuleerde fixes bij hoog- tegen laagrisico-checkpoints (O6.2). Fixes met de ware positie ≤ 30 m van een
 * checkpoint tellen voor dat checkpoint (dichtstbijzijnde). Per cluster gebied|pad|seed de som van de fouten en het aantal fixes;
 * verschil hoog − laag in gemiddelde fout met een cluster-bootstrap (2000 trekkingen, vaste seed).
 */
async function bank() {
  const { gebiedD, maakRun, KLASSEN_LIJST, PADEN_LIJST } = await import('../simulatie/run.js');
  const { rng } = await import('../vergelijk-adaptief.js');
  const nSeeds = Number(arg('seeds', 20));
  const clusters = []; const alle = { laag: [], midden: [], hoog: [] }; const perKlasse = {};
  for (const o of OMGEVINGEN) {
    const D = gebiedD(o.naam);
    const klasseVan = new Map(scoreGebied(o.naam).map((c) => [c.seq, c.klasse]));
    for (const pad of PADEN_LIJST) for (let seed = 1; seed <= nSeeds; seed++) {
      const run = maakRun(D, pad, seed);
      if (run.info.soort === 'geen') continue;
      const cl = { laag: [0, 0], midden: [0, 0], hoog: [0, 0] };
      // checkpoint per fixmoment (ware positie)
      const cpBij = run.tijden.map((x) => { const q = D.P.xy(x); let best = null, bd = 30;
        for (const c of D.cpsXY) { const dd = Math.hypot(c.x - q.x, c.y - q.y); if (dd <= bd) { bd = dd; best = c.seq; } } return best; });
      for (const kl of KLASSEN_LIJST) {
        const f = run.fixesVoor(kl);
        f.forEach((fx, i) => {
          if (cpBij[i] == null) return;
          const k = klasseVan.get(cpBij[i]);
          const e = Math.hypot((fx.lat - run.tijden[i].lat) * 111195, (fx.lon - run.tijden[i].lon) * 111195 * Math.cos((fx.lat * Math.PI) / 180));
          cl[k][0] += e; cl[k][1]++; alle[k].push(e);
          perKlasse[kl] ??= { laag: [], midden: [], hoog: [] }; perKlasse[kl][k].push(e);
        });
      }
      clusters.push(cl);
    }
  }
  const gem = (cs, k) => { const s = cs.reduce((t, c) => t + c[k][0], 0), n = cs.reduce((t, c) => t + c[k][1], 0); return n ? s / n : null; };
  const verschil = (cs) => gem(cs, 'hoog') - gem(cs, 'laag');
  const r = rng('bootstrap', 'risico'); const boots = [];
  for (let b = 0; b < 2000; b++) { const s = Array.from({ length: clusters.length }, () => clusters[Math.floor(r.u() * clusters.length)]); boots.push(verschil(s)); }
  const samen = (xs) => ({ n: xs.length, gemiddeld: xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null, mediaan: mediaan(xs), p95: kw(xs, 0.95) });
  return { clusters: clusters.length, perRisico: Object.fromEntries(Object.entries(alle).map(([k, xs]) => [k, samen(xs)])),
    verschilHoogMinLaag: { gemiddeld: verschil(clusters), lo: kw(boots, 0.025), hi: kw(boots, 0.975) },
    perTelefoon: Object.fromEntries(Object.entries(perKlasse).map(([kl, v]) => [kl, Object.fromEntries(Object.entries(v).map(([k, xs]) => [k, samen(xs)]))])) };
}

/** Echte hikes op een kopie van de productiedatabase: alleen opgetelde aantallen en medianen per risicoklasse. */
async function echt() {
  const { DatabaseSync } = await import('node:sqlite');
  const { createRepo } = await import('../../server/db/repo.js');
  const { matchTrack, PARAMS } = await import('../../server/geo/mapmatch.js');
  const { walkedDistanceM } = await import('../../server/logic/distance.js');
  const { klokVenster } = await import('../../server/services/nauwkeurigheidKaart.js');
  const { afstandTotPad } = await import('../../server/logic/nauwkeurigheidKaart.js');
  const { haversineM } = await import('../../server/geo/geo.js');
  const src = createRepo(new DatabaseSync(arg('prod'), { readOnly: true }));
  const pbf = arg('pbf');
  const uit = { hikes: 0, checkpoints: { laag: 0, midden: 0, hoog: 0 }, gemeld: { laag: [], midden: [], hoog: [] }, gemeten: { laag: [], midden: [], hoog: [] },
    // extra, niet vooraf gekozen (alleen beschrijvend): splitsing op 'enig bos binnen 25 m'
    bos: { ja: { cps: 0, gemeld: [], gemeten: [] }, nee: { cps: 0, gemeld: [], gemeten: [] } } };
  const hikes = arg('hikes', '1,2').split(',').map(Number);
  for (const id of hikes) {
    const hike = src.getHike(id); if (!hike) continue;
    const cps = src.listCheckpoints(id); if (!cps.length) continue;
    uit.hikes++;
    const prov = arg('provincie', 'utrecht');
    const { vlakken } = await vlakkenRond(hike.route?.length ? hike.route : cps, join(pbf, `${prov}-latest.osm.pbf`), `hike${id}`);
    const ks = cps.map((c) => kenmerken(c, vlakken));
    const kl = ks.map((k) => score(k).klasse), bs = ks.map((k) => (k.bos25 > 0 ? 'ja' : 'nee'));
    bs.forEach((b) => uit.bos[b].cps++);
    kl.forEach((k) => uit.checkpoints[k]++);
    const row = src.getHikeGraph(id); const graph = row ? JSON.parse(row.json) : null;
    const eind = hike.finishedAt ?? Date.now();
    for (const t of src.listTeams(id)) {
      const fixes = src.listFixes({ hikeId: id, teamId: t.id }); if (!fixes.length) continue;
      const v = klokVenster(src.listClockEvents(t.id), fixes, eind);
      let pad = null;
      if (graph) try {
        const m = matchTrack(graph, fixes, { maxAccuracyM: hike.settings?.maxAccuracyM, fromTs: v.van, toTs: v.tot });
        const opts = { maxAccuracyM: hike.settings?.maxAccuracyM, fromTs: v.van, toTs: v.tot };
        if (m?.stats.points && m.path.length >= 2 && m.stats.noCandidate / m.stats.points <= PARAMS.MAX_NO_CAND_FRAC
          && m.distanceM <= PARAMS.MAX_MATCH_RATIO * walkedDistanceM(fixes, opts)) pad = m.path;
      } catch { /* geen pad */ }
      const afst = pad ? afstandTotPad(pad) : null;
      for (const f of fixes) {
        if (f.ts < v.van || f.ts > v.tot || !Number.isFinite(f.accuracy)) continue;
        let bi = -1, bd = 30;
        cps.forEach((c, i) => { const dd = haversineM(f, c); if (dd <= bd) { bd = dd; bi = i; } });
        if (bi < 0) continue;
        uit.gemeld[kl[bi]].push(f.accuracy); uit.bos[bs[bi]].gemeld.push(f.accuracy);
        if (afst) { const d = afst(f); if (Number.isFinite(d)) { uit.gemeten[kl[bi]].push(d); uit.bos[bs[bi]].gemeten.push(d); } }
      }
    }
  }
  const samen = (xs) => ({ n: xs.length, mediaan: mediaan(xs), p90: kw(xs, 0.9), boven20: xs.length ? xs.filter((x) => x > 20).length / xs.length : null });
  return { hikes: uit.hikes, checkpoints: uit.checkpoints,
    bosBinnen25m: Object.fromEntries(Object.entries(uit.bos).map(([k, b]) => [k, { checkpoints: b.cps, gemeld: samen(b.gemeld), gemeten: samen(b.gemeten) }])),
    gemeld: Object.fromEntries(Object.entries(uit.gemeld).map(([k, xs]) => [k, samen(xs)])),
    gemeten: Object.fromEntries(Object.entries(uit.gemeten).map(([k, xs]) => [k, samen(xs)])) };
}

/**
 * Meetlat (M10) en gemist/vals per risicoklasse uit een volle bankrun (JSON van run.js --json). Klasse per checkpoint uit scoreGebied.
 * → { meetlat: { variant: { gemist, dGemist, vals, dVals, relatief, T1T2: {…}, msFix, criteria: [bool × 4] } }, perRisico: { klasse: { variant: … } } }
 */
async function analyse() {
  const { samenvat, telt, REFERENTIE: REF } = { ...(await import('../simulatie/run.js')), ...(await import('../simulatie/varianten.js')) };
  const data = JSON.parse(readFileSync(arg('bankjson'), 'utf8'));
  const rs = data.resultaten.filter(telt);
  const klasse = {}; for (const o of OMGEVINGEN) klasse[o.naam] = new Map(scoreGebied(o.naam).map((c) => [c.seq, c.klasse]));
  // per risicoklasse: cpSoort tijdelijk vervangen door de risicoklasse, zodat samenvat()/telCps() per klasse kunnen tellen
  const metKlasse = rs.map((r) => ({ ...r, cpSoort: r.cpSeq.map((q) => klasse[r.gebied].get(q)) }));
  const namen = Object.keys(rs[0].v);
  const kort = (s) => ({ gemist: s.gemist, dGemist: s.dGemist, vals: s.vals, dVals: s.dVals, msFix: s.msFix, start: s.start });
  const meetlat = {};
  for (const n of namen) {
    const tot = samenvat(rs.map((r) => ({ r })), n, REF), ref = samenvat(rs.map((r) => ({ r })), REF, REF);
    const goed = samenvat(rs.filter((r) => r.klasse === 'T1' || r.klasse === 'T2').map((r) => ({ r })), n, REF);
    const relatief = ref.gemist.p ? tot.gemist.p / ref.gemist.p - 1 : null;
    meetlat[n] = { ...kort(tot), relatief, T1T2: kort(goed),
      criteria: [relatief != null && relatief <= -0.25, tot.dVals.lo <= 0, goed.dGemist.p * 100 <= 0.5 && goed.dVals.p * 100 <= 0.5, tot.msFix <= 5] };
  }
  const perRisico = {};
  for (const k of ['laag', 'midden', 'hoog']) {
    perRisico[k] = {};
    for (const n of namen) perRisico[k][n] = kort(samenvat(metKlasse.filter((r) => r.cpSoort.includes(k)).map((r) => ({ r, soort: k })), n, REF));
  }
  return { bank: { commit: data.commit, cmd: data.cmd, sec: data.sec, runs: rs.length }, meetlat, perRisico };
}

async function main() {
  const cmd = process.argv[2];
  const t = performance.now();
  const res = cmd === 'gebieden' ? gebieden() : cmd === 'speeltuin' ? await speeltuin() : cmd === 'bank' ? await bank() : cmd === 'echt' ? await echt() : cmd === 'analyse' ? await analyse() : null;
  if (!res) throw new Error('gebruik: risicoscore.js gebieden | speeltuin --pbf <map> | bank [--seeds n] | echt --prod <db> --pbf <map> | analyse --bankjson <run.json>');
  const tekst = JSON.stringify({ cmd: process.argv.slice(2).join(' '), sec: Math.round((performance.now() - t) / 100) / 10, drempels: DREMPELS, res }, null, 1);
  if (arg('json')) writeFileSync(arg('json'), tekst); console.log(tekst);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main().catch((e) => { console.error(e); process.exitCode = 1; });
