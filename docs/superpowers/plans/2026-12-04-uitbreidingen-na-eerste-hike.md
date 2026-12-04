# Uitbreidingen na de eerste hike — Implementatieplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Doel:** de bugs en wensen uit de eerste echte hike (2026-12-03) oplossen: betrouwbare meldingen en klokstart, betere klokknoppen,
een patrouillekaart, bellen en navigeren vanaf de live kaart, een tijdlijn in het archief, routetechniek-markeringen en gelopen afstand.

**Architectuur:** zelfde stack als nu (Node ≥ 24, Express, Socket.IO, `node:sqlite`, vanilla JS + Leaflet, geen build-stap).
Pure logica onder `server/logic/` (TDD met `node --test`), services/routes eromheen, frontend per pagina onder `public/js/`.
Schemawijzigingen zijn **additief** via een kleine migratiestap, zodat de productiedatabase met de hikes van 2026-12-03 blijft werken.

**Tech stack:** express, socket.io, leaflet, fast-xml-parser, qrcode (geen nieuwe dependencies).

**Spec:** `docs/superpowers/specs/2026-12-02-hike-tracker-design.md` (blijft geldig) + de eisen E1–E17 hieronder (wensenlijst van de gebruiker, 2026-12-04).

## Eisen (wensenlijst 2026-12-04)
| # | Eis | Taak |
|---|---|---|
| E1 | Meldingen werkten niet tijdens de hike van 2026-12-03 (zie analyse) | 1, 2 |
| E2 | Start/Pauzeer/Hervat alle: past toe op de teams waarvoor het kan, loopt niet vast op teams in een andere toestand | 3 |
| E3 | Knop "Stop alle" (finisht alles), met bevestigingspop-up, en terug te draaien | 3 |
| E4 | Geluidsknop moet ook weer uit kunnen | 4 |
| E5 | "Deel mijn locatie" blijft na herladen kloppen met wat er echt gebeurt | 5 |
| E6 | Legenda sluit ook bij klikken buiten de legenda (bijv. op de kaart) | 6 |
| E7 | Datumveld valt buiten de kaart (beheer, beide kaarten) | 7 |
| E8 | Bij inloggen om te tracken: naam + telefoonnummer invullen (patrouille én leiding) | 8 |
| E9 | Klik op naamlabel op de live kaart → naam + telefoonnummer + belknop (teams én leiding); de pop-up sluit makkelijk weer door ergens anders te tikken | 9 |
| E10 | Leiding selecteert een teamkleur → kaart springt naar de live locatie + pop-up met knop "snelste route ernaartoe" — gekozen (2026-12-04): **beide**: route in de live kaart zelf (variant B) én de Google Maps-knop (variant A) | 10 |
| E11 | Ingelogde patrouilles zien een live kaart met alleen hun eigen locatie en hun gelopen spoor | 11 |
| E12 | Instelbaar: bij wisselen van routetechniek verschijnt voor het team een permanent checkpoint op het laatste kruispunt van die techniek. Belangrijkste eis: nooit per ongeluk (onwetend rondlopen, van buiten de route binnenkomen); wel als het team aantoonbaar op de goede lijn zat — tempo en tijd tussen kruispunten doen er niet toe | 12 |
| E13 | Archief: checkpointkleuren volgen de tijdlijn bij afspelen | 13 |
| E14 | Totaal gelopen afstand: live bij de teamstatistieken en in afgeronde hikes. Notatie: onder 1 km in meters ("850 m"), vanaf 1 km in km met 2 decimalen ("3,41 km") | 14 |
| E15 | Onderzoek: spoor over echte wegen/paden i.p.v. rechte lijnen; bij GPS-sprongen kortste weg aannemen | 15 |
| E16 | (als E15 haalbaar) wegvolgend spoor en afstand gebruiken | 16 |
| E17 | Eindvalidatie, uitrol, overdracht | 17 |

## Analyse meldingen (E1) — al uitgevoerd op een kopie van de productiedatabase
- Hike 2 "Speeltuin hike" (actief 18:10–19:46 UTC): **geen enkele klok is automatisch gestart.** De klokken zijn pas om 19:47 met
  "Start alle" gestart, ná afloop. Meldingen lopen alleen op een lopende klok (spec §6b), dus er kwam nooit een melding — terwijl er wel
  gaten van > 10 min zonder checkpoint waren (Rode Rakkers: cp 14 om 18:29 → cp 18 om 18:42).
- Oorzaak: tijdens de start stond de afstreepstraal op **10 m** (om 18:21, na vertrek, teruggezet naar 15 m). Automatisch starten
  vereist een nauwkeurige fix binnen `radiusM` van het startpunt gevolgd door een fix erbuiten. De patrouilles wachtten 15–25 m van het
  startpunt; met 10 m is de startcirkel nooit geraakt. Bevestigd met een replay van de echte fixes door de huidige `tracking.js`:
  met straal 10 m → geen start; met 15 m → start om 18:14–18:18.
- De oranje waarschuwing "Nog niet gestart" verscheen ook niet: die toont alleen als een *ander* team loopt.
- De testhike van 's middags (één team, straal 15 m) startte wél automatisch en gaf 4 meldingen — vandaar het verschil.
- "Pauzeer alle" om 19:46 gaf `applied: []` omdat geen enkel team liep; dat is de waargenomen "bug" bij de alle-knoppen. De server
  slaat teams in een andere toestand al correct over (bestaande test `timing.api.test.js`); de feedback in de UI schiet tekort.

