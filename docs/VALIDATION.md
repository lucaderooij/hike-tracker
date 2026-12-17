# Validatierapport Hike Tracker (Task 25)

Datum: 2026-12-02, code op commit `72d306a`.

**Wat is gevalideerd:** elke eis uit het ontwerp (`docs/superpowers/specs/2026-12-02-hike-tracker-design.md`, §4–§8).

**Hoe:**
- `npm test`: **250 tests, 250 geslaagd, 0 mislukt** (~5,8 s, `node --test`).
- **Generale repetitie** op een lokale server (`PORT=3001`, `OVERPASS_FILE` met vaste Abcoude-data). Hike "Demo Abcoude UI"
  is volledig via Beheer in de ingebouwde browser opgezet: `demo-route.gpx` geüpload, 105 checkpoints berekend, 4 teams
  met QR, `alertMinutes: 1`, geactiveerd. Daarna `scripts/simulate.js --scenario grondig --speed 20` tegen de 4 codes,
  met leidingscherm (localhost) en patrouillescherm blauw (127.0.0.1, eigen opslag) naast elkaar. Afgerond, daarna
  geschiedenis en exports (CSV, GPX) gecontroleerd.
- **Luchtfoto-controle** (PDOK-laag) van de berekende kruispunten.
- **Docker alleen voor opzetten**: image gebouwd vanaf een schone tree, container `healthy` op 127.0.0.1:3000,
  `https://homebound.duiker-fahrenheit.ts.net/api/health` → `{"ok":true}`, security-headers gecontroleerd.
  **De functionele validatie is niet in Docker gedaan.**
- Test op echte telefoons valt buiten deze validatie: zie "Acties voor de gebruiker".

Legenda: ✅ = aangetoond, ⚠️ = werkt met kanttekening, ❌ = niet gehaald.
Testnamen verwijzen naar `test/<bestand>.test.js`; "Browser" = generale repetitie in de ingebouwde browser.

## §4 Patrouille (PWA, telefoon)

| Eis | Hoe gevalideerd | Resultaat |
|---|---|---|
| Aanmelden met teamcode; sessie blijft bewaard | `auth`: "team login: unknown 401, concept 200 (aanmelden, wachten), active 200 + cookie, me works"; Browser: inloggen, herladen blijft ingelogd | ✅ |
| QR-code vult de code in | Browser: QR-titel-URL `/?code=…` logt in; Beheer toont QR (`hikes.api`: "teams: … new code, qr") | ⚠️ Scannen met echte camera niet getest (actie gebruiker) |
| Locatietoestemming + Wake Lock + instructie "scherm open laten" | Browser: wake-lock-hint en instructie zichtbaar | ⚠️ Echte toestemming/wake lock alleen op telefoon te testen |
| Teamnaam, status tracking actief/gepauzeerd | Browser: patrouillescherm blauw tijdens repetitie | ✅ |
| Tijdstip laatste verzonden locatie + "x s geleden" | Browser; `format.parity`: "formatAgo" | ✅ |
| Nauwkeurigheid met kleur (groen ≤10, oranje ≤25, rood) | Browser: kleurwissel bij gesimuleerde slechte GPS (blauw) | ✅ |
| Verbindingsstatus + aantal niet-verzonden punten | Browser: offline buffer 3 → 0 na herstel | ✅ |
| Waarschuwing achtergrond / wake lock weggevallen | Browser: scherm-uit-waarschuwing getoond | ✅ |
| Geen kaart, geen checkpoints, geen voortgang | Browser: patrouillescherm; `timing.api`: "totals (correcties) alleen naar leiding-socket" | ✅ |
| `watchPosition` high accuracy, ~3 s, buffer met oorspronkelijke tijdstempel | Browser (offline buffer); `tracking`: "buffered fixes in reverse order give same result", "invalid fixes dropped, ts clamped" | ✅ |

## §4 Leiding

| Eis | Hoe gevalideerd | Resultaat |
|---|---|---|
| Aanmelden met leidingcode + naam | `auth`: "leiding login: wrong code 401, missing name 400, ok 200" | ✅ |
| Leiding deelt eigen locatie (grijze stip) | `tracking`: "leiding fix is stored with leiding_name and not used for hits"; Browser | ✅ |
| Kaart Leaflet/OSM + PDOK-luchtfoto | Browser: laagwisselaar, luchtfoto-controle | ✅ |
| GPX-route als lijn | Browser | ✅ |
| Patrouilles als stip in teamkleur + spoor ~15 min | Browser: live stippen en sporen tijdens simulator | ✅ |
| Checkpoints genummerd; 4 kwadranten per teamstatus | Browser: kwadrant-iconen (gehaald/overgeslagen/afgekeurd zichtbaar) | ✅ |
| Filter per team | Browser | ✅ |
| Zijpaneel per team (laatste update, nauwkeurigheid, tellers, laatst gehaald) | Browser: tellers liepen live mee | ✅ |
| Meldingen: toast + geluid + lijst, herhaling, wegklikbaar | Browser: "⚠ Blauwe Reigers: 1 min geen checkpoint" toast + lijst + "Geluid aan"; "Gezien" in tab A verwijdert in tab B; `alertLoop`: "POST /api/alerts/:id/dismiss" | ✅ |
| Alleen tijdens actieve hike en voor gestarte, niet-gefinishte teams | `alerts`: "status finished -> nooit", "not_started -> nooit"; `alertLoop`: "geen actieve hike -> niets" | ✅ |
| Handmatig corrigeren (gehaald/goedgekeurd/afgekeurd) | `timing.api`: "overrides: set hit visible in /live…"; `progress`: "applyOverrides wins"; Browser: override via popup | ✅ |

## §4 Beheer

| Eis | Hoe gevalideerd | Resultaat |
|---|---|---|
| Teams aanmaken (max 4, vaste kleuren), codes + QR | `hikes.api`: "teams: max 4, unique color, validation, edits, new code, qr"; `repo`: "second team with same color…"; Browser: 4 teams met QR | ✅ |
| GPX uploaden → kruispunten berekenen | `checkpoints.api`: "full flow upload -> compute…", "invalid gpx -> 400, too large -> 413"; Browser: 105 checkpoints | ✅ |
| Editor: toevoegen (snap naar OSM-knoop), verwijderen, verplaatsen | `checkpoints.api`: "full flow … add/patch/delete with renumbering"; Browser: toevoegen/slepen/verwijderen hernummert | ✅ |
| Instellingen: straal 15 m (5–50), melding 5 min, vooruitkijk 8 | `repo`: "DEFAULT_SETTINGS values"; `hikes.api`: "settings validation and patch merge"; Browser: "Instellingen opgeslagen" | ✅ |
| Hike activeren / afronden | `hikes.api`: "lifecycle …"; Browser | ✅ |
| Nauwkeurigheid per team (mediaan/p90) | `hikes.api`: "accuracy: median/p90 per team from fixes…" | ✅ |

## §4b Hikes en geschiedenis

| Eis | Hoe gevalideerd | Resultaat |
|---|---|---|
| Alles hangt aan een hike (cascade) | `repo`: "deleting a hike cascades to teams and checkpoints" | ✅ |
| Levenscyclus concept → actief → afgerond | `hikes.api`: "lifecycle concept -> active -> finished -> active -> finished…" | ✅ |
| Kopie van eerdere hike (nieuwe codes) | `hikes.api`: "copyFrom copies route, checkpoints, settings, teams with new codes" | ✅ |
| Maar één hike tegelijk actief | `hikes.api`: "…second activation 409", "reopen blocked when another hike is active"; `repo`: "R10: at most one active hike" | ✅ |
| Alleen actieve hike accepteert locaties; teamcode aanmelden mag ook bij concept (wachtscherm), niet bij afgerond | `auth`: "concept 200 (aanmelden, wachten)"; `teams.claim`: "aanmelden op concept: locatie posten 403 (wachten), na activeren 200"; `tracking`: "team of non-active hike -> 403" | ✅ |
| Afronden: klokken stoppen, codes ongeldig, alleen-lezen | `hikes.api`: lifecycle + "team create/delete only in concept; edits blocked when finished"; Browser: patrouille "Gefinisht — eindtijd 0:05:47", detail read-only | ✅ |
| Heropenen en opnieuw afronden | `hikes.api`: lifecycle; Browser | ✅ |
| Geschiedenislijst: naam, datum, status, teams, snelste | Browser: "Snelste: Gele Gieren (0:02:14)" | ⚠️ Hikes zonder datum komen onderaan |
| Detail: kaart, sporen, tijdschuif | Browser: schuif verplaatst stippen, ▶ speelt af; `export`: "tracks decimated" | ✅ |
| Checkpoint-resultaat per team | Browser: grid per team; `export`: "results: rank by totalMs, counts…" | ✅ |
| Tijden + klassement met correcties en redenen | Browser: correctie "bonus opdracht" in klassement | ✅ |
| Log meldingen en handmatige acties | Browser: "Meldingen en acties"; `tracking`: "auto clock actions logged per event with detail" | ✅ |
| Export CSV + GPX per team | `export`: "buildCsv: BOM, header, ; separator, CRLF, escaping", "track.gpx"; Browser: CSV met BOM/`;`/CRLF, GPX 1580 trkpt | ✅ |

## §5 Kruispunten bepalen

| Eis | Hoe gevalideerd | Resultaat |
|---|---|---|
| Checkpoint exact op OSM-knoop | `junctions`: "rechtdoor_T: 1 checkpoint exact op de node"; `junctions.demo`: "elk osm-node-checkpoint ligt exact op een knoop" | ✅ |
| 1. Overpass: highway-wegen in bbox + 100 m | `osm`: "query has bbox S,W,N,E…", "routeBbox buffers", "fetchOverpass posts data…" | ✅ |
| 2. Filter access/foot/service/highway/area/indoor | `osm`: classifyWay-reeks; `junctions`: "oprit", "prive_pad"; `junctions.demo`: S2 | ⚠️ Toegangswegen naar parkeerplaatsen (gewone `highway=service`) tellen mee (cp 87–89) |
| 2. Wegen binnen privégebied | `osm`: "path in private area is uncountable…", "private multipolygon relation…" | ✅ |
| 3. Map matching (≤ ~12 m, richting) | `junctions`: "gps_afwijking", "parallel_pad", "snap_stoep_*"; `junctions.demo`: "alleen over bestaande OSM-wegen" | ✅ |
| 4. Kruispunt = ≥ 3 armen; dubbele passage = 2 checkpoints | `junctions`: "doodlopend", "snap_bocht60", "dubbele_passage", "snap_heen_terug"; `junctions.demo`: S5 | ⚠️ Apart gemapte fietspaden langs de weg geven twee checkpoints 6–9 m van de wegknoop (R13) |
| 5. Route buiten paden → checkpoint op snijpunt | `junctions`: "veld_kruising", "veld_bij_T" | ✅ |
| 5b. Rotonde = één checkpoint op het midden | `junctions`: "rotonde", "snap_rotonde_gesplitst"; `junctions.demo`: S3; luchtfoto: cp 78 op het midden | ⚠️ Rotonde omgeven door fietspaden: knoop-checkpoints i.p.v. één rotonde-checkpoint (R14) |
| 5c. Ongelijkvloers nooit kruispunt | `junctions`: "brug"; `junctions.demo`: S4 (A2-brug) | ✅ |
| 6. Samenvoegen < 5 m (instelbaar, 0 mag) | `junctions`: "samenvoegen: 3 m uit elkaar -> 1 (mergeM 5), 2 (mergeM 0)" | ✅ |
| 7. Editor + hernummeren op routeafstand | `checkpoints.api`: "full flow…", "passage-aware projection on an out-and-back loop"; Browser | ✅ |
| Overpass onbereikbaar → melding + handmatig plaatsen | `checkpoints.api`: "overpass error -> 502 with message"; handmatig toevoegen werkt zonder berekening | ✅ |
| Demoroute-scenario's S1–S9 | `junctions.demo` S1–S9 + luchtfoto-controle | ✅ |

## §6 Afstrepen, overslaan, 5-minutenmelding

| Eis | Hoe gevalideerd | Resultaat |
|---|---|---|
| Afstrepen op lijnstuk tussen fixes binnen straal | `progress`: "detectHits: segment passes within 8 m though endpoints 30 m away"; `tracking`: "straight route with 3 checkpoints -> 3 hits" | ✅ |
| Nauwkeurigheid > 50 m telt niet (wel op kaart) | `progress`: "detectHits: bad accuracy -> []"; `tracking`: "accuracy 80 on top of a checkpoint -> no hit" | ✅ |
| Alleen na laatst gehaalde, binnen vooruitkijkvenster, laagste nummer | `progress`: "outside lookahead not hit", "4 and 6 in range -> [4]", "going back does not count"; `tracking`: R15/R17-tests (lollipop, 60 m-sprong) | ⚠️ Bij GPS-ruis σ ≥ 8 m af en toe een verkeerd getimede/gemiste hit (R17) |
| Gat → overgeslagen (open) | `progress`: "first hit on seq 2 opens 0,1"; `tracking`: "R17: shortcut skipping 2 checkpoints…" | ✅ |
| 3 op rij → goedgekeurd | `progress`: "skip approved after 3 in a row", "skip stays open with only 2 in a row"; Browser: geel 14–16 goedgekeurd | ✅ |
| Nieuw gat vóór reeks van 3 → afgekeurd | `progress`: "new gap rejects open skips"; Browser: groen cp 15 afgekeurd | ✅ |
| Eind hike: open blijft open (leiding beslist) | `progress` (geen automatische afsluiting); handmatige override | ✅ |
| Vijf statussen | `progress`, `timing.api` overrides; Browser kwadranten | ✅ |
| Timer vanaf laatste hit / eerste locatie na start | `alerts`: "referentie = lastHitAt"; `alertLoop`: "hit op 6:00 reset referentie" | ✅ |
| > 5 min → melding aan alle leiding, herhaalt elke 5 min | `alerts`: "5:00 -> due n=1", "10:00 met al 1 verstuurd -> due n=2"; `alertLoop`: "5:00 een alert…"; Browser (1 min) | ✅ |
| Stopt na laatste checkpoint of als hike stopt | `alerts`: "finished-vlag…"; `alertLoop`: "geen actieve hike -> niets…", "R4…override" | ⚠️ Team dat nooit automatisch start krijgt geen meldingen (oranje vlag + checklist) |

## §6b Tijdmeting per patrouille

| Eis | Hoe gevalideerd | Resultaat |
|---|---|---|
| Statussen niet gestart → loopt ⇄ gepauzeerd → gefinisht | `clock`: "canApply: toegestane overgangen", "…verboden overgangen" | ✅ |
| Tijd = som loopt-intervallen | `clock`: "start → pause → resume: pauze telt niet", "stop vanuit paused…" | ✅ |
| Server = bron van waarheid, telefoon rekent lokaal door | `tracking`: "POST /api/locations … returns clock", "DoD: … team socket gets clock"; Browser: klok liep vloeiend | ✅ |
| Auto-start: in startcirkel en weer weg | `tracking`: "auto-start: in start circle then outside…", "auto-start not missed…", "no false auto-start…" | ✅ |
| Handmatig Start / Start alle teams | `timing.api`: "team clock: start/pause/resume/stop…", "hike clock: start-all skips started teams…" | ✅ |
| Melding "Jullie tijd is gestart!" (trilling) | Browser: banner gezien | ⚠️ Trilling alleen op telefoon te testen |
| Auto-finish in finishcirkel, ≥ 50 % route of ≥ 10 min | `tracking`: "round route: finish 1 min after start -> no stop; after >50% and back -> stop"; Browser: alle 4 klokken automatisch gefinisht | ✅ |
| Handmatige Stop | `timing.api`: "team clock…" | ✅ |
| Patrouille ziet "Gefinisht — eindtijd …" | Browser: "Gefinisht — eindtijd 0:05:47" | ✅ |
| Patrouillescherm: lopende tijd, "gepauzeerd", eindtijd; geen correcties | Browser: "Gepauzeerd"/"Loopt"; `timing.api`: "totals … niet naar team-socket" | ✅ |
| Tijdenoverzicht / klassement op eindtijd na correctie | `export`: "results: rank by totalMs…"; Browser: ranking 1 Gele Gieren 0:02:14 | ✅ |
| Start/Pauze/Hervat/Stop + Pauzeer/Hervat alle | `timing.api`: "hike clock: … pause-all/resume-all", "resume-all skips finished teams"; Browser | ✅ |
| Correcties ± met reden, meerdere, verwijderbaar, ook na afloop | `timing.api`: "corrections: validation, finished allowed, totalMs, delete"; `clock`: "totalWithCorrections"; Browser | ✅ |
| Stop herroepen met Hervat; gat telt mee | `clock`: "Hervat na Stop: stop teruggedraaid, gat telt mee", R8-tests; `timing.api`: "Hervat na handmatige Stop via API" | ✅ |
| Alle tijdacties gelogd (wie, wanneer) | `timing.api`: "…+ emit + log"; `tracking`: "auto clock actions logged…" | ✅ |
| Geen melding bij pauze/vóór start/na finish | `alerts`: "R9: tijdens pauze nooit due", "not_started -> nooit", "status finished -> nooit" | ✅ |

## §7 Techniek

| Eis | Hoe gevalideerd | Resultaat |
|---|---|---|
| Node 24, Express, Socket.IO, `node:sqlite`, één container | `package.json`; `app`: "GET /api/health"; Docker-image healthy | ✅ |
| Socket.IO live + herverbinden | `tracking`: "leiding socket connected while no hike active gets location after (re)activation"; Browser: twee tabs synchroon | ✅ |
| Vanilla JS, Leaflet, geen build-stap | Code-inspectie `public/` | ✅ |
| PWA-manifest + service worker + IndexedDB-buffer | Headless Edge: SW registreert (`ht-shell-v5`); Browser: offline buffer | ⚠️ SW niet te verifiëren in de ingebouwde browser op localhost |
| Teamcode 6 tekens, ondertekend token in cookie | `auth`: "generateTeamCode…", "signToken/verifyToken…", "tampered…"; `tracking`: "R11: team token rejected after new code" | ⚠️ Secure-cookie/Host via Funnel niet geverifieerd |
| Leidingcode/geheimen via `.env` | `app`: "loadConfig({}) throws when secrets missing" | ✅ |
| Opslag SQLite op Docker-volume | `docker-compose.yml` volume `hike-data`; container healthy | ✅ |
| Compose: service `hike-tracker`, 127.0.0.1:3000, `restart: unless-stopped` | `docker compose` status | ✅ |
| Publiek via Tailscale Funnel | `/api/health` via Funnel → `{"ok":true}`, headers nosniff/referrer-policy | ✅ |
| Unit-tests kruispunten + afstreep/overslaan/melding | `junctions`, `junctions.demo`, `progress`, `alerts`, `alertLoop`; 250/250 | ✅ |

## §8 Hosten op deze pc

| Eis | Hoe gevalideerd | Resultaat |
|---|---|---|
| Capaciteit 4 patrouilles + ~10 leiding | Simulator 4 teams × elke paar s, speed 20, zonder problemen | ✅ |
| Pc blijft aan; buffer na uitval | `DEPLOY.md` §6 + checklist §7; Browser: buffer 3 → 0; `alertLoop`: "sprong n 0 -> 2 (server down)…" | ⚠️ Slaapstand-instelling is actie voor de gebruiker |
| HTTPS zonder open poorten, geen Tailscale op telefoon | Funnel-URL bereikbaar via HTTPS | ✅ |
| Alleen met code iets mogelijk; codes per hike vernieuwbaar | `auth`: "requireRole: wrong role -> 403", "/api/auth/me without… -> 401"; `tracking`: "socket handshake: alleen auth.token…", "R11…" | ⚠️ Geen rate limiting op inloggen; leidingtokens verlopen niet |

## Bekende beperkingen

- **R13 Fietspaden langs de weg**: apart gemapte fietspaden geven twee checkpoints op 6–9 m van de wegknoop
  (bv. Broekzijdselaan, Nieuwe Amsterdamsweg). Leiding kan er één verwijderen in de editor.
- **R14 Rotonde met omliggende fietspaden**: dan ontstaan knoop-checkpoints in plaats van één rotonde-checkpoint.
- **Toegangswegen naar parkeerplaatsen** (gewone `highway=service`, zonder `service=parking_aisle`) tellen als
  kruispunt-arm (demo: cp 87–89).
- **R17 restpunten afstrepen**: bij GPS-ruis σ ≥ 8 m af en toe een verkeerd getimed of gemist checkpoint; een
  afsnijding die vlak naast een eerdere passage weer aansluit kan het aansluit-checkpoint missen; een late start op
  een latere passage loopt achter.
- **Service worker** is niet te verifiëren in de ingebouwde browser op localhost (wel in headless Edge geverifieerd).
- **Secure-cookie / Host-header via Funnel** niet geverifieerd (zie `DEPLOY.md` §7, checklist).
- **Geen rate limiting** op inloggen; vertrouwt op een sterke leidingcode.
- **Leidingtokens verlopen niet**; intrekken door `TOKEN_SECRET` te wijzigen.
- **Hikes zonder datum** komen onderaan in de geschiedenis.
- `patrol.js` stopt niet direct na de `?code`-redirect (zeer klein venster).
- **Eén telefoon per patrouille**.
- **Team dat nooit automatisch start** krijgt geen meldingen; het leidingscherm toont een oranje vlag en de checklist
  noemt het (dan handmatig *Start*).

