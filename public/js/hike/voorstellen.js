// Ronde 5 Taak 8 (I11, P10, P12): sectie "Voorstellen" op de hikepagina (alleen leiding, alleen bij een afgeronde hike).
// Bovenaan pure helpers (getest met node --test, test/voorstellen.page.test.js); maakVoorstellen raakt pas bij aanroep de DOM.
// Teamnamen en teksten alleen via textContent.
import { apiFetch } from '../shared/api.js';
import { formatTime } from '../shared/format.js';

/** Standaarddrempel, zelfde als BULK_KANS op de server (server/logic/voorstellen.js). */
export const BULK_KANS = 0.9;

const alleVoorstellen = (lijst) => (lijst?.teams ?? []).flatMap((t) => t.voorstellen);

/** Aantal open voorstellen. */
export const telOpen = (lijst) => alleVoorstellen(lijst).filter((v) => v.status === 'open').length;
/** Ronde 6 Taak 2: keuzes voor de drempel (procent) en de drempel van een hike (instelling voorstelDrempel, standaard 90). */
export const DREMPELS = [50, 70, 80, 90, 95, 99];
export const drempelVan = (hike) => {
  const d = hike?.settings?.voorstelDrempel;
  return Number.isInteger(d) && d >= 50 && d <= 99 ? d : Math.round(BULK_KANS * 100);
};
/** Aantal open voorstellen met kans ≥ drempel % (de bulkknop). Zelfde vergelijking als de server. */
export const bulkAantal = (lijst, drempel = Math.round(BULK_KANS * 100)) =>
  alleVoorstellen(lijst).filter((v) => v.status === 'open' && v.kans * 100 >= drempel - 1e-9).length;
/** Set van teamIds met minstens één open voorstel. */
export const teamsOpen = (lijst) => new Set((lijst?.teams ?? []).filter((t) => t.voorstellen.some((v) => v.status === 'open')).map((t) => t.teamId));

/** Bannertekst: tijdens het rekenen, of zolang er open voorstellen zijn; anders null. */
/** Uitlegregel boven de sectie, per runstatus (eindreview M-3: bij 'overgeslagen' is er niet gerekend). */
export function infoTekst(lijst) {
  const status = lijst?.run?.status ?? null;
  return status === 'bezig' ? 'Voorstellen worden berekend …'
    : status === 'fout' ? 'Voorstellen konden niet worden berekend.'
      : status === 'overgeslagen' ? 'Voor deze hike zijn geen voorstellen berekend (afgerond vóór deze functie).'
        : !alleVoorstellen(lijst).length ? 'Geen voorstellen voor deze hike.'
          : 'Controleer per patrouille de voorgestelde checkpoints. Akkoord telt het checkpoint als gehaald.';
}

export function wachtTekst(lijst) {
  if (lijst?.run?.status === 'bezig') return 'Voorstellen worden berekend …';
  const n = telOpen(lijst);
  if (!n) return null;
  return n === 1 ? 'Uitslag voorlopig: 1 voorstel wacht op controle.' : `Uitslag voorlopig: ${n} voorstellen wachten op controle.`;
}

/** Klassement: "wacht op controle" voor dit team? (run bezig = alle teams). */
export const wachtOpControle = (lijst, teamId) => lijst?.run?.status === 'bezig' || teamsOpen(lijst).has(teamId);

/** Niet-gehaald checkpoint zonder voorstel: "geen gegevens" of "ver weg (± X m)". */
export function zonderTekst(z) {
  if (z.reden === 'ver_weg') return z.dichtstbijM != null ? `ver weg (± ${Math.round(z.dichtstbijM)} m)` : 'ver weg';
  return 'geen gegevens';
}

/** Per patrouille (in de volgorde van `teams`) de voorstellen en checkpoints zonder voorstel, op checkpointnummer; lege weg. */
export function groepeerPerPatrouille(lijst, teams) {
  const per = new Map((lijst?.teams ?? []).map((t) => [t.teamId, t]));
  const out = [];
  for (const team of teams) {
    const t = per.get(team.id);
    if (!t || (!t.voorstellen.length && !t.zonder.length)) continue;
    const voorstellen = [...t.voorstellen].sort((a, b) => a.seq - b.seq);
    out.push({ team, voorstellen, zonder: [...t.zonder].sort((a, b) => a.seq - b.seq), open: voorstellen.filter((v) => v.status === 'open').length });
  }
  return out;
}

