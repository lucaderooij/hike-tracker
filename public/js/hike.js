import { apiFetch, getToken, connectSocket } from './shared/api.js';
import { formatDuration, formatTime, formatDistance } from './shared/format.js';
import { TEAM_COLORS, TEAM_LETTER, LEIDING_COLOR } from './shared/colors.js';
import { icon } from './shared/icons.js';
import { decorate } from './shared/ui.js';
import { maakMenu } from './shared/menu.js';
import { toonMelding } from './shared/melding.js';
import { describeAction, CP_LABELS, signed, pauzeBijPostenTekst } from './hike/logTekst.js';
import { spoorTot, stapVoor, padMetTijden, brugMetTijden, SNELHEDEN } from './hike/tijdlijn.js';
import { allTeamsSvg, tooltipEl, WIT, legendControl, standIcon } from './leiding/map.js';
import { isWedstrijd, checkpointStand, standTekst, pastBijNummer, kiesVormen, weergaveNaam } from './shared/stand.js';
import { sorteerTeams } from './leiding/volgorde.js';
import { maakVoorstellen, wachtTekst, wachtOpControle } from './hike/voorstellen.js';
import { bronLabel } from './shared/bron.js';

maakMenu(document.querySelector('.bh-balk'), { actief: 'archief' });

const L = globalThis.L;
const $ = (id) => document.getElementById(id);
const STATUS = { concept: 'Concept', active: 'Actief', finished: 'Afgerond' };
const STATUS_CHIP = { concept: 'ht-chip--let-op', active: 'ht-chip--goed ht-chip--dot', finished: 'ht-chip--info' };
/** Celklasse per checkpointstatus (pending = lege cel). */
const CEL = { hit: 'ht-cel--gehaald', skipped_approved: 'ht-cel--goedgekeurd', skipped_open: 'ht-cel--open', rejected: 'ht-cel--afgekeurd', pending: '', wacht_op_post: 'ht-cel--wacht' };
const hexOf = (c) => TEAM_COLORS[c] ?? LEIDING_COLOR;
const hikeId = Number(new URLSearchParams(location.search).get('id'));

function toLogin() {
  try { sessionStorage.setItem('ht_login_msg', 'Log in als leiding.'); } catch { /* negeren */ }
  location.href = '/';
}
function say(text) { if (text) toonMelding({ tekst: text, soort: 'fout' }); }
/** Laden mislukt: toast én blijvende tekst op de pagina (geen leeg scherm). */
function laadFout(text) { say(text); $('hike-fout').textContent = text; $('hike-fout').hidden = false; }
const node = (tag, txt, cls) => {
  const n = document.createElement(tag);
  if (txt != null) n.textContent = txt;
  if (cls) n.className = cls;
  return n;
};
// Ronde 2 Taak 16: wedstrijdmodus (settings.wedstrijd) — "Patrouille 12" zonder kleurschijf.
let wedstrijd = false;
// Ronde 5 Taak 8: laatste stand van de voorstellen (banner en "wacht op controle"); null = (nog) niet geladen.
let voorstelLijst = null;
const naamVanTeam = (t) => weergaveNaam(t, { settings: { wedstrijd } });
function teamLabel(t) {
  if (wedstrijd) return node('span', naamVanTeam(t), 'gs-team');
  const s = node('span', null, 'gs-team');
  const disc = node('span', TEAM_LETTER[t.color] ?? '?', `ht-schijf ht-team ht-team--${t.color}`); disc.setAttribute('aria-hidden', 'true');
  s.append(disc, document.createTextNode(t.name)); return s;
}
function formatDate(d) {
  if (!d) return 'Geen datum';
  const dt = new Date(`${d}T12:00:00`);
  return Number.isNaN(dt.getTime()) ? d : dt.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
const GAP_MS = 2 * 60 * 1000;

/** Positie op tijdstip t (lineaire interpolatie); null vóór de eerste fix; stale na de laatste fix of in een gat > 2 min. */
function positionAt(fixes, t) {
  if (!fixes.length || t < fixes[0][2]) return null;
  let lo = 0; let hi = fixes.length - 1;
  if (t >= fixes[hi][2]) return { p: [fixes[hi][0], fixes[hi][1]], stale: t > fixes[hi][2] };
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (fixes[mid][2] <= t) lo = mid; else hi = mid; }
  const a = fixes[lo]; const b = fixes[hi]; const f = (t - a[2]) / Math.max(1, b[2] - a[2]);
  return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], stale: b[2] - a[2] > GAP_MS };
}

