// Ronde 5 Taak 10 (I14, P14): de gat-regel voor afstrepen over het wegennet (HMM, prototype hmm-afstrepen.js, ongewijzigd).
// Een checkpoint mag niet afgestreept worden op een stuk dat de HMM overbrugt over een GPS-gat > HMM.GAP_MS (tussenknopen of kortste
// pad tussen twee stappen die meer dan GAP_MS uit elkaar liggen), en niet op een stuk vóór de eerste fix (pad 6: telefoon pas later aan).
// Zo'n stap streept alleen af op zijn eigen gematchte punt. Bedoeld om in Taak 11 over te nemen in server/logic/wegennet.js.
import { shortestPath } from '../../server/geo/shortestPath.js';
import { puntTotStuk } from './parallelCheck.js';
import { HMM } from './hmm-afstrepen.js';

/** Pure functie: stappen (uit viterbi/beslis) → kopieën met `gat` (true = het stuk naar deze stap telt niet voor afstrepen). */
export function gatRegel(stappen, P = HMM) {
  return stappen.map((s, k) => ({ ...s, gat: k === 0 || s.ts - stappen[k - 1].ts > P.GAP_MS }));
}

const kandPt = (G, c) => { const A = G.xy[c.a], B = G.xy[c.b]; return { x: A.x + c.t * (B.x - A.x), y: A.y + c.t * (B.y - A.y) }; };
const kandLL = (G, c) => { const A = G.graph.nodes[c.a], B = G.graph.nodes[c.b]; return { lat: A[0] + c.t * (B[0] - A[0]), lon: A[1] + c.t * (B[1] - A[1]) }; };
function afstreepPunt(G, q, rsIdx, gang) {
  if (!gang || rsIdx < 0) return q;
  const s = G.rs[rsIdx], bx = s.b.x - s.a.x, by = s.b.y - s.a.y, L2 = bx * bx + by * by;
  const t = L2 ? Math.max(0, Math.min(1, ((q.x - s.a.x) * bx + (q.y - s.a.y) * by) / L2)) : 0;
  return { x: s.a.x + t * bx, y: s.a.y + t * by };
}

/**
 * Gelijk aan strepen() uit hmm-afstrepen.js, behalve: bij een stap met `gat` wordt het stuk ervoor (tussenknopen, kortste pad of
 * rechte lijn vanaf het vorige punt) niet gebruikt; alleen het eigen punt telt. Zonder `gat` op de stappen: exact strepen().
 */
export function strepenGat(G, stappen, besl, cps, { gang = false, P = HMM } = {}) {
  const groepen = [];
  for (const c of [...cps].sort((a, b) => a.seq - b.seq)) {
    const q = G.toXY(c.lat, c.lon);
    const g = groepen.find((x) => Math.hypot(x.q.x - q.x, x.q.y - q.y) <= 1);
    if (g) g.seqs.push(c.seq); else groepen.push({ q, seqs: [c.seq], binnen: false });
  }
  const hits = [];
  let vorig = null, vorigKeten = -1;
  const lijnstuk = (a, b, at) => {
    for (const g of groepen) {
      const { d } = puntTotStuk(g.q, a, b);
      if (d <= P.R_M && !g.binnen && g.seqs.length) { g.binnen = true; hits.push({ seq: g.seqs.shift(), at }); }
      else if (g.binnen && Math.hypot(b.x - g.q.x, b.y - g.q.y) > P.UIT_M) g.binnen = false;
    }
  };
  for (let k = 0; k < stappen.length; k++) {
    const s = besl.st[k]; if (s === undefined) continue;
    const S = stappen[k], at = besl.at[k];
    if (s === S.cands.length) { vorig = null; vorigKeten = S.keten; continue; }
    const c = S.cands[s], pt = afstreepPunt(G, kandPt(G, c), G.gangRS[c.e], gang);
    const v = S.gat ? null : vorig; // gat-regel: geen stuk vóór deze stap
    const lijn = [];
    if (v && vorigKeten === S.keten && S.back[s] >= 0 && S.legs[s]) {
      for (const u of S.legs[s]) lijn.push(afstreepPunt(G, G.xy[u], G.nodeRS[u], gang));
    } else if (v && vorigKeten !== S.keten && v.ll) {
      const sp = shortestPath(G.graph, v.ll, kandLL(G, c));
      const gc = Math.hypot(pt.x - v.x, pt.y - v.y);
      if (sp && sp.distanceM <= 2 * gc + 200) for (const [la, lo] of sp.path) lijn.push(G.toXY(la, lo));
    }
    lijn.push(pt);
    let a = v ?? pt;
    for (const b of v ? lijn : [pt]) { lijnstuk(a, b, at); a = b; }
    vorig = { ...pt, ll: kandLL(G, c) }; vorigKeten = S.keten;
  }
  return hits;
}
