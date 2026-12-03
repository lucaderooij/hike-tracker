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
const PARTS = [
  { id: 'A', from: 0, to: 10, name: 'Kruispuntenroute', level: 'makkelijk', pdf: 'blz. 19' },
  { id: 'B', from: 11, to: 21, name: 'Bolletje-pijltje', level: 'makkelijk', pdf: 'blz. 20-21' },
  { id: 'C', from: 22, to: 30, name: 'Ogenroute', level: 'makkelijk', pdf: 'blz. 14-15' },
  { id: 'D', from: 31, to: 39, name: 'Stripkaart (visgraat)', level: 'gemiddeld', pdf: 'blz. 22-23' },
  { id: 'E', from: 40, to: 46, name: 'Kompasroute', level: 'gemiddeld', pdf: 'blz. 26' },
  { id: 'F', from: 47, to: 58, name: 'Tijdenroute', level: 'uitdagend', pdf: 'blz. 31' },
  { id: 'G', from: 59, to: 69, name: 'Bolletje-pijltje met windrichting', level: 'uitdagend', pdf: 'blz. 26-27' },
  { id: 'H', from: 70, to: 79, name: 'Morseroute', level: 'gemiddeld', pdf: 'blz. 36-37' },
  { id: 'I', from: 80, to: 85, name: 'Geheimschrift naar de finish', level: 'makkelijk', pdf: 'blz. 35' },
];
const PART_COLORS = ['#2f6b47', '#b5542b', '#3a6ea5', '#8a5a9e', '#c28f1c', '#1f8a8a', '#a33b5b', '#5b6b2f', '#555'];
const partOf = (seq) => PARTS.findIndex((p) => seq >= p.from && seq <= p.to);
const cpsIn = (p) => CP.filter((c) => c.seq >= p.from && c.seq <= p.to);

// Handmatige aanvullingen waar OSM/routevorm alleen niet genoeg zegt (zie leidingversie "Controleren").
const NOTES = { // sleutels = seq (0-based), weergave = seq + 1
  0: 'Vanaf de speeltuin kom je via het voetpad bij het fietspad Voordijk; hier linksaf.',
  30: 'Handmatig geplaatst checkpoint: het zijpad staat niet in OpenStreetMap. Kinderen lopen hier rechtdoor; kijk of het zijpad goed zichtbaar is.',
  40: 'Rotonde Piet van Wijngaerdtlaan / Burgemeester des Tombeweg: de route loopt over het voetpad rechts (west) om de rotonde heen naar de zuidkant en steekt daarbij de Burgemeester des Tombeweg over.',
  41: 'Na de rotonde: scherp rechts een voetpad op (west).',
  42: 'Voetpaden achter de huizen; kruispunt 43 en 44 liggen maar 8 m uit elkaar.',
  43: 'Tweede van de twee korte voetpadkeuzes.',
  63: 'Slotplaats: de weg buigt hier; het fietspad rechts laten liggen.',
};
const CHECK = [0, 30, 40, 41, 42, 43, 63];

// ---------- SVG-tekeningen ----------
const P = (deg, r) => [+(Math.sin(rad(deg)) * r).toFixed(1), +(-Math.cos(rad(deg)) * r).toFixed(1)];
const ARROW = (id, color) => `<defs><marker id="${id}" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${color}"/></marker></defs>`;
const sideArms = (c) => c.arms.filter((_, k) => k !== c.inIdx && k !== c.outIdx);