/** Download met Bearer-token, opslaan via blob + <a download>. */
async function download(path, fallbackName) {
  try {
    const res = await fetch(path, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (res.status === 401 || res.status === 403) return toLogin();
    if (!res.ok) throw new Error(`Download mislukt (${res.status})`);
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a'); a.href = url; a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { say(e.message); }
}

function buildMap(data, tracks) {
  const map = L.map('map');
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, className: 'osm-laag', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
  const pdok = L.tileLayer('https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg', {
    maxZoom: 19, attribution: 'Luchtfoto &copy; <a href="https://www.pdok.nl">PDOK</a>' });
  L.control.layers({ 'Kaart (OSM)': osm, 'Luchtfoto (PDOK)': pdok }).addTo(map);
  legendControl(() => data.teams, { filter: false, wedstrijd }).addTo(map);
  const bounds = L.latLngBounds([]);
  const route = (data.hike.route ?? []).map((p) => (Array.isArray(p) ? [p[0], p[1]] : [p.lat, p.lon]));
  if (route.length) { L.polyline(route, { color: getComputedStyle(document.documentElement).getPropertyValue('--den').trim(), weight: 4, opacity: 0.9 }).addTo(map); bounds.extend(route); }

  // statuses[i] hoort bij data.checkpoints[i]; nummering 1-based op volgorde van seq.
  const order = data.checkpoints.map((cp, i) => ({ cp, i })).sort((a, b) => a.cp.seq - b.cp.seq);
  // Uitbreiding Taak 13: statussen volgen de schuifbalk. viewT null = eindstand; anders de laatste
  // statusTimeline-entry met at ≤ viewT (vóór de eerste entry: alles 'pending').
  let viewT = null;
  const teamById = new Map(data.teams.map((t) => [t.id, t]));
  const statusesAt = (team) => {
    if (viewT == null) return team?.statuses;
    const tl = team?.statusTimeline ?? [];
    let lo = 0; let hi = tl.length - 1; let found = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (tl[mid].at <= viewT) { found = mid; lo = mid + 1; } else hi = mid - 1; }
    return found >= 0 ? tl[found].statuses : null;
  };
  const statusOf = (teamId, i) => statusesAt(teamById.get(teamId))?.[i] ?? 'pending';
  const standOf = (i) => checkpointStand(data.teams, (teamId) => statusOf(teamId, i));
  const cpVorm = new Map(); // fix 1: labelvorm per checkpoint (vol / compact / stip), zie kiesVormen
  const cpIconOf = (n, i) => wedstrijd ? standIcon(n, standOf(i), cpVorm.get(n) ?? 'compact') : L.divIcon({ html: allTeamsSvg(n, data.teams, (teamId) => statusOf(teamId, i)).outerHTML,
    className: 'cp-icon', iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -20] });
  const popupOf = (n, i) => {
    const box = node('div'); box.append(node('strong', `Checkpoint ${n + 1}`));
    if (wedstrijd) {
      // Taak 16: stand en per status de nummers (compact bij 100+ patrouilles).
      box.append(node('div', `${standTekst(standOf(i))} gehaald`));
      const groep = new Map();
      for (const t of sorteerTeams(data.teams, data.hike)) {
        const st = statusOf(t.id, i);
        const label = st === 'pending' && viewT != null ? 'Nog niet' : CP_LABELS[st];
        groep.set(label, [...(groep.get(label) ?? []), t.name]);
      }
      for (const [label, namen] of groep) box.append(node('div', `${label}: ${namen.join(', ')}`));
      return box;
    }
    for (const t of data.teams) {
      const row = node('div');
      const st = statusOf(t.id, i);
      // Vóór het einde van de tijdlijn is een open checkpoint nog niet gemist.
      const label = st === 'pending' && viewT != null ? 'Nog niet' : CP_LABELS[st];
      row.append(teamLabel(t), document.createTextNode(`: ${label}`));
      box.append(row);
    }
    return box;
  };
  const cpMarkers = [];
  let iconKey = '';
  const recolor = () => {
    if (wedstrijd) {
      // Taak 16: per checkpoint alleen opnieuw tekenen als "x van y" verandert.
      for (const c of cpMarkers) {
        const s = standOf(c.i); const k = `${s.x}/${s.y}|${cpVorm.get(c.n) ?? 'compact'}`;
        if (c.k !== k) { c.k = k; c.m.setIcon(cpIconOf(c.n, c.i)); }
        // fix 1: pop-up alleen bij gewijzigde statussen van dit checkpoint (niet 10× per seconde tijdens afspelen).
        const pk = `${viewT == null}|${data.teams.map((t) => statusOf(t.id, c.i)).join(',')}`;
        if (c.pk !== pk) { c.pk = pk; if (c.m.isPopupOpen()) c.m.getPopup().update(); }
      }
      return;
    }
    const key = `${viewT == null}|` + data.teams.map((t) => JSON.stringify(statusesAt(t) ?? null)).join('|');
    if (key === iconKey) return; // alleen opnieuw tekenen als er iets veranderde
    iconKey = key;
    for (const { m, n, i } of cpMarkers) {
      m.setIcon(cpIconOf(n, i));
      if (m.isPopupOpen()) m.getPopup().update(); // herdraait de gebonden inhoudsfunctie // open pop-up loopt mee met de tijdlijn
    }
  };
  order.forEach(({ cp, i }, n) => {
    const m = L.marker([cp.lat, cp.lon], { icon: cpIconOf(n, i), keyboard: false }).addTo(map);
    cpMarkers.push({ m, n, i });
    m.bindPopup(() => popupOf(n, i));
    bounds.extend([cp.lat, cp.lon]);
  });
  if (wedstrijd) {
    // fix 1: labels die botsen worden een stip (lagere nummers gaan voor); opnieuw bij zoomen/schuiven.
    const plaats = () => {
      const items = cpMarkers.map((c) => { const p = map.latLngToContainerPoint(c.m.getLatLng()); return { seq: c.n, stand: standOf(c.i), px: p.x, py: p.y }; });
      kiesVormen(items, map.getZoom()).forEach((v, j) => cpVorm.set(items[j].seq, v));
      recolor();
    };
    map.on('zoomend moveend', plaats);
    map.whenReady(() => setTimeout(plaats, 0));
  }

  const dots = [];
  let tMin = Infinity; let tMax = -Infinity;
  // Uitbreiding Taak 16: standaard het spoor over de weg (bruggen over GPS-gaten gestippeld); de schakelaar "GPS-punten"
  // toont het ruwe spoor met de punten. Zonder wegennet is er alleen het ruwe spoor (schakelaar verborgen).
  // Ronde 2 Taak 7: elk spoor groeit mee met de tijdlijn. Lijnen krijgen per tijdstip setLatLngs(spoorTot(…));
  // het spoor over de weg heeft geen eigen tijden en krijgt die via padMetTijden (vastgezet op de GPS-tijden).
  const raw = L.layerGroup(); const matched = L.layerGroup(); const puntenCanvas = L.canvas();
  const sporen = []; // { lijn, punten: [lat, lon, ts][] }
  const gpsPunten = []; // { m, ts } per team, op tijd gesorteerd
  // Eindreview: tekst van leiding (teamnaam) nooit als HTML in een Leaflet-tooltip; een DOM-node met textContent.
  const alsTekst = (t) => { const s = document.createElement('span'); s.textContent = t; return s; };
  const lijn = (punten, opts, laag, tipTekst) => {
    const l = L.polyline([], opts); if (tipTekst) l.bindTooltip(typeof tipTekst === 'string' ? alsTekst(tipTekst) : tipTekst, { sticky: true });
    l.addTo(laag); sporen.push({ lijn: l, punten, stand: 'leeg' }); return l;
  };
  // Taak 16: in de wedstrijdmodus neutrale sporen op één canvas, geen losse GPS-punten (100+ teams × duizenden punten).
  const sporenCanvas = wedstrijd ? L.canvas({ padding: 0.2 }) : null;
  for (const t of tracks.teams) {
    if (!t.fixes.length) continue;
    const hex = wedstrijd ? (getComputedStyle(document.documentElement).getPropertyValue('--inkt-zacht').trim() || LEIDING_COLOR) : hexOf(t.color);
    const ll = t.fixes.map((f) => [f[0], f[1]]);
    const tip = () => (wedstrijd ? naamVanTeam(t) : tooltipEl(t.name, t.color));
    const r = wedstrijd ? { renderer: sporenCanvas } : {};
    lijn(t.fixes, { color: hex, weight: 2, opacity: 0.6, ...r }, raw, wedstrijd ? null : tip());
    const pts = wedstrijd ? [] : t.fixes.map((f) => ({ m: L.circleMarker([f[0], f[1]], { radius: 2.5, color: hex, weight: 1, fillColor: hex, fillOpacity: 0.9, interactive: false, renderer: puntenCanvas }), ts: f[2] }));
    gpsPunten.push({ pts, n: 0 });
    // Geen spoor over de weg voor dit team (wel GPS-punten): het ruwe spoor in de laag "over de weg", zodat het team zichtbaar blijft.
    if (tracks.teams.some((x) => x.matched?.path?.length) && !t.matched?.path?.length) {
      lijn(t.fixes, { color: hex, weight: 3, opacity: 0.75, ...r }, matched, wedstrijd ? null : tip());
    }
    if (t.matched?.path?.length) {
      const pad = padMetTijden(t.matched.path, t.fixes, { maxSpeedMps: data.hike.settings?.maxSpeedMps ?? 3 });
      lijn(pad, { color: hex, weight: 4, opacity: 0.85, ...r }, matched, wedstrijd ? null : tip());
      for (const b of t.matched.bridges ?? []) {
        const bt = brugMetTijden(b, pad); // tijden naar de plek langs het pad (ook op een heen-en-terugroute)
        lijn(bt, { color: WIT, weight: 6, opacity: 0.9, interactive: false }, matched);
        lijn(bt, { color: hex, weight: 4, opacity: 0.9, dashArray: '2 9', lineCap: 'round' }, matched, `${t.name}: geen GPS, kortste weg`);
      }
    }
    bounds.extend(ll);
    tMin = Math.min(tMin, t.fixes[0][2]); tMax = Math.max(tMax, t.fixes[t.fixes.length - 1][2]);
    const dot = wedstrijd
      ? L.marker(ll[0], { icon: L.divIcon({ html: node('span', String(t.name), 'ht-nrstip'), className: 'nrstip-icon', iconSize: [0, 0], iconAnchor: [0, 0] }), title: tip() })
      : L.circleMarker(ll[0], { radius: 8, color: WIT, weight: 2, fillColor: hex, fillOpacity: 1 })
        .bindTooltip(tooltipEl(t.name, t.color), { direction: 'right', offset: [8, 0] });
    dots.push({ team: t, dot });
  }
  if (bounds.isValid()) map.fitBounds(bounds, { padding: [20, 20] }); else map.setView([52.2, 5.3], 7);
  const hasMatched = matched.getLayers().length > 0;
  const rawBtn = $('raw-btn');
  const setRaw = (on) => {
    rawBtn.setAttribute('aria-pressed', String(on));
    if (on || !hasMatched) raw.addTo(map); else raw.remove();
    if (hasMatched) matched.addTo(map);
  };
  rawBtn.hidden = !hasMatched;
  rawBtn.addEventListener('click', () => setRaw(rawBtn.getAttribute('aria-pressed') !== 'true'));
  setRaw(false);

  const slider = $('slider'); const play = $('play-btn'); const speedBtn = $('speed-btn');
  if (!dots.length) { $('no-tracks').hidden = false; slider.disabled = true; play.disabled = true; speedBtn.disabled = true; return; }
  // Tijd in een JS-variabele: de range-waarde kan naar een stap afronden.
  // Ronde 2 Taak 7: de hike opent op het begin van de tijdlijn (nog geen spoor).
  let cur = tMin;
  const basisStap = Math.max(1, (tMax - tMin) / 600); // 1×: 600 ticks × 100 ms = ca. 60 s afspeelduur
  let snelheid = SNELHEDEN[0];
  const zetSnelheid = (s) => {
    snelheid = s; speedBtn.textContent = `${s}×`;
    speedBtn.setAttribute('aria-label', `Afspeelsnelheid ${s}×, tik voor een andere snelheid`);
    slider.step = String(stapVoor(s, basisStap)); // pijltjestoetsen en slepen schalen mee
  };
  speedBtn.addEventListener('click', () => zetSnelheid(SNELHEDEN[(SNELHEDEN.indexOf(snelheid) + 1) % SNELHEDEN.length]));
  slider.min = String(tMin); slider.max = String(tMax); zetSnelheid(snelheid);
  const tekenSporen = (t) => {
    for (const s of sporen) {
      // Lege en volledige lijnen alleen opnieuw tekenen als hun stand verandert.
      const stand = !s.punten.length || t < s.punten[0][2] ? 'leeg' : t >= s.punten[s.punten.length - 1][2] ? 'vol' : 'deel';
      if (stand === s.stand && stand !== 'deel') continue;
      s.stand = stand;
      s.lijn.setLatLngs(spoorTot(s.punten, t).map((q) => [q[0], q[1]]));
    }
    for (const g of gpsPunten) {
      let n = g.n;
      while (n < g.pts.length && g.pts[n].ts <= t) g.pts[n++].m.addTo(raw);
      while (n > 0 && g.pts[n - 1].ts > t) raw.removeLayer(g.pts[--n].m); // uit de groep, niet alleen van de kaart
      g.n = n;
    }
  };
  const show = () => {
    const t = cur;
    slider.value = String(t);
    $('slider-time').textContent = formatTime(t);
    viewT = t >= tMax ? null : t; // einde van de schuifbalk = exacte eindstand, ook met late overrides
    recolor();
    tekenSporen(t >= tMax ? Infinity : t);
    for (const { team, dot } of dots) {
      const p = positionAt(team.fixes, t);
      if (p) {
        dot.setLatLng(p.p);
        if (wedstrijd) { if (dot.oud !== p.stale) { dot.oud = p.stale; dot.getElement()?.firstElementChild?.classList.toggle('ht-nrstip--oud', p.stale); } }
        else dot.setStyle({ fillOpacity: p.stale ? 0.3 : 1, opacity: p.stale ? 0.4 : 1 });
        if (!map.hasLayer(dot)) dot.addTo(map);
      } else if (map.hasLayer(dot)) dot.remove();
    }
  };
  // Aan het eind van de schuifbalk telt het als eindstand, ook als de stap niet precies op tMax uitkomt.
  slider.addEventListener('input', () => { const v = Number(slider.value); cur = v + Number(slider.step) > tMax ? tMax : v; show(); });
  let timer = null;
  const stopPlay = () => { clearInterval(timer); timer = null; play.innerHTML = icon('play'); play.setAttribute('aria-label', 'Afspelen'); };
  play.addEventListener('click', () => {
    if (timer) return stopPlay();
    if (cur >= tMax - stapVoor(snelheid, basisStap)) cur = tMin; // aan het eind: opnieuw vanaf het begin
    show();
    timer = setInterval(() => {
      cur = Math.min(tMax, cur + stapVoor(snelheid, basisStap)); show();
      if (cur >= tMax) stopPlay();
    }, 100);
    play.innerHTML = icon('pauze'); play.setAttribute('aria-label', 'Pauzeren');
  });
  show();
}

