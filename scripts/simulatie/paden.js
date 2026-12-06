// Ronde 4 Taak 3: de acht ware looppaden. Alles in lokale meters (projector rond het eerste routepunt).
// Het pad hangt alleen af van het gebied, het padnummer en de seed (nooit van de variant of de telefoonklasse).
import { lijn, afst } from '../vergelijk-adaptief.js';
import { dijkstra } from './routes.js';
import { Heap } from '../../server/geo/shortestPath.js';

export const PADEN = {
  1: 'route volgen',
  2: 'afsnijden over een echte andere weg',
  3: 'echte parallelle weg 15–60 m naast de route',
  4: 'verkeerd lopen bij een kruispunt (150–300 m) en terug',
  5: 'pauze van 3–8 min bij een checkpoint',
  6: 'telefoon pas aan na 15–40 % van de route',
  7: 'over de rijbaan in plaats van de stoep/het fietspad ernaast (of andersom)',
  8: 'dwars door een weiland, park of parkeerterrein',
};

/** Voorbereiding per gebied: welke randen op de route liggen, welke knopen op de route liggen (met booglengte). */
export function bereidVoor(G, R, cpsXY) {
  const opRoute = G.edges.map((e) => R.afstTot(G.xy[e.a]) <= 4 && R.afstTot(G.xy[e.b]) <= 4
    && R.afstTot({ x: (G.xy[e.a].x + G.xy[e.b].x) / 2, y: (G.xy[e.a].y + G.xy[e.b].y) / 2 }) <= 4);
  // routeknopen: graafknopen die (vrijwel) op een routepunt liggen, met de booglengte van dat punt
  const routeKnopen = [];
  for (let i = 0; i < R.pts.length; i++) {
    const p = R.pts[i]; let best = -1, bd = 1;
    for (let k = 0; k < G.xy.length; k++) { const d = Math.abs(G.xy[k].x - p.x) + Math.abs(G.xy[k].y - p.y); if (d < bd) { bd = d; best = k; } }
    if (best >= 0) routeKnopen.push({ k: best, s: R.cum[i] });
  }
  return { opRoute, routeKnopen, afsnijders: afsnijders(G, R, opRoute, routeKnopen, cpsXY), dwarsKand: dwarsKand(G, R),
    ketens3: ketens(G, R, opRoute, [15, 60], 80), ketens7: ketens(G, R, opRoute, [2.5, 12], 60, 11.5) };
}

/**
 * Afsnijders: per routeknoop a één Dijkstra over het wegennet zonder routeranden; elk paar (a, b) met b 200–2500 m verder langs de
 * route, een omweg ≤ 90 % van het routestuk en minstens één checkpoint ertussen dat > 30 m van de afsnijroute ligt (echt gemist).
 * Per a alleen de kortste geldige b (anders overheersen lange stukken). Vaste volgorde.
 */
function afsnijders(G, R, opRoute, routeKnopen, cpsXY) {
  const uit = []; const n = G.xy.length; const gezien = new Set();
  for (const a of routeKnopen) {
    if (gezien.has(a.k) || a.s < 0.05 * R.length) continue; gezien.add(a.k);
    const dist = new Float64Array(n).fill(Infinity), via = new Int32Array(n).fill(-1); const h = new Heap(); dist[a.k] = 0; h.push(0, a.k);
    while (h.size) {
      const [d, u] = h.pop(); if (d > dist[u] || d > 2500) continue;
      for (const { j, e } of G.adj[u]) { if (opRoute[e]) continue; const w = d + G.edges[e].len; if (w < dist[j]) { dist[j] = w; via[j] = e; h.push(w, j); } }
    }
    for (const b of routeKnopen) {
      const ds = b.s - a.s; if (ds < 200 || ds > 2500 || b.s > 0.95 * R.length || !(dist[b.k] <= 0.9 * ds)) continue;
      const knopen = [b.k]; for (let u = b.k; u !== a.k;) { const e = via[u]; u = G.edges[e].a === u ? G.edges[e].b : G.edges[e].a; knopen.push(u); }
      const pts = knopen.reverse().map((k) => G.xy[k]); const Lo = lijn(pts);
      if (!cpsXY.some((c) => c.routeDistanceM > a.s + 20 && c.routeDistanceM < b.s - 20 && Lo.afstTot(c) > 30)) continue;
      uit.push({ s0: a.s, s1: b.s, pts, lengte: Lo.length });
      break; // routeKnopen staan op booglengte: de eerste geldige b is de kortste
    }
  }
  return uit;
}
/**
 * Dwars door een vlak: rechte lijn tussen twee routepunten (s0 in stappen van 25 m, s1 − s0 = 120–600 m in stappen van 40 m),
 * korter dan 60 % van het routestuk, en ≥ 50 % van de lijn > 10 m van elke weg (echt buiten het wegennet).
 */
