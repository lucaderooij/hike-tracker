import { TEAM_COLORS, TEAM_ON, TEAM_LETTER, LEIDING_COLOR } from '../shared/colors.js';
import { closeOnOutside } from '../shared/closeOnOutside.js';

const L = globalThis.L;
const SVGNS = 'http://www.w3.org/2000/svg';
const COLOR_ORDER = ['rood', 'geel', 'blauw', 'groen'];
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

let patternSeq = 0;
const el = (tag, attrs = {}) => {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
};
const hexOf = (color) => TEAM_COLORS[color] ?? LEIDING_COLOR;
// Kwadranten (zie components/Checkpoint): rood rechtsboven, dan met de klok mee.
const QUAD = ['M22 22 L22 4 A18 18 0 0 1 40 22 Z', 'M22 22 L40 22 A18 18 0 0 1 22 40 Z', 'M22 22 L22 40 A18 18 0 0 1 4 22 Z', 'M22 22 L4 22 A18 18 0 0 1 22 4 Z'];
const QMID = [[29, 15], [29, 29], [15, 29], [15, 15]];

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

/** Marker "Alle teams": vier kwadranten (vaste plek per teamkleur) + nummer-pil. Geeft een div.ht-cp terug. */
export function allTeamsSvg(seq, teams, statusOf) {
  const svg = el('svg', { viewBox: '0 0 44 44', 'aria-hidden': 'true' }); const defs = el('defs');
  frame(svg, defs);
  COLOR_ORDER.forEach((col, i) => {
    const t = teams.find((x) => x.color === col);
    if (!t) { svg.append(el('path', { d: QUAD[i], fill: 'var(--vlak-diep)' })); return; }
    const st = statusOf(t.id) ?? 'pending';
    svg.append(el('path', { d: QUAD[i], fill: fillFor(defs, st, hexOf(col)) }));
    mark(svg, st, QMID[i][0], QMID[i][1], 3.5, col);
  });
  svg.append(el('circle', { cx: 22, cy: 22, r: 18, fill: 'none', stroke: INKT, 'stroke-width': 2 }),
    el('path', { d: 'M22 4v36M4 22h36', stroke: INKT, 'stroke-width': 1, opacity: 0.35 }));
  return wrap(svg, seq);
}

/** Marker filtermodus: het kwadrant van één team als volle cirkel. */
export function filterSvg(seq, status, color = 'blauw') {
  const svg = el('svg', { viewBox: '0 0 44 44', 'aria-hidden': 'true' }); const defs = el('defs');
  frame(svg, defs);
  svg.append(el('circle', { cx: 22, cy: 22, r: 18, fill: fillFor(defs, status, hexOf(color)), stroke: INKT, 'stroke-width': 2 }));
  mark(svg, status, 22, 22, 7, color);
  return wrap(svg, seq);
}