function renderRanking(teams) {
  const tbody = $('ranking').querySelector('tbody'); tbody.replaceChildren();
  const sorted = [...teams].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.name.localeCompare(b.name, 'nl', { numeric: true }));
  for (const t of sorted) {
    const tr = node('tr'); tr.dataset.nummer = t.name;
    const corrText = (c) => `${signed(c.deltaMs)}${c.reason ? ` — ${c.reason}` : ''}`;
    const corr = node('td', null, 'gs-breed');
    if (!t.corrections.length) corr.textContent = '—';
    for (const c of t.corrections) corr.append(node('span', corrText(c), 'gs-corr'));
    const nameTd = node('td'); nameTd.append(teamLabel(t));
    if (t.clock.status !== 'finished') nameTd.append(node('span', 'niet gefinisht', 'gs-sub'));
    if (wachtOpControle(voorstelLijst, t.id)) nameTd.append(node('span', 'wacht op controle', 'ht-chip ht-chip--let-op gs-wacht'));
    // Smal scherm: correcties en eindtijd als tweede regel onder de teamnaam (de kolommen zijn dan verborgen).
    nameTd.append(node('span', `Eindtijd ${formatDuration(t.totalMs)}`, 'gs-sub gs-smal'));
    for (const c of t.corrections) nameTd.append(node('span', `Correctie ${corrText(c)}`, 'gs-sub gs-smal'));
    const weg = t.distanceSource === 'weg' ? ' over de weg' : '';
    nameTd.append(node('span', `${formatDistance(t.distanceM ?? 0)} gelopen${weg}`, 'gs-sub gs-smal'));
    // Fixronde 1 (J12): pauzetijd bij posten, op elk scherm.
    if (pauzeBijPostenTekst(t.postPauzeMs)) nameTd.append(node('span', pauzeBijPostenTekst(t.postPauzeMs), 'gs-sub gs-postpauze'));
    const plaats = node('td'); plaats.append(node('span', t.rank ?? '—', `ht-plaats${t.rank === 1 ? ' ht-plaats--1' : ''}`));
    tr.append(plaats, nameTd, node('td', formatDuration(t.clock.elapsedMs), 'num'), corr,
      node('td', formatDuration(t.totalMs), 'num gs-breed'), node('td', `${formatDistance(t.distanceM ?? 0)}${weg}`, 'num gs-breed'));
    tbody.append(tr);
  }
}

