# Bospad toepassen — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** De goedgekeurde huisstijl "Bospad" (`docs/design-system/`) toepassen op alle schermen in `public/`, zonder iets aan het gedrag van de app te veranderen.

**Architecture:** Eén exportscript zet het design system om naar app-bestanden (`public/css/bospad.css`, `public/fonts/`, `public/js/shared/{icons,bos}.js`). Een paritytest bewaakt dat die bestanden gelijk blijven aan het design system. Daarna krijgt elk scherm zijn nieuwe markup en CSS. Alle `id`'s en het JS-gedrag blijven gelijk: alleen klassen, markup-omlijsting en stijl veranderen.

**Tech Stack:** Vanilla HTML/CSS/ES-modules, Leaflet 1.9, `node --test`. Geen buildstap in de app, geen nieuwe dependencies.

**Spec:** `DESIGN.md` → `docs/design-system/README.md` (merkboek: regels per scherm onder "Wat er per scherm verandert"), `docs/design-system/tokens.json`, `docs/design-system/components/bundle.css`, voorbeelden in `docs/design-system/components/*/preview.html` en `docs/design-system/showcase.html` (sectie "Schermen"). Functionele spec blijft `docs/superpowers/specs/2026-12-02-hike-tracker-design.md`.

## Global Constraints

- Dependencies alleen: express, socket.io, leaflet, fast-xml-parser, qrcode. Node ≥ 24, ESM.
- UI-teksten Nederlands, mobiel-eerst (eerst 375px, dan ≥ 900px).
- Thema's: `data-theme="dag"` op inloggen, leiding, beheer, geschiedenis, hike-detail; `data-theme="nacht"` op het patrouillescherm (altijd).
- Lettertypen alleen lokaal uit `/fonts/` (geen Google Fonts-URL, geen CDN).
- Kleuren alleen via tokens (`var(--…)`); teamkleuren via `public/js/shared/colors.js`, gelijk aan `tokens.json` (`team-rood #d7392b`, `team-geel #f1bd22`, `team-blauw #2b66d1`, `team-groen #3aa655`, `team-leiding #6b7568`). Tekst op geel en groen = `team-op-licht`, anders `team-op-donker`.
- Raakvlak ≥ 48px (`--raak`), hoofdknop patrouille 64px (`--raak-groot`). Tekstcontrast ≥ 4,5:1, randen/UI ≥ 3:1.
- Teamkleur nooit alleen: altijd met naam of letter. Gekleurde linkerrand (`border-left`) wordt vervangen door de teamschijf (`.ht-schijf`).
- Geen pulserende animatie; "geluid nog niet aan" = `blad`-knop. `prefers-reduced-motion` zet beweging uit.
- **Niets aan gedrag veranderen:** alle `id`'s die de JS gebruikt blijven bestaan, alle bestaande knoppen/links/formulieren blijven bereikbaar, API-aanroepen ongewijzigd.
- Valideren lokaal: `npm test`, `PORT=3001 node server/index.js` (met `OVERPASS_FILE=test/fixtures/demo-overpass.json`), `scripts/simulate.js --setup`, ingebouwde browser. Niet in Docker. `.env` nooit tonen, serveren of committen.
- Eén commit per taak, push naar `origin main` na elke afgeronde taak; DoD-vinkjes in dit plan meecommitten.

## Review Focus

1. **Lange namen** (teamnaam van 40 tekens, hike-naam van 80) moeten afbreken en mogen de kopbalk, teamkaart of de patrouillekop niet laten overlopen op 320–375px.
2. **Lege en foutstaten** (geen actieve hike, geen teams, geen hikes, laden mislukt, `#fatal`, `#st-error`, opnieuw inloggen) zien er verzorgd uit en blijven leesbaar in beide thema's.
3. **Leaflet in Dag** (zoom-, laag- en legendaknoppen, popups, tooltips met teamnaam) erft geen browserstandaard: ze volgen de tokens en blijven ≥ 44px raakvlak.
4. **Offline / service worker**: na het bijwerken laadt de app met lettertypen en CSS uit de nieuwe cache (`ht-shell-v10`), ook zonder netwerk.
5. **Geel team**: elke plek met teamkleur als achtergrond (schijf, filterchip, toast, kwadrant-vink, label-pil) gebruikt donkere tekst op geel en groen.

Elke regel heeft een controle in de DoD van de taak die het betreffende scherm bezit, en Task 8 controleert ze alle vijf nog eens.

---

### Task 1: Fundament — exportscript, lettertypen, stylesheet, iconen, bos, paritytest