## Global Constraints
- Alleen dependencies: express, socket.io, leaflet, fast-xml-parser, qrcode. Node ≥ 24, ESM, `node:sqlite`.
- TDD voor alle logica onder `server/` (`node --test`); `npm test` moet aan het eind van elke taak volledig groen zijn.
- UI-teksten in het Nederlands, mobiel-eerst (controle op 375 px breed), tikdoelen ≥ 48 px, Bospad-stijl (`DESIGN.md`).
  Na wijziging van tokens/componenten: `node docs/design-system/tools/export-app.mjs` (nooit `bospad.css` met de hand bewerken).
- Schemawijzigingen alleen additief (`ALTER TABLE … ADD COLUMN`, nieuwe tabellen) via `migrate(db)` in `server/db/index.js`;
  de productiedatabase-kopie moet na migratie openen zonder dataverlies (aantal fixes/hits/klokevents gelijk).
- Telefoonnummers en persoonsnamen alleen zichtbaar voor leiding; nooit naar team-rooms, nooit in CSV/GPX-export.
- Patrouilles ontvangen nooit locaties of voortgang van andere teams (API én socket).
- Echte GPS-data van 2026-12-03 nooit in git: replays alleen lokaal tegen een kopie (`scripts/replay-hike.js`, Taak 1).
- Elke nieuwe pagina-asset die offline moet werken in `SHELL` van `public/sw.js` en de cacheversie verhogen.
- Eén commit per taak, DoD afvinken in dit plan, push naar `origin main`; beslissingen in `docs/DECISIONS.md`.
- Validatie lokaal (`PORT=3001 node server/index.js`, ingebouwde browser), niet in Docker. Docker alleen bij Taak 17 voor de uitrol.

## Review Focus
1. **Bestaande sessies na de update**: telefoons/leiding met een oud token (zonder naam/telefoon) moeten blijven werken en om de
   ontbrekende gegevens gevraagd worden, niet uitgelogd (Taak 8).
2. **Klokstart als niemand de startcirkel raakt**: team begint ver van het startpunt of telefoon gaat pas onderweg aan → klok start
   alsnog bij het eerste checkpoint en meldingen lopen (Taak 1).
3. **Privacy patrouillekaart**: een patrouille kan via geen enkel endpoint of socket-event andermans positie/spoor zien (Taak 11).
4. **Ongedaan maken van Stop alle na een tussenliggende handmatige actie**: alleen teams die nog door díe stop gefinisht zijn worden
   hervat (Taak 3).
5. **Routetechniek-checkpoint bij binnenkomen van buiten de route of rondzwerven**: hit op het eindkruispunt zonder aantoonbare
   voorafgaande reeks op de goede lijn → géén markering (Taak 12).

---

### Taak 1: Klokstart robuust + meldingen ook zonder geraakte startcirkel

**Files:**
- Modify: `server/services/tracking.js` (startdetectie, terugval-start), `server/db/repo.js` (`DEFAULT_SETTINGS`), `server/services/hikeService.js` (limieten)
- Modify: `public/beheer.html` + `public/js/beheer.js` (veld "Startstraal" onder Geavanceerd), `public/js/leiding/panel.js` (waarschuwing)
- Create: `scripts/replay-hike.js` (lokale replay van een DB-kopie door de echte tracking/alertLoop, met versnelde klok)
- Test: `test/tracking.test.js`, `test/alertLoop.test.js`

**Interfaces:**
- Produces: hike-instelling `startRadiusM` (standaard 30, bereik 10–200), los van `radiusM`; `scripts/replay-hike.js --db <pad> --hike <id> [--settings '{…}']` print per team klokevents, hits en meldingen.

**Gedrag:**
- Auto-start bij verlaten van de cirkel `startRadiusM` (i.p.v. `radiusM`).
- Terugval: is de klok `not_started` en krijgt het team zijn eerste automatische checkpoint-hit, dan start de klok automatisch
  (`by: 'auto'`) op de ts van de laatste nauwkeurige fix binnen `2 × startRadiusM` van het startpunt vóór die hit; is die er niet,
  dan op de ts van de hit. Log `clock.start` met `{ fallback: true }`.
- Leiding-teamkaart: waarschuwing "Nog niet gestart" ook als het team een nauwkeurige fix > `startRadiusM` van de start heeft of ≥ 1 hit.

**Definition of Done:**
- [x] Test `auto-start met startRadiusM: patrouille wacht 20 m van de start (radiusM 10) en loopt weg → start` slaagt.
- [x] Test `terugval-start bij eerste checkpoint-hit zonder geraakte startcirkel` slaagt; startmoment = laatste fix binnen 2×startRadiusM.
- [x] Test `terugval-start zonder fix bij de start → start op hit-ts` slaagt.
- [x] Test (alertLoop) `team zonder geraakte startcirkel krijgt na alertMinutes zonder checkpoint een melding` slaagt.
- [x] Bestaande tests (o.a. "Hervat na Stop", late start > 100 m) blijven groen.
- [x] `node scripts/replay-hike.js --db <kopie> --hike 2 --settings '{"radiusM":10}'` (lokale kopie productiedata): alle 3 teams met
      fixes krijgen een automatische klokstart tussen 18:11 en 18:31 UTC (venster verruimd: echte vertrektijden uit de fixes, zie DECISIONS), en Rode Rakkers krijgt ≥ 1 melding tussen 18:34 en 18:42 UTC. Uitvoer in de taakcommit-beschrijving.