## Acties voor de gebruiker (open)

1. **Test op echte telefoons** via `https://homebound.duiker-fahrenheit.ts.net`, zowel **iOS als Android**:
   locatietoestemming, wake lock (scherm blijft aan), offline buffer (vliegtuigmodus aan/uit), QR scannen → inloggen.
2. **GPS-nauwkeurigheid meten** tijdens een proefloop en de afstreepstraal instellen (Beheer toont mediaan/p90).
3. **Checklist "dag van de hike"** in `docs/DEPLOY.md` §7 doorlopen, inclusief de QR-URL-controle via Funnel.
4. **`LEIDING_CODE` wijzigen** indien gewenst: `.env` in de hoofdmap van de repo, daarna `docker compose up -d`.
5. **Echte route (zodra gekozen)**: GPX uploaden, kruispunten op de luchtfoto in Beheer controleren, en de route
   als nieuwe test-fixture opnemen en de kruispunten-controle uit Task 22 herhalen.
6. **Overpass kan onbereikbaar zijn** (overpass-api.de gaf vandaag 502): later opnieuw proberen of checkpoints
   handmatig plaatsen.

## Uitbreidingen na eerste hike (2026-12-04)

Datum: 2026-12-04, code op commit `92314e6` (Uitbreiding Taak 1–16). Plan: `docs/superpowers/plans/2026-12-04-uitbreidingen-na-eerste-hike.md`.

**Hoe:**
- `npm test`: **385 tests, 385 geslaagd, 0 mislukt** (~21 s, `node --test`).
- **Simulator** op een lokale server (`PORT=3001`, eigen lege `DATA_DIR` in de scratchpad, `OVERPASS_FILE=test/fixtures/demo-overpass.json`):
  `node scripts/simulate.js --gpx test/fixtures/demo-route.gpx --setup --scenario grondig --speed 20 --settings '{"alertMinutes":1}'`
  → **exitcode 0, geen fouten**. Hike met 105 checkpoints en 4 teams; rood 105/105 gehaald, geel 102 + 3 overgeslagen
  (goedgekeurd), groen 103 + 1 overgeslagen + 1 afgekeurd, blauw 102 + 3 overgeslagen (slechte GPS, offline-buffer van
  28 fixes in één batch, 360 s stilstand → melding). Alle vier klokken automatisch gestart en gefinisht.
- **Browsercontrole** in de ingebouwde browser op **375 × 812** tijdens en na de simulatie: leiding, patrouille (rood),
  beheer en archief (`hike.html`). Geen productiedata, geen Docker.
- **Replay van hike 2** (Speeltuin-hike, 2026-12-03) op een eigen kopie van de productiedatabase, met het wegennet
  (`hike_graph`) uit de spike-kopie: `node scripts/replay-hike.js --db <kopie> --hike 2`.

### E-eisen (browser, 375 px)

| Eis | Wat gezien | Resultaat |
|---|---|---|
| E1 Meldingen | Leiding: teller "Meldingen 1" en "Patrouille blauw: 1 min geen checkpoint" tijdens de stilstand; replay hieronder geeft meldingen voor alle teams | ✅ (geluid zelf: telefoon) |
| E2 Start/Pauzeer/Hervat alle | "Pauzeer alle" met 3 gefinishte teams + 1 lopend: alleen blauw gepauzeerd, melding "Gepauzeerd: Patrouille blauw · gefinisht: …"; "Hervat alle" hervat blauw | ✅ |
| E3 Stop alle + ongedaan maken | Bevestigingspop-up ("Alle lopende en gepauzeerde teams finishen? …", Annuleren / Stop alle); daarna "Gestopt: Patrouille blauw"; "Stop alle ongedaan maken" → blauw weer "Loopt", de al gefinishte teams blijven gefinisht | ✅ |
| E4 Geluidsknop aan/uit | Knop wisselt `aria-pressed` false → true → false ("Geluid uit/aan") | ✅ / ⚠️ hoorbaar geluid alleen op telefoon |
| E5 Deel mijn locatie na herladen | Locatie geweigerd in de testbrowser → schakelaar springt terug op uit met "Locatietoegang geweigerd"; na herladen nog steeds uit (klopt met werkelijkheid) | ⚠️ echte toestemming + herladen met aan-staande deling alleen op telefoon |
| E6 Legenda sluit bij klik buiten | Legenda open → tik op de kaart → dicht | ✅ |
| E7 Datumveld binnen de kaart | Beheer: beide datumvelden (nieuwe hike, hike-instellingen) binnen hun kaart (veld 29–346 px, kaart 12–363 px), geen horizontale scroll | ✅ / ⚠️ iPhone-datumveld alleen op iPhone |
| E8 Naam + telefoon bij inloggen | Inlogscherm Patrouille én Leiding vragen naam en telefoonnummer | ✅ |
| E9 Naamlabel → naam, telefoon, belknop | Tik op label "Patrouille blauw" → pop-up met naam, nummer en "Bel"; tik ergens op de kaart → pop-up dicht | ✅ / ⚠️ echt bellen alleen op telefoon |
| E10 Teamkleur → kaart springt naar team + routeknoppen | Chip Blauw/Rood: kaart vliegt naar de stip (zoom ≥ 17) en pop-up opent met "Route op deze kaart" en "Route hierheen" (Google Maps, 6 decimalen, `target=_blank rel=noopener`) | ⚠️ zie bevindingen: pop-up valt deels buiten beeld; "Route op deze kaart" vraagt eigen locatie (niet beschikbaar in testbrowser) |
| E11 Patrouillekaart met alleen eigen locatie en spoor | Patrouille rood → tab Kaart: eigen spoor + eigen stip, geen andere teams of labels | ✅ (echte telefoon: zie lijst) |
| E12 Permanent routetechniek-checkpoint | Beheer: schakelaar "Toon afgeronde routetechniek aan patrouilles" + uitleg zichtbaar; de demoroute heeft geen technieken, dus de markering zelf is niet in de browser gezien (gedrag gedekt door tests, o.a. Review Focus 5) | ⚠️ |
| E13 Archief: checkpointkleuren volgen tijdlijn | Schuifbalk naar 40 % en naar het begin: steeds minder gekleurde kwadranten in de checkpointiconen | ✅ |
| E14 Totaal gelopen afstand, notatie | Teamkaarten en archief tonen "725 m" en "1,15 km" (notatie klopt). De waarden zelf zijn bij `--speed 20` te laag (zie bevindingen); juiste waarden in de replay | ✅ notatie / ⚠️ waarden alleen via replay |
| E15 Onderzoek wegvolgend spoor | Spike-rapport en beslissing (Taak 15) | ✅ |
| E16 Wegvolgend spoor en afstand | Archief: "… gelopen over de weg"; replay: afstand over de weg, criterium c ≥ 91 % (100 % zonder bruggen) | ✅ |
| E17 Eindvalidatie | Dit hoofdstuk (uitrol en overdracht: aparte DoD-punten van Taak 17) | ✅ validatie |

**Bevindingen (geen code aangepast in deze validatie):**
1. *Afstand bij versnelde simulatie*: `server/logic/distance.js` negeert stappen boven 6 m/s (`MAX_SPEED_MPS`); de simulator
   loopt bij `--speed 20` ~28 m/s, dus een 7,2 km-route geeft ~1,2 km (blauw met stilstand 0 m). Geen fout bij echte
   lopers, wel een valkuil bij simulatorcontroles; de replay van echte data geeft realistische afstanden.
2. *Pop-up bij chip-focus (E10)*: op 375 px kwam de team-pop-up na het aantikken van een chip deels buiten beeld
   (rechts of onder, "Route hierheen" half zichtbaar) en bedekte hij links de zoomknoppen. Eén keer (chip Rood direct
   na het laden, tijdens live updates) opende de pop-up niet; bij herhalen wel.

### Replay hike 2 (lokale kopie, tijden UTC)

| Team | Fixes | Klokstart | Hits | Meldingen (waarvan buiten de route) | Over de weg | Gefilterd GPS | Ruwe som | Routedekking | Criterium c gematcht→ruw / ruw→gematcht |
|---|---|---|---|---|---|---|---|---|---|
| Blauwe Baddies | 1399 | 18:25:34 (auto) | 42 | 9 (2) | 2145 m | 2311 m | 3413 m | 49 % | 100,0 % / 96,0 % |
| Rode Rakkers | 1432 | 18:18:35 (auto) | 42 | 12 (2) | 4688 m | 4171 m | 4703 m | 50 % | 95,9 % (100 % zonder bruggen) / 97,5 % |
| Gele Gappies | 0 | – | 0 | 0 | 0 m | – | 0 m | – | – |
| Groene Gozers | 1110 | 18:22:23 (auto) | 34 | 10 (0) | 2900 m | 2518 m | 3251 m | 51 % | 91,1 % (100 % zonder bruggen) / 95,1 % |

Alle teams met data krijgen een automatische klokstart en meldingen (op 2026-12-03 waren dat er nul); geen enkel punt
zonder kandidaat; rekentijd matching ≤ 57 ms per team. Gele Gappies had geen telefoon aan (0 fixes).

### Alleen op een echte telefoon te testen
- **Bellen** vanuit de pop-up (E9) en **navigeren**: "Route hierheen" opent Google Maps-app, "Route op deze kaart" met eigen GPS (E10).
- **Patrouillekaart** met echte GPS onderweg (E11) en de routetechniek-markering op de echte route (E12).
- **Geluid** van meldingen aan en weer uit (E4).
- **Locatietoestemming** (patrouille en "Deel mijn locatie").
- **"Deel mijn locatie" na een echte herlaadactie** met toegestane locatie (E5).
- **iPhone-datumveld** in Beheer (E7).

### Na de eindreview en uitrol (2026-12-04)
- Bevinding 1 (simulator `--speed 20`) is verwacht gedrag; de header van `scripts/simulate.js` noemt nu de grens van ~4×.
- Bevinding 2 (pop-up E10) is opgelost in de fixgolf (autopan-marge rond zoomknoppen en legenda, maximale breedte, terugval als
  de kaartanimatie geen `moveend` geeft); op 375 px gemeten: pop-up volledig binnen de kaart, rechts van de zoomknoppen, bij elke tik.
- Eindreview: "ready to deploy" na één fixgolf; `npm test` 387/387.
- Uitrol: image herbouwd, `docker compose up -d`, container healthy, `/api/health` via de Funnel → `{"ok":true}`.
  Productiedatabase gemigreerd, aantallen vóór/na gelijk (hikes 3, teams 6, checkpoints 171, fixes 7804, hits 199,
  klokevents 16, meldingen 4 — alle vier `no_checkpoint` —, action_log 88); back-up vooraf in `data/backups/`.

## Ronde 2 (2026-12-05)

Datum: 2026-12-05, code op commit `42c7797` (ronde 2, Taak 1–16 + eindreview-fixgolf). Plan: `docs/superpowers/plans/2026-12-05-uitbreidingen-ronde-2.md`.
Alles lokaal (eigen servers op vrije poorten met een eigen lege `DATA_DIR` in de scratchpad, testleidingcode), niet in Docker, geen productiedata.

**Tests:** `npm test` → **537 tests, 537 geslaagd, 0 mislukt** (~23 s).

**Simulator `--scenario grondig`** (demoroute Abcoude, `OVERPASS_FILE=test/fixtures/demo-overpass.json`,
`--setup --scenario grondig --speed 20 --settings '{"alertMinutes":1}'`), beide **exitcode 0, geen fouten**, 105 checkpoints:

| Run | Opties | Resultaat |
|---|---|---|
| 4 teams | standaard (`--teams` niet gezet) | rood 105 gehaald; geel 102 + 3 overgeslagen (13–15, goedgekeurd); blauw 102 + 3 overgeslagen (23–25; slechte GPS, offline-buffer 28 fixes in één batch, 360 s stilstand → melding); groen 103 + 1 overgeslagen (16) + 1 afgekeurd (14). Alle klokken automatisch gestart en gefinisht. |
| 6 teams | `--teams 6` | idem rood/blauw/groen; geel 103 + 2 overgeslagen (13–14, 15 gehaald); oranje en paars 105/105. Zes kleuren ingelogd, alle klokken gefinisht. |

Afstrepen en meldingen kloppen met het scenario (overslaan door omweg → "overgeslagen, goedgekeurd"; groen 14 afgekeurd zoals bedoeld; stilstand blauw → melding).

**Wedstrijdrun / prestatie** (server met `HT_PERF=1`, `node scripts/simulate.js --setup --teams 100 --interval-ms 3000 --stagger-s 120 --max-s 840`,
gelijktijdig `node scripts/live-meting.js` 660 s, elke 3 s een `/live`): wedstrijdhike met 100 patrouilles, 17 894 fixes, 0 uploadfouten, 96/100 binnen ~11 min gefinisht.
- Event-loop (HT_PERF, per 30 s): p50 ≈ 15,8 ms, **p95 16,5–28,2 ms** (cumulatief eind 17,6 ms), p99 tot 170 ms, max 645 ms (losse uitschieter). Doel p95 < 100 ms: **gehaald**.
- `/live`: **n=220, p50 299 ms, p95 468 ms**, max 764 ms, 0 fouten (per minuut p95 196–484 ms). Doel < 500 ms: **gehaald (p95)**, met weinig marge; max-waarden boven 500 ms.
- Kanttekening: tijdens de meting draaiden op dezelfde pc ook `npm test` (eerste minuut), een tweede server met browsercontrole en een kleine simulator; de cijfers zijn dus eerder aan de hoge kant.

### F-eisen (ingebouwde browser, 375 × 812)

Leiding op `localhost:<poort>`, patrouille (rood) op `127.0.0.1:<poort>`. Hike "T17 Abcoude" (6 teams, paars niet aangemeld) op een server **zonder
OVERPASS_FILE** met `OVERPASS_URL` naar een onbereikbaar adres en `OVERPASS_ONLY=1`, en met lokale kaartdata: `server/osm-import.js` op
`utrecht-latest.osm.pbf` met `netherlands.poly` (de dekkingsgrens is dus heel Nederland terwijl alleen provincie Utrecht is ingelezen; goed genoeg
voor de demoroute in Abcoude, voor andere provincies zou de app ten onrechte lokaal zoeken). Wedstrijdmodus gecontroleerd op de 100-patrouilleserver.

| Eis | Wat gedaan / gezien | Resultaat |
|---|---|---|
| F1 Pop-up leiding | Label van een leiding getikt: kop "Script", daaronder alleen nummer + "Bel" en "Laatste update"; naam niet nog eens | ✅ |
| F2 Volgmodus navigeren | Geolocatie in de pagina nagebootst; "Route op deze kaart": start zoom 17 op eigen positie; zelf naar zoom 15 → na verplaatsen volgt de kaart met zoom 15; kaart verslepen → knop "Volg mij", die hervat met zoom 15; "Stop navigatie" → knoppen weg | ✅ (echte GPS: telefoon) |
| F3 Archief-spoor met tijdlijn | Schuifbalk begin / midden / eind: getekende spoorlengte groeit (927 → 1702 → 2398 padtekens) | ✅ |
| F4 Kruispunten berekenen zonder Overpass | "Kruispunten berekenen" met Overpass onbereikbaar → "105 kruispunten berekend" (lokale kaartdata) | ✅ |
| F5 Info-icoontjes | 23 knoppen "Uitleg over …" in de instellingen, geen vaste toelichtingen zichtbaar; tik → pop-up binnen 375 px met korte B1-tekst en sluitknop (48 px) | ✅ |
| F6 Meldingen kruisje + 30 s | Toast "105 kruispunten berekend" (beheer) en "Jullie tijd is gestart!" (patrouille) hebben "Sluiten"/×; na > 30 s weg | ✅ |
| F7 Eén menuknop | Balk: logo, titel, "Menu"; menu bevat Live kaart, Beheer, Archief, Geluid, Deel mijn locatie | ✅ |
| F8 "Archief" | Menu en paginatitel "Archief"; nergens "Geschiedenis" gezien | ✅ |
| F9 Archief/beheer gescheiden | Archief: alleen de afgeronde hike; beheer: alleen de concepthike; "Kopie van" biedt ook "T17 Abcoude … · archief" | ✅ |
| F10 Afgerond = alleen lezen | `hike.html` van de afgeronde hike: alleen export, GPX, Verwijderen, tijdlijn; geen heropenen/instellingen/correcties. API: team toevoegen, correctie, chat, activeren → alle **409** | ✅ |
| F11 Afspeelsnelheid | Knop wisselt 1× → 2× → 5× → 10× → 30× → 1×; stapgrootte schuifbalk schaalt mee (569 → 1139 → 2847 → 5695 → 17084 ms) | ✅ |
| F12 Live kaart patrouilles aan/uit | Instelling uitgezet en opgeslagen → patrouille na herladen alleen tabbladen Status en Berichten (geen Kaart) | ✅ |
| F13 Power-ups | Aan in beheer (standaard 5/5/10 min). Patrouille (op de simulator): bevestiging "Dit kost 5 minuten straftijd. Doorgaan?"; "Bij welk kruispunt ben ik?" → "Je bent bij kruispunt 18"; "Zit ik goed?" → "Ja, je loopt op de route"; "Breng mij terug" → kaart met "Loop terug naar kruispunt 18" en route; opnieuw binnen 2 min → "Even wachten …"; dubbele tik op "Ja, kopen" gaf één correctie; correcties "Power-up: …" zichtbaar bij leiding (Verwijder); leiding kreeg toast "Patrouille rood kocht 'Zit ik goed?' (+5 min)" | ✅ |
| F14 Niet-geclaimde patrouilles uit | Activeren met paars niet aangemeld: bevestiging noemt paars; daarna niet op kaart/chips/live, in beheer "Aanzetten"; inloggen met de code → "Deze patrouille doet niet mee. Vraag de leiding om hem aan te zetten." | ✅ |
| F15 Volgorde bij straf/bonus | Teams-tab: −10:00 bonus bij de laatste patrouille (oranje): tijdens invullen focus en waarde blijven, volgorde gelijk; na opslaan volgorde gelijk, rij blijft in beeld | ✅ |
| F16 Chat | Ontvangers: alle leiding, alle patrouilles, iedereen, elke patrouille, elke leiding; max. 500 tekens. Bericht aan rood: rood ziet het in "Berichten", geel krijgt niets (API); bericht aan alle leiding zichtbaar voor andere leiding | ✅ |
| F17 6 kleuren | 6 teams aangemaakt (7e → "Maximaal 6 patrouilles"); oranje en paars in beheer/chips; taartdiagrammen met 5 vakjes bij 5 aangezette teams | ✅ (buiten op zon: telefoon) |
| F18 Wedstrijdmodus | 100 patrouilles: zoekveld "Zoek nummer", geen kleurchips, namen = nummer, Teams-lijst "103 van 105 CP", geen horizontale scroll; checkpointlabels "nr 53/100" onder zoom 17 en "nr 100 van 100" vanaf zoom 17 (zoals DECISIONS Taak 16 fix 1) | ✅ |
| F19 Wissen bij afronden | Na "Afronden" in de db: `contacts` leeg, `messages` leeg, leidingnaam bij leidinglocatie NULL; chat-API geeft lege lijst | ✅ (zie opmerking) |
| F20 Eindvalidatie | Dit hoofdstuk; uitrol en overdracht doet de controller (aparte DoD-punten) | ✅ validatie |
| F21 Laadindicatie | Tijdens berekenen: "Kaartdata ophalen 0 % → 2 %" en daarna "105 kruispunten berekend" (met lokale data gaat het zo snel dat de balk maar kort zichtbaar is) | ✅ |
| F22 Lokale kaartdata | Beheer toont "Lokale kaartdata: Nederland, bijgewerkt op 4 december 2026"; server logt hetzelfde; berekenen werkt zonder Overpass | ✅ (productie-import: controller) |
| F23 Eigen meldingstijd | Meldingen-tab: keuze 10 s / 30 s / 1 min / 2 min / 5 min / Niet automatisch (standaard 30 s, per toestel in localStorage); op 10 s gezet → toast power-up na 13 s weg | ✅ |

**Opmerking (geen fout volgens de vastgelegde beslissing):** na afronden staan leidingnamen nog in `action_log.actor` (bewust, DECISIONS Taak 8)
en ook in `corrections.by` (bv. "Leiding Test" bij een handmatige bonus). Dat laatste staat niet expliciet in DECISIONS; telefoonnummers en contacten zijn wel weg.

**Open fouten:** geen gevonden.

### Eindreview ronde 2
- Reviewer-subagent (opus/high) over alle taken: **"Ready to deploy: Yes"**, geen Critical of Important.
- Fixgolf `42c7797` met 9 punten (o.a. power-up-sleutel tot antwoord, "Alle aanzetten" en zoeken in beheer, "Patrouille 12" in leidingteksten, tooltips als tekst, afronden alleen actieve teams, pop-up past op 375 px); re-review schoon.
- Geparkeerde Minors (bekende punten): power-up-sleutel bij een 5xx-fout / herladen; "Alle aanzetten" alleen in de wedstrijdmodus; kleine tekstinconsistenties.

### Alleen op een echte telefoon te testen (ronde 2)
- Volgmodus met echte GPS (F2), power-ups onderweg (F13), chatmeldingen op de patrouilletelefoon (F16), QR-blad printen (8 per A4), 6 kleuren buiten in de zon (F17).

