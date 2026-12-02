# Hike Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Een zelf-gehoste webapp waarmee leiding tijdens een scoutinghike live patrouilles en leiding op een kaart volgt, kruispunt-checkpoints per patrouille automatisch afstreept (met overslaanregel), patrouilletijden meet en hikes archiveert.

**Architecture:** Eén Node.js-proces (Express + Socket.IO) met SQLite (`node:sqlite`) als opslag. Alle domeinlogica (geo, kruispunten, afstrepen, klok, meldingen) zit in pure modules onder `server/logic` en `server/geo` die zonder server testbaar zijn; services koppelen die aan database en realtime. Frontend is vanilla JS (ES modules) + Leaflet zonder build-stap, met een PWA-shell voor patrouilles.

**Tech Stack:** Node.js 24 (ESM, `node:test`, `node:sqlite`), express 5.x, socket.io 4.8.x, leaflet 1.9.x, fast-xml-parser 5.x, qrcode 1.5.x. Docker Compose + Tailscale Funnel voor productie.

**Uitvoering (gekozen door gebruiker):** superpowers:subagent-driven-development.
- **Implementer-subagents:** Agent-tool met `model: "opus"` (Opus 5.5) en `effort: "low"`.
- **Reviewer-subagents** (spec-/DoD-review en code-review per taak, plus de eindreview over de hele branch): `model: "opus"` en `effort: "high"`.
- De coördinerende sessie geeft deze waarden bij **elke** Agent-aanroep expliciet mee.

**Spec:** `docs/superpowers/specs/2026-12-02-hike-tracker-design.md` — lees die eerst; dit plan verwijst naar de paragrafen (§).

## Global Constraints

- **Validatie gebeurt door Claude zelf, niet in de Docker-omgeving.** Claude valideert met `npm test`, door de server lokaal te starten met `PORT=3001 node server/index.js` (`http://localhost:3001`), met `scripts/simulate.js`, en door de UI te controleren in de ingebouwde browser van de Claude-app. Geen enkel DoD-punt (behalve de opzet-checks in Task 24) wordt afgevinkt op basis van de container.
- **Docker mag Claude wel gebruiken om de stack op te zetten**: images bouwen, `docker compose up -d`, containerstatus en logs bekijken. De productiestack draait op poort 3000; de lokale validatieserver op 3001, zodat ze elkaar niet storen.
- **Publiek zetten (Tailscale Funnel) gebeurt pas na expliciete bevestiging van de gebruiker in de chat.**
- Node.js ≥ 24, `"type": "module"`, geen native npm-modules (SQLite via `node:sqlite`).
- Alleen deze runtime-dependencies: `express`, `socket.io`, `leaflet`, `fast-xml-parser`, `qrcode`. Geen frontend-framework, geen bundler.
- Alle UI-teksten in het Nederlands; mobiel-eerst.
- Teamkleuren exact: `rood`, `geel`, `blauw`, `groen` (max. 4 teams per hike, kleur uniek per hike). Hex: rood `#d62828`, geel `#f2c200`, blauw `#1d4ed8`, groen `#15803d`.
- Standaardinstellingen per hike: `radiusM: 15` (bereik 5–50), `alertMinutes: 5`, `lookahead: 8`, `mergeM: 5`, `maxAccuracyM: 50`, `matchToleranceM: 12`.
- Hike-statussen: `concept` → `active` → `finished` (heropenen: `finished` → `active`). Max. één `active` hike tegelijk.
- Checkpoint-statussen: `pending`, `hit`, `skipped_open`, `skipped_approved`, `rejected`.
- Klokstatussen: `not_started`, `running`, `paused`, `finished`.
- Bevestigd door gebruiker: max. 4 patrouilles; Hervat na Stop telt de tussenliggende tijd mee.
- Publieke URL (Tailscale Funnel, al actief): `https://homebound.duiker-fahrenheit.ts.net` → `127.0.0.1:3000` (productiestack).
- Servertijd is de bron van waarheid voor klok en meldingen; tijden in de database als epoch-milliseconden.
- Elke taak eindigt met een commit; commitberichten eindigen met `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Elke taak heeft een **Definition of Done (DoD)**: een taak is pas af als elk DoD-punt aantoonbaar is afgevinkt (commando + uitkomst, of browsercheck). Vink de DoD-punten af in dit bestand en commit dat mee.

## Review Focus

1. **Rondroute (start = finish):** de klok mag niet direct na de start op het finishpunt stoppen. Verwacht: auto-finish alleen als de patrouille ≥ 50% van de route heeft afgelegd (laatst gehaalde checkpoint ligt op ≥ 50% routelengte) of, bij 0 checkpoints, als de klok ≥ 10 min loopt. → test in Task 13.
2. **Slechte GPS / onderbroken verbinding:** metingen met nauwkeurigheid > `maxAccuracyM` mogen niets afstrepen; gebufferde metingen die later binnenkomen moeten op hun eigen tijdstempel en in volgorde verwerkt worden. → tests in Task 6 en Task 13.
3. **Route die twee keer langs hetzelfde kruispunt komt of een later routedeel dichtbij passeert:** alleen het eerstvolgende checkpoint binnen het vooruitkijkvenster telt. → tests in Task 5 en Task 6.
4. **Pauze vlak voor de 5-minutengrens / hervatten:** pauzetijd telt niet mee voor de melding; geen dubbele meldingen na herstart van de server. → tests in Task 8 en Task 15.
5. **Hike afronden met lopende klokken / teamcode van afgeronde hike:** klokken worden gestopt op afrondtijd; inloggen met een code van een niet-actieve hike geeft een duidelijke foutmelding. → tests in Task 11.

---

## Bestandsstructuur

```
package.json, .gitignore, .env.example, README.md, CLAUDE.md
server/
  index.js            start: createApp + listen + alert-loop
  app.js              createApp({db, config, fetchOverpass, now}) -> {app, httpServer, io}
  config.js           loadConfig(env)
  auth.js             tokens + middleware
  realtime.js         Socket.IO rooms + broadcast helpers
  db/schema.sql, db/index.js, db/repo.js
  geo/geo.js, geo/gpx.js, geo/osm.js, geo/junctions.js
  logic/progress.js, logic/clock.js, logic/alerts.js
  services/tracking.js, services/alertLoop.js, services/hikeService.js, services/export.js
  routes/auth.js, routes/hikes.js, routes/teams.js, routes/locations.js, routes/export.js
public/
  index.html, patrol.html, leiding.html, beheer.html, geschiedenis.html, hike.html
  manifest.webmanifest, sw.js, icons/icon-192.png, icons/icon-512.png
  css/app.css
  js/shared/api.js, js/shared/format.js, js/shared/colors.js, js/shared/geoSender.js, js/shared/wakeLock.js
  js/patrol.js, js/leiding/map.js, js/leiding/panel.js, js/leiding/main.js, js/beheer.js, js/geschiedenis.js, js/hike.js
scripts/simulate.js
test/  (*.test.js) + test/fixtures/
Dockerfile, docker-compose.yml, .dockerignore, docs/DEPLOY.md
```

---

### Task 1: Projectbasis en healthcheck

**Files:**
- Create: `package.json`, `.gitignore`, `.env.example`, `server/config.js`, `server/app.js`, `server/index.js`, `test/app.test.js`

**Interfaces:**
- Produces: `loadConfig(env: object) -> {port: number, dataDir: string, leidingCode: string, tokenSecret: string, overpassUrl: string}` (defaults: port 3000, dataDir `./data`, overpassUrl `https://overpass-api.de/api/interpreter`; gooit `Error` als `LEIDING_CODE` of `TOKEN_SECRET` ontbreekt).
- Produces: `createApp(deps: {db, config, fetchOverpass?, now?: () => number}) -> {app, httpServer, io}`; later taken registreren hier hun routes.
- `package.json` scripts: `"test": "node --test"`, `"start": "node server/index.js"`, `"simulate": "node scripts/simulate.js"`.

