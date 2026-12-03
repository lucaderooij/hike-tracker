// Maakt het routeboekje (patrouilles) en de leidingversie voor de "Speeltuin hike" uit de kruispuntanalyse.
// Gebruik: node scripts/make-routeboekje.js routes/speeltuin-hike/kruispunten.json routes/speeltuin-hike
// De technieken komen uit "Routetechnieken voor Scouts" (blz. genoemd per deel).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [inPath, outDir] = process.argv.slice(2);
const A = JSON.parse(readFileSync(inPath, 'utf8'));
const CP = A.cps;
const nr = (seq) => seq + 1; // zelfde nummering als de app ("Checkpoint 1")
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (d) => ((d + 540) % 360) - 180;
const rad = (deg) => (deg * Math.PI) / 180;
const W8 = ['N', 'NO', 'O', 'ZO', 'Z', 'ZW', 'W', 'NW'];
const W8_LANG = { N: 'noord', NO: 'noordoost', O: 'oost', ZO: 'zuidoost', Z: 'zuid', ZW: 'zuidwest', W: 'west', NW: 'noordwest' };

// ---------- afslag-woorden ----------
function turnWord(t) {
  const a = Math.abs(t), side = t < 0 ? 'links' : 'rechts';
  if (a <= 25) return 'rechtdoor';
  if (a <= 60) return `schuin ${side}`;
  if (a <= 140) return t < 0 ? 'linksaf' : 'rechtsaf';
  return `scherp ${side}`;
}
const LRD = (t) => (Math.abs(t) <= 30 ? 'D' : t < 0 ? 'L' : 'R');

// ---------- delen ----------
// Handmatige correcties per checkpoint (sleutel = checkpoint-id in de app, blijft gelijk bij hernummeren).
// sides = zijwegen (graden t.o.v. rechtdoor, − = links) die je laat liggen; turn = afslag als OSM die niet kent.
const OVR = {
  187: { sides: [-90, 90] },        // voetpad kruist de Proostdijstraat (stippellijntjes): links én rechts laten liggen
  110: { sides: [0] },              // zijweg rechtsonder bestaat niet als echte weg
  132: { sides: [1] },              // stripkaart: alleen rechts laten liggen
  166: { sides: [-90, -2] },        // twee wegen links tegelijk
  191: { turn: 0, sides: [-90] },   // zijweg links in de Omloop (niet in OSM)
  167: { sides: [-90, 0] },         // twee wegen links tegelijk (De Cleijne Cleij + Groene Wetering)
  192: { turn: 0, sides: [90] },    // eerste eilandje: pad rechts (niet in OSM)
  169: { sides: [-66, -4] },        // twee wegen links tegelijk (Burgemeester Dedelstraat + Johan van Gorkumstraat)
};
for (const c of CP) {
  const o = OVR[c.id];
  if (!o) continue;
  if (o.turn != null) c.turn = o.turn;
  c.sides = o.sides;
  c.sideLeft = o.sides.filter((r) => r < c.turn);
  c.sideRight = o.sides.filter((r) => r > c.turn);
}

// ---------- delen (begin = checkpoint-id van het eerste kruispunt) ----------
const PARTS = [
  { id: 'A', start: 101, name: 'Kruispuntenroute', level: 'makkelijk', pdf: 'blz. 19' },
  { id: 'B', start: 112, name: 'Bolletje-pijltje met windrichting', level: 'uitdagend', pdf: 'blz. 26-27' },
  { id: 'C', start: 123, name: 'Ogenroute', level: 'makkelijk', pdf: 'blz. 14-15' },
  { id: 'D', start: 132, name: 'Stripkaart (visgraat)', level: 'gemiddeld', pdf: 'blz. 22-23' },
  { id: 'E', start: 141, name: 'Kompasroute', level: 'gemiddeld', pdf: 'blz. 26' },
  { id: 'F', start: 149, name: 'Tijdenroute', level: 'uitdagend', pdf: 'blz. 31' },
  { id: 'G', start: 160, name: 'Doolhof', level: 'gemiddeld', pdf: 'blz. 23' },
  { id: 'H', start: 172, name: 'Helikopterroute', level: 'uitdagend', pdf: 'blz. 30' },
  { id: 'I', start: 181, name: 'Geheimschrift naar de finish', level: 'makkelijk', pdf: 'blz. 35' },
];
const byId = new Map(CP.map((c) => [c.id, c]));
PARTS.forEach((p, i) => {
  const s = byId.get(p.start);
  if (!s) throw new Error(`deel ${p.id}: checkpoint ${p.start} bestaat niet`);
  p.from = s.seq;
  p.to = i + 1 < PARTS.length ? byId.get(PARTS[i + 1].start).seq - 1 : CP.at(-1).seq;
});
const PART_COLORS = ['#2f6b47', '#b5542b', '#3a6ea5', '#8a5a9e', '#c28f1c', '#1f8a8a', '#a33b5b', '#5b6b2f', '#555'];
const partOf = (seq) => PARTS.findIndex((p) => seq >= p.from && seq <= p.to);
const cpsIn = (p) => CP.filter((c) => c.seq >= p.from && c.seq <= p.to);

// Handmatige aanvullingen waar OSM/routevorm alleen niet genoeg zegt (zie leidingversie "Controleren").
const NOTES_BY_ID = { // sleutel = checkpoint-id
  101: 'Vanaf de speeltuin kom je via het voetpad bij het fietspad Voordijk; hier linksaf.',
  119: 'Deel B: na dit kruispunt (west) telt nog één kruispunt mee waar je ook west gaat (2 streepjes); dat is geen checkpoint in de app.',
  122: 'Deel B: dit kruispunt zit samen met het vorige in één teken (west, 2 streepjes). Controleer of "west" hier de goede weg aanwijst.',
  141: 'Rotonde Piet van Wijngaerdtlaan / Burgemeester des Tombeweg: over het voetpad rechts (west) om de rotonde heen naar de zuidkant, de Burgemeester des Tombeweg oversteken en rechtdoor de Doude van Troostwijkstraat in. Niet meer over het privéterrein.',
  190: 'Nieuw kruispunt: hier rechtsaf de Lindewetering in (vervangt het stuk over privéterrein).',
  164: 'Slotplaats: de weg buigt hier; het fietspad rechts laten liggen.',
  191: 'Handmatig geplaatst: de zijweg links in de Omloop staat niet in OpenStreetMap. Controleer de plek en versleep het checkpoint in de app als het niet klopt.',
  192: 'Handmatig geplaatst op het eerste eilandje (tussen de eerste twee bruggetjes): het pad rechts staat niet in OpenStreetMap. Controleer de plek.',
};
const NOTES = Object.fromEntries(Object.entries(NOTES_BY_ID).filter(([id]) => byId.has(+id)).map(([id, t]) => [byId.get(+id).seq, t]));
const CHECK = Object.keys(NOTES).map(Number).sort((a, b) => a - b);

