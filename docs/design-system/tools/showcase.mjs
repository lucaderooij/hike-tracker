// Bouwt docs/design-system/showcase.html: één pagina die het hele design system laat zien.
// Gebruik: node docs/design-system/tools/showcase.mjs
import { writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ic, icon, logo, bos, cpMarker, fauxMap, mapStyle, tok, val, tokensCss } from './build.mjs';

const P = join(dirname(fileURLToPath(import.meta.url)), '..');
const bundle = readFileSync(join(P, 'components', 'bundle.css'), 'utf8');

/* ---------- contrast ---------- */
const lum = (hex) => {
  const h = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const grade = (r, ui) => (ui ? (r >= 3 ? 'rand ≥ 3:1' : 'te laag') : r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : 'te laag');

const t = (n) => tok.color.tokens.find((x) => x.name === n);
const hexes = (n) => `<span class="v-dag">${val(n, 'dag')}</span><span class="v-nacht">${val(n, 'nacht')}</span>`;

function swatch(n, opts = {}) {
  const tk = t(n);
  const fg = opts.fg ? `var(--${opts.fg})` : null;
  return `<figure class="staal">
    <div class="staal__kleur" style="background:var(--${n})${fg ? `;color:${fg}` : ''}">${opts.fg ? '<span class="staal__aa">Aa</span>' : ''}</div>
    <figcaption><strong>${n}</strong><code>${hexes(n)}</code><p>${tk.usage}</p></figcaption>
  </figure>`;
}

function pair(fg, bg, large = false) {
  const cells = ['dag', 'nacht'].map((th) => {
    const r = ratio(val(fg, th), val(bg, th));
    return `<span class="v-${th} paar__score ${r >= 4.5 || (large && r >= 3) ? 'ok' : 'nee'}">${r.toFixed(1)}:1 · ${grade(r, large)}</span>`;
  }).join('');
  return `<li class="paar"><span class="paar__voorbeeld" style="background:var(--${bg});color:var(--${fg})">Aa</span><span class="paar__naam"><code>${fg}</code> op <code>${bg}</code></span>${cells}</li>`;
}

const groups = [
  ['Grond en tekst', 'De neutrale basis: korstmos overdag, nachtbos in het donker. Nooit puur wit of zwart.', ['grond', 'vlak', 'vlak-diep', 'lijn', 'lijn-sterk', 'inkt', 'inkt-zacht']],
  ['Merk en accent', 'Eén merkkleur doet het werk; mos is het lichte accent, blad het enige warme.', ['den', 'den-druk', 'op-den', 'mos', 'mos-zacht', 'blad', 'blad-zacht']],
  ['Status', 'Altijd samen met een woord. Drempels nauwkeurigheid: ≤10 m goed, ≤25 m let op, daarboven fout.', ['goed', 'goed-zacht', 'let-op', 'let-op-zacht', 'fout', 'fout-zacht', 'info', 'info-zacht']],
  ['Teams', 'Gelijk in beide thema’s, want ze moeten op de kaart altijd hetzelfde betekenen.', ['team-rood', 'team-geel', 'team-blauw', 'team-groen', 'team-oranje', 'team-paars', 'team-leiding', 'afgekeurd']],
  ['Illustratie', 'Alleen voor het bos: lagen van ver (nevel) naar dichtbij (donker).', ['bos-lucht', 'bos-laag-1', 'bos-laag-2', 'bos-laag-3', 'bos-laag-4', 'maan']],
];
const fgFor = { den: 'op-den', 'den-druk': 'op-den', 'mos-zacht': 'op-mos-zacht', 'blad-zacht': 'op-blad-zacht', 'goed-zacht': 'goed', 'let-op-zacht': 'let-op', 'fout-zacht': 'fout', 'info-zacht': 'info', 'team-rood': 'team-op-donker', 'team-geel': 'team-op-licht', 'team-blauw': 'team-op-donker', 'team-groen': 'team-op-licht', 'team-oranje': 'team-op-licht', 'team-paars': 'team-op-donker', 'team-leiding': 'team-op-donker', grond: 'inkt', vlak: 'inkt', 'vlak-diep': 'inkt-zacht' };

/* ---------- typografie ---------- */
const typeStyles = tok.type.groups.flatMap((g) => g.styles.map((s) => ({ ...s, family: g.family, group: g.name })));
const typeRows = typeStyles.map((s) => `<div class="typo-rij">
  <div class="typo-meta"><strong>${s.name}</strong><span>${s.fontSize} / ${s.lineHeight} · ${s.fontWeight}${s.letterSpacing ? ' · ' + s.letterSpacing : ''}</span><span class="ht-muted">${s.usage}</span></div>
  <div class="typo-voorbeeld" style="font-family:var(--font-${s.family});font-size:${s.fontSize};line-height:${s.lineHeight};font-weight:${s.fontWeight};${s.letterSpacing ? `letter-spacing:${s.letterSpacing};` : ''}${s.name === 'label' ? 'text-transform:uppercase;' : ''}">${s.sample}</div>
</div>`).join('');

/* ---------- stukjes ---------- */
const team = (k, letter, naam, sub, klok, gehaald, extra = '', chip = '') => `<article class="ht-teamkaart ht-team ht-team--${k}${extra}">
  <div class="ht-teamkaart__kop"><span class="ht-schijf">${letter}</span><div><h3 class="ht-teamkaart__naam">${naam}</h3><div class="ht-teamkaart__sub">${sub}</div></div><div class="ht-teamkaart__klok${klok === '–:–' ? ' ht-muted' : ''}">${klok}</div></div>
  ${chip ? `<div class="ht-teamkaart__telling">${chip}</div>` : ''}
  ${gehaald != null ? `<div class="ht-voortgang"><div class="ht-voortgang__rij"><span>${gehaald} van 32 gehaald</span><span class="ht-muted">${gehaald === 11 ? '2 overgeslagen' : 'CP ' + gehaald + ' · 1 min'}</span></div><div class="ht-voortgang__balk"><div class="ht-voortgang__vul" style="width:${Math.round((gehaald / 32) * 100)}%"></div></div></div>` : ''}
</article>`;

const statusLijst = (verbinding = ['goed', 'Online']) => `<ul class="ht-status">
  <li>${icon('locatie')}<span class="ht-status__label">Tracking</span><span class="ht-status__waarde ht-goed"><span class="ht-stip ht-stip--goed"></span>Actief</span></li>
  <li>${icon('klok')}<span class="ht-status__label">Laatste locatie</span><span class="ht-status__waarde ht-num">21:14:03<small>3 s geleden</small></span></li>
  <li>${icon('richt')}<span class="ht-status__label">Nauwkeurigheid</span><span class="ht-status__waarde ht-goed"><span class="ht-stip ht-stip--goed"></span>± 6 m</span></li>
  <li>${icon('signaal')}<span class="ht-status__label">Verbinding</span><span class="ht-status__waarde ht-${verbinding[0]}"><span class="ht-stip ht-stip--${verbinding[0]}"></span>${verbinding[1]}</span></li>
  <li>${icon('wachtrij')}<span class="ht-status__label">Nog te versturen</span><span class="ht-status__waarde ht-num">0</span></li>
</ul>`;

const toast = (k, l, tekst, sub) => `<div class="ht-toast ht-team ht-team--${k}"><span class="ht-schijf">${l}</span><div class="ht-toast__tekst">${tekst}<small>${sub}</small></div><button class="ht-toast__sluit" aria-label="Sluiten">${icon('sluit')}</button></div>`;

const stip = (k, naam) => `<span class="ht-team${k ? ' ht-team--' + k : ''}"><span class="kaartstip">${naam}</span></span>`;

const telefoon = (titel, theme, inner) => `<figure class="toestel"><div class="toestel__frame" data-theme="${theme}"><div class="ht toestel__scherm">${inner}</div></div><figcaption>${titel}</figcaption></figure>`;

const segLeiding = (actief, teller = '') => `<div class="ht-segment" role="tablist">${[['kaart', 'Kaart'], ['teams', 'Teams'], ['bel', 'Meldingen']].map(([i, l]) => `<button class="ht-segment__tab" role="tab" aria-selected="${l === actief}">${icon(i)}${l}${l === 'Meldingen' && teller ? `<span class="ht-teller">${teller}</span>` : ''}</button>`).join('')}</div>`;

const scrInloggen = telefoon('Inloggen · Dag', 'dag', `
  <div class="scr-kop"><span class="ht-logo">${logo}Hike Tracker</span></div>
  <div class="ht-boskaart" style="margin:0 16px 24px">
    <div class="ht-boskaart__bos"><span class="ht-landschap__maan" style="width:34px;height:34px;right:18%;top:22px"></span>${bos({ W: 340, H: 150 })}</div>
    <div class="ht-boskaart__kaart">
      <span class="ht-chip">Welkom</span>
      <h3 class="ht-serif" style="font-size:32px;line-height:36px;margin:12px 0 6px">Klaar voor de hike?</h3>
      <p class="ht-muted" style="margin:0 0 20px">Log in met de code van je patrouille.</p>
      <div class="ht-segment" role="tablist" style="margin-bottom:20px"><button class="ht-segment__tab" role="tab" aria-selected="true">Patrouille</button><button class="ht-segment__tab" role="tab" aria-selected="false">Leiding</button></div>
      <div class="ht-veld"><label class="ht-veld__label" for="s-tc">Teamcode</label><input id="s-tc" class="ht-invoer ht-invoer--code" value="VOS7K2"></div>
      <button class="ht-btn ht-btn--primair ht-btn--blok" style="margin-top:20px">Inloggen</button>
      <p class="ht-muted" style="font-size:14px;margin:14px 0 0;text-align:center">Of scan de QR-code van je patrouille.</p>
    </div>
  </div>`);

const patrolKop = (kort) => `<header class="ht-landschap scr-patrouille${kort ? ' kort' : ''}"><span class="ht-landschap__maan" style="width:30px;height:30px;right:14%;top:44px"></span>${bos({ W: 360, H: kort ? 170 : 200, layers: kort ? 3 : 4 })}
  <div class="scr-patrouille__tekst"><span class="ht-chip ht-team ht-team--rood" style="background:var(--team);color:var(--op-team)">Patrouille rood</span><h3 class="ht-serif" style="font-size:40px;line-height:44px;margin:10px 0 2px">De Vossen</h3>${kort ? '' : '<p class="ht-muted" style="margin:0">Winterhike Abcoude</p>'}</div></header>`;

const scrPatrouille = telefoon('Patrouille tijdens de hike · Nacht', 'nacht', `${patrolKop(false)}
  <div style="padding:0 16px 24px">
    <div class="ht-klok" style="margin:22px 0 18px"><div class="ht-klok__tijd">0:42:17</div><div class="ht-klok__label"><span class="ht-chip ht-chip--goed ht-chip--dot">Tijd loopt</span></div></div>
    <div class="ht-kaart" style="padding:6px 18px">${statusLijst()}</div>
    <p class="scr-instructie">${icon('scherm')}Laat dit scherm open staan en vergrendel je telefoon niet.</p>
  </div>`);

const scrPatrouilleStart = telefoon('Patrouille vóór de start · Nacht', 'nacht', `${patrolKop(true)}
  <div style="padding:0 16px 24px">
    <div class="ht-klok" style="margin:26px 0 22px"><div class="ht-klok__tijd ht-muted" style="font-size:60px;line-height:64px">0:00:00</div><div class="ht-klok__label"><span class="ht-chip ht-chip--rust">Klok start bij vertrek</span></div></div>
    <p class="ht-banner ht-banner--let-op" style="margin:0 0 16px">${icon('scherm')}<span>Tik op de knop zodat het scherm aan blijft</span></p>
    <button class="ht-btn ht-btn--primair ht-btn--groot ht-btn--blok">${icon('locatie')}Start tracking</button>
    <p class="scr-instructie">Je telefoon geeft alleen je locatie door. Je ziet geen kaart — dat is de bedoeling.</p>
  </div>`);

const balk = (geluid) => `<div class="ht-balk"><button class="ht-icoonknop" aria-label="Menu">${icon('den')}</button><h3 class="ht-balk__titel">Winterhike Abcoude</h3><button class="ht-icoonknop${geluid ? '' : ' ht-icoonknop--aandacht'}" aria-label="${geluid ? 'Geluid uitzetten' : 'Geluid aanzetten'}">${icon(geluid ? 'geluid' : 'geluiduit')}</button></div>`;

const scrLeidingTeams = telefoon('Leiding · Teams · Dag', 'dag', `${balk(false)}
  <div style="padding:12px 12px 0">${segLeiding('Teams', '1')}</div>
  <div style="margin:12px">${toast('geel', 'G', 'De Uilen: 5 min geen checkpoint', 'Laatst CP 11 om 21:09')}</div>
  <div style="padding:0 12px 20px;display:grid;gap:12px">
    ${team('rood', 'R', 'De Vossen', '± 6 m · 4 s geleden', '0:42:17', 14)}
    ${team('geel', 'G', 'De Uilen', '<span class="ht-let-op">± 19 m</span> · 9 s geleden', '0:44:02', 11, '', '<span class="ht-chip ht-chip--fout ht-chip--dot">6 min geen checkpoint</span>')}
    ${team('groen', 'Gr', 'De Dassen', '± 4 m · 2 s geleden', '0:39:40', 15)}
  </div>`);

const kaartMarkers = (pos) => pos.map(([x, y, nr, q]) => `<div class="pin" style="left:${x}%;top:${y}%">${cpMarker({ nr, q })}</div>`).join('');

const scrLeidingKaart = telefoon('Leiding · Kaart · Dag', 'dag', `${balk(true)}
  <div style="padding:12px 12px 0">${segLeiding('Kaart')}</div>
  <div class="filters"><button class="filter" aria-pressed="true">Alle</button><button class="filter ht-team ht-team--rood"><i></i>Rood</button><button class="filter ht-team ht-team--geel"><i></i>Geel</button><button class="filter ht-team ht-team--blauw"><i></i>Blauw</button><button class="filter ht-team ht-team--groen"><i></i>Groen</button><button class="filter ht-team ht-team--oranje"><i></i>Oranje</button><button class="filter ht-team ht-team--paars"><i></i>Paars</button></div>
  <div class="kaartvak">${fauxMap(`${kaartMarkers([[22, 41, 12, ['gehaald', 'gehaald', 'gehaald', 'gehaald']], [50, 40, 13, ['gehaald', 'open', 'leeg', 'gehaald']], [80, 58, 14, ['leeg', 'leeg', 'leeg', 'gehaald']]])}
    <div class="pin" style="left:63%;top:51%">${stip('rood', 'Vossen')}</div><div class="pin" style="left:36%;top:57%">${stip('geel', 'Uilen')}</div><div class="pin" style="left:30%;top:74%">${stip('', 'Akela')}</div>`, 540, [[6, 78], [22, 41], [50, 40], [80, 58], [97, 48]])}
    <label class="ht-schakel deel"><input type="checkbox" checked><span class="ht-schakel__baan"></span>Deel mijn locatie</label>
  </div>`);

/* ---------- pagina ---------- */
const nav = [['principes', 'Principes'], ['kleur', 'Kleur'], ['typografie', 'Typografie'], ['vorm', 'Vorm'], ['iconen', 'Iconen'], ['componenten', 'Componenten'], ['kaart', 'Kaart'], ['schermen', 'Schermen'], ['referenties', 'Referenties']];

const sectie = (id, nr, titel, intro, body) => `<section class="sectie" id="${id}" aria-labelledby="${id}-t">
  <header class="sectie__kop"><span class="sectie__nr">${nr}</span><h2 class="sectie__titel" id="${id}-t">${titel}</h2><p class="sectie__intro">${intro}</p></header>
  ${body}
</section>`;

const blok = (titel, body, cls = '') => `<div class="blok ${cls}"><h3 class="blok__titel">${titel}</h3>${body}</div>`;

const html = `<!doctype html>
<html lang="nl" data-theme="dag">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Bospad — design system van Hike Tracker</title>
<meta name="theme-color" content="#2c5a42">
<link rel="stylesheet" href="fonts/fonts.css">
<style>${tokensCss()}</style>
<style>${bundle}</style>
<style>
html { scroll-behavior: smooth; scroll-padding-top: 76px; }
@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
body { margin: 0; background: var(--grond); color: var(--inkt); }
.v-nacht { display: none; } [data-theme="nacht"] .v-nacht { display: inline; } [data-theme="nacht"] .v-dag { display: none; }
code { font-family: var(--font-cijfer); font-size: 13px; }

/* kopbalk */
.top { position: sticky; top: 0; z-index: 50; display: flex; align-items: center; gap: 16px; padding: 10px clamp(16px, 4vw, 40px); background: color-mix(in srgb, var(--vlak) 92%, transparent); backdrop-filter: blur(10px); border-bottom: 1px solid var(--lijn); }
.top .ht-logo { font-size: 20px; } .top .ht-logo svg { width: 32px; height: 32px; }
.top nav { flex: 1; display: flex; gap: 2px; overflow-x: auto; scrollbar-width: none; }
.top nav::-webkit-scrollbar { display: none; }
.top nav a { padding: 10px 12px; border-radius: 999px; color: var(--inkt-zacht); font-weight: 700; font-size: 15px; text-decoration: none; white-space: nowrap; }
.top nav a:hover { background: var(--mos-zacht); color: var(--den); }
.top .ht-segment { flex: none; width: 196px; }
@media (max-width: 860px) { .top { flex-wrap: wrap; row-gap: 6px; } .top nav { order: 3; flex-basis: 100%; margin: 0 -8px; } .top .ht-segment { margin-left: auto; width: 172px; } }

/* hero */
.held { position: relative; margin: 16px clamp(12px, 3vw, 32px) 0; border-radius: clamp(28px, 4vw, 44px); box-shadow: var(--schaduw-kaart); --bos-h: clamp(200px, 30vw, 300px); }
.held .ht-bos { height: var(--bos-h); }
.held__maan { width: clamp(52px, 7vw, 96px); height: clamp(52px, 7vw, 96px); right: 12%; top: clamp(28px, 6vw, 64px); }
.held__tekst { position: relative; max-width: 780px; padding: clamp(32px, 6vw, 72px) clamp(22px, 6vw, 72px) calc(var(--bos-h) + 8px); }
@media (max-width: 640px) { .held__maan { width: 44px; height: 44px; top: 20px; right: 20px; } }
.held h1 { margin: 14px 0 10px; font: 400 clamp(64px, 12vw, 148px)/.9 var(--font-display); letter-spacing: -.02em; }
.held p { margin: 0; max-width: 620px; font-size: clamp(17px, 2vw, 20px); line-height: 1.5; color: var(--inkt-zacht); }
.held__acties { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 24px; }

/* secties */
main { padding: 0 clamp(16px, 4vw, 40px) 80px; }
.sectie { max-width: 1160px; margin: 0 auto; padding: clamp(56px, 9vw, 104px) 0 0; }
.sectie__kop { display: grid; grid-template-columns: auto 1fr; gap: 4px 18px; align-items: baseline; margin-bottom: 32px; }
.sectie__nr { font: 700 15px/1 var(--font-cijfer); color: var(--mos); }
.sectie__titel { margin: 0; font: 400 clamp(36px, 5vw, 56px)/1 var(--font-display); }
.sectie__intro { grid-column: 2; margin: 12px 0 0; max-width: 640px; color: var(--inkt-zacht); font-size: 18px; line-height: 1.55; }
.blok { margin-top: 40px; }
.blok__titel { margin: 0 0 6px; font: 400 24px/30px var(--font-display); }
.blok__titel + p { margin: 0 0 18px; color: var(--inkt-zacht); max-width: 640px; }
.raster { display: grid; gap: 16px; }
.raster--2 { grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); }
.raster--3 { grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); }
.raster--4 { grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr)); }
.raster--5 { grid-template-columns: repeat(auto-fill, minmax(min(100%, 190px), 1fr)); }
.label { font: 700 12px/16px var(--font-tekst); letter-spacing: .09em; text-transform: uppercase; color: var(--inkt-zacht); margin: 0 0 10px; }

/* principes */
.principe .ht-kaart__kop svg { width: 26px; height: 26px; }
.principe p { margin: 0; color: var(--inkt-zacht); }

/* themavergelijking */
.themas { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr)); gap: 16px; }
.themakaart { border-radius: var(--radius-xl); overflow: hidden; background: var(--grond); border: 1px solid var(--lijn); color: var(--inkt); }
.themakaart .ht-landschap { height: 150px; }
.themakaart__tekst { padding: 20px 22px 24px; }
.themakaart h4 { margin: 0 0 6px; font: 400 26px/1.1 var(--font-display); }
.themakaart p { margin: 0 0 14px; color: var(--inkt-zacht); }
.themakaart__stalen { display: flex; gap: 6px; }
.themakaart__stalen span { flex: 1; height: 36px; border-radius: 10px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.08); }

/* kleur */
.stalen { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr)); gap: 14px; }
.staal { margin: 0; background: var(--vlak); border: 1px solid var(--lijn); border-radius: var(--radius-l); overflow: hidden; box-shadow: var(--schaduw-kaart); }
.staal__kleur { height: 92px; display: flex; align-items: flex-end; padding: 10px 14px; box-shadow: inset 0 -1px 0 var(--lijn); }
.staal__aa { font: 400 26px/1 var(--font-display); }
.staal figcaption { padding: 12px 14px 14px; }
.staal strong { display: block; font-size: 15px; }
.staal code { display: block; color: var(--inkt-zacht); margin: 2px 0 6px; }
.staal p { margin: 0; font-size: 13px; line-height: 18px; color: var(--inkt-zacht); }
.paren { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.paar { display: flex; align-items: center; gap: 14px; padding: 8px 14px 8px 8px; border-radius: var(--radius-m); background: var(--vlak); border: 1px solid var(--lijn); }
.paar__voorbeeld { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 10px; font: 400 20px/1 var(--font-display); box-shadow: inset 0 0 0 1px var(--lijn); flex: none; }
.paar__naam { flex: 1; font-size: 15px; } .paar__naam code { font-size: 13px; }
.paar__score { font: 700 13px/1 var(--font-cijfer); padding: 6px 10px; border-radius: 999px; }
.paar__score.ok { background: var(--goed-zacht); color: var(--goed); } .paar__score.nee { background: var(--fout-zacht); color: var(--fout); }

/* typografie */
.families { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 16px; }
.familie { padding: 24px; }
.familie .familie__aa { font-size: 112px; color: var(--inkt); line-height: 1; margin: 0 0 18px; }
.familie h4 { margin: 0 0 4px; font-size: 18px; }
.familie p { margin: 0; color: var(--inkt-zacht); font-size: 15px; }
.familie__tekens { margin-top: 14px; font-size: 20px; line-height: 1.5; word-break: break-all; }
.typo { background: var(--vlak); border: 1px solid var(--lijn); border-radius: var(--radius-l); padding: 6px 24px; box-shadow: var(--schaduw-kaart); }
.typo-rij { display: grid; grid-template-columns: 240px 1fr; gap: 20px; align-items: center; padding: 18px 0; border-top: 1px solid var(--lijn); }
.typo-rij:first-child { border-top: 0; }
.typo-meta { display: grid; gap: 2px; font-size: 14px; line-height: 19px; }
.typo-meta span:first-of-type { font-family: var(--font-cijfer); font-size: 13px; }
.typo-voorbeeld { min-width: 0; overflow-wrap: anywhere; }
@media (max-width: 700px) { .typo-rij { grid-template-columns: 1fr; gap: 10px; } }

/* vorm */
.ladder { display: grid; gap: 10px; }
.ladder__rij { display: grid; grid-template-columns: 84px 52px minmax(0, 1fr); gap: 12px; align-items: center; font-size: 14px; }
.ladder__rij code { color: var(--inkt-zacht); }
.ladder__balk { max-width: 100%; height: 20px; border-radius: 6px; background: var(--mos); }
.hoeken { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 14px; }
.hoek { aspect-ratio: 1.15; background: var(--mos-zacht); border: 2px solid var(--mos); display: grid; place-items: end start; padding: 12px; font-size: 13px; color: var(--op-mos-zacht); font-weight: 700; }
.diepte { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 24px; }
.diepte__vlak { height: 130px; border-radius: var(--radius-l); background: var(--vlak); display: grid; place-items: end start; padding: 16px; font-size: 14px; }
.raakvlak { display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-end; }
.raakvlak__doos { display: grid; place-items: center; border-radius: 14px; border: 2px dashed var(--mos); color: var(--op-mos-zacht); background: var(--mos-zacht); font: 700 14px/1 var(--font-cijfer); }

/* iconen */
.iconen { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 10px; }
.icoon { display: grid; justify-items: center; gap: 10px; padding: 18px 8px 14px; border-radius: var(--radius-m); background: var(--vlak); border: 1px solid var(--lijn); font-size: 13px; color: var(--inkt-zacht); }
.icoon svg { width: 28px; height: 28px; color: var(--den); }

/* componenten */
.podium { padding: clamp(14px, 4vw, 24px); border-radius: var(--radius-l); background: var(--vlak-diep); }
.podium--nacht { background: var(--grond); border: 1px solid var(--lijn); }
.rij { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.stapel { display: grid; gap: 12px; }
.velden { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 20px 24px; }
.cp-legenda { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 14px; margin-top: 14px; color: var(--inkt-zacht); }
.cp-legenda > span { display: inline-flex; align-items: center; gap: 6px; }
.cp-legenda .ht-cel { width: 16px; height: 16px; border-radius: 5px; }
.raster-rij { display: grid; grid-template-columns: auto 100px 1fr; gap: 10px; align-items: center; margin-bottom: 10px; }
@media (max-width: 600px) { .raster-rij { grid-template-columns: auto 1fr; } .raster-rij .ht-raster { grid-column: 1 / -1; } }
.tabelrol { overflow-x: auto; }

/* kaart */
${mapStyle}
.kaartstip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px 3px 4px; border-radius: 999px; background: var(--vlak); color: var(--inkt); box-shadow: var(--schaduw-zwevend); font: 700 13px/18px var(--font-tekst); white-space: nowrap; }
.kaartstip::before { content: ""; width: 16px; height: 16px; border-radius: 50%; background: var(--team); box-shadow: 0 0 0 3px color-mix(in srgb, var(--team) 30%, transparent); }
[data-theme="nacht"] .kaartvlak { background: #c9cbbd; }
.anatomie { display: grid; grid-template-columns: auto 1fr; gap: 28px; align-items: center; }
.anatomie__groot .ht-cp { width: 150px; height: 150px; } .anatomie__groot .ht-cp__nr { top: -14px; font-size: 18px; height: 30px; line-height: 30px; min-width: 38px; }
.anatomie ol { margin: 0; padding-left: 20px; display: grid; gap: 8px; color: var(--inkt-zacht); }
.anatomie strong { color: var(--inkt); }
@media (max-width: 600px) { .anatomie { grid-template-columns: 1fr; justify-items: center; } }
.cp-rij { display: flex; flex-wrap: wrap; gap: 28px; padding: 26px 10px 6px; }
.cp-rij figure { margin: 0; display: grid; justify-items: center; gap: 10px; font-size: 13px; color: var(--inkt-zacht); text-align: center; max-width: 120px; }

/* schermen */
.toestellen { display: flex; gap: 28px; overflow-x: auto; padding: 8px 4px 28px; scroll-snap-type: x mandatory; scrollbar-width: thin; }
.toestel { margin: 0; flex: none; scroll-snap-align: center; }
.toestel__frame { width: 360px; height: 760px; border-radius: 44px; padding: 10px; background: #0b130e; box-shadow: 0 30px 60px -30px rgba(0,0,0,.6); }
@media (max-width: 420px) { .toestel__frame { width: 316px; height: 680px; } }
.toestel__scherm { height: 100%; border-radius: 34px; overflow: hidden; overflow-y: auto; position: relative; background: var(--grond); scrollbar-width: none; }
.toestel__scherm::-webkit-scrollbar { display: none; }
.toestel figcaption { margin-top: 14px; text-align: center; font-weight: 700; color: var(--inkt-zacht); }
.scr-kop { padding: 28px 24px 18px; display: flex; justify-content: center; }
.scr-patrouille { height: 250px; display: flex; align-items: flex-end; } .scr-patrouille.kort { height: 220px; }
.scr-patrouille__tekst { position: relative; padding: 0 20px 18px; width: 100%; background: linear-gradient(to top, var(--grond) 30%, transparent); }
.scr-instructie { display: flex; gap: 10px; align-items: flex-start; margin: 18px 4px 0; font-size: 16px; line-height: 22px; color: var(--inkt-zacht); }
.scr-instructie svg { width: 22px; height: 22px; flex: none; }
.kaartvak { position: relative; padding: 10px 12px 12px; }
.pin { position: absolute; transform: translate(-50%, -50%); }
.filters { display: flex; gap: 8px; padding: 10px 12px 0; overflow-x: auto; scrollbar-width: none; }
.filters::-webkit-scrollbar { display: none; }
.filter { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 14px; border-radius: 999px; border: 0; background: var(--vlak); box-shadow: inset 0 0 0 1.5px var(--lijn); font: 700 14px/1 var(--font-tekst); color: var(--inkt); white-space: nowrap; }
.filter i { width: 12px; height: 12px; border-radius: 50%; background: var(--team); }
.filter[aria-pressed="true"] { background: var(--inkt); color: var(--grond); box-shadow: none; }
.deel { position: absolute; left: 24px; bottom: 24px; padding: 4px 16px 4px 8px; border-radius: 999px; background: var(--vlak); box-shadow: var(--schaduw-zwevend); font-size: 15px; }

/* referenties */
.refs { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr)); gap: 16px; }
.ref { margin: 0; background: var(--vlak); border: 1px solid var(--lijn); border-radius: var(--radius-l); overflow: hidden; box-shadow: var(--schaduw-kaart); }
.ref img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; background: var(--vlak-diep); }
.ref figcaption { padding: 14px 16px 16px; font-size: 15px; }
.ref figcaption strong { display: block; font: 400 19px/24px var(--font-display); margin-bottom: 4px; }
.ref figcaption span { color: var(--inkt-zacht); }

footer { max-width: 1160px; margin: 96px auto 0; padding: 28px 0 0; border-top: 1px solid var(--lijn); display: flex; flex-wrap: wrap; gap: 12px 28px; justify-content: space-between; color: var(--inkt-zacht); font-size: 14px; }
</style>
</head>
<body class="ht">
<header class="top">
  <a class="ht-logo" href="#top" style="text-decoration:none">${logo}Bospad</a>
  <nav aria-label="Secties">${nav.map(([id, l]) => `<a href="#${id}">${l}</a>`).join('')}</nav>
  <div class="ht-segment" role="tablist" aria-label="Thema"><button class="ht-segment__tab" role="tab" data-thema="dag" aria-selected="true">Dag</button><button class="ht-segment__tab" role="tab" data-thema="nacht" aria-selected="false">Nacht</button></div>
</header>

<div class="ht-landschap held" id="top">
  <span class="ht-landschap__maan held__maan"></span>${bos({ W: 1200, H: 300, density: 1.6 })}
  <div class="held__tekst">
    <span class="ht-chip ht-chip--blad">Design system · voorstel</span>
    <h1>Bospad</h1>
    <p>Het nieuwe uiterlijk van Hike Tracker: een dennenbos in lagen, papieren kaarten overdag en een rustig nachtbos voor de patrouille die in het donker loopt. Schakel rechtsboven tussen Dag en Nacht om beide standen te zien.</p>
    <div class="held__acties"><a class="ht-btn ht-btn--primair" href="#schermen">${icon('scherm')}Bekijk de schermen</a><a class="ht-btn ht-btn--secundair" href="#kleur">Kleuren en tokens</a></div>
  </div>
</div>

<main>
${sectie('principes', '01', 'Principes', 'Vier regels die elke keuze hieronder verklaren.', `<div class="raster raster--4">
  ${[['scherm', 'Licht volgt de situatie', 'Dag voor leiding en beheer, Nacht altijd voor de patrouille: zuinig op OLED tijdens 1,5 uur scherm-aan en geen verblinding in de schemer.'],
    ['den', 'Het bos is het merk', 'Eén illustratie: dennen in lagen als papierknipsel. Geen foto’s, mascottes of emoji.'],
    ['vink', 'Kleur plus woord', 'Een team heeft altijd een naam of letter, een status altijd een woord. Nooit alleen kleur.'],
    ['locatie', 'Gemaakt voor buiten', 'Raakvlakken van 48 px, de patrouilleknop 64 px, tekst minstens 4,5:1 contrast in beide standen.']]
    .map(([i, h, p]) => `<article class="ht-kaart principe"><div class="ht-kaart__kop">${icon(i)}<h3 class="ht-kaart__titel">${h}</h3></div><p>${p}</p></article>`).join('')}
</div>
${blok('Twee standen', '<p>Elk scherm heeft een vaste stand. Hieronder dezelfde basis in beide.</p>' + `<div class="themas">
  ${[['dag', 'Dag', 'Leiding, beheer, geschiedenis en inloggen. Licht korstmos, papieren kaarten, dennengroene acties.'], ['nacht', 'Nacht', 'Het patrouillescherm. Diep nachtbos, perkamentkleurige tekst, mosgroene actie.']]
    .map(([th, n, p]) => `<article class="themakaart" data-theme="${th}"><div class="ht-landschap"><span class="ht-landschap__maan" style="width:34px;height:34px;right:14%;top:22%"></span>${bos({ W: 480, H: 150, layers: 4 })}</div><div class="themakaart__tekst"><h4>${n}</h4><p>${p}</p><div class="themakaart__stalen">${['grond', 'vlak', 'inkt', 'den', 'mos', 'blad'].map((k) => `<span style="background:var(--${k})" title="${k}"></span>`).join('')}</div></div></article>`).join('')}
</div>`)}`)}

${sectie('kleur', '02', 'Kleur', 'Ingetogen met één merkkleur. Groene neutralen dragen het vlak, <code>den</code> doet het werk, <code>blad</code> is het enige warme accent en betekent: let hierop, maar geen alarm. De hexwaarden volgen de gekozen stand.', `
${groups.map(([titel, p, names]) => blok(titel, `<p>${p}</p><div class="stalen">${names.map((n) => swatch(n, { fg: fgFor[n] })).join('')}</div>`)).join('')}
${blok('Contrast', '<p>Berekend uit de tokens, voor Dag én Nacht. Alles wat tekst draagt haalt minstens AA.</p>' + `<ul class="paren">${[
  ['inkt', 'grond'], ['inkt', 'vlak'], ['inkt-zacht', 'grond'], ['inkt-zacht', 'vlak'], ['op-den', 'den'], ['den', 'vlak'], ['mos', 'vlak'],
  ['op-mos-zacht', 'mos-zacht'], ['op-blad-zacht', 'blad-zacht'], ['goed', 'goed-zacht'], ['let-op', 'let-op-zacht'], ['fout', 'fout-zacht'], ['info', 'info-zacht'],
  ['goed', 'vlak'], ['let-op', 'vlak'], ['fout', 'vlak'], ['team-op-donker', 'team-rood'], ['team-op-licht', 'team-geel'], ['team-op-donker', 'team-blauw'], ['team-op-licht', 'team-groen'], ['team-op-licht', 'team-oranje'], ['team-op-donker', 'team-paars'], ['lijn-sterk', 'vlak', true],
].map(([f, b, ui]) => pair(f, b, ui)).join('')}</ul>`)}
`)}

${sectie('typografie', '03', 'Typografie', 'Drie stemmen, alle drie open-source en lokaal meegeleverd zodat de app zonder internet en zonder CDN werkt.', `
<div class="families">
  <article class="ht-kaart familie"><p class="familie__aa" style="font-family:var(--font-display)">Aa</p><h4>Young Serif</h4><p>Koppen, teamnamen, hike-namen. Stevig en zacht, zoals de koppen in de referenties. Alleen gewicht 400, nooit kleiner dan 18 px.</p><div class="familie__tekens" style="font-family:var(--font-display)">De Vossen · Winterhike</div></article>
  <article class="ht-kaart familie"><p class="familie__aa" style="font-family:var(--font-tekst);font-weight:700">Aa</p><h4>Atkinson Hyperlegible Next</h4><p>Alle UI-tekst. Ontworpen voor maximale leesbaarheid: l, I en 1 en 0 en O zijn duidelijk verschillend. Ideaal voor teamcodes en buiten.</p><div class="familie__tekens" style="font-family:var(--font-tekst)">Il1 O0 · VOS7K2</div></article>
  <article class="ht-kaart familie"><p class="familie__aa" style="font-family:var(--font-cijfer);font-weight:700">09</p><h4>Atkinson Hyperlegible Mono</h4><p>Klokken, tijdstippen, meters, aantallen. Elk cijfer even breed, dus een lopende klok springt niet heen en weer.</p><div class="familie__tekens ht-num">0:42:17 · ± 6 m</div></article>
</div>
${blok('Schaal', '<p>Elke stijl op ware grootte.</p><div class="typo">' + typeRows + '</div>')}
`)}

${sectie('vorm', '04', 'Ruimte, vorm en diepte', 'Zachte papieren hoeken, pil-vormige knoppen, schaduwen die net loskomen van de grond.', `
<div class="raster raster--2">
  ${blok('Ruimte', '<div class="ladder">' + tok.spacing.tokens.map((s) => `<div class="ladder__rij"><code>${s.name}</code><span class="ht-num">${s.value}</span><span class="ladder__balk" style="width:calc(${s.value} * 4)" title="${s.usage}"></span></div>`).join('') + '</div>')}
  ${blok('Hoeken', '<div class="hoeken">' + tok.radius.tokens.map((r) => `<div class="hoek" style="border-radius:${r.name === 'radius-rond' ? '999px' : r.value}">${r.name}<br>${r.name === 'radius-rond' ? 'pil' : r.value}</div>`).join('') + '</div>')}
</div>
${blok('Diepte', '<p>Papier dat net loskomt (kaart), en wat boven de kaart zweeft (toasts, kaartbediening).</p><div class="diepte"><div class="diepte__vlak" style="box-shadow:none;border:1px solid var(--lijn)">vlak, zonder schaduw</div><div class="diepte__vlak" style="box-shadow:var(--schaduw-kaart);border:1px solid var(--lijn)"><code>schaduw-kaart</code></div><div class="diepte__vlak" style="box-shadow:var(--schaduw-zwevend)"><code>schaduw-zwevend</code></div></div>')}
${blok('Raakvlakken', '<p>Alles wat je aantikt is minstens 48 px hoog; de hoofdknop van de patrouille 64 px, voor koude vingers en handschoenen.</p><div class="raakvlak"><div class="raakvlak__doos" style="width:48px;height:48px">48</div><div class="raakvlak__doos" style="width:64px;height:64px">64</div><button class="ht-btn ht-btn--primair">Knop · 48</button><button class="ht-btn ht-btn--primair ht-btn--groot">Start tracking · 64</button></div>')}
`)}

${sectie('iconen', '05', 'Iconen', 'Eén eigen lijnset: 24 px raster, lijn 1,9 px, ronde uiteinden. Als inline SVG, dus geen extra bestanden of afhankelijkheden.', `
<div class="iconen">${Object.keys(ic).map((n) => `<div class="icoon">${icon(n)}<span>${n}</span></div>`).join('')}</div>`)}

${sectie('componenten', '06', 'Componenten', 'De bouwstenen van alle schermen, met hun staten.', `
${blok('Knoppen', '<p>Eén primaire knop per scherm. Secundair is omlijnd, stil is alleen tekst.</p><div class="podium stapel"><div class="rij"><button class="ht-btn ht-btn--primair">Inloggen</button><button class="ht-btn ht-btn--secundair">' + icon('export') + 'Exporteer CSV</button><button class="ht-btn ht-btn--stil">Annuleren</button><button class="ht-btn ht-btn--gevaar">Hike afronden</button><button class="ht-btn ht-btn--primair" disabled>Bezig…</button></div><div class="rij"><button class="ht-btn ht-btn--primair ht-btn--klein">' + icon('pauze') + 'Pauze</button><button class="ht-btn ht-btn--secundair ht-btn--klein">' + icon('play') + 'Hervat</button><button class="ht-btn ht-btn--secundair ht-btn--klein">' + icon('vlag') + 'Stop</button></div><div style="max-width:380px"><button class="ht-btn ht-btn--primair ht-btn--groot ht-btn--blok">' + icon('locatie') + 'Start tracking</button></div></div>')}
${blok('Velden', '<p>Label erboven, hulp of fout eronder. Teamcodes krijgen een eigen, extra leesbare variant.</p>' + `<div class="podium velden">
  <div class="ht-veld"><label class="ht-veld__label" for="v1">Teamcode</label><input id="v1" class="ht-invoer ht-invoer--code" value="VOS7K2" autocomplete="off"><span class="ht-veld__hulp">Staat op het briefje of de QR-code van je patrouille.</span></div>
  <div class="ht-veld"><label class="ht-veld__label" for="v2">Naam</label><input id="v2" class="ht-invoer" placeholder="Bijv. Akela"><span class="ht-veld__hulp">Zo zien de andere leiding je op de kaart.</span></div>
  <div class="ht-veld"><label class="ht-veld__label" for="v3">Leidingcode</label><input id="v3" class="ht-invoer" type="password" value="geheim12" aria-invalid="true"><span class="ht-veld__fout">Deze code klopt niet.</span></div>
  <div class="ht-veld"><label class="ht-veld__label" for="v4">Afstreepstraal (m)</label><input id="v4" class="ht-invoer ht-num" type="number" value="15"><span class="ht-veld__hulp">5–50 m. Mediaan vorige hike: 6 m.</span></div>
</div>`)}
<div class="raster raster--2">
  ${blok('Schakelaar', '<div class="podium stapel"><label class="ht-schakel"><input type="checkbox" checked><span class="ht-schakel__baan"></span>Deel mijn locatie</label><label class="ht-schakel"><input type="checkbox"><span class="ht-schakel__baan"></span>Scherm aan houden</label></div>')}
  ${blok('Segment', '<div class="podium stapel"><div class="ht-segment" role="tablist"><button class="ht-segment__tab" role="tab" aria-selected="true">Patrouille</button><button class="ht-segment__tab" role="tab" aria-selected="false">Leiding</button></div>' + segLeiding('Teams', '2') + '</div>')}
</div>
${blok('Chips', '<p>Categorie en status, altijd met een woord.</p><div class="podium stapel"><div class="rij"><span class="ht-chip">Patrouille</span><span class="ht-chip ht-chip--blad">Concept</span><span class="ht-chip ht-chip--goed ht-chip--dot">Actief</span><span class="ht-chip ht-chip--info">Afgerond</span></div><div class="rij"><span class="ht-chip ht-chip--goed ht-chip--dot">Loopt</span><span class="ht-chip ht-chip--let-op ht-chip--dot">Pauze</span><span class="ht-chip ht-chip--info ht-chip--dot">Gefinisht</span><span class="ht-chip ht-chip--rust ht-chip--dot">Niet gestart</span><span class="ht-chip ht-chip--fout ht-chip--dot">5 min geen checkpoint</span></div></div>')}
${blok('Teamkaarten', '<p>Eén kaart per patrouille in het leidingpaneel. De gekleurde schijf met letter vervangt de huidige gekleurde linkerrand.</p>' + `<div class="raster raster--3">
  ${team('rood', 'R', 'De Vossen', '± 6 m · 4 s geleden', '0:42:17', 14, '', '<span class="ht-chip ht-chip--goed ht-chip--dot">Loopt</span><span class="ht-chip ht-chip--rust">CP 14 · 1 min</span>')}
  ${team('geel', 'G', 'De Uilen', '<span class="ht-let-op">± 19 m</span> · 9 s geleden', '0:44:02', 11, '', '<span class="ht-chip ht-chip--fout ht-chip--dot">6 min geen checkpoint</span>')}
  ${team('blauw', 'B', 'De Bevers', 'Vertrokken, klok loopt nog niet', '–:–', null, ' ht-teamkaart--aandacht', '<span class="ht-chip ht-chip--blad">Nog niet gestart</span>').replace('</article>', `<div class="ht-teamkaart__acties"><button class="ht-btn ht-btn--primair ht-btn--klein">${icon('play')}Start klok</button></div></article>`)}
</div>`)}
<div class="raster raster--2">
  ${blok('Klok en status (patrouille)', '<p>Altijd in de Nacht-stand.</p><div class="podium podium--nacht" data-theme="nacht"><div class="ht-klok" style="margin:8px 0 22px"><div class="ht-klok__tijd">0:42:17</div><div class="ht-klok__label"><span class="ht-chip ht-chip--goed ht-chip--dot">Tijd loopt</span></div></div><div class="ht-kaart" style="padding:6px 18px">' + statusLijst(['let-op', 'Traag']) + '</div></div>')}
  ${blok('Meldingen', '<p>Toasts zweven boven de kaart, banners staan in de pagina.</p>' + `<div class="podium stapel">${toast('geel', 'G', 'De Uilen: 5 min geen checkpoint', 'Laatst CP 11 om 21:09')}${toast('rood', 'R', 'De Vossen is gefinisht', 'Gemeten tijd <span class="ht-num">1:24:51</span>')}
    <p class="ht-banner ht-banner--let-op" style="margin:0">${icon('scherm')}<span>Scherm is uit geweest — tracking was onderbroken</span></p>
    <p class="ht-banner ht-banner--fout" style="margin:0">${icon('waarschuwing')}<span>Geen verbinding. Punten worden bewaard en later verstuurd.</span></p>
    <p class="ht-banner ht-banner--goed" style="margin:0">${icon('vink')}<span>Hike geactiveerd. Teamcodes werken nu.</span></p></div>`)}
</div>
${blok('Klassement en checkpoints (geschiedenis)', '<p>Tijden in monospace; per team een raster met het resultaat van elk checkpoint.</p>' + `<div class="raster raster--2">
  <div class="ht-kaart"><div class="ht-kaart__kop">${icon('vlag')}<h4 class="ht-kaart__titel">Klassement</h4><a class="ht-kaart__actie" href="#componenten">Exporteer</a></div><div class="tabelrol"><table class="ht-tabel">
    <thead><tr><th>Plaats</th><th>Team</th><th>Tijd</th><th>Correctie</th></tr></thead><tbody>
    <tr><td><span class="ht-plaats ht-plaats--1">1</span></td><td><span class="ht-team ht-team--blauw"><span class="ht-schijf ht-schijf--s"></span></span>&nbsp; De Bevers</td><td class="num"><strong>1:21:08</strong></td><td class="num ht-muted">−0:02:00</td></tr>
    <tr><td><span class="ht-plaats">2</span></td><td><span class="ht-team ht-team--rood"><span class="ht-schijf ht-schijf--s"></span></span>&nbsp; De Vossen</td><td class="num"><strong>1:24:51</strong></td><td class="num ht-muted">–</td></tr>
    <tr><td><span class="ht-plaats">3</span></td><td><span class="ht-team ht-team--groen"><span class="ht-schijf ht-schijf--s"></span></span>&nbsp; De Dassen</td><td class="num"><strong>1:30:12</strong></td><td class="num ht-muted">+0:05:00</td></tr>
  </tbody></table></div></div>
  <div class="ht-kaart"><div class="ht-kaart__kop">${icon('kaart')}<h4 class="ht-kaart__titel">Checkpoints per team</h4></div>
    <div class="raster-rij ht-team ht-team--rood"><span class="ht-schijf ht-schijf--s"></span><strong>De Vossen</strong><div class="ht-raster">${[...Array(16)].map((_, i) => `<span class="ht-cel ${i === 6 ? 'ht-cel--goedgekeurd' : i === 12 ? 'ht-cel--open' : i > 13 ? '' : 'ht-cel--gehaald'}">${i + 1}</span>`).join('')}</div></div>
    <div class="raster-rij ht-team ht-team--geel"><span class="ht-schijf ht-schijf--s"></span><strong>De Uilen</strong><div class="ht-raster">${[...Array(16)].map((_, i) => `<span class="ht-cel ${i === 3 ? 'ht-cel--afgekeurd' : i > 10 ? '' : 'ht-cel--gehaald'}">${i + 1}</span>`).join('')}</div></div>
    <div class="cp-legenda"><span><span class="ht-cel ht-cel--gehaald ht-team ht-team--rood"></span>Gehaald</span><span><span class="ht-cel ht-cel--goedgekeurd ht-team ht-team--rood"></span>Overgeslagen, goedgekeurd</span><span><span class="ht-cel ht-cel--open ht-team ht-team--rood"></span>Overgeslagen, open</span><span><span class="ht-cel ht-cel--afgekeurd"></span>Afgekeurd</span><span><span class="ht-cel"></span>Nog niet</span></div>
  </div>
</div>`)}
${blok('Hikes in de geschiedenis', '<p>Elke hike krijgt een eigen bosje; de hele kaart is de link.</p>' + `<div class="raster raster--2">
  <a class="ht-hikekaart" href="#componenten"><div class="ht-hikekaart__beeld">${bos({ W: 120, H: 120, layers: 3 })}</div><div class="ht-hikekaart__tekst"><h4 class="ht-hikekaart__naam">Winterhike Abcoude</h4><div class="ht-hikekaart__meta"><span class="ht-num">12-12-2026</span><span>4 teams</span><span class="ht-chip ht-chip--goed ht-chip--dot">Actief</span></div></div></a>
  <a class="ht-hikekaart" href="#componenten"><div class="ht-hikekaart__beeld">${bos({ W: 120, H: 120, layers: 3, density: 1.4 })}</div><div class="ht-hikekaart__tekst"><h4 class="ht-hikekaart__naam">Najaarshike Holendrecht</h4><div class="ht-hikekaart__meta"><span class="ht-num">07-11-2026</span><span>Snelst: De Bevers</span><span class="ht-chip ht-chip--info">Afgerond</span></div></div></a>
</div>`)}
`)}

${sectie('kaart', '07', 'Kaart', 'De kaart blijft OpenStreetMap, licht gedempt zodat route en teamkleuren eruit springen. Checkpoints tonen in één oogopslag de status van alle vier de patrouilles.', `
<div class="ht-kaart" style="padding:12px">${fauxMap(`${kaartMarkers([[20, 44, 12, ['gehaald', 'gehaald', 'gehaald', 'gehaald']], [38, 42, 13, ['gehaald', 'open', 'goedgekeurd', 'gehaald']], [55, 45, 14, ['gehaald', 'afgekeurd', 'leeg', 'gehaald']], [75, 67, 15, ['leeg', 'leeg', 'leeg', 'gehaald']]])}
  <div class="pin" style="left:63%;top:55%">${stip('rood', 'De Vossen')}</div><div class="pin" style="left:30%;top:68%">${stip('', 'Akela')}</div>`, 340)}</div>
${blok('Een checkpoint, uitgelegd', `<div class="anatomie"><div class="anatomie__groot">${cpMarker({ nr: 13, q: ['gehaald', 'open', 'goedgekeurd', 'afgekeurd'] })}</div><ol>
  <li><strong>Nummer</strong> in routevolgorde, als pil bovenop.</li>
  <li><strong>Vier kwadranten</strong>, één per patrouille: rood rechtsboven, dan met de klok mee geel, blauw, groen.</li>
  <li><strong>Vol</strong> = gehaald · <strong>vinkje</strong> = overgeslagen maar goedgekeurd · <strong>gearceerd</strong> = overgeslagen, nog open · <strong>kruis</strong> = afgekeurd · <strong>wit</strong> = nog niet.</li>
  <li>Met een teamfilter aan wordt dezelfde marker één volle cirkel in de status van dat team.</li>
</ol></div>`)}
${blok('Alle staten', `<div class="podium cp-rij">${[['Iedereen gehaald', ['gehaald', 'gehaald', 'gehaald', 'gehaald']], ['Nog niemand', ['leeg', 'leeg', 'leeg', 'leeg']], ['Geel overgeslagen, open', ['gehaald', 'open', 'gehaald', 'gehaald']], ['Blauw goedgekeurd', ['gehaald', 'gehaald', 'goedgekeurd', 'gehaald']], ['Geel afgekeurd', ['gehaald', 'afgekeurd', 'gehaald', 'leeg']]].map(([l, q], i) => `<figure>${cpMarker({ nr: 20 + i, q })}<figcaption>${l}</figcaption></figure>`).join('')}</div>`)}
`)}

${sectie('schermen', '08', 'Schermen', 'Zo zien de belangrijkste telefoonschermen eruit. De patrouille staat altijd in Nacht, de rest in Dag, los van de schakelaar bovenaan. Op een telefoon kun je opzij vegen.', `
<div class="toestellen">${scrInloggen}${scrPatrouille}${scrPatrouilleStart}${scrLeidingTeams}${scrLeidingKaart}</div>`)}

${sectie('referenties', '09', 'Referenties', 'Wat er uit elk van je vier voorbeelden is overgenomen.', `
<div class="refs">${[
  ['1', 'Forest', 'Bos dat boven de kaart uitgroeit, donkere kaart met serif-kop, groene ondertitel en het label in hoofdletters.'],
  ['2', 'Sherwood', 'Papieren kaarten op een lichtgroene grond, kaartkop met icoon en actie rechts, voortgangsbalken, warme accenten.'],
  ['3', 'Lagen', 'Illustratie in lagen als zwevend tafereel, warm herfstoranje als tegenhanger van het groen.'],
  ['4', 'Papierknipsel', 'Blad als papierknipsel met schaduw tussen de lagen, dennengroene pil-knop, rustige witruimte.'],
].map(([n, h, p]) => `<figure class="ref"><img src="../../references/${n}.jpeg" alt="Referentie ${n}" loading="lazy" onerror="this.remove()"><figcaption><strong>${n} · ${h}</strong><span>${p}</span></figcaption></figure>`).join('')}</div>`)}

<footer><span>Bospad · design system van Hike Tracker · voorstel van 2 december 2026</span><span>Fonts: Young Serif, Atkinson Hyperlegible Next en Mono (SIL Open Font License)</span><span>Voorbeeldnamen zijn verzonnen</span></footer>
</main>

<script>
(() => {
  const root = document.documentElement;
  const tabs = document.querySelectorAll('[data-thema]');
  const zet = (th) => {
    root.dataset.theme = th;
    tabs.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.thema === th)));
    document.querySelector('meta[name="theme-color"]').content = th === 'nacht' ? '${val('grond', 'nacht')}' : '${val('den', 'dag')}';
    try { localStorage.setItem('bospad-thema', th); } catch {}
  };
  tabs.forEach((b) => b.addEventListener('click', () => zet(b.dataset.thema)));
  let start = 'dag';
  try { start = localStorage.getItem('bospad-thema') || 'dag'; } catch {}
  zet(start);
})();
</script>
</body>
</html>
`;

writeFileSync(join(P, 'showcase.html'), html);
console.log('showcase.html', Math.round(html.length / 1024), 'KB');