function dwarsKand(G, R) {
  const L = R.length, uit = [];
  const cel = 40, rooster = new Map(); // randen per cel van 40 m
  G.edges.forEach((E) => { const A = G.xy[E.a], B = G.xy[E.b];
    for (let i = Math.floor(Math.min(A.x, B.x) / cel) - 1; i <= Math.floor(Math.max(A.x, B.x) / cel) + 1; i++)
      for (let j = Math.floor(Math.min(A.y, B.y) / cel) - 1; j <= Math.floor(Math.max(A.y, B.y) / cel) + 1; j++) { const k = i + ',' + j; if (!rooster.has(k)) rooster.set(k, []); rooster.get(k).push(E); } });
  const dichtbij = (q) => (rooster.get(Math.floor(q.x / cel) + ',' + Math.floor(q.y / cel)) ?? []).some((E) => segAfstXY(q, G.xy[E.a], G.xy[E.b]) <= 10);
  for (let s0 = 0.08 * L; s0 < 0.85 * L; s0 += 25) for (let ds = 120; ds <= 600 && s0 + ds <= 0.95 * L; ds += 40) {
    const A = R.at(s0), B = R.at(s0 + ds), d = afst(A, B); if (d < 40 || d > 0.6 * ds) continue;
    let buiten = 0, n = 0;
    for (let f = 0.05; f < 0.96; f += 0.05) { n++; if (!dichtbij({ x: A.x + f * (B.x - A.x), y: A.y + f * (B.y - A.y) })) buiten++; }
    if (buiten / n >= 0.5) { uit.push({ s0, s1: s0 + ds, lengte: d, buiten: buiten / n }); }
  }
  return uit;
}

/** Booglengte van het dichtstbijzijnde routepunt en de richting van de route daar. */
function projectie(R, q) {
  let best = { d: Infinity, s: 0, dir: null };
  for (let i = 1; i < R.pts.length; i++) {
    const a = R.pts[i - 1], b = R.pts[i], bx = b.x - a.x, by = b.y - a.y, L2 = bx * bx + by * by;
    const t = L2 ? Math.max(0, Math.min(1, ((q.x - a.x) * bx + (q.y - a.y) * by) / L2)) : 0;
    const d = Math.hypot(q.x - a.x - t * bx, q.y - a.y - t * by);
    if (d < best.d) best = { d, s: R.cum[i - 1] + t * Math.sqrt(L2), dir: { x: bx / (Math.sqrt(L2) || 1), y: by / (Math.sqrt(L2) || 1) } };
  }
  return best;
}
/**
 * Ketens van evenwijdige wegstukken naast de route (vaste volgorde, dus deterministisch). Een rand telt als hij niet op de route
 * ligt, zijn midden binnen de band ligt en hij ≤ 30° met de route maakt. Samenhangende randen vormen een keten; per keten het
 * pad over die randen van het punt met de kleinste naar het punt met de grootste booglengte.
 */