**Files:**
- Create: `docs/design-system/tools/export-app.mjs`
- Create (gegenereerd): `public/css/bospad.css`, `public/fonts/*` (6 woff2 + 3 OFL), `public/js/shared/icons.js`, `public/js/shared/bos.js`
- Create: `public/js/shared/ui.js`
- Modify: `public/js/shared/colors.js`, `public/sw.js`, `public/manifest.webmanifest`, `<meta name="theme-color">` in alle 6 HTML-pagina's
- Test: `test/design.parity.test.js`, `test/ui.ids.test.js`

**Interfaces:**
- Produces:
  - `/css/bospad.css` = `@font-face` (urls `/fonts/…`) + tokens als CSS-variabelen voor `:root,[data-theme="dag"]` en `[data-theme="nacht"]` + de inhoud van `bundle.css`. Alle `.ht-*`-componentklassen zijn daarmee beschikbaar.
  - `public/js/shared/icons.js`: `export const ICONS` (naam → SVG-binnenkant, dezelfde set als `ic` in `build.mjs`) en `export function icon(name: string, cls = ''): string` (volledige `<svg>`, `aria-hidden="true"`, `currentColor`).
  - `public/js/shared/bos.js`: `export const BOS = { kop, kaart, klein }`: drie vooraf gegenereerde SVG-strings (kop: W 360 H 200 lagen 4; kaart: W 340 H 150; klein: W 240 H 90 lagen 3), lagen met klassen `bos-laag-N` zodat het thema de kleur bepaalt. Plus `export const LOGO` (het logo uit `build.mjs`).
  - `public/js/shared/ui.js`: `export function decorate(root = document): void`. Vult elk `[data-icon="naam"]` met `icon(naam)` en elk `[data-bos="kop|kaart|klein"]` met `BOS[…]`, en elk `[data-logo]` met `LOGO`. Idempotent (tweede aanroep verandert niets).
  - `colors.js`: `TEAM_COLORS` met de nieuwe waarden, plus `export const TEAM_ON = { rood: '#fff', geel: '#1b2a20', blauw: '#fff', groen: '#1b2a20' }` en `export const LEIDING_COLOR = '#6b7568'`.

- [x] **Step 1: Schrijf `test/design.parity.test.js`** met deze tests:
  - `"bospad.css is up to date with the design system"`: importeer `buildAppCss()` uit `export-app.mjs` en vergelijk met `readFileSync('public/css/bospad.css')`: gelijk.
  - `"bospad.css loads no remote fonts"`: geen `fonts.googleapis`, geen `@import url(http`.
  - `"every font file referenced by bospad.css exists in public/fonts"`.
  - `"TEAM_COLORS equals the team tokens"`: voor rood/geel/blauw/groen gelijk aan `tokens.json` `team-<kleur>`.
  - `"TEAM_ON gives readable text on every team colour"`: contrast (WCAG-formule) `TEAM_ON[k]` op `TEAM_COLORS[k]` ≥ 4,5.
  - `"icons.js and bos.js match the generator"`: gelijk aan `buildIconsJs()` / `buildBosJs()`.
- [x] **Step 2: Schrijf `test/ui.ids.test.js`**: voor elk paar (JS-bestand(en) → HTML-pagina): `login.js→index.html`, `patrol.js→patrol.html`, `leiding/*.js→leiding.html`, `beheer.js→beheer.html`, `geschiedenis.js→geschiedenis.html`, `hike.js→hike.html`. Elke id uit `$('x')` of `getElementById('x')` moet als `id="x"` in de HTML staan. Ids die de JS zelf aanmaakt mogen in een expliciete allowlist in de test, met een opmerking waarom. Deze test moet **nu al** slagen (het is een vangnet voor Task 2–7).
- [x] **Step 3: Draai `node --test test/design.parity.test.js`**. Verwacht: FAIL (module/bestanden bestaan niet).
- [x] **Step 4: Schrijf `export-app.mjs`**: exporteert `buildAppCss()`, `buildIconsJs()`, `buildBosJs()` (pure functies, hergebruik `tok`/`tokensCss`/`ic`/`logo` uit `build.mjs` en `forest` uit `forest.mjs`; maak `build.mjs` daarvoor importeerbaar zonder bijwerkingen als dat nog niet zo is). Als main: schrijft de bestanden en kopieert `docs/design-system/fonts/*.woff2` en `OFL-*.txt` naar `public/fonts/`. Draai het en commit de uitvoer.
- [x] **Step 5: `ui.js`, `colors.js`, `sw.js`** (`CACHE = 'ht-shell-v6'`, SHELL + `/css/bospad.css`, de 6 woff2, `/js/shared/{icons,bos,ui}.js`), manifest (`theme_color` `#2c5a42`, `background_color` `#e8ebdc`), `theme-color`-meta per pagina (dag `#e8ebdc`, patrouille `#0d1812`).
- [x] **Step 6: `npm test`**. Verwacht: alles groen, inclusief de nieuwe tests.
- [x] **Step 7: Commit + push** `feat(ui): Bospad-fundament (fonts, bospad.css, iconen, bos, paritytest)`.

