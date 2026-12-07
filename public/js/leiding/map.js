import { TEAM_COLORS, TEAM_ON, TEAM_LETTER, TEAM_NAME, LEIDING_COLOR, KLEUR_VOLGORDE, checkpointVakjes } from '../shared/colors.js';
import { closeOnOutside } from '../shared/closeOnOutside.js';
import { formatAgo, formatPhone, formatDistance } from '../shared/format.js';
import { icon } from '../shared/icons.js';
import { checkpointStand, standTekst, kiesVormen, weergaveNaam } from '../shared/stand.js';
import { sorteerTeams } from './volgorde.js';
import { letOpReden } from '../shared/telefoonCheck.js';
import { bronLabel } from '../shared/bron.js';

const L = globalThis.L;
const SVGNS = 'http://www.w3.org/2000/svg';
const COLOR_ORDER = KLEUR_VOLGORDE;
const TRAIL_MS = 15 * 60 * 1000;
const STALE_MS = 2 * 60 * 1000;
// Kleuren als tokens (bospad.css staat op elke kaartpagina).
const INKT = 'var(--inkt)';
const AFGEKEURD = 'var(--afgekeurd)';
/** Witte ring om stippen op de kaart (bewust vast wit, los van het thema). */
export const WIT = '#fff';
const OP_DONKER = 'var(--team-op-donker)';

export const STATUS_LABELS = {
  pending: 'Nog niet', hit: 'Gehaald', skipped_open: 'Overgeslagen (open)',
  skipped_approved: 'Overgeslagen (goedgekeurd)', rejected: 'Afgekeurd',
};

/** Ronde 6 Taak 8: statussen die leiding niet zelf kiest (niet in legenda of keuzelijst). */
export const EXTRA_LABELS = { wacht_op_post: 'Wacht op post' };

let patternSeq = 0;
const el = (tag, attrs = {}) => {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
};
const hexOf = (color) => TEAM_COLORS[color] ?? LEIDING_COLOR;
// Vakjes (K10): één taartpunt per meedoend team, met de klok mee vanaf 12 uur (checkpointVakjes in shared/colors.js).
const R = 18;
const punt = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [22 + r * Math.cos(a), 22 + r * Math.sin(a)]; };
const rnd = (x) => Math.round(x * 100) / 100;
function vakPad(start, eind) {
  const [x1, y1] = punt(start, R); const [x2, y2] = punt(eind, R);
  return `M22 22 L${rnd(x1)} ${rnd(y1)} A${R} ${R} 0 ${eind - start > 180 ? 1 : 0} 1 ${rnd(x2)} ${rnd(y2)} Z`;
}

