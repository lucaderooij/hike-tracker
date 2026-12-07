// Bouwt de preview.html-bestanden van het design system (en een lokale testpagina).
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { forest } from './forest.mjs';

// P = docs/design-system. Optioneel argv[2]: map voor losse testpagina's.
const P = join(dirname(fileURLToPath(import.meta.url)), '..');
const TESTDIR = process.argv[2];

export const ic = {
  persoon: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.7-3.8 3.4-6 7-6s6.3 2.2 7 6"/>',
  kaart: '<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4Z"/><path d="M9 4v14M15 6v14"/>',
  teams: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.3 3-5 6-5s5.4 1.7 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14.2c2.3.2 4 1.7 4.5 4.3"/>',
  bel: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
  geluid: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  geluiduit: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5m0-5-5 5"/>',
  locatie: '<path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21Z"/><circle cx="12" cy="9.8" r="2.4"/>',
  klok: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  signaal: '<path d="M2.5 9.5a14 14 0 0 1 19 0M5.5 12.8a9.5 9.5 0 0 1 13 0M8.6 16a5 5 0 0 1 6.8 0"/><circle cx="12" cy="19" r="1" fill="currentColor"/>',
  wachtrij: '<path d="M7 18.5h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.5 1.6A3.3 3.3 0 0 0 7 18.5Z"/><path d="M12 15.5v-5m-2.2 2.2L12 10.5l2.2 2.2"/>',
  richt: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
  sluit: '<path d="m6.5 6.5 11 11m0-11-11 11"/>',
  vink: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  pauze: '<path d="M9 6v12M15 6v12"/>',
  play: '<path d="M8 5.5v13l10-6.5z"/>',
  vlag: '<path d="M5.5 21V4M5.5 4.5h11l-2.5 4 2.5 4h-11"/>',
  instellingen: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M4.2 7.5l2 1.2M17.8 15.3l2 1.2M4.2 16.5l2-1.2M17.8 8.7l2-1.2"/><circle cx="12" cy="12" r="6.6"/>',
  archief: '<rect x="3.5" y="4.5" width="17" height="4.5" rx="1.5"/><path d="M5 9v9.5c0 .8.7 1.5 1.5 1.5h11c.8 0 1.5-.7 1.5-1.5V9M10 13h4"/>',
  export: '<path d="M12 4v11m-4-4 4 4 4-4M5 19.5h14"/>',
  den: '<path d="M12 3 7.5 9.5h2.5L6.5 14h3L5.5 19h13l-4-5h3L14 9.5h2.5L12 3Z"/><path d="M12 19v2.5"/>',
  waarschuwing: '<path d="M12 4 2.8 19.5h18.4L12 4Z"/><path d="M12 10v4.5"/><circle cx="12" cy="17" r=".9" fill="currentColor"/>',
  scherm: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
  terug: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  menu: '<path d="M4.5 7h15M4.5 12h15M4.5 17h15"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".9" fill="currentColor"/>',
  bericht: '<path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11l-4.5 3.5v-3.5a2 2 0 0 1-2-2z"/><path d="M8.5 9.5h7M8.5 12.5h4.5"/>',
  // Ronde 6 Taak 3: post (plek waar leiding staat) — tent met vlaggetje.
  post: '<path d="M3 20.5 10.5 8l7.5 12.5M2 20.5h17"/><path d="M10.5 20.5 8 16.5"/><path d="M10.5 8V3.5l5 1.8-5 1.8"/>',
};
/** Gedeelde attributen van elk icoon-<svg> (ook gebruikt door export-app.mjs voor public/js/shared/icons.js). */
export const ICON_SVG_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
export const icon = (n, extra = '') => `<svg ${ICON_SVG_ATTRS}${extra}>${ic[n]}</svg>`;

export const logo = `<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="15" fill="var(--den)"/><circle cx="34" cy="14" r="5" fill="var(--maan)"/><path d="M22 8 13.5 20h4.5L11 29h5.5L9.5 38h25L27.5 29H33l-7-9h4.5L22 8Z" fill="var(--op-den)"/><path d="M22 38v4" stroke="var(--op-den)" stroke-width="3" stroke-linecap="round"/></svg>`;

export const bos = (o) => forest(o);