function renderCheckpointResults(data) {
  const box = $('cp-results'); box.replaceChildren();
  const order = data.checkpoints.map((c, i) => ({ seq: c.seq, i })).sort((a, b) => a.seq - b.seq);
  const list = node('ul', null, 'gs-cplijst');
  for (const t of wedstrijd ? sorteerTeams(data.teams, data.hike) : data.teams) {
    const li = node('li', null, 'gs-cpteam'); li.dataset.nummer = t.name;
    const kop = node('div', null, 'gs-cpkop'); kop.append(teamLabel(t));
    // Ronde 6 Taak 8: "wacht op post" alleen als het voorkomt.
    const tel = Object.entries(CP_LABELS).filter(([st]) => st !== 'wacht_op_post' || t.counts?.[st]).map(([st, label]) => `${t.counts?.[st] ?? 0} ${label.toLowerCase()}`).join(' · ');
    kop.append(node('span', tel, 'gs-cptel'));
    const grid = node('div', null, 'ht-raster');
    order.forEach(({ i }, n) => {
      const st = t.statuses?.[i] ?? 'pending';
      const bron = bronLabel(t.bronnen?.[i]);
      const c = node('span', String(n + 1), `ht-cel ${CEL[st] ?? ''} ht-team ht-team--${t.color}`); c.title = `Checkpoint ${n + 1}: ${CP_LABELS[st]}${st === 'wacht_op_post' && t.wachtOpPost ? ` ${t.wachtOpPost.postLabel}` : ''}${bron ? ` (${bron})` : ''}`;
      grid.append(c);
    });
    li.append(kop, grid);
    // Ronde 5 Taak 8 (I16): label bij checkpoints die niet live zijn afgestreept.
    const metBron = order.map(({ i }, n) => ({ n, b: bronLabel(t.bronnen?.[i]) })).filter((x) => x.b);
    if (metBron.length) li.append(node('p', metBron.map((x) => `CP ${x.n + 1} ${x.b}`).join(', '), 'gs-sub gs-bron'));
    list.append(li);
  }
  box.append(list);
  const leg = $('cp-legend'); leg.replaceChildren();
  const metWacht = data.teams.some((t) => t.counts?.wacht_op_post);
  for (const [st, label] of Object.entries(CP_LABELS)) {
    if (st === 'wacht_op_post' && !metWacht) continue;
    // Legenda in den-groen: in het raster krijgen gevulde cellen de teamkleur.
    const s = node('span'); const c = node('span', '', `ht-cel ${CEL[st]} ht-team gs-legcel`); c.setAttribute('aria-hidden', 'true');
    s.append(c, document.createTextNode(label)); leg.append(s);
  }
  if (!wedstrijd) leg.append(node('span', 'Gevulde vakjes hebben de kleur van het team.', 'gs-legnoot'));
}