// ---------- SVG-tekeningen ----------
const P = (deg, r) => [+(Math.sin(rad(deg)) * r).toFixed(1), +(-Math.cos(rad(deg)) * r).toFixed(1)];
const ARROW = (id, color) => `<defs><marker id="${id}" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${color}"/></marker></defs>`;
const sideArms = (c) => c.arms.filter((_, k) => k !== c.inIdx && k !== c.outIdx);
const sideRels = (c) => c.sides ?? sideArms(c).map((a) => a.rel);

/** Kruispuntenroute: wegen grijs, je komt van onderen, rode pijl = jouw weg. */
function svgKruispunt(c) {
  const roads = [180, ...sideRels(c), c.turn];
  const [ox, oy] = P(c.turn, 36);
  return `<svg viewBox="-50 -50 100 100" class="kp">${ARROW('ak' + c.seq, '#b5542b')}
    ${roads.map((r) => { const [x, y] = P(r, 48); return `<line x1="0" y1="0" x2="${x}" y2="${y}" stroke="#c9c2b4" stroke-width="13" stroke-linecap="round"/>`; }).join('')}
    <circle r="7" fill="#c9c2b4"/>
    <polyline points="0,44 0,0 ${ox},${oy}" fill="none" stroke="#b5542b" stroke-width="4" stroke-linejoin="round" marker-end="url(#ak${c.seq})"/>
  </svg>`;
}

/** Bolletje-pijltje: bolletje = kruispunt, streepje zonder pijl = weg die je laat liggen. */
function svgBolletje(c) {
  const [ox, oy] = P(c.turn, 34);
  return `<svg viewBox="-40 -40 80 80" class="bp">${ARROW('ab' + c.seq, '#1d1d1b')}
    <line x1="0" y1="36" x2="0" y2="0" stroke="#1d1d1b" stroke-width="3"/>
    ${sideRels(c).map((rel) => { const [x, y] = P(rel, 18); return `<line x1="0" y1="0" x2="${x}" y2="${y}" stroke="#1d1d1b" stroke-width="3" stroke-linecap="round"/>`; }).join('')}
    <line x1="0" y1="0" x2="${ox}" y2="${oy}" stroke="#1d1d1b" stroke-width="3" marker-end="url(#ab${c.seq})"/>
    <circle r="6.5" fill="#1d1d1b"/>
  </svg>`;
}

/** Ogenroute, manier 1: de ogen kijken de kant op die je moet nemen. */
function svgOgen(c) {
  const d = LRD(c.turn), dx = d === 'L' ? -3.4 : d === 'R' ? 3.4 : 0, dy = d === 'D' ? -3.4 : 0.6;
  const eye = (ex) => `<circle cx="${ex}" cy="-5" r="6.5" fill="#fff" stroke="#1d1d1b" stroke-width="1.5"/><circle cx="${ex + dx}" cy="${-5 + dy}" r="3.2" fill="#1d1d1b"/>`;
  return `<svg viewBox="-24 -24 48 48" class="og"><circle r="21" fill="#f3d36b" stroke="#1d1d1b" stroke-width="2"/>${eye(-8)}${eye(8)}
    <path d="M-9,8 Q0,16 9,8" fill="none" stroke="#1d1d1b" stroke-width="2" stroke-linecap="round"/></svg>`;
}

/** Stripkaart: rechte lijn van onder naar boven, streepjes = wegen die je laat liggen. */
function svgStrip(cps) {
  const step = 36, h = cps.length * step + 100, cx = 110;
  const y = (i) => h - 40 - (i + 1) * step;
  let s = `<svg viewBox="0 0 220 ${h}" style="height:${h}px" class="strip"><line x1="${cx}" y1="${h - 30}" x2="${cx}" y2="22" stroke="#1d1d1b" stroke-width="4"/>
    <circle cx="${cx}" cy="${h - 30}" r="8" fill="#1d1d1b"/><text x="${cx + 16}" y="${h - 25}" class="lbl">start</text>
    <line x1="${cx - 22}" y1="22" x2="${cx + 22}" y2="22" stroke="#1d1d1b" stroke-width="8"/><text x="${cx + 30}" y="27" class="lbl">einde</text>`;
  cps.forEach((c, i) => {
    const L = c.sideLeft.length, R = c.sideRight.length, yy = y(i);
    for (let k = 0; k < L; k++) s += `<line x1="${cx}" y1="${yy + k * 10 - (L - 1) * 5}" x2="${cx - 34}" y2="${yy + k * 10 - (L - 1) * 5}" stroke="#1d1d1b" stroke-width="4"/>`;
    for (let k = 0; k < R; k++) s += `<line x1="${cx}" y1="${yy + k * 10 - (R - 1) * 5}" x2="${cx + 34}" y2="${yy + k * 10 - (R - 1) * 5}" stroke="#1d1d1b" stroke-width="4"/>`;
    s += `<text x="12" y="${yy + 5}" class="kpnr">${nr(c.seq)}</text>`;
  });
  return s + '</svg>';
}

/** Windrichting-bolletje: stokje = windrichting (noord is boven), streepjes = aantal kruispunten. */
function svgWind(w, n, i) {
  const [x, y] = P(W8.indexOf(w) * 45, 26);
  const ticks = Array.from({ length: n }, (_, k) => `<line x1="${44 + k * 9}" y1="-9" x2="${44 + k * 9}" y2="9" stroke="#1d1d1b" stroke-width="3"/>`).join('');
  return `<svg viewBox="-34 -50 ${78 + n * 9 + 10} 84" style="height:77px" class="wd"><circle r="9" fill="none" stroke="#1d1d1b" stroke-width="3"/>
    <line x1="0" y1="0" x2="${x}" y2="${y}" stroke="#1d1d1b" stroke-width="3" stroke-linecap="round"/>${ticks}
    <text x="-30" y="-38" class="lbl">${i}</text></svg>`;
}
/** Teken: rechtdoor lopen tot een T-splitsing of tot je niet verder kunt. */
const svgDoorlopen = (h = 68) => `<svg viewBox="-20 -34 40 68" style="height:${h}px" class="wd"><line x1="0" y1="28" x2="0" y2="-22" stroke="#1d1d1b" stroke-width="3"/><line x1="-14" y1="-24" x2="14" y2="-24" stroke="#1d1d1b" stroke-width="6"/></svg>`;

/** Klok voor de leidingversie van de tijdenroute. */
function svgKlok(h, m) {
  const [hx, hy] = P((h % 12) * 30 + m * 0.5, 12), [mx, my] = P(m * 6, 18);
  return `<svg viewBox="-24 -24 48 48" class="klok"><circle r="21" fill="#fff" stroke="#1d1d1b" stroke-width="2"/>
    ${Array.from({ length: 12 }, (_, k) => { const [a, b] = P(k * 30, 17), [c2, d2] = P(k * 30, 20); return `<line x1="${a}" y1="${b}" x2="${c2}" y2="${d2}" stroke="#1d1d1b" stroke-width="1.5"/>`; }).join('')}
    <line x1="0" y1="0" x2="${hx}" y2="${hy}" stroke="#b5542b" stroke-width="3.5" stroke-linecap="round"/>
    <line x1="0" y1="0" x2="${mx}" y2="${my}" stroke="#3a6ea5" stroke-width="2" stroke-linecap="round"/></svg>`;
}