**DoD**
- [x] `npm test` groen; `design.parity` en `ui.ids` slagen.
- [x] `curl localhost:3001/css/bospad.css` en `/fonts/young-serif-latin.woff2` geven 200 (server lokaal).
- [x] Geen enkel bestand in `public/` verwijst naar `fonts.googleapis.com` (`grep -r`).
- [x] Pagina's zien er nog uit zoals voorheen (bospad.css is nog nergens gekoppeld); geen consolefouten.

---

### Task 2: Inloggen (`index.html`)

**Files:** Modify `public/index.html`, `public/js/login.js` (alleen `decorate()` aanroepen en klassen), `public/css/app.css` (oude login-regels weg).

Doel volgens merkboek: logo + "Hike Tracker" bovenaan, `.ht-boskaart` (bos dat boven de kaart uitgroeit), chip "Welkom", titel "Klaar voor de hike?", segment Patrouille/Leiding (`.ht-segment`, bestaande `role="tab"`-knoppen en `aria-*` behouden), teamcode als `.ht-invoer--code`, foutmelding als `.ht-veld__fout`/banner, blok-knop `.ht-btn--primair .ht-btn--blok`. Voorbeeld: showcase → Schermen → Inloggen en `components/Inloggen/preview.html`.

- [x] Stap 1: `<html data-theme="dag">`, `<link rel="stylesheet" href="/css/bospad.css">` vóór `app.css`; markup omzetten; `decorate()` vanuit `login.js`.
- [x] Stap 2: Controle in de ingebouwde browser op 375 en 1280: beide tabs, foutmelding (verkeerde code), QR-link `/?code=…` vult nog in.
- [x] Stap 3: `npm test` groen; commit + push `feat(ui): inlogscherm in Bospad`.

**DoD**
- [x] Inloggen als patrouille en als leiding werkt in de browser (lokaal, testcodes uit de `--setup`-uitvoer van de simulator).
- [x] Tabs met toetsenbord (pijltjes) werken nog; focusring zichtbaar.
- [x] Geen horizontale scroll op 320px (`document.documentElement.scrollWidth === clientWidth`).
- [x] Lettertypen komen uit `/fonts/` (Network: geen externe verzoeken).

---

### Task 3: Patrouillescherm (`patrol.html`, `patrol.js`)

**Files:** Modify `public/patrol.html`, `public/js/patrol.js`, `public/css/app.css` (patrouilleregels vervangen).

Voorbeeld: `components/Patrouillescherm/preview.html`, `Klok`, `Statuslijst`, `Melding`. Doel: altijd `data-theme="nacht"`. Kop = `.ht-landschap` met `[data-bos="kop"]`, maan, teamschijf (letter + teamkleur via `TEAM_COLORS`/`TEAM_ON`) en teamnaam in Young Serif, hike-naam eronder. Klok `.ht-klok` + klokstatus-chip. Statuslijst `.ht-status` met icoon per regel (locatie, klok, richt, signaal, wachtrij): waarde + woord in statuskleur (`goed` ≤10 m, `let-op` ≤25 m, `fout` >25 m; verbinding uit = `fout`; verouderd = `let-op`/`fout`). Banners als `.ht-banner` (gestart = goed, waarschuwing = let-op, fout = fout), wegklikknop met `icon('sluit')`. Hoofdknop `.ht-btn--groot .ht-btn--blok` (64px). Instructie onderaan. Patrol.js zet nu de headerachtergrond op teamkleur (regel ~79): vervangen door de schijf. Klassen `acc-good/acc-mid/acc-bad/conn-off/stale-mid/stale-bad` worden statustoken-klassen (`is-goed/is-let-op/is-fout` of de klassen uit bundle.css: kies er één en gebruik die overal).

- [x] Stap 1: markup + CSS; `patrol.js` aanpassen zonder logica te wijzigen.
- [x] Stap 2: Browser op 375: vóór start, tracking actief, nog niet gestart (`.small`-klok), gefinisht (`clock-pre`), offline (DevTools offline → wachtrij > 0, verbinding rood), scherm-uit-waarschuwing.
- [x] Stap 3: `npm test`; commit + push `feat(ui): patrouillescherm in Bospad (Nacht)`.