function renderLog(data) {
  const hikeDay = data.hike.date;
  const stamp = (ts) => {
    const d = new Date(ts); const p = (n) => String(n).padStart(2, '0');
    const day = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    return day === hikeDay ? formatTime(ts) : `${d.toLocaleDateString('nl-NL')} ${formatTime(ts)}`;
  };
  const byId = new Map(data.teams.map((t) => [t.id, weergaveNaam(t, data.hike)]));
  const teamName = (id) => byId.get(id);
  const alertText = (a) => {
    let s = a.kind === 'off_route'
      ? `Melding: ${teamName(a.teamId) ?? 'onbekend team'} buiten de route (${a.n}e melding)`
      : `Melding: ${teamName(a.teamId) ?? 'onbekend team'} staat stil (${a.n}e melding)`;
    if (a.dismissedAt) s += `, afgehandeld om ${formatTime(a.dismissedAt)}${a.dismissedBy ? ` door ${a.dismissedBy}` : ''}`;
    return s;
  };
  const items = [
    ...data.alerts.map((a) => ({ at: a.createdAt, actor: null, text: alertText(a) })),
    // Ronde 5 Taak 8: voorstel-regels noemen de naam al ("… goedgekeurd door Naam").
    ...data.log.map((e) => ({ at: e.at, actor: e.actor, actorInTekst: e.action.startsWith('voorstel.'), text: describeAction(e, teamName) })),
  ].sort((a, b) => b.at - a.at);
  const ul = $('log'); ul.replaceChildren();
  if (!items.length) ul.append(node('li', 'Geen meldingen of acties.'));
  for (const it of items) {
    const li = node('li'); const time = node('time', stamp(it.at)); time.dateTime = new Date(it.at).toISOString();
    li.append(time, node('span', it.text));
    if (it.actor && !it.actorInTekst) li.append(node('span', `— ${it.actor}`, 'gs-actor'));
    ul.append(li);
  }
}