- [x] **Step 1: Write failing test** `test/app.test.js`: `GET /api/health` → status 200, body `{ok: true}`; `loadConfig({})` gooit; `loadConfig({LEIDING_CODE:'x', TOKEN_SECRET:'y'}).port === 3000`. Start de app op poort 0 in de test (`httpServer.listen(0)`), gebruik `fetch`.
- [x] **Step 2: Run** `npm test` → FAIL (module ontbreekt).
- [x] **Step 3: Implement** config, app, index; `npm i express socket.io leaflet fast-xml-parser qrcode`. `.gitignore`: `node_modules/`, `data/`, `.env`. `.env.example` met `LEIDING_CODE`, `TOKEN_SECRET`, `PORT`, `DATA_DIR`.
- [x] **Step 4: Run** `npm test` → PASS.
- [x] **Step 5: Commit** `feat: project scaffold with health endpoint`

**DoD**
- [x] `npm test` groen, 3 tests.
- [x] `PORT=3001 LEIDING_CODE=a TOKEN_SECRET=b node server/index.js` start; `curl http://localhost:3001/api/health` geeft `{"ok":true}`.
- [x] Geen andere dependencies dan de 5 toegestane in `package.json`.

---

### Task 2: Geo-hulpfuncties

**Files:** Create `server/geo/geo.js`, `test/geo.test.js`

**Interfaces — Produces:**
- `haversineM(a: {lat,lon}, b: {lat,lon}) -> number` (meters)
- `makeProjector(origin: {lat,lon}) -> {toXY(p) -> {x,y}, toLatLon({x,y}) -> {lat,lon}}` (equirectangulaire projectie in meters rond origin)
- `distPointSegmentM(p, a, b) -> {dist: number, t: number}` (t ∈ [0,1] positie op a→b)
- `distSegmentSegmentM(a1, a2, b1, b2) -> number`
- `segmentIntersection(a1, a2, b1, b2) -> {lat,lon, ta, tb} | null`
- `polylineLengths(points) -> number[]` (cumulatieve afstand per punt, eerste = 0)
- `bearingDeg(a, b) -> number` (0–360), `angleDiffDeg(a, b) -> number` (0–180)

- [x] **Step 1: Failing tests:** Amsterdam Centraal (52.3791, 4.9003) → Dam (52.3731, 4.8926) ≈ 830 m ±10; punt 10 m ten noorden van midden van een oost-westsegment → dist ≈ 10 ±0.2, t ≈ 0.5; twee kruisende segmenten → intersection niet null en dichtbij verwacht punt (<0.5 m); evenwijdige segmenten 20 m uit elkaar → `distSegmentSegmentM` ≈ 20; `angleDiffDeg(350, 10) === 20`; `polylineLengths` van 3 punten stijgend, laatste ≈ som.
- [x] **Step 2: Run** `node --test test/geo.test.js` → FAIL.
- [x] **Step 3: Implement** (alle segmentberekeningen in lokale XY via `makeProjector`).
- [x] **Step 4: Run** → PASS.
- [x] **Step 5: Commit** `feat: geo utilities`

**DoD**
- [x] Alle geo-tests groen; afwijking haversine < 0,5% t.o.v. referentie.
- [x] Geen afhankelijkheid buiten Node-core.

---

### Task 3: GPX inlezen

**Files:** Create `server/geo/gpx.js`, `test/gpx.test.js`, `test/fixtures/route-trk.gpx`, `test/fixtures/route-rte.gpx`

**Interfaces — Produces:** `parseGpx(xml: string) -> {name: string|null, points: {lat:number, lon:number}[], lengthM: number}`. Gooit `Error('GPX bevat geen route of track')` bij geen punten, `Error('Ongeldig GPX-bestand')` bij parsefout.

- [x] **Step 1: Failing tests:** `<trk>` met 2 segmenten → punten aaneengeschakeld in volgorde; `<rte><rtept>` werkt ook; als zowel trk als rte bestaan → trk gebruikt; opeenvolgende dubbele punten (afstand < 0,5 m) worden ontdubbeld; lege GPX → gooit met exacte tekst; `lengthM` > 0.
- [x] **Step 2: Run** → FAIL.
- [x] **Step 3: Implement** met `fast-xml-parser` (`ignoreAttributes: false`, arrays forceren voor trkseg/trkpt/rtept).
- [x] **Step 4: Run** → PASS.
- [x] **Step 5: Commit** `feat: GPX parser`

**DoD**
- [x] Tests groen voor trk, rte, multi-segment, leeg en ongeldig.
- [x] Een GPX in het formaat van een echte export (Komoot/Garmin-stijl, met `<metadata>`, `<ele>`, `<time>`, namespaces) wordt zonder fout ingelezen.

---

### Task 4: OSM-wegen filteren en graaf bouwen

**Files:** Create `server/geo/osm.js`, `test/osm.test.js`

**Interfaces — Produces:**
- `buildOverpassQuery(bbox: {south,west,north,east}) -> string` — `[out:json][timeout:60];(way["highway"](S,W,N,E);<privéterrein-ways/relaties>);out geom;` (Overpass `out geom` levert per way `nodes` (ids) en `geometry` (coördinaten)).
- `routeBbox(points, bufferM = 100) -> {south,west,north,east}`
- `fetchOverpass(url: string, query: string) -> Promise<object>` (POST `data=<query>`; gooit `Error('Kaartdata (Overpass) niet bereikbaar')` bij netwerk/HTTP-fout).
- `classifyWay(tags) -> 'excluded' | 'uncountable' | 'countable'`
  - `excluded` (telt nergens mee): `highway` ∈ {construction, proposed, platform, corridor, elevator, abandoned, razed}, `area=yes`, `indoor=yes`.
  - `uncountable` (mag routearm zijn, nooit zijarm): `access` of `foot` ∈ {private, no, customers, delivery}, `service` ∈ {driveway, parking_aisle, drive-through, emergency_access}, `private=yes`.
  - anders `countable`.
- Privéterrein: de query haalt ook gesloten ways/relaties op met `access` ∈ {private, no} en (`landuse` | `leisure` | `amenity` | `barrier`) (`out geom`). `privateAreas(overpassJson) -> Polygon[]`; een way waarvan het middelpunt binnen zo'n polygoon ligt wordt `uncountable` (tenzij zelf expliciet `access=yes|permissive` of `foot=yes|designated`).
- `buildGraph(overpassJson) -> {nodes: Map<id,{lat,lon}>, adj: Map<id, Array<{neighbor:id, wayId, cls}>>}` — per way met `cls !== 'excluded'` elke opeenvolgende node-pair als twee-richtingskant; dubbele kanten (zelfde buur via ander way) blijven één arm (de "beste" cls: countable > uncountable).

- [x] **Step 1: Failing tests:** classifyWay voor elk tag-voorbeeld uit de lijst hierboven + `highway=footway` → countable, `highway=service`+`service=driveway` → uncountable, `highway=proposed` → excluded; buildGraph op kleine hand-gemaakte Overpass-JSON (T-kruising: 3 ways op node 1) → `adj.get(1).length === 3`; excluded way levert geen kanten; pad met middelpunt in een `landuse=residential`+`access=private` polygoon → uncountable, maar met `foot=designated` → countable; query bevat bbox in volgorde S,W,N,E.
- [x] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [x] **Step 5: Commit** `feat: OSM way classification and graph`

**DoD**
- [x] Elke tag-regel uit spec §5 stap 2 heeft een eigen test.
- [x] `fetchOverpass` wordt in tests nooit echt aangeroepen (geïnjecteerd).

---

### Task 5: Kruispunten op de route bepalen

**Files:** Create `server/geo/junctions.js`, `test/junctions.test.js`, `test/fixtures/junctions/*.json` (hand-gemaakte Overpass-JSON + routes)

**Interfaces:**
- Consumes: Task 2 (`geo.js`), Task 4 (`buildGraph`, `classifyWay`).
- Produces: `findJunctions(routePoints: {lat,lon}[], overpassJson, opts = {matchToleranceM: 12, mergeM: 5}) -> Array<{seq:number, lat, lon, routeDistanceM:number, source:'osm-node'|'crossing'|'roundabout', osmNodeId:number|null, osmWayId:number|null}>` gesorteerd op `routeDistanceM`, `seq` 0-based.