function ketens(G, R, opRoute, band, minLen, maxAfst = Infinity) {
  const goed = new Set();
  G.edges.forEach((E, e) => {
    if (opRoute[e] || E.len < 1) return;
    const A = G.xy[E.a], B = G.xy[E.b], m = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, pr = projectie(R, m);
    if (pr.d < band[0] || pr.d > band[1]) return;
    const cos = Math.abs(((B.x - A.x) * pr.dir.x + (B.y - A.y) * pr.dir.y) / E.len);
    if (cos >= Math.cos(Math.PI / 6)) goed.add(e);
  });
  const comp = new Map(); const uit = [];
  for (const e0 of [...goed].sort((a, b) => a - b)) {
    if (comp.has(e0)) continue;
    const st = [e0], lid = []; comp.set(e0, true);
    while (st.length) {
      const e = st.pop(); lid.push(e);
      for (const k of [G.edges[e].a, G.edges[e].b]) for (const { e: f } of G.adj[k]) if (goed.has(f) && !comp.has(f)) { comp.set(f, true); st.push(f); }
    }
    const knopen = [...new Set(lid.flatMap((e) => [G.edges[e].a, G.edges[e].b]))];
    const sv = new Map(knopen.map((k) => [k, projectie(R, G.xy[k]).s]));
    knopen.sort((a, b) => sv.get(a) - sv.get(b) || a - b);
    const ledenSet = new Set(lid);
    const p = dijkstra(G, knopen[0], knopen.at(-1), (e) => (ledenSet.has(e) ? G.edges[e].len : Infinity));
    if (!p) continue;
    const pts = p.knopen.map((k) => G.xy[k]); const Lk = lijn(pts);
    if (Lk.length < minLen) continue;
    const s0 = sv.get(knopen[0]), s1 = sv.get(knopen.at(-1));
    if (s1 - s0 < 0.5 * Lk.length || s1 - s0 > 1.5 * Lk.length + 20 || s0 < 30 || s1 > R.length - 30) continue; // echt langs de route
    const afst = []; for (let s = 0; s <= Lk.length; s += 5) afst.push(R.afstTot(Lk.at(s)));
    if (afst.some((d) => d > maxAfst)) continue; // pad 7: de hele keten binnen 12 m (incl. de stap van en naar de route)
    afst.sort((a, b) => a - b);
    uit.push({ s0, s1, pts, lengte: Lk.length, afstMed: afst[afst.length >> 1] });
  }
  return uit;
}