/** Taak 16: zoekveld op nummer filtert klassement en checkpoints per team (alleen hidden, niets opnieuw bouwen). */
function filterOpNummer() {
  const veld = $('rank-zoek-veld');
  for (const r of document.querySelectorAll('#ranking tbody tr, #cp-results li[data-nummer]')) r.hidden = !pastBijNummer(r.dataset.nummer, veld.value);
}
function zoekOpNummer() {
  $('rank-zoek').hidden = false;
  $('rank-zoek-veld').addEventListener('input', filterOpNummer);
}

/** Ronde 5 Taak 8: banner "Uitslag voorlopig …" / "Voorstellen worden berekend …". */
function toonBanner() {
  const tekst = wachtTekst(voorstelLijst);
  const b = $('voorstel-banner'); b.textContent = tekst ?? ''; b.hidden = !tekst;
}

/** Na een besluit: uitslag opnieuw ophalen en klassement, checkpoints en log opnieuw tekenen (het zoekfilter blijft). */
// Loopt er al een verzoek, dan na afloop nog één keer herladen (anders mist het overzicht het laatste besluit).
let herlaadBezig = null, herlaadNogEens = false;
async function herlaadUitslag() {
  if (herlaadBezig) { herlaadNogEens = true; return herlaadBezig; }
  herlaadBezig = (async () => {
    do {
      herlaadNogEens = false;
      try {
        const data = await apiFetch(`/api/hikes/${hikeId}/results`);
        renderRanking(data.teams); renderCheckpointResults(data); renderLog(data);
        if (wedstrijd) filterOpNummer();
      } catch (e) { say(e.message); }
    } while (herlaadNogEens);
    herlaadBezig = null;
  })();
  return herlaadBezig;
}