function legendControl() {
  const ctl = L.control({ position: 'bottomleft' });
  ctl.onAdd = () => {
    const box = L.DomUtil.create('details', 'legend');
    L.DomEvent.disableClickPropagation(box);
    closeOnOutside(box);
    const sum = document.createElement('summary'); sum.textContent = 'Legenda'; box.append(sum);
    const ul = document.createElement('ul');
    const all = COLOR_ORDER.map((color, id) => ({ id, color }));
    for (const st of Object.keys(STATUS_LABELS)) {
      const li = document.createElement('li');
      const a = allTeamsSvg(0, all, () => st); a.classList.add('ht-cp--legenda'); a.querySelector('.ht-cp__nr').remove();
      const span = document.createElement('span'); span.textContent = STATUS_LABELS[st];
      li.append(a, span); ul.append(li);
    }
    const note = document.createElement('li'); note.className = 'legend__noot';
    note.textContent = 'Kwadrant per team: rood rechtsboven, dan geel, blauw, groen (met de klok mee). Filter op één team: hele cirkel.';
    ul.append(note); box.append(ul);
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
  legendControl().addTo(map);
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

  function popupFor(cp) {
    const box = document.createElement('div'); box.className = 'cp-popup';
    const h = document.createElement('h3'); h.textContent = `Checkpoint ${cp.seq + 1}`; box.append(h);
    const ul = document.createElement('ul');
    for (const col of COLOR_ORDER) {
      for (const t of teams.values()) {
        if (t.team.color !== col) continue;
        const st = t.statuses?.[cp.seq] ?? 'pending';
        const li = document.createElement('li');
        const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = hexOf(col);
        const txt = document.createElement('span'); txt.textContent = `${t.team.name}: ${STATUS_LABELS[st] ?? st}`;
        li.append(dot, txt);
        if (overrideHandler) li.append(overrideSelect(t.team.id, cp.seq, st));
        ul.append(li);
      }
    }
    if (!ul.children.length) { const li = document.createElement('li'); li.textContent = 'Geen teams'; ul.append(li); }
    box.append(ul);
    return box;
  }

  function iconFor(cp) {
    if (filter) {
      const t = [...teams.values()].find((x) => x.team.color === filter);
      return L.divIcon({ html: filterSvg(cp.seq, t?.statuses?.[cp.seq] ?? 'pending', filter), className: 'cp-icon', iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -20] });
    }
    const svg = allTeamsSvg(cp.seq, teamList(), (id) => teams.get(id)?.statuses?.[cp.seq]);
    return L.divIcon({ html: svg, className: 'cp-icon', iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -20] });
  }

  function renderCheckpoints() {
    cpMarkers.forEach((m, i) => {
      m.setIcon(iconFor(checkpoints[i]));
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
      m.bindPopup(() => popupFor(cp));
      return m.addTo(cpLayer);
    });
  }

  function setTeamFilter(color) { filter = color || null; renderCheckpoints(); }

  function applyStale(marker, ts) {
    const stale = Date.now() - ts > STALE_MS;
    marker.setStyle({ fillOpacity: stale ? 0.35 : 1, opacity: stale ? 0.4 : 1 });
    marker.getTooltip()?.getElement()?.classList.toggle('stale', stale);
  }

  function prune(t) {
    const cut = Math.max(Date.now(), t.ts) - TRAIL_MS;
    t.points = t.points.filter((p) => p[2] >= cut);
    t.trail.setLatLngs(t.points.map((p) => [p[0], p[1]]));
  }

  let bulk = false;
  /** Meerdere updates bundelen: checkpoints worden pas aan het eind één keer getekend. */
  function batch(fn) { bulk = true; try { fn(); } finally { bulk = false; renderCheckpoints(); } }

  function updateTeam(team) {
    let t = teams.get(team.id);
    if (!t) {
      t = { team: { id: team.id }, statuses: [], marker: null, trail: L.polyline([], { weight: 4, opacity: 0.6 }).addTo(trailLayer), points: [], ts: 0 };
      teams.set(team.id, t);
    }
    if (team.name != null) t.team.name = team.name;
    if (team.color != null) t.team.color = team.color;
    const hex = hexOf(t.team.color);
    t.trail.setStyle({ color: hex });
    if (t.marker) { t.marker.setStyle({ fillColor: hex }); t.marker.setTooltipContent(tooltipEl(t.team.name, t.team.color)); }
    if (team.statuses) t.statuses = team.statuses;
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
    if (!t.marker) {
      t.marker = L.circleMarker([fix.lat, fix.lon], { pane: 'dots', radius: 9, color: WIT, weight: 3, fillColor: hex, fillOpacity: 1 })
        .bindTooltip(tooltipEl(t.team.name, t.team.color), { permanent: true, direction: 'right', offset: [10, 0] })
        .addTo(dotLayer);
    } else t.marker.setLatLng([fix.lat, fix.lon]);
    t.ts = fix.ts;
    if (!t.points.length || t.points[t.points.length - 1][2] !== fix.ts) t.points.push([fix.lat, fix.lon, fix.ts]);
    prune(t);
    applyStale(t.marker, t.ts);
  }

  function updateLeidingPosition(name, fix) {
    if (fix?.lat == null) return;
    let l = leiding.get(name);
    if (l && fix.ts < l.ts) return;
    if (!l) {
      const marker = L.circleMarker([fix.lat, fix.lon], { pane: 'dots', radius: 7, color: WIT, weight: 2, fillColor: LEIDING_COLOR, fillOpacity: 1 })
        .bindTooltip(tooltipEl(name, null), { permanent: true, direction: 'right', offset: [8, 0] })
        .addTo(dotLayer);
      l = { marker, ts: 0 }; leiding.set(name, l);
    } else l.marker.setLatLng([fix.lat, fix.lon]);
    l.ts = fix.ts;
    applyStale(l.marker, l.ts);
  }

  function setStatuses(teamId, statuses) {
    const t = teams.get(teamId); if (!t) return;
    t.statuses = statuses ?? []; renderCheckpoints();
  }

  /** Teams en leiding wissen (bij herladen van /live). */
  /** refit: kaart opnieuw op de route passen (alleen bij een andere hike), anders zoom/pan behouden. */
  function reset({ refit = false } = {}) {
    teams.forEach((t) => { t.trail.remove(); t.marker?.remove(); }); teams.clear();
    leiding.forEach((l) => l.marker.remove()); leiding.clear();
    if (refit) fitted = false;
  }

  // Elke 15 s sporen inkorten en verouderde stippen doorschijnend maken.
  setInterval(() => {
    teams.forEach((t) => { prune(t); if (t.marker) applyStale(t.marker, t.ts); });
    leiding.forEach((l) => applyStale(l.marker, l.ts));
  }, 15000);

  return { map, setOverrideHandler, setRoute, setCheckpoints, setTeamFilter, updateTeam, updateTeamPosition, updateLeidingPosition, setStatuses, seedTrail, reset, batch };
}
