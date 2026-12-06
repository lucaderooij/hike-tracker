#!/usr/bin/env node
// Ronde 4 Taak 3 (M7): maakt één keer de fixtures van de simulatiebank (test/fixtures/omgevingen/<naam>.json).
//   node scripts/simulatie/maak-fixtures.js --osmdb <kopie van osm.db> --pbf <map met <provincie>-latest.osm.pbf> [--alleen naam,naam]
// - Wegen: uit een KOPIE van de offline kaartdata (openOsmDb, bbox-opvraag, Overpass-vorm zoals buildGraph/walkGraph gebruiken).
// - Vlakken (bos, heide, weiland, water, bebouwing, hoogbouw): uit de Geofabrik-bestanden, gelezen met server/geo/pbf.js.
// - Rondroute: per gebied via zoekRondroute (routes.js). De demoroute van Abcoude (7,2 km, ruim 100 kruispunten) past niet in
//   4–6 km / 15–25 checkpoints; met --demoroute gebruikt Abcoude die toch (alleen voor vergelijking, niet voor de bank).
// - Coördinaten op 6 decimalen, alleen de nodige tags, vlakken geknipt op het vak en vereenvoudigd (Douglas-Peucker 2 m).
// Schrijft ook leestijden per provincie naar stdout (voor VALIDATION en onderzoek O6.1). Downloads en osm.db blijven buiten git.
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { openOsmDb } from '../../server/services/osmLocal.js';
import { blobs, readBlob, parseBlock, eachInGroup, parseWay, parseRel, tagsOf, eachNode } from '../../server/geo/pbf.js';
import { parseGpx } from '../../server/geo/gpx.js';
import { OMGEVINGEN, bboxVan, FIXTURE_DIR, ROOT, HALF_M } from './omgevingen.js';
import { zoekRondroute } from './routes.js';
import { projector } from '../vergelijk-adaptief.js';

const WEG_TAGS = new Set(['highway', 'access', 'foot', 'service', 'bridge', 'tunnel', 'layer', 'junction', 'area', 'indoor', 'private',
  'footway', 'cycleway', 'path', 'crossing', 'sidewalk', 'landuse', 'leisure', 'amenity', 'barrier', 'hollow_way', 'historic']);
const r6 = (x) => Math.round(x * 1e6) / 1e6;

/** Soort vlak uit OSM-tags (null = niet nodig). Gebouwen alleen met building:levels of height. */
export function soortVan(t) {
  if (t.building !== undefined && t.building !== 'no') {
    const lv = parseFloat(t['building:levels']), h = parseFloat(t.height);
    if (Number.isNaN(lv) && Number.isNaN(h)) return null;
    return (lv >= 6 || h >= 20) ? 'hoogbouw' : 'bebouwing';
  }
  if (t.landuse === 'forest' || t.natural === 'wood') return 'bos';
  if (t.natural === 'heath' || t.landuse === 'heath' || t.natural === 'sand' || t.natural === 'scrub') return 'heide';
  if (['meadow', 'grass', 'farmland', 'orchard'].includes(t.landuse) || t.natural === 'grassland' || t.leisure === 'park') return 'weiland';
  if (t.natural === 'water' || ['reservoir', 'basin'].includes(t.landuse) || t.waterway === 'riverbank') return 'water';
  if (['residential', 'commercial', 'retail', 'industrial'].includes(t.landuse) || t.amenity === 'parking') return 'bebouwing';
  return null;
}

// ---------- wegen ----------
function wegenVoor(osm, bbox) {
  const j = osm.query(bbox);
  const pt = (g) => ({ lat: r6(g.lat), lon: r6(g.lon) });
  const slank = (t) => Object.fromEntries(Object.entries(t ?? {}).filter(([k]) => WEG_TAGS.has(k)));
  return { version: 0.6, generator: j.generator, osm3s: j.osm3s, elements: j.elements.map((el) => el.type === 'way'
    ? { type: 'way', id: el.id, nodes: el.nodes, geometry: el.geometry.map(pt), tags: slank(el.tags) }
    : { type: 'relation', id: el.id, tags: slank(el.tags), members: el.members.map((m) => (m.geometry ? { ...m, geometry: m.geometry.map(pt) } : m)) }) };
}