export function cpMarker({ nr, q }) {
  // q: per team [rood, geel, blauw, groen] status: 'leeg' | 'gehaald' | 'open' | 'goedgekeurd' | 'afgekeurd'
  const teams = ['rood', 'geel', 'blauw', 'groen'];
  const paths = ['M22 22 L22 4 A18 18 0 0 1 40 22 Z', 'M22 22 L40 22 A18 18 0 0 1 22 40 Z', 'M22 22 L22 40 A18 18 0 0 1 4 22 Z', 'M22 22 L4 22 A18 18 0 0 1 22 4 Z'];
  const cx = [[29, 15], [29, 29], [15, 29], [15, 15]];
  let defs = '', body = '';
  q.forEach((s, i) => {
    const t = `var(--team-${teams[i]})`;
    if (s === 'gehaald' || s === 'goedgekeurd') body += `<path d="${paths[i]}" fill="${t}"/>`;
    else if (s === 'open') { defs += `<pattern id="h${nr}${i}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#fff"/><rect width="2.4" height="5" fill="${t}"/></pattern>`; body += `<path d="${paths[i]}" fill="url(#h${nr}${i})"/>`; }
    else body += `<path d="${paths[i]}" fill="#fff"/>`;
    const [x, y] = cx[i];
    if (s === 'goedgekeurd') body += `<path d="m${x - 3.5} ${y} 2.5 2.5 4.5-5" fill="none" stroke="${i === 1 || i === 3 ? 'var(--team-op-licht)' : '#fff'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (s === 'afgekeurd') body += `<path d="${paths[i]}" fill="#fff"/><path d="m${x - 3.5} ${y - 3.5} 7 7m0-7-7 7" stroke="var(--afgekeurd)" stroke-width="2.4" stroke-linecap="round"/>`;
  });
  return `<div class="ht-cp"><svg viewBox="0 0 44 44"><defs>${defs}</defs><circle cx="22" cy="22" r="21" fill="var(--inkt)" opacity=".18"/>${body}<circle cx="22" cy="22" r="18" fill="none" stroke="var(--inkt)" stroke-width="2"/><path d="M22 4v36M4 22h36" stroke="var(--inkt)" stroke-width="1" opacity=".35"/></svg><span class="ht-cp__nr">${nr}</span></div>`;
}

export const page = (marker, body, style = '') => `${marker}
<style>
html, body { margin: 0; background: var(--grond); }
${style}
</style>
<div class="ht">${body}</div>
`;

export const C = {};

/* ---------------- Basis ---------------- */
C.Knop = page('<!-- @dsCard group="Basis" height=230 subtitle="Pil-vormig, ≥48px, primair = dennengroen" -->', `
<div class="wrap">
  <div class="row"><button class="ht-btn ht-btn--primair">Inloggen</button><button class="ht-btn ht-btn--secundair">${icon('export')}Exporteer CSV</button><button class="ht-btn ht-btn--stil">Annuleren</button><button class="ht-btn ht-btn--gevaar">Hike afronden</button><button class="ht-btn ht-btn--primair" disabled>Bezig…</button></div>
  <div class="row"><button class="ht-btn ht-btn--primair ht-btn--klein">${icon('pauze')}Pauze</button><button class="ht-btn ht-btn--secundair ht-btn--klein">${icon('play')}Hervat</button><button class="ht-btn ht-btn--secundair ht-btn--klein">${icon('vlag')}Stop</button></div>
  <div style="max-width:380px"><button class="ht-btn ht-btn--primair ht-btn--groot ht-btn--blok">${icon('locatie')}Start tracking</button></div>
</div>`, `.wrap{padding:24px;display:grid;gap:16px}.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}`);

C.Veld = page('<!-- @dsCard group="Basis" height=300 subtitle="Label boven, ruime raakvlakken, code-variant" -->', `
<div class="wrap">
  <div class="ht-veld"><label class="ht-veld__label" for="a">Teamcode</label><input id="a" class="ht-invoer ht-invoer--code" value="VOS7K2" autocomplete="off"><span class="ht-veld__hulp">Staat op het briefje of de QR-code van je patrouille.</span></div>
  <div class="ht-veld"><label class="ht-veld__label" for="b">Naam</label><input id="b" class="ht-invoer" placeholder="Bijv. Akela"></div>
  <div class="ht-veld"><label class="ht-veld__label" for="c">Leidingcode</label><input id="c" class="ht-invoer" type="password" value="geheim12" aria-invalid="true"><span class="ht-veld__fout">Deze code klopt niet.</span></div>
  <div class="ht-veld"><label class="ht-veld__label" for="d">Afstreepstraal (m)</label><input id="d" class="ht-invoer ht-num" type="number" value="15"><span class="ht-veld__hulp">5–50 m. Mediaan nauwkeurigheid vorige hike: 6 m.</span></div>
</div>`, `.wrap{padding:24px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 24px}`);

C.Schakelaar = page('<!-- @dsCard group="Basis" height=120 subtitle="Aan/uit, zoals Deel mijn locatie" -->', `
<div class="wrap"><label class="ht-schakel"><input type="checkbox" checked><span class="ht-schakel__baan"></span>Deel mijn locatie</label><label class="ht-schakel"><input type="checkbox"><span class="ht-schakel__baan"></span>Scherm aan houden</label></div>`, `.wrap{padding:24px;display:flex;gap:32px;flex-wrap:wrap}`);

C.Menu = page('<!-- @dsCard group="Basis" height=420 subtitle="Eén menuknop in de kopbalk: paginalinks en schakelaars" -->', `
<header class="ht-balk" style="position:relative"><span data-logo>${logo}</span><h1 class="ht-balk__titel">Leiding</h1>
  <details class="ht-menu" open><summary class="ht-menu__knop">${icon('menu')}<span>Menu</span></summary>
    <div class="ht-menu__lijst"><nav class="ht-menu__nav">
      <a class="ht-menu__link" href="#" aria-current="page">${icon('kaart')}<span>Live kaart</span></a>
      <a class="ht-menu__link" href="#">${icon('instellingen')}<span>Beheer</span></a>
      <a class="ht-menu__link" href="#">${icon('archief')}<span>Archief</span></a></nav>
      <div class="ht-menu__schakelaars"><label class="ht-schakel"><input type="checkbox" checked><span class="ht-schakel__baan"></span>Deel mijn locatie</label></div>
    </div></details>
</header>`, `.ht-balk span[data-logo] svg{width:34px;height:34px;display:block}`);

C.Pil = page('<!-- @dsCard group="Basis" height=160 subtitle="Kleine pil bovenaan: een uitgestelde vraag weer openen (Wie ben jij?)" -->', `
<div class="wrap"><button type="button" class="ht-pil" aria-label="Wie ben jij? Vul je naam en telefoonnummer in">${icon('persoon')}<span>Wie ben jij?</span></button>
<div data-theme="nacht" style="padding:16px;background:var(--grond);border-radius:var(--radius-l)"><button type="button" class="ht-pil" aria-label="Wie ben jij? Vul je naam en telefoonnummer in">${icon('persoon')}<span>Wie ben jij?</span></button></div></div>`, `.wrap{padding:24px;display:flex;gap:24px;align-items:center;flex-wrap:wrap}`);

C.Info = page('<!-- @dsCard group="Basis" height=300 subtitle="Toelichting achter een ⓘ naast de veldtitel" -->', `
<div class="wrap">
  <div class="ht-veld"><div class="ht-veld__kop"><label class="ht-veld__label" for="i1">Afstreepstraal (m)</label><button type="button" class="ht-info" aria-label="Uitleg over Afstreepstraal (m)" aria-expanded="true">${icon('info')}</button></div><input id="i1" class="ht-invoer ht-num" type="number" value="15"></div>
  <div class="ht-info__pop" role="dialog" aria-label="Afstreepstraal (m)" style="position:static"><div class="ht-info__kop"><strong class="ht-info__titel">Afstreepstraal (m)</strong><button type="button" class="ht-info__sluit" aria-label="Sluiten">${icon('sluit')}</button></div><p class="ht-info__tekst">Zo dichtbij moet een patrouille bij een kruispunt komen om het af te strepen. Bijvoorbeeld 15 m.</p></div>
</div>`, `.wrap{padding:24px;display:grid;gap:12px;max-width:360px}`);

C.Segment = page('<!-- @dsCard group="Basis" height=170 subtitle="Tabs als pil-rail" -->', `
<div class="wrap">
  <div class="ht-segment" role="tablist" style="max-width:360px"><button class="ht-segment__tab" role="tab" aria-selected="true">Patrouille</button><button class="ht-segment__tab" role="tab" aria-selected="false">Leiding</button></div>
  <div class="ht-segment" role="tablist" style="max-width:420px"><button class="ht-segment__tab" role="tab" aria-selected="false">${icon('kaart')}Kaart</button><button class="ht-segment__tab" role="tab" aria-selected="true">${icon('teams')}Teams</button><button class="ht-segment__tab" role="tab" aria-selected="false">${icon('bel')}Meldingen <span class="ht-teller">2</span></button></div>
</div>`, `.wrap{padding:24px;display:grid;gap:16px}`);

C.Chip = page('<!-- @dsCard group="Basis" height=150 subtitle="Labels en statussen, hoofdletters" -->', `
<div class="wrap">
  <div class="row"><span class="ht-chip">Patrouille</span><span class="ht-chip ht-chip--blad">Concept</span><span class="ht-chip ht-chip--goed ht-chip--dot">Actief</span><span class="ht-chip ht-chip--info">Afgerond</span></div>
  <div class="row"><span class="ht-chip ht-chip--goed ht-chip--dot">Loopt</span><span class="ht-chip ht-chip--let-op ht-chip--dot">Pauze</span><span class="ht-chip ht-chip--info ht-chip--dot">Gefinisht</span><span class="ht-chip ht-chip--rust ht-chip--dot">Niet gestart</span><span class="ht-chip ht-chip--fout ht-chip--dot">5 min geen checkpoint</span></div>
</div>`, `.wrap{padding:24px;display:grid;gap:14px}.row{display:flex;flex-wrap:wrap;gap:8px}`);

/* ---------------- Inhoud ---------------- */
C.Kaart = page('<!-- @dsCard group="Inhoud" height=330 subtitle="Papieren kaart met serif-kop en icoon (referentie 2)" -->', `
<div class="wrap">
  <section class="ht-kaart"><div class="ht-kaart__kop">${icon('vlag')}<h2 class="ht-kaart__titel">Klassement</h2><a class="ht-kaart__actie" href="#">Alles</a></div>
    <p style="margin:0" class="ht-muted">Gemeten tijd inclusief correcties. Snelste patrouille bovenaan.</p>
    <hr class="ht-scheiding"><div style="display:flex;gap:12px;align-items:center"><span class="ht-plaats ht-plaats--1">1</span><span class="ht-team ht-team--blauw"><span class="ht-schijf ht-schijf--s"></span></span><strong style="flex:1">De Bevers</strong><span class="ht-num" style="font-weight:700">1:21:08</span></div>
  </section>
  <section class="ht-kaart"><div class="ht-kaart__kop">${icon('instellingen')}<h2 class="ht-kaart__titel">Instellingen</h2></div>
    <p style="margin:0 0 12px" class="ht-muted">Afstreepstraal, meldingsdrempel en vooruitkijkvenster.</p>
    <span class="ht-chip ht-chip--rust">15 m</span> <span class="ht-chip ht-chip--rust">5 min</span> <span class="ht-chip ht-chip--rust">8 checkpoints</span>
  </section>
</div>`, `.wrap{padding:24px;display:grid;grid-template-columns:1fr 1fr;gap:20px}`);

C.Teamkaart = page('<!-- @dsCard group="Inhoud" height=470 subtitle="Per patrouille: kleur + naam, klok, voortgang, acties" -->', `
<div class="wrap">
  <article class="ht-teamkaart ht-team ht-team--rood">
    <div class="ht-teamkaart__kop"><span class="ht-schijf">R</span><div><h3 class="ht-teamkaart__naam">De Vossen</h3><div class="ht-teamkaart__sub">± 6 m · 4 s geleden</div></div><div class="ht-teamkaart__klok">0:42:17</div></div>
    <div class="ht-teamkaart__telling"><span class="ht-chip ht-chip--goed ht-chip--dot">Loopt</span><span class="ht-chip ht-chip--rust">CP 14 · 1 min</span></div>
    <div class="ht-voortgang"><div class="ht-voortgang__rij"><span>14 van 32 gehaald</span><span class="ht-muted">1 overgeslagen</span></div><div class="ht-voortgang__balk"><div class="ht-voortgang__vul" style="width:44%"></div></div></div>
    <div class="ht-teamkaart__acties"><button class="ht-btn ht-btn--secundair ht-btn--klein">${icon('pauze')}Pauze</button><button class="ht-btn ht-btn--stil ht-btn--klein">Correctie</button></div>
  </article>
  <article class="ht-teamkaart ht-team ht-team--geel">
    <div class="ht-teamkaart__kop"><span class="ht-schijf">G</span><div><h3 class="ht-teamkaart__naam">De Uilen</h3><div class="ht-teamkaart__sub"><span class="ht-let-op">± 19 m</span> · 9 s geleden</div></div><div class="ht-teamkaart__klok">0:44:02</div></div>
    <div class="ht-teamkaart__telling"><span class="ht-chip ht-chip--fout ht-chip--dot">6 min geen checkpoint</span></div>
    <div class="ht-voortgang"><div class="ht-voortgang__rij"><span>11 van 32 gehaald</span><span class="ht-muted">2 overgeslagen</span></div><div class="ht-voortgang__balk"><div class="ht-voortgang__vul" style="width:34%"></div></div></div>
    <div class="ht-teamkaart__acties"><button class="ht-btn ht-btn--secundair ht-btn--klein">${icon('pauze')}Pauze</button><button class="ht-btn ht-btn--stil ht-btn--klein">Correctie</button></div>
  </article>
  <article class="ht-teamkaart ht-teamkaart--aandacht ht-team ht-team--blauw">
    <div class="ht-teamkaart__kop"><span class="ht-schijf">B</span><div><h3 class="ht-teamkaart__naam">De Bevers</h3><div class="ht-teamkaart__sub">Vertrokken, klok loopt nog niet</div></div><div class="ht-teamkaart__klok ht-muted">–:–</div></div>
    <div class="ht-teamkaart__telling"><span class="ht-chip ht-chip--blad">Nog niet gestart</span></div>
    <div class="ht-teamkaart__acties"><button class="ht-btn ht-btn--primair ht-btn--klein">${icon('play')}Start klok</button></div>
  </article>
</div>`, `.wrap{padding:24px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;align-items:start}`);

C.Statuslijst = page('<!-- @dsCard group="Inhoud" height=380 subtitle="Patrouillestatus, kleur + woord" -->', `
<div class="wrap" data-theme="nacht"><div class="ht-kaart" style="max-width:420px">
<ul class="ht-status">
  <li>${icon('locatie')}<span class="ht-status__label">Tracking</span><span class="ht-status__waarde ht-goed"><span class="ht-stip ht-stip--goed"></span>Actief</span></li>
  <li>${icon('klok')}<span class="ht-status__label">Laatste locatie</span><span class="ht-status__waarde ht-num">21:14:03<small>3 s geleden</small></span></li>
  <li>${icon('richt')}<span class="ht-status__label">Nauwkeurigheid</span><span class="ht-status__waarde ht-goed"><span class="ht-stip ht-stip--goed"></span>± 6 m</span></li>
  <li>${icon('signaal')}<span class="ht-status__label">Verbinding</span><span class="ht-status__waarde ht-let-op"><span class="ht-stip ht-stip--let-op"></span>Traag</span></li>
  <li>${icon('wachtrij')}<span class="ht-status__label">Nog te versturen</span><span class="ht-status__waarde ht-num">0</span></li>
</ul></div></div>`, `.wrap{padding:24px;background:var(--grond);min-height:100%}`);

C.Klassement = page('<!-- @dsCard group="Inhoud" height=330 subtitle="Tabel met tabular cijfers" -->', `
<div class="wrap"><div class="ht-kaart"><table class="ht-tabel">
<thead><tr><th>Plaats</th><th>Team</th><th>Gemeten tijd</th><th>Correcties</th><th>Checkpoints</th></tr></thead>
<tbody>
<tr><td><span class="ht-plaats ht-plaats--1">1</span></td><td><span class="ht-team ht-team--blauw"><span class="ht-schijf ht-schijf--s"></span></span> &nbsp;De Bevers</td><td class="num"><strong>1:21:08</strong></td><td class="num ht-muted">−0:02:00</td><td class="num">31/32</td></tr>
<tr><td><span class="ht-plaats">2</span></td><td><span class="ht-team ht-team--rood"><span class="ht-schijf ht-schijf--s"></span></span> &nbsp;De Vossen</td><td class="num"><strong>1:24:51</strong></td><td class="num ht-muted">–</td><td class="num">32/32</td></tr>
<tr><td><span class="ht-plaats">3</span></td><td><span class="ht-team ht-team--groen"><span class="ht-schijf ht-schijf--s"></span></span> &nbsp;De Dassen</td><td class="num"><strong>1:30:12</strong></td><td class="num ht-muted">+0:05:00</td><td class="num">29/32</td></tr>
</tbody></table></div></div>`, `.wrap{padding:24px}`);

C.Checkpointraster = page('<!-- @dsCard group="Inhoud" height=230 subtitle="Resultaat per team: gehaald, goedgekeurd, open, afgekeurd" -->', `
<div class="wrap"><div class="ht-kaart">
  <div class="rij ht-team ht-team--rood"><span class="ht-schijf ht-schijf--s"></span><strong>De Vossen</strong><div class="ht-raster">${[...Array(16)].map((_, i) => `<span class="ht-cel ${i === 6 ? 'ht-cel--goedgekeurd' : i === 12 ? 'ht-cel--open' : i > 13 ? '' : 'ht-cel--gehaald'}">${i + 1}</span>`).join('')}</div></div>
  <div class="rij ht-team ht-team--geel"><span class="ht-schijf ht-schijf--s"></span><strong>De Uilen</strong><div class="ht-raster">${[...Array(16)].map((_, i) => `<span class="ht-cel ${i === 3 ? 'ht-cel--afgekeurd' : i > 10 ? '' : 'ht-cel--gehaald'}">${i + 1}</span>`).join('')}</div></div>
  <div class="legenda ht-muted"><span><span class="ht-cel ht-cel--gehaald ht-team ht-team--rood s"></span>Gehaald</span><span><span class="ht-cel ht-cel--goedgekeurd ht-team ht-team--rood s"></span>Overgeslagen, goedgekeurd</span><span><span class="ht-cel ht-cel--open ht-team ht-team--rood s"></span>Overgeslagen, open</span><span><span class="ht-cel ht-cel--afgekeurd s"></span>Afgekeurd</span><span><span class="ht-cel s"></span>Nog niet</span></div>
</div></div>`, `.wrap{padding:24px}.rij{display:grid;grid-template-columns:auto 110px 1fr;gap:10px;align-items:center;margin-bottom:10px}.legenda{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:14px;margin-top:14px}.legenda>span{display:inline-flex;align-items:center;gap:6px}.s{width:16px;height:16px;border-radius:5px}`);

C.Hikekaart = page('<!-- @dsCard group="Inhoud" height=220 subtitle="Geschiedenis: elke hike een eigen boskaartje" -->', `
<div class="wrap">
  <a class="ht-hikekaart" href="#"><div class="ht-hikekaart__beeld">${bos({ W: 120, H: 120, layers: 3 })}</div><div class="ht-hikekaart__tekst"><h3 class="ht-hikekaart__naam">Winterhike Abcoude</h3><div class="ht-hikekaart__meta"><span class="ht-num">12-12-2026</span><span>4 teams</span><span class="ht-chip ht-chip--goed ht-chip--dot">Actief</span></div></div></a>
  <a class="ht-hikekaart" href="#"><div class="ht-hikekaart__beeld">${bos({ W: 120, H: 120, layers: 3, density: 1.4 })}</div><div class="ht-hikekaart__tekst"><h3 class="ht-hikekaart__naam">Najaarshike Holendrecht</h3><div class="ht-hikekaart__meta"><span class="ht-num">07-11-2026</span><span>Snelst: De Bevers · <span class="ht-num">1:21:08</span></span><span class="ht-chip ht-chip--info">Afgerond</span></div></div></a>
</div>`, `.wrap{padding:24px;display:grid;grid-template-columns:1fr 1fr;gap:16px}`);

/* ---------------- Signalen ---------------- */
C.Melding = page('<!-- @dsCard group="Signalen" height=480 subtitle="Toasts met kruisje, sluiten vanzelf na 30 s" -->', `
<div class="wrap">
  <div class="col">
    <div class="ht-toast ht-team ht-team--geel"><span class="ht-schijf">G</span><div class="ht-toast__tekst">De Uilen: 5 min geen checkpoint<small>Laatst CP 11 om 21:09</small></div><button class="ht-toast__sluit" aria-label="Sluiten">${icon('sluit')}</button></div>
    <div class="ht-toast ht-team ht-team--rood"><span class="ht-schijf">R</span><div class="ht-toast__tekst">De Vossen is gefinisht<small>Gemeten tijd <span class="ht-num">1:24:51</span></small></div><button class="ht-toast__sluit" aria-label="Sluiten">${icon('sluit')}</button></div>
    <div class="ht-toast ht-toast--fout"><span class="ht-toast__icoon">${icon('waarschuwing')}</span><div class="ht-toast__tekst">De kaartserver is overbelast. Probeer het over een paar minuten opnieuw.</div><button class="ht-toast__sluit" aria-label="Sluiten">${icon('sluit')}</button></div>
    <div class="ht-toast ht-toast--succes"><span class="ht-toast__icoon">${icon('vink')}</span><div class="ht-toast__tekst">42 kruispunten berekend</div><button class="ht-toast__sluit" aria-label="Sluiten">${icon('sluit')}</button></div>
  </div>
  <div class="col">
    <p class="ht-banner ht-banner--let-op">${icon('scherm')}<span>Scherm is uit geweest — tracking was onderbroken</span></p>
    <p class="ht-banner ht-banner--fout">${icon('waarschuwing')}<span>Geen verbinding. Punten worden bewaard en later verstuurd.</span></p>
    <p class="ht-banner ht-banner--goed">${icon('vink')}<span>Hike geactiveerd. Teamcodes werken nu.</span></p>
  </div>
</div>`, `.wrap{padding:24px;display:grid;grid-template-columns:1fr 1fr;gap:20px}.col{display:grid;gap:12px;align-content:start}.ht-banner{margin:0}`);

/* ---------------- Kaart ---------------- */
// Nepkaart in procenten; route loopt door de checkpoints (pts = [[x%,y%],...]).
export const fauxMap = (inner, h = 260, pts = [[8, 80], [20, 44], [38, 42], [55, 45], [75, 67], [96, 72]]) => {
  const route = 'M' + pts.map(([x, y]) => `${x} ${y}`).join('L');
  const roads = pts.slice(1, -1).map(([x, y], i) => i % 2 ? `M${x} 0L${x + 4} 100` : `M0 ${y}L100 ${y + 6}`).join('');
  return `<div class="kaartvlak" style="height:${h}px"><svg class="wegen" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${roads}M0 18L100 26M70 0L64 100"/><path class="route" d="${route}"/></svg>${inner}</div>`;
};
export const mapStyle = `.kaartvlak{position:relative;border-radius:var(--radius-l);overflow:hidden;background:#e7e6da;border:1px solid var(--lijn)}
.wegen{position:absolute;inset:0;width:100%;height:100%}.wegen path{fill:none;stroke:#fff;stroke-width:8;vector-effect:non-scaling-stroke;stroke-linejoin:round}.wegen path.route{stroke:var(--den);stroke-width:4;opacity:.85}
.pin{position:absolute;transform:translate(-50%,-50%)}`;

C.Checkpoint = page('<!-- @dsCard group="Kaart" height=360 subtitle="Kwadrant per team; filter = groot in teamkleur" -->', `
<div class="wrap">${fauxMap(`
  <div class="pin" style="left:20%;top:44%">${cpMarker({ nr: 12, q: ['gehaald', 'gehaald', 'gehaald', 'gehaald'] })}</div>
  <div class="pin" style="left:38%;top:42%">${cpMarker({ nr: 13, q: ['gehaald', 'open', 'goedgekeurd', 'gehaald'] })}</div>
  <div class="pin" style="left:55%;top:45%">${cpMarker({ nr: 14, q: ['gehaald', 'afgekeurd', 'leeg', 'gehaald'] })}</div>
  <div class="pin" style="left:75%;top:67%">${cpMarker({ nr: 15, q: ['leeg', 'leeg', 'leeg', 'gehaald'] })}</div>
  <div class="pin" style="left:62%;top:54%"><span class="ht-team ht-team--rood"><span class="stip">De Vossen</span></span></div>
  <div class="pin" style="left:30%;top:66%"><span class="ht-team"><span class="stip">Akela</span></span></div>
`, 280)}
<div class="legenda ht-muted"><span>Kwadrant: rood · geel · blauw · groen (met de klok mee vanaf boven)</span><span>Vol = gehaald · ✓ = goedgekeurd · gearceerd = open · ✕ = afgekeurd · wit = nog niet</span></div></div>`, `.wrap{padding:24px}${mapStyle}
.stip{display:inline-flex;align-items:center;gap:6px;padding:3px 10px 3px 4px;border-radius:999px;background:var(--vlak);box-shadow:var(--schaduw-zwevend);font:700 13px/18px var(--font-tekst);white-space:nowrap}
.stip::before{content:"";width:16px;height:16px;border-radius:50%;background:var(--team);box-shadow:0 0 0 3px color-mix(in srgb,var(--team) 30%,transparent)}
.legenda{display:flex;flex-wrap:wrap;gap:4px 24px;font-size:14px;margin-top:12px}`);

/* ---------------- Patrouille ---------------- */
C.Klok = page('<!-- @dsCard group="Patrouille" height=260 subtitle="Gemeten tijd, monospace, nacht-thema" -->', `
<div class="wrap" data-theme="nacht"><div class="ht-klok"><div class="ht-klok__tijd">0:42:17</div><div class="ht-klok__label"><span class="ht-chip ht-chip--goed ht-chip--dot">Tijd loopt</span></div></div>
<div class="ht-klok"><div class="ht-klok__tijd ht-muted" style="font-size:56px;line-height:60px">0:00:00</div><div class="ht-klok__label"><span class="ht-chip ht-chip--rust">Wacht op vertrek</span></div></div></div>`, `.wrap{padding:36px 24px;display:grid;grid-template-columns:1.4fr 1fr;align-items:center;background:var(--grond);min-height:100%}`);

/* ---------------- Identiteit ---------------- */
C.Bos = page('<!-- @dsCard group="Identiteit" height=360 subtitle="Signatuur: dennen als papierknipsel in lagen (referentie 1 en 4)" -->', `
<div class="wrap">
  <div class="ht-landschap tegel"><span class="ht-landschap__maan" style="width:46px;height:46px;right:16%;top:18%"></span>${bos({ W: 420, H: 260 })}</div>
  <div class="ht-landschap tegel" data-theme="nacht"><span class="ht-landschap__maan" style="width:40px;height:40px;right:20%;top:16%"></span>${bos({ W: 420, H: 260 })}</div>
</div>`, `.wrap{padding:24px;display:grid;grid-template-columns:1fr 1fr;gap:20px}.tegel{height:290px;border-radius:var(--radius-xl)}`);

C.Logo = page('<!-- @dsCard group="Identiteit" height=150 subtitle="Den + maan in een zacht vierkant, naam in Young Serif" -->', `
<div class="wrap"><span class="ht-logo">${logo}Hike Tracker</span><span class="ht-logo" data-theme="nacht" style="background:var(--grond);padding:14px 18px;border-radius:var(--radius-l)">${logo}Hike Tracker</span></div>`, `.wrap{padding:28px;display:flex;gap:36px;align-items:center}`);

/* ---------------- Schermen ---------------- */
export const phone = (inner, theme = '', extra = '') => `<div class="telefoon"${theme ? ` data-theme="${theme}"` : ''}${extra}><div class="ht scherm">${inner}</div></div>`;
export const phoneStyle = `.schermen{padding:28px;display:flex;gap:28px;justify-content:center;align-items:flex-start;background:var(--vlak-diep);min-height:100%}
.telefoon{width:375px;height:780px;border-radius:44px;padding:10px;background:#0b130e;box-shadow:0 30px 60px -30px rgba(0,0,0,.6);flex:none}
.scherm{height:100%;border-radius:34px;overflow:hidden;position:relative;background:var(--grond);overflow-y:auto;scrollbar-width:none}
.scherm::-webkit-scrollbar,.filters::-webkit-scrollbar{display:none}
.bijschrift{max-width:375px;margin:12px auto 0;font-size:14px;color:var(--inkt-zacht);text-align:center}`;

C.Inloggen = page('<!-- @dsCard group="Schermen" height=880 width=900 page subtitle="Inloggen — Dag" -->', `
<div class="schermen">
${phone(`
  <div class="kop"><span class="ht-logo">${logo}Hike Tracker</span></div>
  <div class="ht-boskaart" style="margin:0 16px">
    <div class="ht-boskaart__bos"><span class="ht-landschap__maan" style="position:absolute;width:34px;height:34px;right:18%;top:22px;border-radius:50%;background:var(--maan)"></span>${bos({ W: 340, H: 150 })}</div>
    <div class="ht-boskaart__kaart">
      <span class="ht-chip">Welkom</span>
      <h1 class="ht-serif" style="font-size:34px;line-height:38px;margin:12px 0 6px">Klaar voor de hike?</h1>
      <div class="ht-segment" role="tablist" style="margin-bottom:20px"><button class="ht-segment__tab" role="tab" aria-selected="true">Patrouille</button><button class="ht-segment__tab" role="tab" aria-selected="false">Leiding</button></div>
      <div class="ht-veld"><label class="ht-veld__label" for="tc">Teamcode</label><input id="tc" class="ht-invoer ht-invoer--code" value="VOS7K2"></div>
      <button class="ht-btn ht-btn--primair ht-btn--blok" style="margin-top:20px">Inloggen</button>
      <p class="ht-muted" style="font-size:14px;margin:14px 0 0;text-align:center">Of scan de QR-code van je patrouille.</p>
    </div>
  </div>`)}
</div>`, `${phoneStyle}.kop{padding:28px 24px 18px;display:flex;justify-content:center}`);

C.Patrouillescherm = page('<!-- @dsCard group="Schermen" height=880 width=900 page subtitle="Patrouille — Nacht (OLED-zuinig, scherm blijft 1,5 u aan)" -->', `
<div class="schermen">
${phone(`
  <header class="ht-landschap kop"><span class="ht-landschap__maan" style="width:30px;height:30px;right:14%;top:44px"></span>${bos({ W: 360, H: 200 })}
    <div class="koptekst"><span class="ht-chip ht-team ht-team--rood" style="background:var(--team);color:var(--op-team)">Patrouille rood</span><h1 class="ht-serif" style="font-size:40px;line-height:44px;margin:10px 0 2px">De Vossen</h1><p class="ht-muted" style="margin:0">Winterhike Abcoude</p></div>
  </header>
  <main style="padding:0 16px 24px">
    <div class="ht-klok" style="margin:22px 0 18px"><div class="ht-klok__tijd">0:42:17</div><div class="ht-klok__label"><span class="ht-chip ht-chip--goed ht-chip--dot">Tijd loopt</span></div></div>
    <div class="ht-kaart" style="padding:6px 18px"><ul class="ht-status">
      <li>${icon('locatie')}<span class="ht-status__label">Tracking</span><span class="ht-status__waarde ht-goed"><span class="ht-stip ht-stip--goed"></span>Actief</span></li>
      <li>${icon('klok')}<span class="ht-status__label">Laatste locatie</span><span class="ht-status__waarde ht-num">21:14:03<small>3 s geleden</small></span></li>
      <li>${icon('richt')}<span class="ht-status__label">Nauwkeurigheid</span><span class="ht-status__waarde ht-goed"><span class="ht-stip ht-stip--goed"></span>± 6 m</span></li>
      <li>${icon('signaal')}<span class="ht-status__label">Verbinding</span><span class="ht-status__waarde ht-goed"><span class="ht-stip ht-stip--goed"></span>Online</span></li>
      <li>${icon('wachtrij')}<span class="ht-status__label">Nog te versturen</span><span class="ht-status__waarde ht-num">0</span></li>
    </ul></div>
    <p class="instructie">${icon('scherm')}Laat dit scherm open staan en vergrendel je telefoon niet.</p>
  </main>`, 'nacht')}
${phone(`
  <header class="ht-landschap kop kort"><span class="ht-landschap__maan" style="width:26px;height:26px;right:14%;top:40px"></span>${bos({ W: 360, H: 170, layers: 3 })}
    <div class="koptekst"><span class="ht-chip ht-team ht-team--rood" style="background:var(--team);color:var(--op-team)">Patrouille rood</span><h1 class="ht-serif" style="font-size:40px;line-height:44px;margin:10px 0 2px">De Vossen</h1></div>
  </header>
  <main style="padding:0 16px 24px">
    <div class="ht-klok" style="margin:26px 0 22px"><div class="ht-klok__tijd ht-muted" style="font-size:64px;line-height:68px">0:00:00</div><div class="ht-klok__label"><span class="ht-chip ht-chip--rust">Klok start bij vertrek</span></div></div>
    <p class="ht-banner ht-banner--let-op" style="margin:0 0 16px">${icon('scherm')}<span>Tik op de knop zodat het scherm aan blijft</span></p>
    <button class="ht-btn ht-btn--primair ht-btn--groot ht-btn--blok">${icon('locatie')}Start tracking</button>
    <p class="instructie">Je telefoon geeft alleen je locatie door. Je ziet geen kaart — dat is de bedoeling.</p>
  </main>`, 'nacht')}
</div>`, `${phoneStyle}.kop{height:250px;display:flex;align-items:flex-end}.kop.kort{height:220px}.kop .ht-bos{opacity:1}
.koptekst{position:relative;padding:0 20px 18px;width:100%;background:linear-gradient(to top,var(--grond) 30%,transparent)}
.instructie{display:flex;gap:10px;align-items:flex-start;margin:18px 4px 0;font-size:16px;line-height:22px;color:var(--inkt-zacht)}.instructie svg{width:22px;height:22px;flex:none}`);

C.Leidingscherm = page('<!-- @dsCard group="Schermen" height=880 width=900 page subtitle="Leiding op de telefoon — Dag" -->', `
<div class="schermen">
${phone(`
  <div class="ht-balk"><button class="ht-icoonknop" aria-label="Menu">${icon('den')}</button><h1 class="ht-balk__titel">Winterhike Abcoude</h1><button class="ht-icoonknop ht-icoonknop--aandacht" aria-label="Geluid aanzetten">${icon('geluiduit')}</button></div>
  <div style="padding:12px 12px 0"><div class="ht-segment" role="tablist"><button class="ht-segment__tab" role="tab" aria-selected="false">${icon('kaart')}Kaart</button><button class="ht-segment__tab" role="tab" aria-selected="true">${icon('teams')}Teams</button><button class="ht-segment__tab" role="tab" aria-selected="false">${icon('bel')}Meldingen<span class="ht-teller">1</span></button></div></div>
  <div class="ht-toast ht-toast--nieuw ht-team ht-team--geel" style="margin:12px"><span class="ht-schijf">G</span><div class="ht-toast__tekst">De Uilen: 5 min geen checkpoint<small>Laatst CP 11 om 21:09</small></div><button class="ht-toast__sluit" aria-label="Sluiten">${icon('sluit')}</button></div>
  <div style="padding:0 12px 20px;display:grid;gap:12px">
    <article class="ht-teamkaart ht-team ht-team--rood">
      <div class="ht-teamkaart__kop"><span class="ht-schijf">R</span><div><h3 class="ht-teamkaart__naam">De Vossen</h3><div class="ht-teamkaart__sub">± 6 m · 4 s geleden</div></div><div class="ht-teamkaart__klok">0:42:17</div></div>
      <div class="ht-voortgang"><div class="ht-voortgang__rij"><span>14 van 32 gehaald</span><span class="ht-muted">CP 14 · 1 min</span></div><div class="ht-voortgang__balk"><div class="ht-voortgang__vul" style="width:44%"></div></div></div>
    </article>
    <article class="ht-teamkaart ht-team ht-team--geel">
      <div class="ht-teamkaart__kop"><span class="ht-schijf">G</span><div><h3 class="ht-teamkaart__naam">De Uilen</h3><div class="ht-teamkaart__sub"><span class="ht-let-op">± 19 m</span> · 9 s geleden</div></div><div class="ht-teamkaart__klok">0:44:02</div></div>
      <div class="ht-teamkaart__telling"><span class="ht-chip ht-chip--fout ht-chip--dot">6 min geen checkpoint</span></div>
      <div class="ht-voortgang"><div class="ht-voortgang__rij"><span>11 van 32 gehaald</span><span class="ht-muted">2 overgeslagen</span></div><div class="ht-voortgang__balk"><div class="ht-voortgang__vul" style="width:34%"></div></div></div>
    </article>
    <article class="ht-teamkaart ht-team ht-team--groen">
      <div class="ht-teamkaart__kop"><span class="ht-schijf">Gr</span><div><h3 class="ht-teamkaart__naam">De Dassen</h3><div class="ht-teamkaart__sub">± 4 m · 2 s geleden</div></div><div class="ht-teamkaart__klok">0:39:40</div></div>
      <div class="ht-voortgang"><div class="ht-voortgang__rij"><span>15 van 32 gehaald</span><span class="ht-muted">CP 15 · 3 min</span></div><div class="ht-voortgang__balk"><div class="ht-voortgang__vul" style="width:47%"></div></div></div>
    </article>
  </div>`)}
${phone(`
  <div class="ht-balk"><button class="ht-icoonknop" aria-label="Menu">${icon('den')}</button><h1 class="ht-balk__titel">Winterhike Abcoude</h1><button class="ht-icoonknop" aria-label="Geluid uitzetten">${icon('geluid')}</button></div>
  <div style="padding:12px 12px 0"><div class="ht-segment" role="tablist"><button class="ht-segment__tab" role="tab" aria-selected="true">${icon('kaart')}Kaart</button><button class="ht-segment__tab" role="tab" aria-selected="false">${icon('teams')}Teams</button><button class="ht-segment__tab" role="tab" aria-selected="false">${icon('bel')}Meldingen</button></div></div>
  <div class="filters"><button class="filter" aria-pressed="true">Alle</button><button class="filter ht-team ht-team--rood"><i></i>Rood</button><button class="filter ht-team ht-team--geel"><i></i>Geel</button><button class="filter ht-team ht-team--blauw"><i></i>Blauw</button></div>
  <div class="kaartvak">${fauxMap(`
    <div class="pin" style="left:22%;top:41%">${cpMarker({ nr: 12, q: ['gehaald', 'gehaald', 'gehaald', 'gehaald'] })}</div>
    <div class="pin" style="left:50%;top:40%">${cpMarker({ nr: 13, q: ['gehaald', 'open', 'leeg', 'gehaald'] })}</div>
    <div class="pin" style="left:80%;top:58%">${cpMarker({ nr: 14, q: ['leeg', 'leeg', 'leeg', 'gehaald'] })}</div>
    <div class="pin" style="left:62%;top:50%"><span class="ht-team ht-team--rood"><span class="stip">Vossen</span></span></div>
    <div class="pin" style="left:36%;top:58%"><span class="ht-team ht-team--geel"><span class="stip">Uilen</span></span></div>
    <div class="pin" style="left:30%;top:74%"><span class="ht-team"><span class="stip">Akela</span></span></div>`, 560, [[6, 78], [22, 41], [50, 40], [80, 58], [97, 48]])}
    <label class="ht-schakel deel"><input type="checkbox" checked><span class="ht-schakel__baan"></span>Deel mijn locatie</label>
  </div>`)}
</div>`, `${phoneStyle}${mapStyle}
.kaartvak{position:relative;padding:10px 12px 12px}.kaartvak .kaartvlak{border-radius:var(--radius-l)}
.stip{display:inline-flex;align-items:center;gap:6px;padding:3px 10px 3px 4px;border-radius:999px;background:var(--vlak);box-shadow:var(--schaduw-zwevend);font:700 13px/18px var(--font-tekst);white-space:nowrap}
.stip::before{content:"";width:16px;height:16px;border-radius:50%;background:var(--team);box-shadow:0 0 0 3px color-mix(in srgb,var(--team) 30%,transparent)}
.filters{display:flex;gap:8px;padding:10px 12px 0;overflow-x:auto;scrollbar-width:none}
.filter{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border-radius:999px;border:0;background:var(--vlak);box-shadow:inset 0 0 0 1.5px var(--lijn);font:700 14px/1 var(--font-tekst);color:var(--inkt);white-space:nowrap}
.filter i{width:12px;height:12px;border-radius:50%;background:var(--team)}
.filter[aria-pressed="true"]{background:var(--inkt);color:var(--grond);box-shadow:none}
.deel{position:absolute;left:24px;bottom:24px;padding:4px 16px 4px 8px;border-radius:999px;background:var(--vlak);box-shadow:var(--schaduw-zwevend);font-size:15px}`);

/* ---------------- Cover ---------------- */
C.Cover = `<!-- @dsCard height=300 -->
<style>
html,body{margin:0;background:var(--grond)}
.cover{position:relative;width:960px;height:300px;background:var(--grond);overflow:hidden;font-family:var(--font-tekst)}
.naam{position:absolute;left:44px;bottom:86px;margin:0;width:420px;font:400 76px/.95 var(--font-display);color:var(--inkt)}
.tag{position:absolute;left:46px;bottom:40px;margin:0;width:420px;font-size:14px;line-height:20px;color:var(--inkt-zacht)}
.b-den{fill:var(--den)}.b-mos{fill:var(--mos)}.b-blad{fill:var(--blad)}.b-diep{fill:var(--bos-laag-4)}.b-mz{fill:var(--mos-zacht)}.b-vlak{fill:var(--vlak)}
</style>
<div class="cover">
<!--
blocks: den 200×300 slab (radius-xl top), bos-laag-4 132×196, mos 132×96, mos-zacht 168×140, blad disc ⌀56
arrangement: one tall den slab bleeding off the bottom, satellites stepped like forest layers rising left→right
pattern: "soft, friendly, large radii + a literal motif (pine)" → stacked pine-tier triangles cut from the ground; radii radius-xl 32 / radius-l 22, gaps ruimte-4 16
steps: ruimte-4 16, ruimte-6 28; radii radius-l 22, radius-xl 32, radius-rond
-->
<svg width="960" height="300" viewBox="0 0 960 300" aria-hidden="true" style="position:absolute;inset:0">
  <rect class="b-mz" x="500" y="176" width="168" height="140" rx="22"/>
  <rect class="b-mos" x="684" y="220" width="132" height="96" rx="22"/>
  <rect class="b-diep" x="684" y="8" width="132" height="196" rx="32"/>
  <rect class="b-den" x="832" y="-32" width="160" height="360" rx="32"/>
  <circle class="b-blad" cx="584" cy="116" r="28"/>
  <path class="b-vlak" d="M750 40 l-34 50 h18 l-28 42 h22 l-30 46 h104 l-30 -46 h22 l-28 -42 h18 z"/>
  <path class="b-mz" d="M904 70 l-40 58 h20 l-32 48 h26 l-34 52 h120 l-34 -52 h26 l-32 -48 h20 z" opacity=".9"/>
  <path class="b-den" d="M584 196 l-26 38 h14 l-22 32 h16 l-24 36 h84 l-24 -36 h16 l-22 -32 h14 z"/>
</svg>
<h1 class="naam">Hike Tracker</h1>
<p class="tag">Bospad · rustig groen voor patrouille en leiding</p>
</div>
`;

/* ---------- tokens → CSS ---------- */
export const tok = JSON.parse(readFileSync(join(P, 'tokens.json'), 'utf8'));
export const val = (n, th = 'dag') => { const t = tok.color.tokens.find((x) => x.name === n); return typeof t.value === 'string' ? t.value : t.value[th]; };
export function tokensCss() {
  let css = ':root, [data-theme="dag"] {';
  for (const t of tok.color.tokens) css += `--${t.name}:${typeof t.value === 'string' ? t.value : t.value.dag};`;
  for (const t of tok.shadow.tokens) css += `--${t.name}:${t.value.dag};`;
  css += '}\n[data-theme="nacht"] {';
  for (const t of tok.color.tokens) if (typeof t.value !== 'string') css += `--${t.name}:${t.value.nacht};`;
  for (const t of tok.shadow.tokens) css += `--${t.name}:${t.value.nacht};`;
  css += '}\n:root{';
  for (const fam of ['spacing', 'radius', 'maat']) for (const t of tok[fam].tokens) css += `--${t.name}:${t.value};`;
  for (const [k, v] of Object.entries(tok.type.families)) css += `--font-${k}:${v};`;
  return css + '}\n';
}

/* ---------- schrijven (alleen als script) ---------- */
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [name, html] of Object.entries(C)) {
    const f = join(P, 'components', name, 'preview.html');
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, html);
  }
  // assets (statische SVG's)
  const subst = (x, th) => x.replace(/var\(--([a-z0-9-]+)\)/g, (_, n) => val(n, th));
  const A = join(P, 'assets', 'Identiteit');
  mkdirSync(A, { recursive: true });
  writeFileSync(join(A, 'hike-tracker-logo.svg'), `<svg xmlns="http://www.w3.org/2000/svg" ${subst(logo, 'dag').slice(5)}`);
  for (const th of ['dag', 'nacht']) {
    let svg = forest({ W: 800, H: 320 }).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/ class="ht-bos"/, '');
    svg = svg.replace(/class="bos-laag-(\d)"/g, (_, n) => `fill="${val('bos-laag-' + n, th)}"`);
    svg = svg.replace(/aria-hidden="true" focusable="false">/, `><rect width="800" height="320" fill="${val('bos-lucht', th)}"/><circle cx="640" cy="70" r="30" fill="${val('maan', th)}"/>`);
    writeFileSync(join(A, `bos-${th}.svg`), svg);
  }
  if (TESTDIR) {
    mkdirSync(TESTDIR, { recursive: true });
    const bundle = readFileSync(join(P, 'components', 'bundle.css'), 'utf8');
    const fontsCss = readFileSync(join(P, 'fonts', 'fonts.css'), 'utf8').replace(/url\("/g, 'url("fonts/');
    for (const [name, html] of Object.entries(C)) {
      writeFileSync(join(TESTDIR, name + '.html'), `<!doctype html><html data-theme="dag"><head><meta charset="utf-8"><style>${fontsCss}</style><style>${bundle}</style><style>${tokensCss()}</style></head><body>${html}</body></html>`);
    }
  }
  console.log('ok', Object.keys(C).length, 'previews');
}