**Algoritme (niet bepaald door de tests, volg dit):**
1. Graaf via `buildGraph`. Kandidaat = node met ≥ 3 armen.
2. Per kandidaat alle **passages** zoeken: loop de route-segmenten af; aaneengesloten reeksen segmenten met afstand tot node ≤ `matchToleranceM` vormen één passage; positie = punt met minimale afstand → `routeDistanceM`.
3. Passage telt als **doorgang** als: er een arm is waarvan de richting (node → punt 15 m langs die way, of de buurnode als die dichterbij ligt) binnen 35° ligt van de omgekeerde inkomende routerichting (bearing van routepunt op `routeDistanceM−15` naar node), én een andere arm binnen 35° van de uitgaande routerichting (node → routepunt op `routeDistanceM+15`), én er minstens één **overige arm** met `cls === 'countable'` is. Bij start/einde van de route (geen 15 m beschikbaar) alleen de beschikbare richting eisen.
4. Checkpoint op de **exacte nodecoördinaat** (`source: 'osm-node'`).
4b. **Rotondes:** passages over nodes van ways met `junction=roundabout|circular` die aaneengesloten (zelfde ring) op de route liggen, worden **één** checkpoint op het zwaartepunt van de ring (`source: 'roundabout'`, `osmWayId` = ring-way, `routeDistanceM` = eerste passage). Telt alleen als de ring ≥ 1 countable arm heeft die niet de in- of uitgaande routearm is.
5. **Kruisingen zonder volgen:** voor elk routesegment × elke countable OSM-kant: `segmentIntersection`; tel mee als hoek tussen beide > 25° en er geen bestaand checkpoint binnen `matchToleranceM` ligt met `|routeDistance verschil| < 30 m` → `source: 'crossing'` op het snijpunt.
5b. **Ongelijkvloers telt nooit:** sla een kruising uit stap 5 over als de gekruiste way `bridge`/`tunnel` (≠ `no`) of `layer` ≠ 0 heeft, of als de way die de route op dat punt volgt (dichtstbijzijnde way binnen `matchToleranceM` met richting < 25° van de route) dat heeft. Bruggen en onderdoorgangen leveren dus geen checkpoint op (ze delen ook geen node, dus stap 2–4 vinden ze al niet).
6. Sorteer op `routeDistanceM`; voeg opeenvolgende checkpoints samen die < `mergeM` van elkaar liggen (houd `osm-node` boven `crossing`, anders de eerste). Nummer `seq`.

- [x] **Step 1: Failing tests** (elk met eigen fixture):
  - `rechtdoor_T`: route loopt rechtdoor over een T-kruising met countable zijpad → 1 checkpoint precies op node-coördinaat (afstand < 0,01 m), `source 'osm-node'`.
  - `oprit`: zelfde maar zijarm `service=driveway` → 0 checkpoints.
  - `prive_pad`: zijarm `access=private` → 0 checkpoints.
  - `parallel_pad`: kruising van een parallel pad 10 m naast de route (route volgt die wegen niet) → 0 checkpoints.
  - `gps_afwijking`: GPX-lijn ligt 6 m naast het OSM-pad → checkpoint toch op node-coördinaat.
  - `dubbele_passage`: route komt twee keer over dezelfde node → 2 checkpoints met verschillende `routeDistanceM`, zelfde `osmNodeId`.
  - `veld_kruising`: route steekt dwars een countable pad over zonder het te volgen → 1 checkpoint `source 'crossing'`.
  - `samenvoegen`: twee kruisingen 3 m uit elkaar → 1 checkpoint (mergeM 5); met `mergeM: 0` → 2.
  - `rotonde`: route rijdt een rotonde met 4 armen op en neemt de 2e afslag → precies 1 checkpoint `source 'roundabout'` op het zwaartepunt (±1 m).
  - `brug`: route volgt een `bridge=yes`-way over een countable pad zonder gedeelde node → 0 checkpoints; route volgt dat pad onder een brug door → 0 checkpoints.
  - `doodlopend`: zijstraat die doodloopt is wél een countable arm → 1 checkpoint.
  - Resultaat altijd gesorteerd, `seq` 0..n−1.
- [x] **Step 2: Run** → FAIL. **Step 3: Implement** volgens algoritme. **Step 4: Run** → PASS.
- [x] **Step 5: Commit** `feat: junction detection on route`

**DoD**
- [x] Alle 12 fixture-tests groen.
- [x] Checkpoints van bron `osm-node` liggen exact op OSM-node-coördinaten.
- [x] Regressietest op de **demoroute** (gemaakt in Task 17; deze test wordt daar toegevoegd zodra de fixtures bestaan): `findJunctions(demo-route.gpx, demo-overpass.json)` voldoet aan alle scenario's S1–S9 van de demoroute Abcoude (Task 17), elk `osm-node`-checkpoint ligt exact op een node uit de fixture, en geen enkel checkpoint heeft alleen `service=driveway`/`access=private` zijarmen.
- [ ] Visuele controle van de demoroute-kruispunten op luchtfoto in Task 22.

---

### Task 6: Afstrepen en overslaanregel (pure logica)

**Files:** Create `server/logic/progress.js`, `test/progress.test.js`

**Interfaces — Produces:**
- `computeProgress(checkpointCount: number, hitSeqs: number[]) -> {statuses: string[], lastHit: number}` — `hitSeqs` in volgorde van binnenkomst; negeert seq ≤ lastHit. Regel (spec §6): bij gat (k > lastHit+1) → oude open overgeslagen worden `rejected`, gat wordt `skipped_open`, streak = 1; zonder gat streak+1; bij streak ≥ 3 → alle `skipped_open` → `skipped_approved`.
- `applyOverrides(statuses: string[], overrides: Map<seq,string>) -> string[]` (override wint).
- `detectHits({prev: Fix|null, curr: Fix, checkpoints: {seq,lat,lon}[], lastHit: number, radiusM, lookahead, maxAccuracyM}) -> number[]` — `Fix = {lat, lon, accuracy, ts}`. Leeg als `curr.accuracy > maxAccuracyM`. Kijkt naar seq `lastHit+1 … lastHit+lookahead`; afstand = `distPointSegmentM(cp, prev, curr)` (of puntafstand als `prev` null of prev.accuracy > maxAccuracyM). Geeft het laagste geraakte seq plus direct opeenvolgende geraakte seqs daarna (bv. [4,5]), niets erna.

- [x] **Step 1: Failing tests:**
  - `[0,1,2]` van 5 → hit,hit,hit,pending,pending; lastHit 2.
  - `[0,3,4,5]` van 6 → 1,2 `skipped_approved`.
  - `[0,3,4]` van 6 → 1,2 `skipped_open` (pas 2 op rij).
  - `[0,3,6,7,8]` van 9 → 1,2 `rejected`; 4,5 `skipped_approved`.
  - `[2,1]` → 1 blijft `skipped_open` (terug telt niet).
  - Eerste hit op seq 2 → 0,1 `skipped_open`.
  - applyOverrides zet seq 1 op `hit`.
  - detectHits: lijnstuk dat checkpoint op 8 m passeert terwijl beide eindpunten 30 m weg zijn → geraakt (radius 15); accuracy 60 → `[]`; checkpoint seq 12 vlakbij maar lastHit 2, lookahead 8 → niet geraakt; twee checkpoints 4 en 5 beide binnen bereik → `[4,5]`; 4 en 6 binnen bereik → `[4]`.
- [x] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [x] **Step 5: Commit** `feat: checkpoint progress and skip rule`

**DoD**
- [x] Alle voorbeelden uit spec §6 als test aanwezig en groen.
- [x] Functies zijn puur (geen DB, geen `Date.now()`).

---

### Task 7: Klok (pure logica)

**Files:** Create `server/logic/clock.js`, `test/clock.test.js`