- [x] Beheer → Geavanceerd toont "Startstraal (m)" met hulptekst; opslaan/teruglezen werkt (browsercontrole).
- [x] Beslissing in `docs/DECISIONS.md` (startRadiusM, terugval-start).

### Taak 2: Extra melding "buiten de route"

**Files:**
- Create: `server/logic/offRoute.js`; Modify: `server/db/index.js` (`migrate`), `server/db/repo.js`, `server/services/alertLoop.js`, `public/js/leiding/panel.js`, beheer-instellingen
- Test: `test/offRoute.test.js`, `test/alertLoop.test.js`, `test/repo.test.js` (migratie)

**Interfaces:**
- Produces: `migrate(db)` (idempotent, additief; door elke latere schemawijziging gebruikt); kolom `alerts.kind TEXT NOT NULL DEFAULT 'no_checkpoint'` (`'no_checkpoint' | 'off_route'`);
  `offRouteDue({ fixes, routeIndex, now, offRouteM, offRouteMinutes, maxAccuracyM, alreadySent })` → `{ due, sinceAt, n }`;
  instellingen `offRouteM` (standaard 50, 20–500) en `offRouteMinutes` (standaard 3, 1–30). Payload `alert` krijgt `kind`.

**Gedrag:** melding als alle nauwkeurige fixes van een team met lopende klok (of met ≥ 1 hit) al `offRouteMinutes` lang verder dan
`offRouteM` van de route liggen. Tekst: "Rode Rakkers: 4 min buiten de route". Opnieuw na elke volgende `offRouteMinutes`, reset zodra het team weer binnen `offRouteM` is.

**Definition of Done:**
- [x] Tests `offRouteDue`: 3 min op 80 m van de route → due; 2 min → niet; één onnauwkeurige uitschieter telt niet; terug op route → reset.
- [x] Migratie-test: database met het oude schema (zonder `kind`) opent, bestaande meldingen krijgen `no_checkpoint`; twee keer migreren is veilig.
- [x] Migratie op een lokale kopie van de productiedatabase: aantallen fixes/hits/clock_events/alerts vóór = na.
- [x] Leidingscherm toont beide soorten meldingen met eigen tekst (browsercontrole met simulator `--skip`).
- [x] Replay van hike 2: ≥ 1 "buiten de route"-melding voor een team dat aantoonbaar van de route afweek (resultaat in commitbeschrijving).

### Taak 3: Alle-knoppen robuust + "Stop alle" met bevestiging en ongedaan maken

**Files:**
- Modify: `server/services/timingService.js` (`hikeClock`), `public/js/leiding/panel.js`, `public/css/leiding.css`
- Test: `test/timing.api.test.js`

**Interfaces:**
- Produces: `POST /api/hikes/:id/clock` accepteert `start | pause | resume | stop | undo_stop`. Antwoord `{ applied: number[], skipped: [{ teamId, reason }] }`.
  `undo_stop` hervat alleen de teams uit de laatste `clock.all.stop` (actionlog) waarvan díe stop nog het laatste klokevent is.

**Definition of Done:**
- [x] Test: 4 teams in toestanden not_started / running / paused / finished → `start` past alleen toe op not_started, `pause` alleen op running, `resume` alleen op paused, `stop` op running + paused; `skipped` noemt de rest met reden.
- [x] Test: `stop` daarna `undo_stop` → dezelfde teams lopen weer; gemeten tijd = vóór de stop + tussentijd (zoals bestaande "Hervat na Stop").
- [x] Test: na `stop` handmatig team A hervatten en opnieuw stoppen → `undo_stop` raakt team A niet.
- [x] Test: `undo_stop` zonder eerdere `stop` → 409 "Niets om ongedaan te maken".
- [x] UI: rij Start alle / Pauzeer alle / Hervat alle / **Stop alle**; Stop alle toont een bevestigingsdialoog ("Alle lopende en gepauzeerde teams finishen? Je kunt dit daarna ongedaan maken.") en voert niets uit bij Annuleren.
- [x] UI: na Stop alle verschijnt een knop "Stop alle ongedaan maken" (zichtbaar tot de volgende klokactie of herladen-met-niets-om-te-herstellen).
- [x] UI: na elke alle-actie een toast/melding die zegt op welke teams het is toegepast en welke zijn overgeslagen (bijv. "Gestart: Rood, Geel · al bezig: Blauw").
- [x] Browsercontrole op 375 px: de vier knoppen passen netjes (geen overloop).

### Taak 4: Geluidsknop aan/uit

