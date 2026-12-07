// Ronde 5 Taak 4 (I8, P7): landgebruik uit OSM-tags, en vlakken opzoeken in de tabel `vlak` van osm.db.
// Eén bron voor de soortbepaling: server-import én scripts/simulatie/maak-fixtures.js gebruiken soortVan hieruit.

/** Soort vlak uit OSM-tags (null = niet nodig). Gebouwen alleen met building:levels of height. Exact zoals in ronde 4. */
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

/** Soorten die in osm.db komen (weiland niet: de risicoscore gebruikt het niet). */
export const VLAK_SOORTEN = new Set(['bos', 'heide', 'water', 'bebouwing', 'hoogbouw']);
/** soortVan, maar alleen voor de soorten van osm.db. */
export const vlakSoortVan = (t) => { const s = soortVan(t); return s && VLAK_SOORTEN.has(s) ? s : null; };

/** Wegstukken (knoop-id-lijsten) samenvoegen tot gesloten ringen; open uiteinden worden gesloten. */
export function voegSamen(delen) {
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

// ---------- opzoeken in osm.db ----------
// De index op (minlat, minlon) zoekt een begrensd bereik: minlat tussen zuid − GROOT_LAT en noord. Vlakken die hoger zijn dan
// GROOT_LAT (± 1,1 km; in heel Nederland ± 5 900 stuks, ± 0,4 s inlezen bij de eerste opzoeking) staan als bboxen in het geheugen en worden apart per id opgehaald.
export const GROOT_LAT = 0.01;
const cache = new WeakMap(); // db → { stmt, groot, perId } | null
function vlakInfo(db) {
  if (cache.has(db)) return cache.get(db);
  let info = null;
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'vlak'").get()) {
    info = {
      stmt: db.prepare(`SELECT id, soort, ring FROM vlak WHERE minlat BETWEEN ? AND ? AND maxlat >= ? AND minlon <= ? AND maxlon >= ?
        AND maxlat - minlat <= ${GROOT_LAT}`),
      groot: db.prepare(`SELECT id, minlat, minlon, maxlat, maxlon FROM vlak WHERE maxlat - minlat > ${GROOT_LAT}`).all(),
      perId: db.prepare('SELECT id, soort, ring FROM vlak WHERE id = ?'),
    };
  }
  cache.set(db, info);
  return info;
}

/** Bevat deze osm.db (DatabaseSync) de tabel `vlak`? */
export const heeftVlakken = (db) => vlakInfo(db) !== null;

/** Vlakken waarvan de bbox binnen straalM van (lat, lon) komt → [{ soort, ring: [[lat, lon], …] }]; zonder `vlak` → []. */
export function vlakkenRond(db, lat, lon, straalM) {
  const info = vlakInfo(db);
  if (!info) return [];
  const dLat = straalM / 111_320, dLon = straalM / (111_320 * Math.cos((lat * Math.PI) / 180));
  const s = lat - dLat, n = lat + dLat, w = lon - dLon, e = lon + dLon;
  const rijen = info.stmt.all(s - GROOT_LAT - 1e-6, n, s, e, w);
  for (const g of info.groot) if (g.minlat <= n && g.maxlat >= s && g.minlon <= e && g.maxlon >= w) rijen.push(info.perId.get(g.id));
  return rijen.sort((a, b) => a.id - b.id).map((r) => ({ soort: r.soort, ring: JSON.parse(r.ring) }));
}

// ---------- vereenvoudiging voor osm.db (grens uit Task 4: osm.db mag hoogstens 600 MB groeien) ----------
export const MIN_OPP_M2 = 200; // kleinere vlakken vallen weg, behalve hoogbouw
export const RING_EPS_M = 2; // Douglas–Peucker-tolerantie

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

/**
 * Gesloten ring [[lat, lon], …] → vereenvoudigde gesloten ring, of null als het vlak wegvalt
 * (oppervlak < MIN_OPP_M2 behalve hoogbouw, of minder dan 3 hoekpunten over).
 */
export function vereenvoudigVlak(soort, ring) {
  const open = ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1] ? ring.slice(0, -1) : ring;
  if (open.length < 3) return null;
  const [la0, lo0] = open[0], kx = 111_320 * Math.cos((la0 * Math.PI) / 180);
  const xy = open.map(([la, lo], i) => ({ x: (lo - lo0) * kx, y: (la - la0) * 111_320, i }));
  const opp = Math.abs(xy.reduce((s, p, i) => { const q = xy[(i + 1) % xy.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2);
  if (opp < MIN_OPP_M2 && soort !== 'hoogbouw') return null;
  const kort = soort === 'hoogbouw' ? xy : dp(xy, RING_EPS_M);
  if (kort.length < 3) return null;
  const uit = kort.map((p) => open[p.i]);
  uit.push(uit[0]);
  return uit;
}