// ---------- vlakken uit de PBF ----------
/** Leest een provinciebestand één keer voor alle gebieden erin. → { [naam]: [{soort, ring}] } plus meting. */
export function vlakkenUitPbf(file, gebieden) {
  const zones = gebieden.map((g) => ({ g, b: bboxVan(g.midden, (g.half ?? HALF_M) + 400), clip: bboxVan(g.midden, g.half) }));
  const inZone = (la, lo) => zones.some(({ b }) => la >= b.south && la <= b.north && lo >= b.west && lo <= b.east);
  const knopen = new Map(); const wegen = new Map(); const rels = [];
  const meting = { bestand: file.split(/[\\/]/).pop(), mb: Math.round(statSync(file).size / 1048576), passes: [] };
  const fase = (naam, fn) => { const t = performance.now(); fn(); meting.passes.push({ naam, s: Math.round((performance.now() - t) / 100) / 10 }); };
  const wayBlobs = [], nodeBlobs = [];
  fase('knopen + wegen + relaties', () => {
    for (const bl of blobs(file)) {
      if (bl.type !== 'OSMData') continue;
      const blk = parseBlock(readBlob(bl));
      let n = false, w = false;
      eachInGroup(blk, (f, a, b) => {
        if (f === 1 || f === 2) { n = true; eachNode(blk, f, a, b, (id, la, lo) => { if (inZone(la / 1e7, lo / 1e7)) knopen.set(id, [la / 1e7, lo / 1e7]); }); }
        else if (f === 3) {
          w = true;
          const wy = parseWay(blk, a, b); const t = tagsOf(blk, wy.keys, wy.vals); const soort = soortVan(t);
          if (soort && wy.refs.some((r) => knopen.has(r))) wegen.set(wy.id, { soort, refs: wy.refs });
        } else if (f === 4) {
          const r = parseRel(blk, a, b); const t = tagsOf(blk, r.keys, r.vals);
          if (t.type !== 'multipolygon') return; const soort = soortVan(t); if (!soort) return;
          const leden = r.mem.filter((_, i) => r.types[i] === 1 && blk.str(r.roles[i]) !== 'inner');
          if (leden.length) rels.push({ id: r.id, soort, leden });
        }
      });
      if (n) nodeBlobs.push(bl.offset); if (w) wayBlobs.push(bl.offset);
    }
  });
  // lidwegen van relaties
  const nodigLid = new Set(rels.flatMap((r) => r.leden));
  const lidRefs = new Map();
  fase('lidwegen', () => {
    for (const bl of blobs(file)) {
      if (bl.type !== 'OSMData' || !wayBlobs.includes(bl.offset)) continue;
      const blk = parseBlock(readBlob(bl));
      eachInGroup(blk, (f, a, b) => { if (f !== 3) return; const wy = parseWay(blk, a, b); if (nodigLid.has(wy.id)) lidRefs.set(wy.id, wy.refs); });
    }
  });
  const relsHier = rels.filter((r) => r.leden.some((id) => lidRefs.get(id)?.some((x) => knopen.has(x))));
  // ontbrekende knopen (vlakken die het vak raken maar ver doorlopen)
  const mist = new Set();
  for (const w of wegen.values()) for (const r of w.refs) if (!knopen.has(r)) mist.add(r);
  for (const r of relsHier) for (const id of r.leden) for (const x of lidRefs.get(id) ?? []) if (!knopen.has(x)) mist.add(x);
  fase('ontbrekende knopen', () => {
    if (!mist.size) return;
    for (const bl of blobs(file)) {
      if (bl.type !== 'OSMData' || !nodeBlobs.includes(bl.offset)) continue;
      const blk = parseBlock(readBlob(bl));
      eachInGroup(blk, (f, a, b) => { if (f === 1 || f === 2) eachNode(blk, f, a, b, (id, la, lo) => { if (mist.has(id)) knopen.set(id, [la / 1e7, lo / 1e7]); }); });
    }
  });
  const ringen = [];
  for (const w of wegen.values()) if (w.refs.length >= 4 && w.refs[0] === w.refs.at(-1)) ringen.push({ soort: w.soort, pts: w.refs.map((r) => knopen.get(r)).filter(Boolean) });
  for (const r of relsHier) for (const ring of voegSamen(r.leden.map((id) => lidRefs.get(id)).filter(Boolean))) ringen.push({ soort: r.soort, pts: ring.map((x) => knopen.get(x)).filter(Boolean) });
  meting.vlakkenRuw = ringen.length;
  const uit = {};
  for (const { g, clip } of zones) {
    const P = projector(g.midden);
    const lijst = [];
    for (const { soort, pts } of ringen) {
      const k = knip(pts, clip); if (k.length < 3) continue;
      const xy = k.map(([la, lo]) => P.xy({ lat: la, lon: lo }));
      const opp = Math.abs(xy.reduce((s, p, i) => { const q = xy[(i + 1) % xy.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2);
      if (opp < 50) continue;
      const vereenvoudigd = dp(xy, 2).map((q) => { const l = P.ll(q); return [r6(l.lat), r6(l.lon)]; });
      if (vereenvoudigd.length >= 3) lijst.push({ soort, ring: vereenvoudigd, opp: Math.round(opp) });
    }
    // grote vlakken eerst; kleinere (bijv. een open plek in een bos) liggen er daarna "bovenop"
    lijst.sort((a, b) => b.opp - a.opp || a.soort.localeCompare(b.soort) || a.ring[0][0] - b.ring[0][0] || a.ring[0][1] - b.ring[0][1]);
    uit[g.naam] = lijst.map(({ soort, ring }) => ({ soort, ring }));
  }
  return { uit, meting };
}

/** Wegstukken (knoop-id-lijsten) samenvoegen tot gesloten ringen; open uiteinden worden gesloten. */
function voegSamen(delen) {
  const rest = delen.map((d) => [...d]); const ringen = [];
  while (rest.length) {
    let cur = rest.shift();
    for (let gewijzigd = true; gewijzigd && cur[0] !== cur.at(-1);) {
      gewijzigd = false;
      for (let i = 0; i < rest.length; i++) {
        const d = rest[i];
        if (d[0] === cur.at(-1)) cur = cur.concat(d.slice(1));
        else if (d.at(-1) === cur.at(-1)) cur = cur.concat([...d].reverse().slice(1));
        else if (d.at(-1) === cur[0]) cur = d.concat(cur.slice(1));
        else if (d[0] === cur[0]) cur = [...d].reverse().concat(cur.slice(1));
        else continue;
        rest.splice(i, 1); gewijzigd = true; break;
      }
    }
    if (cur.length >= 3) ringen.push(cur);
  }
  return ringen;
}

/** Sutherland–Hodgman: ring knippen op een rechthoek. */
function knip(pts, { south, west, north, east }) {
  let ring = pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1] ? pts.slice(0, -1) : pts;
  const randen = [[(p) => p[0] >= south, (a, b) => tussen(a, b, 0, south)], [(p) => p[0] <= north, (a, b) => tussen(a, b, 0, north)],
    [(p) => p[1] >= west, (a, b) => tussen(a, b, 1, west)], [(p) => p[1] <= east, (a, b) => tussen(a, b, 1, east)]];
  for (const [binnen, snij] of randen) {
    const uit = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if (binnen(b)) { if (!binnen(a)) uit.push(snij(a, b)); uit.push(b); } else if (binnen(a)) uit.push(snij(a, b));
    }
    ring = uit; if (!ring.length) break;
  }
  return ring;
}
const tussen = (a, b, k, v) => { const f = (v - a[k]) / (b[k] - a[k]); return k === 0 ? [v, a[1] + f * (b[1] - a[1])] : [a[0] + f * (b[0] - a[0]), v]; };

/** Douglas–Peucker op een (open) lijst XY-punten. */
function dp(pts, eps) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [i, j] = st.pop(); let md = 0, mk = -1;
    const a = pts[i], b = pts[j], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
    for (let k = i + 1; k < j; k++) { const d = Math.abs(dy * (pts[k].x - a.x) - dx * (pts[k].y - a.y)) / L; if (d > md) { md = d; mk = k; } }
    if (md > eps && mk > 0) { keep[mk] = 1; st.push([i, mk], [mk, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}

// ---------- hoofdprogramma ----------
function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; }
async function main() {
  const osmdb = arg('osmdb'), pbfDir = arg('pbf');
  if (!osmdb || !pbfDir) throw new Error('gebruik: --osmdb <kopie osm.db> --pbf <map met .osm.pbf>');
  const alleen = arg('alleen')?.split(',');
  const doel = OMGEVINGEN.filter((o) => !alleen || alleen.includes(o.naam));
  mkdirSync(FIXTURE_DIR, { recursive: true });
  const osm = openOsmDb(osmdb);
  const vlakken = {}; const metingen = [];
  for (const prov of [...new Set(doel.map((o) => o.provincie))]) {
    const { uit, meting } = vlakkenUitPbf(join(pbfDir, `${prov}-latest.osm.pbf`), doel.filter((o) => o.provincie === prov));
    Object.assign(vlakken, uit); metingen.push(meting);
    console.log(`PBF ${meting.bestand}: ${meting.mb} MB; ${meting.passes.map((p) => `${p.naam} ${p.s} s`).join(', ')}; ${meting.vlakkenRuw} vlakken in de zones`);
  }
  for (const o of doel) {
    const bbox = bboxVan(o.midden);
    const wegen = wegenVoor(osm, bbox);
    let route, info;
    if (o.naam === 'abcoude' && process.argv.includes('--demoroute')) {
      route = parseGpx(readFileSync(join(ROOT, 'test/fixtures/demo-route.gpx'), 'utf8')).points.map((p) => [r6(p.lat), r6(p.lon)]);
      info = 'demoroute (test/fixtures/demo-route.gpx)';
    } else {
      const b = zoekRondroute(wegen, o.midden, bbox);
      route = b.route.map((p) => [r6(p.lat), r6(p.lon)]);
      info = `zoekRondroute: k ${b.k}, r ${b.r} m, θ ${b.th}°, ${Math.round(b.lengteM)} m, ${b.checkpoints} checkpoints, ${Math.round(b.dubbel * 100)} % dubbel`;
    }
    const fx = { naam: o.naam, bron: { wegen: `© OpenStreetMap-bijdragers (ODbL), via osm.db van ${osm.meta.replicationTimestamp ? new Date(osm.meta.replicationTimestamp * 1000).toISOString().slice(0, 10) : '?'}`,
      vlakken: `© OpenStreetMap-bijdragers (ODbL), Geofabrik ${o.provincie}-latest.osm.pbf`, route: info }, bbox, wegen, vlakken: vlakken[o.naam] ?? [], route };
    const tekst = JSON.stringify(fx);
    writeFileSync(join(FIXTURE_DIR, `${o.naam}.json`), tekst);
    const tel = {}; for (const v of fx.vlakken) tel[v.soort] = (tel[v.soort] ?? 0) + 1;
    console.log(`${o.naam}: ${(tekst.length / 1048576).toFixed(2)} MB, ${wegen.elements.length} wegen, vlakken ${JSON.stringify(tel)}, route ${info}`);
  }
  osm.close();
}
if (process.argv[1]?.endsWith('maak-fixtures.js')) main().catch((e) => { console.error(e); process.exitCode = 1; });