/** Doolhof op een raster: de enige weg van ingang naar uitgang heeft precies één splitsing per stap
 *  (out = L/D/R t.o.v. je looprichting, stubs = doodlopende gangen). Rest = doodlopende bomen. */
function makeMaze(steps, { W = 15, H = 15, seed = 2026 } = {}) {
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // N O Z W (y naar beneden)
  const key = (x, y) => `${x},${y}`;
  const turnDir = (h, t) => (t === 'L' ? (h + 3) % 4 : t === 'R' ? (h + 1) % 4 : h);
  for (let attempt = 0; attempt < 20000; attempt++) {
    let st = (seed + attempt * 7919) >>> 0;
    const r = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const used = new Map(), edges = new Set();
    const ek = (a, b) => [a, b].sort().join('|');
    const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    const free = (x, y) => inb(x, y) && !used.has(key(x, y));
    let x = Math.floor(W / 2), y = H - 1, h = 0;
    const path = [[x, y]]; used.set(key(x, y), 'path');
    const junctions = [], stubs = [];
    const go = (d) => { const nx = x + DIRS[d][0], ny = y + DIRS[d][1]; if (!free(nx, ny)) return false;
      edges.add(ek(key(x, y), key(nx, ny))); x = nx; y = ny; h = d; used.set(key(x, y), 'path'); path.push([x, y]); return true; };
    const walk = (n) => { for (let i = 0; i < n; i++) {
      const b = r() < 0.5 ? (h + 1) % 4 : (h + 3) % 4;
      const opts = r() < 0.4 ? [b, h] : [h, b, (b + 2) % 4];
      if (!opts.some((d) => go(d))) return false; } return true; };
    let ok = true;
    for (const s of steps) {
      if (!walk(1 + Math.floor(r() * 3))) { ok = false; break; }
      const od = turnDir(h, s.out), sd = s.stubs.map((t) => turnDir(h, t));
      if (![od, ...sd].every((d) => free(x + DIRS[d][0], y + DIRS[d][1]))) { ok = false; break; }
      for (const d of sd) { const sx = x + DIRS[d][0], sy = y + DIRS[d][1]; used.set(key(sx, sy), 'stub'); edges.add(ek(key(x, y), key(sx, sy))); stubs.push([sx, sy]); }
      junctions.push([x, y]);
      go(od);
    }
    if (!ok) continue;
    // naar de rand (niet de onderrand bij de ingang): uitgang
    let exitDir = -1;
    for (let i = 0; i < 40 && exitDir < 0; i++) {
      if (y === 0) exitDir = 0; else if (x === W - 1) exitDir = 1; else if (x === 0) exitDir = 3;
      else if (!walk(1)) break;
    }
    if (exitDir < 0 || path.length < 2 || junctions.length !== steps.length) continue;
    // doodlopende bomen vanuit de stubs (bomen raken elkaar en de route nooit)
    const tree = [...stubs];
    while (tree.length) {
      const i = Math.floor(r() * tree.length), [cx, cy] = tree[i];
      const nb = [0, 1, 2, 3].map((d) => [cx + DIRS[d][0], cy + DIRS[d][1]]).filter(([a, b]) => free(a, b));
      if (!nb.length) { tree.splice(i, 1); continue; }
      const [nx, ny] = nb[Math.floor(r() * nb.length)];
      used.set(key(nx, ny), 'dead'); edges.add(ek(key(cx, cy), key(nx, ny))); tree.push([nx, ny]);
    }
    let solid = 0; for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) if (free(i, j)) solid++;
    if (solid > W * H * 0.06) continue; // te veel dichte vakjes: opnieuw
    return { W, H, path, junctions, edges, used, entry: path[0], exit: [x, y], exitDir, attempt, key, ek };
  }
  throw new Error('geen doolhof gevonden');
}

function svgMaze(m, solution) {
  const C = 26, pad = 30, { W, H, key, ek } = m;
  const has = (a, b) => m.edges.has(ek(a, b));
  let s = `<svg viewBox="0 0 ${W * C + 2 * pad} ${H * C + 2 * pad}">`;
  for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) if (!m.used.has(key(i, j))) s += `<rect x="${pad + i * C}" y="${pad + j * C}" width="${C}" height="${C}" fill="#b7cba6"/>`;
  const line = (x1, y1, x2, y2) => `<line x1="${pad + x1 * C}" y1="${pad + y1 * C}" x2="${pad + x2 * C}" y2="${pad + y2 * C}" stroke="#1d1d1b" stroke-width="3" stroke-linecap="square"/>`;
  const [ex, ey] = m.entry, [xx, xy] = m.exit;
  for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) {
    const k = key(i, j);
    if (j === 0 ? !(m.exitDir === 0 && i === xx && j === xy) : !has(k, key(i, j - 1))) s += line(i, j, i + 1, j);
    if (i === 0 ? !(m.exitDir === 3 && i === xx && j === xy) : !has(k, key(i - 1, j))) s += line(i, j, i, j + 1);
    if (i === W - 1 && !(m.exitDir === 1 && i === xx && j === xy)) s += line(i + 1, j, i + 1, j + 1);
    if (j === H - 1 && !(i === ex && j === ey)) s += line(i, j + 1, i + 1, j + 1);
  }
  const cx = (i) => pad + i * C + C / 2;
  s += `<text x="${cx(ex)}" y="${pad + H * C + 22}" text-anchor="middle" class="lbl">ingang ↑</text>`;
  const [ox, oy] = m.exitDir === 0 ? [cx(xx), pad - 10] : m.exitDir === 1 ? [pad + W * C + 4, cx(xy) + 4] : [4, cx(xy) + 4];
  s += `<text x="${ox}" y="${oy}" text-anchor="${m.exitDir === 0 ? 'middle' : 'start'}" class="lbl">uitgang</text>`;
  if (solution) {
    s += `<polyline points="${[[ex, ey + 0.7], ...m.path].map(([i, j]) => `${cx(i)},${cx(j)}`).join(' ')}" fill="none" stroke="#b5542b" stroke-width="5" stroke-opacity=".75" stroke-linejoin="round"/>`;
    m.junctions.forEach(([i, j], k) => { s += `<circle cx="${cx(i)}" cy="${cx(j)}" r="9" fill="#fff" stroke="#b5542b" stroke-width="2"/><text x="${cx(i)}" y="${cx(j) + 4}" text-anchor="middle" font-size="10" font-weight="700">${k + 1}</text>`; });
  }
  return s + '</svg>';
}