### Uitrol ronde 2 (2026-12-05)
- Back-up vooraf (`hike-backup-20261205-0857.tgz`, stack even gestopt). Migratie eerst op een verse kopie van productie getest (code `42c7797`).
- `docker compose up -d --build`: container healthy, `/api/health` via de Funnel → `{"ok":true}`, service worker `ht-shell-v32`.
- Productie na uitrol (kopie): aantallen per tabel en per hike gelijk aan vóór (en aan de geteste kopie); alleen lege nieuwe tabellen
  `osm_cache`, `messages`, `powerup_purchases`. Herbouw `teams` (K1): 6 rijen identiek (id, hike, naam, kleur, code), CHECK kent oranje/paars,
  `foreign_key_check` leeg. Afgeronde hike 2: 0 contacten, leidingnaam gewist op 2181 leidinglocaties (locaties blijven).
- Lokale kaartdata: import Nederland in de container 327 s, `osm.db` 806 MB; startlog "Lokale kaartdata: Nederland, bijgewerkt op 2026-12-04";
  kruispunten Speeltuin-route in de container met netwerk uit: 91 (zelfde als Overpass in Taak 1b), 116 ms.

## Ronde 3 (2026-12-05)

### Taak 1 — QR-blad (G1, G2, L1, L2)
- Testdata lokaal (`./data`, poort 3001): wedstrijd-hike met 150 patrouilles (1–150) en een gewone hike met 6 teams met lange namen.
- PDF via headless Edge + CDP `Page.printToPDF` (A4, standaardmarges), token in `localStorage` gezet; PDF's en PNG's alleen in de scratchpad.
- Pagina's (150 patrouilles): 8 → 19, 12 → 13, 15 → 10, 20 → 8 (klopt). Geen lege tussenpagina, laatste pagina 6 / 6 / 15 / 10 vakken.
- Eerste en laatste pagina van elke optie gerenderd en bekeken: alle vakken heel, kniplijnen binnen de pagina, niets over twee pagina's.
- 15 per A4 ook met scale 0,93 (benadering "Aanpassen aan pagina", met en zonder preferCSSPageSize): 10 pagina's, niets afgekapt. Echte printdialoog → printertest.
- QR-decodering uit de PDF (PyMuPDF 300 dpi + OpenCV): per optie hoek linksboven en rechtsonder van pagina 1 plus steekproef midden/laatste pagina: URL = `/?code=<code in het vak>`, 0 fouten; volle pagina-scan 148–149 van 150 per PDF gevonden (rest: detector mist er een op een volle pagina, los vak wel). Echte camera → telefoontest.
- QR-symboolmaat gemeten: 36,8 mm (8, 12), 30,6 mm (15, 20); bij scale 0,93: 28,5 mm (alleen schaalcontrole).
- Gewone modus, 6 lange namen + kleur: bij 8/12/15/20 passen 2 regels naam + QR + code in het vak.
- 375 px (headless Edge, mobiele emulatie): standaard 15, opties 8/12/15/20, wissel → direct opnieuw opgebouwd, onthouden na herladen; select en knop 48 px; pagina zelf niet breder dan 375 px (blad scrollt horizontaal).
- Fixronde 1 (review): print-CSS zet `.qb-blad`/`.qb-vak` op `overflow: visible`; pagina-blok 270 mm (7 mm speling). Opnieuw: pagina's bij scale 1, scale 0,93 én 12,7 mm marges (Safari/Letter-achtig) voor alle opties 8 → 19, 12 → 13, 15 → 10, 20 → 8; hoekdecodering 8/8 OK, 0 foute URL's; symbool 36,8 mm (8, 12) en 30,6 mm (15, 20); 2-regelige namen passen bij alle opties.

### Taak 3 — aanwijzing wedstrijdmodus (G4)
- `npm test`: 537/537 groen.
- Lokale server (eigen testdata in scratch-map, eigen testcode), ingebouwde browser 375 px:
  - Concept gewone modus 5/6: aanwijzing zichtbaar; 6e team met Enter → teller 6/6, formulier weg, aanwijzing direct onder de lijst, focus op `#teams-wedstrijd-hint` (Taak 2 DoD 3).
  - Link 48 px hoog; pagina 375 px breed.
  - Concept zonder teams: echte Enter op de link → focus `#set-wedstrijd`, rij licht op, in beeld. Concept met teams (schakelaar nog vergrendeld): focus op `#wedstrijd-slot`.
  - Wedstrijd-concept, actieve hike: aanwijzing verborgen; afgeronde hike: doorgestuurd naar het archief, geen aanwijzing.

### Taak 4 — wedstrijdmodus omzetten met patrouilles (G5, L3)
- `node --test test/wedstrijd.api.test.js`: 11/11 groen (nieuw: omzetten met `verwijderPatrouilles` in beide richtingen, 401 voor oud token, contacten weg, andere hike onaangeroerd, logregel met aantal, transactie-rollback via SQLite-trigger, actief/afgerond 409). `npm test`: 539/539.
- Eigen testserver (poort 3001, data in scratchpad, daarna opgeruimd), 375 px, echte klikken:
  - Gewone modus met 2 teams → schakelaar → dialoog "Weet je het zeker? Alle 2 patrouilles …"; Annuleren → schakelaar terug, 2/6, focus op schakelaar.
  - Ja → 0/150, bulkformulier zichtbaar, melding "Wedstrijdmodus staat aan. De patrouilles zijn verwijderd. …".
  - 12 nummerpatrouilles → uit → dialoog met 12 → Ja → 0/6, teamformulier, melding "Wedstrijdmodus staat uit. De patrouilles zijn verwijderd. …".
  - Zonder patrouilles: geen dialoog, direct omgezet. Link "Naar wedstrijdmodus" → focus `#set-wedstrijd`.

### Taak 5 — Kaartdata: duidelijke datum (G6, L4)
- `node --test test/osmLocal.test.js`: 15/15 groen (nieuw: `kaartdataTekst` met Amsterdam-tijd en datumgrens, osm.db zonder gegevensdatum, meldingen "bijgewerkt" / "al de nieuwste"). `npm test`: alles groen.
- Eigen testserver (poort 3001, mini-`osm.db` in de scratchpad, daarna opgeruimd). Startlog: "Lokale kaartdata: Nederland. Kaartgegevens van 4 december 2026 (Geofabrik). Opgehaald op 5 december 2026 om 12:46."
- Browser 375 px, Beheer → Kaartdata: dezelfde zin, netjes over 3 regels; ⓘ opent "Geofabrik zet de kaartgegevens één keer per dag klaar, met de gegevens van de dag ervoor."
- Bijwerken zelf niet in de browser gedraaid (zou 1,4 GB van Geofabrik downloaden); de meldingen zijn gedekt door de test met de nep-Geofabrik-server.

### Taak 6 — menuknop niet oranje bij geluid nog niet actief
- `npm test`: 541/541 groen.
- Browser 375 px, eigen testserver (3001), `ht_geluid=aan`: Beheer → menu → Live kaart → menuknop transparant met neutrale rand; menu: "Tik ergens op de pagina om geluid aan te zetten". Kaart versleept → menu toont "Geluid aan", menuknop blijft neutraal.
- Melding vóór eerste aanraking: pad `toast(a)` ongewijzigd, `beep()` zonder AudioContext doet niets (code-inspectie).

### Taak 7 — "Wie ben jij?" wordt een pil na "Later"
- `npm test`: 541/541 groen; export/build/showcase gedraaid (pariteit groen).
- Browser 375 px, eigen testserver (3001), tokens zonder contact. Leiding (Dag): volledige vraag → Later → pil onder de kopbalk, 48 px, focus op de pil; tik → naam "Test" staat er nog, focus op leeg Telefoonnummer; herladen → eerst volledige vraag; Opslaan → weg, ook na herladen.
- Patrouille (Nacht): zelfde gedrag; pil #eeeada op #16241b met groene rand, 48 px; tik → focus op leeg Naam; Opslaan → weg.

### Taak 8 — Meldingen in de wedstrijdmodus alleen in het meldingenscherm, met sorteren
- `npm test`: groen (incl. `test/meldingVolgorde.test.js` 6/6).
- Eigen testserver (3001, scratch-DATA_DIR), `scripts/simulate.js --setup --teams 100 --settings '{"alertMinutes":1}' --stall 1..25:5 --interval-ms 3000`. Leiding 375 px, geluid aan, tabblad Meldingen, gemeten met MutationObserver (`.ht-toast`), PerformanceObserver (`longtask`) en een teller op `createOscillator`.
- Golven van ~100 meldingen per minuut tot 799 open meldingen: **0 pop-ups**, teller op het tabblad gelijk aan de lijst, **1 piep per golf** (laatste meting: 3 golven → 3 piepen, ≥ 55 s uit elkaar).
- Lange taken: vóór bundelen 52–125 ms per golf (lijst per melding opnieuw); na bundelen (één opbouw per 150 ms) 0 of 1 taak van 111 ms bij 800 meldingen. Geen langere blokkades.
- Scrollen: bovenste zichtbare melding blijft staan bij 100 nieuwe meldingen (115 → 114 px); zonder anker sprong hij 236 → 684 px (eerste meting, daarna gerepareerd).
- "Per patrouille": koppen "Patrouille 1 · 2 meldingen", volgorde 1, 2, 3 …; keuze blijft na herladen. "Meest recent": nieuwste boven. Selects 50,7 px, Gezien 48 px, geen horizontale scroll op 375 px.
- Fix na review: geen pop-up/piep voor meldingen die binnenkomen vóór de eerste `live`-stand (modus nog onbekend); de 30-s-piepgrens wordt pas verbruikt als de audio vrij is (eerste echte piep gaat niet verloren). Browsercontrole: zie het rapport van Taak 8.

### Taak 9 — Live route naar de finish na een handmatige stop
- `npm test`: 556/556 groen (na fixronde 1). Nieuw: `test/naar-finish.api.test.js` (3), 5 tests in `test/tracking.test.js` (geen afstrepen/start/finish na stop; na Hervat weer afstrepen + auto-finish; wachtrij-fixes vóór de stop tellen; auto-finish blokkeert niets, handstop wel; "Stop alle" + ongedaan via timingService), `stoppedByLeiding` in `test/clock.test.js`.
- Eigen testserver (3001, scratch-DATA_DIR, `OVERPASS_FILE=test/fixtures/demo-overpass.json` als wegennet, demoroute Abcoude), `scripts/simulate.js --setup --teams 2`, daarna `--speed 10` met beide codes; `patrolMap` uit gezet.
- Rood halverwege gestopt (leiding-API, 55 hits): 60 s later nog 55 hits, laatste fix verplaatst (leiding ziet hem bewegen); geel liep door (55 → 58, klok running).
- Browser 375 px (patrouille rood, nep-GPS via `__geoProvider`): tab Kaart verschijnt en staat open terwijl `patrolMap` uit staat; tekst "De leiding heeft jullie tijd gestopt. Loop naar de finish: 1,9 km, ± 22 min.", gestreepte route met "Finish". Positie 100 m verzet → binnen 4 s nieuwe aanvraag, "1,3 km, ± 16 min."; stilstaan → 1 aanvraag per 30 s.
- Hervat → binnen 3 s balk weg, geen gestreepte lijn, tab Kaart weg (instelling leiding), klok loopt.
- "Stop alle" → beide gestopt (`applied [1,2]`); browser toonde route 0,4 s na de stop (socket); geel: `naarFinish: true`, route 200 over de weg (1860 m, 22 min). 45 s later geen extra hits voor beide (56 / 62).
- "Hike afronden" → binnen 30 s "De hike is afgerond. Volg de route naar de finish.", route en eigen stip blijven, stip beweegt lokaal mee; daarna 0 netwerkaanvragen. Na herladen: zelfde beeld (route uit localStorage). Tabs 48 px.
- Meldingen voor gestopte patrouilles: ongewijzigd uit (`alertLoop.js` r. 29, `finished`).

### Taak 10 — power-up-aankoopsleutel robuust (G12)
- `npm test`: 557/557 groen; nieuwe test in `test/powerups.api.test.js` (herhaalde sleutel → `herhaald: true`, oorspronkelijk `at`, geen tweede correctie); privacytest kent de nieuwe velden `at`/`herhaald`.
- Browser 375 px (eigen testserver op :3001, simulator met 1 patrouille): fetch in de pagina onderschept zodat het verzoek de server wel bereikt maar de pagina een 502 krijgt. 2× kopen met 502 → melding "Er ging iets mis op de server. Probeer het zo nog eens, je betaalt dan niet dubbel."; daarna offline (fetch gooit) → "Geen verbinding. …". Alle drie de pogingen gebruikten dezelfde sleutel, die in `sessionStorage` bleef staan, ook na herladen.
- Na herladen opnieuw kopen → "Dit had je om 16:20 al gekocht: Ja, je loopt op de route"; sleutel gewist. Leiding-API `/api/hikes/1/live`: precies 1 correctie "Power-up: Zit ik goed?" (+5 min) en 1 aankoop.
- Direct nog eens kopen → 409 "Even wachten…" en de sleutel is gewist (4xx).
- Fix 1: nep-403 (na echte boeking) en daarna nep-200 met HTML-body: sleutel bleef beide keren bewaard (meldingen "Deze hike is niet actief" en "Er ging iets mis. Probeer het zo nog eens, je betaalt dan niet dubbel."); daarna gewoon kopen → "Dit had je om 16:24 al gekocht: …", alle 3 pogingen dezelfde sleutel, leiding-API: 1 correctie en 1 aankoop. `npm test` 557/557.

### Taak 11 — kleine teksten en opruimwerk (G13)
- `npm test`: 559/559 groen; `test/logTekst.test.js` faalt als `team.enable-all`/`team.bulk` geen tekst hebben (RED gecontroleerd).
- Browser 375 px, eigen testserver (scratch-DATA_DIR), een gewone en een wedstrijdhike:
  - Beheer gewone modus, actief, 2 uitgezet: "Alle aanzetten" zichtbaar (48 px), bevestiging, daarna alle teams weer aan.
  - Checkpoint-pop-up wedstrijd: "1 van 9 gehaald", "Patrouille 1: gehaald"; gewone modus ongewijzigd.
  - Archief-logboek: "Alle patrouilles aangezet (10)", "10 patrouilles toegevoegd vanaf nummer 1", "Hike geactiveerd (10 patrouilles niet aangemeld, uitgezet)", "Klok Patrouille 4 gestart".
  - Pil "Wie ben jij?": aria-label "Wie ben jij? Vul je naam en telefoonnummer in".

### Taak 12 — teksten geavanceerde instellingen
- Labels/ⓘ-teksten van afstreepstraal, afstand buiten de route, marge voor kruispunten en voortgang (was "Hoe ver van de route nog op de route is"), hoogste loopsnelheid, extra afstand en ruimte vóór/achter de patrouille herschreven, elk met een voorbeeld; gecontroleerd tegen `junctions.js`, `tracking.js` (2 × matchToleranceM), `progress.js`, `offRoute.js`. Geen gedragswijziging.
- `npm test`: 560/560 groen. Browser 375×812 (eigen testserver): alle 6 pop-ups volledig in beeld. sw-cache v42 → v43.

### Eindvalidatie (Taak 13)
Datum 2026-12-05, code op commit `81707c8`. Alles lokaal met eigen testservers (eigen leidingcode en TOKEN_SECRET, lege `DATA_DIR` in de scratchpad, daarna verwijderd), niet in Docker, geen productiedata.

**Tests:** `npm test` → **560 tests, 560 geslaagd, 0 mislukt** (~28 s).

**Simulator `--scenario grondig`** (demoroute Abcoude, `OVERPASS_FILE=test/fixtures/demo-overpass.json`, `--setup --scenario grondig --speed 20 --settings '{"alertMinutes":1}'`, 4 teams):
**exitcode 0, geen fouten** in server- en simulatorlog, 105 checkpoints. rood 105 gehaald; geel 102 + 3 overgeslagen (13–15, goedgekeurd);
blauw 102 + 3 overgeslagen (23–25; slechte GPS, stilstand → melding); groen 103 + 1 overgeslagen (16) + 1 afgekeurd (14). Alle klokken automatisch gefinisht. Gelijk aan ronde 2.

**Wedstrijdrun 100 patrouilles** (server met `HT_PERF=1 HT_PERF_MS=5000`; `simulate.js --setup --setup-only --teams 100 --speed 6 --settings '{"alertMinutes":1}'`,
daarna `--codes-file … --speed 6 --interval-ms 3000 --stagger-s 30 --max-s 720 --stall 1:600 … --stall 15:600`; tegelijk `live-meting.js` 700 s en een
eigen orkestratiescript in de scratchpad):
- 23 461 fixes, 0 uploadfouten, simulator exitcode 0. Meldingen: **15 open meldingen** (de 15 stilstaande patrouilles, drempel 1 min) vóór "Stop alle".
- **Handmatig gestopt** (t = 4 min): 5 lopende patrouilles (41–45) met de leiding-API. 60 s later: hits gelijk (35/35/36/36/35 → idem), laatste fix 2 s oud
  (telefoon stuurt door, leiding ziet ze bewegen), `/api/patrol/status` → `naarFinish: true`, `/api/patrol/naar-finish` → **200** (983–1007 m).
- **"Stop alle"** (t = 9 min): 200 in 19 ms, 95 teams gestopt. Direct daarna een burst van alle 100 telefoons tegelijk: `/patrol/status` + `/patrol/naar-finish`
  (200 verzoeken, burst 551 ms): status p50 204 / **p95 229** / max 231 ms; naar-finish p50 189 / **p95 284** / max 289 ms; **100× 200**.
- 60 s na "Stop alle": **0 teams met extra hits**, wel nieuwe fixes van alle 100 teams; alle 100 klokken `finished`.
- Event-loop (HT_PERF, per 5 s, 147 intervallen): p95 per interval **20,2–44,1 ms** (mediaan 24,7); grootste losse blokkade per interval 236–740 ms;
  in de intervallen rond "Stop alle" + burst max 340–470 ms. Cumulatief eind: p50 16,7, **p95 25,6**, p99 220 ms, **max 930,6 ms** (één losse uitschieter,
  niet aan "Stop alle" te koppelen: geen interval rond de stop kwam boven 470 ms). Geen blokkade > 1 s.
- `/live` (elke 3 s): **n=233, p50 164, p95 385, max 495 ms**, 0 fouten.
- Kanttekening: alles (server, 100 gesimuleerde telefoons, meting) op één pc.

**Browsercontrole G1–G13 (ingebouwde browser, 375 × 812)** — leiding op `localhost`, patrouille op `127.0.0.1`; gewone hike (2 teams, simulator met stilstand rood)
en de wedstrijdhike hierboven.

| Eis | Wat gedaan / gezien | Resultaat |
|---|---|---|
| G1 QR-blad niet afgekapt | PDF-bewijs uit Taak 1 (alle keuzes, ook scale 0,93 en 12,7 mm marges); op het scherm: 2 vakken heel, geen horizontale scroll | ✅ (printer: telefoon/printtest) |
| G2 15 per A4 + keuze | Standaard 15; keuzes 8/12/15/20; select 48 px; "2 patrouilles · 1 blad A4 (15 per blad)" | ✅ |
| G3 Cursor terug in Naam | Concept: "Bevers" getypt + Enter → team toegevoegd, focus op leeg veld Naam | ✅ |
| G4 Aanwijzing wedstrijdmodus | "Meer dan 6 patrouilles? Zet dan de wedstrijdmodus aan." + link (48 px) → focus op `#set-wedstrijd` | ✅ |
| G5 Omzetten met patrouilles | Label "Wedstrijdmodus (7 tot en met 150 patrouilles)"; oude tekst weg; schakelaar met 1 team → dialoog "Weet je het zeker? De patrouille die je hebt ingevuld wordt verwijderd." → Ja → 0/150, melding "Wedstrijdmodus staat aan. De patrouilles zijn verwijderd. …" | ✅ |
| G6 Kaartdata-datum | Deze testserver had geen `osm.db` ("Geen lokale kaartdata …"); tekst gecontroleerd in Taak 5 (mini-osm.db, test 15/15) | ⚠️ alleen via Taak 5 |
| G7 Menuknop niet oranje | `ht_geluid=aan`, Beheer → Menu → Live kaart: menuknop transparant, groene tekst, grijsgroene rand (geen oranje) | ✅ |
| G8 "Wie ben jij?"-pil | Token zonder contact: vraag → Later → pil "Wie ben jij?" bovenaan (48 px, focus); Enter op pil → formulier terug, focus op Telefoonnummer | ✅ |
| G9 Wedstrijd: geen pop-ups | Live: power-up-aankoop (200, +5 min) → **geen pop-up** op het leidingscherm; chatbericht aan mij → **wel** pop-up "Bericht van Ander: …". Gewone modus: melding "Patrouille rood: 1 min geen checkpoint" → **wel** pop-up met "Gezien"; chat ook pop-up. Massaal (800 meldingen) in Taak 8 | ✅ |
| G10 Sorteren meldingen | Keuze "Meest recent"/"Per patrouille"; per patrouille: kop "Patrouille rood · 3 meldingen", nieuwste boven | ✅ |
| G11 Route naar finish na stop | Wedstrijdrun: 100× naar-finish 200 na "Stop alle", 0 extra hits; patrouillescherm (patrouille 2, kaart stond niet aan): tab Kaart open, "De leiding heeft jullie tijd gestopt. Loop naar de finish. De route komt zodra we jullie positie weten." (geen GPS in de pane; route met nep-GPS: Taak 9) | ✅ |
| G12 Power-up-sleutel | Taak 10 (502/offline/herladen in de browser); hier: aankoop met nieuwe sleutel → `herhaald: false` | ✅ (Taak 10) |
| G13 Teksten/opruimwerk | "Alle aanzetten" ook in gewone modus aanwezig in beheer; pop-uplijst/logteksten in Taak 11 | ✅ (Taak 11) |
| "Stop alle"-dialoog (panel.js) | Annuleren → dialoog dicht, rood blijft `running`; opnieuw → "Stop alle" → beide `finished`, knop "Stop alle ongedaan maken" verschijnt, `canUndoStop: true` | ✅ (zie opmerking) |