**Interfaces — Produces:**
- `ClockEvent = {type: 'start'|'pause'|'resume'|'stop', at: number}`
- `clockState(events: ClockEvent[], now: number) -> {status, elapsedMs, pausedMs, startedAt: number|null, finishedAt: number|null}`
- `canApply(events, type) -> {ok: boolean, error?: string}` — toegestaan: start vanuit not_started; pause vanuit running; resume vanuit paused **of finished** (Hervat na Stop draait de stop terug: de tijd tussen stop en resume telt **wel** mee); stop vanuit running of paused. Foutteksten in het Nederlands, bv. `'Klok loopt al'`.
- `runningMsBetween(events, from: number, to: number) -> number` (lopende tijd binnen venster; voor meldingen)
- `totalWithCorrections(elapsedMs: number, corrections: {deltaMs:number}[]) -> number`

- [x] **Step 1: Failing tests:** start 0, pause 60s, resume 120s, now 180s → elapsed 120 000, paused 60 000, status running; stop op 200s → finished, elapsed 140 000 en blijft gelijk bij later `now`; resume na stop op 260s, now 300s → running, elapsed 240 000 (stop teruggedraaid); `canApply([], 'pause').ok === false`; runningMsBetween met pauze in venster telt pauze niet; corrections −120 000 en +300 000 → totaal +180 000.
- [x] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [x] **Step 5: Commit** `feat: patrol clock state machine`

**DoD**
- [x] Elke overgang uit spec §6b getest, inclusief verboden overgangen.
- [x] Hervat-na-Stop gedrag gedocumenteerd in een codecommentaar.

---

### Task 8: Meldingen (pure logica)

**Files:** Create `server/logic/alerts.js`, `test/alerts.test.js`

**Interfaces — Produces:** `alertDue({clockEvents, lastHitAt: number|null, alreadySentForSinceRef: number, now, alertMinutes, finished: boolean}) -> {due: boolean, n: number}` — referentie = `lastHitAt ?? startedAt`; `running = runningMsBetween(events, ref, now)`; `n = floor(running / (alertMinutes*60000))`; `due = !finished && status running-or-paused && n > alreadySentForSinceRef`.

- [x] **Step 1: Failing tests:** 4:59 lopend → niet due; 5:00 → due n=1; 3 min lopen, 10 min pauze, 1 min lopen → niet due; 10:00 met al 1 verstuurd → due n=2; status finished → nooit; not_started → nooit.
- [x] **Step 2–4:** FAIL → implement → PASS.
- [x] **Step 5: Commit** `feat: no-checkpoint alert rule`

**DoD**
- [x] Pauze-scenario en herhaling getest en groen.

---

### Task 9: Database en repository

**Files:** Create `server/db/schema.sql`, `server/db/index.js`, `server/db/repo.js`, `test/repo.test.js`

**Interfaces — Produces:**
- `openDb(file: string | ':memory:') -> DatabaseSync` (voert schema uit, `PRAGMA foreign_keys=ON`, `journal_mode=WAL`).
- Tabellen (alle `id INTEGER PRIMARY KEY`, tijden in ms):
  - `hikes(name, date TEXT, status CHECK IN ('concept','active','finished'), settings_json, route_json, route_length_m REAL, created_at, finished_at)`
  - `checkpoints(hike_id → hikes ON DELETE CASCADE, seq, lat, lon, route_distance_m, source, osm_node_id)`
  - `teams(hike_id, name, color CHECK IN ('rood','geel','blauw','groen'), code UNIQUE, UNIQUE(hike_id,color))`
  - `fixes(hike_id, team_id NULL, leiding_name NULL, lat, lon, accuracy, ts, received_at)` + index `(team_id, ts)`
  - `hits(team_id, checkpoint_seq, at)`, `overrides(team_id, checkpoint_seq, status, by, at, PK(team_id, checkpoint_seq))`
  - `clock_events(team_id, type, at, by)`, `corrections(team_id, delta_ms, reason, by, at)`
  - `alerts(team_id, ref_at, n, created_at, dismissed_at, dismissed_by)`, `action_log(hike_id, actor, action, detail_json, at)`
- `createRepo(db) -> repo` met o.a.: `createHike({name,date,settings}) -> id`, `getHike(id)`, `listHikes()`, `updateHike(id, patch)`, `getActiveHike()`, `setHikeStatus(id, status, at)`, `deleteHike(id)`, `setRoute(id, points, lengthM)`, `replaceCheckpoints(hikeId, cps)`, `listCheckpoints(hikeId)`, `addCheckpoint`, `updateCheckpoint`, `deleteCheckpoint`, `createTeam({hikeId,name,color,code})`, `listTeams(hikeId)`, `getTeamByCode(code)`, `updateTeam`, `deleteTeam`, `insertFixes(rows)`, `listFixes({teamId?, hikeId, since?})`, `lastFix(teamId)`, `insertHit`, `listHits(teamId)`, `setOverride`, `listOverrides(teamId)`, `insertClockEvent`, `listClockEvents(teamId)`, `insertCorrection`, `deleteCorrection(id)`, `listCorrections(teamId)`, `insertAlert`, `listAlerts(hikeId, {open?})`, `dismissAlert(id, by, at)`, `log(hikeId, actor, action, detail)`, `listLog(hikeId)`.
- `DEFAULT_SETTINGS` geëxporteerd uit `repo.js` (waarden uit Global Constraints).

- [x] **Step 1: Failing tests** op `:memory:`: hike aanmaken met default settings; tweede team met zelfde kleur in dezelfde hike → gooit; hike verwijderen verwijdert teams/checkpoints (cascade); `getActiveHike()` null zonder actieve; fixes terug in ts-volgorde.
- [x] **Step 2–4:** FAIL → implement → PASS.
- [x] **Step 5: Commit** `feat: sqlite schema and repository`

**DoD**
- [x] Repo-tests groen; database-bestand verschijnt in `DATA_DIR` bij start van de server.
- [x] Geen SQL buiten `server/db/`.

---

### Task 10: Authenticatie

**Files:** Create `server/auth.js`, `server/routes/auth.js`, `test/auth.test.js`; Modify `server/app.js`

**Interfaces — Produces:**
- `signToken(payload, secret) -> string` / `verifyToken(token, secret) -> payload|null` (HMAC-SHA256, base64url, met `iat`).
- Payloads: `{role:'team', teamId, hikeId}` en `{role:'leiding', name}`.
- Middleware `requireRole(...roles)`; token via header `Authorization: Bearer` of cookie `ht_token`; zet `req.user`.
- `generateTeamCode() -> string` (6 tekens uit `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`).
- `POST /api/auth/team {code}` → 200 `{token, team:{id,name,color}, hike:{id,name}}`; 401 `{error:'Onbekende teamcode'}`; 403 `{error:'Deze hike is niet actief'}`.
- `POST /api/auth/leiding {code, name}` → 200 `{token, name}`; 401 `{error:'Onjuiste leidingcode'}`; naam verplicht (400).
- `GET /api/auth/me` → `req.user`.