**Files:** Modify: `public/js/leiding/panel.js`; Test: `test/ui.ids.test.js` (id's blijven)

**Definition of Done:**
- [x] Klik wisselt tussen aan (icoon geluid, "aan", `aria-pressed="true"`, testpiep) en uit (icoon geluiduit, "uit", `aria-pressed="false"`, geen piep bij nieuwe meldingen).
- [x] Voorkeur blijft na herladen bewaard (localStorage); staat hij aan na herladen, dan activeert de eerste tik ergens op de pagina het geluid (browser-eis) en toont de knop dat zolang met een aandachtsmarkering.
- [x] Browsercontrole: aan → uit → aan werkt; melding via simulator piept alleen in stand "aan".

### Taak 5: "Deel mijn locatie" blijft kloppen na herladen

**Files:** Modify: `public/js/leiding/main.js`, `public/leiding.html`

**Gedrag:** de schakelaar is de enige bron: toestand opslaan in localStorage; na herladen bij "aan" automatisch opnieuw `startSending`
(locatietoestemming is al gegeven) en de schakelaar aan tonen. Zonder actieve zender is de schakelaar uit en verschijnt de eigen stip
op de kaart als "verouderd" zodra er geen nieuwe positie komt.

**Definition of Done:**
- [x] Eerst reproduceren en vastleggen in DECISIONS wat er na herladen echt gebeurde (zender actief of alleen de oude stip zichtbaar).
- [x] Aanzetten → herladen → schakelaar staat aan en nieuwe fixes komen binnen (controle via `/api/hikes/:id/live` → leiding lastFix ts loopt op).
- [x] Uitzetten → herladen → schakelaar uit en er komen geen nieuwe fixes meer binnen (30 s controleren).
- [x] Locatietoestemming ingetrokken → schakelaar gaat uit met melding "Locatietoegang geweigerd".

### Taak 6: Legenda (en leidingmenu) sluiten bij klik erbuiten of Escape

**Files:** Create: `public/js/shared/closeOnOutside.js`; Modify: `public/js/leiding/map.js`, `public/js/leiding/main.js`, `public/js/hike.js` (als daar dezelfde legenda zit)

**Interfaces:** `closeOnOutside(detailsEl)` — sluit een open `<details>` bij een klik/tik buiten het element (ook op de Leaflet-kaart) en bij Escape.

**Definition of Done:**
- [x] Legenda open → tik op de kaart → legenda dicht; tik binnen de legenda → blijft open; Escape → dicht (live kaart én hike-detail). _(hike-detail heeft geen `<details>`-legenda op de kaart, alleen de statische `#cp-legend`; niets te sluiten.)_
- [x] Zelfde gedrag voor het `<details>`-menu op het leidingscherm (open punt uit HANDOVER).
- [x] Klik op de kaart die de legenda sluit plaatst in beheer géén checkpoint (beheer gebruikt de legenda niet, controleren dat er niets verandert). _(beheer.js maakt eigen kaart zonder legenda en importeert closeOnOutside niet; ongewijzigd.)_

### Taak 7: Datumveld past in de kaart

**Files:** Modify: `docs/design-system/components/bundle.css` of `public/css/beheer.css` (waar `.ht-invoer[type=date]` hoort), daarna export-app als het design-system geraakt wordt

**Definition of Done:**
- [x] `input[type=date]` krijgt `min-width: 0`, volle breedte, en geen eigen minimale breedte (iOS Safari: `-webkit-appearance: none` + tekst links).
- [x] Browsercontrole op 375 px en 320 px: beide datumvelden in beheer ("Nieuwe hike" en "Hike-gegevens") vallen binnen hun kaart; `scrollWidth <= clientWidth` van de kaart (via JS gemeten).
- [x] `test/design.parity.test.js` groen.

### Taak 8: Naam + telefoonnummer bij inloggen (patrouille en leiding)

**Files:**
- Modify: `server/db/index.js` (`migrate`: tabel `contacts`), `server/db/repo.js`, `server/routes/auth.js`, `server/auth.js`, `public/index.html`, `public/js/login.js`, `public/js/patrol.js`, `public/js/leiding/main.js`
- Create: `server/logic/phone.js`
- Test: `test/auth.test.js`, `test/phone.test.js`, `test/repo.test.js`

**Interfaces:**
- Produces: tabel `contacts (id, hike_id NULL, team_id NULL, leiding_name NULL, person_name TEXT NOT NULL, phone TEXT NOT NULL, updated_at INTEGER NOT NULL)`;
  `normalizePhone(str) → '+31612345678' | null` (NL 06/+316/0031, en internationaal 8–15 cijfers);
  `POST /api/auth/team { code, name, phone }`, `POST /api/auth/leiding { code, name, phone }`, `POST /api/auth/contact { name, phone }` (bestaand token aanvullen);
  `GET /api/auth/me` geeft `contact: { name, phone } | null`;
  `repo.contactsForTeam(teamId) → [{ name, phone, updatedAt }]` (nieuwste eerst), `repo.contactForLeiding(name) → { name, phone } | null`.

**Gedrag:** het loginformulier van de patrouille krijgt velden "Jouw naam" en "Telefoonnummer" (onthouden op het toestel). QR-link
(`/?code=`) vult de code in en logt alleen direct in als naam + telefoon op dit toestel al bekend zijn; anders focus op naam.
Een al ingelogd toestel zonder contactgegevens krijgt op het patrouille- c.q. leidingscherm een kort formulier, géén uitlog.

**Definition of Done:**
- [x] Tests `normalizePhone`: `06 12345678`, `+31 6 1234 5678`, `0031612345678` → `+31612345678`; `123` en `abc` → null.
- [x] Tests auth: inloggen zonder geldig telefoonnummer → 400 "Vul een geldig telefoonnummer in"; met → contact opgeslagen; tweede persoon op dezelfde teamcode → beide contacten, nieuwste eerst.
- [x] Test: oud teamtoken zonder contact blijft geldig voor `/api/locations`; `POST /api/auth/contact` vult aan.
- [x] Test: contactgegevens komen niet voor in `export.csv`, `track.gpx` of een socket-event naar `team:<id>`.
- [x] Browsercontrole: patrouille- en leidinglogin op 375 px; QR-link op een "vers" toestel vraagt naam + telefoon; op een toestel dat ze kent logt hij direct in.

### Taak 9: Naamlabel aanklikbaar → naam, telefoonnummer en belknop (teams en leiding)

**Files:** Modify: `server/routes/hikes.js` (`/live`), `server/services/tracking.js` (leiding-locatie-event), `public/js/leiding/map.js`, `public/js/leiding/main.js`, `public/css/leiding.css`; Test: `test/hikes.api.test.js`

**Interfaces:**
- Consumes: `repo.contactsForTeam`, `repo.contactForLeiding` (Taak 8).
- Produces: `/live` → `teams[i].contacts: [{ name, phone }]`, `leiding[i].phone`; socket `location` (kind leiding) bevat `phone`; socket `contact` `{ kind, teamId|name, contacts }` bij nieuwe login.
  `map.js`: `openPersonPopup(kind, id)` — gedeelde pop-up die Taak 10 uitbreidt.

**Definition of Done:**
- [x] Test: `/live` levert contacts per team en phone per leiding; zonder contact `[]`/`null`.
- [x] Tik op het naamlabel of de stip van een team → pop-up met teamnaam, per contact naam + nummer + knop "Bel" (`<a href="tel:+31…">`), en "laatste update x s geleden".
- [x] Zelfde voor leiding-stippen (naam, nummer, Bel); geen nummer bekend → tekst "Geen telefoonnummer bekend".
- [x] Pop-up sluiten: tik op de kaart, op een ander label/stip (opent dat label), buiten de kaart (paneel, kop, filterchips) of Escape → pop-up dicht.
      Tik ín de pop-up (ook op Bel of tekst selecteren) → blijft open. Er is ook een zichtbare sluitknop (×, ≥ 48 px tikvlak).
- [x] Belknop ≥ 48 px, werkt met toetsenbord; browsercontrole op 375 px.

### Taak 10: Teamkleur kiezen → kaart springt naar het team + navigeerknop

**Files:** Modify: `public/js/leiding/main.js` (`renderFilters`), `public/js/leiding/map.js`

**Interfaces:** `map.focusTeam(teamId)` → vliegt naar `lastFix` (zoom ≥ 17) en opent de pop-up van Taak 9, uitgebreid met knop
"Route hierheen" → `https://www.google.com/maps/dir/?api=1&destination=<lat>,<lon>` (opent Google Maps-app of -site; vervoerswijze kiest de gebruiker daar). Coördinaten van het moment van klikken.

**Definition of Done:**
- [x] Kleurchip aantikken (actieve hike) → kaart centreert op de live stip van dat team en de pop-up gaat open; "Alle" → terug naar overzicht van de route.
- [x] Team zonder locatie → melding "Nog geen locatie van <team>", kaart blijft staan.
- [x] "Route hierheen"-link bevat de actuele coördinaten (≤ 6 decimalen) en opent in een nieuw tabblad/app (`target="_blank" rel="noopener"`).
- [x] Op een smal scherm schakelt het chip-aantikken ook naar de kaartweergave als de Teams-tab open stond.
- [x] Beslissing over Google Maps-link in DECISIONS (alternatief: Apple Kaarten op iOS).

#### Taak 10 — variant B: route in de live kaart zelf (✅ gekozen door gebruiker op 2026-12-04, naast de Google Maps-knop)

**Extra files:** Create: `server/services/walkGraph.js` (wegennet per hike), `server/geo/shortestPath.js` (Dijkstra/A* op de graaf), `server/routes/navigate.js`;
Modify: `server/db/index.js` (`migrate`: tabel `hike_graph (hike_id PRIMARY KEY, json TEXT NOT NULL, bbox_json TEXT NOT NULL, fetched_at INTEGER NOT NULL)`), `server/services/hikeService.js` (graaf ophalen bij activeren), `public/js/leiding/map.js`, `public/js/leiding/main.js`.
Test: `test/shortestPath.test.js`, `test/navigate.api.test.js` (op `test/fixtures/demo-overpass.json`).

**Interfaces:**
- `walkGraph.ensure(hikeId) → Promise<graph | null>`: bij activeren (en anders bij eerste gebruik) het loop- en fietsbare OSM-wegennet ophalen via de bestaande Overpass-koppeling
  (`buildOverpassQuery(routeBbox(route, 1500))`, `buildGraph`), opslaan in `hike_graph`; bij een Overpass-fout opnieuw proberen met backoff en `null` tot het lukt.
  Wegen met `access`/`foot` = private/no doen niet mee; eenrichtingsverkeer telt niet (lopen/fietsen).
- `shortestPath(graph, from, to) → { path: [[lat, lon], …], distanceM } | null` — beide punten eerst op het dichtstbijzijnde wegsegment geprojecteerd (≤ 150 m), anders `null`.
- `GET /api/hikes/:id/navigate?from=<lat>,<lon>&teamId=<id>` (rol leiding) → `{ path, distanceM, walkMin, bikeMin, teamFixTs }` of 422 `{ error: 'Buiten het kaartgebied — gebruik Google Maps' }`.
- `map.showNavigation({ path, distanceM, walkMin, bikeMin })` / `map.clearNavigation()`.

**Gedrag:** in de team-pop-up naast "Route hierheen (Google Maps)" een knop "Route op deze kaart". De eigen positie van de leiding komt
uit "Deel mijn locatie" of, als dat uit staat, één keer uit `getCurrentPosition` (alleen naar de eigen server). De kaart tekent de
route als gestippelde lijn van leiding naar team, met afstand en geschatte looptijd (5 km/u) en fietstijd (15 km/u). Zolang de
navigatie aan staat wordt de route elke 15 s herberekend (team en leiding bewegen); knop "Stop navigatie" wist hem. Geen gesproken
of afslag-voor-afslag-aanwijzingen. Buiten het kaartgebied (route + 1,5 km) of zonder wegennet → melding en de Google Maps-knop.

**Extra Definition of Done (variant B):**
- [x] Test `shortestPath` op de demograaf Abcoude: pad tussen twee bekende knopen = verwachte lengte ±1 %; geen pad over een privéweg; punt > 150 m van een weg → `null`.
- [x] Test navigate-API: met teamlocatie → pad + afstand; patrouilletoken → 403; startpunt buiten het gebied → 422 met de melding; geen graaf → 503 "Kaartgegevens nog niet beschikbaar".
- [x] Graaf staat na activeren in `hike_graph` en overleeft een serverherstart (geen nieuwe Overpass-aanvraag nodig).
- [x] Rekentijd per navigatie-aanvraag < 200 ms op de graaf van de Speeltuin-hike (gemeten en vastgelegd). — gemeten 2026-12-04: graaf 8261 knopen / 8996 segmenten (324 kB JSON), 100 willekeurige aanvragen mediaan 1 ms, p95 4,2 ms, max 7 ms (zie DECISIONS).
- [x] Browsercontrole met simulator: route verschijnt, volgt paden (niet hemelsbreed), wordt bijgewerkt als het team verder loopt, en verdwijnt met "Stop navigatie".
- [x] Taak 16 gebruikt deze `walkGraph` in plaats van een eigen ophaalroutine.

### Taak 11: Live kaart voor patrouilles (alleen eigen locatie en eigen spoor)

**Files:**
- Modify: `server/routes/locations.js` (`GET /api/patrol/track`), `public/patrol.html`, `public/js/patrol.js`, `public/sw.js` (Leaflet in SHELL, cacheversie omhoog), `public/css/app.css`
- Create: `public/js/patrol/map.js`
- Test: `test/tracking.test.js` of nieuw `test/patrol.api.test.js`

**Interfaces:**
- Produces: `GET /api/patrol/track` (rol team, actief team) → `{ fixes: [[lat, lon, ts], …] }` met uitsluitend fixes van het eigen team (nauwkeurig, ≤ `maxAccuracyM`), oudste eerst.
  `createPatrolMap(container) → { setTrack(fixes), addFix(fix), addTechniqueMarker(m) }` (Taak 12 gebruikt `addTechniqueMarker`).

**Gedrag:** het patrouillescherm krijgt een tab/knop "Kaart" naast de bestaande status. De kaart toont de eigen positie (stip met
nauwkeurigheidscirkel) en het volledige eigen gelopen spoor; géén geplande route, géén checkpoints, géén andere teams. Nieuwe fixes
uit de eigen zender worden direct toegevoegd. Tracking en scherm-aan blijven werken terwijl de kaart open is.

**Definition of Done:**
- [x] Test: `/api/patrol/track` met token van team A bevat geen enkele fix van team B; met leidingtoken → 403; na afronden hike → 403.
- [x] Test: socket van een team ontvangt geen `location`/`progress`-events (bestaande room-indeling blijft).
- [x] Browsercontrole met simulator (2 teams): patrouillescherm van Rood toont alleen het rode spoor en de eigen stip; geen route of checkpoints.
- [x] Tracking-status loopt door met de kaart open (fixes blijven binnenkomen, "Nog te versturen" leeg).
- [x] Offline geladen patrouillescherm (zonder kaarttegels) geeft geen JS-fout; status en klok blijven werken.
- [x] `public/sw.js` cacheversie verhoogd; leaflet.js/css in SHELL.

### Taak 12: Routetechniek afgerond → permanent checkpoint voor het team

**Files:**
- Create: `server/logic/technique.js`
- Modify: `server/db/index.js` (`migrate`: `checkpoints.technique_label TEXT NULL`), `server/db/repo.js`, `server/routes/checkpoints.js`, `server/services/checkpointService.js`, `server/services/tracking.js`, `server/realtime.js`, `server/routes/locations.js`, `public/js/beheer.js`, `public/beheer.html`, `public/js/patrol.js`, `public/js/patrol/map.js`
- Test: `test/technique.test.js`, `test/checkpoints.api.test.js`

**Interfaces:**
- Produces: checkpointveld `techniqueLabel: string | null` (bv. "Kompasroute"); gezet = dit is het laatste kruispunt van die techniek (niet toegestaan op het eerste checkpoint);
  hike-instelling `techniqueMarkers: boolean` (standaard false, "Toon afgeronde routetechniek aan patrouilles");
  `techniqueCompletions({ hits, overrides, checkpoints, window = 3, minHits = 2 }) → [{ seq, label, at }]`;
  `GET /api/patrol/status` krijgt `techniques: [{ seq, label, lat, lon, at }]` (leeg als de instelling uit staat);
  socket-event `technique` naar `team:<id>`.

**Regel (doel: nooit per ongeluk; tempo en tijd doen er niet toe):** voor een checkpoint E met `techniqueLabel` krijgt het team de
markering als het een automatische hit op E heeft én vlak vóór E aantoonbaar op de goede lijn zat:
- van de `window` (3) kruispunten direct vóór E (E−3, E−2, E−1, binnen dezelfde techniek) zijn er minstens `minHits` (2) automatisch gehaald,
  in oplopende volgorde (eentje overslaan mag dus);
- de laatste hit vóór E (in tijdsvolgorde) is één van die kruispunten — er zit geen hit op een ander deel van de route tussen;
- géén tijdslimiet tussen de hits. Is de techniek korter dan `window` kruispunten, dan moeten alle kruispunten ervan vóór E gehaald zijn.

Onwetend rondlopen of van buiten de route bij E binnenkomen levert dus niets op. Een handmatige 'hit'-override door leiding op E telt
wel (bewuste keuze van leiding). Eenmaal behaald blijft de markering staan.

**Definition of Done:**
- [x] Tests: E−3, E−2, E−1, E in volgorde → markering; E−2, E−1, E met 40 min tussen de hits → markering (geen tijdslimiet);
      E−3, E−1, E (E−2 overgeslagen) → markering; alleen E (van buiten de route binnen) → geen; alleen E−1 dan E → geen (1 van 3);
      E−3, E−2, dan hit op een ver checkpoint, dan E → geen; techniek van 2 kruispunten: beide gehaald dan E → wel, één → geen;
      override 'hit' op E → wel; instelling uit → `techniques: []`.
- [x] Test: `techniqueLabel` op het eerste checkpoint → 400.
- [x] Beheer-checkpointeditor: per checkpoint "Einde routetechniek" + naamveld; zichtbaar als label op de beheerkaart; hike-instelling aan/uit.
- [x] Patrouillekaart (Taak 11) toont behaalde markeringen permanent als checkpoint met de naam ("Kompasroute afgerond"), ook na herladen; bij het behalen één keer een banner.
- [x] Browsercontrole met simulator: route netjes gelopen → markering verschijnt; met `--skip` rond E−1 → verschijnt niet.

### Taak 13: Archief-tijdlijn kleurt checkpoints mee

**Files:** Modify: `server/services/export.js` of `server/routes/export.js` (`/results`), `public/js/hike.js`; Test: `test/export.test.js`

**Interfaces:** `/api/hikes/:id/results` → `teams[i].statusTimeline: [{ at, statuses }]` (één entry per hit/override-moment, oplopend),
berekend met `computeProgress` + `applyOverrides` op hits/overrides met `at ≤ moment`.

**Definition of Done:**
- [x] Test: team met hits om t1 < t2 < t3 → timeline met 3 entries; laatste entry gelijk aan `teams[i].statuses`.
- [x] Test: override gezet ná de laatste fix → zit in de laatste entry.
- [x] hike.html: schuifbalk naar het begin → alle checkpoints "Nog niet"; halverwege → alleen de tot dan gehaalde; einde → exact de eindstand (inclusief late overrides). Afspelen kleurt live mee.
- [x] Ook in filtermodus (één team) en met de legenda. (hike.html heeft geen teamfilter; de markers tonen alle teams per moment, de legenda is een vaste statussleutel — zie DECISIONS)

### Taak 14: Gelopen afstand (live en archief)

**Files:**
- Create: `server/logic/distance.js`
- Modify: `server/routes/hikes.js` (`/live`), `server/services/tracking.js` (afstand in `progress`/nieuw `distance`-event, gedrosseld), `server/services/export.js` (`/results`, CSV-kolom), `public/js/leiding/panel.js`, `public/js/hike.js`, `public/js/shared/format.js`
- Test: `test/distance.test.js`, `test/format.parity.test.js`

**Interfaces:**
- Produces: `walkedDistanceM(fixes, { maxAccuracyM, fromTs, toTs }) → number` (meters, geheel getal);
  `formatDistance(m) → string` in `public/js/shared/format.js`: eerst afronden op hele meters; < 1000 → `'850 m'`;
  ≥ 1000 → km met precies 2 decimalen en een komma (`Math.round(m / 10) / 100`) → `'3,41 km'`. CSV krijgt kolom `afstand_m` (hele meters).
  Teams in `/live` en `/results` krijgen `distanceM`.

**Rekenregel:** alleen fixes met accuracy ≤ min(`maxAccuracyM`, 25 m) binnen [klokstart, klokstop] (geen klokstart: alle fixes);
een stap telt pas als de positie ≥ max(5 m, gemiddelde accuracy van beide fixes) van het laatst getelde punt ligt; stappen met
snelheid > 6 m/s worden overgeslagen (GPS-sprong). Wordt in Taak 16 vervangen door de wegvolgende afstand als die er is.

**Definition of Done:**
- [x] Tests: rechte lijn 1000 m met ruis σ 3 m → 970–1030 m; 10 min stilstaan met ruis σ 5 m → < 20 m; één sprong van 300 m in 3 s → telt niet; fixes vóór klokstart tellen niet.
- [x] Tests `formatDistance`: 0 → "0 m"; 999,4 → "999 m"; 999,6 → "1,00 km"; 1000 → "1,00 km"; 3413 → "3,41 km"; 12345 → "12,35 km".
- [x] Leiding-teamkaart toont de afstand met `formatDistance` (bv. "850 m gelopen" / "3,41 km gelopen"), ververst minstens elke 30 s tijdens de hike.
- [x] Archief (hike.html) toont per team de afstand met `formatDistance` (geen aparte exacte-metersaanduiding); CSV-export heeft kolom `afstand_m`.
- [x] Lokale replay hike 2: afstanden per team in de commitbeschrijving, naast routelengte 4166 m en de ruwe som (Blauw 3413, Groen 3251, Rood 4703 m).

### Taak 15: Onderzoek — spoor over echte wegen/paden (map matching)

**Files:** Create: `scripts/spike-mapmatch.js` (wegwerp-prototype, geen productiecode), verslag in `docs/DECISIONS.md`

**Aanpak (voorkeur):** eigen HMM-map-matcher zonder nieuwe dependencies: het loopbare OSM-wegennet rond de route via de bestaande
Overpass-koppeling (`server/geo/osm.js`, bbox + 500 m), kandidaten per fix op wegsegmenten binnen 30 m, Viterbi met
afstand-tot-weg als emissie en |routeafstand − hemelsbreed| als overgang, kortste pad (Dijkstra) tussen opeenvolgende gematchte punten;
bij een GPS-gat of -sprong = kortste pad tussen de twee punten.
**Alternatieven om mee te wegen in het verslag:** publieke OSRM/Valhalla (locaties van minderjarigen naar een derde partij, gebruikslimieten)
en een zelf-gehoste OSRM/Valhalla-container (extra opslag/RAM voor een NL-extract, extra onderhoud).

**Definition of Done:**
- [x] Prototype draait op de lokale kopie van hike 2 voor 3 teams; per team: ruwe afstand, gefilterde afstand (Taak 14), gematchte afstand, rekentijd.
- [x] Visuele controle: gematcht spoor als laag over de luchtfoto in de ingebouwde browser (screenshot per team in het verslag, niet in git).
- [x] Go-criteria: (a) gematchte afstand van het team dat de route het volledigst liep binnen ±10 % van 4166 m; (b) ≤ 2 s rekentijd per 1500 fixes;
      (c) op ≥ 95 % van het spoor geen omweg via een verkeerde straat > 50 m.
- [x] Verslag (go/no-go + gekozen aanpak + alternatieven) in `docs/DECISIONS.md` en kort in de chat. Bij **no-go**: Taak 16 overslaan, gefilterde afstand blijft.

### Taak 16: Wegvolgend spoor en afstand (alleen bij go uit Taak 15)

**Files:**
- Create: `server/geo/mapmatch.js`; hergebruik `server/services/walkGraph.js` + `hike_graph` uit Taak 10 variant B
- Modify: `server/routes/export.js` (`/tracks?matched=1`), `server/routes/hikes.js`, `public/js/hike.js`, `public/js/leiding/panel.js`
- Test: `test/mapmatch.test.js` (op `test/fixtures/demo-overpass.json`, demoroute Abcoude)

**Interfaces:** `matchTrack(graph, fixes) → { path: [[lat, lon], …], distanceM }`; `distanceM` van teams = gematcht als het wegennet beschikbaar is, anders Taak 14-waarde met kenmerk `distanceSource: 'gps' | 'weg'`.

**Definition of Done:**
- [x] Test: demoroute Abcoude met ruis σ 5 m → gematchte afstand binnen ±3 % van de routelengte; spoor met een gat van 2 min → kortste pad over het netwerk, geen rechte lijn door bebouwing.
- [x] Test: geen wegennet beschikbaar (Overpass faalt) → valt terug op Taak 14 zonder fout.
- [x] Archief: kaart tekent standaard het spoor over de weg, met schakelaar "GPS-punten"; afstand toont "over de weg".
- [x] Live: afstand op de teamkaart is de gematchte afstand (ververst ≤ 30 s); het live spoor mag ruw blijven (beslissing in DECISIONS).
- [x] Lokale replay hike 2: gematchte afstanden per team in de commitbeschrijving. — Blauw 2205, Rood 4569, Groen 2707 m (gefilterd GPS 2311 / 4171 / 2518).

### Taak 17: Eindvalidatie, uitrol en overdracht

**Definition of Done:**
- [x] `npm test` volledig groen (aantal tests in de commit).
- [x] Simulator `--scenario grondig` op de demoroute zonder fouten; plus browsercontrole van alle E-eisen op 375 px (leiding, patrouille, beheer, archief).
- [x] Lokale replay van hike 2 na alle taken: klokstarts, meldingen, afstanden — resultaat in `docs/VALIDATION.md`.
- [ ] Eindreview (reviewer-subagent, opus/high) over alle taken; bevindingen opgelost of als bekend punt vastgelegd.
- [ ] Docker-image herbouwd, `docker compose up -d`, `/api/health` via de Funnel → `{"ok":true}`; productiedatabase gemigreerd zonder dataverlies (aantallen vóór/na gelijk).
- [ ] `docs/HANDOVER.md` bijgewerkt (status per taak, wat de gebruiker op echte telefoons moet testen: bellen, navigeren, patrouillekaart, geluid).