async function load() {
  if (!Number.isInteger(hikeId) || hikeId <= 0) return laadFout('Geen geldige hike gekozen.');
  let data; let tracks;
  try {
    [data, tracks] = await Promise.all([apiFetch(`/api/hikes/${hikeId}/results`), apiFetch(`/api/hikes/${hikeId}/tracks?matched=1`)]);
  } catch (e) {
    if (e.status === 401 || e.status === 403) return toLogin();
    return laadFout(e.status === 404 ? 'Deze hike bestaat niet.' : e.message);
  }
  const { hike } = data;
  wedstrijd = isWedstrijd(hike);
  document.title = `Hike Tracker - ${hike.name}`;
  $('hike-name').textContent = hike.name;
  $('hike-date').textContent = formatDate(hike.date);
  const st = $('hike-status'); st.textContent = STATUS[hike.status] ?? hike.status; st.className = `ht-chip ${STATUS_CHIP[hike.status] ?? 'ht-chip--rust'}`; st.hidden = false;

  $('csv-btn').addEventListener('click', () => download(`/api/hikes/${hike.id}/export.csv`, 'hike.csv'));
  const gpx = $('gpx-btns');
  if (wedstrijd && data.teams.length) { // eindreview: zonder patrouilles geen lege keuzelijst (anders /api/teams//track.gpx)
    // fix 1: in de wedstrijdmodus één keuzelijst + één knop i.p.v. een knop per patrouille.
    const sel = node('select', null, 'ht-invoer gs-gpxkeuze'); sel.setAttribute('aria-label', 'Patrouille');
    for (const t of sorteerTeams(data.teams, hike)) { const o = node('option', weergaveNaam(t, hike)); o.value = String(t.id); sel.append(o); }
    const b = node('button', null, 'ht-btn ht-btn--secundair ht-btn--klein'); b.type = 'button';
    b.innerHTML = icon('export'); b.append('Download GPX');
    b.addEventListener('click', () => download(`/api/teams/${sel.value}/track.gpx`, 'team.gpx'));
    gpx.append(sel, b);
  }
  for (const t of wedstrijd ? [] : data.teams) {
    const b = node('button', null, 'ht-btn ht-btn--secundair ht-btn--klein'); b.type = 'button';
    b.innerHTML = icon('export'); b.append(`GPX ${t.name}`);
    b.addEventListener('click', () => download(`/api/teams/${t.id}/track.gpx`, 'team.gpx'));
    gpx.append(b);
  }
  // Ronde 2 Taak 8: archief is alleen-lezen; verwijderen kan alleen hier (met bevestiging, K5).
  const del = $('delete-btn');
  if (hike.status === 'finished') {
    del.hidden = false;
    del.addEventListener('click', async () => {
      if (!confirm(`Hike "${hike.name}" definitief verwijderen? Dit kan niet ongedaan worden.`)) return;
      try { await apiFetch(`/api/hikes/${hike.id}`, { method: 'DELETE' }); location.href = '/archief.html'; } catch (e) { say(e.message); }
    });
  }
  renderRanking(data.teams);
  renderCheckpointResults(data);
  if (wedstrijd) zoekOpNummer();
  renderLog(data);
  buildMap(data, tracks);
  if (hike.status === 'finished') startVoorstellen(data);
}

/** Ronde 5 Taak 8: sectie "Voorstellen", banner en "wacht op controle" (alleen bij een afgeronde hike). */
function startVoorstellen(data) {
  let eerste = true;
  const sectie = maakVoorstellen({
    hike: data.hike, teams: wedstrijd ? sorteerTeams(data.teams, data.hike) : data.teams,
    els: { sectie: $('voorstellen'), info: $('voorstel-info'), bulk: $('voorstel-bulk'), lijst: $('voorstel-lijst') },
    naamVan: naamVanTeam, melding: say,
    onVeranderd: (lijst) => {
      voorstelLijst = lijst; toonBanner();
      if (eerste) { eerste = false; renderRanking(data.teams); if (wedstrijd) filterOpNummer(); return; }
      herlaadUitslag();
    },
  });
  sectie.laad();
  // Andere leiding beoordeelt, of de berekening is klaar: opnieuw laden.
  try {
    const socket = connectSocket();
    socket.on('voorstellen', (m) => { if (m?.hikeId === data.hike.id) sectie.laad(); });
  } catch { /* zonder socket: alleen eigen wijzigingen */ }
}

decorate();
if (!getToken()) toLogin(); else load();