- [x] **Step 1: Failing tests:** gemanipuleerd token → null; teamlogin op concept-hike → 403 met exacte tekst; leidinglogin zonder naam → 400; `/api/auth/me` zonder token → 401.
- [x] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat: code based auth`

**DoD**
- [x] Alle foutpaden getest met exacte Nederlandse teksten.
- [x] Codes zonder verwarrende tekens (0/O/1/I).

---

### Task 11: Hikes en teams API (levenscyclus)

**Files:** Create `server/services/hikeService.js`, `server/routes/hikes.js`, `server/routes/teams.js`, `test/hikes.api.test.js`; Modify `server/app.js`

**Interfaces — Produces (alle routes `requireRole('leiding')`):**
- `GET /api/hikes` → lijst `{id,name,date,status,teamCount,fastest:{teamName,totalMs}|null}` nieuwste eerst.
- `POST /api/hikes {name, date, copyFrom?}` → `{id}`; `copyFrom` kopieert route, checkpoints, settings en teamnamen+kleuren met **nieuwe** codes.
- `GET /api/hikes/:id` → `{hike, checkpoints, teams:[{...team, code}]}`.
- `PATCH /api/hikes/:id {name?, date?, settings?}` (settings gevalideerd: radiusM 5–50 → anders 400).
- `POST /api/hikes/:id/activate` → 409 `{error:'Er is al een actieve hike'}` als een andere actief is; 400 als route of teams ontbreken.
- `POST /api/hikes/:id/finish` → stopt lopende/gepauzeerde klokken met `stop` op `now()`, status `finished`, `finished_at`.
- `POST /api/hikes/:id/reopen` → `finished` → `active` (zelfde 409-regel).
- `DELETE /api/hikes/:id` → alleen als niet `active` (anders 409).
- `POST /api/hikes/:id/teams {name, color}` (max 4; kleur uniek → 409 `{error:'Kleur is al in gebruik'}`), `PATCH/DELETE /api/teams/:id`, `POST /api/teams/:id/new-code`.
- `GET /api/teams/:id/qr.svg` → SVG-QR van `<origin>/patrol.html?code=<CODE>`.
- Elke mutatie → `repo.log(...)`.

- [x] **Step 1: Failing tests** (incl. Review Focus 5): tweede activatie → 409; finish met team in `running` → clockState `finished` met `finishedAt` = finish-tijd; teamlogin na finish → 403; copyFrom geeft andere codes maar zelfde kleuren; 5e team → 400 `'Maximaal 4 teams'`; radiusM 60 → 400.
- [x] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat: hike lifecycle and team management API`

**DoD**
- [x] Levenscyclus concept → active → finished → active → finished werkt via API (test).
- [x] QR-endpoint geeft geldige SVG (`<svg` aan begin).

---

### Task 12: GPX-upload en checkpoint-API

**Files:** Modify `server/routes/hikes.js`, `server/services/hikeService.js`; Create `test/checkpoints.api.test.js`

**Interfaces — Produces:**
- `POST /api/hikes/:id/gpx` (body: raw GPX, `Content-Type: application/gpx+xml` of `text/xml`, max 5 MB) → `{points: n, lengthM}`; alleen in `concept`, anders 409 `{error:'Route kan alleen in concept worden aangepast'}`.
- `POST /api/hikes/:id/checkpoints/compute` → roept `deps.fetchOverpass` + `findJunctions` aan met hike-settings, vervangt checkpoints → `{count}`; Overpass-fout → 502 met de foutmelding uit Task 4.
- `POST /api/hikes/:id/checkpoints {lat, lon, snap?: boolean}` → bij `snap` naar dichtstbijzijnde OSM-node binnen 25 m uit de laatst opgehaalde Overpass-data (gecached per hike in geheugen); `routeDistanceM` = projectie op route; daarna hernummeren.
- `PATCH /api/checkpoints/:id {lat, lon}`, `DELETE /api/checkpoints/:id` → hernummeren op `routeDistanceM`.
- Checkpoints wijzigen alleen in `concept` (409 anders).

- [x] **Step 1: Failing tests** met fake `fetchOverpass` (fixture `rechtdoor_T` uit Task 5): upload → compute → 1 checkpoint; handmatig toevoegen vóór bestaande → seq's hernummerd; wijzigen in `active` → 409; Overpass gooit → 502 met tekst.
- [x] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat: GPX upload and checkpoint editing API`

**DoD**
- [x] Volledige flow upload → compute → bewerk werkt in tests zonder netwerk.
- [x] Na elke wijziging zijn seq's 0..n−1 op volgorde van routeafstand.

---

### Task 13: Locaties verwerken + realtime

**Files:** Create `server/services/tracking.js`, `server/realtime.js`, `server/routes/locations.js`, `test/tracking.test.js`; Modify `server/app.js`

**Interfaces:**
- Consumes: Tasks 6, 7, 9, 10.
- Produces:
  - `POST /api/locations {fixes: Fix[]}` (rol team of leiding; max 500 per request) → `{accepted: n, clock}` (clock alleen voor team). Team van niet-actieve hike → 403.
  - `createTracking({repo, realtime, now}) -> {ingest(user, fixes) -> result}`: sorteert fixes op `ts`, negeert `ts` ouder dan laatst opgeslagen fix van dat team, slaat op, en per team-fix in volgorde: `detectHits` → `insertHit` per seq; **auto-start** (klok `not_started`, vorige fix binnen `radiusM` van routestart, huidige erbuiten → `start` op `curr.ts`); **auto-finish** (klok `running`, fix binnen `radiusM` van laatste routepunt, en (laatste hit-checkpoint `routeDistanceM ≥ 0.5 × routeLength` of (0 checkpoints en elapsed ≥ 10 min)) → `stop` op `curr.ts`).
  - `realtime` = `createRealtime(io, {verifyToken})`: socket-auth via token in handshake; leiding joint `hike:<id>` van de actieve hike, team joint `team:<id>`. Emit helpers: `emitLocation(hikeId, {kind:'team'|'leiding', id, name, color, lat, lon, accuracy, ts})`, `emitProgress(hikeId, {teamId, statuses, lastHitAt})`, `emitClock(hikeId, teamId, clock)` (naar hike-room én team-room), `emitAlert(hikeId, alert)`, `emitHike(hikeId, hike)`.
  - `GET /api/hikes/:id/live` (leiding) → snapshot `{hike, checkpoints, teams:[{id,name,color, lastFix, statuses, lastHitAt, clock, totalMs, corrections}], leiding:[{name,lastFix}], openAlerts}`.
  - `GET /api/patrol/status` (team) → `{team, hike:{name}, clock, serverNow}`.

- [x] **Step 1: Failing tests** (Review Focus 1 en 2):
  - Fixes langs een synthetische rechte route met 3 checkpoints → 3 hits, statuses hit×3.
  - Fix met accuracy 80 midden op een checkpoint → geen hit.
  - Buffer: fixes in omgekeerde volgorde aangeleverd → zelfde resultaat als in volgorde.
  - Auto-start: fix in startcirkel, daarna buiten → clock running, `startedAt` = ts tweede fix.
  - Rondroute (start = finish): fix bij finish 1 min na start → **geen** stop; na hits tot > 50% routeafstand en terug bij finish → stop.
  - Leiding-fix wordt opgeslagen met `leiding_name` en niet gebruikt voor hits.
- [x] **Step 2–4:** FAIL → implement → PASS.
- [x] **Step 5: Commit** `feat: location ingest, auto start/finish and realtime`

**DoD**
- [x] Alle tracking-tests groen.
- [x] Twee socket-clients in een test (leiding + team) ontvangen `location` resp. `clock` events na een ingest.

---

### Task 14: Tijdbediening, correcties en handmatige checkpointstatus

**Files:** Modify `server/routes/teams.js`, `server/routes/hikes.js`; Create `test/timing.api.test.js`

**Interfaces — Produces (leiding):**
- `POST /api/teams/:id/clock {action: 'start'|'pause'|'resume'|'stop'}` → nieuwe clock; ongeldige overgang → 409 met tekst uit `canApply`. Emit `clock`.
- `POST /api/hikes/:id/clock {action: 'start'|'pause'|'resume'}` → past toe op alle teams waarvoor `canApply` ok is → `{applied: teamIds}`.
- `POST /api/teams/:id/corrections {deltaSeconds: number (≠0), reason: string (verplicht)}` → correctie; `DELETE /api/corrections/:id`. Toegestaan in `active` en `finished` (niet in concept).
- `PUT /api/teams/:id/checkpoints/:seq {status: one of 5 statussen | null}` → override (null = verwijderen); emit `progress`.
- Alle acties met `by = req.user.name` in `action_log`.

- [x] **Step 1: Failing tests:** pause op not_started → 409 `'Klok is nog niet gestart'`; start-all slaat al gestarte teams over; correctie zonder reden → 400; correctie in `finished` hike toegestaan en `totalMs` klopt; override `hit` maakt status `hit` in `/live`.
- [x] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat: manual clock control, corrections and overrides`

**DoD**
- [x] Elke knop uit spec §6b heeft een endpoint met test.
- [x] Action-log bevat de naam van de leiding bij elke handmatige actie.

---

### Task 15: Meldingenloop