// ---------- technieken uitrekenen ----------
/** Tijd waarbij (grote wijzer − kleine wijzer) ≈ koers; minuten in stappen van 5. */
function timeFor(bearing) {
  let best = null;
  for (let h = 1; h <= 12; h++) for (let m = 0; m < 60; m += 5) {
    const course = ((m * 6 - (h * 30 + m * 0.5)) % 360 + 360) % 360;
    const err = Math.abs(norm(course - bearing));
    if (!best || err < best.err) best = { h, m, err, course: Math.round(course) };
  }
  return best;
}
/** Kiest de koers-uitkomst ook echt deze weg? (dichtstbijzijnde arm, behalve waar je vandaan komt) */
function armClosest(c, bearing) {
  const cand = c.arms.map((a, k) => ({ k, diff: Math.abs(norm(a.bearing - bearing)) })).filter((x) => x.k !== c.inIdx).sort((p, q) => p.diff - q.diff);
  return { ok: cand[0]?.k === c.outIdx, margin: cand.length > 1 ? Math.round(cand[1].diff - cand[0].diff) : 180 };
}
const shift = (s, k) => s.toUpperCase().replace(/[A-Z]/g, (ch) => String.fromCharCode(((ch.charCodeAt(0) - 65 + k + 26) % 26) + 65));