/** Kruispuntenroute: wegen grijs, je komt van onderen, rode pijl = jouw weg. */
function svgKruispunt(c) {
  const roads = [180, ...sideArms(c).map((a) => a.rel), c.turn];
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
    ${sideArms(c).map((a) => { const [x, y] = P(a.rel, 18); return `<line x1="0" y1="0" x2="${x}" y2="${y}" stroke="#1d1d1b" stroke-width="3" stroke-linecap="round"/>`; }).join('')}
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
  const step = 62, h = cps.length * step + 110, cx = 110;
  const y = (i) => h - 40 - (i + 1) * step;
  let s = `<svg viewBox="0 0 220 ${h}" class="strip"><line x1="${cx}" y1="${h - 30}" x2="${cx}" y2="22" stroke="#1d1d1b" stroke-width="4"/>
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
  return `<svg viewBox="-34 -34 ${78 + n * 9 + 10} 68" class="wd"><circle r="9" fill="none" stroke="#1d1d1b" stroke-width="3"/>
    <line x1="0" y1="0" x2="${x}" y2="${y}" stroke="#1d1d1b" stroke-width="3" stroke-linecap="round"/>${ticks}
    <text x="-30" y="-24" class="lbl">${i}</text></svg>`;
}

/** Klok voor de leidingversie van de tijdenroute. */
function svgKlok(h, m) {
  const [hx, hy] = P((h % 12) * 30 + m * 0.5, 12), [mx, my] = P(m * 6, 18);
  return `<svg viewBox="-24 -24 48 48" class="klok"><circle r="21" fill="#fff" stroke="#1d1d1b" stroke-width="2"/>
    ${Array.from({ length: 12 }, (_, k) => { const [a, b] = P(k * 30, 17), [c2, d2] = P(k * 30, 20); return `<line x1="${a}" y1="${b}" x2="${c2}" y2="${d2}" stroke="#1d1d1b" stroke-width="1.5"/>`; }).join('')}
    <line x1="0" y1="0" x2="${hx}" y2="${hy}" stroke="#b5542b" stroke-width="3.5" stroke-linecap="round"/>
    <line x1="0" y1="0" x2="${mx}" y2="${my}" stroke="#3a6ea5" stroke-width="2" stroke-linecap="round"/></svg>`;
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
const MORSE = { A: '·−', B: '−···', C: '−·−·', D: '−··', E: '·', F: '··−·', G: '−−·', H: '····', I: '··', J: '·−−−', K: '−·−', L: '·−··', M: '−−', N: '−·', O: '−−−', P: '·−−·', Q: '−−·−', R: '·−·', S: '···', T: '−', U: '··−', V: '···−', W: '·−−', X: '−··−', Y: '−·−−', Z: '−−··' };
const shift = (s, k) => s.toUpperCase().replace(/[A-Z]/g, (ch) => String.fromCharCode(((ch.charCodeAt(0) - 65 + k + 26) % 26) + 65));

const issues = [];
// E: kompasroute — benen van kruispunt naar kruispunt (hemelsbreed); rotonde (40) wordt overgeslagen.
const legsE = [];
{
  const pts = [CP[39], ...cpsIn(PARTS[4]).filter((c) => c.seq !== 40)];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dy = (b.lat - a.lat) * 111320, dx = (b.lon - a.lon) * 111320 * Math.cos(rad(a.lat));
    legsE.push({ to: b, course: Math.round(((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360), dist: Math.round(Math.hypot(dx, dy)) });
  }
}
// F: tijdenroute
const timesF = cpsIn(PARTS[5]).map((c) => { const t = timeFor(c.outB); const chk = armClosest(c, t.course); if (!chk.ok) issues.push(`Tijdenroute kp ${nr(c.seq)}: tijd wijst niet eenduidig naar de goede weg`); return { c, ...t, chk }; });
// G: windrichting in groepjes
const windG = [];
for (const c of cpsIn(PARTS[6])) {
  const w = W8[Math.round(c.outB / 45) % 8];
  const chk = armClosest(c, W8.indexOf(w) * 45);
  if (!chk.ok) issues.push(`Windrichting kp ${nr(c.seq)}: ${w} kiest niet de goede weg`);
  const last = windG.at(-1);
  if (last && last.w === w) last.cps.push(c); else windG.push({ w, cps: [c] });
}
// H: morse
const morseH = cpsIn(PARTS[7]).map((c) => ({ c, l: LRD(c.turn) }));
// I: geheimschrift (letter opschuiven, 1 verder)
const linesI = cpsIn(PARTS[8]).map((c) => `${nr(c.seq)} ${turnWord(c.turn).toUpperCase()}`);
linesI.push('DAN DE SPEELTUIN IN DAAR IS DE FINISH');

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
svg.strip{height:640px;display:block;margin:0 auto}svg .lbl{font:13px "Atkinson Next",sans-serif;fill:#1d1d1b}svg .kpnr{font:12px "Atkinson Mono",monospace;fill:#55604f}
svg.wd{height:62px}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{border-bottom:1px solid #b7cba6;padding:5px 6px;text-align:left;vertical-align:top}
th{font-weight:700;background:#eef3e6}
.mono{font-family:"Atkinson Mono",monospace}.big{font-size:20px;letter-spacing:.04em}
.vink{display:inline-block;width:16px;height:16px;border:1.5px solid #1d1d1b;border-radius:3px;vertical-align:middle}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.note{font-size:13px;color:#5a5447}
.warn{background:#fbe9e2;border-left:4px solid #b5542b;padding:6px 10px;font-size:13px}
.map svg{width:100%;height:auto;padding:12px;border:1px solid #b7cba6;border-radius:8px;background:#fff}
.legend span{display:inline-block;margin:2px 10px 2px 0;font-size:13px}.legend i{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:4px;vertical-align:-1px}
`;
const doc = (title, body) => `<!DOCTYPE html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`;
const head = (p) => `<h2>Deel ${p.id} · ${esc(p.name)} <span class="tag ${p.level}">${p.level}</span></h2>
  <p class="note">Kruispunt ${nr(p.from)} t/m ${nr(p.to)} · uitleg in het boekje Routetechnieken, ${p.pdf}</p>`;

const kmTot = (A.total / 1000).toFixed(1).replace('.', ',');
const pageCover = `<section class="page">
  <h1>Speeltuin-hike Abcoude</h1>
  <p class="big">Routeboekje voor patrouille: ____________________</p>
  <p>Een rondje van <b>${kmTot} km</b> door Abcoude, van de speeltuin aan het Raadhuisplein terug naar de speeltuin.
  Onderweg kom je <b>${CP.length} kruispunten</b> tegen. De route is verdeeld in <b>9 delen</b>; elk deel gebruikt een andere routetechniek.
  Begin makkelijk, eindig als echte routekraker.</p>
  <table><tr><th>Deel</th><th>Techniek</th><th>Kruispunten</th><th>Niveau</th><th>Klaar</th></tr>
  ${PARTS.map((p) => `<tr><td>${p.id}</td><td>${esc(p.name)}</td><td>${nr(p.from)}–${nr(p.to)}</td><td>${p.level}</td><td><span class="vink"></span></td></tr>`).join('')}</table>
  <h2 class="sub">Wat neem je mee?</h2>
  <p>Dit boekje, een potlood, een <b>plaatkompas</b> (vanaf deel E), de telefoon met de Hike Tracker aan (scherm aan laten!) en het telefoonnummer van de leiding.</p>
  <h2 class="sub">Spelregels</h2>
  <ul>
    <li><b>Elk kruispunt telt</b>, ook een klein voetpad of fietspad. Je komt bij elke tekening <b>van onderen</b> aan.</li>
    <li>Streep elk kruispunt af als je het gehad hebt. Twijfel je? Loop terug naar het laatste kruispunt dat zeker klopte.</li>
    <li>Blijf bij elkaar, houd je aan de verkeersregels en steek alleen over waar het veilig is.</li>
    <li>Echt de weg kwijt? Stop, blijf samen, kijk in het boekje en bel zo nodig de leiding.</li>
  </ul>
  <h2 class="sub">Start</h2>
  <p>Loop vanaf het speeltuintje naar het voetpad en volg dat tot het fietspad (Voordijk). Daar is <b>kruispunt 1</b>: begin met deel A.</p>
</section>`;

const pageA = (() => { const p = PARTS[0]; return `<section class="page">${head(p)}
  <div class="uitleg"><ol><li>Houd het blad zo dat de weg waar je over loopt <b>onderaan</b> de tekening zit.</li>
  <li>Loop tot een kruispunt dat op de tekening lijkt. Tel de wegen: klopt het?</li><li>Volg de rode pijl en streep de tekening af.</li></ol></div>
  <div class="grid">${cpsIn(p).map((c) => `<div class="cell"><span class="n">${nr(c.seq)}</span>${svgKruispunt(c)}</div>`).join('')}</div></section>`; })();

const pageB = (() => { const p = PARTS[1]; return `<section class="page">${head(p)}
  <div class="uitleg"><ol><li>Lees van links naar rechts, net als een boek. Je komt bij elk bolletje <b>van onderen</b> aan.</li>
  <li>Het bolletje is het kruispunt, het <b>pijltje</b> is jouw weg. Een streepje zonder pijl is een weg die je laat liggen.</li>
  <li>Kloppen de streepjes met wat je ziet? Dan zit je goed.</li></ol></div>
  <div class="row">${cpsIn(p).map((c) => `<div class="it">${svgBolletje(c)}<br>${nr(c.seq)}</div>`).join('')}</div>
  ${pageC_inline()}</section>`; })();

function pageC_inline() {
  const p = PARTS[2];
  return `<div style="margin-top:22px">${head(p)}
  <div class="uitleg"><ol><li>Elk gezichtje hoort bij één kruispunt. Begin bij het eerste gezichtje.</li>
  <li>Kijken de ogen naar <b>links</b>? Ga linksaf. Naar <b>rechts</b>? Rechtsaf. Kijken ze <b>omhoog</b>? Rechtdoor.</li>
  <li>Bij dit soort routes telt elk kruispunt, ook een klein zijpaadje.</li></ol></div>
  <div class="row">${cpsIn(p).map((c) => `<div class="it">${svgOgen(c)}<br>${nr(c.seq)}</div>`).join('')}</div></div>`;
}

const pageD = (() => { const p = PARTS[3]; return `<section class="page">${head(p)}
  <div class="cols"><div>
  <div class="uitleg"><ol><li>Begin bij de stip <b>onderaan</b> en lees naar boven.</li>
  <li>De lijn is jouw route en is altijd recht getekend, ook als je in het echt een bocht maakt.</li>
  <li>De streepjes zijn wegen die je <b>laat liggen</b>: streepje links = weg links, streepje rechts = weg rechts.</li>
  <li>Handige regel: tel vanaf links met de klok mee. Sla zoveel wegen over als er streepjes links staan. De volgende weg is de jouwe.</li>
  <li>De grijze nummers zijn de kruispuntnummers.</li></ol></div>
  <p class="note">Bij het <b>einde</b> sta je bij een rotonde. Daar begint deel E.</p></div>
  <div>${svgStrip(cpsIn(p))}</div></div></section>`; })();

const pageEF = (() => { const pe = PARTS[4], pf = PARTS[5]; return `<section class="page">${head(pe)}
  <div class="uitleg"><ol><li>Stel je kompas in op de koers (draai de ring), houd het plat en draai <b>jezelf</b> tot de rode naald in het hok staat: rood in het hok.</li>
  <li>Loop de afstand. De koers is <b>hemelsbreed</b>: volg het pad dat het meest die kant op gaat.</li>
  <li>Je begint aan de noordkant van de rotonde. Loop over het <b>voetpad</b> om de rotonde heen, nooit over de rijbaan.</li>
  <li>Meet je pas: 100 meter is voor de meeste scouts ongeveer 130 passen.</li></ol></div>
  <table><tr><th>Stap</th><th>Koers</th><th>Afstand</th><th>Passen (ca.)</th><th>Kruispunt</th><th></th></tr>
  ${legsE.map((l, i) => `<tr><td>${i + 1}</td><td class="mono big">${l.course}°</td><td class="mono">${l.dist} m</td><td class="mono">${Math.round(l.dist * 1.3)}</td><td>${nr(l.to.seq)}</td><td><span class="vink"></span></td></tr>`).join('')}</table>
  <div style="margin-top:22px">${head(pf)}
  <div class="uitleg"><ol><li>Teken bij elke tijd een klok met wijzers. Bijvoorbeeld 01:30: kleine wijzer tussen 1 en 2, grote wijzer op 6.</li>
  <li>Zoek met je kompas het noorden en draai je tekening tot de <b>kleine wijzer naar het noorden</b> wijst.</li>
  <li>De <b>grote wijzer</b> wijst de kant aan die je op moet. Neem bij het kruispunt de weg die het meest die kant op gaat.</li>
  <li>Rekentruc: grote wijzer = minuten × 6°, kleine wijzer = uren × 30° + minuten × 0,5°. Grote min kleine = je koers (negatief? tel er 360 bij op).</li></ol></div>
  <table><tr><th>Kruispunt</th><th>Tijd</th><th>Teken hier je klok</th><th></th></tr>
  ${timesF.map((t) => `<tr><td>${nr(t.c.seq)}</td><td class="mono big">${String(t.h).padStart(2, '0')}:${String(t.m).padStart(2, '0')}</td><td style="height:52px;width:40%"></td><td><span class="vink"></span></td></tr>`).join('')}</table></div></section>`; })();

const pageG = (() => { const p = PARTS[6]; let i = 0; return `<section class="page">${head(p)}
  <div class="uitleg"><ol><li>Elke aanwijzing heeft twee delen: een rondje met een <b>stokje</b> (de windrichting, noord is boven) en <b>streepjes</b> (het aantal kruispunten).</li>
  <li>Zet de windrichting om in graden (zie het spiekbriefje) en kies bij het kruispunt met je kompas de weg die het meest die kant op gaat.</li>
  <li>Elk streepje is een kruispunt. Bij elk kruispunt kies je weer de weg in diezelfde richting.</li>
  <li>Bij het laatste streepje stop je met deze richting: daar begint de volgende aanwijzing. Overleg bij elk kruispunt samen!</li></ol></div>
  <div class="row" style="gap:14px 16px;align-items:center">${windG.map((g) => svgWind(g.w, g.cps.length, ++i)).join('<span style="font-size:22px">→</span>')}</div>
  <p class="note" style="margin-top:10px">Lees de aanwijzingen op volgorde 1, 2, 3 … Samen ${cpsIn(p).length} kruispunten (${nr(p.from)} t/m ${nr(p.to)}).</p>
  ${pageH_inline()}</section>`; })();

function pageH_inline() {
  const p = PARTS[7];
  return `<div style="margin-top:22px">${head(p)}
  <div class="uitleg"><ol><li>Bij elk kruispunt hoort één letter in morse. Zoek hem op in de morsetabel achterin.</li>
  <li><b>L</b> = linksaf · <b>R</b> = rechtsaf · <b>D</b> = rechtdoor ("door").</li><li>Schrijf eerst alle letters op en ga dan pas lopen.</li></ol></div>
  <table><tr><th>Kruispunt</th><th>Morse</th><th>Letter</th><th></th></tr>
  ${morseH.map((m) => `<tr><td>${nr(m.c.seq)}</td><td class="mono big">${MORSE[m.l]}</td><td style="width:70px"></td><td><span class="vink"></span></td></tr>`).join('')}</table></div>`;
}

const pageI = (() => { const p = PARTS[8]; return `<section class="page">${head(p)}
  <div class="uitleg"><ol><li>De laatste aanwijzingen zijn geheim. Elke letter is <b>één plek opgeschoven</b> in het alfabet (A werd B, B werd C …).</li>
  <li>Schuif elke letter één plek <b>terug</b>. Het getal is het kruispuntnummer, dat is niet versleuteld.</li><li>Ontcijfer eerst één woord: komt er een echt woord uit? Dan heb je de goede code.</li></ol></div>
  <table>${linesI.map((l) => { const m = /^(\d+) (.*)$/.exec(l); return `<tr><td class="mono">${m ? m[1] : ''}</td><td class="mono big">${shift(m ? m[2] : l, 1)}</td></tr><tr><td></td><td style="height:30px;border-bottom:1px dashed #b7cba6"></td></tr>`; }).join('')}</table>
  <h3 style="margin-top:24px">Spiekbriefje</h3>
  <div class="cols"><div><table><tr><th>Windrichting</th><th>Graden</th></tr>
  ${W8.map((w, k) => `<tr><td>${W8_LANG[w]} (${w})</td><td class="mono">${k * 45}°</td></tr>`).join('')}</table></div>
  <div><table><tr><th>Letter</th><th>Morse</th><th>Letter</th><th>Morse</th></tr>
  ${Array.from({ length: 13 }, (_, k) => { const a = String.fromCharCode(65 + k), b = String.fromCharCode(78 + k); return `<tr><td>${a}</td><td class="mono">${MORSE[a]}</td><td>${b}</td><td class="mono">${MORSE[b]}</td></tr>`; }).join('')}</table></div></div>
</section>`; })();

writeFileSync(join(outDir, 'routeboekje.html'), doc('Routeboekje Speeltuin-hike', pageCover + pageA + pageB + pageD + pageEF + pageG + pageI));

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
  if (pi === 5) { const t = timesF.find((x) => x.c.seq === c.seq); return `${String(t.h).padStart(2, '0')}:${String(t.m).padStart(2, '0')} → ${t.course}° ${svgKlok(t.h, t.m)}`; }
  if (pi === 6) { const g = windG.find((x) => x.cps.includes(c)); return `${g.w} (${W8.indexOf(g.w) * 45}°), groepje van ${g.cps.length}`; }
  if (pi === 7) return `${MORSE[LRD(c.turn)]} = ${LRD(c.turn)}`;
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
  <p>Makkelijk → uitdagend → weer makkelijker naar de finish (moe = makkelijk). Delen A–D zonder kompas; E–G met kompas; H–I met de tabellen achterin het boekje.</p>
  <h2 class="sub">Materiaal per patrouille</h2>
  <p>Routeboekje (dubbelzijdig A4), potlood, plaatkompas, telefoon met Hike Tracker + powerbank, telefoonnummer leiding. In het donker: hesjes en zaklamp.</p>
  <h2 class="sub">Ter plekke controleren vóór de hike</h2>
  <div class="warn"><ul style="margin:0;padding-left:18px">${CHECK.map((s) => `<li>Kruispunt ${nr(s)}: ${esc(NOTES[s] ?? '')}</li>`).join('')}
  <li>Alle tekeningen tellen alleen de wegen/paden die de app als kruispunt telt (geen opritten, stoepen of privéterrein). Zie je ter plekke een extra paadje dat kinderen zullen meetellen, pas dan de tekening aan of zeg het bij de uitleg.</li>
  ${issues.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>
</section>
<section class="page"><h2>Antwoordsleutel per kruispunt</h2>
  <table><tr><th>Kp</th><th>Deel</th><th>m</th><th>Afslag</th><th>Weg erna</th><th>In het boekje</th></tr>
  ${CP.map((c) => `<tr><td class="mono">${nr(c.seq)}</td><td><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${PART_COLORS[partOf(c.seq)]}"></i> ${PARTS[partOf(c.seq)].id}</td><td class="mono">${c.d}</td>
    <td>${turnWord(c.turn)}${NOTES[c.seq] ? ' *' : ''}</td><td>${esc(c.outName ?? (c.arms[c.outIdx]?.hw === 'footway' ? 'voetpad' : c.arms[c.outIdx]?.hw === 'cycleway' ? 'fietspad' : ''))}</td><td>${techAnswer(c)}</td></tr>`).join('')}</table>
  <p class="note">* zie "Ter plekke controleren". Afstand (m) = afstand langs de route vanaf de start.</p>
  <h3>Geheimschrift deel I (opgelost)</h3><ul>${linesI.map((l) => `<li class="mono">${esc(l)}</li>`).join('')}</ul>
</section>`;
writeFileSync(join(outDir, 'leidingversie.html'), doc('Leidingversie Speeltuin-hike', leiding));
console.log('klaar', { issues, windG: windG.map((g) => `${g.w}×${g.cps.length}`), legsE: legsE.map((l) => `${l.course}°/${l.dist}m→${nr(l.to.seq)}`) });