**Files:** Create `server/services/alertLoop.js`, `test/alertLoop.test.js`; Modify `server/index.js`, `server/routes/hikes.js`

**Interfaces — Produces:**
- `createAlertLoop({repo, realtime, now, intervalMs = 5000}) -> {tick(): void, start(), stop()}` — per team van de actieve hike: `alertDue` met `alreadySentForSinceRef` = max `n` uit `alerts` met `ref_at` = huidige referentie (zo geen dubbele meldingen na herstart); bij due → `insertAlert` + `emitAlert({id, teamId, teamName, color, minutes: n*alertMinutes, createdAt})`.
- `POST /api/alerts/:id/dismiss` (leiding) → `dismissed_at/by`; emit `alertDismissed {id}`.

- [x] **Step 1: Failing tests** met fake `now` (Review Focus 4): na 5:00 één alert; tweede `tick` op 5:01 geen nieuwe; nieuwe loop-instantie (herstart) op 5:02 geen nieuwe; 10:00 → n=2; hit op 6:00 reset referentie (pas weer op 11:00); pauze stelt melding uit.
- [x] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat: alert loop`

**DoD**
- [x] Geen dubbele meldingen na herstart (test).
- [x] `server/index.js` start de loop alleen als er een actieve hike is (controleert per tick).

---

### Task 16: Geschiedenis- en export-API

**Files:** Create `server/services/export.js`, `server/routes/export.js`, `test/export.test.js`

**Interfaces — Produces (leiding):**
- `GET /api/hikes/:id/results` → `{hike, checkpoints, teams:[{id,name,color, statuses, counts:{hit,skipped_approved,skipped_open,rejected,pending}, clock, corrections, totalMs, rank}], alerts, log}`; rank op `totalMs` (alleen finished teams, anderen `null`).
- `GET /api/hikes/:id/tracks` → `{teams:[{id,name,color, fixes:[[lat,lon,ts]]}]}` (gedecimeerd: max 1 punt per 5 s).
- `GET /api/hikes/:id/export.csv` → `text/csv; charset=utf-8` met BOM, `;`-gescheiden, kolommen: `Plaats;Team;Kleur;Gemeten tijd;Correcties;Eindtijd;Gehaald;Overgeslagen goedgekeurd;Overgeslagen open;Afgekeurd;Gemist` (tijden `u:mm:ss`).
- `GET /api/teams/:id/track.gpx` → GPX 1.1 met `<trk>` van alle fixes.
- `formatDuration(ms) -> 'u:mm:ss'` (negatief met `-`).

- [x] **Step 1: Failing tests:** CSV-header exact zoals hierboven; rank 1 = kleinste totalMs; GPX bevat evenveel `<trkpt` als fixes; `formatDuration(5263000) === '1:27:43'`.
- [x] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat: results, tracks and export`

**DoD**
- [x] CSV opent correct in Excel (NL) — Claude controleert BOM + `;` in test.
- [x] GPX-export is valide XML (parsebaar met `parseGpx` uit Task 3, test).

---

### Task 17: Simulator (ontwikkeltool)

**Files:** Create `scripts/simulate.js`, `scripts/make-demo-route.js`, `test/fixtures/demo-route.gpx`, `test/fixtures/demo-overpass.json`, `test/fixtures/demo-scenarios.json`, `test/junctions.demo.test.js`

**Demoroute Abcoude** (er is nog geen echte route gekozen; de gebruiker wil dat de demoroute door het dorp **Abcoude** gaat en zoveel mogelijk omstandigheden test).

`node scripts/make-demo-route.js` haalt eenmalig Overpass-data op voor Abcoude en directe omgeving (bbox ca. 52.260,4.945 → 52.290,5.000), bewaart die als `demo-overpass.json`, en bouwt met Dijkstra over de graaf uit Task 4 een rondwandeling van ca. 6–9 km langs een vaste lijst tussenpunten (in het script als coördinaten vastgelegd, door de implementer gekozen zodat alle scenario's hieronder voorkomen). Het script schrijft `demo-route.gpx` en `demo-scenarios.json` (per scenario de betrokken OSM-node-/way-id's en de verwachte uitkomst) en drukt een scenariorapport af. Alle drie bestanden worden gecommit, zodat tests offline en reproduceerbaar zijn.

Verplichte scenario's (elk ≥ 1 keer op de route, elk een eigen test in `test/junctions.demo.test.js`):

| # | Scenario | Verwacht |
|---|---|---|
| S1 | **Dorpskern Abcoude**: dicht stratenpatroon met veel woonstraat-kruisingen | ≥ 6 checkpoints binnen de bebouwde kom, elk op een OSM-node |
| S2 | **Opritten / privé**: route passeert nodes waar de enige zijarm een `service=driveway`, `parking_aisle` of `access=private` way is | geen checkpoint op die nodes |
| S3 | **Rotonde** (bv. aan de rand van het dorp) | precies 1 checkpoint `roundabout` per passage |
| S4 | **Brug of onderdoorgang** (bv. over het Gein/de Angstel, of onder spoor/A2 door) | geen checkpoint op het ongelijkvloerse kruispunt |
| S5 | **Heen-en-terug-stuk**: route loopt een doodlopend stuk in en via dezelfde weg terug | het kruispunt aan het begin van dat stuk levert 2 checkpoints met hetzelfde `osmNodeId` |
| S6 | **Buitengebied** (polder/dijk langs Gein of Angstel): lang stuk zonder zijwegen | ≥ 800 m route met hoogstens 1 checkpoint (gebruikt voor de 5-minutenmelding) |
| S7 | **Mix van wegtypes**: voetpad/fietspad (`footway`/`cycleway`/`path`) én woonstraat (`residential`) | beide types komen als gevolgde way voor; kruispunten op beide worden gevonden |
| S8 | **Oversteek van een doorgaande weg** gelijkvloers | 1 checkpoint op de kruising |
| S9 | **Rondroute**: start = finish | eerste en laatste routepunt < 15 m van elkaar |

Kan een scenario in Abcoude echt niet gevonden worden, dan meldt de implementer dat in het rapport en kiest het dichtstbijzijnde alternatief in dezelfde bbox; de reviewer controleert dat.

**Interfaces — Produces:** `node scripts/simulate.js --url http://localhost:3001 --codes ABC123,DEF456,... --gpx test/fixtures/demo-route.gpx [--speed 10] [--noise 5] [--scenario grondig] [--skip team:3-4] [--stall team:400] [--bad-gps team:from-to] [--offline team:from-to]` — logt per team in en loopt de route met ~5 km/u × speed; ruis in meters (accuracy = ruis+3). Opties (tijden in gesimuleerde seconden vanaf start):
- `--skip team:a-b` — team neemt een alternatieve straat (Dijkstra over de demo-graaf, zonder de nodes van checkpoints a..b) en sluit daarna weer aan.
- `--stall team:s` — team staat `s` seconden stil op de helft van de route.
- `--bad-gps team:from-to` — in dat venster accuracy 80 m en ruis 40 m (mag niets afstrepen).
- `--offline team:from-to` — in dat venster geen uploads; daarna in één batch (test buffer + volgorde).
- `--scenario grondig` = vaste combinatie voor de eindvalidatie: **rood** loopt perfect; **geel** slaat 2 checkpoints in de dorpskern over via een andere straat en haalt daarna 3 op rij (→ `skipped_approved`); **blauw** heeft 60 s slechte GPS, 120 s offline en blijft 6 min stilstaan (→ melding, gebufferde punten correct verwerkt); **groen** slaat 1 checkpoint over, haalt er 1, slaat er weer 1 over en haalt dan 3 op rij (→ eerste `rejected`, tweede `skipped_approved`).

- [x] **Step 1:** `make-demo-route.js` implementeren en draaien; fixtures committen; `test/junctions.demo.test.js` schrijven en groen krijgen.
- [ ] **Step 2:** `simulate.js` implementeren (geen unit-test; dit is het validatiegereedschap).
- [ ] **Step 3: Verify:** server lokaal starten, demo-hike via API aanmaken (curl), simulator met `--speed 20` → server-log/`/live` toont hits voor alle teams en een gefinishte klok.
- [ ] **Step 4: Commit** `chore: demo route and location simulator`