const kies = (r, lijst) => lijst[Math.floor(r.u() * lijst.length)];
const schud = (r, lijst) => { const a = [...lijst]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r.u() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const tangent = (L, s) => { const a = L.at(s - 15), b = L.at(s + 15), n = afst(a, b) || 1; return { x: (b.x - a.x) / n, y: (b.y - a.y) / n }; };
/**
 * maakPad(D, nr, r) → { pad (lijn), stops, phoneOnS, info: { soort: 'echt'|'synthetisch'|'geen', … } }
 * D = { R, cpsXY, G, opRoute, routeKnopen }. r = rng('pad', gebied, nr, seed).
 */
export function maakPad(D, nr, r) {
  const { R, cpsXY, G } = D; const L = R.length;
  const stops = [{ s: 0, dur: 60 }];
  let pad = R, phoneOnS = 0, info = { soort: 'route' };
  const rk = D.routeKnopen.filter((x) => x.s > 0.08 * L && x.s < 0.9 * L);
  const vervang = (s0, s1, midden) => lijn([...R.slice(0, s0), ...midden, ...R.slice(s1, L)]);
  if (nr === 2) {
    // afsnijden over een echte andere weg (kandidaten vooraf berekend in bereidVoor, zie afsnijders)
    if (D.afsnijders.length) {
      const k = kies(r, D.afsnijders);
      pad = vervang(k.s0, k.s1, k.pts); info = { soort: 'echt', s0: k.s0, s1: k.s1, lengte: k.lengte };
    } else info = { soort: 'geen' };
  } else if (nr === 3 || nr === 7) {
    // 3: echte parallelle weg 15–60 m naast de route; 7: rijbaan/stoep/fietspad 2,5–12 m ernaast. Kandidaten: ketens van echte
    // wegstukken (niet op de route) die evenwijdig aan de route lopen (≤ 30°) binnen de band, samen ≥ 80 m (pad 7: ≥ 60 m).
    // De patrouille loopt van de route recht naar het begin van de keten, volgt die en gaat aan het eind recht terug naar de route.
    const kand = (nr === 3 ? D.ketens3 : D.ketens7) ?? [];
    if (kand.length) {
      const k = kies(r, kand);
      pad = vervang(k.s0, k.s1, k.pts); info = { soort: 'echt', s0: k.s0, s1: k.s1, lengte: k.lengte, afstMed: k.afstMed };
    } else if (nr === 7) {
      // geen echte stoep/fietspad naast de route: 5 m opzij lopen (andere kant van de weg) over 200–500 m
      const s0 = r.range(0.15, 0.7) * L, s1 = s0 + r.range(200, 500), off = 5 * (r.u() < 0.5 ? -1 : 1);
      const pts = [];
      for (let s = s0; s <= s1; s += 5) { const ramp = Math.min(1, (s - s0) / 10, (s1 - s) / 10), q = R.at(s), t = tangent(R, s); pts.push({ x: q.x - t.y * off * ramp, y: q.y + t.x * off * ramp }); }
      pad = vervang(s0, s1, pts); info = { soort: 'synthetisch', s0, s1 };
    } else info = { soort: 'geen' };
  } else if (nr === 4) {
    // verkeerd lopen: bij een checkpoint een arm nemen die niet op de route ligt, 150–300 m (zo recht mogelijk) en terug
    const D0 = r.range(150, 300);
    for (const c of schud(r, cpsXY.filter((c) => c.routeDistanceM > 0.1 * L && c.routeDistanceM < 0.9 * L))) {
      let k = -1, bd = 3; for (let i = 0; i < G.xy.length; i++) { const d = afst(G.xy[i], c); if (d < bd) { bd = d; k = i; } }
      if (k < 0) continue;
      const armen = G.adj[k].filter(({ e }) => !D.opRoute[e]); if (!armen.length) continue;
      let { j, e } = kies(r, armen); const pts = [G.xy[k]]; let len = 0, u = k; const bezocht = new Set([k]);
      for (;;) {
        pts.push(G.xy[j]); len += G.edges[e].len; bezocht.add(j);
        if (len >= D0) break;
        const dir = { x: G.xy[j].x - G.xy[u].x, y: G.xy[j].y - G.xy[u].y };
        const verder = G.adj[j].filter((a) => !bezocht.has(a.j) && !D.opRoute[a.e]);
        if (!verder.length) break;
        const hoek = (a) => { const v = { x: G.xy[a.j].x - G.xy[j].x, y: G.xy[a.j].y - G.xy[j].y }; return -(dir.x * v.x + dir.y * v.y) / ((Math.hypot(dir.x, dir.y) * Math.hypot(v.x, v.y)) || 1); };
        const nxt = verder.sort((a, b) => hoek(a) - hoek(b))[0];
        u = j; j = nxt.j; e = nxt.e;
      }
      if (len < 100) continue;
      const Lp = lijn(pts); const uit = Lp.length > D0 ? Lp.slice(0, D0) : Lp.pts;
      pad = lijn([...R.slice(0, c.routeDistanceM), ...uit, ...[...uit].reverse(), ...R.slice(c.routeDistanceM, L)]);
      info = { soort: 'echt', s0: c.routeDistanceM, lengte: Math.min(D0, Lp.length) };
      break;
    }
    if (info.soort !== 'echt') info = { soort: 'geen' };
  } else if (nr === 5) {
    const c = cpsXY[Math.floor(r.range(0.15, 0.85) * cpsXY.length)];
    stops.push({ s: c.routeDistanceM, dur: Math.round(r.range(180, 480)) });
    info = { soort: 'echt', s0: c.routeDistanceM };
  } else if (nr === 6) {
    phoneOnS = r.range(0.15, 0.4) * L; info = { soort: 'echt', s0: phoneOnS };
  } else if (nr === 8) {
    // dwars door een weiland, park of parkeerterrein (kandidaten vooraf berekend in bereidVoor, zie dwarsKand)
    if (D.dwarsKand.length) {
      const k = kies(r, D.dwarsKand);
      pad = vervang(k.s0, k.s1, [R.at(k.s0), R.at(k.s1)]); info = { soort: 'echt', s0: k.s0, s1: k.s1, lengte: k.lengte, buiten: k.buiten };
    } else info = { soort: 'geen' };
  }
  stops.push({ s: pad.length, dur: 60 });
  return { pad, stops, phoneOnS, info };
}
function segAfstXY(p, a, b) {
  const bx = b.x - a.x, by = b.y - a.y, L2 = bx * bx + by * by;
  const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * bx + (p.y - a.y) * by) / L2)) : 0;
  return Math.hypot(p.x - a.x - t * bx, p.y - a.y - t * by);
}