**Opmerking (geen appfout):** in de ingebouwde browser, terwijl het venster niet tekent (verborgen pane, geen `requestAnimationFrame`), vuurt `<dialog>` zijn
`close`-event pas bij het volgende frame; "Stop alle" bleef dan uitgeschakeld tot er weer getekend werd. Ook een losse test-`<dialog>` gaf 0 `close`-events zonder frames.
Na een frame (schermafbeelding) werkte alles. Op een zichtbaar scherm speelt dit niet.

**Open fouten:** geen gevonden.

### Uitrol (Taak 13, 2026-12-05 17:31)
- Back-up `hike-backup-20261205-1731-voor-ronde3.tgz` (DEPLOY §4; bevat `hike-tracker.db` + WAL + `osm.db`), image herbouwd, `docker compose up -d` → healthy.
- Startlog: "Lokale kaartdata: Nederland. Kaartgegevens van 4 december 2026 (Geofabrik). Opgehaald op 5 december 2026 om 12:46."
- Funnel: `/api/health` → `{"ok":true}`; `/sw.js` → `ht-shell-v44`.
- Aantallen per tabel op een `docker cp`-kopie vóór en na: gelijk (hikes 4, teams 61, checkpoints 353, fixes 7831, hits 199, clock_events 20,
  corrections 3, alerts 4, action_log 137, hike_graph 3, overige 0). Geen migratie; `osm.db` niet opnieuw geïmporteerd.

### Na ronde 3: QR-maat (2026-12-05)
- Wens: QR-codes ook groot genoeg als leiding bij het printen "Aanpassen aan pagina" laat staan (schaal ± 0,93).
- Wijziging: QR-vak bij 15/20 per A4 38 mm met −1 mm marge (witrand over de gap), naam 13/12 px, code 12 px. Zie DECISIONS.
- Headless Edge → PDF per keuze (wedstrijdhike 150 nummers, gewone hike met lange namen), schaal 1 en schaal 0,93; symbolen per stuk gescand met OpenCV:

| Keuze | Pagina's | Symbool schaal 1 | Symbool schaal 0,93 |
|---|---|---|---|
| 8 | 19 | 36,9 mm | 34,3 mm |
| 12 | 13 | 36,9 mm | 34,3 mm |
| 15 | 10 | 33,4 mm | 31,0 mm |
| 20 | 8 | 33,4 mm | 31,0 mm |