const STATUS_TEKST = { open: 'Open', akkoord: 'Akkoord', geweigerd: 'Geweigerd' };
const STATUS_CHIP = { open: 'ht-chip--let-op', akkoord: 'ht-chip--goed', geweigerd: 'ht-chip--rust' };

/**
 * Bouwt de sectie. els: { sectie, info, bulk, lijst }. naamVan(team) → weergavenaam. onVeranderd(lijst) na elke wijziging
 * (en na laden), zodat de pagina banner en klassement bijwerkt. Geeft { laad } terug (ook voor het realtime-event).
 */
export function maakVoorstellen({ hike, teams, els, naamVan, onVeranderd, melding }) {
  const L = globalThis.L;
  const node = (tag, txt, cls) => { const n = document.createElement(tag); if (txt != null) n.textContent = txt; if (cls) n.className = cls; return n; };
  const knop = (txt, cls, fn) => { const b = node('button', txt, `ht-btn ${cls}`); b.type = 'button'; b.addEventListener('click', fn); return b; };
  let lijst = null;
  const openTeams = new Set(); // uitgeklapte patrouilles blijven open bij opnieuw tekenen
  const blokken = new Map(); // teamId → <details>
  // Ronde 6 Taak 2: keuzelijst voor de drempel, vóór de bulkknop.
  let drempel = drempelVan(hike);
  const keuze = node('label', null, 'gs-vdrempel');
  const select = node('select', null, 'ht-invoer gs-vdrempel__select');
  select.id = 'voorstel-drempel';
  for (const d of DREMPELS) { const o = node('option', `${d} %`); o.value = String(d); select.append(o); }
  select.value = String(drempel);
  keuze.append(node('span', 'Overnemen vanaf kans'), select);
  keuze.hidden = true;
  els.bulk.before(keuze);
  select.addEventListener('change', async () => {
    drempel = Number(select.value);
    tekenKop();
    try {
      await apiFetch(`/api/hikes/${hike.id}/voorstellen/drempel`, { method: 'PUT', body: { drempel } });
      hike.settings = { ...(hike.settings ?? {}), voorstelDrempel: drempel };
    } catch (e) { melding(e.message); }
  });

  async function beslis(v, besluit, groep) {
    try {
      await apiFetch(`/api/voorstellen/${v.id}`, { method: 'POST', body: { besluit } });
      v.status = besluit;
      groep.open = groep.voorstellen.filter((x) => x.status === 'open').length;
      tekenBlok(groep);
      tekenKop();
      onVeranderd(lijst);
    } catch (e) { melding(e.message); }
  }

  async function toonKaartje(v, plek, btn) {
    btn.disabled = true;
    try {
      const sp = await apiFetch(`/api/voorstellen/${v.id}/spoor`);
      const box = node('div', null, 'gs-vkaart'); plek.replaceChildren(box); btn.remove();
      const map = L.map(box, { scrollWheelZoom: false });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'osm-laag',
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
      const css = getComputedStyle(document.documentElement);
      const den = css.getPropertyValue('--den').trim(); const letOp = css.getPropertyValue('--let-op').trim();
      const bounds = L.latLngBounds([]);
      if (sp.checkpoint) {
        const c = [sp.checkpoint.lat, sp.checkpoint.lon];
        L.circle(c, { radius: hike.settings?.radiusM ?? 15, color: den, weight: 2, fillOpacity: 0.12 }).addTo(map);
        L.circleMarker(c, { radius: 5, color: den, fillColor: den, fillOpacity: 1 }).addTo(map);
        bounds.extend(c);
      }
      const pts = sp.fixes.map((f) => [f.lat, f.lon]);
      if (pts.length) L.polyline(pts, { color: letOp, weight: 2, opacity: 0.7 }).addTo(map);
      for (const f of sp.fixes) {
        L.circleMarker([f.lat, f.lon], { radius: 3, color: letOp, fillColor: letOp, fillOpacity: 0.9, weight: 1 })
          .bindTooltip(`${formatTime(f.ts)}${f.accuracy != null ? ` · ± ${Math.round(f.accuracy)} m` : ''}`).addTo(map);
        bounds.extend([f.lat, f.lon]);
      }
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [16, 16], maxZoom: 18 }); else map.setView([52.2, 5.3], 7);
      plek.append(node('p', 'Groen: checkpoint en straal. Oranje: locaties 2 minuten voor en na de passage.', 'gs-vnoot'));
    } catch (e) { btn.disabled = false; melding(e.message); }
  }

  function voorstelItem(v, groep) {
    const li = node('li', null, 'gs-voorstel');
    const kop = node('div', null, 'gs-vkop');
    kop.append(node('strong', `Checkpoint ${v.seq + 1}`), node('span', STATUS_TEKST[v.status] ?? v.status, `ht-chip ${STATUS_CHIP[v.status] ?? 'ht-chip--rust'}`));
    li.append(kop, node('p', `Passage om ${formatTime(v.at)}: ${v.uitleg}`, 'gs-vuitleg'));
    const acties = node('div', null, 'gs-vacties');
    if (v.status === 'open') {
      acties.append(knop('Akkoord', 'ht-btn--primair', () => beslis(v, 'akkoord', groep)),
        knop('Weigeren', 'ht-btn--secundair', () => beslis(v, 'geweigerd', groep)));
    } else {
      acties.append(knop('Terugdraaien', 'ht-btn--stil', () => beslis(v, 'open', groep)));
    }
    const plek = node('div', null, 'gs-vplek');
    const kaartBtn = knop('Toon kaartje', 'ht-btn--secundair', () => toonKaartje(v, plek, kaartBtn));
    acties.append(kaartBtn);
    li.append(acties, plek);
    return li;
  }

  function tekenBlok(groep) {
    const d = blokken.get(groep.team.id);
    const sum = node('summary', null, 'gs-vsum');
    sum.append(node('span', naamVan(groep.team), 'gs-team'),
      node('span', groep.open ? `${groep.open} open` : groep.voorstellen.length ? 'alles beoordeeld' : 'geen voorstellen', 'gs-sub'));
    const ul = node('ul', null, 'gs-vlijst');
    for (const v of groep.voorstellen) ul.append(voorstelItem(v, groep));
    d.replaceChildren(sum);
    if (groep.voorstellen.length) d.append(ul);
    if (groep.zonder.length) {
      const z = node('div', null, 'gs-vzonder');
      z.append(node('p', 'Niet gehaald, zonder voorstel:', 'gs-sub'));
      const zl = node('ul', null, 'gs-vzlijst');
      for (const x of groep.zonder) zl.append(node('li', `Checkpoint ${x.seq + 1}: ${zonderTekst(x)}`));
      z.append(zl); d.append(z);
    }
  }

  function tekenKop() {
    const n = bulkAantal(lijst, drempel);
    keuze.hidden = false;
    els.bulk.hidden = !n;
    els.bulk.textContent = `Alles met kans ≥ ${drempel} % overnemen (${n})`;
    els.bulk.dataset.aantal = String(n);
  }

  function teken() {
    els.sectie.hidden = false;
    blokken.clear();
    els.lijst.replaceChildren();
    const status = lijst?.run?.status ?? null;
    const groepen = status === 'klaar' ? groepeerPerPatrouille(lijst, teams) : [];
    els.info.textContent = infoTekst(lijst);
    if (status !== 'klaar') { els.bulk.hidden = true; keuze.hidden = true; return; }
    tekenKop();
    for (const g of groepen) {
      const d = node('details', null, 'gs-vteam');
      d.open = openTeams.has(g.team.id);
      d.addEventListener('toggle', () => { if (d.open) openTeams.add(g.team.id); else openTeams.delete(g.team.id); });
      blokken.set(g.team.id, d);
      tekenBlok(g);
      els.lijst.append(d);
    }
  }

  els.bulk.addEventListener('click', async () => {
    const n = Number(els.bulk.dataset.aantal);
    if (!n || !confirm(`${n === 1 ? '1 voorstel' : `${n} voorstellen`} met kans ≥ ${drempel} % overnemen? Deze checkpoints tellen dan als gehaald.`)) return;
    els.bulk.disabled = true;
    try { await apiFetch(`/api/hikes/${hike.id}/voorstellen/alles-boven`, { method: 'POST', body: { drempel, verwacht: n } }); await laad(); } catch (e) { melding(e.message); } finally { els.bulk.disabled = false; }
  });

  async function laad() {
    try { lijst = await apiFetch(`/api/hikes/${hike.id}/voorstellen`); } catch (e) { melding(e.message); return null; }
    teken();
    onVeranderd(lijst);
    return lijst;
  }
  return { laad };
}