function hatch(defs, color) {
  const id = `ht-hatch-${++patternSeq}`;
  const pat = el('pattern', { id, patternUnits: 'userSpaceOnUse', width: 5, height: 5, patternTransform: 'rotate(45)' });
  pat.append(el('rect', { width: 5, height: 5, fill: WIT }), el('rect', { width: 2.4, height: 5, fill: color }));
  defs.append(pat);
  return `url(#${id})`;
}
function fillFor(defs, status, hex) {
  if (status === 'hit' || status === 'skipped_approved') return hex;
  if (status === 'skipped_open') return hatch(defs, hex);
  return WIT; // pending, rejected
}
/** Vink / kruis rond (x,y) met halve maat s. */
function mark(svg, status, x, y, s, color) {
  const w = s * 0.62;
  if (status === 'skipped_approved') svg.append(el('path', { d: `M${x - s} ${y} l${s * 0.72} ${s * 0.72} l${s * 1.28} -${s * 1.42}`, fill: 'none', stroke: TEAM_ON[color] ?? WIT, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  if (status === 'rejected') svg.append(el('path', { d: `M${x - s} ${y - s} l${2 * s} ${2 * s} m0 -${2 * s} l-${2 * s} ${2 * s}`, stroke: AFGEKEURD, 'stroke-width': w * 1.1, 'stroke-linecap': 'round' }));
}
function frame(svg, defs) {
  svg.append(defs, el('circle', { cx: 22, cy: 22, r: 21, fill: INKT, opacity: 0.18 }));
}
function wrap(svg, seq) {
  const box = document.createElement('div'); box.className = 'ht-cp';
  const nr = document.createElement('span'); nr.className = 'ht-cp__nr'; nr.textContent = String(seq + 1);
  box.append(svg, nr);
  return box;
}

/** Marker "Alle teams": één vak per meedoend team (vaste volgorde, K10) + nummer-pil. Geeft een div.ht-cp terug. */
export function allTeamsSvg(seq, teams, statusOf) {
  const svg = el('svg', { viewBox: '0 0 44 44', 'aria-hidden': 'true' }); const defs = el('defs');
  frame(svg, defs);
  const vakken = checkpointVakjes(teams);
  if (!vakken.length) svg.append(el('circle', { cx: 22, cy: 22, r: R, fill: 'var(--vlak-diep)' }));
  const s = vakken.length > 4 ? 2.6 : vakken.length > 1 ? 3.5 : 7;
  for (const v of vakken) {
    const st = statusOf(v.team.id) ?? 'pending';
    const fill = fillFor(defs, st, hexOf(v.kleur));
    if (vakken.length === 1) svg.append(el('circle', { cx: 22, cy: 22, r: R, fill }));
    else svg.append(el('path', { d: vakPad(v.start, v.eind), fill }));
    const [mx, my] = vakken.length === 1 ? [22, 22] : punt((v.start + v.eind) / 2, R * 0.55);
    mark(svg, st, mx, my, s, v.kleur);
  }
  svg.append(el('circle', { cx: 22, cy: 22, r: R, fill: 'none', stroke: INKT, 'stroke-width': 2 }));
  if (vakken.length > 1) {
    const d = vakken.map((v) => { const [x, y] = punt(v.start, R); return `M22 22L${rnd(x)} ${rnd(y)}`; }).join('');
    svg.append(el('path', { d, stroke: INKT, 'stroke-width': 1, opacity: 0.35 }));
  }
  return wrap(svg, seq);
}

/** Marker filtermodus: het vak van één team als volle cirkel. */
export function filterSvg(seq, status, color = 'blauw') {
  const svg = el('svg', { viewBox: '0 0 44 44', 'aria-hidden': 'true' }); const defs = el('defs');
  frame(svg, defs);
  svg.append(el('circle', { cx: 22, cy: 22, r: 18, fill: fillFor(defs, status, hexOf(color)), stroke: INKT, 'stroke-width': 2 }));
  mark(svg, status, 22, 22, 7, color);
  return wrap(svg, seq);
}

/**
 * Ronde 2 Taak 16 (wedstrijdmodus): checkpoint als pil "nummer · 12 van 32" (bospad .ht-cp-stand), geen vakjes of kleuren.
 * stand = {x, y} uit checkpointStand (shared/stand.js). Geeft een div.ht-cp-stand terug.
 */
export function standEl(seq, stand, vorm = 'vol') {
  const box = document.createElement('div');
  box.className = `ht-cp-stand${stand.y > 0 && stand.x === stand.y ? ' ht-cp-stand--alle' : ''}${vorm !== 'vol' ? ` ht-cp-stand--${vorm}` : ''}`;
  const pil = document.createElement('span'); pil.className = 'ht-cp-stand__pil';
  if (vorm !== 'stip') {
    // fix 1: 'compact' (onder zoom 17) toont "12/32"; 'stip' (botst met een ander label) alleen een stip, tik → pop-up.
    const nr = document.createElement('span'); nr.className = 'ht-cp-stand__nr'; nr.textContent = String(seq + 1);
    const tekst = document.createElement('span'); tekst.textContent = vorm === 'compact' ? `${stand.x}/${stand.y}` : standTekst(stand);
    pil.append(nr, tekst);
  }
  box.append(pil);
  box.setAttribute('aria-label', `Checkpoint ${seq + 1}: ${standTekst(stand)} gehaald`);
  return box;
}
/** Leaflet-icoon voor standEl: 0×0 op het punt, de pil staat er met CSS gecentreerd overheen (app.css .cp-stand-icon). */
export const standIcon = (seq, stand, vorm = 'vol') => L.divIcon({ html: standEl(seq, stand, vorm), className: 'cp-icon cp-stand-icon',
  iconSize: [0, 0], iconAnchor: [0, 0], popupAnchor: [0, -18] });
/** Uitleg bij de stand-labels in de wedstrijdmodus. */
export const STAND_UITLEG = '"12 van 32": 12 patrouilles hebben dit checkpoint gehaald, van de 32 die meedoen. Groen: allemaal gehaald.';

/** Uitleg bij de vakjes, op de meedoende teams (K10). */
export function vakjesUitleg(teams, { filter = true } = {}) {
  const v = checkpointVakjes(teams);
  if (v.length === 0) return 'Nog geen patrouilles.';
  if (v.length === 1) return `Eén patrouille (${TEAM_NAME[v[0].kleur] ?? v[0].team.name}): de hele cirkel.`;
  const namen = v.map((x) => (TEAM_NAME[x.kleur] ?? x.team.name).toLowerCase());
  return `Eén vakje per patrouille. ${namen[0][0].toUpperCase() + namen[0].slice(1)} begint bovenaan, dan ${namen.slice(1).join(', ')} (met de klok mee).${filter ? ' Filter op één team: hele cirkel.' : ''}`;
}

export function legendControl(getTeams, { filter = true, wedstrijd = false } = {}) {
  const ctl = L.control({ position: 'bottomleft' });
  ctl.onAdd = () => {
    const box = L.DomUtil.create('details', 'legend');
    L.DomEvent.disableClickPropagation(box);
    closeOnOutside(box);
    const sum = document.createElement('summary'); sum.textContent = 'Legenda'; box.append(sum);
    const ul = document.createElement('ul');
    ctl.vul = (teams, { wedstrijd = false } = {}) => {
    ul.replaceChildren();
    if (wedstrijd) {
      // Taak 16: geen kleurvakjes in de wedstrijdmodus; één voorbeeld-label met uitleg.
      const li = document.createElement('li'); li.className = 'legend__noot';
      li.textContent = STAND_UITLEG; ul.append(li);
      return;
    }
    const echt = teams ?? [];
    const all = echt.length ? echt : COLOR_ORDER.slice(0, 4).map((color, id) => ({ id, color }));
    for (const st of Object.keys(STATUS_LABELS)) {
      const li = document.createElement('li');
      const a = allTeamsSvg(0, all, () => st); a.classList.add('ht-cp--legenda'); a.querySelector('.ht-cp__nr').remove();
      const span = document.createElement('span'); span.textContent = STATUS_LABELS[st];
      li.append(a, span); ul.append(li);
    }
    const note = document.createElement('li'); note.className = 'legend__noot';
    note.textContent = vakjesUitleg(echt, { filter });
    ul.append(note);
    };
    ctl.vul(getTeams?.(), { wedstrijd });
    box.append(ul);
    return box;
  };
  return ctl;
}

/** Teamlabel-pil (teamkleur + letter + naam); ook gebruikt door hike-detail. */
export function tooltipEl(name, color) {
  const s = document.createElement('span'); s.className = 'team-label';
  const bg = color ? hexOf(color) : LEIDING_COLOR;
  s.style.background = bg; s.style.color = color ? (TEAM_ON[color] ?? OP_DONKER) : OP_DONKER;
  if (color && TEAM_LETTER[color]) { const b = document.createElement('b'); b.className = 'team-label__letter'; b.textContent = TEAM_LETTER[color]; s.append(b); }
  s.append(document.createTextNode(name ?? ''));
  return s;
}

export function createMap(container) {
  const map = L.map(container, { zoomControl: true });
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, className: 'osm-laag', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers',
  }).addTo(map);
  const pdok = L.tileLayer('https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg', {
    maxZoom: 19, attribution: 'Luchtfoto &copy; <a href="https://www.pdok.nl">PDOK</a>',
  });
  L.control.layers({ 'Kaart (OSM)': osm, 'Luchtfoto (PDOK)': pdok }).addTo(map);
  const legenda = legendControl(); legenda.addTo(map);
  let legendaSleutel = null; // null: eerste renderCheckpoints vult altijd (ook bij 0 teams)
  map.setView([52.24, 4.98], 13);

  const routeLayer = L.layerGroup().addTo(map);
  const trailLayer = L.layerGroup().addTo(map);
  const cpLayer = L.layerGroup().addTo(map);
  // Stippen boven de checkpoint-iconen (markerPane = 600).
  map.createPane('dots').style.zIndex = 620;
  const dotLayer = L.layerGroup().addTo(map);

  const teams = new Map(); // id -> {team, statuses, marker, trail, points:[[lat,lon,ts]], ts}
  const leiding = new Map(); // naam -> {marker, ts}
  let checkpoints = []; let cpMarkers = []; let filter = null; let fitted = false;
  // Ronde 2 Taak 16: wedstrijdmodus (settings.wedstrijd). Alles hieronder dat ervan afhangt, valt in de gewone modus weg.
  let wedstrijd = false;
  let sporenCanvas = null; // één canvas voor alle sporen in de wedstrijdmodus (100+ lijnen)
  const modus = () => ({ settings: { wedstrijd } }); // voor weergaveNaam/sorteerTeams
  /** Wedstrijdmodus aan/uit; vóór setCheckpoints/updateTeam aanroepen (main.js doet dat bij elke load). */
  function setWedstrijd(on) {
    on = !!on;
    if (on === wedstrijd) return;
    wedstrijd = on;
    legendaSleutel = null; // legenda opnieuw vullen
  }
  const spoorKleur = () => getComputedStyle(document.documentElement).getPropertyValue('--inkt-zacht').trim() || LEIDING_COLOR;

  const teamList = () => [...teams.values()].map((t) => t.team);

  let overrideHandler = null;
  /** Selectbox voor handmatige checkpointstatus (Task 21); '' = automatisch. */
  function overrideSelect(teamId, seq, current) {
    const sel = document.createElement('select');
    sel.className = 'cp-override'; sel.setAttribute('aria-label', 'Status wijzigen');
    const opts = [['', 'Status wijzigen…'], ...Object.entries(STATUS_LABELS), ['auto', 'Automatisch']];
    for (const [v, l] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = l; sel.append(o); }
    sel.value = '';
    sel.addEventListener('change', () => {
      const v = sel.value; if (!v) return;
      overrideHandler(teamId, seq, v === 'auto' ? null : v);
    });
    return sel;
  }
  function setOverrideHandler(fn) { overrideHandler = fn; }
  // Uitbreiding Taak 10b: "Route op deze kaart" in de team-pop-up roept deze handler aan (main.js).
  let navigateHandler = null;
  function setNavigateHandler(fn) { navigateHandler = fn; }

  // Ronde 5 Taak 8 (I16): " (na controle)" achter een checkpoint dat via een voorstel is afgestreept.
  const bronTekst = (teamId, seq) => { const l = bronLabel(teams.get(teamId)?.bronnen?.[seq]); return l ? ` (${l})` : ''; };
  function popupFor(cp) {
    const box = document.createElement('div'); box.className = 'cp-popup';
    const h = document.createElement('h3'); h.textContent = `Checkpoint ${cp.seq + 1}`; box.append(h);
    const ul = document.createElement('ul');
    if (wedstrijd) {
      // Taak 16: stand bovenaan, daarna per patrouille (op nummer) de status en de handmatige keuze.
      const lijst = sorteerTeams(teamList(), modus());
      const p = document.createElement('p'); p.className = 'cp-popup__stand';
      p.textContent = `${standTekst(checkpointStand(lijst, (id) => teams.get(id)?.statuses?.[cp.seq]))} gehaald`;
      box.append(p);
      for (const team of lijst) {
        const st = teams.get(team.id)?.statuses?.[cp.seq] ?? 'pending';
        const li = document.createElement('li');
        const txt = document.createElement('span'); txt.textContent = `${weergaveNaam(team, modus())}: ${(STATUS_LABELS[st] ?? EXTRA_LABELS[st] ?? st).toLowerCase()}${bronTekst(team.id, cp.seq)}`;
        li.append(txt);
        if (overrideHandler) li.append(overrideSelect(team.id, cp.seq, st));
        ul.append(li);
      }
    }
    for (const col of wedstrijd ? [] : COLOR_ORDER) {
      for (const t of teams.values()) {
        if (t.team.color !== col) continue;
        const st = t.statuses?.[cp.seq] ?? 'pending';
        const li = document.createElement('li');
        const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = hexOf(col);
        const txt = document.createElement('span'); txt.textContent = `${t.team.name}: ${STATUS_LABELS[st] ?? EXTRA_LABELS[st] ?? st}${bronTekst(t.team.id, cp.seq)}`;
        li.append(dot, txt);
        if (overrideHandler) li.append(overrideSelect(t.team.id, cp.seq, st));
        ul.append(li);
      }
    }
    if (!ul.children.length) { const li = document.createElement('li'); li.textContent = 'Geen teams'; ul.append(li); }
    box.append(ul);
    return box;
  }

  const standOf = (cp) => checkpointStand(teamList(), (id) => teams.get(id)?.statuses?.[cp.seq]);
  function iconFor(cp) {
    if (wedstrijd) return standIcon(cp.seq, standOf(cp), cpVorm.get(cp.seq) ?? 'stip');
    if (filter) {
      const t = [...teams.values()].find((x) => x.team.color === filter);
      return L.divIcon({ html: filterSvg(cp.seq, t?.statuses?.[cp.seq] ?? 'pending', filter), className: 'cp-icon', iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -20] });
    }
    const svg = allTeamsSvg(cp.seq, teamList(), (id) => teams.get(id)?.statuses?.[cp.seq]);
    return L.divIcon({ html: svg, className: 'cp-icon', iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -20] });
  }

  function renderCheckpoints() {
    if (wedstrijd && !plaatsen) { plaatsen = true; try { plaatsLabels(true); } finally { plaatsen = false; } }
    const sleutel = wedstrijd ? 'wedstrijd' : teamList().map((t) => `${t.id}:${t.color}`).sort().join(',');
    if (sleutel !== legendaSleutel && legenda.vul) { legendaSleutel = sleutel; legenda.vul(teamList(), { wedstrijd }); }
    cpMarkers.forEach((m, i) => {
      if (wedstrijd) {
        // Taak 16: label alleen opnieuw bouwen als de tekst verandert (100+ teams, veel progress-events).
        const s = standOf(checkpoints[i]); const vorm = cpVorm.get(checkpoints[i].seq) ?? 'stip';
        const k = `${s.x}/${s.y}|${vorm}`;
        if (m.standSleutel !== k) { m.standSleutel = k; m.setIcon(standIcon(checkpoints[i].seq, s, vorm)); }
        // fix 1: open pop-up alleen bijwerken als de statussen van dít checkpoint veranderen; scrollpositie blijft.
        const st = teamList().map((t) => `${t.id}:${teams.get(t.id)?.statuses?.[checkpoints[i].seq] ?? ''}`).join(',');
        if (m.popupSleutel === st) return;
        // Eindreview: de sleutel pas zetten na een gelukte update. Heeft de select de focus (net een override gekozen),
        // dan nu niet bijwerken en de sleutel laten staan, zodat de volgende ronde de pop-up alsnog ververst.
        if (m.isPopupOpen()) {
          if (m.getPopup().getElement()?.contains(document.activeElement)) return;
          const lijst = m.getPopup().getElement()?.querySelector('.cp-popup ul'); const top = lijst?.scrollTop ?? 0;
          m.getPopup().update();
          const nieuw = m.getPopup().getElement()?.querySelector('.cp-popup ul'); if (nieuw) nieuw.scrollTop = top;
        }
        m.popupSleutel = st;
        return;
      } else m.setIcon(iconFor(checkpoints[i]));
      // Niet herbouwen terwijl de leiding een status kiest (select heeft focus).
      if (m.isPopupOpen() && !m.getPopup().getElement()?.contains(document.activeElement)) m.getPopup().update(); // inhoud is een functie: opnieuw opbouwen
    });
  }

  function setRoute(points) {
    routeLayer.clearLayers();
    const latlngs = (points ?? []).map((p) => (Array.isArray(p) ? [p[0], p[1]] : [p.lat, p.lon]));
    if (!latlngs.length) return;
    const line = L.polyline(latlngs, { color: getComputedStyle(document.documentElement).getPropertyValue('--den').trim(), weight: 4, opacity: 0.9 }).addTo(routeLayer);
    if (!fitted) { map.fitBounds(line.getBounds(), { padding: [20, 20] }); fitted = true; }
  }

  function setCheckpoints(cps) {
    cpLayer.clearLayers();
    checkpoints = [...(cps ?? [])].sort((a, b) => a.seq - b.seq);
    cpMarkers = checkpoints.map((cp) => {
      const m = L.marker([cp.lat, cp.lon], { icon: iconFor(cp), zIndexOffset: -100, keyboard: false });
      if (wedstrijd) { const s = standOf(cp); m.standSleutel = `${s.x}/${s.y}|${cpVorm.get(cp.seq) ?? 'stip'}`; }
      m.bindPopup(() => popupFor(cp));
      return m.addTo(cpLayer);
    });
  }

  // ---- fix 1 (wedstrijdmodus): labelvorm per checkpoint, alleen bij zoomend/moveend/nieuwe stand (niet per positie) ----
  const cpVorm = new Map(); // seq -> 'vol' | 'compact' | 'stip'
  let vormSleutel = '';
  let plaatsen = false;
  /** binnen = aangeroepen vanuit renderCheckpoints (dat tekent daarna zelf). */
  function plaatsLabels(binnen = false) {
    if (!wedstrijd || !checkpoints.length) return;
    const zoom = map.getZoom();
    const items = checkpoints.map((cp) => { const p = map.latLngToContainerPoint([cp.lat, cp.lon]); return { seq: cp.seq, stand: standOf(cp), px: p.x, py: p.y }; });
    const vormen = kiesVormen(items, zoom);
    const sleutel = vormen.join('');
    items.forEach((it, i) => cpVorm.set(it.seq, vormen[i]));
    if (sleutel !== vormSleutel) { vormSleutel = sleutel; if (!binnen) renderCheckpoints(); }
  }
  map.on('zoomend moveend', () => plaatsLabels());

  function setTeamFilter(color) { filter = color || null; renderCheckpoints(); }

  function applyStale(marker, ts) {
    const stale = Date.now() - ts > STALE_MS;
    if (marker.nrStip) { // Taak 16: nummerstip (L.marker) i.p.v. circleMarker
      if (marker.oud !== stale) { marker.oud = stale; marker.getElement()?.firstElementChild?.classList.toggle('ht-nrstip--oud', stale); }
      return;
    }
    marker.setStyle({ fillOpacity: stale ? 0.35 : 1, opacity: stale ? 0.4 : 1 });
    marker.getTooltip()?.getElement()?.classList.toggle('stale', stale);
  }

  function prune(t) {
    const cut = Math.max(Date.now(), t.ts) - TRAIL_MS;
    t.points = t.points.filter((p) => p[2] >= cut);
    t.trail.setLatLngs(t.points.map((p) => [p[0], p[1]]));
  }

  /** Taak 16: neutrale stip met het wedstrijdnummer erin (bospad .ht-nrstip); 0×0 op het punt, CSS centreert. */
  function nrStipIcon(naam) {
    const s = document.createElement('span'); s.className = 'ht-nrstip'; s.textContent = String(naam ?? '');
    return L.divIcon({ html: s, className: 'nrstip-icon', iconSize: [0, 0], iconAnchor: [0, 0] });
  }

  let bulk = false;
  /** Meerdere updates bundelen: checkpoints worden pas aan het eind één keer getekend. */
  function batch(fn) {
    bulk = true;
    try { fn(); } finally {
      bulk = false; renderCheckpoints();
      // Na herladen (bv. socket-reconnect): eerder open pop-up terugzetten als die persoon nog een stip heeft.
      const re = reopenAfterReset; reopenAfterReset = null;
      if (re) openPersonPopup(re.kind, re.id);
    }
  }

  function updateTeam(team) {
    let t = teams.get(team.id);
    if (!t) {
      // Taak 16: in de wedstrijdmodus alle sporen op één canvas (geen 100+ losse SVG-paden), dun en neutraal.
      if (wedstrijd) sporenCanvas ??= L.canvas({ padding: 0.2 });
      const opts = wedstrijd ? { weight: 2, opacity: 0.45, renderer: sporenCanvas, interactive: false } : { weight: 4, opacity: 0.6 };
      t = { team: { id: team.id }, statuses: [], marker: null, trail: L.polyline([], opts).addTo(trailLayer), points: [], ts: 0 };
      teams.set(team.id, t);
    }
    if (team.name != null) t.team.name = team.name;
    if (team.color != null) t.team.color = team.color;
    if (wedstrijd) {
      t.trail.setStyle({ color: spoorKleur() });
      if (t.marker && t.marker.nrNaam !== t.team.name) { t.marker.nrNaam = t.team.name; t.marker.setIcon(nrStipIcon(t.team.name)); t.marker.oud = undefined; }
    } else {
      const hex = hexOf(t.team.color);
      t.trail.setStyle({ color: hex });
      if (t.marker) { t.marker.setStyle({ fillColor: hex }); t.marker.setTooltipContent(personLabel('team', team.id, t.team.name, t.team.color)); }
    }
    if (team.statuses) t.statuses = team.statuses;
    if (team.bronnen) t.bronnen = team.bronnen;
    if (team.contacts) t.contacts = team.contacts;
    if (team.lastFix) updateTeamPosition(team.id, team.lastFix);
    if (!bulk) renderCheckpoints();
  }

  /** Spoor vullen met historische fixes [[lat,lon,ts]] (bijv. uit /tracks). */
  function seedTrail(teamId, fixes) {
    const t = teams.get(teamId); if (!t) return;
    const seen = new Set(t.points.map((p) => p[2]));
    t.points = [...t.points, ...(fixes ?? []).filter((f) => !seen.has(f[2]))].sort((a, b) => a[2] - b[2]);
    prune(t);
  }

  function updateTeamPosition(teamId, fix) {
    const t = teams.get(teamId); if (!t || fix?.lat == null) return;
    if (fix.ts < t.ts) return; // ouder dan de huidige positie
    const hex = hexOf(t.team.color);
    if (!t.marker && wedstrijd) {
      // Taak 16: één neutrale nummerstip per team; daarna alleen setLatLng (niets opnieuw bouwen per update).
      t.marker = L.marker([fix.lat, fix.lon], { pane: 'dots', icon: nrStipIcon(t.team.name), keyboard: true, title: weergaveNaam(t.team, modus()) }).addTo(dotLayer);
      t.marker.nrStip = true; t.marker.nrNaam = t.team.name;
      makeClickable(t.marker, 'team', teamId);
    } else if (!t.marker) {
      t.marker = L.circleMarker([fix.lat, fix.lon], { pane: 'dots', radius: 9, color: WIT, weight: 3, fillColor: hex, fillOpacity: 1 })
        .bindTooltip(personLabel('team', teamId, t.team.name, t.team.color), { permanent: true, direction: 'right', offset: [10, 0] })
        .addTo(dotLayer);
      makeClickable(t.marker, 'team', teamId);
    } else t.marker.setLatLng([fix.lat, fix.lon]);
    t.ts = fix.ts;
    movePerson('team', teamId);
    if (!t.points.length || t.points[t.points.length - 1][2] !== fix.ts) t.points.push([fix.lat, fix.lon, fix.ts]);
    prune(t);
    applyStale(t.marker, t.ts);
  }

  /** phone/telefoon: undefined = ongewijzigd laten, null = geen nummer bekend / geen telefoonvlag (Ronde 4 Taak 2). */
  function updateLeidingPosition(name, fix, phone, telefoon) {
    if (fix?.lat == null) return;
    let l = leiding.get(name);
    if (l && telefoon !== undefined) { l.telefoon = telefoon; if (openPerson?.kind === 'leiding' && openPerson.id === name) refreshAgo(); }
    if (l && phone !== undefined && phone !== l.phone) { l.phone = phone; refreshPerson('leiding', name); }
    if (l && fix.ts < l.ts) return;
    if (!l) {
      const marker = L.circleMarker([fix.lat, fix.lon], { pane: 'dots', radius: 7, color: WIT, weight: 2, fillColor: LEIDING_COLOR, fillOpacity: 1 })
        .bindTooltip(personLabel('leiding', name, name, null), { permanent: true, direction: 'right', offset: [8, 0] })
        .addTo(dotLayer);
      l = { marker, ts: 0, phone: phone ?? null, telefoon: telefoon ?? null }; leiding.set(name, l);
      makeClickable(marker, 'leiding', name);
    } else l.marker.setLatLng([fix.lat, fix.lon]);
    l.ts = fix.ts;
    movePerson('leiding', name);
    applyStale(l.marker, l.ts);
    toonEigenLeiding(); // tijdens volgen alleen de stip "Jij", niet ook de eigen leidingstip
  }

  // ---- Persoon-pop-up (Uitbreiding Taak 9): naam, nummer(s), Bel; Taak 10 voegt acties toe ----
  const personPopup = L.popup({ closeButton: false, autoClose: true, closeOnClick: false, closeOnEscapeKey: false,
    className: 'person-popup-wrap', offset: [0, -6], maxWidth: 300, minWidth: 220 });
  let openPerson = null; // { kind, id }
  let agoTimer = null;
  let reopenAfterReset = null;
  let returnFocus = null; // { kind, id } bij openen via toetsenbord
  let dirty = false; // contactupdate gemist omdat er focus in de pop-up stond
  const isPerson = (target) => target instanceof Element && target.closest('[data-person]');

  /** Contactregel; name = null laat de naam weg (leiding-pop-up: naam staat al in de kop, F1). */
  function contactRow(name, phone, belNaam = name) {
    const li = document.createElement('li'); li.className = 'person-popup__contact';
    const txt = document.createElement('div'); txt.className = 'person-popup__tekst';
    if (name != null) { const n = document.createElement('span'); n.className = 'person-popup__naam'; n.textContent = name; txt.append(n); }
    if (phone) {
      const nr = document.createElement('span'); nr.className = 'person-popup__nr'; nr.textContent = formatPhone(phone);
      txt.append(nr); li.append(txt);
      const a = document.createElement('a'); a.className = 'ht-btn ht-btn--primair person-popup__bel';
      a.href = `tel:${phone}`; a.textContent = 'Bel'; a.setAttribute('aria-label', `Bel ${belNaam ?? ''}`.trim());
      li.append(a);
    } else {
      const g = document.createElement('span'); g.className = 'person-popup__geen'; g.textContent = 'Geen telefoonnummer bekend';
      txt.append(g); li.append(txt);
    }
    return li;
  }

  /** Bouwt de inhoud: kop (naam + ×), contacten, "laatste update", en een lege .person-popup__acties voor extra knoppen. */
  function personContent(kind, id) {
    const p = kind === 'team' ? teams.get(id) : leiding.get(id);
    const box = document.createElement('div'); box.className = 'person-popup'; box.dataset.kind = kind;
    const head = document.createElement('div'); head.className = 'person-popup__kop';
    const h = document.createElement('h3'); h.textContent = kind === 'team' ? weergaveNaam(p.team, modus()) : id;
    const x = document.createElement('button'); x.type = 'button'; x.className = 'ht-icoonknop person-popup__sluit';
    x.setAttribute('aria-label', 'Sluiten'); x.textContent = '×';
    x.addEventListener('click', () => closePersonPopup());
    head.append(h, x);
    const ul = document.createElement('ul'); ul.className = 'person-popup__lijst';
    if (kind === 'team') {
      if (p.contacts?.length) for (const c of p.contacts) ul.append(contactRow(c.name, c.phone));
      else { const li = document.createElement('li'); li.className = 'person-popup__geen'; li.textContent = 'Geen telefoonnummer bekend'; ul.append(li); }
    } else ul.append(contactRow(null, p.phone, id));
    const ago = document.createElement('p'); ago.className = 'person-popup__ago';
    // Ronde 4 Taak 2 (H12): "Telefoon: let op" met de reden; vervalt 5 min na de laatste vlag (refreshAgo, elke seconde).
    const tel = document.createElement('p'); tel.className = 'person-popup__telefoon telefoon-letop'; tel.hidden = true;
    const actions = document.createElement('div'); actions.className = 'person-popup__acties';
    // Uitbreiding Taak 10: navigeren naar het team — op deze kaart (deel B) of via Google Maps (deel A).
    if (kind === 'team') {
      if (navigateHandler) {
        const own = document.createElement('button'); own.type = 'button'; own.className = 'ht-btn ht-btn--primair person-popup__navigeer';
        own.textContent = 'Route op deze kaart';
        own.addEventListener('click', () => navigateHandler(id));
        actions.append(own);
      }
      const nav = document.createElement('a'); nav.className = 'ht-btn ht-btn--secundair person-popup__route';
      nav.textContent = 'Route hierheen'; nav.target = '_blank'; nav.rel = 'noopener';
      nav.href = routeHref(p.marker.getLatLng());
      actions.append(nav);
    }
    box.append(head, ul, ago, tel, actions);
    box.addEventListener('focusout', (e) => {
      if (dirty && !box.contains(e.relatedTarget)) { dirty = false; queueMicrotask(() => refreshPerson(kind, id)); }
    });
    return box;
  }

  /** Google Maps universele routelink (app indien aanwezig, anders de site); coördinaten op 6 decimalen. */
  const routeHref = (ll) => `https://www.google.com/maps/dir/?api=1&destination=${ll.lat.toFixed(6)},${ll.lng.toFixed(6)}`;

  function refreshAgo() {
    if (!openPerson) return;
    const p = openPerson.kind === 'team' ? teams.get(openPerson.id) : leiding.get(openPerson.id);
    const ago = personPopup.getElement()?.querySelector('.person-popup__ago');
    if (ago && p) ago.textContent = p.ts ? `Laatste update ${formatAgo(Date.now() - p.ts)}` : 'Nog geen locatie';
    const tel = personPopup.getElement()?.querySelector('.person-popup__telefoon');
    if (tel && p) {
      const reden = openPerson.kind === 'leiding' ? letOpReden(p.telefoon) : '';
      const tekst = reden ? `Telefoon: let op (${reden})` : '';
      if (tel.textContent !== tekst) tel.textContent = tekst;
      tel.hidden = !reden;
    }
  }

  /**
   * Eindreview (E10, 375 px): pop-up volledig in beeld en niet over de zoomknoppen. autoPan-marges volgen de
   * Leaflet-controls (links boven: zoom; onder: legenda/attributie); breedte begrensd op de ruimte die overblijft.
   */
  function fitPopupToMap() {
    const box = map.getContainer().getBoundingClientRect();
    const zoom = map.getContainer().querySelector('.leaflet-control-zoom')?.getBoundingClientRect();
    const bottom = [...map.getContainer().querySelectorAll('.leaflet-bottom .leaflet-control')]
      .reduce((top, el) => Math.min(top, el.getBoundingClientRect().top), box.bottom);
    const left = zoom ? Math.max(8, zoom.right - box.left + 8) : 8;
    const o = personPopup.options;
    o.autoPanPaddingTopLeft = L.point(left, 24); // eindreview: 24 px marge onder de filterbalk (de stip loopt live door)
    o.autoPanPaddingBottomRight = L.point(8, Math.max(8, box.bottom - bottom + 8));
    // 40 px: binnenmarge van de pop-uprand (content-wrapper) rond de inhoud.
    o.maxWidth = Math.max(160, Math.min(300, box.width - left - 8 - 40));
    o.minWidth = Math.min(220, o.maxWidth);
    // Eindreview (punt 9): nooit hoger dan de kaart (375×667: filterbalk + kop laten ~480 px over); Leaflet scrolt de inhoud
    // binnen de pop-up. 60 px: binnenmarge (40) + het puntje (20) onder de pop-up.
    const padOnder = o.autoPanPaddingBottomRight.y;
    const zichtbaar = Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0); // alleen het deel van de kaart dat in beeld is
    o.maxHeight = Math.max(140, Math.floor(zichtbaar - 24 - padOnder - 60));
  }
  /** Opent de gedeelde pop-up voor een team (id) of leiding (naam). */
  function openPersonPopup(kind, id, { keyboard = false } = {}) {
    const p = kind === 'team' ? teams.get(id) : leiding.get(id);
    if (!p?.marker) return;
    pauzeerVolgen(); // autoPan van de pop-up mag niet vechten met het volgen (Taak 6, review)
    openPerson = { kind, id }; dirty = false;
    returnFocus = keyboard ? { kind, id } : null;
    fitPopupToMap();
    personPopup.setLatLng(p.marker.getLatLng()).setContent(personContent(kind, id)).openOn(map);
    refreshAgo();
    clearInterval(agoTimer); agoTimer = setInterval(refreshAgo, 1000);
    if (keyboard) personPopup.getElement()?.querySelector('.person-popup__sluit')?.focus();
  }
  /** Kaart naar de live stip van een team (zoom ≥ 17) en pop-up openen; false als er nog geen locatie is. */
  let pendingFocus = null;
  /** Wachtende focusTeam-pop-up vergeten (nieuwe chip-tik, "Alle" of navigatie). */
  let pendingTimer = null;
  function cancelPendingFocus() {
    clearTimeout(pendingTimer); pendingTimer = null;
    if (pendingFocus) { map.off('moveend', pendingFocus); pendingFocus = null; }
  }
  function focusTeam(teamId, { keyboard = false } = {}) {
    const t = teams.get(teamId);
    cancelPendingFocus();
    if (!t?.marker) return false;
    pauzeerVolgen(); // zelf gekozen kaartbeeld: volgen pauzeren, "Volg mij" tonen
    // Eindreview (E10): de eerste route-inpassing (setRoute) mag een vroege chip-tik niet meer wegzoomen.
    fitted = true;
    const ll = t.marker.getLatLng(); const zoom = Math.max(map.getZoom(), 17);
    // Eindreview (E10): werd de stip intussen opnieuw opgebouwd (reset bij herladen van /live), dan na de batch openen.
    const open = () => {
      if (teams.get(teamId)?.marker) openPersonPopup('team', teamId, { keyboard });
      else reopenAfterReset = { kind: 'team', id: teamId };
    };
    // Pop-up pas openen als de vlucht klaar is (anders verstoort autoPan de flyTo); geen beweging nodig → direct.
    if (map.getZoom() === zoom && map.latLngToContainerPoint(ll).distanceTo(map.latLngToContainerPoint(map.getCenter())) < 1) open();
    else {
      // Eén wachtende pop-up tegelijk: een nieuwe chip-tik vervangt de vorige (anders opent die na de volgende beweging).
      pendingFocus = () => { cancelPendingFocus(); open(); };
      map.once('moveend', pendingFocus); map.flyTo(ll, zoom);
      // Vangnet: is de vlucht na 3 s niet klaar (animatie gepauzeerd/onderbroken), dan zonder animatie erheen en openen.
      pendingTimer = setTimeout(() => {
        if (!pendingFocus) return;
        map.setView(ll, zoom, { animate: false });
        pendingFocus?.();
      }, 3000);
    }
    return true;
  }
  /** Terug naar het overzicht van de hele route. */
  function fitRoute() {
    cancelPendingFocus();
    pauzeerVolgen();
    const b = routeLayer.getLayers()[0]?.getBounds();
    if (b?.isValid()) map.flyToBounds(b, { padding: [20, 20] });
  }
  function closePersonPopup() { map.closePopup(personPopup); }
  personPopup.on('remove', () => {
    const el = personPopup.getElement();
    const back = returnFocus; returnFocus = null;
    const focusLost = document.activeElement === document.body || el?.contains(document.activeElement);
    openPerson = null; clearInterval(agoTimer); agoTimer = null;
    if (back && focusLost) labelOf(back.kind, back.id)?.focus();
  });
  const labelOf = (kind, id) => {
    const m = (kind === 'team' ? teams.get(id) : leiding.get(id))?.marker;
    const c = m?.getTooltip()?.getContent();
    return c instanceof Element ? c : null;
  };

  const isOpen = (kind, id) => openPerson?.kind === kind && openPerson.id === id;
  /** Nieuwe positie: pop-up meeverplaatsen; inhoud blijft staan (tekstselectie blijft intact). */
  function movePerson(kind, id) {
    if (!isOpen(kind, id)) return;
    const p = kind === 'team' ? teams.get(id) : leiding.get(id);
    if (p?.marker) {
      personPopup.setLatLng(p.marker.getLatLng());
      const nav = personPopup.getElement()?.querySelector('.person-popup__route');
      if (nav) nav.href = routeHref(p.marker.getLatLng());
    }
    refreshAgo();
  }
  /** Nieuwe contactgegevens: inhoud opnieuw opbouwen (niet terwijl er focus in staat). */
  function refreshPerson(kind, id) {
    if (!isOpen(kind, id)) return;
    if (personPopup.getElement()?.contains(document.activeElement)) { dirty = true; return; }
    personPopup.setContent(personContent(kind, id)); refreshAgo();
  }

  /** Stip klikbaar maken: opent de pop-up. */
  function makeClickable(marker, kind, id) {
    marker.on('click', () => openPersonPopup(kind, id));
  }
  /** Naamlabel (tooltipEl) als knop die de pop-up opent; gebruikt bij aanmaken én bij elke labelwissel. */
  function personLabel(kind, id, name, color) {
    const label = tooltipEl(name, color);
    label.dataset.person = '';
    label.setAttribute('role', 'button'); label.tabIndex = 0;
    label.addEventListener('click', (e) => { e.stopPropagation(); openPersonPopup(kind, id); });
    label.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPersonPopup(kind, id, { keyboard: true }); }
    });
    return label;
  }

  // Sluiten: tik (geen sleep) buiten de pop-up en niet op een ander label/stip, of Escape.
  let downAt = null;
  document.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY, target: e.target }; }, true);
  document.addEventListener('pointerup', (e) => {
    const d = downAt; downAt = null;
    if (!openPerson || !d) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) return; // kaart verslepen
    const el = personPopup.getElement();
    if (el?.contains(d.target) || isPerson(d.target)) return;
    closePersonPopup();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !openPerson || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    closePersonPopup();
  });

  function setContacts(kind, id, contacts) {
    if (kind === 'team') { const t = teams.get(id); if (!t) return; t.contacts = contacts ?? []; }
    else { const l = leiding.get(id); if (!l) return; l.phone = contacts?.[0]?.phone ?? null; }
    refreshPerson(kind, id);
  }

  function setStatuses(teamId, statuses, bronnen) {
    const t = teams.get(teamId); if (!t) return;
    t.statuses = statuses ?? []; if (bronnen) t.bronnen = bronnen; renderCheckpoints();
  }

  /** Teams en leiding wissen (bij herladen van /live). */
  /** refit: kaart opnieuw op de route passen (alleen bij een andere hike), anders zoom/pan behouden. */
  function reset({ refit = false } = {}) {
    reopenAfterReset = refit ? null : openPerson;
    closePersonPopup();
    teams.forEach((t) => { t.trail.remove(); t.marker?.remove(); }); teams.clear();
    leiding.forEach((l) => l.marker.remove()); leiding.clear();
    if (refit) fitted = false;
  }

  // ---- Uitbreiding Taak 10b: route van leiding naar team op deze kaart ----
  // Eigen laag boven de checkpoint-iconen (600), onder de stippen (620): de route moet zichtbaar blijven.
  map.createPane('navigatie').style.zIndex = 610;
  map.getPane('navigatie').style.pointerEvents = 'none';
  const navLayer = L.layerGroup().addTo(map);
  let navBox = null, onNavStop = null;
  const navControl = L.control({ position: 'bottomright' });
  navControl.onAdd = () => {
    navBox = L.DomUtil.create('div', 'nav-info ht-kaart');
    L.DomEvent.disableClickPropagation(navBox);
    navBox.setAttribute('role', 'status');
    const txt = document.createElement('div'); txt.className = 'nav-info__tekst';
    const stop = document.createElement('button'); stop.type = 'button'; stop.className = 'ht-btn ht-btn--secundair nav-info__stop';
    stop.textContent = 'Stop navigatie';
    stop.addEventListener('click', () => { clearNavigation(); onNavStop?.(); });
    navBox.append(txt, stop);
    return navBox;
  };
  /** Toont (of vervangt) de navigatieroute; fit = kaart op de route passen (eerste keer). */
  function showNavigation({ path, distanceM, walkMin, bikeMin, teamFixTs, label, from, teamPos }, { fit = false, onStop } = {}) {
    if (onStop) onNavStop = onStop;
    cancelPendingFocus();
    navLayer.clearLayers();
    const line = L.polyline(path, { pane: 'navigatie', color: '#fff', weight: 9, opacity: 0.85, interactive: false }).addTo(navLayer);
    L.polyline(path, { pane: 'navigatie', className: 'nav-lijn', weight: 5, dashArray: '2 10', lineCap: 'round', interactive: false }).addTo(navLayer);
    // Korte rechte stukjes tussen eigen positie / team en het dichtstbijzijnde wegpunt (≤ 150 m).
    const leg = (a, b) => L.polyline([a, b], { pane: 'navigatie', className: 'nav-lijn nav-lijn--los', weight: 3, dashArray: '1 7', lineCap: 'round', interactive: false }).addTo(navLayer);
    if (from) leg([from.lat, from.lon], path[0]);
    if (teamPos) leg(path.at(-1), [teamPos.lat, teamPos.lon]);
    if (!navBox) navControl.addTo(map);
    navBox.querySelector('.nav-info__tekst').innerHTML = '';
    const t = navBox.querySelector('.nav-info__tekst');
    const h = document.createElement('strong'); h.textContent = `${label ? `Naar ${label}: ` : ''}${formatDistance(distanceM)}`;
    const s = document.createElement('span'); s.textContent = `Lopen ± ${walkMin} min · fietsen ± ${bikeMin} min`;
    t.append(h, s);
    const ageMs = teamFixTs ? Date.now() - teamFixTs : 0;
    if (ageMs > 2 * 60000) {
      const o = document.createElement('span'); o.className = 'nav-info__oud';
      o.textContent = `Positie ${Math.round(ageMs / 60000)} min oud`; t.append(o);
    }
    if (fit) { closePersonPopup(); if (volg === 'uit') map.flyToBounds(line.getBounds(), { padding: [40, 40], maxZoom: 18 }); }
  }
  function clearNavigation() {
    navLayer.clearLayers();
    if (navBox) { navControl.remove(); navBox = null; }
    stopVolgen();
  }

  // ---- Ronde 2 Taak 6: volgmodus tijdens navigatie (K4) ----
  // 'uit' | 'aan' | 'gepauzeerd'. Pauzeren doen: een sleep van de gebruiker, een chip-tik (focusTeam), "Alle" (fitRoute)
  // en het openen van een pop-up. Zoomen (knoppen of knijpen) pauzeert niet.
  // Knijpregel: Leaflet start al een sleep (dragstart) als de eerste vinger > 3 px beweegt vóór de tweede landt. Daarom
  // is dragstart alleen een kandidaat (centreren even stil); pas bij dragend pauzeert het volgen, en alleen als er tijdens
  // het gebaar geen zoomstart was. Was het een knijpbeweging, dan gaat het volgen door op het nieuwe zoomniveau.
  let volg = 'uit', volgPos = null, volgBox = null, gebaar = null, eigenStip = null;
  const volgControl = L.control({ position: 'bottomright' });
  volgControl.onAdd = () => {
    volgBox = L.DomUtil.create('button', 'ht-btn ht-btn--primair volg-mij');
    volgBox.type = 'button';
    volgBox.innerHTML = `${icon('richt')}<span>Volg mij</span>`;
    L.DomEvent.disableClickPropagation(volgBox);
    volgBox.addEventListener('click', () => { cancelPendingFocus(); closePersonPopup(); volg = 'aan'; toonVolgKnop(false); centreer(); });
    return volgBox;
  };
  function toonVolgKnop(on) {
    if (on && !volgBox) volgControl.addTo(map);
    else if (!on && volgBox) { volgControl.remove(); volgBox = null; }
  }
  function centreer() { if (volg === 'aan' && !gebaar && volgPos) map.setView(volgPos, map.getZoom(), { animate: false }); }
  function pauzeerVolgen() { if (volg === 'aan') { volg = 'gepauzeerd'; gebaar = null; toonVolgKnop(true); } }
  /** "Jij bent hier": eigen stip (zelfde uiterlijk als een leidingstip, iets groter) zolang er gevolgd wordt. */
  /** Eigen naam (leiding) om de eigen leidingstip te verbergen zolang de stip "Jij" er staat. */
  let eigenNaam = null;
  function setEigenNaam(naam) { eigenNaam = naam || null; toonEigenLeiding(); }
  function toonEigenLeiding() {
    const m = eigenNaam && leiding.get(eigenNaam)?.marker;
    if (!m) return;
    const verberg = volg !== 'uit';
    if (verberg && dotLayer.hasLayer(m)) dotLayer.removeLayer(m);
    else if (!verberg && !dotLayer.hasLayer(m)) dotLayer.addLayer(m);
  }
  function zetEigenStip() {
    if (!volgPos) return;
    if (eigenStip) { eigenStip.setLatLng(volgPos); return; }
    eigenStip = L.circleMarker(volgPos, { pane: 'dots', radius: 9, color: WIT, weight: 3, fillColor: LEIDING_COLOR, fillOpacity: 1, interactive: false })
      .bindTooltip('Jij', { permanent: true, direction: 'right', offset: [10, 0], className: 'jij-label' })
      .addTo(map);
  }
  /** Start volgen: kaart op de eigen positie op startzoom (standaard 17). */
  function startVolgen({ zoom = 17, pos } = {}) {
    if (pos) volgPos = [pos.lat, pos.lon];
    volg = 'aan'; gebaar = null; toonVolgKnop(false); zetEigenStip(); toonEigenLeiding();
    if (volgPos) map.setView(volgPos, zoom, { animate: false });
  }
  function stopVolgen() {
    volg = 'uit'; volgPos = null; gebaar = null; toonVolgKnop(false);
    if (eigenStip) { eigenStip.remove(); eigenStip = null; }
    toonEigenLeiding();
  }
  /** Nieuwe eigen positie: stip bijwerken en (als volgen aan staat) midden in beeld op het huidige zoomniveau. */
  function volgPositie(pos) {
    if (volg === 'uit' || !pos) return;
    volgPos = [pos.lat, pos.lon];
    zetEigenStip();
    centreer();
  }
  map.on('dragstart', () => { if (volg === 'aan') gebaar = { zoom: false }; });
  map.on('zoomstart', () => { if (gebaar) gebaar.zoom = true; });
  map.on('dragend', () => {
    const g = gebaar; gebaar = null;
    if (!g || volg !== 'aan') return;
    if (g.zoom) centreer(); else pauzeerVolgen();
  });
  // Knijpen zoomt rond de vingers: daarna weer op de eigen positie centreren (zoomniveau blijft). Vluchten van de app
  // zelf (chip, "Alle") pauzeren eerst, dus hier komen alleen zooms van de gebruiker of van het volgen zelf.
  map.on('zoomend', () => { if (volg === 'aan' && !gebaar && volgPos && !map.getCenter().equals(L.latLng(volgPos), 1e-7)) centreer(); });
  const volgStatus = () => volg;

  // Elke 15 s sporen inkorten en verouderde stippen doorschijnend maken.
  setInterval(() => {
    teams.forEach((t) => { prune(t); if (t.marker) applyStale(t.marker, t.ts); });
    leiding.forEach((l) => applyStale(l.marker, l.ts));
  }, 15000);

  return { map, setWedstrijd, setOverrideHandler, setNavigateHandler, showNavigation, clearNavigation, startVolgen, stopVolgen, pauzeerVolgen, setEigenNaam, volgPositie, volgStatus, setRoute, setCheckpoints, setTeamFilter, updateTeam, updateTeamPosition, updateLeidingPosition, setStatuses, setContacts, openPersonPopup, focusTeam, fitRoute, seedTrail, reset, batch };
}