- Elke PDF: 150/150 symbolen gevonden (ook w-8 bij 0,93). Alle gedecodeerd, behalve bij 300 dpi één symbool op pagina 1 van w-12 en van w-20; diezelfde symbolen decoderen wel bij 150/200/250/400 dpi (eigenaardigheid van OpenCV, niet van de opmaak). Codetekst onder elke QR klopt met de QR-inhoud; geen tekst buiten de pagina. Gewone hike: 6/6 codes, namen tot 2 regels los van de QR (PNG bekeken bij 15 en 20).
- Niet echt getest: 12,7 mm marge (de CSS-marge `@page` 10 mm wint van de marge van het printscript; die PDF's zijn gelijk aan schaal 1).
- `npm test` 560/560.
- Uitrol QR-fix 2026-12-05 18:24: back-up `hike-backup-20261205-1824-voor-qrfix.tgz` (321 MB), image herbouwd, `up -d`, healthy, Funnel `/api/health` ok, `qr-blad.html` live met 38 mm; aantallen vóór = na (fixes 7831, teams 61, hikes 4, hits 199, action_log 137).

### Na ronde 3: logo in QR (2026-12-05)
- Wens: app-logo in het midden van de QR-code. Wijziging: foutcorrectie H, logo ± 22 % in een wit vlak ≤ 30 % van de breedte (zie DECISIONS).
- Tests: `test/qrSvg.test.js`: productie-URL (55 tekens, versie 6) en localhost-URL's krijgen het logo (modulebreedte = H, geen genest `<svg>`, gecentreerd op hele modules, ≤ 30 %, raakt geen zoek- of uitlijnpatroon volgens de echte posities van `qrcode`); een URL van 60 tekens (versie 7) krijgt géén logo; voor versie 1–40 bij H komt het logo er alleen als geen patroon geraakt wordt (logo bij versie 1–6 en 20). `test/hikes.api.test.js`: route levert het logo. `npm test` 566/566.
- Eigen testserver (poort 3001), headless Edge → PDF per keuze, wedstrijdhike 150 nummers + gewone hike met lange namen, schaal 1 en 0,93; symbolen per stuk gescand met OpenCV (zwarte vlak, zonder witrand):

| Keuze | Pagina's | Symbool schaal 1 | Symbool schaal 0,93 | Gedecodeerd |
|---|---|---|---|---|
| 8 | 19 | 37,4 mm | 34,8 mm | 150/150 |
| 12 | 13 | 37,4 mm | 34,8 mm | 150/150 |
| 15 | 10 | 33,9 mm | 31,5 mm | 150/150 |
| 20 | 8 | 33,9 mm | 31,5 mm | 150/150 |

- Gewone hike: 6/6 bij elke keuze. Het symbool is iets groter dan vóór het logo (meer modules in hetzelfde vak).
- Decoderen: met één poging (OpenCV QRCodeDetector, 300 dpi + 150 dpi) bleven per PDF 0–13 symbolen over; met extra schalen (0,35/0,7/1,5) en de Aruco-detector werden alle symbolen gedecodeerd. Echte telefoons zijn hier beter in, maar test het (zie HANDOVER).
- Fixronde 1 (logo als `<g transform>`, CSS `.qb-qr > svg`): opnieuw PDF's (schaal 1 en 0,93 alle keuzes, wedstrijd 150 + gewoon 6) en productie-URL-PDF; `scan3.py` vergelijkt nu de gedecodeerde tekst met de verwachte URL per team: overal alle symbolen juist, 0 fout, elke verwachte code gevonden. Minimale maten gelijk aan de tabel.
- Productie-URL (`https://homebound.duiker-fahrenheit.ts.net/?code=…`, 55 tekens, 6 codes) op 36,9 / 34,3 / 33,4 / 31,0 mm (vak met witrand): 24/24 gedecodeerd. Visueel gecontroleerd (PNG van de SVG en een blad met 20 per A4): logo netjes in het midden met witte rand.

### Na ronde 3: loginscherm, kaartdata-regels, instellingen ordenen (2026-12-05)

- `npm test`: 567/567 (nieuw: `kaartdataRegels` drie/twee regels; servicestatus bevat `regels`).
- Login (ingebouwde browser, eigen testserver op 3001, service worker en cache gewist): `.inloggen__uitleg` komt 0 keer voor.
  Onderkant inlogknop (`getBoundingClientRect().bottom`), scrollY 0:
  - 375 × 667: patrouille 569, leiding 563, terug naar patrouille 569 (≤ 667). Vóór de CSS-aanpassing: 693/753 (buiten beeld).
  - 360 × 640: patrouille 569, leiding 563, terug naar patrouille 569 (≤ 640).
  - 320 × 568 (fixronde 1, extra `@media (max-height: 600px)`): patrouille 517, leiding 511, terug 517 (≤ 568; was 601/595). 375 × 667 en 360 × 640 opnieuw gemeten na de fix: ongewijzigd (569/563/569).
  - Gemeten na `document.fonts.ready`; de eerdere 595 op 375 × 667 was een meting vóór het laden van de lettertypen.
- Fixronde 1: legend "Power-ups" heeft dezelfde stijl als de groepskoppen (17px / 700 / dezelfde kleur, gemeten met getComputedStyle). Design-system-preview Inloggen zonder de uitlegzin (build.mjs, showcase.mjs, export-app.mjs opnieuw gedraaid).
- Kaartdata (beheer-overzicht, 375 px): zonder lokale data één regel "Geen lokale kaartdata …"; met een status met `regels` drie `<span class="bh-osm-regel">` onder elkaar (top 727 / 751 / 799 px, de tweede loopt op 375 px over twee regels).
- Instellingen (concept-hike, 375 × 812 en desktop): koppen Soort hike / Checkpoints / Wat patrouilles zien / Meldingen voor de leiding / Tijd en afstand / (Power-ups) / Geavanceerd: GPS en voortgang. Alle 22 invoervelden zichtbaar (Geavanceerd open), tabel staat in Geavanceerd. Opslaan van radiusM 17, patrolMap uit, alertMinutes 7, startRadiusM 40, afstandOverWeg uit, power-up "Zit ik goed?" aan met 3 min, maxAccuracyM 60 → precies zo terug van `GET /api/hikes/1`. Wedstrijdmodus aan → opgeslagen `true` + melding "Afstand over de weg staat nu uit"; uit → `false` + melding zoals voorheen.

### Na ronde 3: QR-blad zonder afgesneden rij (2026-12-05, met reviewronde 1)

- `npm test`: 567/567 (op een schone kopie van HEAD + deze wijziging).
- Eigen testserver op 3001 (eigen DATA_DIR), testdata via de API: wedstrijdhike 150 nummers + gewone hike met 6 lange namen. Headless Edge (CDP `Page.printToPDF`), PDF's gescand op 300 dpi (OpenCV; decodeert elk symbool en vergelijkt met de verwachte URL per team; een pagina zonder symbool telt als lege pagina).
- Situaties. **Let op:** in a, b en c wint de CSS-marge van 10 mm (`@page` van de pagina) van de meegegeven marges, dus het zijn dezelfde lay-out: a = A4-lay-out met 10 mm, door Chromium in zijn geheel × ± 0,94 op Letter gezet; b = A4 met 10 mm + kop-/voettekst (niet 12,7 mm); c = A4 met 10 mm; c 0,93 = c met schaal 0,93; css = `preferCSSPageSize: true`. Kleinere printhoogte alleen via een ingevoegde `@page` die die van de pagina overschrijft: a2 = Letter + 12,7 mm (254 mm), b2 = A4 15 × 12,7 mm + kop-/voettekst (267 mm), s249 = Letter 15 × 12,7 mm (249,4 mm), s247 = A4 25 × 12,7 mm (247 mm), s240 = A4 28,5 × 12,7 mm (240 mm).
- **Wat is gereproduceerd**: alleen met minder printhoogte (a2, s240/s247/s249). Op A4 met 12,7 mm marge past het oude blok (271,6 mm), en in b2 verkleint Chromium het oude blok vanzelf. De echte omgeving van de gebruiker is niet gevonden; de oorzaak is "vermoedelijk".
- **Vóór** (190 × 270 mm, vaste hoogte): a, b, c, c 0,93, css en b2 goed. a2: 8 → 38 pagina's (laatste leeg), 12 → 26 (laatste leeg), 15 → 20 (rij 5 op eigen pagina), 20 → 16 (laatste leeg); gewone hike 2 pagina's, tweede leeg. s240/s247/s249: 8 → 38, 12 → 26, 15 → 20, 20 → 16 pagina's, met lege pagina's (o.a. 4, 6, 10, 12); gewone hike elke keuze 2 pagina's, tweede leeg.
- Eerste versie van de fix (blok 184 × 250 mm vast, `overflow: hidden`), door de review gemeten: bij 240 mm QR's doormidden gesneden (15 per A4: 120/150 leesbaar), bij 247/249,4 mm pagina's met alleen een strookje. Daarom nu: vaste rijhoogte, `height: auto`, `break-inside: avoid` per vak.
- **Na** (184 mm breed, rijen 62,5 / 50 mm, max. 250 mm), wedstrijd 150; verwacht 19 / 13 / 10 / 8 pagina's. Overal: 0 lege pagina's, 150/150 symbolen juist gedecodeerd, 0 fout, alle codes gevonden, geen rij gesplitst. Pagina's · minimale symboolmaat (scanner, ± 0,7 mm onder de echte maat):

| Keuze | a | b | c | c 0,93 | css | a2 | b2 | s249 | s247 | s240 |
|---|---|---|---|---|---|---|---|---|---|---|
| 8 | 19 · 33,5 | 19 · 35,6 | 19 · 35,6 | 19 · 33,1 | 19 · 35,6 | 19 · 35,6 | 19 · 35,6 | 37 · 35,6 | 37 · 35,6 | 37 · 35,6 |
| 12 | 13 · 33,5 | 13 · 35,6 | 13 · 35,6 | 13 · 33,1 | 13 · 35,6 | 13 · 35,6 | 13 · 35,6 | 25 · 35,6 | 25 · 35,6 | 25 · 35,6 |
| 15 | 10 · 31,0 | 10 · 32,9 | 10 · 32,9 | 10 · 30,6 | 10 · 32,9 | 10 · 32,9 | 10 · 32,9 | 20 · 32,9 | 20 · 32,9 | 20 · 32,9 |
| 20 | 8 · 31,0 | 8 · 32,9 | 8 · 32,9 | 8 · 30,6 | 8 · 32,9 | 8 · 32,9 | 8 · 32,9 | 15 · 32,9 | 15 · 32,9 | 15 · 32,9 |

  Bij < 250 mm (s240/s247/s249) gaat per blok de onderste rij heel naar een eigen pagina (extra pagina's, zoals verwacht), maar geen doorgesneden code en geen lege pagina; het half gevulde laatste blok (20 per A4: 10 codes) past op één pagina.
- Gewone hike (6 lange namen) in a, b, a2, b2, s240, s247, s249 bij elke keuze: 1 pagina, 6/6 juist, namen op 2 regels (vóór: 2 pagina's met lege tweede bij s240/s247/s249 en a2).
- Visueel (PNG): eerste en laatste pagina van 15 per A4 in a en b, s240 pagina 1/2/20, laatste pagina van 20 in a, gewone hike in s240: hele rijen, geen afgesneden codes, laatste blok zo hoog als zijn rijen.
- Keuzelijst "Codes per A4": `min-width` en `min-height` 48 px.
- Scanner: de sluitkern ging van 25 naar 15 px (300 dpi), omdat de naam nu ± 1,8 mm van het symbool staat en anders aan het symbool vastgroeide (alleen de meting, niet de print).

### Na ronde 3: GPS-nauwkeurigheid algemeen en anoniem (2026-12-05)

- Test `accuracy-overzicht` (`test/hikes.api.test.js`): zonder afgeronde hikes `{ leeg: true, n: 0, …, banden: [], hikes: [] }`. Met 5 afgeronde hikes (oudste "Oud" met 999 m telt niet mee; "Zonder" heeft alleen fixes zonder accuracy en een leidingfix en telt niet), een actieve en een concept (1000 m, tellen niet), leidingfixes (500 m, tellen niet), fixes zonder accuracy en een tweede team: n = 18, mediaan 8, p75 12, p90 30, p95 60; banden 33/39/17/6/6 %; hikes in volgorde Drie (3, 6, 8), Twee (5, 20, 60), Een (10, 6, 9). JSON bevat geen `teamId`, teamnamen of leidingnamen; `/api/hikes/:id/accuracy` geeft 404; zonder token 401.
- `npm test`: 567/567.
- Ingebouwde browser, testserver op 3001 met eigen database (4 afgeronde hikes met 4 × 300 nep-fixes, een concept met radiusM 8, maxAccuracyM 30, matchToleranceM 25): overzicht toont Speeltuin-hike, Najaarshike, Zomerkamp nacht (oudste niet), 3600 metingen, mediaan 7, p90 18, p95 24, balkjes 36/35/21/8/0 %, advies "nu 30 m — overweeg minstens 36 m", "nu 8 m — overweeg minstens 18 m", "nu 25 m — dat is ruim genoeg". Op 375 × 667 geen horizontaal scrollen (scrollWidth 375), balkjes en advies leesbaar.

### Na ronde 3: GPS-nauwkeurigheid, review ronde 1 (2026-12-05)

- `test/hikes.api.test.js`: hoofdtest uitgebreid met `cumul` (5→33, 10→72, 15→83, 20→89, 25→89, 30→94, 40→94, 50→94, 75…200→100 %), per-hike-cijfers alleen bij ≥ 3 patrouilles ("Een" met 3 teams: 6 / 9; "Twee" (2 teams) en "Drie" (1 team): `null`), 403 met patrouilletoken. Nieuw: volgorde met lege `finished_at` (D, A, dan B op datum) en cache (tweede aanroep leest geen fixes; ander `finished_at` wel).
- `npm test`: 569/569.
- Ingebouwde browser (testserver op 3004 omdat 3001 bezet was door een andere taak; eigen database): "1.200"/"3.600 metingen"; advies bij 30/40/25: "met 30 m gooi je ± 2 % van de metingen weg…", "Afstreepstraal: nu 40 m — dat is ruim genoeg. Let op: …", "Marge …: nu 25 m — dat is ruim genoeg."; bij negeer 10 / marge 60 / straal leeg: "± 29 % … Overweeg 20 m.", marge-waarschuwing, geen straalregel. Alleen `.bh-acc__advies` is aria-live. 375 × 667: scrollWidth 375, alles binnen 346 px, geen "m" losgebroken.

### Na ronde 3: GPS-nauwkeurigheid, review ronde 2 (2026-12-05)

- Nieuwe test: één afgeronde hike met 2 patrouilles → `{ leeg: false, teWeinig: true, n: 2, percentielen null, banden [], cumul [], hikes zonder cijfers }`; hoofdtest en lege test hebben `teWeinig: false`. `npm test`: 570/570.
- Ingebouwde browser 375 × 667 (testserver 3004): "met 30 m gooi je tot 2% van de metingen weg…", straal 40 bij p90 18: "dat is groot: dan telt ook een pad vlak naast het kruispunt. Meestal is 18 m genoeg.", marge 30: "ruim genoeg" + waarschuwing; ongewijzigde adviesregel blijft hetzelfde DOM-element; scrollWidth 375; `role="list"` één keer gezet.

### Na ronde 3: afstrepen aangepast aan de GPS (2026-12-05)

- Nieuw `test/adaptief.test.js` (pure formules): uit/ontbrekende a = vaste waarden; a = 0, 10, 20, 25, 45; rMax 30 en 2·radiusM (radiusM 10 → 20), nooit < radiusM; monotonie 0–60 m; routematch 24/32/36 m; van de route (60, a 30) → nee.
- `test/progress.test.js`: a = 25 op 20 m → hit (uit: niet), a = 5 op 20 m → niet, a = 45 op 29 m → hit, op 32 m → niet, a 60 → nooit; segment met de grootste accuracy; extra bovenop `hitRadiusM`; buiten het voortgangsvenster geen hit.
- `test/offRoute.test.js`: a = 30 op 60 m → geen melding (uit: wel); a = 5 op 60 m → wel.
- `test/adaptief.tracking.test.js`: **uit = exact oud gedrag**: 3 ruisige runs over de demoroute (wisselende accuracy 4–40 m, 5 % 60 m) geven dezelfde SHA-256-vingerafdruk van hits + klokacties als vastgelegd met de code van vóór de wijziging (a7e1706), zonder instelling én met `gpsAdaptief: false`. Aan: zie de review-sectie hieronder (de eerdere claim "hoogstens 1 hit minder" gold alleen voor seeds 1–3 en is vervangen). Ingest: a = 25 op 20 m → hit (uit: niet), a = 5 → niet; a = 45 op 33 m → niet; checkpoint ver vooruit → geen hit.
- `test/checkpoints.api.test.js`: `gpsAdaptief` ontbreekt bij een nieuwe hike, 'ja' → 400, true/false → 200, ook bij een actieve hike.
- `npm test`: 585/585.
- `scripts/replay-hike.js` op een nep-DB (demoroute, patrouille A a ≈ 3–7 m, B a ≈ 15–35 m): zonder instelling A 105 / B 101 hits, met `--settings '{"gpsAdaptief":true}'` A 105 (identieke tijden) / B 105; geen fouten.
- Ingebouwde browser, testserver 3001 met eigen database: schakelaar "Afstrepen aanpassen aan de GPS" in de groep GPS-nauwkeurigheid, 375 × 812 tikdoel 48 px hoog, geen horizontale scroll; aanzetten + "Instellingen opslaan" → server `gpsAdaptief: true`, na herladen aangevinkt; op desktop (1024 px) uit + opslaan → `false`.

### Na ronde 3: afstrepen aangepast aan de GPS, review ronde 1 (2026-12-05)

- Nieuwe/aangepaste tests: niet gematchte fix (a = 37, 110 m vóór het checkpoint, binnen de tijdpoort) → geen hit, uit en aan (faalt zonder de fix); detectHits zonder venster → geen extra; segment met geïnterpoleerde accuracy (midden a 15 → hit op 19 m; dichtste punt bij de nauwkeurige prev → geen hit); rMax 25 (a 45: 24 m hit, 27 m niet; radiusM 25/40 → geen extra); `routeStatus` op/van/onzeker; offRoute: onzekere fix tussen zekere fixes zet de teller niet terug, en start hem niet; terugval-start: hit alleen door adaptief start de klok niet, starttijd gelijk aan uit (faalt zonder de fix).
- Statistische eis (vervangt "hoogstens 1 minder"): 20 vaste seeds, ruismodel van de test (a 4–40 m, 5 % 60 m, σ = a/1,5): uit goed 1959, te vroeg 85, te laat 0; aan goed 2012, te vroeg 66, te laat 0. Zonder I1-fix was aan 1983 / 90 (de test faalt dan).
- Uit = exact oud gedrag: vingerafdrukken van a7e1706 ongewijzigd groen.
- `npm test`: 595/595 (inclusief de tests van de vergelijkingsopdracht die in dezelfde checkout staan).
- Replay nep-DB: uit A 105 / B 101, aan A 105 (identiek) / B 105; klokstart B in beide 10:01:28.
- Ingebouwde browser 375 × 812, testserver 3001: info-venster "Afstrepen aanpassen aan de GPS" opent en past binnen de breedte (tekst: tot 25 m of de eigen afstreepstraal, rotonde hoogstens 10 m extra); schakelaar 48 px, geen horizontale scroll; aan + opslaan → `gpsAdaptief: true`.

### Na ronde 3: afstrepen aangepast aan de GPS, review ronde 2 (2026-12-05)

- N1: `telt(seq)` weggehaald (terugval-start als bb44873). Test vervangen: 20 vaste seeds, telefoon pas op 300 m aan → klok start altijd, aan nooit > 8 s later dan uit; gemeten verschil aan − uit: 18 × 0 s, 1 × −4 s, 1 × −140 s. De eerdere VALIDATION-regel "starttijd gelijk aan uit" gold alleen voor één testgeval.
- N3: test `offRoute`: 6 min onzeker na de laatste zekere fix (= 2 × 3) → melding loopt door (n 2); 7 min → reeks voorbij; zonder nieuwe fixes blijft sinceAt staan.
- N2: info-tekst aangepast (beheer.ids-test groen).
- Uit = oud gedrag: vingerafdrukken a7e1706 groen. 20-runs-telling ongewijzigd (uit 1959/85/0, aan 2012/66/0).
- `npm test`: 596/596.

### Adaptief afstrepen: vergelijkingstest (2026-12-05)

Gemeten op commit 4cb3914 met `node scripts/vergelijk-adaptief.js --seeds 30 --seeds-b 10 --seeds-c 15 --db <kopie>`. Het script draait in-process de echte tracking en alertLoop, elke run met dezelfde fixes uit en aan; de helpers worden getest in `test/vergelijk-adaptief.test.js`. Hieronder staan alleen totalen: geen echte GPS-data, namen of coördinaten.
- **Synthetisch** (demoroute Abcoude, 6 looppaden × 9 GPS-ruismodellen × 30 seeds = 2160 patrouille-runs per stand, met grondwaarheid: gepasseerd ≤ 10 m, niet gepasseerd > 30 m):
  - Gemist: 13,4 % → 9,5 %. Vals afgestreept: 60 → 105 (3,2 % → 5,5 %).
  - Valse "van de route"-meldingen: 30 → 4, terechte 183 → 178, gemiste episodes 0 → 0.
  - Rekentijd: ± 0,5 ms per fix, bij uit en aan.
- **Goede GPS** (3–6 m), en GPS met een te lage gemelde accuracy (bos, vaste 4 m) of losse uitschieters: uit en aan geven identieke of vrijwel identieke uitkomsten. Een goede telefoon in een gemengde hike heeft dus geen nadeel.
- **Slechte GPS (15–30 m)**:
  - gemist ± 20 % → ± 8 %;
  - vals afgestreept bij afsnijden 3 → 7 en bij een parallel pad op 15–40 m 8 → 19 (van 42);
  - klokstart binnen ± 30 s 60 % → 40 % (pad 1). Oorzaak: cp 0 ligt 38 m van de start; "aan" streept het al af tijdens het wachten en de terugval-start start de klok te vroeg (gepaard 13 × slechter, 2 × beter);
  - "aan" mist ook checkpoints die "uit" wel afstreept (G2 49–88, G3 12–30 per 30 runs), vooral door de ruimere routematch (zonder adaptieve match bij G2 pad 1: 27 → 3).
- Kanttekeningen: het totaal hangt af van de mix van modellen (G2 telt dubbel via G6). "Goede telefoon geen nadeel" volgt uit de formule en is alleen op totalen gecontroleerd. Het parallelle pad heeft maar 42 niet-gepasseerde checkpoints; valse hits tot ± 60 m via de "before"-regel. In G0–G3 klopt de gemelde accuracy precies (het beste geval voor "aan"); een te pessimistische accuracy is niet getest.
- **Echte hikes 1 en 2**: identiek, op één extra hit bij "aan" na (patrouille 3 van hike 2). Die is waarschijnlijk terecht: de segmentregel over een gat van 206 s tussen twee fixes op de route, op 16,0 m van het checkpoint; met "uit" streept hetzelfde segment seq 33–35 af. De replay speelt geen handmatige klokacties af, dus klok en meldingen van deel B zijn niet die uit productie. Op verslechterde echte sporen zie je hetzelfde beeld als synthetisch.
- **Gevoeligheid** (± 50 %): minder missen kost altijd meer vals afstrepen. Met rMax 16,8 m is er geen extra vals afstrepen, maar ook weinig winst (± 20 m is niet gemeten). Met een niet-adaptieve routematch: 8,1 % gemist en 27 vals (basis 7,3 % / 39, uit 10,4 % / 15).
- **Beperking**: een fix zonder accuracy wordt al bij binnenkomst weggegooid (`cleanFixes`), dus het model met null-accuracy test alleen "minder fixes".
- **Advies**: standaard uit laten. Aan alleen bij bekende slechte telefoons, niet in de wedstrijdmodus. Afstemopties: routematch niet adaptief, k 0,5 of een lagere rMax.
- `npm test` is groen.

## Ronde 4 — Taak 1: klokstart-fix bij slechte GPS (2026-12-06)
- `node --test test/klokstart.test.js`: RED vóór de wijziging 5 van 7 falend (de 2 tests "zoals nu" slaagden), na de wijziging 7/7.
- `npm test`: 602/603. De ene fout is `test/adaptief.tracking.test.js` › "gpsAdaptief uit = exact het gedrag van vóór de wijziging": een vingerafdruk (hits + kloktijden) van vóór opdracht D. Hits zijn identiek (alle 3 seeds); alleen de starttijd van seed 1 (+10,7 s, dichter bij het ware passeren) en seed 2 (+0,5 s) verschuift. Niet aangepast, open punt (zie rapport).
- `scripts/vergelijk-adaptief.js --seeds 30 --deel A`, klokstart binnen ± 30 s, paden 1–5 (pad 6 = telefoon pas onderweg aan, heeft geen startpassage en staat vóór en na op 0 %):

| model | uit vóór | uit na | aan vóór | aan na |
|---|---|---|---|---|
| G0 goed | 100 % | 100 % | 100 % | 100 % |
| G1 gemiddeld | 98,8 % | 96,8 % | 97,6 % | 96,8 % |
| G2 slecht | 57,2 % | 83,4 % | 38,4 % | 82,2 % |
| G3 heel slecht | 14,6 % | 46,0 % | 14,0 % | 46,0 % |

  Incl. pad 6 (zoals het script ze optelt, 180 runs): G0 83,3 → 83,3 %; G1 82,2 → 80,6 %; G2 47,8 → 69,4 % (aan 32,2 → 68,3 %); G3 12,2 → 38,3 %. G1 pad 5 daalt van 100 naar 90 % (3 van 30 runs), verklaard: de pauze ligt ver van de start en speelt geen rol. De demoroute loopt langs de rand van de startcirkel (ware afstand 33 m bij s = 35 m, 35–38 m tot s ≈ 70 m; cp0 op 38 m, cp1 op 44 m). Met gecorreleerde G1-ruis (accuracy 13–15 m → mS 3–5 m) komt de eerste "zeker buiten"-fix pas rond s ≈ 75–85 m en is lastIn een ruisige fix die terug in de cirkel viel: start 33–42 s te laat (3 seeds: oud −5/+12/−7 s, nieuw +38/+42/+33 s). Pad 1 bleef 29 van 30; de 3 runs in pad 5 zijn een toevalscluster (eigen random stream per pad). G1 ≥ 95 % blijft gehaald; het effect geldt alleen voor routes die langs de rand van de startcirkel lopen.
- Replay hike 1 en 2 (kopie van de productiedatabase): 5 teams: 4 starttijden gelijk (0 s), 1 team heeft vóór en na geen start.
- `scripts/simulate.js` (demoroute, 2 patrouilles, speed 20, lokale server poort 3001): beide klokken lopen 261 s = de hele wandtijd, dus start bij het verlaten van de startcirkel zoals verwacht.

## Ronde 4 — Taak 2: telefooncheck (2026-12-06)
- Unit: `test/telefoonCheck.test.js` 9/9 (grenzen 0,20/0,21, laden, fps 30 iOS / 60 / geen iOS, stilstaan elke 40 s niet traag, 150 m elke 20 s traag, verborgen nooit, B1-teksten, vervallen na 5 min). TDD: eerst rood (module ontbrak), daarna groen.
- API (`test/patrol.api.test.js`, +2): `telefoon` van team en leiding komt in het `location`-event en in `/live`; alleen echte `true` telt; onbekende velden weg; zonder veld blijft de laatste vlag staan; ongeldig veld genegeerd; geen kolom in `fixes`. Eerst rood (2 fail), daarna 14/14.
- `npm test`: 613/614, enige fout = de bekende goudtest `gpsAdaptief uit = exact …`.
- Browser (ingebouwd, 375 × 812, lokale server :3001, testdata in de scratchpad):
  - Patrouille (`?fakegeo=1`): checklist met drie regels vóór "Start tracking", Sluiten 48 px hoog, Start 64 px. Nep-batterij 15 %, `__fakeIos`/`__fakeFps = 30`, `__fakeGeoMs = 20000` + `__fakeGeoStap = 5`: batterij- en iPhone-melding direct, "traag" na ± 45 s. Opladen (`chargingchange`), fps 60 en GPS elke 1 s: alle drie vlaggen uit, geen meldingen meer. Server-`/live` gaf de vlaggen met `resterendMs` ± 285 s.
  - Leiding: zonder "Deel mijn locatie" geen check (`__telefoonCheck` null, geen meldingen). Aan zonder Battery API: geen fout (`error`/`unhandledrejection` leeg), checklist zwevend (12, 72, 351 × 234 px, Sluiten 48 px), iPhone- en traag-melding. Uit: check gestopt, meldingen weg. Met nep-batterij 15 %: batterijmelding; niveau 50 %: weg.
  - Teampaneel: "Telefoon: let op (locatie komt traag binnen)" bij Rood. Pop-up van een andere leidingstip: "Telefoon: let op (batterij bijna leeg)" (schermafdruk alleen in de scratchpad).
- Fixronde 1 (review): fps-meting alleen op een iPhone, als steekproef (één venster van 2 s per 45 s en na zichtbaar worden), vermoeden pas na twee vensters op rij 25–35 beelden/s (`energieUitVensters`, unit-test). Browser (375 px, rAF nagebootst omdat het paneel op de achtergrond staat): zonder iOS 0 rAF-aanroepen van de meting; met iOS één venster (86 frames), daarna 0 aanroepen tot het volgende venster; na het tweede venster op 30 de iPhone-melding, na een venster op 60 weg. `npm test` 615/615.

## Ronde 4 — Taak 3: simulatiebank (2026-12-06)
- `node --test test/simulatie.test.js` 8/8 (na fixronde 1, + test: grondwaarheid klok/van de route los van variant-instellingen) (fixtures 15–25 cps en gesloten 4–6 km; ruis T2 binnen de band per omgeving, 10 000 trekkingen; pad 3 over een echte weg 15–60 m naast de route in 6 van 7 gebieden; pad 7 ≤ 12 m; zelfde seed → zelfde fixes en grondwaarheid voor uit en aan; verzendgat → dezelfde fixes in één latere batch, server slaat ze allemaal op; draaiBank reproduceerbaar). `npm test` 623/623.
- Volle bank (7 × 5 × 8 × 20 seeds, uit en aan, 2 × 5400 meegetelde runs), 6 werkers: **1094 s (18,2 min)** na fixronde 1 (eerdere runs 1051 en 1065 s). `--snel` (7 gebieden × T1–T3 × 8 paden × 1 seed): **35 s**.
- `scripts/vergelijk-adaptief.js --seeds 3 --deel A` vóór en na: JSON deel A identiek op de rekentijd per fix na; markdown alleen verschil in de kolom ms/fix.
- PBF lezen (eenmalig, 3 passes: knopen+wegen+relaties / lidwegen / ontbrekende knopen), voor O6.1:

| provincie | MB | pass 1 | pass 2 | pass 3 |
|---|---|---|---|---|
| Utrecht | 95 | 3,8 s | 1,1 s | 1,9 s |
| Gelderland | 187 | 6,2 s | 1,6 s | 2,7 s |
| Zuid-Holland | 203 | 7,6 s | 1,9 s | 3,1 s |
| Limburg | 96 | 2,9 s | 1,0 s | 1,4 s |
| Drenthe | 61 | 2,0 s | 0,5 s | 0,8 s |

- Fixronde 1: Zuid-Limburg naar het Vijlenerbos (66 % holle weg/hellingbos langs de route, was 7 %); Rotterdam 11 % hoogbouw (25 % niet haalbaar binnen de route-regels). Aandelen per gebied in `test/fixtures/omgevingen/LEESMIJ.md`.
- Fixtures samen 2,4 MB (≤ 12 MB). Geen echte hikedata in fixtures of rapport.
- Rapport: `docs/onderzoek/2026-12-06-simulatiebank-basis.md`.

## Ronde 4 — Taak 4 (nauwkeurigheidskaart)
- `npm test` 633/633; nieuw: `test/nauwkeurigheidKaart.test.js` 5/5, `test/nauwkeurigheid.api.test.js` 5/5 (privacy: sleuteltest op alle sleutels, vak met 2 bijdragen en 40 metingen onzichtbaar; 401/403; dubbel verwerken; lopend/concept; verwijderen; inhalen; migratie op een oude database).
- Eigen kopie van de productiekopie (origineel niet gewijzigd), inhalen:
  - hike 1: 103 ms, hike 2: 190 ms (≤ 5 s); tweede keer inhalen: 0 hikes;
  - 142 vakken, 1549 metingen; bijdragen per vak: 1 → 75, 2 → 29, 3 → 14, 4 → 24 vakken;
  - **zichtbaar: 9 vakken** (alle 9 met "gemeten");
  - opvragen `kaart()`: 0,3 ms gemiddeld over 20 keer (≤ 200 ms).
- Opstarten van de server (`PORT=3001`, eigen `DATA_DIR` met een kopie): migratie zonder fouten, log "2 hike(s) verwerkt in 307 ms".
- In hike 2 is de klok pas na de laatste fix gestart en gestopt; zonder terugval (zie DECISIONS) leverde die hike 0 metingen op.
- Fixronde 1 (achtergrond, kopie opnieuw): hike 1 100 ms, hike 2 215 ms in totaal (met pauzes); **langste blokkade door één patrouille 88 ms** (1682 fixes). Schatting 150 patrouilles × 4 uur (± 4800 fixes per patrouille, ongeveer lineair): ± 250 ms per patrouille als langste blokkade, ± 40 s totale rekentijd op de achtergrond; `POST /finish` wacht daar niet op. Na hernummeren bij verwijderen wordt een nieuwe hike met hetzelfde id wel verwerkt (test).

## Ronde 4 — Taak 5 (pagina nauwkeurigheidskaart)

- `npm test` 639/639 (nieuw: `test/mediaanBand.test.js` 4 tests; `p` in de sleuteltest en `celVoorApi`; pagina in `test/pages.test.js`).
- Lokale server poort 3001 op een kopie van de productiedatabase (scratchpad): inhalen verwerkte 2 hikes; API gaf 9 zichtbare vakken (p 3–4), allemaal met "gemeten".
- Ingebouwde browser, 375 × 812: 9 vakken zichtbaar, echte tik op een vak geeft "± X m nauwkeurig (mediaan), N metingen van 4 patrouilles", schakelaar zet `aria-selected` om en kleurt de vakken opnieuw, horizontale scroll 0, geen tikdoel < 48 px (kaartknoppen 48 px).
- Desktop (883 px breed): idem; menu toont "Nauwkeurigheidskaart" met `aria-current=page`, links 48 px hoog.
- Beheer (concepthike op de kopie): knop "Bekijk de nauwkeurigheidskaart" 261 × 48 px.
- Zonder token → doorgestuurd naar `/`. Lege database: "De kaart bestaat uit 0 afgeronde hikes." en "Nog te weinig gegevens. Na een paar hikes vult de kaart zich."; 0 vakken.

## Ronde 4 — Taak 6: risicocheckpoints (2026-12-06)
- `node --test test/risicoscore.test.js` 7/7 (bos, bosrand, open plek, open, hoogbouw 30/60 m, bebouwing, eigen kaart; variant `risico`: niet-opsombaar, patch past, 20 m naast een hoog-risico-checkpoint telt wel, bij `uit` niet — met de straalverhoging weggehaald faalt die test).
- Import-meting (kopie van `server/` met ruimere selectie, scratchpad): Utrecht 53,3 → 72,2 MB (bos/heide) → 326,5 MB (gebouwen), 9,4 → 11,2 → 32,3 s; Drenthe 39,2 → 62,6 → 191,2 MB, 6,4 → 10,1 → 18,3 s.
- Volle bank `uit,aan,risico` (5400 runs per variant, 6 werkers): 1666 s. Risico: gemist 4,53 → 3,61 % (−20 %), vals gelijk, T1/T2 −0,53 pp. Rapport: `docs/onderzoek/2026-12-06-risicocheckpoints.md`.
- Echte hikes (eigen kopie van de productiekopie): 2 hikes, 171 checkpoints, 4389 fixes; alleen totalen in het rapport.

## Ronde 4 — Taak 7: parallelle-wegencheck (2026-12-06)
- `node --test test/parallelCheck.test.js` 11/11 (gang-regel: stoep + rijbaan, weg op 30 m, kruisende weg, grenzen 12 m/20°; check met en zonder gang; zonder wegennet terugval; variant `parallelCheck`: niet-opsombaar, patch past, naast een kruispunt met zijweg dichterbij geen hit waar `aan` wel afstreept). `npm test` 657/657.
- Volle bank `uit,aan,parallelCheck,parallelCheck+gang` (5400 runs per variant, 6 werkers): 2214 s. Gemist 4,5 → 3,9 (aan) / 4,0 / 4,0 %; vals 0,2 → 0,0 (aan) / 0,2 / 0,2 per 100. Meetlat niet gehaald.
- Kosten: `node --expose-gc scripts/onderzoek/parallelCheck-meting.js`: p50 10–17 µs, p95 ≤ 22 µs per fix, 0,4–2,1 MB, opbouwen 3–32 ms per gebied. Rapport: `docs/onderzoek/2026-12-06-parallelle-wegen.md`.

## Ronde 4 — Taak 8: HMM over het wegennet (2026-12-06)
- **Tests:** `node --test test/hmmAfstrepen.test.js` 4/4:
  - rijbaan naast de stoep → zelfde gang en een hit;
  - 100 m weiland niet naar een weg op 80 m (wel zonder offroad);
  - zonder wegennet `null`;
  - adapter met een triviale regel = exact de telling van de bank.
- **Volle bank** (5600 runs, 3 werkers op lage prioriteit, 3792 s):
  - gemist `uit` 4,53 % → `hmm+gang+offroad` 1,18 % achteraf en 1,23 % live60;
  - vals 0,22 = 0,22;
  - `hmm` en `hmm+gang` vals 15,5 per 100.
- **Gevoeligheid en OSM-fout:** deelset van 5 seeds (1871 s).
- **Rekentijd** (`hmm-meting.js`, op lage prioriteit): live ≤ 0,08 ms per fix gemiddeld; achteraf 20–28 s per hike van 4 uur met 150 patrouilles.
- **Echte hikes** (kopie): 29 hits alleen bij HMM (14 in een GPS-gat, na de fix van de gat-toets), 5 alleen bij de replay.
- **Aanvulling `uit ∪ hmm+gang+offroad`** (uit `vol.json`): gemist 0,51 %, vals 0,36 per 100 (+0,13; −0,00 tot 0,27).
- **Rapport:** `docs/onderzoek/2026-12-06-hmm-wegennet.md`.

## Ronde 4 — Taak 9: achteraf corrigeren (2026-12-06)
- `node --test test/achteraf.test.js`: 7/7 (deterministisch; handmatige overrides blijven; achterafUitDb leest de database; goed spoor = live, synthetisch en op de bank; smoother; kans m3; variant c).
- Volle bank: `node scripts/onderzoek/achteraf-bank.js --seeds 20 --werkers 6 --json <scratchpad>/t9/vol.json`, 5600 runs (5400 tellen mee), 3590 s. Per ongeluk twee keer tegelijk gestart (zelfde seeds → gelijke uitkomsten); `vol.log` is daardoor door elkaar geschreven en de `ms` in `vol.json` zijn te hoog. Rekentijd daarom uit `<scratchpad>/t9/meting.json` (`achteraf-meting.js`, één thread): m1 1,6 s, m3 0,8 s per hike van 150 patrouilles × 4 uur.
- Tabellen: `<scratchpad>/t9/vol.md`. Echte hikes (kopie): `<scratchpad>/t9/echt.json`, alleen aantallen.
- Rapport: `docs/onderzoek/2026-12-06-achteraf-corrigeren.md`.
- Fixronde 1: `node scripts/onderzoek/achteraf-rapport.js <scratchpad>/t9/vol.json --meting … --hmm-meting …` → `<scratchpad>/t9/vol-fix1.md` (cK+/cK−/a+ afgeleid). a+ m1 tegen c+ m1: gemist 819 tegen 1286 van 109 440, vals 2 tegen 10 van 4470. Echte hikes opnieuw: 341 team-checkpoints (`<scratchpad>/t9/echt.json`). De meting `meting.json` liep terwijl de bank draaide (voorzichtige schatting). Testfout gevonden: de test gebruikte een niet-bestaand gebied (`weiland`) dat door `.catch` verborgen bleef; nu `krimpenerwaard`.

## Ronde 4 — Taak 10: andere mogelijkheden (2026-12-07)
- `node --test test/andereMogelijkheden.test.js`: 4/4 (samenvoegen deterministisch; liegt-regel laat de slechte fix vallen; kalibratiefactor ≈ 2 bij synthetische ruis en begrensd op [0,5; 3]; adapter-identiteit: triviale variant = telling van de bank).
- Volle bank: `node scripts/onderzoek/andere-bank.js --werkers 6 --json <scratchpad>/t10/vol.json`, 5600 runs (5400 tellen mee), 8848 s; halverwege beperkt tot 4 kernen op lage prioriteit (alleen looptijd). Tabellen: `<scratchpad>/t10/rapport.md` (`andere-rapport.js`).
- Rekentijd apart, één thread, lage prioriteit, geen bank actief: `node scripts/onderzoek/andere-meting.js` → `<scratchpad>/t10/meting.json`: mediaan 0,17–0,31 ms per fix, max 0,82 ms.
- Uitkomst: geen variant haalt criterium 1 (beste `mix samen` −23 %, en die faalt op vals); kalibratie ± 0. Rapport: `docs/onderzoek/2026-12-06-andere-mogelijkheden.md`.

## Ronde 4 — Taak 11: eindrapport nauwkeurigheid (2026-12-07)
- Geen nieuwe bankrun. Totaalcijfers en ✔/✘ overgenomen uit de rapporten van taak 3 en 6–10; per omgeving uit `<scratchpad>/t3|t6|t8|t9|t10` (`vol.md`, `vol-fix1.md`, `rapport.md`) en het rapport van taak 7.
- Ontbrekende cijfers per omgeving: `node scripts/onderzoek/eindtabel.js <scratchpad>/t8/vol.json --varianten "uit,hmm+gang+offroad live60" --unie "uit+hmm+gang+offroad live60"` en `node scripts/onderzoek/eindtabel.js <scratchpad>/t9/vol.json --afleiden --varianten "…"` (uitvoer `<scratchpad>/t11-t8.md`, `t11-t9.md`).
- Controle van de telling: c+ m1, cK+ m1 en a+ m1 per omgeving gelijk aan `t9/vol-fix1.md`; m2 live30/live120 gelijk aan hmm+gang+offroad live30/live120 in `t8/vol.md`; `uit` gelijk aan taak 3.
- `node --test test/eindtabel.test.js`: 2/2 (unie van hits; gemist/vals per gebied op een mini-fixture).
- Rapport: `docs/onderzoek/2026-12-07-eindrapport-nauwkeurigheid.md`.

## Ronde 4 — Taak 12: adaptief afstrepen alleen met HT_GPS_ADAPTIEF=1 (2026-12-07)
- TDD: `test/adaptiefVlag.test.js` eerst geschreven. RED (alleen `gpsAdaptiefToegestaan` aanwezig): 1/5 groen, 4 rood (afstrepen, van de route, `functies`, opslaan). GREEN na de poort: 5/5.
- Getest via de services (niet de pure logica): zonder vlag zelfde hits als uit en wel een melding "van de route" (a = 30 op ≈ 60 m); met vlag de extra hit (a = 25 op 20 m) en geen melding; `functies.gpsAdaptief` false/true; zonder vlag blijft een opgeslagen `true` staan bij opslaan van andere instellingen én bij een meegestuurde `false`.
- Bestaande tests die adaptief gedrag verwachten krijgen de vlag (verwachtingen ongewijzigd): `test/adaptief.tracking.test.js` (hele bestand), `test/checkpoints.api.test.js` ("Na ronde 3: instelling gpsAdaptief …", gezet en teruggezet).
- Simulatiebank: `node scripts/simulatie/run.js --snel --werkers 4 --json …` vóór en na de wijziging: alle resultaten (`uit` én `aan`, per gebied/klasse/pad/seed) identiek; verschil alleen in rekentijd (`ms`), `commit` en `cmd`. `aan` ≠ `uit` zoals voorheen (bv. zuid-limburg T3 gemist 10,9 → 0,8 %). 48 s, lage prioriteit, 4 werkers.
- `docker-compose.yml` zet de vlag niet (alleen `env_file: .env`; ook `.env` bevat geen `HT_GPS_ADAPTIEF`).
- Volledige suite (`laag.mjs`, `--test-concurrency=4`): 679/679 groen. Cacheversie `ht-shell-v49` → `v50` (beheer.html en beheer.js gewijzigd).
- Browsercontrole op 375 px (controller, ingebouwde browser, lokaal :3001 met eigen DATA_DIR): zonder vlag staat de rij "Afstrepen aanpassen aan de GPS" op `display:none` en geeft `GET /api/hikes/1` `functies.gpsAdaptief=false`; met `HT_GPS_ADAPTIEF=1` is de rij zichtbaar (label 48 px hoog, 267 px breed, past binnen 375 px) en `functies.gpsAdaptief=true`. Server daarna gestopt.

## Ronde 4 — eindreview fixgolf (2026-12-07)

- RED: 3 nieuwe tests faalden vóór de fix (`band 0 … "5 m of beter"`, `gpsTraag: stilstaan met één verre uitschieter`, `meldingTeksten: … 5 %`); de test "echt traag lopen met nauwkeurigheid" was al groen (blijft gelden).
- GREEN: `test/telefoonCheck.test.js` + `test/mediaanBand.test.js` 18/18.
- Volledige suite (lage prioriteit, `--test-concurrency=4`): 683/683 groen.
- Legenda: kop "Legenda: hoe nauwkeurig de helft van de metingen was", banden "5 m of beter" … "meer dan 50 m (onnauwkeurig)" plus grijs blok "Nog niet gemeten langs de weg" (zie deel 2: `--lijn-sterk`; `--stil` bestond niet). Browsercontrole op 375 px door de controller.
- `HT_GPS_ADAPTIEF`-waarschuwing in `docs/DEPLOY.md` en `.env.example`; controle `docker compose exec hike-tracker printenv HT_GPS_ADAPTIEF` (moet leeg zijn). Cache `ht-shell-v51`.

### Fixgolf deel 2 (2026-12-07)
- RED: 4 nieuwe tests faalden (schuivend venster met uitschieter: `true` op t = 270 s; uitschieter als oudste punt; lopen met 75 s nooit gemeld; batterij "(0 %)"). GREEN: `test/telefoonCheck.test.js` + `test/mediaanBand.test.js` 23/23 (eerder hier onjuist "18/18").
- Eerste melding bij lopen 4 km/u (ruis ± 10 m, accuracy 10–25 m), 20/30/45/60/75/90 s tussen updates: 100/90/135/120/150/180 s.
- Grijs: `--lijn-sterk`, kaartvulling 0,25 en legendablok `color-mix(… 25 %, transparent)`. Cache `ht-shell-v52`.

### Fixgolf deel 3 (2026-12-07)
- RED: 2 nieuwe tests faalden (30/30/90/30… s: melding viel even weg; 10 willekeurige loopjes 15–90 s: 22 aan→uit). GREEN: `telefoonCheck` + `mediaanBand` 25/25.
- 200 loopjes × 30 min, aan→uit (deel 3 / vóór eindreview): 15–90 s 31/23, 30–90 s 11/9, 20–60 s 0/0, 40–80 s 2/2. Uitschieterproef: 0 valse meldingen. Vaste gaten ongewijzigd.
- `color-mix` (legendablok) vraagt Safari ≥ 16.2; dat geldt al voor `app.css`/`bospad.css`, dus geen nieuwe eis. Cache `ht-shell-v53`.

## Ronde 5 — Task 3 (QR: beheer, QR-blad, scanpagina, leiding) — 2026-12-07
Lokaal `PORT=3001` met een verse testmap (testhike "Testhike QR" op de demoroute, teams Rood/Geel/Blauw met testcodes, geen echte data); ingebouwde browser op 375 × 812.
- Beheer: QR aanzetten, "Eén code" → waarschuwing letterlijk zichtbaar; opslaan → `settings.qr` klopt, chip "Aan"; voorstel minimale looptijd 70 min (7,2 km). Tikdoelen in de sectie allemaal 48 px; sectie 351 px breed. "Nieuwe codes maken" → vraag "…Oude afgedrukte codes werken daarna niet meer." → oude code daarna 403 "Deze code is niet geldig.".
- QR-blad: één code → "Start en finish" + uitleg; twee codes → Start en Finish; wisselcode/leiding scant aan → alleen Start + "Finishen gaat via de leiding".
- Scannen uitgelogd: formulier "Patrouillecode" → inloggen → precies één nieuwe poging → "Gestart om 03:52". (Eerst "Deze patrouille doet niet mee…" omdat de testteams bij activeren nog niet aangemeld waren; na "alle aanzetten" goed.)
- Opnieuw scannen (één code, minimale looptijd 70 min) → "De finish telt pas na 70 min."; minimale looptijd uit → "Gefinisht om 03:52. Jullie tijd: 0:00".
- Wisselcode met verlopen tijdvak (t − 2 en t − 3) → "Deze code is niet geldig." + "De finish-code wisselt elke 30 seconden. Scan de code bij de leiding opnieuw."
- Patrouille (Geel, klok loopt, leiding scant aan): knop "Mijn finish-code" (48 px) → QR op wit volledig scherm met "Laat deze code scannen door de leiding bij de finish." (ook leesbaar in het nachtthema na fix).
- `team`-code door leiding: "Patrouille Geel finishen?" → Ja → "Gefinisht om 03:54. Tijd: 0:01", knop "Naar de live kaart".
- Leiding: "Finish-code tonen" (menu, 48 px) → volledig scherm, aftelling "Nog 11 s geldig" → loopt af, na het tijdvak nieuwe code ("Nog 24 s geldig", andere QR). Klokbron in het klassement: "Gestart: 03:52 (QR-scan) · Gestopt: 03:52 (QR-scan)", "(leiding: Testleider)"; "(GPS)" alleen in de unittest.
- Meldingen: "Blauw: scan op afstand (± 49828 m)" en "finish-scan te vroeg" in de lijst (teller 3, ook realtime met pop-up); "Gezien" haalt hem weg (teller 2).
- Tests: `test/scan.page.test.js` RED (module ontbreekt) → GREEN 8/8; `npm test -- --test-concurrency=4` 720/720. Cache `ht-shell-v55`.
- Fixronde 1 (review, verse testmap, 375 px): team-code zonder token → "Log in als leiding" → leidinglogin → "Patrouille Geel finishen?" → twee keer op Ja getikt → "Gefinisht… Tijd: 0:00", in `/scans` precies één scan (`team:gefinisht:leiding:…`). Nep-teamtoken van hike 99 + startlink hike 1 → eerst het patrouilleformulier, na inloggen "Gestart om 04:03" en het token hoort bij hike 1. Locatie zonder opgeslagen waarde: één keer gevraagd. Uitkomst "let-op": volle rand + `--let-op-zacht` (geen zijbalk). `scan.page` 10/10, volledig 722/722.

## Ronde 5 — Task 4 (landgebruik in de kaartdata) — 2026-12-07
- Tests: `test/landgebruik.test.js` RED (`no such table: vlak`; soortVan-test al groen omdat de functie letterlijk is overgenomen) → GREEN 7/7; `test/osmLocal.test.js` aangepast (tabel `vlak` erbij). `npm test -- --test-concurrency=4` 728/728.
- Meting heel Nederland (`netherlands-latest.osm.pbf` + `.poly` van Geofabrik, `node server/osm-import.js` naar een scratchpad-DATA_DIR, zelfde meetscript):
  - vóór: 181 s, piek 565 MB, `osm.db` 769 MB;
  - na, zonder vereenvoudiging: 217 s, piek 1068 MB, `osm.db` 1648 MB (+879 MB: boven de grens);
  - na, met vereenvoudiging (< 200 m² weg behalve hoogbouw, ring 2 m): **207 s, piek 1057 MB, `osm.db` 1124 MB (+355 MB)** — binnen de grens (≤ 1369 MB, ≤ 362 s).
  - `vlak` per soort: bos 510 374, water 263 966, bebouwing 151 461, heide 44 159, hoogbouw 8 900 (samen 978 860; 767 881 weggelaten).
  - `vlakkenRond` in heel Nederland: ± 12 ms per opzoeking (straal 50 m), ± 0,4 s bij de eerste opzoeking.
- Fixtures: `maak-fixtures.js --alleen abcoude` met de oude code (worktree van 4aa0a06) en de nieuwe code op dezelfde invoer: uitvoer byte-gelijk. Hij wijkt af van de gecommitte fixture (nieuwere OSM-data), dus de gecommitte fixture is teruggezet; `git status` schoon voor `test/fixtures`.
- Productie-`osm.db` en Docker niet aangeraakt.

## Ronde 5 — Task 5 (risicocheckpoints en risicostraal) — 2026-12-07
- Tests: `test/risico.test.js`, `test/risico.api.test.js` en de nieuwe test in `test/tracking.test.js` RED op f74349c (7 falend: module `server/logic/risico.js` ontbreekt, `risicoStraal` onbekend, geen extra straal) → GREEN 5/5, 5/5, 51/51. `npm test -- --test-concurrency=4` 739/739.
- Gelijkheidstest: alle checkpoints van de 7 bankgebieden hebben in `server/logic/risico.js` dezelfde kenmerken, klasse en redenen als `scoreGebied` uit het prototype.
- Speeltuin-controle (84 checkpoints):
  - prototype `node scripts/onderzoek/risicoscore.js speeltuin --pbf <scratchpad>/provincies`: hoog 0, midden 84 (bebouwing), laag 0 — gelijk aan ronde 4;
  - app (`bepaalRisico` met de lokale `osm.db` mét `vlak` van Task 4, alleen lezen): hoog 0, midden 84 (bebouwing), laag 0, onbekend 0. Gelijk; ± 0,85 s voor alle 84.
- Browser (lokaal `PORT=3001`, verse testmap met een kopie van de `osm.db` met `vlak`, testhike met de Speeltuin-GPX, 375 × 812): "Kruispunten berekenen" → 91 kruispunten, alle midden (bebouwing); één los testcheckpoint in een bos → hoog ("onder bomen"). Boven de kaart "1 checkpoint met hoog risico (straal +10 m)"; hoog-marker met dubbele ring in `--fout`, midden met dunne ring in `--let-op`; pop-up "Risico: hoog — onder bomen"; lijst "Risico per checkpoint (92)" met chip en dezelfde tekst. Schakelaar "Ruimere straal bij hoog risico (+10 m)" staat aan; label, lijstregels en samenvatting 48 px hoog; pagina 375 px breed; nergens "zet hier een post". Zonder `osm.db`: "Risico onbekend: werk de kaartdata bij", geen ringen, geen lijst. Server gestopt, viewport terug, testmap verwijderd. Cache `ht-shell-v56`.

## Ronde 5 — Task 7 (controle voorstellen en risicostraal) — 2026-12-07
- `test/overslaan.test.js` RED (module ontbreekt) → GREEN 5/5. `npm test -- --test-concurrency=4` 760/760 (vóór de rapportwijzigingen).
- Volle bank `node scripts/onderzoek/voorstellen-bank.js --seeds 20 --werkers 4` (5400 wandelingen, 1637 s): `uit` 4,53 % / 0,22 en `c+ m1` 1,18 % / 0,22 — gelijk aan ronde 4. `risico+ m1` 0,56 % / 0,22; 0 voorstellen bij checkpoints die niet gepasseerd zijn. Rekentijd achteraf geschat 1,3 s voor 150 patrouilles × 4 uur.
- Eerste volle run afgekeurd: `risico` was gelijk aan `uit`, omdat `replaceCheckpoints` de kolom `risico` niet schrijft; script zet de klasse nu met `updateCheckpoint` (zoals de app).
- Replay op een kopie van de productiedatabase (hike 1 en 2, alleen aantallen): 0 en 12 voorstellen (11 met kans ≥ 0,9), 36–85 ms per hike. Productie en Docker niet aangeraakt.

## Ronde 5 — Task 8 (voorstellenscherm, "wacht op controle" en label) — 2026-12-07
- TDD: `test/progress.test.js` (+5: late voorstel seq 3 na live seq 4 → hit; seq 3 en 4 na live seq 5 in beide id-volgordes → hit; niet-late voorstel houdt tijdsvolgorde; `wegennet` niet; `bronnenVan`), `test/bron.test.js`, `test/voorstellen.page.test.js` (groepering, sortering, tellers, banner, "zonder"-tekst, logteksten), `test/export.test.js` (kolom "Controle"), `test/voorstellen.api.test.js` (+1: terugdraaien = besluit `open`). Eerst rood, daarna groen.
- `npm test -- --test-concurrency=4` → 773/773 groen.
- Browser (ingebouwd, 375 px, lokale server op 3001 met verse DATA_DIR, demoroute, `simulate.js --setup` met `radiusM` 6 en ruis 8 m, daarna afgerond):
  - 4 patrouilles: 1 voorstel. Banner "Uitslag voorlopig: 1 voorstel wacht op controle.", "wacht op controle" bij de patrouille, kaartje met checkpoint, straal en fixes. Akkoord → banner weg, label "CP 7 na controle", log "Checkpoint 7 voor Patrouille groen via voorstel goedgekeurd door …". Terugdraaien → weer open en banner terug; weigeren → banner weg; bulk "Alles met kans ≥ 90 % overnemen (1)", bevestiging noemt 1 → akkoord, knop weg. CSV heeft kolom "Controle".
  - Wedstrijdmodus, 120 patrouilles: 346 voorstellen (166 met kans ≥ 0,9), run 437 ms. Pagina geladen in ± 1 s; zoeken op "12" 8 ms; zoekfilter blijft na opnieuw tekenen; bulk neemt 166 over in één keer, banner telt mee af (179 open).
  - Oude hike (run `overgeslagen`, kopie van de testdata): geen banner, geen "wacht op controle", sectie toont alleen "Geen voorstellen voor deze hike."
  - Tikdoelen in de sectie allemaal ≥ 48 px.
- Niet in de browser gezien: het label in het live paneel en de kaart-pop-up (voorstel-hits bestaan alleen na afronden, die schermen tonen de actieve hike); gedekt door code (via `bronnen` in `progress`/`live`).

## Ronde 5 — Task 10 (wegennet: beslismoment) — 2026-12-07
- `test/hmm-gatregel.test.js` (4 tests): eerst rood (module ontbrak), daarna groen. `npm test` (concurrency 4): 779/779 groen.
- Volle runs met `--werkers 4`: bank (5400 wandelingen, 1940 s), GPX-proef (a) (2400 tellen, 1333 s), (b) (5400, 1639 s), gevoeligheid (5400, 2078 s). Controle exact gelijk aan ronde 4 en Taak 7.
- Uitkomst: geen van beide beslisregels gehaald → Task 11 vervalt. Rapport `docs/onderzoek/2026-12-07-wegennet-beslismoment.md`; ruwe uitvoer alleen in de scratchpad.

## Ronde 5 — fixgolf eindreview — 2026-12-07
- TDD: `test/progress.test.js` (+3: voorstel seq 5 vóór live 0–4 → hit ×6; voorstel seq 3 tussen live 0 en 1 → alles hit; conflict → ondergrens). De oude bewering "voorstel seq 2 vóór live seq 1 → seq 1 overgeslagen" is bewust omgezet naar alles hit. `test/scan.api.test.js` (+2: scan wint na pauze → correctie −looptijd en minLooptijd vanaf de scan; herhaalde te vroege scan → één open melding en één realtime melding per patrouille). Beide eerst rood op de oude code. `test/voorstellen.page.test.js` (+1: `infoTekst` bij `overgeslagen`).
- **Rekentijd risico, groot bos (Veluwe):** `bepaalRisico` voor 40 checkpoints op een ring van ± 2 km rond Ginkelse heide/Ede (52,03 N 5,73 O), lokale `osm.db` van heel Nederland (tabel `vlak`), deze laptop, Node 24. Koud 1841 ms (46 ms per checkpoint); warm 1629 / 1740 / 1807 ms. Klassen: 28 hoog, 2 midden, 10 laag; 0–10 vlakken per checkpoint. Onder de 2 s, dus geen aandachtspunt in DEPLOY; wel krap. Meetscript alleen in de scratchpad.
- `npm test --test-concurrency=4` → 783/783 groen. M-3 niet in de browser bekeken; gedekt door de unittest op `infoTekst` (`teken` gebruikt die direct).


## Ronde 5 — Task 9 (uitrol fase 1 en 2 met kaartimport) — 2026-12-07
- Go van de gebruiker in de chat. Back-up van volume `hike-data` (database en `osm.db`) als tar in de scratchpad, 321 MB. Vrij op C: 121 GB.
- Image van `7a7a1d2` vanuit een aparte worktree; container `healthy`, 0 herstarts; `HT_GPS_ADAPTIEF` niet gezet.
- Kaartimport (import-CLI in de container, zelfde code als de beheerknop): 386 s; `osm.db` 1124 → 1179 MB (1.179.123.712 bytes); tabel `vlak` 978.860 rijen; kaartdatum 6 december 2026. Daarna container herstart.
- `/api/health` ok (lokaal en via Funnel); `/sw.js` → `ht-shell-v59`.
- Kopie van de database vóór en na: aantallen hikes, teams, hits en checkpoints gelijk; nieuwe tabellen en kolommen aanwezig; oude afgeronde hikes in `voorstel_run` als `overgeslagen` (geen "wacht op controle"); QR bij alle hikes uit.
- Risico, alleen lezen in de container met de productiekaart: 182 checkpoints van de niet-afgeronde hikes → alle 182 "midden (tussen gebouwen)", 0 onbekend; 0,96–1,18 s voor alle 182. Opgeslagen klassen: nog geen, want bestaande hikes krijgen die pas na herberekenen, toevoegen of verplaatsen van checkpoints, of bij activeren.


## Ronde 6 Taak 4 — aanwezigheid bij de post — 2026-12-07 (bijgewerkt in fixronde 1)

`server/logic/postAanwezig.js` (Q2, met het m1-filter `kalmanVoorspel`/`kalmanBijwerk` uit `voorstellen.js`; m1 ongewijzigd:
`test/voorstellen.gelijk.test.js` en `test/achteraf.test.js` groen). Tests: `test/postAanwezig.test.js` (6 groen). Invoer: ruwe fixes
(niet eerst door `dropJumps`).

**Bank:** `node scripts/onderzoek/post-bank.js [--optie Q2|A|B]` (standaard `--seeds 20 --posten 4 --langs-seeds 5`; één proces), duur ± 9 s
per optie (15.300 runs, incl. 2000 in alles bos; `--bos-seeds 100`). Nagebootst (`scripts/simulatie/post.js`, ruis uit `ruis.js`, omgevingskaart per gebied): 7 gebieden × T1–T5 ×
4 posten (checkpoints) × 20 seeds, 3–15 min staan, in vier populaties van het stoppunt: **0–10 m** van het midden (aanname: de post staat
op het kruispunt; alle pauzefout-kolommen in de eerste tabellen gaan hierover) en vast op **15, 20 en 25 m** (post naast het kruispunt).
Plus 2100 keer langslopen zonder stoppen op 0, 10 en 20 m. Straal 30 m, een fix elke 3 s. Pauzefout = |gemeten pauze − ware tijd binnen
30 m|. Aanvulling op Q2: aankomen vraagt ook dat de geschatte snelheid in de reeks ergens ≤ 0,6 m/s is (zie DECISIONS).

#### Optie Q2 (zoals gebouwd)

### Per telefoonklasse
| groep | staan (stop 0–10 m) | nooit aangekomen | > 1 aankomst | te vroeg weg | vals aangekomen (langs 0/10/20 m) | vals op 20 m | pauzefout mediaan (s) | p95 (s) | mediaan met teken (s) |
|---|---|---|---|---|---|---|---|---|---|
| T1 | 560 | 0,0 % (0/560) | 0,0 % (0/560) | 0,0 % (0/560) | 3,6 % (15/420) | 0,0 % (0/140) | 4,0 | 11,0 | -4,0 |
| T2 | 560 | 0,0 % (0/560) | 0,0 % (0/560) | 0,0 % (0/560) | 5,0 % (21/420) | 2,9 % (4/140) | 5,0 | 15,0 | -5,0 |
| T3 | 560 | 0,0 % (0/560) | 0,0 % (0/560) | 0,0 % (0/560) | 12,9 % (54/420) | 9,3 % (13/140) | 7,0 | 53,0 | -6,0 |
| T4 | 560 | 0,0 % (0/560) | 0,0 % (0/560) | 0,0 % (0/560) | 11,9 % (50/420) | 9,3 % (13/140) | 4,0 | 12,0 | -4,0 |
| T5 | 560 | 0,0 % (0/560) | 0,0 % (0/560) | 0,0 % (0/560) | 3,1 % (13/420) | 3,6 % (5/140) | 7,0 | 20,0 | -7,0 |
| **alles** | 2800 | 0,0 % (0/2800) | 0,0 % (0/2800) | 0,0 % (0/2800) | 7,3 % (153/2100) | 5,0 % (35/700) | 5,0 | 19,0 | -5,0 |

### Per omgeving
| groep | staan (stop 0–10 m) | nooit aangekomen | > 1 aankomst | te vroeg weg | vals aangekomen (langs 0/10/20 m) | vals op 20 m | pauzefout mediaan (s) | p95 (s) | mediaan met teken (s) |
|---|---|---|---|---|---|---|---|---|---|
| abcoude | 400 | 0,0 % (0/400) | 0,0 % (0/400) | 0,0 % (0/400) | 4,7 % (14/300) | 3,0 % (3/100) | 5,0 | 12,0 | -5,0 |
| veluwe | 400 | 0,0 % (0/400) | 0,0 % (0/400) | 0,0 % (0/400) | 10,7 % (32/300) | 8,0 % (8/100) | 6,0 | 19,0 | -6,0 |
| ginkel | 400 | 0,0 % (0/400) | 0,0 % (0/400) | 0,0 % (0/400) | 4,3 % (13/300) | 5,0 % (5/100) | 4,0 | 18,0 | -4,0 |
| krimpenerwaard | 400 | 0,0 % (0/400) | 0,0 % (0/400) | 0,0 % (0/400) | 1,0 % (3/300) | 0,0 % (0/100) | 4,0 | 10,0 | -4,0 |
| zuid-limburg | 400 | 0,0 % (0/400) | 0,0 % (0/400) | 0,0 % (0/400) | 15,0 % (45/300) | 9,0 % (9/100) | 7,0 | 45,0 | -7,0 |
| rotterdam | 400 | 0,0 % (0/400) | 0,0 % (0/400) | 0,0 % (0/400) | 5,3 % (16/300) | 5,0 % (5/100) | 5,0 | 11,0 | -5,0 |
| drouwenerzand | 400 | 0,0 % (0/400) | 0,0 % (0/400) | 0,0 % (0/400) | 10,0 % (30/300) | 5,0 % (5/100) | 6,0 | 23,0 | -6,0 |

### Per omgeving × klasse (pauzefout mediaan / p95 in s)
| omgeving | T1 | T2 | T3 | T4 | T5 |
|---|---|---|---|---|---|
| abcoude | 4,0 / 9,0 | 5,0 / 11,0 | 7,0 / 15,0 | 4,0 / 10,0 | 6,0 / 16,0 |
| veluwe | 5,0 / 13,0 | 6,0 / 15,0 | 9,0 / 60,0 | 5,0 / 13,0 | 8,0 / 22,0 |
| ginkel | 4,0 / 10,0 | 4,0 / 12,0 | 5,0 / 54,0 | 4,0 / 11,0 | 6,0 / 20,0 |
| krimpenerwaard | 4,0 / 8,0 | 4,0 / 8,0 | 4,0 / 14,0 | 4,0 / 9,0 | 6,0 / 10,0 |
| zuid-limburg | 5,0 / 16,0 | 7,0 / 22,0 | 16,0 / 100,0 | 6,0 / 20,0 | 9,0 / 41,0 |
| rotterdam | 4,0 / 8,0 | 5,0 / 10,0 | 5,0 / 15,0 | 4,0 / 8,0 | 7,0 / 11,0 |
| drouwenerzand | 4,0 / 11,0 | 6,0 / 18,0 | 9,0 / 56,0 | 5,0 / 15,0 | 7,0 / 22,0 |

### Nooit aangekomen per afstand van het stoppunt tot het midden (straal 30 m)

Per telefoonklasse:

| groep | nooit aangekomen, stop 0–10 m | nooit aangekomen, stop 15 m | nooit aangekomen, stop 20 m | nooit aangekomen, stop 25 m | pauzefout stop 25 m (mediaan / p95 s) |
|---|---|---|---|---|---|
| T1 | 0,0 % (0/560) | 0,0 % (0/560) | 0,0 % (0/560) | 0,9 % (5/560) | 6,0 / 90,0 |
| T2 | 0,0 % (0/560) | 0,0 % (0/560) | 0,0 % (0/560) | 2,1 % (12/560) | 8,0 / 165,0 |
| T3 | 0,0 % (0/560) | 0,5 % (3/560) | 2,0 % (11/560) | 3,2 % (18/560) | 21,0 / 221,0 |
| T4 | 0,0 % (0/560) | 0,0 % (0/560) | 0,0 % (0/560) | 0,5 % (3/560) | 6,0 / 81,0 |
| T5 | 0,0 % (0/560) | 0,2 % (1/560) | 1,4 % (8/560) | 7,1 % (40/560) | 25,0 / 270,0 |
| **alles** | 0,0 % (0/2800) | 0,1 % (4/2800) | 0,7 % (19/2800) | 2,8 % (78/2800) | 9,0 / 164,0 |

Per omgeving:

| groep | nooit aangekomen, stop 0–10 m | nooit aangekomen, stop 15 m | nooit aangekomen, stop 20 m | nooit aangekomen, stop 25 m | pauzefout stop 25 m (mediaan / p95 s) |
|---|---|---|---|---|---|
| abcoude | 0,0 % (0/400) | 0,0 % (0/400) | 0,0 % (0/400) | 0,3 % (1/400) | 8,0 / 112,0 |
| veluwe | 0,0 % (0/400) | 0,8 % (3/400) | 1,3 % (5/400) | 4,8 % (19/400) | 13,0 / 220,0 |
| ginkel | 0,0 % (0/400) | 0,0 % (0/400) | 0,8 % (3/400) | 2,8 % (11/400) | 7,0 / 148,0 |
| krimpenerwaard | 0,0 % (0/400) | 0,0 % (0/400) | 0,0 % (0/400) | 0,0 % (0/400) | 6,0 / 67,0 |
| zuid-limburg | 0,0 % (0/400) | 0,3 % (1/400) | 1,5 % (6/400) | 5,3 % (21/400) | 16,0 / 248,0 |
| rotterdam | 0,0 % (0/400) | 0,0 % (0/400) | 0,0 % (0/400) | 0,0 % (0/400) | 8,0 / 101,0 |
| drouwenerzand | 0,0 % (0/400) | 0,0 % (0/400) | 1,3 % (5/400) | 6,5 % (26/400) | 12,0 / 310,0 |

Per omgeving × klasse, stop 25 m:

| omgeving | T1 | T2 | T3 | T4 | T5 |
|---|---|---|---|---|---|
| abcoude | 0,0 % (0/80) | 0,0 % (0/80) | 1,3 % (1/80) | 0,0 % (0/80) | 0,0 % (0/80) |
| veluwe | 3,8 % (3/80) | 2,5 % (2/80) | 5,0 % (4/80) | 0,0 % (0/80) | 12,5 % (10/80) |
| ginkel | 1,3 % (1/80) | 2,5 % (2/80) | 3,8 % (3/80) | 1,3 % (1/80) | 5,0 % (4/80) |
| krimpenerwaard | 0,0 % (0/80) | 0,0 % (0/80) | 0,0 % (0/80) | 0,0 % (0/80) | 0,0 % (0/80) |
| zuid-limburg | 0,0 % (0/80) | 2,5 % (2/80) | 5,0 % (4/80) | 0,0 % (0/80) | 18,8 % (15/80) |
| rotterdam | 0,0 % (0/80) | 0,0 % (0/80) | 0,0 % (0/80) | 0,0 % (0/80) | 0,0 % (0/80) |
| drouwenerzand | 1,3 % (1/80) | 7,5 % (6/80) | 7,5 % (6/80) | 2,5 % (2/80) | 13,8 % (11/80) |

**Uitkomst Q2:**
- **Nooit aangekomen (B1, keuze B):** hangt sterk af van hoe ver de patrouille van het opgeslagen postpunt staat en van bos.
  Bank (7 gebieden, gemengd): 0 % binnen 10 m, 0,1 % op 15 m, 0,7 % op 20 m, 2,8 % op 25 m. **Alles bos** (zie tabel hieronder,
  100 seeds per cel): binnen 10 m 0 % voor alle klassen; op 20 m T3 4 %, T5 6 %; **op 25 m T1 4 %, T2 9 %, T3 17 %, T5 40 %**.
  Op 25 m in bos wordt een verplichte post met GPS dus vaak niet gezien; op 20 m is dat 0–6 %.
  **Pauzetijd in bos:** patrouilles die nooit aankwamen tellen niet mee in de pauzefout. De fouten van honderden seconden komen van
  een **late aankomst**: de app ziet de patrouille pas minuten later bij de post, dus de pauze is minuten te kort (alle fouten zijn
  negatief, nooit te lang). In de praktijk: staat de post 20–25 m naast het opgeslagen punt in bos, dan krijgt ongeveer 1 op de 20
  bezoeken een pauze die een paar minuten te kort is.
  **Advies:** zet het postpunt precies op de plek van de post. Dan is "nooit aangekomen" 0 %, maar ook dan haalt bos het pauzedoel niet
  voor T3 en T5 onder Q2 (p95 84 en 49 s; met optie A 31 en 15 s). Een grotere straal (bijv. afstand tot de post + 15 m) is niet gemeten:
  alleen 30 m is getest, op 15 m van het punt is de pauzefout in bos nog p95 213–228 s voor T3/T5, en een grotere straal geeft meer
  "vals aangekomen" bij patrouilles die langslopen.
- Te vroeg weg 0 % en > 1 aankomst 0 % bij **elke** stopafstand (0–10, 15, 20, 25 m; bank + bos, 3300 per afstand) — geen klapperen
  aan de rand, ook T3/T5.
- **Doel pauzeduur niet gehaald voor T3** (mediaan 7 s, **p95 53 s**); Zuid-Limburg T3 haalt ook de mediaan niet (**16 s**, p95 100 s).
  T1, T2, T4, T5 halen het (p95 11–20 s). De fout is vooral een te late aankomst (mediaan met teken −5 s). Bij stop 25 m is de pauzefout
  veel groter (p95 164 s): de aankomst komt dan pas als de schatting ver genoeg binnen de straal ligt.
- Vals aangekomen bij langslopen (0–20 m): T1 3,6 %, T2 5,0 %, T3 12,9 %, T4 11,9 %, T5 3,1 %; op 20 m: 0 / 2,9 / 9,3 / 9,3 / 3,6 %.
  De test "langs op 20 m → geen aankomst" geldt daarom alleen voor T1/T2.

#### Opties A en B (zelfde bank; `--optie A`, `--optie B`)
A: aankomst terugzetten tot de eerste fix van de aaneengesloten reeks met kans ≥ 0,5. B: A + stilstaan pas bij ≤ 0,4 m/s.
Invoeren = één regel: `POST_OPTIE = 'A'` (of `'B'`) in `server/logic/postAanwezig.js`.

| optie | klasse | pauzefout mediaan / p95 (s), stop 0–10 m | nooit aangekomen 0–10 / 15 / 20 / 25 m | vals aangekomen (0–20 m / 20 m) |
|---|---|---|---|---|
| Q2 | T1 | 4 / 11 | 0 / 0 / 0 / 0,9 % | 3,6 % / 0 % |
| Q2 | T2 | 5 / 15 | 0 / 0 / 0 / 2,1 % | 5,0 % / 2,9 % |
| Q2 | T3 | 7 / **53** | 0 / 0,5 / 2,0 / 3,2 % | 12,9 % / 9,3 % |
| Q2 | T4 | 4 / 12 | 0 / 0 / 0 / 0,5 % | 11,9 % / 9,3 % |
| Q2 | T5 | 7 / 20 | 0 / 0,2 / 1,4 / 7,1 % | 3,1 % / 3,6 % |
| A | T1 | 3 / 8 | 0 / 0 / 0 / 0,9 % | 3,6 % / 0 % |
| A | T2 | 3 / 10 | 0 / 0 / 0 / 2,1 % | 5,0 % / 2,9 % |
| A | T3 | 4 / 19 | 0 / 0,5 / 2,0 / 3,2 % | 12,9 % / 9,3 % |
| A | T4 | 3 / 9 | 0 / 0 / 0 / 0,5 % | 11,9 % / 9,3 % |
| A | T5 | 3 / 10 | 0 / 0,2 / 1,4 / 7,1 % | 3,1 % / 3,6 % |
| B | T1 | 3 / 8 | 0 / 0 / 0 / 1,3 % | 1,0 % / 0 % |
| B | T2 | 3 / 10 | 0 / 0,2 / 0,2 / 2,7 % | 1,4 % / 0,7 % |
| B | T3 | 4 / 21 | 0,2 / 0,9 / 2,9 / 4,8 % | 4,3 % / 1,4 % |
| B | T4 | 3 / 9 | 0 / 0 / 0 / 0,9 % | 4,0 % / 4,3 % |
| B | T5 | 3 / 10 | 0 / 0,2 / 2,0 / 8,0 % | 1,4 % / 2,1 % |

Slechtste omgeving Zuid-Limburg: pauzefout T3 Q2 16 / 100 s, A 8 / 80 s, B 8 / 85 s; nooit aangekomen 0–10 / 15 / 20 / 25 m:
Q2 en A 0 / 0,3 / 1,5 / 5,3 %, B 0,3 / 0,8 / 2,3 / 7,5 %; vals aangekomen Q2/A 15,0 %, B 5,3 %.
A haalt het pauzedoel in elke klasse (niet in Zuid-Limburg T3) zonder iets anders te veranderen; B ruilt een iets hogere kans op
"nooit aangekomen" bij een post naast het kruispunt in voor ruim twee keer minder vals aangekomen. Niet ingevoerd: de gebruiker kiest.

#### Alles bos (omgevingSoort 'bos', vaste post, 100 seeds per klasse per afstand, 3–15 min staan) — fixronde 2
Per cel: nooit aangekomen; pauzefout mediaan / p95 (s). Runs die nooit aankwamen tellen niet mee in de pauzefout; de grote fouten zijn
een late aankomst (pauze te kort, alle fouten negatief). Ook binnen 10 m haalt bos het pauzedoel niet voor T3 en T5 onder Q2.

Q2:

| klasse | stop 0–10 m | stop 15 m | stop 20 m | stop 25 m |
|---|---|---|---|---|
| T1 | 0,0 % (0/100); 6,0 / 14,0 | 0,0 % (0/100); 7,0 / 17,0 | 1,0 % (1/100); 8,0 / 99,0 | 4,0 % (4/100); 14,0 / 278,0 |
| T2 | 0,0 % (0/100); 8,0 / 24,0 | 0,0 % (0/100); 10,0 / 99,0 | 0,0 % (0/100); 12,0 / 130,0 | 9,0 % (9/100); 56,0 / 453,0 |
| T3 | 0,0 % (0/100); 18,0 / 84,0 | 2,0 % (2/100); 32,0 / 228,0 | 4,0 % (4/100); 39,0 / 309,0 | 17,0 % (17/100); 64,0 / 381,0 |
| T4 | 0,0 % (0/100); 6,0 / 14,0 | 0,0 % (0/100); 7,0 / 30,0 | 0,0 % (0/100); 8,0 / 133,0 | 2,0 % (2/100); 31,0 / 393,0 |
| T5 | 0,0 % (0/100); 13,0 / 49,0 | 0,0 % (0/100); 26,0 / 213,0 | 6,0 % (6/100); 52,0 / 472,0 | 40,0 % (40/100); 75,0 / 622,0 |

A:

| klasse | stop 0–10 m | stop 15 m | stop 20 m | stop 25 m |
|---|---|---|---|---|
| T1 | 0,0 % (0/100); 4,0 / 9,0 | 0,0 % (0/100); 4,0 / 11,0 | 1,0 % (1/100); 4,0 / 16,0 | 4,0 % (4/100); 5,0 / 269,0 |
| T2 | 0,0 % (0/100); 5,0 / 13,0 | 0,0 % (0/100); 5,0 / 30,0 | 0,0 % (0/100); 5,0 / 111,0 | 9,0 % (9/100); 16,0 / 395,0 |
| T3 | 0,0 % (0/100); 8,0 / 31,0 | 2,0 % (2/100); 15,0 / 178,0 | 4,0 % (4/100); 15,0 / 285,0 | 17,0 % (17/100); 42,0 / 356,0 |
| T4 | 0,0 % (0/100); 5,0 / 11,0 | 0,0 % (0/100); 5,0 / 19,0 | 0,0 % (0/100); 5,0 / 127,0 | 2,0 % (2/100); 19,0 / 384,0 |
| T5 | 0,0 % (0/100); 5,0 / 15,0 | 0,0 % (0/100); 6,0 / 46,0 | 6,0 % (6/100); 8,0 / 429,0 | 40,0 % (40/100); 15,0 / 589,0 |

B:

| klasse | stop 0–10 m | stop 15 m | stop 20 m | stop 25 m |
|---|---|---|---|---|
| T1 | 0,0 % (0/100); 4,0 / 9,0 | 0,0 % (0/100); 4,0 / 11,0 | 1,0 % (1/100); 4,0 / 16,0 | 4,0 % (4/100); 6,0 / 345,0 |
| T2 | 0,0 % (0/100); 5,0 / 13,0 | 0,0 % (0/100); 5,0 / 30,0 | 0,0 % (0/100); 5,0 / 141,0 | 10,0 % (10/100); 20,0 / 403,0 |
| T3 | 0,0 % (0/100); 8,0 / 52,0 | 2,0 % (2/100); 16,0 / 197,0 | 6,0 % (6/100); 20,0 / 291,0 | 21,0 % (21/100); 48,0 / 363,0 |
| T4 | 0,0 % (0/100); 5,0 / 11,0 | 0,0 % (0/100); 6,0 / 21,0 | 0,0 % (0/100); 6,0 / 132,0 | 4,0 % (4/100); 21,0 / 384,0 |
| T5 | 0,0 % (0/100); 5,0 / 15,0 | 0,0 % (0/100); 6,0 / 111,0 | 7,0 % (7/100); 8,0 / 429,0 | 43,0 % (43/100); 16,0 / 589,0 |

### Te vroeg weg en > 1 aankomst per stopafstand (bank + bos)

| | stop 0–10 m | stop 15 m | stop 20 m | stop 25 m |
|---|---|---|---|---|
| te vroeg weg | 0,0 % (0/3300) | 0,0 % (0/3300) | 0,0 % (0/3300) | 0,0 % (0/3300) |
| > 1 aankomst | 0,0 % (0/3300) | 0,0 % (0/3300) | 0,0 % (0/3300) | 0,0 % (0/3300) |

## Ronde 6 Taak 9 — validatie posten (alle J's) — 2026-12-07

Eigen testserver (`PORT=3001`, lege scratch-`DATA_DIR`, testleidingcode, `OVERPASS_FILE=test/fixtures/demo-overpass.json`), demoroute Abcoude
(7245 m, 105 checkpoints), niet in Docker. Commando:
`node scripts/simulate.js --url http://localhost:3001 --gpx test/fixtures/demo-route.gpx --setup --leiding-code <code> --teams 12 --scenario posten --speed 10 --qr-db <scratch-db>` (run 3).
Buiten de posten gaat lopen 10× versneld; binnen straalM + 20 m van een post echte loopsnelheid, en **stilstaan bij een post is echte tijd**
(de server rekent met wandtijd: WEG_S 60 s, maximaal 5 min, alertLoop). Duur ± 25 min.

**Scenario `posten` (fixronde 1, run 3, 12 patrouilles; `--teams 12 --qr-db <scratch-db>`):** post 1 "Knopen" = checkpoint 32 (1601 m): pauze,
maximaal 5 min, alle start- en eind-regels aan, **alleen bedienen op de post** (100 m). Post 2 "Kompas" = checkpoint 64 (5131 m): verplicht,
pauze, QR en postleiding aan, geen maximale tijd. **Echte loopsnelheid** (1,4 m/s, echte tijd) binnen straalM + 20 m van een post en
**één fix per 3 s** binnen 150 m van een post (zoals een telefoon en de Task 4-bank); daarbuiten 10× versneld. Iedereen staat 120 s bij post 1
en 75 s bij post 2 (± 3 m rond het postpunt).
- 2: 420 s bij post 1 (maximale tijd). 3: telefoonklasse **T3, omgeving bos** (T3 heeft de grootste foutfactor; voor aanwezigheid is T5
  het lastigst). 4: T1, dorp (referentie). 7: **T5, bos, staat 22 m naast het postpunt** (post naast het kruispunt). De rest: ± 5 m normale ruis.
- 5 slaat post 2 over (40 m zijwaartse omweg); na de finish drukt leiding **"Post bezocht"**. 6 slaat post 2 over en loopt na checkpoint 67
  terug. 10: leiding **stopt de klok** 30 s na het begin van de pauze bij post 2. 11: leiding bedient post 1 (eerst zonder locatie, dan met een
  leidinglocatie bij de post: Verder, Pauze aan, Verder) en geeft post 2 **vrij zonder bezoek**. 12 slaat post 2 over en scant daarna (na
  checkpoint 69) **laat de QR-code** van post 2.
- **Plandefect (R6):** het plan noemt "1 met slechte GPS (T1)", maar T1 is in de bank de béste klasse; gebruikt zijn T3 en T5 in bos, T1 als referentie.

**Waartegen gemeten:** (a) **tijd binnen de straal** (het ware pad binnen straalM = 30 m, de grondwaarheid van de Task 4-bank) en
(b) de **stilstand** (aankomen tot vertrek bij de post). De server zet het begin terug naar de eerste fix met kans ≥ 0,9 binnen de straal en
het einde naar de laatste fix binnen de straal; de pauze volgt dus (a), niet (b). _(Deze eindregel gold bij run 3, vóór de eindreview-fixgolf (I1). Sinds `6ad88b7` is het einde de laatste fix die "niet zeker buiten straal+10 m" ligt; zie de herhaalde e2e hieronder.)_

| Uitkomst run 3 (echte loopsnelheid) | aantal / waarde |
|---|---|
| Pauzes, automatisch (GPS) | 21 bij 21 bezoeken met GPS (post 1: 12, post 2: 9); hoogstens 1 per post per patrouille (Q7); 0 nooit aangekomen |
| Einde | weglopen 18×, maximale tijd 1× (2, precies 300 s), leiding 1× + 1 extra leidingpauze (11), klok gestopt 1× (10, reden `klok`, geen fout) |
| Fout t.o.v. tijd binnen de straal (± 5 m ruis en T1) | begin −3 tot +7 s (n = 17 GPS-starts); einde −3 tot +2 s (alleen einde door weglopen, n = 14) |
| Fout t.o.v. de stilstand (zelfde bezoeken) | begin −14 tot −25 s, einde +18 tot +24 s: pauze **+35 tot +44 s** langer dan het stilstaan (de looptijd door de straal) |
| T3 in bos (3) | t.o.v. binnen de straal: begin +13 / +18 s, einde −9 / −3 s |
| T5 in bos, 22 m naast de post (7) | wel aangekomen, maar laat: begin +117 / +67 s t.o.v. binnen de straal; pauze 49 s / 46 s bij 120 s / 75 s stilstand |
| Weglopen bevestigd na het echte vertrek | 91–100 s (60 s regel + de tijd om de straal + 10 m uit te lopen) |
| "We controleren het nog even" (`vertrek_twijfel`) | 1–3 per patrouille; 2× ingetrokken (`vertrek_vervalt`) terwijl de patrouille nog stond (1 en 8, ± 5 m ruis); nooit een tweede pauze |
| Waarschuwing "nog 2 min" bij post 1 | 11× verstuurd; bij 10 patrouilles kwam hij **nadat** de patrouille al vertrokken was (pauze ± 160 s, einde pas ± 95 s na vertrek bevestigd) |
| Leiding zonder locatie, "Alleen bedienen op de post" | 403 "Je bent niet bij deze post"; met locatie bij de post: 200 (Verder, Pauze aan, Verder) |
| Melding `post_verplicht` | 4: 5, 6, 11, 12, elk precies 1; alle 4 later vanzelf afgehandeld |
| 6 vóór de terugkeer → erna | 3 wacht_op_post → 0; post hit |
| 5 na de finish → na "Post bezocht" | 40 wacht_op_post → 0; post hit |
| 11 vrijgeven | 6 wacht_op_post → 0; post blijft "overgeslagen open" (telt niet als gehaald) |
| 12 late QR-scan | 6 wacht_op_post → 0; post hit; resultaat `post_pauze` (zie bevinding 1) |
| CSV | 12 rijen; "Wacht op post" 0 bij iedereen; "Pauze bij posten" klopt met de uitslag (2–10 min) |

**Bevindingen (niet opgelost in deze taak, gemeld aan de controller):**
1. **[Opgelost; e2e herhaald na de eindreview-fixgolf, commit 6ad88b7: 12 → `post_bezocht`, geen pauze, scanmelding op afstand, gefinisht.]** **Late QR-scan start een pauze die niet vanzelf stopt.** Patrouille 12 scant de code van post 2 als ze al 5 checkpoints verder is. De scan
   start de pauze (start.qr aan, nog geen automatische pauze bij deze post). Weglopen eindigt hem niet: de GPS heeft de patrouille nooit bij de
   post gezien, dus er komt nooit "weg". Post 2 heeft geen maximale tijd. De klok bleef staan tot het einde van de run (582 s pauze bij posten;
   bij de finish bleef de klok op pauze, niet gefinisht); pas na 30 min komt de melding aan leiding. Reproductie: verplichte post met pauze, QR
   aan, geen maximum; patrouille slaat de post over en scant de postcode later ergens anders (`POST /api/scan {h, s:'post', k, cp}`).
   Twee problemen: de late scan ver van de post start een pauze, en tijdens een postpauze finisht de GPS de patrouille niet. Beide zijn
   doorgezet naar een aparte fix (ruling R7): opgelost in d666a67 (late QR ver weg pauzeert niet; QR/leiding-pauze eindigt bij weglopen) en 45f9728 (GPS-finish ook tijdens een postpauze).
2. **Waarschuwing na vertrek:** bij een maximale tijd van 5 min en ± 2,5 min echt bij de post komt de waarschuwing "nog 2 min" vaak pas
   als de patrouille al weg is, omdat het einde pas ± 95 s na vertrek bevestigd wordt (het einde zelf wordt wel teruggezet).
3. **Stilstaan naast de post (22 m, T5 in bos):** de pauze begint +117 s (post 1) en +67 s (post 2) te laat t.o.v. de tijd binnen de straal
   en is 29–71 s korter dan de stilstand. De Task 4-bank meet voor T5 in bos "nooit aangekomen" ± 6 % op 20 m en 40 % op 25 m; 22 m ligt
   daartussen. In deze ene run kwam de patrouille wel aan.

**Run 2 (10×, ter vergelijking, vóór fixronde 1):** alles 10× versneld en ~2 fixes per seconde; dan is de pauze maar +4 tot +6 s langer dan
de stilstand, omdat door de straal lopen dan maar ± 2 s duurt. Die getallen gelden **niet** voor echte snelheid.

**Aandachtspunt B4 (aanvulling op het plan):** "bezocht" telt ook een gewone hit op de post (Q6(2), bron 1). Een hit vraagt geen stilstaan en
gebruikt de afstreepstraal (15 m) plus de GPS-fout. Run 1 (post 2 op checkpoint 63, 19 m na checkpoint 62): de patrouille die hem oversloeg
kreeg toch een hit op de post. Een verplichte post binnen ± 25–30 m van een ander checkpoint of een parallelle straat kan overslaan dus **niet**
zien. Advies: zet een verplichte post niet op een verspringend of dubbel kruispunt, of vertrouw daar op QR of postleiding. Het postscherm toont
bij zo'n bezoek "Geweest" zonder aanmelding in het logboek. De simulator waarschuwt nu als hij post 2 niet met ≥ 100 m naar beide buren kan kiezen.

**Dekking (J's en Review Focus):** ja = geslaagd, nee/fout = mislukt, – = niet gedaan.

| Eis | e2e-run 3 | unit-/API-tests | browser 375 px |
|---|---|---|---|
| J1–J4 post, pauze, GPS-start, regels | ja (21 GPS-pauzes) | `post.test.js`, `post.api.test.js`, `postPauze.test.js` | beheer-pop-up |
| J3b QR-start | fout: bevinding 1 (de enige QR-start, de late scan van 12); opgelost in d666a67, gedekt door unit tests "R7: late QR-scan, verse fix ver van de post → geen pauze…", "R7: qr-pauze en daarna weglopen (GPS) → pauze eindigt via de weg-regel…" en API-test "R7: late QR-scan ver van de post → post_bezocht…"; e2e herhaald na de eindreview-fixgolf (6ad88b7): **ja** — de late scan van 12 geeft `post_bezocht`, 0 s pauze, scan met melding `afstand` (± 900 m), 12 gefinisht | `scan.api.test.js` ("QR-scan van een post: eerste scan pauzeert…", "start.qr uit…") | – |
| J5 aanwezigheid / Kalman | ja (T1, T3 bos, T5 bos 22 m) | `postAanwezig.test.js` | – |
| J6–J8 patrouillescherm | – | `patrol.post.test.js` | ja (pauze, aftelling, melding) |
| J9 waarschuwing vóór max | ja (11× live `waarschuwing`) | `postPauze.test.js` ("maximale tijd…", "postWaarschuwMin 5…") | – |
| J10 maximale tijd | ja (2: 300 s) | `postPauze.test.js` | – |
| J11 verplicht (B), Q6 1–6 | ja (overslaan, terugkeer, Post bezocht, vrijgeven, late QR; 4 meldingen) | `post.verplicht.test.js`, `postVerplicht.logic.test.js` | ja (meldingen, knoppen) |
| J12 uitslag, CSV, log | ja | `postscherm.api.test.js`, `post.verplicht.test.js` | ja (uitslag) |
| J15 alleen bedienen op de post | ja (403 zonder, 200 met locatie) | `postscherm.api.test.js`, `postPauze.api.test.js` | knoppen grijs: niet bekeken |
| J16 postscherm, logboek | ja (logboek per post) | `postscherm.api.test.js`, `postscherm.page.test.js`, `postStand.test.js` | ja |
| RF1 30 min-melding | – (geen pauze zonder einde in 30 min) | `postPauze.test.js` ("30 min op pauze…") | – |
| RF2 handmatige pauze nooit automatisch beëindigd | – | `postPauze.test.js` ("handmatige pauze van leiding…") | – |
| RF3 stop/finish tijdens pauze | stop ja (10); finish tijdens pauze: nee — zie bevinding 1 (12 kwam tijdens een postpauze bij de finish en werd niet gefinisht); opgelost in d666a67 en 45f9728, gedekt door unit tests (rechts); e2e herhaald na de fixgolf (6ad88b7): stop tijdens pauze (10) weer `klok`; finish tijdens pauze: **n.v.t. (alleen unit-tests)** — 12 had na de fix geen pauze meer (`post_bezocht`) en werd gewoon gefinisht | `postPauze.test.js` ("stoppen door leiding…"; "stop-event tijdens een postpauze (sync na de klokwijziging) → af klok, één keer"; echte GPS-finish: "GPS-finish tijdens een postpauze → klok gefinisht, pauze netjes dicht, geen late waarschuwing" en "GPS bij de finish tijdens een handmatige pauze van leiding → geen automatische finish") | – |
| RF4 slechte GPS bij de rand | ja (max 1 pauze; twijfel 1–3×, 2× ingetrokken) | `postPauze.test.js` ("even buiten de post…") | – |
| RF5 herladen / tweede telefoon | – | `patrol.post.test.js`, `postPauze.api.test.js` | – |
| RF6 later bezocht (late QR, akkoord achteraf) | ja (12 late QR, 5 Post bezocht, 6 terugkeer) | `post.verplicht.test.js` ("late QR-scan zet de checkpoints erna terug…") | – |

**Browsercontrole 375 px** (ingebouwde browser, alleen nepdata: patrouilles "1"–"10", gesimuleerde fixes):
- Postscherm (Knopen, Kompas): "Nog niet geweest" → "Nu hier · klok staat stil" met "Verder", logboek "Patrouille N aangemeld (GPS)";
  11 knoppen, kleinste 98 × 48 px; geen horizontale scroll.
- Leiding: tabblad Teams met "Postscherm Knopen/Kompas" en "Gepauzeerd"; tabblad Meldingen met "Patrouille 6 is nog niet bij post Kompas gezien.
  Geen spoor bij de post gevonden." en knoppen "Post bezocht" (125 × 48) en "Vrijgeven zonder bezoek" (208 × 48).
- Patrouille (6): "Pauze bij post Knopen — nog 4:34", melding "De klok staat stil: pauze bij post Knopen"; later "We hebben jullie nog niet
  bij post Kompas gezien. Scan de QR-code van de post of vraag het de postleiding." Geen tikdoel < 48 px, geen horizontale scroll.
- Beheer: post-instellingen in de pop-up van checkpoint 64 (verplicht, QR en postleiding aan); alle schakelaars ≥ 48 px. **Aandachtspunt:**
  de pop-up (335 px) is breder dan de kaart (317 px) en hoger dan de kaart, dus rechts valt een stukje van de invoervelden weg en de zoomknoppen
  liggen over de eerste schakelaar.
- Kaart (bestaand, niet van ronde 6): Leaflet-zoomknoppen 44 × 44 px.

### Ronde 6 eindreview-fixgolf — e2e `posten` herhaald (2026-12-07, commit 6ad88b7)

Zelfde commando en instellingen als run 3 (scratch-`DATA_DIR`, poort 3001). 12/12 klaar, 14426 fixes, 0 uploadfouten.
- 12 (late QR van post 2): `post_bezocht`, pauze 0 s, scanrij `afstand` ± 900 m, klok gefinisht → J3b en RF3 nu ook e2e goed.
- GPS-pauzes: 16 met einde door weglopen (incl. T3 = 3; run 3 telde ± 5 m ruis en T1 apart, n = 14); einde t.o.v. tijd binnen de straal nu **+6 tot +13 s** (run 3: −3 tot +2 s) — gevolg van I1
  (wie in de band straalM..+10 m staat telt nog als "bij"); begin −6 tot +10 s (zonder T3; T3: +20 s); zonder T3 is het einde +7 tot +13 s. Maximale tijd (2): 300 s. Klok gestopt (10): reden `klok`.
- Afwijkingen t.o.v. run 3, eerlijk: 7 (T5, bos, 22 m naast de post) werd deze keer **nooit** als aangekomen gezien (run 3: laat aangekomen);
  3 (T3, bos) had aan het eind van de run de klok nog op `running` (niet gefinisht), terwijl beide postpauzes netjes eindigden. 7 is een
  randgeval van ruis per run (T5 bos). 3 is **systematisch**: ook in run 3 werd 3 niet gefinisht; de dichtste fix bij het route-einde ligt op
  15,7 m bij een finishstraal van 15 m (zelfde seed → zelfde ruis; het betekent niet dat T3 in bos nooit finisht). Dat is bestaand GPS-finishgedrag (terugval: finish-QR of leiding), geen gevolg van de fixgolf.


## Ronde 6 — Taak 12 (wegennet vervolg: beslismoment) — 2026-12-08
- Runs met `--seeds 20 --werkers 4`: A bank (5400 wandelingen, 5171 s), B GPX-proef (a) (2400 tellen, 3429 s), C GPX-proef (b) (5400, 4408 s),
  D gevoeligheid bank (12 sets, 10059 s) en gpx-b (12 sets, 10498 s). Controle exact: `uit` 4,53 / 0,22 / 3,96, `uit ∪ m2 live60` 0,51 / 0,36.
- Code: elke run laadt de code bij zijn start (A `55abf8c`, B `6400930`, C `3bf1ba0` mogelijk met ongecommitte postwijzigingen, D schone `6789aa4`). Alle onderzoeksscripts gelijk tussen `55abf8c` en `6789aa4`; wel veranderde servercode (posten) doet niets zonder posten; W3 en `c+ m1` per set in dezelfde run, D-gpxb geeft dezelfde `uit` en W3 als C — `uit` op A, B, C
  exact gelijk aan ronde 5.
- Uitkomst: regel (I) ✘ (W1/W2 foute voorstellen op elke set), regel (II) ✔ (W3 ± risico 0 fout op alle 27 sets, minder gemist dan `c+ m1`:
  A 1143 tegen 1286, B 102 tegen 105, C 1292 tegen 1337 checkpoints). Voorstel voor de volgende ronde, ter goedkeuring; niets gebouwd in ronde 6.
  Rapport `docs/onderzoek/2026-12-08-wegennet-vervolg.md`; ruwe uitvoer alleen in de scratchpad.

## Uitrol ronde 6 + domein hike.l9j.nl + PWA — 2026-12-17 (commit 331f2c1)

| Controle | Resultaat |
|---|---|
| `npm test` | 965/965 |
| Back-up vóór uitrol | `hike-backup-20261217-0142-voor-r6.tgz` (464 MB, incl. `osm.db`) |
| Container | healthy; `HT_GPS_ADAPTIEF` leeg; `PUBLIC_URL=https://hike.l9j.nl`; geen host-poort |
| https://hike.l9j.nl | `/api/health` → `{"ok":true}`; `/api/*` `Cache-Control: no-store`; JS/CSS `max-age=0`, `cf-cache-status: DYNAMIC`; http → 301 https; socket.io polling + websocket-upgrade aangeboden |
| Oude toegang | `localhost:3000` en `homebound.duiker-fahrenheit.ts.net` niet bereikbaar (Funnel: "No serve config") |
| Service worker | `ht-shell-v71`; alle 71 shellbestanden 200 via hike.l9j.nl |
| PWA (headless Edge 159, CDP) | lokaal en op productie: SW `activated` en controller, 71 bestanden in de cache, `Page.getInstallabilityErrors` leeg, geen manifestfouten, knop "Installeer als app" zichtbaar na `beforeinstallprompt` |
| Inlogscherm 375 px (ingebouwde browser) | installeerknop 48 px hoog, geen horizontale scroll; SW niet te verifiëren in de ingebouwde browser (bekend) |
| QR-adres | `test/publicUrl.test.js`: team-, start-, wissel- en "mijn code"-QR met `PUBLIC_URL` → `https://hike.l9j.nl`, ook bij een andere Host |
| Database (kopie vóór/na) | 21 tabellen, gelijke aantallen; nieuw: `post_bezoeken`, `checkpoints.post`, `checkpoints.post_instellingen`; 0 checkpoints als post; `integrity_check` ok |
| Niet gecontroleerd | inloggen in productie, scannen met een echte telefoon, installeren op een echte telefoon |
