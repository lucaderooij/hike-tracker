// Ronde 6 Taak 4: nagebootst postbezoek (deterministisch). Een patrouille loopt naar een post, staat er staanS seconden
// (kleine bewegingen, ± 3 m) en loopt verder; of loopt er zonder te stoppen langs op langsM meter. Een fix elke 3 s, ruis uit
// ruis.js (telefoonklasse T1–T5, omgevingssoort of soortOp(lat, lon) van een gebied). Grondwaarheid = het ware pad binnen straalM.
import { rng } from '../vergelijk-adaptief.js';
import { ruisVoor } from './ruis.js';

export const T0 = Date.UTC(2026, 5, 6, 8, 0, 0);
const M = 111_195;

/**
 * postBezoek({ post: {lat, lon}, straalM = 30, klasse, omgevingSoort, seed, staanS = 600, langsM = null, stopM = 0, gat = null,
 *   straatRichting }) → { fixes: [{lat, lon, accuracy, ts}], waar: { in, uit } (ms, ware tijden binnen straalM of null),
 *   vertrek (ms, eind van het staan) }
 * gat = [vanS, totS]: geen fixes in dat venster (seconden na het begin van het staan).
 */
export function postBezoek({ post, straalM = 30, klasse = 'T2', omgevingSoort = 'dorp', seed = 1, staanS = 600, langsM = null, stopM = 0,
  gat = null, straatRichting = null, aanloopM = 250 }) {
  const r = rng('post', klasse, String(seed), String(langsM), String(staanS), String(stopM));
  const v = r.range(1.1, 1.5);
  const th1 = 2 * Math.PI * r.u();
  const th2 = langsM != null ? th1 + Math.PI : th1 + Math.PI + r.range(-1.6, 1.6); // vertrek: ergens de andere kant op
  // stoppunt: stopM van het midden (richting willekeurig); langs: loodrecht op de looprichting op langsM
  const ths = 2 * Math.PI * r.u();
  const stop = langsM != null ? { x: langsM * Math.cos(th1 + Math.PI / 2), y: langsM * Math.sin(th1 + Math.PI / 2) }
    : { x: stopM * Math.cos(ths), y: stopM * Math.sin(ths) };
  const begin = { x: stop.x + aanloopM * Math.cos(th1), y: stop.y + aanloopM * Math.sin(th1) };
  const eind = { x: stop.x + aanloopM * Math.cos(th2), y: stop.y + aanloopM * Math.sin(th2) };
  const tA = aanloopM / v, staan = langsM != null ? 0 : staanS, tB = tA + staan, tE = tB + aanloopM / v;
  let wx = 0, wy = 0;
  const pos = (t) => {
    if (t <= tA) { const a = t / tA; return { x: begin.x + a * (stop.x - begin.x), y: begin.y + a * (stop.y - begin.y) }; }
    if (t <= tB) return { x: stop.x + wx, y: stop.y + wy };
    const a = (t - tB) / (tE - tB); return { x: stop.x + a * (eind.x - stop.x), y: stop.y + a * (eind.y - stop.y) };
  };
  const k = M * Math.cos((post.lat * Math.PI) / 180);
  const ll = (q) => ({ lat: post.lat + q.y / M, lon: post.lon + q.x / k });
  const n = ruisVoor({ omgevingSoort, telefoonKlasse: klasse, rng: rng('postruis', klasse, String(seed), String(langsM), String(staanS)), straatRichting });
  const fixes = []; let tIn = null, tUit = null;
  for (let t = 0; t <= tE; t += 1) {
    if (t > tA && t <= tB) { wx = Math.max(-3, Math.min(3, wx + 0.3 * r.gauss())); wy = Math.max(-3, Math.min(3, wy + 0.3 * r.gauss())); }
    const p = pos(t), binnen = Math.hypot(p.x, p.y) <= straalM;
    if (binnen && tIn == null) tIn = t; if (binnen) tUit = t;
    if (t % 3) continue;
    const g = ll(p), f = n.fout(g.lat, g.lon, t);
    if (gat && t >= tA + gat[0] && t < tA + gat[1]) continue;
    fixes.push({ lat: g.lat + f.dLat, lon: g.lon + f.dLon, accuracy: n.gemeld(f), ts: T0 + t * 1000 });
  }
  return { fixes, waar: { in: tIn == null ? null : T0 + tIn * 1000, uit: tUit == null ? null : T0 + tUit * 1000 },
    vertrek: T0 + Math.round(tB * 1000), aankomst: T0 + Math.round(tA * 1000) };
}

/** Speel fixes af door een aanwezigheid → lijst gebeurtenissen. */
export function speel(aanw, fixes) {
  const uit = [];
  for (const f of fixes) { const e = aanw.stap(f); if (e) uit.push(e); }
  return uit;
}