**DoD**
- [x] Alle statussen hierboven gezien en leesbaar; klok springt niet heen en weer (monospace).
- [x] Teamnaam van 40 tekens breekt af zonder overloop op 320px.
- [x] Geel en groen team: letter in de schijf donker en leesbaar.
- [x] Simulator + patrouillescherm: tijd loopt, locaties worden verstuurd (functioneel ongewijzigd).

---

### Task 4: Leiding — kopbalk, tabs, paneel, teamkaarten, meldingen

**Files:** Modify `public/leiding.html`, `public/js/leiding/main.js`, `public/js/leiding/panel.js`, `public/css/leiding.css`.

Voorbeeld: `components/Leidingscherm/preview.html`, `Teamkaart`, `Segment`, `Melding`, `Schakelaar`. Doel: kopbalk op `vlak` met logo, hike-naam (Young Serif, afkappen met ellips), geluidknop (`.ht-icoonknop`/pil; `blad` zolang geluid uit; `.attention` zonder animatie), Beheer/Geschiedenis als stille knoppen of een menu, "Deel mijn locatie" als `.ht-schakel` (zelfde `#share-loc`-checkbox). View-tabs als `.ht-segment` met icoon + `.ht-teller` (`#alert-count`). Teamkaarten als `.ht-teamkaart` met `.ht-schijf` (vervangt `borderLeftColor`), klokstatus-chip, klok in monospace, voortgangsbalk `.ht-voortgang` (checkpoints gehaald / totaal, als de data er al is; anders weglaten — geen nieuwe API), knoppen als `.ht-btn` klein. "Niet gestart"-waarschuwing in `blad`. Toasts `.ht-toast` met teamschijf, schuiven in (280 ms) behalve bij reduced motion. Meldingenlijst en correcties in dezelfde stijl. Geen actieve hike: verzorgde lege staat met bosje.

- [x] Stap 1: markup + CSS + JS-klassen (alleen presentatie).
- [x] Stap 2: Browser met simulator (`--scenario grondig --speed 20`, `alertMinutes 1`): 375 (Kaart/Teams/Meldingen) en 1280 (paneel naast kaart). Toast verschijnt, "Gezien" werkt, geluid aanzetten werkt, correctie invoeren werkt, start/pauze/stop werkt.
- [x] Stap 3: `npm test`; commit + push `feat(ui): leidingscherm (paneel, teamkaarten, meldingen) in Bospad`.

**DoD**
- [x] Alle bovenstaande interacties gedaan in de browser, geen consolefouten.
- [x] Hike-naam van 80 tekens laat de kopbalk niet overlopen (375).
- [x] Geen `border-left` met teamkleur meer in `leiding.css`/`panel.js`.
- [x] Lege staat "geen actieve hike" gecontroleerd.

---

### Task 5: Leiding — kaart, markers, filters, legenda

**Files:** Modify `public/js/leiding/map.js`, `public/js/leiding/main.js` (filterknoppen), `public/css/leiding.css`; `public/js/hike.js` gebruikt `allTeamsSvg` mee, dus controleer ook de hike-detailkaart.

Doel: OSM-tegels gedempt (`filter: saturate(.75) sepia(.08)` alleen op de OSM-laag, niet op luchtfoto). Route `den`, 4px. Checkpointmarker zoals `components/Checkpoint/preview.html` (44px, vier kwadranten, rood rechtsboven en dan met de klok mee, nummer-pil; vink donker op geel/groen; filterweergave = één kwadrant als volle cirkel). Teamstip met witte rand + label-pil (`TEAM_ON` voor tekst); leiding grijs (`LEIDING_COLOR`). Spoor 60% dekking. Filterknoppen als `.ht-chip` (aan = teamkleur met `TEAM_ON`). Legenda, popups, tooltips en Leaflet-zoom/laagkeuze als `vlak`-pillen met `schaduw-zwevend`, ≥ 44px.

- [x] Stap 1: implementeren; statusbetekenis van markers blijft identiek (gehaald / overgeslagen goedgekeurd / overgeslagen open / afgekeurd / nog niet).
- [x] Stap 2: Browser met simulator: alle markerstatussen zichtbaar, filter per team, popup + override-select werkt, laagwissel naar luchtfoto (geen filter op luchtfoto), 375 en 1280.
- [x] Stap 3: `npm test`; commit + push `feat(ui): kaart en checkpointmarkers in Bospad`.

**DoD**
- [x] Alle vijf markerstatussen herkenbaar in de legenda én op de kaart.
- [x] Geel team: vink en label leesbaar.
- [x] Leaflet-bediening ≥ 44px en in tokens-stijl.
- [x] Hike-detail (`hike.html`) markers kloppen nog.