const issues = [];
// E: kompasroute — benen van kruispunt naar kruispunt (hemelsbreed); rotonde (40) wordt overgeslagen.
const leg = (a, b) => {
  const dy = (b.lat - a.lat) * 111320, dx = (b.lon - a.lon) * 111320 * Math.cos(rad(a.lat));
  return { to: b, course: Math.round(((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360), dist: Math.round(Math.hypot(dx, dy)) };
};
const legsE = [];
{
  const pts = [CP[PARTS[4].from - 1], ...cpsIn(PARTS[4]).filter((c) => c.source !== 'roundabout'), CP[PARTS[5].from]];
  for (let i = 1; i < pts.length; i++) {
    const l = leg(pts[i - 1], pts[i]);
    if (i > 1) { const chk = armClosest(pts[i - 1], l.course); if (!chk.ok) issues.push(`Kompasroute bij kp ${nr(pts[i - 1].seq)}: koers ${l.course}° wijst niet eenduidig naar de goede weg`); }
    legsE.push(l);
  }
}
// F: tijdenroute
const timesF = cpsIn(PARTS[5]).map((c) => {
  const back = c.arms[c.inIdx]?.bearing ?? (c.inB + 180) % 360; // richting waar je vandaan komt
  const t = timeFor((((c.outB - back) % 360) + 360) % 360);      // hoek kleine → grote wijzer (met de klok mee)
  const course = (back + t.course) % 360;
  const chk = armClosest(c, course);
  if (!chk.ok) issues.push(`Tijdenroute kp ${nr(c.seq)}: tijd wijst niet eenduidig naar de goede weg`);
  return { c, ...t, angle: t.course, course: Math.round(course), back, chk };
});
// B: windrichting in groepjes
const B_EXTRA = { 119: 1 };           // extra streepje: daarna nog een kruispunt (geen checkpoint) dezelfde kant op
const B_JOIN_PREV = new Set([122]);   // telt mee in het teken van het vorige kruispunt
const B_SIGN_AFTER = new Set([117]);  // daarna: doorlopen tot een T-splitsing of tot je niet verder kunt
const windB = [];
for (const c of cpsIn(PARTS[1])) {
  const last = windB.at(-1);
  const w = B_JOIN_PREV.has(c.id) && last ? last.w : W8[Math.round(c.outB / 45) % 8];
  const chk = armClosest(c, W8.indexOf(w) * 45);
  if (!chk.ok) issues.push(`Windrichting kp ${nr(c.seq)}: ${w} kiest niet de goede weg`);
  if (last && last.w === w && !last.sign && (B_JOIN_PREV.has(c.id) || !last.extra)) last.cps.push(c); else windB.push({ w, cps: [c], extra: 0 });
  windB.at(-1).extra += B_EXTRA[c.id] ?? 0;
  if (B_SIGN_AFTER.has(c.id)) windB.at(-1).sign = true;
}
for (const g of windB) { g.n = g.cps.length + g.extra; g.label = g.cps.length > 1 ? `${nr(g.cps[0].seq)}–${nr(g.cps.at(-1).seq)}` : `${nr(g.cps[0].seq)}`; }
// G: doolhof — de enige weg door het doolhof heeft precies één splitsing per kruispunt
const cat45 = (rel) => (Math.abs(rel) <= 45 ? 'D' : rel < 0 ? 'L' : 'R');
const mazeSteps = cpsIn(PARTS[6]).map((c) => {
  const out = cat45(c.turn);
  const stubs = [...new Set([...c.sideLeft, ...c.sideRight].map(cat45))].filter((t) => t !== out);
  return { c, out, stubs };
});
const maze = makeMaze(mazeSteps);
{ // zelfcontrole: boom (geen lussen), en op de route alleen splitsingen bij de kruispunten, met de goede keuze
  const deg = new Map(); for (const e of maze.edges) for (const k of e.split('|')) deg.set(k, (deg.get(k) ?? 0) + 1);
  if (maze.edges.size !== maze.used.size - 1) throw new Error('doolhof heeft een lus of losse delen');
  const splits = maze.path.filter(([x, y]) => deg.get(maze.key(x, y)) > 2).map(([x, y]) => maze.key(x, y));
  const want = maze.junctions.map(([x, y]) => maze.key(x, y));
  if (splits.join() !== want.join()) throw new Error('doolhof: splitsingen op de route kloppen niet');
  const D = [[0, -1], [1, 0], [0, 1], [-1, 0]], dirOf = (a, b) => D.findIndex(([dx, dy]) => a[0] + dx === b[0] && a[1] + dy === b[1]);
  maze.junctions.forEach((j, k) => {
    const i = maze.path.findIndex((p) => p[0] === j[0] && p[1] === j[1]);
    const hin = i === 0 ? 0 : dirOf(maze.path[i - 1], j), hout = dirOf(j, maze.path[i + 1]);
    const t = hout === hin ? 'D' : hout === (hin + 1) % 4 ? 'R' : 'L';
    if (t !== mazeSteps[k].out) throw new Error(`doolhof: splitsing ${k + 1} is ${t}, moet ${mazeSteps[k].out}`);
  });
}
// H: helikopterroute — pijlen vanuit één punt: richting = koers, lengte = afstand (hemelsbreed) op schaal
const legsH = cpsIn(PARTS[7]).map((c) => leg(CP[c.seq - 1], c));
for (const l of legsH) { const chk = armClosest(l.to.seq === 0 ? l.to : CP[l.to.seq - 1], l.course); if (!chk.ok) issues.push(`Helikopter naar kp ${nr(l.to.seq)}: koers ${l.course}° wijst bij kp ${nr(l.to.seq - 1)} niet eenduidig naar de goede weg`); }
const maxH = Math.max(...legsH.map((l) => l.dist));
const scaleH = [10, 15, 20, 25, 50, 100].find((m) => maxH / m <= 9); // meter per cm
function mergeLegs(legs) {
  const merged = [];
  legs.forEach((l, i) => {
    const m = merged.find((g) => Math.abs(norm(g.l.course - l.course)) <= 3 && Math.abs(g.l.dist - l.dist) <= 5);
    if (m) { m.nums.push(nr(l.to.seq)); m.l = { course: (m.l.course + l.course) / 2, dist: (m.l.dist + l.dist) / 2 }; }
    else merged.push({ nums: [nr(l.to.seq)], l: { course: l.course, dist: l.dist } });
  });
  return merged;
}
function svgHeli(legs, mPerCm) {
  const S = 170, c = S / 2; // mm
  let s = `<svg viewBox="0 0 ${S} ${S}" style="width:${S}mm;max-width:100%;height:auto" class="heli">${ARROW('ah', '#1d1d1b')}${ARROW('an', '#1d1d1b')}`;
  s += `<line x1="14" y1="40" x2="14" y2="12" stroke="#1d1d1b" stroke-width="2.6" marker-end="url(#an)"/><text x="14" y="8" text-anchor="middle" font-size="7" font-weight="700">N</text>`;
  // Pijlen die (bijna) even lang zijn en dezelfde kant op gaan: één pijl met meerdere nummers (boekje blz. 30).
  const merged = mergeLegs(legs);
  const A2 = merged.map((g, i) => { const len = (g.l.dist / mPerCm) * 10; const [x, y] = P(g.l.course, len); return { i, nums: g.nums, l: g.l, len, x, y }; });
  for (const a of A2) s += `<line x1="${c}" y1="${c}" x2="${(c + a.x).toFixed(1)}" y2="${(c + a.y).toFixed(1)}" stroke="#1d1d1b" stroke-width="0.6" marker-end="url(#ah)"/>`;
  // Pijlen met verschillende koers waarvan de punten dicht bij elkaar liggen: nummers uitwaaieren met een hulplijntje.
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 9 && Math.abs(norm(a.l.course - b.l.course)) >= 2;
  const cl = new Map(A2.map((a) => [a.i, a.i]));
  const root = (k) => (cl.get(k) === k ? k : root(cl.get(k)));
  for (const a of A2) for (const b of A2) if (a.i < b.i && near(a, b)) cl.set(root(b.i), root(a.i));
  const groups = new Map(); for (const a of A2) { const r = root(a.i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(a); }
  const placed = [], label = new Map();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort((p, q) => norm(p.l.course - q.l.course));
    const mid = g.reduce((t, a) => t + a.l.course, 0) / g.length;
    const r = Math.max(45, Math.max(...g.map((a) => a.len)) + 16);
    // kies hoeken (oplopend, ≥ 14° uit elkaar) waarbij de hulplijntjes zo min mogelijk andere pijlen kruisen
    const cross = (p1, p2, p3, p4) => { const d = (a, b, q) => (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
      return d(p1, p2, p3) * d(p1, p2, p4) < 0 && d(p3, p4, p1) * d(p3, p4, p2) < 0; };
    const cand = Array.from({ length: 41 }, (_, k) => mid + (k - 20) * 4);
    let best = null;
    const pick = (start, chosen) => {
      if (chosen.length === g.length) {
        let cost = 0;
        const segs = chosen.map((ang, k) => [[g[k].x, g[k].y], P(ang, r - 3)]);
        segs.forEach(([t, e], k) => { for (const o of A2) if (o !== g[k] && cross(t, e, [0, 0], [o.x, o.y])) cost += 10;
          segs.forEach(([t2, e2], j) => { if (j > k && cross(t, e, t2, e2)) cost += 10; });
          cost += Math.abs(norm(chosen[k] - g[k].l.course)) * 0.05; if (A2.some((o) => o.len > r - 8 && Math.abs(norm(o.l.course - chosen[k])) < 8)) cost += 20; });
        if (!best || cost < best.cost) best = { cost, angs: [...chosen] };
        return;
      }
      for (let k = start; k < cand.length; k++) if (!chosen.length || cand[k] - chosen.at(-1) >= 14) pick(k + 1, [...chosen, cand[k]]);
    };
    pick(0, []);
    const angs = best.angs;
    g.forEach((a, k) => { const [lx, ly] = P(angs[k], r); label.set(a.i, [lx, ly]); placed.push([lx, ly]);
      const [ex, ey] = P(angs[k], r - 3);
      s += `<line x1="${(c + a.x).toFixed(1)}" y1="${(c + a.y).toFixed(1)}" x2="${(c + ex).toFixed(1)}" y2="${(c + ey).toFixed(1)}" stroke="#55604f" stroke-width="0.35"/>`; });
  }
  for (const a of A2) {
    if (label.has(a.i)) continue;
    const [ux, uy] = P(a.l.course + 90, 1);
    const cands = [[0, 4.5], [0, -4.5], [4, 0], [4, 6], [4, -6], [0, 10], [0, -10], [9, 0], [9, 8], [9, -8]]
      .map(([al, pe]) => [a.x + (a.x / a.len) * al + ux * pe, a.y + (a.y / a.len) * al + uy * pe]);
    const pos = cands.find(([qx, qy]) => !placed.some(([px, py]) => Math.hypot(px - qx, py - qy) < 6.5)) ?? cands[0];
    placed.push(pos); label.set(a.i, pos);
  }
  for (const a of A2) { const [lx, ly] = label.get(a.i);
    s += `<text x="${(c + lx).toFixed(1)}" y="${(c + ly + 1.6).toFixed(1)}" text-anchor="middle" font-size="4.6" font-weight="700">${a.nums.join(' en ')}</text>`; }
  s += `<circle cx="${c}" cy="${c}" r="1.4" fill="#1d1d1b"/>`;
  s += `<line x1="8" y1="${S - 8}" x2="18" y2="${S - 8}" stroke="#1d1d1b" stroke-width="0.8"/><line x1="8" y1="${S - 10}" x2="8" y2="${S - 6}" stroke="#1d1d1b" stroke-width="0.8"/><line x1="18" y1="${S - 10}" x2="18" y2="${S - 6}" stroke="#1d1d1b" stroke-width="0.8"/><text x="21" y="${S - 6.6}" font-size="4">1 cm = ${mPerCm} m</text>`;
  return s + '</svg>';
}
// I: geheimschrift (letter opschuiven, 1 verder)
const linesI = cpsIn(PARTS[8]).map((c) => `${nr(c.seq)} ${turnWord(c.turn).toUpperCase()}`);
linesI.push('SPEELTUIN');

// ---------- HTML ----------
const FONTS = '../../public/fonts/';
const CSS = `
@font-face{font-family:"Young Serif";src:url(${FONTS}young-serif-latin.woff2) format("woff2")}
@font-face{font-family:"Atkinson Next";src:url(${FONTS}atkinson-hyperlegible-next-latin.woff2) format("woff2");font-weight:200 800}
@font-face{font-family:"Atkinson Mono";src:url(${FONTS}atkinson-hyperlegible-mono-latin.woff2) format("woff2")}
@page{size:A4;margin:14mm}
*{box-sizing:border-box}
body{margin:0;background:#dfe8cf;color:#1d1d1b;font:15px/1.45 "Atkinson Next",system-ui,sans-serif}
.page{background:#fff;max-width:210mm;margin:12px auto;padding:14mm;box-shadow:0 1px 4px #0002;page-break-after:always;break-after:page}
@media print{body{background:#fff}.page{margin:0;box-shadow:none;padding:0;max-width:none}}
h1,h2,h3{font-family:"Young Serif",Georgia,serif;font-weight:400;margin:0 0 .4em;color:#284c3a}
h1{font-size:34px;line-height:1.1}h2{font-size:24px}h3,h2.sub{font-size:17px;margin-top:1em}
.tag{display:inline-block;font-size:12px;padding:2px 8px;border-radius:99px;background:#284c3a;color:#fff;margin-right:6px;vertical-align:middle}
.tag.gemiddeld{background:#7a5a0e}.tag.uitdagend{background:#a33b5b}
.uitleg{background:#eef3e6;border-left:4px solid #284c3a;padding:8px 12px;margin:10px 0 14px;font-size:14px}
.uitleg ol{margin:4px 0;padding-left:20px}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.cell{border:1.5px solid #b7cba6;border-radius:10px;padding:6px;text-align:center;background:#fff;break-inside:avoid}
.cell .n{font:700 14px "Atkinson Mono",monospace;color:#6b6457;display:block;text-align:left}
svg.kp{width:100%;max-width:120px}svg.bp{width:84px}svg.og{width:80px}svg.klok{width:46px;vertical-align:middle}
.row{display:flex;flex-wrap:wrap;gap:12px 14px;align-items:flex-end}
.row .it{text-align:center;font:12px "Atkinson Mono",monospace;color:#6b6457}
svg.strip{display:block;margin:0 auto}svg .lbl{font:13px "Atkinson Next",sans-serif;fill:#1d1d1b}svg .kpnr{font:12px "Atkinson Mono",monospace;fill:#55604f}
svg.wd{height:62px}
.abc{display:grid;grid-template-columns:repeat(26,1fr);border:1.5px solid #284c3a;border-radius:6px;overflow:hidden;margin:6px 0 14px}.abc span{font:700 15px "Atkinson Mono",monospace;text-align:center;padding:6px 0;border-right:1px solid #b7cba6}.abc span:last-child{border-right:0}
.maze svg{width:100%;max-height:140mm;display:block;margin:0 auto}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{border-bottom:1px solid #b7cba6;padding:5px 6px;text-align:left;vertical-align:top}
th{font-weight:700;background:#eef3e6}
.mono{font-family:"Atkinson Mono",monospace}.big{font-size:20px;line-height:1.5;letter-spacing:.04em}
.vink{display:inline-block;width:16px;height:16px;border:1.5px solid #1d1d1b;border-radius:3px;vertical-align:middle}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.note{font-size:13px;color:#5a5447}
.warn{background:#fbe9e2;border-left:4px solid #b5542b;padding:6px 10px;font-size:13px}
.map svg{width:100%;height:auto;max-height:165mm;padding:12px;border:1px solid #b7cba6;border-radius:8px;background:#fff}
.legend span{display:inline-block;margin:2px 10px 2px 0;font-size:13px}.legend i{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:4px;vertical-align:-1px}
`;
const doc = (title, body) => `<!DOCTYPE html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`;
const head = (p) => `<h2>Deel ${p.id} · ${esc(p.name)} <span class="tag ${p.level}">${p.level}</span></h2>
  <p class="note">Kruispunt ${nr(p.from)} t/m ${nr(p.to)}</p>`;

const kmTot = (A.total / 1000).toFixed(1).replace('.', ',');
const pageCover = `<section class="page">
  <h1>Speeltuin-hike Abcoude</h1>
  <p class="big">Routeboekje voor patrouille: ____________________</p>
  <h2 class="sub">Wat neem je mee?</h2>
  <p>Dit boekje, een potlood, een <b>plaatkompas</b> (vanaf deel B), een liniaal (deel H), de telefoon met de Hike Tracker aan (scherm aan laten!) en het telefoonnummer van de leiding.</p>
  <h2 class="sub">Veilig onderweg</h2>
  <ul>
    <li>Blijf altijd bij je groep. Niemand loopt alleen verder en niemand wordt alleen achtergelaten. Wacht op elkaar.</li>
    <li>Houd je aan de verkeersregels. Steek alleen over waar het veilig is.</li>
    <li>Neem het telefoonnummer van de leiding mee, en een opgeladen telefoon.</li>
    <li>In het donker: draag een reflecterend hesje en neem een zaklamp mee.</li>
    <li>Ben je de weg echt kwijt? Stop, blijf samen, kijk in je routeboekje en bel zo nodig de leiding.</li>
  </ul>
  <h2 class="sub">Start</h2>
  <p>Loop vanaf het speeltuintje naar het voetpad en volg dat tot het fietspad (Voordijk). Daar is <b>kruispunt 1</b>: begin met deel A.</p>
</section>`;

const pageA = (() => { const p = PARTS[0]; return `<section class="page">${head(p)}
  <div class="grid">${cpsIn(p).map((c) => `<div class="cell"><span class="n">${nr(c.seq)}</span>${svgKruispunt(c)}</div>`).join('')}</div></section>`; })();

const pageB = (() => { const p = PARTS[1]; const items = windB.flatMap((g) => [svgWind(g.w, g.n, g.label), ...(g.sign ? [svgDoorlopen()] : [])]); return `<section class="page">${head(p)}
  <div class="row" style="gap:14px 16px;align-items:center">${items.join('<span style="font-size:22px">→</span>')}</div>
  <p class="note" style="display:flex;align-items:center;gap:8px;margin-top:10px">${svgDoorlopen(34)} = loop rechtdoor tot een T-splitsing of tot je niet verder kunt.</p>
  ${pageC_inline()}</section>`; })();

function pageC_inline() {
  const p = PARTS[2];
  return `<div style="margin-top:28px">${head(p)}
  <div class="row">${cpsIn(p).map((c) => `<div class="it">${svgOgen(c)}<br>${nr(c.seq)}</div>`).join('')}</div></div>`;
}

const pageDE = (() => { const p = PARTS[3], pe = PARTS[4]; return `<section class="page">${head(p)}
  <div>${svgStrip(cpsIn(p))}</div>
  <div style="margin-top:14px">${head(pe)}
  <table><tr><th>Naar kruispunt</th><th>Koers</th><th>Afstand</th><th>Passen (ca.)</th><th></th></tr>
  ${legsE.map((l) => `<tr><td>${nr(l.to.seq)}</td><td class="mono big">${l.course}°</td><td class="mono">${l.dist} m</td><td class="mono">${Math.round(l.dist * 1.3)}</td><td><span class="vink"></span></td></tr>`).join('')}</table></div></section>`; })();

const pageF = (() => { const pf = PARTS[5]; return `<section class="page">
  <div>${head(pf)}
  <p class="big" style="margin:4px 0 12px">De <b>kleine wijzer</b> wijst naar waar je vandaan komt. De <b>grote wijzer</b> wijst de weg die je neemt.</p>
  <table><tr><th>Kruispunt</th><th>Tijd</th><th>Teken hier je klok</th><th></th></tr>
  ${timesF.map((t) => `<tr><td>${nr(t.c.seq)}</td><td class="mono big">${String(t.h).padStart(2, '0')}:${String(t.m).padStart(2, '0')}</td><td style="height:74px;width:55%"></td><td><span class="vink"></span></td></tr>`).join('')}</table></div></section>`; })();

const pageG = (() => { const p = PARTS[6]; return `<section class="page">${head(p)}
  <div class="maze">${svgMaze(maze, false)}</div></section>`; })();

const pageH = (() => { const p = PARTS[7]; return `<section class="page">${head(p)}
  ${svgHeli(legsH, scaleH)}</section>`; })();

const pageI = (() => { const p = PARTS[8]; return `<section class="page">${head(p)}
  <table>${linesI.map((l) => { const m = /^(\d+) (.*)$/.exec(l); return `<tr><td class="mono">${m ? m[1] : ''}</td><td class="mono big">${shift(m ? m[2] : l, 1)}</td></tr><tr><td></td><td style="height:30px;border-bottom:1px dashed #b7cba6"></td></tr>`; }).join('')}</table>
  <h3 style="margin-top:24px">Spiekbriefje</h3>
  <div class="abc">${Array.from({ length: 26 }, (_, k) => `<span>${String.fromCharCode(65 + k)}</span>`).join('')}</div>
  <div class="cols"><div><table><tr><th>Windrichting</th><th>Graden</th></tr>
  ${W8.map((w, k) => `<tr><td>${W8_LANG[w]} (${w})</td><td class="mono">${k * 45}°</td></tr>`).join('')}</table></div>
  </div>
</section>`; })();

writeFileSync(join(outDir, 'routeboekje.html'), doc('Routeboekje Speeltuin-hike', pageCover + pageA + pageB + pageDE + pageF + pageG + pageH + pageI));

// ---------- leidingversie ----------
function svgMap() {
  const r = A.route, lat0 = r[0].lat, k = Math.cos(rad(lat0));
  const xs = r.map((p) => p.lon * k), ys = r.map((p) => p.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const W = 1000, H = Math.round((W * (y1 - y0)) / (x1 - x0)), pad = 30;
  const X = (p) => (pad + ((p.lon * k - x0) / (x1 - x0)) * (W - 2 * pad)).toFixed(1);
  const Y = (p) => (pad + ((y1 - p.lat) / (y1 - y0)) * (H - 2 * pad)).toFixed(1);
  let s = `<svg viewBox="0 0 ${W} ${H}"><polyline points="${r.map((p) => `${X(p)},${Y(p)}`).join(' ')}" fill="none" stroke="#1d1d1b" stroke-width="3" stroke-opacity=".55"/>`;
  s += `<circle cx="${X(A.start)}" cy="${Y(A.start)}" r="11" fill="#284c3a"/><text x="${+X(A.start) + 14}" y="${+Y(A.start) + 5}" font-size="18" font-weight="700">START / FINISH</text>`;
  for (const c of CP) {
    const col = PART_COLORS[partOf(c.seq)];
    s += `<circle cx="${X(c)}" cy="${Y(c)}" r="9" fill="${col}" stroke="#fff" stroke-width="2"/><text x="${X(c)}" y="${+Y(c) - 12}" font-size="12" text-anchor="middle" fill="${col}" font-weight="700">${nr(c.seq)}</text>`;
  }
  return s + `<text x="${W - 40}" y="40" font-size="22" font-weight="700">N ↑</text></svg>`;
}
const techAnswer = (c) => {
  const pi = partOf(c.seq);
  if (pi === 4) { const l = legsE.find((x) => x.to.seq === c.seq); return l ? `${l.course}° · ${l.dist} m` : 'rotonde (geen eigen stap)'; }
  if (pi === 5) { const t = timesF.find((x) => x.c.seq === c.seq); const l = legsE.find((x) => x.to.seq === c.seq); return `${l ? `kompas ${l.course}° · ${l.dist} m; ` : ''}${String(t.h).padStart(2, '0')}:${String(t.m).padStart(2, '0')} → ${t.angle}° vanaf waar je vandaan komt (= ${t.course}°) ${svgKlok(t.h, t.m)}`; }
  if (pi === 1) { const g = windB.find((x) => x.cps.includes(c)); return `${g.w} (${W8.indexOf(g.w) * 45}°), teken ${g.label}: ${g.n} streepje${g.n > 1 ? 's' : ''}${g.extra ? ` (waarvan ${g.extra} kruispunt zonder checkpoint)` : ''}${g.sign && g.cps.at(-1) === c ? '; daarna doorlopen tot T-splitsing' : ''}`; }
  if (pi === 6) { const m = mazeSteps.find((x) => x.c === c); return `doolhof: ${m.out === 'D' ? 'RD' : m.out}`; }
  if (pi === 7) { const i = legsH.findIndex((l) => l.to === c); const g = mergeLegs(legsH).find((x) => x.nums.includes(nr(c.seq))); return `pijl ${nr(c.seq)}: ${legsH[i].course}° · ${legsH[i].dist} m (${(legsH[i].dist / scaleH).toFixed(1).replace('.', ',')} cm)${g.nums.length > 1 ? ` — getekend als één pijl "${g.nums.join(' en ')}"` : ''}`; }
  if (pi === 3) return `${c.sideLeft.length} links · ${c.sideRight.length} rechts`;
  if (pi === 2) return { L: 'kijkt links', R: 'kijkt rechts', D: 'kijkt omhoog' }[LRD(c.turn)];
  return '';
};
const leiding = `<section class="page">
  <h1>Speeltuin-hike — leidingversie</h1>
  <p>Route <b>${esc(A.name)}</b> uit de Hike Tracker: ${kmTot} km, ${CP.length} kruispunten (nummers = checkpointnummers in de app).
  Looptijd ca. 65 min puur lopen; reken met puzzelen op <b>1½ à 2 uur</b>.</p>
  <div class="legend">${PARTS.map((p, i) => `<span><i style="background:${PART_COLORS[i]}"></i>${p.id} ${esc(p.name)} (${nr(p.from)}–${nr(p.to)})</span>`).join('')}</div>
  <div class="map">${svgMap()}</div>
  <h2 class="sub">Opbouw</h2>
  <p>Makkelijk → uitdagend → weer makkelijker naar de finish (moe = makkelijk). Kompas nodig bij B, E en H; liniaal bij H. Print het boekje op 100% (niet 'passend maken'), anders klopt de schaal van de helikopterroute (1 cm = ${scaleH} m) niet.</p>
  <h2 class="sub">Materiaal per patrouille</h2>
  <p>Routeboekje (dubbelzijdig A4), potlood, plaatkompas, telefoon met Hike Tracker + powerbank, telefoonnummer leiding. In het donker: hesjes en zaklamp.</p>
  <h2 class="sub">Ter plekke controleren vóór de hike</h2>
  <div class="warn"><ul style="margin:0;padding-left:18px">${CHECK.map((s) => `<li>Kruispunt ${nr(s)}: ${esc(NOTES[s] ?? '')}</li>`).join('')}
  <li>Alle tekeningen tellen alleen de wegen/paden die de app als kruispunt telt (geen opritten, stoepen of privéterrein). Zie je ter plekke een extra paadje dat kinderen zullen meetellen, pas dan de tekening aan of zeg het bij de uitleg.</li>
  ${issues.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>
</section>
<section class="page"><h2>Uitleg bij de start (staat niet in het routeboekje)</h2>
  <p class="note">Het routeboekje bevat alleen de routes, geen uitleg. Neem dit vóór vertrek met de patrouilles door. Bladzijden = boekje Routetechnieken voor Scouts.</p>
  <table><tr><th>Deel</th><th>Techniek</th><th>Zo werkt het</th><th>Oplossing in het kort</th></tr>
  <tr><td>A</td><td>Kruispuntenroute (${PARTS[0].pdf})</td><td>Elk kruispunt getekend; je komt altijd van onderen aan; volg de rode pijl.</td><td>${cpsIn(PARTS[0]).map((c) => LRD(c.turn).replace('D', 'RD')).join(' ')}</td></tr>
  <tr><td>B</td><td>Bolletje-pijltje met windrichting (${PARTS[1].pdf})</td><td>Stokje = windrichting (noord boven), streepjes = aantal kruispunten. Bij elk kruispunt de weg die het meest die kant op gaat. Kompas nodig. Teken met dwarsbalk = rechtdoor lopen tot een T-splitsing of tot je niet verder kunt. Het getal bij een teken = kruispuntnummer(s).</td><td>${windB.map((g) => `${g.label}: ${g.w} × ${g.n}${g.sign ? ' → doorlopen tot T' : ''}`).join(' · ')}</td></tr>
  <tr><td>C</td><td>Ogenroute (${PARTS[2].pdf})</td><td>Ogen kijken links = linksaf, rechts = rechtsaf, omhoog = rechtdoor. Elk zijpaadje telt.</td><td>${cpsIn(PARTS[2]).map((c) => LRD(c.turn).replace('D', 'RD')).join(' ')}</td></tr>
  <tr><td>D</td><td>Stripkaart (${PARTS[3].pdf})</td><td>Lees van onder naar boven; streepjes = wegen die je laat liggen (links/rechts). Tel vanaf links met de klok mee.</td><td>${cpsIn(PARTS[3]).map((c) => LRD(c.turn).replace('D', 'RD')).join(' ')}</td></tr>
  <tr><td>E</td><td>Kompasroute (${PARTS[4].pdf})</td><td>Koers instellen, rood in het hok, afstand lopen (≈130 passen per 100 m). Begint aan de noordkant van de rotonde: over het voetpad om de rotonde heen en rechtdoor de Doude van Troostwijkstraat in. De laatste koers brengt je naar het eerste kruispunt van deel F.</td><td>${legsE.map((l) => `${l.course}°/${l.dist} m`).join(' · ')}</td></tr>
  <tr><td>F</td><td>Tijdenroute (${PARTS[5].pdf})</td><td>Teken de klok. Kleine wijzer = waar je vandaan komt, grote wijzer = de weg die je neemt. Houd het boekje zo dat de kleine wijzer naar de weg wijst waar je vandaan kwam; geen kompas nodig.</td><td>${timesF.map((t) => `${nr(t.c.seq)}: ${String(t.h).padStart(2, '0')}:${String(t.m).padStart(2, '0')} = ${LRD(norm(t.angle - 180)).replace('D', 'RD')}`).join(' · ')}</td></tr>
  <tr><td>G</td><td>Doolhof (${PARTS[6].pdf})</td><td>Los het doolhof op met potlood; schrijf bij elke splitsing op de goede weg L, R of RD. Volg dat lijstje bij de kruispunten.</td><td>${mazeSteps.map((m) => (m.out === 'D' ? 'RD' : m.out)).join(' ')}</td></tr>
  <tr><td>H</td><td>Helikopterroute (${PARTS[7].pdf})</td><td>Alle pijlen vanuit één punt, dikke pijl = noord. Koers meten met het kompas op het papier, lengte meten met liniaal (1 cm = ${scaleH} m). Het getal bij een pijl = het kruispunt waar die pijl naartoe gaat; loop ze op volgorde. Een pijl met twee nummers loop je twee keer.</td><td>${legsH.map((l) => `${l.course}°/${l.dist} m`).join(' · ')}</td></tr>
  <tr><td>I</td><td>Geheimschrift (${PARTS[8].pdf})</td><td>Elke letter is één plek opgeschoven; schuif terug (alfabetrij in het spiekbriefje). Het getal is het kruispuntnummer.</td><td>${linesI.map(esc).join(' · ')}</td></tr>
  </table>
</section>
<section class="page"><h2>Helikopterroute deel H (zoals in het boekje, 1:1)</h2>${svgHeli(legsH, scaleH)}
</section>
<section class="page"><h2>Antwoordsleutel per kruispunt</h2>
  <table><tr><th>Kp</th><th>Deel</th><th>m</th><th>Afslag</th><th>Weg erna</th><th>In het boekje</th></tr>
  ${CP.map((c) => `<tr><td class="mono">${nr(c.seq)}</td><td><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${PART_COLORS[partOf(c.seq)]}"></i> ${PARTS[partOf(c.seq)].id}</td><td class="mono">${c.d}</td>
    <td>${turnWord(c.turn)}${NOTES[c.seq] ? ' *' : ''}</td><td>${esc(c.outName ?? (c.arms[c.outIdx]?.hw === 'footway' ? 'voetpad' : c.arms[c.outIdx]?.hw === 'cycleway' ? 'fietspad' : ''))}</td><td>${techAnswer(c)}</td></tr>`).join('')}</table>
  <p class="note">* zie "Ter plekke controleren". Afstand (m) = afstand langs de route vanaf de start.</p>
  </section>
<section class="page"><h2>Doolhof deel G (oplossing)</h2><div class="maze">${svgMaze(maze, true)}</div>
  <p class="mono">${mazeSteps.map((m) => `${nr(m.c.seq)}: ${m.out === 'D' ? 'RD' : m.out}`).join(' · ')}</p>
  <h3>Geheimschrift deel I (opgelost)</h3><ul>${linesI.map((l) => `<li class="mono">${esc(l)}</li>`).join('')}</ul>
</section>`;
writeFileSync(join(outDir, 'leidingversie.html'), doc('Leidingversie Speeltuin-hike', leiding));
console.log('klaar', { issues, windB: windB.map((g) => `${g.w}×${g.cps.length}`), maze: mazeSteps.map((m) => m.out + '/' + m.stubs.join('')).join(' '), mazeAttempt: maze.attempt, legsE: legsE.map((l) => `${l.course}°/${l.dist}m→${nr(l.to.seq)}`) });