**DoD**
- [x] `demo-route.gpx` is een rondroute van 6–9 km door Abcoude die alleen over bestaande OSM-paden loopt.
- [x] Scenariorapport toont S1–S9 allemaal aanwezig; `junctions.demo.test.js` groen met één test per scenario.
- [ ] Simulator laat 4 teams tegelijk lopen zonder fouten.
- [ ] `--scenario grondig` levert in `/results` precies de verwachte statussen per team (rood alles `hit`; geel `skipped_approved`; groen 1× `rejected` + 1× `skipped_approved`; blauw ≥ 1 melding en geen hits tijdens slechte GPS).

---

### Task 18: Frontend-basis, inlogpagina en PWA-shell

**Files:** Create `public/index.html`, `public/css/app.css`, `public/js/shared/{api.js,format.js,colors.js,wakeLock.js,geoSender.js}`, `public/manifest.webmanifest`, `public/sw.js`, `public/icons/*`; Modify `server/app.js` (static: `public/`, `/vendor/leaflet` → `node_modules/leaflet/dist`)

**Interfaces — Produces:**
- `api.js`: `apiFetch(path, {method, body}) -> Promise<json>` (token uit `localStorage.ht_token`, gooit `Error(body.error)`), `connectSocket() -> io socket`.
- `format.js`: `formatDuration(ms)` (zelfde uitvoer als server), `formatAgo(ms) -> '12 s geleden'`, `formatTime(ts) -> 'HH:MM:SS'`.
- `colors.js`: `TEAM_COLORS = {rood:'#d62828', geel:'#f2c200', blauw:'#1d4ed8', groen:'#15803d'}`.
- `wakeLock.js`: `keepAwake() -> {active(): boolean, onChange(cb)}` (herclaimt bij `visibilitychange`).
- `geoSender.js`: `startSending({intervalMs = 3000, provider = window.__geoProvider ?? navigator.geolocation, onStatus})` — `watchPosition({enableHighAccuracy:true, maximumAge:0})`, buffer in IndexedDB (`ht-buffer`), batch-POST naar `/api/locations`, `onStatus({lastSentAt, lastAccuracy, queued, online, error})`.
- `index.html`: twee tabbladen "Patrouille" (teamcode; vult `?code=` automatisch in) en "Leiding" (code + naam) → redirect naar `patrol.html` resp. `leiding.html`.
- Service worker cachet app-shell (html/css/js/vendor), nooit `/api/*`.

- [x] **Step 1:** Implementeren.
- [x] **Step 2: Verify (Claude, ingebouwde browser):** server lokaal + actieve demo-hike; `http://localhost:3000/?code=XXXXXX` vult code in en logt in; foute code toont `Onbekende teamcode`; leiding-login werkt. Console zonder fouten. Lighthouse-check niet nodig, wel: manifest laadt en SW registreert (`navigator.serviceWorker.controller` na reload).
- [x] **Step 3: Commit** `feat: frontend base, login and PWA shell`

**DoD**
- [x] Inloggen werkt voor beide rollen in de browser; foutmeldingen zichtbaar.
- [x] Manifest + SW actief; `/api` nooit uit cache (gecontroleerd via netwerk-tab).
- [x] Mobiele weergave (375×812) zonder horizontaal scrollen.

---

### Task 19: Patrouillescherm

**Files:** Create `public/patrol.html`, `public/js/patrol.js`

**Interfaces — Consumes:** Task 18, `GET /api/patrol/status`, socket `clock`.

Inhoud (spec §4 + §6b), **geen kaart en geen checkpoints**:
- Teamnaam in teamkleur; groot: lopende tijd (`u:mm:ss`, lokaal doortellend vanaf server-`clock` + `serverNow`-offset), of "Nog niet gestart", "Gepauzeerd", "Gefinisht — eindtijd 1:27:43".
- Bij overgang naar `running` (eerste keer): melding **"Jullie tijd is gestart!"** + `navigator.vibrate(300)`.
- Statusregels: "Laatste locatie verzonden: 14:03:12 (5 s geleden)", "Nauwkeurigheid: ± 6 m" (groen ≤10, oranje ≤25, rood >25), verbinding, "Nog te versturen: n".
- Startknop "Start tracking" (nodig voor toestemming + wake lock), instructie "Laat dit scherm open staan en vergrendel je telefoon niet."; waarschuwing "Scherm is uit geweest — tracking was onderbroken" na `visibilitychange` terug naar zichtbaar.

- [x] **Step 1:** Implementeren.
- [x] **Step 2: Verify (Claude, ingebouwde browser, mobiel 375×812):** `window.__geoProvider` injecteren met een fake die posities langs de demo-route levert; scherm toont tijdstip + nauwkeurigheid die verversen; via leiding-API `start` → melding verschijnt en klok loopt; `stop` → eindtijd zichtbaar; offline zetten (provider blijft leveren, fetch faalt) → "Nog te versturen" loopt op en loopt terug naar 0 na online.
- [x] **Step 3: Commit** `feat: patrol screen`

**DoD**
- [x] Alle elementen hierboven zichtbaar en kloppend in de browsercheck.
- [x] Geen kaart- of checkpointdata in de netwerkresponses voor de teamrol.

---

### Task 20: Leiding — live kaart

**Files:** Create `public/leiding.html`, `public/js/leiding/map.js`, `public/js/leiding/main.js`

**Interfaces:**
- Consumes: `/api/hikes/:id/live`, socket `location`, `progress`, `clock`.
- Produces: `createMap(el) -> {setRoute(points), setCheckpoints(cps), setTeamFilter(color|null), updateTeam(team), updateTeamPosition(teamId, fix), updateLeidingPosition(name, fix), setStatuses(teamId, statuses)}`.

Weergave (spec §4):
- OSM-tegels + laag "Luchtfoto (PDOK)" (`https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg`).
- Route als lijn; teams als stip in teamkleur met naam + spoor van laatste 15 min; leiding grijze stip met naam; leiding deelt zelf locatie via `geoSender` (schakelaar "Deel mijn locatie").
- Checkpoints: modus **Alle teams** = genummerd rondje met 4 kwadranten (SVG `divIcon`) per teamkleur: vol = `hit`, leeg = `pending`, gearceerd = `skipped_open`, vol + ✓ = `skipped_approved`, zwart ✕ = `rejected`. **Filterknoppen** Alle/Rood/Geel/Blauw/Groen → groot rondje in statuskleur voor dat team.
- Popup op checkpoint: nummer + status per team.

- [x] **Step 1:** Implementeren.
- [ ] **Step 2: Verify (Claude, ingebouwde browser + simulator 4 teams, `--skip 3-4`):** stippen bewegen live; sporen in juiste kleur; kwadranten vullen per team; team met skip toont gearceerd → ✓ na 3 op rij; filterknoppen werken; screenshot gemaakt en bekeken.
- [ ] **Step 3: Commit** `feat: leiding live map`

**DoD**
- [ ] Live updates < 5 s vertraging zichtbaar.
- [ ] Alle 5 statussen visueel onderscheidbaar in beide modi (screenshot).
- [ ] Werkt op telefoonformaat en laptop.

---

### Task 21: Leiding — teampaneel, tijden en meldingen

**Files:** Create `public/js/leiding/panel.js`; Modify `public/leiding.html`, `public/js/leiding/main.js`

Inhoud:
- Per team (teamkleur): laatste update + nauwkeurigheid, tellers gehaald/overgeslagen/afgekeurd, laatst gehaald checkpoint + tijd sinds, klokstatus en tijd, knoppen **Start / Pauze / Hervat / Stop** (alleen geldige knoppen actief), plus **Start alle / Pauzeer alle / Hervat alle**.
- Tijdenoverzicht (klassement): gemeten tijd, correcties (lijst met reden, verwijderknop), eindtijd na correctie; formulier "Correctie: [+/−] [mm:ss] [reden]".
- Checkpointstatus handmatig wijzigen via popup op kaart (selectbox 5 statussen + "automatisch").
- Meldingen: toast bovenin "⚠ Rood: 5 min geen checkpoint" + geluid (Web Audio piep) + lijst open meldingen met "Gezien"-knop; geluid pas na eerste klik ("Geluid aan").