---

### Task 6: Beheer (`beheer.html`, `beheer.js`, `beheer.css`)

Doel: `data-theme="dag"`, kopbalk zoals leiding (logo, titel, links). Secties als `.ht-kaart`; stappen Hike → Route → Checkpoints → Teams → Activeren als genummerde kaarten (nummer-pil + serif-titel). Formulieren met `.ht-veld`/`.ht-invoer`, knoppen `.ht-btn` (primair / secundair / gevaar voor Verwijderen). Statuschip (`Concept/Actief/Afgerond`). Instellingen: label boven veld, hulptekst eronder; tabel nauwkeurigheid als `.ht-tabel`. Teams: kaart per team met schijf, naam, code (`--code`-stijl, monospace) en QR op wit. Editor-kaart: zelfde markerstijl als Task 5 waar beheer.js eigen markers tekent (`.cp-marker`). Meldingsbalk `#msg` als `.ht-banner`.

- [x] Stap 1: implementeren. Stap 2: browser: hike aanmaken, GPX uploaden, kruispunten berekenen, checkpoint toevoegen/slepen/verwijderen, team toevoegen, instellingen opslaan, activeren/afronden/heropenen, verwijderen (bevestiging), 375 en 1280.
- [x] Stap 3: `npm test`; commit + push `feat(ui): beheer in Bospad`.

**DoD**
- [x] Volledige beheerflow in de browser doorlopen, geen consolefouten.
- [x] Lege staat (geen hikes, geen teams) gecontroleerd.
- [x] QR-codes blijven scanbaar (zwart op wit, stille zone intact).

---

### Task 7: Geschiedenis en hike-detail (`geschiedenis.html`, `hike.html`, `geschiedenis.js`, `hike.js`)

Doel: inline `<style>`-blokken verdwijnen naar een stylesheet (`public/css/geschiedenis.css`, ook in `sw.js` SHELL). Lijst = `.ht-hikekaart` met eigen bosje (`data-bos="klein"`), naam in Young Serif, datum en statuschip. Detail: kop met naam, datum, status, exportknoppen; kaart + afspeelbalk (`play`/`pauze`-iconen in plaats van ▶); klassement als `.ht-tabel` met `.ht-plaats` (1e plaats `blad`); checkpointraster `.ht-raster/.ht-cel` met legenda (gehaald / goedgekeurd overgeslagen / open overgeslagen / afgekeurd); log met tijden in monospace.

- [x] Stap 1: implementeren. Stap 2: browser na een gesimuleerde, afgeronde hike: lijst, detail, afspelen, CSV- en GPX-export downloaden (in de browser starten is genoeg), heropenen-knop, 375 en 1280.
- [x] Stap 3: `npm test`; commit + push `feat(ui): geschiedenis en hike-detail in Bospad`.

**DoD**
- [x] Geen inline `<style>` meer in `geschiedenis.html`/`hike.html`.
- [x] Klassement en raster lezen op 375 (tabel scrolt horizontaal binnen de kaart, pagina niet).
- [x] Lege staat "Nog geen hikes" gecontroleerd.

---

### Task 8: Eindvalidatie, opruimen en documentatie

- [x] Oude kleuren weg: `grep -rn "#1f4d3a\|#d62828\|#f2c200\|#1d4ed8\|#15803d" public/` geeft niets (behalve iconen-PNG's).
- [x] Ongebruikte regels uit `app.css`/`leiding.css`/`beheer.css` verwijderd; elke pagina laadt `bospad.css` als eerste eigen stylesheet.
- [x] Review Focus 1–5 opnieuw gecontroleerd in de browser (375 en 1280).
- [x] Volledige generale repetitie zoals in `docs/VALIDATION.md` (setup, simulator, leiding + patrouille naast elkaar, afronden, geschiedenis).
- [ ] Offline: service worker v10 actief, herladen zonder netwerk toont inloggen/patrouille met juiste lettertypen. — *Statisch gecontroleerd (cache `ht-shell-v10`, alle SHELL-paden 200, parity-test groen); live offline-check kan niet in de ingebouwde browser (geen service workers) → open voor de gebruiker op een echte telefoon.*
- [x] `DESIGN.md` status → "toegepast"; `docs/HANDOVER.md` bijgewerkt; beslissingen in `docs/DECISIONS.md`.
- [x] `npm test` groen (265/265); eindreview (reviewer opus/high) over alle Bospad-commits; bevindingen opgelost (367232d, 1726bd2; herreview goedgekeurd).
- [x] Commit + push.
