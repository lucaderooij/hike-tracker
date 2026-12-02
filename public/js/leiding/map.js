import { TEAM_COLORS } from '../shared/colors.js';

const L = globalThis.L;
const SVGNS = 'http://www.w3.org/2000/svg';
const COLOR_ORDER = ['rood', 'geel', 'blauw', 'groen'];
const TRAIL_MS = 15 * 60 * 1000;
const STALE_MS = 2 * 60 * 1000;
const LEIDING_GREY = '#6b7280';

export const STATUS_LABELS = {
  pending: 'Nog niet', hit: 'Gehaald', skipped_open: 'Overgeslagen (open)',
  skipped_approved: 'Overgeslagen (goedgekeurd)', rejected: 'Afgekeurd',
};
// Statuskleuren voor de filtermodus (één team).
const FILTER_COLORS = { hit: '#15803d', pending: '#ffffff', skipped_open: '#ea7a00', skipped_approved: '#15803d', rejected: '#111111' };

let patternSeq = 0;
const el = (tag, attrs = {}) => {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
};
const hexOf = (color) => TEAM_COLORS[color] ?? '#888888';
const FULL = Math.PI * 2 - 1e-6;

/** SVG-pad voor een cirkelsector (0 = boven, met de klok mee); null voor een volle cirkel. */
function sectorPath(cx, cy, r, a0, a1) {
  if (a1 - a0 >= FULL) return null;
  const p = (a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const [x0, y0] = p(a0); const [x1, y1] = p(a1);
  return `M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1},${y1} Z`;
}

function hatch(svg, color, bg = '#fff') {
  const id = `ht-hatch-${++patternSeq}`;
  const defs = el('defs');
  const pat = el('pattern', { id, patternUnits: 'userSpaceOnUse', width: 5, height: 5, patternTransform: 'rotate(45)' });
  pat.append(el('rect', { width: 5, height: 5, fill: bg }), el('rect', { width: 2.4, height: 5, fill: color }));
  defs.append(pat); svg.append(defs);
  return `url(#${id})`;
}

function cross(svg, cx, cy, s, color, w) {
  svg.append(el('path', { d: `M${cx - s},${cy - s} L${cx + s},${cy + s} M${cx + s},${cy - s} L${cx - s},${cy + s}`, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', fill: 'none' }));
}
function check(svg, cx, cy, s, color, w) {
  svg.append(el('path', { d: `M${cx - s},${cy} L${cx - s * 0.3},${cy + s * 0.7} L${cx + s},${cy - s * 0.7}`, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }));
}
function text(svg, cx, cy, size, str, fill) {
  const t = el('text', { x: cx, y: cy + 0.5, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': size, 'font-weight': 700, 'font-family': 'system-ui, sans-serif', fill });
  t.textContent = str; svg.append(t);
}

/** Sector voor één team in modus "Alle teams". */
function drawSector(svg, cx, cy, r, a0, a1, hex, status) {
  let fill = '#fff'; let stroke = hex;
  if (status === 'hit' || status === 'skipped_approved') fill = hex;
  else if (status === 'skipped_open') fill = hatch(svg, hex);
  else if (status === 'rejected') { fill = '#d4d4d4'; stroke = '#111'; }
  const d = sectorPath(cx, cy, r, a0, a1);
  const attrs = { fill, stroke, 'stroke-width': 2 };
  svg.append(d ? el('path', { d, ...attrs }) : el('circle', { cx, cy, r, ...attrs }));
  const mid = (a0 + a1) / 2;
  const mr = a1 - a0 >= FULL ? r * 0.68 : r * 0.7;
  const mx = cx + mr * Math.sin(mid); const my = cy - mr * Math.cos(mid);
  if (status === 'skipped_approved') check(svg, mx, my, 3.4, hex === TEAM_COLORS.geel ? '#111' : '#fff', 2.2);
  if (status === 'rejected') cross(svg, mx, my, 3, '#111', 2.2);
}

/** Icoon "Alle teams": cirkel met een sector per team (vaste volgorde) en nummer in het midden. */
export function allTeamsSvg(seq, teams, statusOf) {
  const size = 36; const c = size / 2; const r = 16;
  const svg = el('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}` });
  const list = COLOR_ORDER.map((col) => teams.find((t) => t.color === col)).filter(Boolean);
  if (!list.length) svg.append(el('circle', { cx: c, cy: c, r, fill: '#fff', stroke: '#333', 'stroke-width': 2 }));
  const step = (Math.PI * 2) / Math.max(1, list.length);
  list.forEach((t, i) => drawSector(svg, c, c, r, i * step, (i + 1) * step, hexOf(t.color), statusOf(t.id) ?? 'pending'));
  svg.append(el('circle', { cx: c, cy: c, r: 7.5, fill: '#fff', stroke: '#333', 'stroke-width': 1 }));
  text(svg, c, c, seq + 1 >= 100 ? 6.5 : 8.5, String(seq + 1), '#111');
  return svg;
}

/** Icoon filtermodus: groot rondje in statuskleur. */
export function filterSvg(seq, status) {
  const size = 32; const c = size / 2; const r = 14;
  const svg = el('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}` });
  let fill = FILTER_COLORS[status] ?? '#fff';
  if (status === 'skipped_open') fill = hatch(svg, FILTER_COLORS.skipped_open);
  const stroke = status === 'pending' ? '#6b7280' : '#111';
  svg.append(el('circle', { cx: c, cy: c, r, fill, stroke, 'stroke-width': 2 }));
  if (status === 'skipped_approved') { check(svg, c, c, 7, '#fff', 3.5); return svg; }
  if (status === 'rejected') { cross(svg, c, c, 6.5, '#fff', 3.5); return svg; }
  if (status === 'skipped_open') svg.append(el('circle', { cx: c, cy: c, r: 7.5, fill: '#fff' }));
  text(svg, c, c, 12, String(seq + 1), status === 'hit' ? '#fff' : '#111');
  return svg;
}

function legendControl() {
  const ctl = L.control({ position: 'bottomleft' });
  ctl.onAdd = () => {
    const box = L.DomUtil.create('details', 'legend');
    L.DomEvent.disableClickPropagation(box);
    const sum = document.createElement('summary'); sum.textContent = 'Legenda'; box.append(sum);
    const ul = document.createElement('ul');
    for (const st of Object.keys(STATUS_LABELS)) {
      const li = document.createElement('li');
      const a = allTeamsSvg(0, [{ id: 1, color: 'blauw' }], () => st); a.setAttribute('width', 24); a.setAttribute('height', 24);
      const f = filterSvg(0, st); f.setAttribute('width', 24); f.setAttribute('height', 24);
      const span = document.createElement('span'); span.textContent = STATUS_LABELS[st];
      li.append(a, f, span); ul.append(li);
    }
    const note = document.createElement('li'); note.textContent = 'Links: alle teams (in teamkleur). Rechts: filter op één team.';
    ul.append(note); box.append(ul);
    return box;
  };
  return ctl;
}

function tooltipEl(name, hex) {
  const s = document.createElement('span'); s.className = 'team-label'; s.textContent = name ?? '';
  s.style.color = hex; return s;
}

export function createMap(container) {
  const map = L.map(container, { zoomControl: true });
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers',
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
      return L.divIcon({ html: filterSvg(cp.seq, t?.statuses?.[cp.seq] ?? 'pending'), className: 'cp-icon', iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -14] });
    }
    const svg = allTeamsSvg(cp.seq, teamList(), (id) => teams.get(id)?.statuses?.[cp.seq]);
    return L.divIcon({ html: svg, className: 'cp-icon', iconSize: [36, 36], iconAnchor: [18, 18], popupAnchor: [0, -16] });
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
    const line = L.polyline(latlngs, { color: '#7c3aed', weight: 4, opacity: 0.6 }).addTo(routeLayer);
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
      t = { team: { id: team.id }, statuses: [], marker: null, trail: L.polyline([], { weight: 4, opacity: 0.8 }).addTo(trailLayer), points: [], ts: 0 };
      teams.set(team.id, t);
    }
    if (team.name != null) t.team.name = team.name;
    if (team.color != null) t.team.color = team.color;
    const hex = hexOf(t.team.color);
    t.trail.setStyle({ color: hex });
    if (t.marker) { t.marker.setStyle({ fillColor: hex }); t.marker.setTooltipContent(tooltipEl(t.team.name, hex)); }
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
      t.marker = L.circleMarker([fix.lat, fix.lon], { pane: 'dots', radius: 9, color: '#fff', weight: 3, fillColor: hex, fillOpacity: 1 })
        .bindTooltip(tooltipEl(t.team.name, hex), { permanent: true, direction: 'right', offset: [10, 0] })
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
      const marker = L.circleMarker([fix.lat, fix.lon], { pane: 'dots', radius: 7, color: '#fff', weight: 2, fillColor: LEIDING_GREY, fillOpacity: 1 })
        .bindTooltip(tooltipEl(name, '#374151'), { permanent: true, direction: 'right', offset: [8, 0] })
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