- [ ] **Step 1:** Implementeren.
- [ ] **Step 2: Verify (Claude, simulator met `--stall`):** melding verschijnt binnen 10 s na 5 min (gebruik in dev een hike met `alertMinutes: 1`), wegklikken werkt voor alle leiding-tabs; Pauze → klok staat stil, Hervat → loopt verder; correctie −2:00 verandert eindtijd en klassement; override zet kwadrant om.
- [ ] **Step 3: Commit** `feat: leiding team panel, timing controls and alerts`

**DoD**
- [ ] Elke knop getest in de browser met zichtbaar resultaat.
- [ ] Twee leidingtabs tegelijk blijven synchroon (melding gezien, correcties).

---

### Task 22: Beheer — hikes, route, checkpoints en teams

**Files:** Create `public/beheer.html`, `public/js/beheer.js`

Inhoud (spec §4 Beheer + §4b):
- Lijst hikes + "Nieuwe hike" (naam, datum, optioneel "kopie van").
- Per hike (concept): GPX-upload → "Kruispunten berekenen" → kaart-editor: klik op kaart = checkpoint toevoegen (snap naar OSM-node), sleep = verplaatsen, popup "Verwijderen"; teller aantal checkpoints.
- Instellingen: afstreepstraal (5–50 m) met uitleg en de gemeten nauwkeurigheid per team (mediaan/p90 uit fixes van deze of vorige hike), meldingsdrempel, vooruitkijkvenster, samenvoegafstand.
- Teams: naam + kleurkeuze (alleen vrije kleuren), code, QR-code, "Nieuwe code".
- Knoppen: Activeren, Afronden (bevestiging), Heropenen, Verwijderen (bevestiging, niet bij actief).

- [ ] **Step 1:** Implementeren (incl. endpoint `GET /api/hikes/:id/accuracy` → `{teams:[{teamId, medianM, p90M, n}]}` met test in `test/hikes.api.test.js`).
- [ ] **Step 2: Verify (Claude, ingebouwde browser, live Overpass, `test/fixtures/demo-route.gpx`):** kruispunten liggen op kaart-kruisingen (luchtfotolaag), geen checkpoints op opritten; toevoegen/verplaatsen/verwijderen hernummert; QR scant naar juiste URL (decoderen via screenshot-inspectie of URL in SVG-title); activeren/afronden/heropenen werken.
- [ ] **Step 3: Commit** `feat: admin pages for hikes, checkpoints and teams`

**DoD**
- [ ] Een nieuwe hike kan volledig via de UI worden voorbereid en geactiveerd, zonder curl.
- [ ] Screenshot van kruispunten op luchtfoto bekeken; afwijkingen genoteerd in het PR/commitbericht.

---

### Task 23: Geschiedenispagina's

**Files:** Create `public/geschiedenis.html`, `public/js/geschiedenis.js`, `public/hike.html`, `public/js/hike.js`

Inhoud (spec §4b): lijst alle hikes (nieuwste eerst, datum, status, teams, snelste tijd); detail met kaart (route, checkpoints, sporen per teamkleur, **tijdschuif** die posities op tijdstip t toont), checkpoint-resultaat per team, klassement incl. correcties en redenen, log van meldingen/acties, knoppen "Exporteer CSV" en "GPX per team".

- [ ] **Step 1:** Implementeren.
- [ ] **Step 2: Verify (Claude):** na een gesimuleerde en afgeronde hike: lijst toont hem; tijdschuif beweegt stippen langs sporen; CSV download opent met juiste kolommen; GPX download heeft punten.
- [ ] **Step 3: Commit** `feat: history pages`

**DoD**
- [ ] Afgeronde hike volledig terug te kijken.
- [ ] Afgeronde hike is alleen-lezen in de UI (geen bewerkknoppen behalve Heropenen).

---

### Task 24: Docker-stack opzetten en uitroldocumentatie

**Files:** Create `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `docs/DEPLOY.md`, `README.md`

- `Dockerfile`: `node:24-alpine`, `npm ci --omit=dev`, `USER node`, `EXPOSE 3000`, `CMD ["node","server/index.js"]`, healthcheck op `/api/health`.
- `docker-compose.yml`: project `hike-tracker`, service `hike-tracker`, `ports: ["127.0.0.1:3000:3000"]`, `env_file: .env`, volume `hike-data:/app/data`, `restart: unless-stopped`.
- `docs/DEPLOY.md` (NL): `.env` invullen; `docker compose up -d --build`; Tailscale Funnel eenmalig aanzetten in de beheerconsole; `tailscale funnel --bg 3000`; slaapstand uit; checklist "dag van de hike" (pc aan, Docker Desktop + Tailscale draaien, testlogin met één telefoon, hike activeren).
- Claude zet de stack zelf op (Docker is toegestaan voor opzetten). De **functionele** validatie blijft lokaal (Global Constraints); in Docker worden alleen opzet-checks gedaan.
- `.env` voor productie: Claude genereert `TOKEN_SECRET` (random 32 bytes) en een `LEIDING_CODE`, zet ze alleen in `.env` (niet in de chat) en vertelt de gebruiker waar die staat. `.env` wordt nooit gecommit.

- [ ] **Step 1:** Bestanden schrijven.
- [ ] **Step 2: Verify lokaal:** `npm ci --omit=dev` slaagt; `PORT=3001 node server/index.js` start met alleen productie-dependencies.
- [ ] **Step 3: Opzetten:** `docker compose up -d --build`; `docker compose ps` toont `healthy`; `curl http://localhost:3000/api/health` geeft `{"ok":true}`; na `docker compose restart` bestaat een vooraf aangemaakte hike nog (volume `hike-data`).
- [ ] **Step 4: Publiek:** Tailscale Funnel is al actief (2026-12-02): `https://homebound.duiker-fahrenheit.ts.net` → `http://127.0.0.1:3000`. Controleer alleen met `tailscale funnel status` dat dit nog zo is en dat `https://homebound.duiker-fahrenheit.ts.net/api/health` `{"ok":true}` geeft zodra de stack draait. Funnel niet uit- of omzetten zonder bevestiging van de gebruiker.
- [ ] **Step 5: Commit** `chore: docker stack and deploy guide`

**DoD**
- [ ] Startcommando uit Dockerfile werkt lokaal met alleen productie-dependencies.
- [ ] Stack `hike-tracker` draait, container `healthy`, data overleeft herstart (opzet-check, geen functionele validatie).
- [ ] `https://homebound.duiker-fahrenheit.ts.net/api/health` geeft `{"ok":true}`.
- [ ] `DEPLOY.md` beschrijft elke stap die de gebruiker zelf moet doen, inclusief Funnel aanzetten.

---

### Task 25: Eindvalidatie (Claude)

- [ ] **Step 1:** `npm test` → alles groen (noteer aantal tests).
- [ ] **Step 2:** Volledige generale repetitie lokaal: hike aanmaken via UI met `demo-route.gpx`, 4 teams, activeren, simulator met `--scenario grondig` (4 teams, `alertMinutes: 1`), leidingscherm + patrouillescherm in ingebouwde browser naast elkaar, afronden, geschiedenis + exports controleren.
- [ ] **Step 3:** Controleer elke regel van de spec (§4–§8) af in een tabel in `docs/VALIDATION.md` (eis → hoe gevalideerd → resultaat).
- [ ] **Step 4: Commit** `docs: validation report`

**DoD**
- [ ] `docs/VALIDATION.md` heeft voor elke spec-eis een resultaat; open punten expliciet genoemd.
- [ ] Test op echte telefoons (via Tailscale Funnel) staat als **actie voor de gebruiker** in `VALIDATION.md`, want dat valt buiten de validatie door Claude.
- [ ] Echte route (zodra gekozen): als nieuwe fixture opnemen en de kruispunten-controle uit Task 22 herhalen; staat als open actie in `VALIDATION.md`.
