# Uitbreidingen ronde 2 — Implementatieplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Doel:** de wensenlijst van 2026-12-05 uitvoeren: kleine verbeteringen aan leidingscherm en archief, betrouwbaarder kaartdata
ophalen, duidelijkere meldingen/menu/toelichtingen, een strakke hike-levenscyclus (archief = alleen-lezen), power-ups en chat,
6 patrouillekleuren en een wedstrijdmodus voor 30–100+ patrouilles.

**Architectuur:** zelfde stack als nu (Node ≥ 24, Express, Socket.IO, `node:sqlite`, vanilla JS + Leaflet, geen build-stap).
Pure logica onder `server/logic/` (TDD met `node --test`), services/routes eromheen, frontend per pagina onder `public/js/`.
Gedeelde frontend-bouwstenen (melding, info-pop-up, menu) komen in `public/js/shared/` en het design system.

**Tech stack:** express, socket.io, leaflet, fast-xml-parser, qrcode (geen nieuwe dependencies).

**Spec:** `docs/superpowers/specs/2026-12-02-hike-tracker-design.md` (blijft geldig) + de eisen F1–F23 hieronder (wensenlijst van de
gebruiker, 2026-12-05) + de keuzes K1–K10.

**Status:** ✅ **goedgekeurd door de gebruiker op 2026-12-05**, inclusief alle keuzes K1–K10 (K1 = herbouw van de tabel `teams`:
expliciet toestemming gegeven) en de aanvullingen F21–F23. Uitvoering: subagent-driven, in een nieuwe sessie.

## Eisen (wensenlijst 2026-12-05)
| # | Eis | Taak |
|---|---|---|
| F1 | Pop-up van een leiding: de naam staat al in de kop, dus niet nóg eens boven het telefoonnummer | 5 |
| F2 | Navigatie naar een patrouille: de kaart volgt mij, mijn locatie in het midden, ver genoeg ingezoomd om de route te volgen; ik kan zelf in-/uitzoomen en dat zoomniveau blijft tijdens het volgen | 6 |
| F3 | Archief: het gelopen spoor loopt mee met de tijdlijn (niet meteen het hele spoor zichtbaar) | 7 |
| F4 | "Kaartdata (Overpass) niet beschikbaar" bij Kruispunten berekenen: oorzaak uitzoeken (zie analyse) en oplossen | 1 |
| F5 | Toelichtingen bij instellingen niet meer altijd zichtbaar, maar achter een info-icoontje naast de titel (tik → info-pop-up); alle toelichtingen herschreven in eenvoudige taal | 4 |
| F6 | Alle meldingen: sluitkruisje én na 30 s automatisch weg (nu blijft o.a. de Overpass-fout staan); alle meldingen nagelopen | 2 |
| F7 | Geen losse, verwarrende menu-iconen meer: alle menu-opties onder één algemene menuknop | 3 |
| F8 | "Geschiedenis" heet voortaan "Archief" | 3 |
| F9 | Archief toont alleen afgeronde hikes; beheer alleen concept- en actieve hikes; "Kopie van" kan nog steeds van gearchiveerde hikes | 8 |
| F10 | Een afgeronde (gearchiveerde) hike is alleen nog leesbaar: niet heropenen, geen instellingen, teams, checkpoints, tijden of correcties meer wijzigen | 8 |
| F11 | Tijdlijn afspelen: knop voor afspeelsnelheid; de snelheid bepaalt ook hoe grote stappen de schuifbalk maakt | 7 |
| F12 | Live kaart voor patrouilles is een instelling die leiding aan/uit zet | 10 |
| F13 | Power-ups die patrouilles kunnen "kopen" voor straftijd: "Zit ik goed?", "Bij welk kruispunt ben ik?", "Breng mij terug naar het laatste goede kruispunt"; leiding zet ze aan/uit en kiest de straftijd per power-up | 11, 12 |
| F14 | Vooraf aangemaakte patrouilles die niet geclaimd zijn: bij activeren van de hike uitgezet en nergens meer zichtbaar | 9 |
| F15 | Bug: straf-/bonustijd invullen laat de patrouille naar boven in de lijst springen; volgorde blijft gelijk en de patrouille waar je mee bezig bent blijft in beeld | 5 |
| F16 | Chat: leiding stuurt een bericht naar alle leiding, alle patrouilles, iedereen, één patrouille of één leiding | 13 |
| F17 | Maximaal 6 patrouilles; nieuwe kleuren oranje en paars; checkpoints verdeeld in evenveel vakjes als er patrouilles meelopen | 14 |
| F18 | Wedstrijdmodus (regionale/landelijke wedstrijden, 30–100+ patrouilles): geen kleuren, patrouillenaam = wedstrijdnummer, checkpoints tonen "12 van 32" | 15, 16 |
| F19 | Namen en telefoonnummers worden direct gewist zodra een hike gearchiveerd (afgerond) wordt | 8 |
| F20 | Eindvalidatie, uitrol, overdracht | 17 |
| F21 | Kruispunten berekenen toont een laadindicatie met de voortgang van het proces, zodat je ziet dát er iets gebeurt en hoe ver het is | 1 |
| F22 | Onderzoek: onafhankelijk worden van Overpass en reserveservers door het wegennet lokaal te hebben, zodat er geen foutmeldingen meer komen als die servers onbereikbaar zijn; bij go invoeren | 1b, 1c |
| F23 | De tijd waarna meldingen verdwijnen blijft standaard 30 s, maar elke leiding kan die voor zichzelf aanpassen in het meldingenmenu | 2 |

## Analyse Overpass-fout (F4) — al uitgevoerd op 2026-12-05
- **Wat de app doet:** "Kruispunten berekenen" vraagt het wegennet rond de route op bij publieke Overpass-servers, in deze volgorde:
  `overpass-api.de` → `overpass.kumi.systems` → `overpass.private.coffee`, elk **één keer**. Faalt alles, dan toont beheer
  "Kaartdata (Overpass) niet beschikbaar"; de echte oorzaak wordt alleen in het serverlog geschreven.
- **Wat er misging (productielog):** bij elke poging gaf `overpass-api.de` **HTTP 502** (server overbelast) en gaven `kumi` en
  `private.coffee` een HTML-pagina met **"runtime error: open64: … /opt/osm/db//osm3s_osm_base"**: bij die twee draait de database
  achter de server niet. Dat is een storing bij díe servers, geen fout in de Hike Tracker.
- **Nu nagemeten** (2026-12-05, klein neutraal gebied in Amsterdam): `overpass-api.de` antwoordt wel, maar pas na **46 s**;
  `kumi` en `private.coffee` geven nog steeds dezelfde runtime error. De publieke servers zijn dus traag of stuk; de app geeft het na
  één poging per server op en vertelt niet waarom.
- **Bijkomend:** per hike wordt het wegennet twee keer los opgehaald (kruispunten: route + 100 m; wegennet voor afstand/navigatie:
  route + 1500 m), en een kopie van een hike haalt alles opnieuw op.
- **Oplossing (Taak 1):** herhaalpogingen met wachttijd op de server die het wel doet, het ophalen op de achtergrond met
  voortgang in beheer, één keer ophalen per hike (groot gebied, voor beide doelen), hergebruik bij een kopie, en een begrijpelijke
  foutmelding met de echte oorzaak.

## Vooronderzoek lokaal wegennet (F22) — bureauonderzoek 2026-12-05
- **Wat we nodig hebben** is klein: alleen wegen en paden (`highway=*`) plus privéterreinen, rond één route. De app gebruikt dat voor
  kruispunten (route + 100 m) en voor afstand/navigatie (route + 1500 m).
- **Bron zonder Overpass:** Geofabrik biedt dagelijks bijgewerkte OSM-bestanden (`.osm.pbf`) als gewone download:
  heel Nederland ± 1,3 GB, per provincie 35–203 MB (Utrecht 95,5 MB, Noord-Holland 182 MB, Zuid-Holland 203 MB; gemeten 2026-12-05).
  Downloaden verraadt geen hikegebied (je haalt een hele provincie of heel NL op). Schijfruimte op deze pc: 136 GB vrij.
- **Optie A — eigen Overpass-server in Docker** (bv. image `wiktorn/overpass-api`, gevuld met een Geofabrik-bestand, dagelijks bijgewerkt):
  de app hoeft niets te veranderen (alleen `OVERPASS_URL`). Nadelen: extra container van een derde partij, import duurt lang,
  meerdere GB schijf en extra geheugen, nog een dienst om te onderhouden. Exacte schijf/RAM/importtijd voor NL is niet gepubliceerd → meten.
- **Optie B — de app leest zelf een Geofabrik-bestand** (eigen PBF-lezer met `node:zlib`, geen nieuwe dependency): alleen wegen en
  privéterreinen gaan in een eigen tabel in de bestaande SQLite-database; een kaartaanvraag wordt een lokale opzoeking. Geen extra
  container, geen externe dienst tijdens of vóór een hike; bijwerken = periodiek opnieuw downloaden (bv. wekelijks of met een knop).
  Nadeel: eigen code voor het bestandsformaat (± enkele honderden regels) en eenmalig verwerken van het bestand (minuten).
- **Optie C — alleen bewaren wat ooit is opgehaald** (zit al in Taak 1): helpt bij herhalen en kopiëren, maar een nieuwe route heeft
  nog steeds Overpass nodig.
- **Voorlopige richting:** B, met Overpass alleen nog als reserve voor gebieden buiten het lokale bestand. Taak 1b meet A en B
  echt en besluit; Taak 1c voert het besluit in.

## Keuzes (goedgekeurd 2026-12-05)
| # | Vraag | Voorstel |
|---|---|---|
| K1 | Oranje/paars en de wedstrijdmodus passen niet in de huidige database: de kolom `teams.color` staat alleen rood/geel/blauw/groen toe (CHECK-regel), en SQLite kan zo'n regel niet aanpassen. | Eenmalige migratie die de tabel `teams` opnieuw opbouwt met alle rijen en id's ongewijzigd (in één transactie, aantallen vóór/na gecontroleerd, vooraf back-up). Wijkt af van "alleen additief" in CLAUDE.md — **toestemming gegeven door de gebruiker op 2026-12-05** (alleen voor deze ene herbouw). |
| K2 | Wat komt er onder de menuknop? | Alle navigatie (Live kaart, Beheer, Archief) en "Geluid" en "Deel mijn locatie" als schakelaars mét tekst in het menu. In de balk blijft alleen: logo, titel, menuknop (icoon met drie streepjes + het woord "Menu"). Patrouillescherm: geen menu (ongewijzigd). |
| K3 | Welke meldingen sluiten na 30 s? | Alle meldingen (toasts, foutmeldingen, banners, ook die op het patrouillescherm) krijgen een kruisje en verdwijnen na 30 s (leiding kan die tijd voor zichzelf aanpassen, F23). Uitzonderingen: vragen waarop je moet kiezen (bv. "Stop alle?") en de foutmelding bij een invulveld (die blijft tot het veld klopt). Meldingen van patrouilles zonder checkpoint blijven altijd terug te vinden in het tabblad Meldingen. |
| K4 | Volgmodus bij navigeren: wat als ik de kaart zelf versleep? | Verslepen pauzeert het volgen en toont een knop "Volg mij" die het volgen hervat (met jouw zoomniveau). Zoomen pauzeert niet. Volgen stopt als de navigatie stopt. Startzoom: niveau 17 (straatniveau). |
| K5 | Mag een gearchiveerde hike nog verwijderd worden? | Ja, alleen vanuit het archief en met een bevestiging. Verder niets meer aan te passen. "Afronden" vraagt eerst een bevestiging: "Na afronden kun je niets meer wijzigen." |
| K6 | Wat als een uitgezette (niet-geclaimde) patrouille toch nog komt opdagen? | Leiding kan hem in beheer weer aanzetten zolang de hike actief is. Een uitgezette code geeft bij inloggen: "Deze patrouille doet niet mee. Vraag de leiding om hem aan te zetten." "Geclaimd" = er is minstens één keer met de code van die patrouille ingelogd. |
| K7 | Hoe werken de power-ups precies? | (a) "Zit ik goed?" → "Ja, je loopt op de route" of "Nee, je bent ongeveer 120 m van de route". (b) "Bij welk kruispunt ben ik?" → het nummer uit het routeboekje van het dichtstbijzijnde kruispunt op de route ("Je bent bij kruispunt 14"). (c) "Breng mij terug" → de looproute naar het laatst afgestreepte kruispunt op de kaart van de patrouille (ook als de live kaart voor patrouilles uit staat; alleen hun eigen positie en die route). Straftijd standaard 5 / 5 / 10 min, per power-up instelbaar en aan/uit. Vóór kopen een bevestiging met de straftijd; dezelfde power-up kan pas na 2 min opnieuw. De straftijd komt als correctie "Power-up: …" in de tijden (leiding kan hem verwijderen) en de leiding krijgt een melding. |
| K8 | Chat | Alleen leiding verstuurt; patrouilles lezen (melding + lijst met berichten in een eigen tabblad "Berichten"). Leiding ziet een tabblad "Chat" met alle berichten die naar hen gingen en die ze zelf stuurden. Berichten horen bij de hike en worden bij archiveren gewist (samen met namen en telefoonnummers). Max. 500 tekens. |
| K9 | Wedstrijdmodus | Alleen te kiezen in een concept zonder teams. Teams worden in één keer aangemaakt: "aantal patrouilles" + eerste nummer (bv. 1–64 of 101–164); de naam is het nummer. Maximaal 150 patrouilles. Een printbare pagina met alle QR-codes (8 per A4). Afstand "over de weg" staat in de wedstrijdmodus standaard uit (rekenkracht), GPS-afstand blijft. |
| K10 | Kleuren in de gewone modus | Rood, geel, blauw, groen, oranje, paars (in die volgorde). Letters R, G, B, Gr, O, P. Checkpoint = taartdiagram met evenveel vakjes als er (aangezette) patrouilles zijn, vaste volgorde met de klok mee vanaf rechtsboven. |

## Global Constraints
- Alleen dependencies: express, socket.io, leaflet, fast-xml-parser, qrcode. Node ≥ 24, ESM, `node:sqlite`.
- TDD voor alle logica onder `server/` (`node --test`); `npm test` moet aan het eind van elke taak volledig groen zijn.
- UI-teksten in het Nederlands, eenvoudige taal (B1: korte zinnen, geen vakjargon), mobiel-eerst (controle op 375 px), tikdoelen ≥ 48 px, Bospad-stijl (`DESIGN.md`).
  Nieuwe componenten/iconen/tokens in `docs/design-system/` en daarna `node docs/design-system/tools/export-app.mjs`; gegenereerde bestanden nooit met de hand.
- Schemawijzigingen via `migrate(db)` in `server/db/index.js`, idempotent; additief, behalve de ene goedgekeurde tabel-herbouw van K1.
  De kopie van de productiedatabase moet na migratie openen met gelijke aantallen (hikes, teams, fixes, hits, klokevents, meldingen, correcties).
- Telefoonnummers, namen en chatberichten alleen voor wie ze mogen zien; nooit in CSV/GPX-export; gewist bij archiveren (F19, K8).
- Patrouilles ontvangen nooit locaties, voortgang of berichten van andere teams (API én socket).
- Een afgeronde hike: elke wijzigende API geeft 409 (server is leidend, de UI verbergt alleen de knoppen).
- Elke nieuwe asset die offline moet werken in `SHELL` van `public/sw.js` en de cacheversie verhogen (nu `ht-shell-v15`).
- Eén commit per taak, DoD afvinken in dit plan, push naar `origin main`; beslissingen in `docs/DECISIONS.md`.
- Validatie lokaal (`PORT=3001 node server/index.js`, ingebouwde browser), niet in Docker. Docker alleen bij Taak 17.

## Review Focus
1. **Bestaande productiedata na de migratie**: teams van hike 1–3, codes en tokens blijven werken na de herbouw van `teams` (K1); geen verloren fixes/hits/klokevents (Taak 14).
2. **Alleen-lezen archief via de achterdeur**: elk wijzigend endpoint (instellingen, teams, checkpoints, klok, correcties, overrides, power-ups, chat, heropenen) geeft 409 op een afgeronde hike — ook als iemand de knop niet ziet (Taak 8).
3. **Power-up dubbel kopen**: twee snelle tikken of een trage verbinding mogen niet twee keer straftijd geven (Taak 11).
4. **Privacy chat en power-ups**: een patrouille krijgt nooit berichten voor een ander team of voor leiding, en een power-up toont nooit gegevens van andere teams (Taak 11, 13).
5. **100+ patrouilles tegelijk**: de server blijft vlot (geen haperende live kaart) en de schermen blijven bruikbaar op 375 px (Taak 16).

---

### Taak 1: Kaartdata (Overpass) betrouwbaar ophalen + duidelijke foutmelding

**Files:**
- Modify: `server/geo/osm.js` (`fetchOverpassAny`: herhaalpogingen, foutsoort), `server/services/checkpointService.js` (kruispunten berekenen als achtergrondtaak, hergebruik wegennet), `server/services/walkGraph.js` (zelfde opgehaalde data), `server/routes/checkpoints.js`, `public/js/beheer.js`
- Create: tabel `osm_cache` (bbox, opgehaald_op, json) via `migrate(db)`
- Test: `test/osm.test.js`, `test/checkpoints.api.test.js`

**Interfaces:**
- Produces: `fetchOverpassAny(query, urls, { retries, waitMs }) → json` gooit bij falen een fout met `kind: 'overbelast' | 'storing' | 'geen-verbinding' | 'time-out'` en `detail`.
- Produces: `POST /api/hikes/:id/checkpoints/compute` → `202 { job }`; `GET …/compute` → `{ state: 'bezig'|'klaar'|'mislukt', stap, stappen, attempt, maxAttempts, procent, message }`
  met de stappen `'kaartdata' → 'wegen' → 'kruispunten' → 'opslaan'` (de voortgang komt ook als socket-event `compute` naar de leiding van die hike).
- Produces: één ophaalactie per hike voor bbox route + 1500 m, opgeslagen in `osm_cache`; kruispunten (route + 100 m) en wegennet (Taak 16 van ronde 1) lezen daaruit. Een kopie van een hike met dezelfde route hergebruikt de cache.

**Definition of Done:**
- [x] Test: eerste endpoint geeft 502, tweede poging op hetzelfde endpoint lukt → resultaat, geen fout; wachttijd tussen pogingen loopt op (bv. 10 s, 30 s, 60 s; in tests via `waitMs` op 0). (test/osm.test.js)
- [x] Test: HTML met "runtime error … osm3s_osm_base" → `kind: 'storing'`; HTTP 502/503/504/429 → `'overbelast'`; time-out → `'time-out'`. (test/osm.test.js)
- [x] Test: kruispunten berekenen en het wegennet doen samen hoogstens **één** Overpass-aanvraag per hike; een kopie van een hike met dezelfde route doet er **nul**. (test/checkpoints.api.test.js)
- [x] Laadindicatie (F21): na "Kruispunten berekenen" verschijnt direct een voortgangsbalk met de huidige stap in gewone woorden
      ("Kaartdata ophalen — poging 2 van 4", "Wegen verwerken", "Kruispunten zoeken", "Opslaan") en een percentage dat alleen oploopt;
      tijdens het wachten tussen pogingen een aftelling ("Nieuwe poging over 25 s"). De knop is dan uitgeschakeld; bij klaar verschijnen
      de kruispunten zonder herladen en verdwijnt de balk. Na herladen of op een tweede apparaat is een lopende berekening ook te zien. (browsercontrole controller 2026-12-05, 375 px: balk direct, stap + poging, aftelling, procent oplopend, knop uit, tweede tabblad pakt lopende berekening op, klaar → balk weg en kruispunten zonder herladen)
- [x] Test: de voortgang doorloopt de stappen in volgorde, `procent` daalt nooit, en bij mislukken staat `state: 'mislukt'` met de oorzaak. (test/checkpoints.api.test.js)
- [x] Bij mislukken een begrijpelijke melding met de oorzaak, bv. "De kaartserver is overbelast. Probeer het over een paar minuten opnieuw." of "De kaartservers hebben een storing. Probeer het later opnieuw of zet de kruispunten met de hand." (meldingtekst getest in checkpoints.api.test.js; weergave in beheer nog browsercontrole) (browsercontrole controller 2026-12-05, 375 px: hike buiten NL, nep-Overpass altijd 502 → toast "De kaartserver is overbelast. Probeer het over een paar minuten opnieuw." met kruisje, weg na 30 s)
- [x] Lokale controle met `OVERPASS_URL` naar een nep-server die eerst 502 en dan geldige data geeft: kruispunten verschijnen (DoD-bewijs in commitbeschrijving). (nep-server: 502 → na 10 s 105 kruispunten, zie commit)

### Taak 1b: Onderzoek — wegennet lokaal, onafhankelijk van Overpass (spike)

**Files:** Create: `scripts/spike-lokaal-wegennet.js` (wegwerp-prototype, geen productiecode); verslag in `docs/DECISIONS.md`

**Aanpak:** meet optie B (eigen PBF-lezer met `node:zlib`, alleen `highway`-wegen + privéterreinen naar een tabel in een **kopie** van de
database) op `utrecht-latest.osm.pbf` en `netherlands-latest.osm.pbf` van Geofabrik. Optie A (eigen Overpass-container) alleen op papier
vergelijken, plus hooguit een proef met het provinciebestand **nadat de gebruiker toestemming geeft om het Docker-image van een derde
partij te downloaden** (vraag dat; niet zelf doen). Downloads van Geofabrik naar de scratchpad, nooit in git.

**Definition of Done:**
- [x] Optie B gemeten voor Utrecht en heel NL: verwerkingstijd, piekgeheugen, schijfruimte van de tabel, tijd van een lokale opzoeking
      voor de Speeltuin-route (route + 1500 m).
- [x] Gelijkwaardigheid: voor de Speeltuin-route en de demoroute Abcoude geven lokaal en Overpass dezelfde kruispunten
      (aantal en posities binnen 2 m) en een wegennet met ± 1 % hetzelfde aantal knopen/segmenten; verschillen verklaard.
- [x] Go-criteria: (a) opzoeking ≤ 2 s; (b) verwerken van NL ≤ 15 min en ≤ 2 GB geheugen; (c) gelijkwaardig zoals hierboven;
      (d) geen nieuwe dependency en geen extra container.
- [x] Verslag in `docs/DECISIONS.md` (go/no-go, gekozen optie, hoe en hoe vaak bijwerken, welke regio's standaard, reserve via
      Overpass) en kort in de chat. Bij **no-go**: Taak 1c overslaan, Taak 1 blijft de oplossing.

### Taak 1c: Lokaal wegennet invoeren (alleen bij go uit Taak 1b)

**Files:**
- Create: `server/geo/pbf.js` (PBF lezen, alleen wat we nodig hebben), `server/services/osmLocal.js` (import, opzoeken per bbox,
  bijwerken), tabel(len) voor wegen/privéterreinen via `migrate(db)`
- Modify: `server/index.js` (`fetchOverpass` probeert eerst lokaal), `server/config.js` (regio's, datamap), `public/beheer.html` +
  `public/js/beheer.js` (status "Lokale kaartdata: Utrecht, bijgewerkt op …" en knop "Kaartdata bijwerken" met voortgang),
  `docs/DEPLOY.md` (eerste import, bijwerken, schijfruimte)
- Test: `test/pbf.test.js` (klein fixture-bestand dat in de test wordt gemaakt, geen echte data in git), `test/osmLocal.test.js`

**Interfaces:**
- Produces: `osmLocal.query(bbox) → overpass-achtige json` (zelfde vorm als nu, zodat `buildGraph`/`walkGraph` ongewijzigd blijven) of
  `null` als de bbox buiten de lokale data valt → dan Overpass als reserve (Taak 1).

**Definition of Done:**
- [x] Test: een in de test gemaakt mini-PBF met wegen, een privéterrein en een niet-relevante node → alleen de wegen en het terrein
      komen in de tabel; `query(bbox)` geeft precies wat in dat gebied ligt. *(test/osmLocal.test.js, test/pbf.test.js)*
- [x] Kruispunten berekenen en het wegennet voor afstand/navigatie werken **met internet uit** (lokale controle: Overpass-URL naar een
      niet-bestaand adres) voor de Speeltuin-route; buiten het lokale gebied valt het terug op Overpass met de duidelijke melding uit Taak 1.
      *(OVERPASS_URL=http://127.0.0.1:9/, OVERPASS_ONLY=1: Speeltuin 91 kruispunten in 243 ms, navigate 200; Duitsland en Noordzee → "Geen verbinding met de kaartserver…")*
- [x] Beheer toont welke regio('s) lokaal zijn en van wanneer; "Kaartdata bijwerken" downloadt en verwerkt opnieuw met de laadindicatie
      uit Taak 1, zonder dat een lopende hike hapert (verwerken op de achtergrond, in stukjes). (Browsercontrole controller 2026-12-05, 375 px: status "Lokale kaartdata: Nederland, bijgewerkt op 4 december 2026", knop 48 px; bijwerken via nep-Geofabrik: balk "Kaartdata downloaden — 18 van 95 MB", knop uit, na herladen loopt de balk door, einde → "Kaartdata bijgewerkt (Nederland)", omschakeling op Windows werkt, PBF opgeruimd. Worker-import NL: event-loop p95 20 ms.)
- [x] Docker: de lokale kaartdata staat in het bestaande volume (overleeft een herbouw van het image); eerste import beschreven in `docs/DEPLOY.md`. *(osm.db in DATA_DIR = volume; DEPLOY 4b; echte Docker-import in Taak 17)*

### Taak 2: Meldingen met sluitkruisje en automatisch weg na 30 s

**Files:**
- Create: `public/js/shared/melding.js` (`toonMelding`), component `Melding` uitbreiden in `docs/design-system/components/` + export
- Modify: alle plekken die nu een toast, foutmelding of banner tonen: `public/js/leiding/main.js`, `public/js/leiding/panel.js`, `public/js/leiding/map.js`, `public/js/beheer.js`, `public/js/patrol.js`, `public/js/hike.js`, `public/js/geschiedenis.js`, `public/js/login.js`, `public/js/shared/contact.js`
- Test: `test/ui.melding.test.js` (DOM-loze test van timer-/sluitlogica), bestaande `test/*.ids.test.js`

**Interfaces:**
- Produces: `toonMelding({ tekst, soort: 'info'|'fout'|'succes'|'team', team?, duurMs = meldingDuur(), actie? }) → { sluit() }` — kruisje (≥ 48 px, `aria-label="Sluiten"`), sluit na `duurMs`, pauzeert de timer zolang de muis erop staat of de melding focus heeft.
- Produces: `meldingDuur() → ms | null` (`null` = niet automatisch sluiten) uit `localStorage['ht_melding_duur']`, standaard 30000; keuzes 10 s, 30 s, 1 min, 2 min, 5 min, "Niet automatisch".

**Definition of Done:**
- [x] Inventaris in `docs/DECISIONS.md`: lijst van álle meldingen/banners per pagina met "kruisje ✔ / 30 s ✔" of de uitzondering uit K3.
- [x] Elke melding uit die lijst heeft een kruisje en verdwijnt na 30 s (browsercontrole op 375 px: leiding, beheer, archief, patrouille, inloggen), ook de Overpass-foutmelding in beheer. (browsercontrole controller 2026-12-05, 375 px: beheer Overpass-fout weg na 30 s, kruisje 48×48; patrouille "Jullie tijd is gestart!" weg na ~30 s; inloggen-toast met kruisje; hike-detail onbekend id → toast + vaste tekst; leidingmeldingen weg na ingestelde tijd)
- [x] Uitzonderingen volgens K3 blijven staan (keuzevraag, veldfout); meldingen "geen checkpoint" blijven in het tabblad Meldingen staan nadat de toast weg is. (browsercontrole controller 2026-12-05, 375 px: "geen checkpoint"-meldingen van Rode Rakkers en Blauwe Bevers bleven in het tabblad Meldingen na sluiten van de toast; confirm() en veldfouten ongewijzigd)
- [x] Test: na 30 s weg; kruisje sluit direct; timer pauzeert bij hover/focus. (`test/ui.melding.test.js`)
- [x] F23: in het tabblad Meldingen van het leidingscherm (bovenaan) een keuze "Meldingen verdwijnen na: 30 s" met de keuzes uit
      `meldingDuur`; geldt per leiding (per apparaat bewaard), standaard 30 s, direct van kracht voor nieuwe meldingen en blijft na herladen.
      Patrouilles houden altijd 30 s. Test: opgeslagen keuze wordt gebruikt; "Niet automatisch" sluit alleen met het kruisje. (browsercontrole controller 2026-12-05, 375 px: keuzelijst 10 s/30 s/1 min/2 min/5 min/Niet automatisch bovenaan, 10 s gekozen → na herladen nog 10 s; echte simulatormelding verdween na 10,0 s)
- [x] Schermlezer: meldingen in een `aria-live`-gebied, het kruisje is met het toetsenbord bereikbaar. (browsercontrole controller 2026-12-05, 375 px: #ht-meldingen aria-live=polite bestaat vóór de eerste melding (fixronde 2), kruisje is een <button aria-label="Sluiten">)

### Taak 3: Eén menuknop op alle leidingpagina's + "Geschiedenis" wordt "Archief"

**Files:**
- Create: `public/archief.html` (+ `public/js/archief.js`, `public/css/archief.css`) — inhoud van geschiedenis; `public/geschiedenis.html` stuurt door naar `/archief.html`
- Create: `public/js/shared/menu.js` (`maakMenu`), icoon `menu` in `docs/design-system/` + export
- Modify: kopbalk van `leiding.html`, `beheer.html`, `archief.html`, `hike.html`; `public/sw.js` (SHELL, cacheversie)
- Test: `test/*.ids.test.js` bijwerken, `test/pages.test.js` (doorverwijzing)

**Interfaces:**
- Produces: `maakMenu(kopbalk, { actief: 'live'|'beheer'|'archief', schakelaars? })` — knop met drie-streepjes-icoon en het woord "Menu"; menu sluit bij tik erbuiten/Escape (`closeOnOutside`).

**Definition of Done:**
- [x] Op leiding, beheer, archief en hike-detail staat in de balk alleen logo, titel en de knop "Menu"; geen losse navigatie-iconen meer. *(test/pages.test.js; browser 375 px: kinderen van de balk = logo, titel, `.ht-menu`)*
- [x] Het menu bevat op elke pagina dezelfde opties: Live kaart, Beheer, Archief (huidige pagina gemarkeerd); op het leidingscherm daarnaast de schakelaars "Geluid" en "Deel mijn locatie" met tekst (K2). *(browser: menu op leiding toont beide schakelaars met tekst; huidige pagina gemarkeerd)*
- [x] Nergens in de UI staat nog "Geschiedenis" (zoektest op `public/`); `/geschiedenis.html` stuurt door naar `/archief.html`; hike-detail linkt terug naar "Archief". *(test/pages.test.js: 301 + zoektest; browser: /geschiedenis.html → /archief.html, hike-detail "Terug naar Archief")*
- [x] Bestaande werking van Geluid en Deel mijn locatie blijft gelijk (bestaande tests groen; browsercontrole aan/uit + herladen). *(Geluid aan → herladen bleef aan met aandachtsmarkering; browsercontrole controller 2026-12-05, 375 px: Deel mijn locatie aan (nep-GPS) → `ht-deel-locatie=aan`; herladen → probeert opnieuw; browser weigert locatie → schakelaar uit met melding "Locatietoegang geweigerd…" (zelfde gedrag als ronde 1); menu boven de kaart bij actieve hike, tik erbuiten sluit het)*
- [x] 375 px: menu past op het scherm, tikdoelen ≥ 48 px; service worker-cacheversie verhoogd. *(menu rechts op 363 px van 375, alle tikdoelen 48 px; `ht-shell-v17`)*

### Taak 4: Toelichtingen achter een info-icoontje, in eenvoudige taal

**Files:**
- Create: `public/js/shared/info.js` (`infoKnop`), icoon `info` + component in `docs/design-system/` + export
- Modify: `public/beheer.html` (alle `bh-veldhulp`-teksten), `public/js/beheer.js`
- Test: `test/beheer.ids.test.js`

**Interfaces:**
- Produces: `infoKnop(titel, tekst) → HTMLButtonElement` (rond ⓘ-icoon naast de veldtitel, `aria-label="Uitleg over {titel}"`); tik opent een kleine pop-up met de tekst, sluit met kruisje, tik erbuiten of Escape.

**Definition of Done:**
- [x] Geen enkele toelichting staat nog vast onder een instelling; elke instelling met een toelichting heeft een ⓘ naast de titel. (13 ⓘ via `data-info` → `infoKnop`; `test/beheer.ids.test.js`)
- [x] Alle toelichtingen herschreven: hoogstens 3 korte zinnen, geen vaktermen (geen "GPS-fix", "matchtolerantie", "voortgangsvenster" zonder uitleg), met een voorbeeld waar het helpt. De oude en nieuwe tekst per instelling staan in de commitbeschrijving. (bewaakt in `test/beheer.ids.test.js`; oud → nieuw in commitbericht)
- [x] Ook de labels van de geavanceerde instellingen zijn begrijpelijk (bv. "Matchtolerantie route (m)" → "Hoe ver van de route nog 'op de route' is (m)").
- [x] 375 px: pop-up valt volledig binnen het scherm; tikdoel ⓘ ≥ 48 px; werkt met toetsenbord. (browser 375×812: alle 13 pop-ups x 12–363 px, ⓘ 48×48, Escape/kruisje sluiten en focus terug op ⓘ, tik erbuiten sluit)

### Taak 5: Leidingscherm — geen dubbele naam, vaste volgorde bij correcties

**Files:**
- Modify: `public/js/leiding/map.js` (`openPersonPopup`), `public/js/leiding/panel.js` (`renderRanking`)
- Test: `test/leiding.ids.test.js`; browsercontrole

**Definition of Done:**
- [x] Pop-up van een leiding: naam alleen in de kop, daaronder direct telefoonnummer en belknop (F1). Patrouille-pop-up ongewijzigd. (browsercontrole controller 2026-12-05, 375 px: naam alleen in de kop, daaronder nummer en Bel)
- [x] Teams-tab: de patrouilles staan in een vaste volgorde (kleurvolgorde, in de wedstrijdmodus op nummer); de plaats in het klassement staat als getal bij elk team ("1e", "2e" …) in plaats van de volgorde te veranderen. (`volgorde.js`, unit tests in `test/leiding.ids.test.js`)
- [x] Straf- of bonustijd toevoegen of verwijderen: het team blijft op dezelfde plek, het formulier blijft open en het scherm springt niet (browsercontrole: 3 correcties achter elkaar bij het onderste team, positie en focus blijven). (browsercontrole controller 2026-12-05, 375 px: 3 correcties met echte toetsen bij het onderste team, invoerveld blijft op 382 px, focus blijft, volgorde gelijk; na Verwijder focus naar volgende Verwijder-knop)
- [x] Live updates van andere teams tijdens het typen verplaatsen niets. (browsercontrole controller 2026-12-05: correctie bij team erboven tijdens typen → veld 382→381 px, focus en invoer blijven; kaarthoogte-wijzigingen via scroll-anker, codecheck re-review)

### Taak 6: Navigatie met volgmodus

**Files:**
- Modify: `public/js/leiding/map.js` (`showNavigation`, nieuwe volgmodus), `public/css/app.css` of component `Kaart`
- Test: browsercontrole met gesimuleerde eigen locatie

**Interfaces:**
- Produces: `startVolgen({ zoom = 17 })`, `stopVolgen()`; volgen gebruikt de positie uit "Deel mijn locatie"/eigen GPS.

**Definition of Done:**
- [x] Na "Route op deze kaart" staat mijn locatie in het midden van de kaart op zoom 17 en schuift de kaart mee bij elke nieuwe eigen positie. (browser 375 px: start zoom 17, 10 posities elk 0,5 px uit het midden)
- [x] In- of uitzoomen (knoppen of knijpen) verandert het zoomniveau en het volgen gaat daarna door op dát zoomniveau. (zoomknop −/+ → 16/18 behouden, `setZoomAround` als knijpen → 18, daarna 0,5 px)
- [x] Kaart verslepen pauzeert het volgen en toont de knop "Volg mij"; tik erop → weer midden in beeld met het gekozen zoomniveau (K4). (echte muissleep → knop, 48 px hoog, positie 343 px uit beeld; tik → 1,1 px, zoom 18)
- [x] Navigatie stoppen beëindigt het volgen; zonder eigen locatie (toestemming geweigerd) een melding "Zet Deel mijn locatie aan om te volgen". (na Stop: 0 watches, kaart beweegt niet; geweigerd → melding getoond)
- [x] Browsercontrole op 375 px met 10 gesimuleerde posities: elke positie in het midden (± 10 px), zoom blijft na handmatige wijziging. (zie taakrapport; ook met Deel mijn locatie aan: 1 watch, 0,5 px)

### Taak 7: Archief — spoor loopt mee met de tijdlijn + afspeelsnelheid

**Files:**
- Modify: `public/js/hike.js` (tijdlijn, sporen, afspelen), `public/hike.html`, `public/css/geschiedenis.css` (wordt `archief.css`, Taak 3)
- Test: `test/hike.timeline.test.js` (pure hulpfuncties: spoor knippen op tijd, stapgrootte)

**Interfaces:**
- Produces: `spoorTot(punten, t) → punten` (alle punten met ts ≤ t, plus een tussengelegen punt op t); `stapVoor(snelheid) → ms`.

**Definition of Done:**
- [x] Bij openen van een gearchiveerde hike staat de tijdlijn op het begin en is er nog geen spoor zichtbaar; bij afspelen of schuiven groeit elk spoor tot het gekozen tijdstip (ook het spoor "over de weg" en de GPS-punten). — browser (375 px, gesimuleerde hike): bij openen slider = min, ruw spoor 0 → 13 → 26 segmenten bij begin/midden/eind; over de weg via `padMetTijden` (unit-getest; simulatiedata had een pad van 1 punt).
- [x] Schuifbalk naar het einde → het volledige spoor, gelijk aan de huidige weergave. — einde → `spoorTot(…, Infinity)` = alle punten, zelfde lijnen als voorheen (26 segmenten = 27 fixes).
- [x] Knop afspeelsnelheid met 1×, 2×, 5×, 10×, 30× (1× = huidige snelheid); de gekozen snelheid staat op de knop. — knop `#speed-btn` 48×48 px, tik wisselt 1×→2×→5×→10×→30×→1×.
- [x] De stapgrootte van de schuifbalk (pijltjestoetsen en slepen) schaalt mee: bij 10× zijn de stappen 10 keer zo groot als bij 1×. — browser: `slider.step` bij 10× precies 10× die bij 1×.
- [x] Test: `spoorTot` knipt correct (vóór eerste punt leeg, ertussen geïnterpoleerd eindpunt, na laatste alles); `stapVoor` schaalt lineair. — `test/hike.timeline.test.js` (5 tests groen).
- [x] Checkpointkleuren (ronde 1, Taak 13) blijven meelopen. — `recolor()` ongewijzigd in `show()`; geen consolefouten.

### Taak 8: Hike-levenscyclus — archief alleen-lezen, beheer/archief gescheiden, contacten wissen

**Files:**
- Modify: `server/services/hikeService.js` (heropenen weg, finish wist contacten en chat), `server/services/timingService.js` (correcties/overrides/klok op afgerond → 409), `server/routes/*.js` (alle wijzigende routes), `server/db/repo.js` (`deleteContactsForHike`), `public/js/beheer.js`, `public/js/archief.js`, `public/js/hike.js`
- Test: `test/hikes.api.test.js`, `test/timing.api.test.js`, `test/archive.readonly.test.js` (nieuw)

**Definition of Done:**
- [x] Beheer toont alleen concept- en actieve hikes; het archief alleen afgeronde hikes (beide gesorteerd op datum, nieuwste boven). _(browser 375 px: beheer-lijst alleen concept, archief alleen afgeronde; `beheer.html?hike=<afgerond>` stuurt door naar `hike.html`)_
- [x] "Kopie van" in beheer biedt alle hikes aan, ook gearchiveerde; een kopie van een gearchiveerde hike is een nieuw concept met route, checkpoints, instellingen en teams (zonder codes/contacten/data). _(test `kopie van een gearchiveerde hike…` in `test/hikes.api.test.js`; browser: keuzelijst toont ook "· archief")_
- [x] "Afronden" vraagt eerst: "Na afronden gaat de hike naar het archief en kun je niets meer wijzigen." (K5). _(browser: confirm-tekst exact gecontroleerd; daarna naar het archief)_
- [x] Test: op een afgeronde hike geeft **elk** wijzigend endpoint 409 — instellingen, naam/datum, route/GPX, checkpoints (berekenen, toevoegen, verplaatsen, verwijderen, techniek-label), teams, klok (ook `undo_stop`), correcties, overrides, meldingen afhandelen, heropenen. De endpoints staan in één lijst in `test/archive.readonly.test.js`;
      Taak 11 (power-ups) en Taak 13 (chat) voegen hun eigen endpoints aan die lijst toe.
- [x] Heropenen bestaat niet meer (endpoint en knop weg; bestaande test aangepast). _(POST /reopen → 404; knoppen uit beheer en hike-detail weg; tests in hikes/timing/tracking aangepast)_
- [x] Verwijderen van een gearchiveerde hike kan alleen vanuit het archief, met bevestiging (K5). _(knop "Verwijderen" op hike-detail met confirm; beheer toont Verwijderen alleen bij concept)_
- [x] Test: bij afronden worden alle contacten (namen + telefoonnummers) van die hike gewist, ook die van leiding, en alle chatberichten (K8); `action_log` bevat geen telefoonnummers. _(test `afronden wist alle contacten…`; chatberichten: sinds Taak 13 gewist in `wisPersoonsgegevens`, test `archiveren: afronden wist de berichten; sturen daarna 409` (`test/chat.privacy.test.js`) — wissen zit op één plek: `server/db/privacy.js`; ook leidingcontacten zonder hike; leidingnamen bij locaties weg, aantal fixes gelijk)_
- [x] Migratie: contacten en berichten van al afgeronde hikes worden bij opstarten gewist (productie hike 2). _(migratiestap `wisPersoonsgegevensAfgerond` in `migrate(db)`, idempotent, test `migratie: contacten…`; chatberichten: sinds Taak 13 mee gewist, test `opstartmigratie: berichten van al afgeronde hikes worden gewist…` in `test/chat.privacy.test.js`)_
- [x] UI van een gearchiveerde hike (hike-detail) toont geen enkele bewerkknop; leidingscherm met een afgeronde hike toont geen klok-/correctieknoppen. _(browser: hike-detail alleen CSV/GPX/Verwijderen/afspelen; leiding.html zonder actieve hike toont geen klok-/correctieknoppen)_

### Taak 9: Niet-geclaimde patrouilles uitzetten bij activeren

**Files:**
- Modify: `server/db/index.js` (`teams.claimed_at`, `teams.disabled_at` additief), `server/routes/auth.js` (claim bij inloggen, uitgezette code weigeren), `server/services/hikeService.js` (activeren zet niet-geclaimde uit; aan/uit-endpoint), alle lijsten (live, results, export, alerts, filters, ranking, kaart), `public/js/beheer.js`
- Test: `test/teams.claim.test.js` (nieuw), bestaande API-tests

**Interfaces:**
- Produces: `team.claimedAt`, `team.disabledAt`; `POST /api/teams/:id/enable` en `/disable` (leiding, alleen bij actieve hike).

**Definition of Done:**
- [x] Inloggen met een teamcode zet `claimed_at` (eerste keer); bestaande teams met contacten of fixes gelden na migratie als geclaimd. — `test/teams.claim.test.js` (login + migratie)
- [x] Activeren van een hike zet elk niet-geclaimd team uit; uitgezette teams staan nergens: niet op de live kaart, niet in Teams, filters, klassement, meldingen, alle-knoppen, archief, CSV/GPX-export. Lever één helper `actieveTeams(hikeId)` die Taak 14 (vakjes) en Taak 16 ("x van y") gebruiken. — `repo.actieveTeams` in live/tracks/results/CSV/GPX/accuracy/alertLoop/Stop-Start alle/hikelijst/listAlerts; browser 375 px: leidingscherm toonde 2 van 4
- [x] Inloggen met een uitgezette code geeft de melding uit K6; leiding kan het team in beheer weer aanzetten zolang de hike actief is, daarna kan inloggen meteen. — test (403 + K6-tekst, enable → login 200); beheer 375 px: 'Doet niet mee' + Aanzetten
- [x] Test: hike met 4 teams waarvan 2 geclaimd → na activeren tonen `/live` en `/results` er 2; aanzetten → 3. — `test/teams.claim.test.js`

### Taak 10: Live kaart voor patrouilles als instelling

**Files:**
- Modify: `server/db/repo.js` (`DEFAULT_SETTINGS.patrolMap: true`), `server/services/hikeService.js` (validatie), `server/routes/*` (`/api/patrol/track` en `/patrol/status` geven `patrolMap`), `public/js/patrol.js`, `public/beheer.html`
- Test: `test/patrol.api.test.js`

**Definition of Done:**
- [x] Beheer: schakelaar "Live kaart voor patrouilles" (standaard aan) met ⓘ-uitleg. (browser 375 px: schakelaar aan bij nieuwe hike, ⓘ-pop-up toont uitleg)
- [x] Uit → het tabblad Kaart is bij patrouilles verdwenen en `/api/patrol/track` geeft 403; aan → zoals nu. (test `patrolMap: standaard aan; uit → track 403…` + browsercontrole)
- [x] Wijzigen tijdens een actieve hike werkt binnen 30 s zonder dat de patrouille hoeft te herladen (socket-event naar de team-rooms). (test `patrolMap-event naar de team-rooms`; browser: open patrouillescherm op Kaart sprong direct naar Status, tab weg; weer aan → tab terug; terugval: poll van `/patrol/status` elke 25 s, na mislukte sync 10 s)
- [x] Power-up "Breng mij terug" werkt ook als de kaart uit staat (K7, Taak 12). → Taak 12 — browser 375 px: kaart uit → tabbalk weg, kaartvel met eigen stip + route, label "Kruispunt 9", sluitknop 48 px

### Taak 11: Power-ups — server

**Files:**
- Create: `server/logic/powerups.js` (antwoorden berekenen), `server/routes/powerups.js`, tabel `powerup_purchases` via `migrate(db)`
- Modify: `server/db/repo.js` (`DEFAULT_SETTINGS.powerups`), `server/services/timingService.js` (correctie toevoegen), `server/realtime.js`
- Test: `test/powerups.test.js`, `test/powerups.api.test.js`

**Interfaces:**
- Consumes: `routeIndex`/afstand tot route (offRoute, ronde 1 Taak 2), checkpoints met nummers, laatste hit, `walkGraph` + `shortestPath` (ronde 1 Taak 10).
- Produces: `DEFAULT_SETTINGS.powerups = { opRoute: { aan: false, strafMin: 5 }, welkKruispunt: { aan: false, strafMin: 5 }, terugNaarLaatste: { aan: false, strafMin: 10 } }`.
- Produces: `POST /api/patrol/powerups/:soort` (team-token, header `Idempotency-Key`) → `{ antwoord, strafMin }`; antwoorden: `opRoute → { opRoute: boolean, afstandM }`, `welkKruispunt → { nummer, afstandM }`, `terugNaarLaatste → { nummer, pad: [[lat, lon], …], afstandM }`.
- Produces: socket-event `powerup` `{ teamId, soort, strafMin, at }` alleen naar `hike:<id>`.

**Definition of Done:**
- [x] Test: elk van de drie antwoorden klopt op de demoroute (op route / 120 m ernaast; dichtstbijzijnde kruispuntnummer; pad over het wegennet naar het laatst afgestreepte kruispunt, zonder wegennet een rechte lijn met `bijbenadering: true`). — `test/powerups.test.js` (6 tests groen)
- [x] Test: kopen voegt precies één correctie "+N min, Power-up: <naam>" toe; dezelfde `Idempotency-Key` of een tweede aankoop binnen 2 min geeft geen tweede correctie (409 met "Even wachten"). — `test/powerups.api.test.js`; zelfde sleutel geeft het opgeslagen antwoord (200) zonder tweede correctie, zie DECISIONS
- [x] Test: uitgezette power-up, klok niet lopend, of afgeronde hike → 409 (endpoint toegevoegd aan `test/archive.readonly.test.js`); antwoorden bevatten nooit gegevens van andere teams. — uit/klok → 409 in `powerups.api.test.js`; afgerond met teamtoken → 403 (checkActiveTeam, zie DECISIONS), snapshot bewijst: geen correctie
- [x] Leiding krijgt het `powerup`-event; een patrouille-socket nooit (privacytest zoals ronde 1). — privacytest in `powerups.api.test.js`

### Taak 12: Power-ups — patrouille- en leidingscherm, beheer

**Files:**
- Modify: `public/patrol.html`, `public/js/patrol.js` (tabblad of knop "Power-ups"), `public/js/patrol/map.js` (route terug tonen), `public/js/leiding/panel.js` (aankopen per team), `public/beheer.html` + `public/js/beheer.js` (aan/uit + straftijd per power-up)
- Test: `test/*.ids.test.js`; browsercontrole

**Definition of Done:**
- [x] Beheer: per power-up een schakelaar en een veld "Straftijd (min)" (0–60), met ⓘ-uitleg; standaardwaarden uit K7. — `beheer.ids.test.js` groen; in browser aangezet en opgeslagen (5/5/10)
- [x] Patrouille: knop "Power-ups" toont alleen de aangezette power-ups met hun straftijd; tik → bevestiging "Dit kost 5 minuten straftijd. Doorgaan?" → antwoord groot en duidelijk in beeld. — `/api/patrol/status` geeft alleen aangezette (test); browser: "Ja, je loopt op de route", "Je bent bij kruispunt 2" (28 px)
- [x] "Breng mij terug" toont de route op de kaart van de patrouille met de eigen positie (ook als de live kaart uit staat) en het kruispuntnummer. — browser: kaart aan → tab Kaart met "Kruispunt 2"; kaart uit → kaartvel "Loop terug naar kruispunt 9"
- [x] Leiding: melding "Rode Rakkers kocht 'Zit ik goed?' (+5 min)"; bij het team in de Teams-tab de lijst van gekochte power-ups; de straftijd staat bij de correcties en is te verwijderen. — browser: "Patrouille rood kocht 'Zit ik goed?' (+5 min)", lijst op de teamkaart (`/live` powerups getest), correctie verwijderd (5 → 4)
- [x] Browsercontrole op 375 px: alle drie de power-ups gekocht met de simulator; dubbel tikken geeft één aankoop. — dubbel/driedubbel tikken op "Ja, kopen" → 1 correctie per aankoop

### Taak 13: Chat van leiding naar leiding en patrouilles

**Files:**
- Create: `server/routes/chat.js`, `server/services/chatService.js`, tabel `messages` via `migrate(db)`
- Modify: `server/realtime.js` (leiding-sockets ook in `leiding:<contactId>`), `public/leiding.html` + `public/js/leiding/chat.js` (nieuw tabblad "Chat"), `public/patrol.html` + `public/js/patrol.js` (tabblad "Berichten")
- Test: `test/chat.api.test.js`, `test/chat.privacy.test.js`

**Interfaces:**
- Produces: `POST /api/hikes/:id/messages` (leiding) `{ aan: { soort: 'alle-leiding'|'alle-patrouilles'|'iedereen'|'patrouille'|'leiding', id? }, tekst }` → bericht; `GET /api/hikes/:id/messages` (leiding: alles voor hen of van hen) en `GET /api/patrol/messages` (team: alleen voor dat team, "alle-patrouilles" of "iedereen").
- Produces: socket-event `bericht` naar precies de juiste rooms: `team:<id>`, `hike:<id>`, `leiding:<contactId>`.

**Definition of Done:**
- [x] Leiding kiest ontvanger(s) uit: Alle leiding, Alle patrouilles, Iedereen, een patrouille (lijst), een leiding (lijst van ingelogde leiding met naam); tekst max. 500 tekens. _(keuzelijst "Naar" uit `GET /api/hikes/:id/messages/ontvangers` (alleen aangezette patrouilles; leidingcontacten zonder telefoon); server 400 boven 500 tekens, `maxlength` + teller in de UI; tests `validatie…`, `ontvangerslijst…`; browser 375 px)_
- [x] Ontvangers zien direct een melding (Taak 2) en het bericht in hun lijst, met afzender (naam leiding) en tijd; herladen toont de berichten weer. _(browser: leiding kreeg toast "Bericht van Bert: …" + bericht in Chat; patrouille Rood toast + teller op Berichten; na herladen beide lijsten terug)_
- [x] Test (privacy): bericht aan patrouille A komt niet bij patrouille B of in de API van B; bericht aan "alle leiding" komt bij geen enkele patrouille; bericht aan één leiding alleen bij die leiding en de afzender. _(`test/chat.privacy.test.js`, API én socket)_
- [x] Patrouilles kunnen niet sturen (geen invoerveld; API 403). _(test `patrouilles kunnen niet sturen (403)…`; tabblad Berichten heeft alleen een lijst)_
- [x] Afgeronde hike: sturen geeft 409 (endpoint toegevoegd aan `test/archive.readonly.test.js`); berichten worden bij archiveren gewist (Taak 8 wist de tabel `messages` mee zodra die bestaat). _(item `chatbericht` in `WIJZIGENDE_ENDPOINTS`; `privacy.js` wist `messages` bij afronden en in de opstartmigratie)_
- [x] 375 px: chat bruikbaar met schermtoetsenbord open; tikdoelen ≥ 48 px. _(browser 375×420: invoer + Stuur onderaan zichtbaar, nieuwste bericht erboven; vier tabbladen elk 82×48; keuzelijst en Stuur 48 px hoog; `interactive-widget=resizes-content`)_

### Taak 14: Zes patrouilles — oranje en paars, vakjes per aantal patrouilles

**Files:**
- Modify: `server/db/index.js` (herbouw `teams` volgens K1; kleuren rood, geel, blauw, groen, oranje, paars, `geen`), `server/services/hikeService.js` (`TEAM_COLORS`, `MAX_TEAMS = 6`), `docs/design-system/tokens.json` (team-oranje, team-paars + leesbare tekstkleur) + export, `public/js/shared/colors.js`, `public/js/leiding/map.js` (checkpointmarker als taartdiagram met N vakjes), `public/js/hike.js` (raster met N vakjes), legenda
- Test: `test/migrate.test.js` (herbouw op kopie-achtige data), `test/hikes.api.test.js`, `test/design.parity.test.js`

**Interfaces:**
- Produces: `TEAM_COLORS = ['rood', 'geel', 'blauw', 'groen', 'oranje', 'paars']`; `checkpointVakjes(teams) → [{ kleur, start°, eind° }]` (gedeeld door kaart en archief).

**Definition of Done:**
- [x] Test: migratie op een database met de oude CHECK-regel behoudt alle teams (id, naam, kleur, code, hike) en alle verwijzende rijen (fixes, hits, klokevents, correcties, contacten); daarna kan `oranje`/`paars`/`geen` worden opgeslagen; nogmaals migreren doet niets. — `test/migrate.test.js` (3 hikes, 12 teams met gaten in id's, alle verwijzende tabellen + messages exact gelijk, foreign_key_check leeg, oranje/paars/geen opslaan, tweede migrate gelijk, oude code logt in en token werkt)
- [x] Test: zevende team in de gewone modus → 400 "Maximaal 6 patrouilles". — `test/hikes.api.test.js` "teams: max 6"
- [x] Oranje en paars zijn goed te onderscheiden van rood/geel en van elkaar, ook op de luchtfoto, en de tekst erop haalt contrast ≥ 4,5 (vastgelegd in tokens.json). — #f07c12 (5,43) / #8a3fc4 (5,85), `test/design.parity.test.js`; luchtfoto bekeken in archief
- [x] Checkpoint op de live kaart en in het archief heeft evenveel vakjes als er (aangezette) patrouilles meedoen: 2 → helften, 3 → derden, … 6 → zesden; legenda past zich aan. — `test/vakjes.test.js` + browser: 6 → zesden, 2 → helften, archief 3 → derden, legenda volgt
- [x] Browsercontrole met de simulator en 6 teams op 375 px: vakjes kloppen per team; met 1 patrouille één volle cirkel. — 375 px, `simulate.js --teams 6`; overrides paars=hit/blauw=afgekeurd op cp 101 in het juiste vak; 1 team → volle cirkel

### Taak 15: Wedstrijdmodus — aanmaken en beheren

**Files:**
- Modify: `server/db/repo.js` (`DEFAULT_SETTINGS.wedstrijd: false`), `server/services/hikeService.js` (bulk teams, max 150, kleur `geen`), `server/routes/teams.js` (`POST /api/hikes/:id/teams/bulk`), `public/beheer.html` + `public/js/beheer.js`
- Create: `public/qr-blad.html` + `public/js/qr-blad.js` (printbare QR-codes)
- Test: `test/wedstrijd.api.test.js`

**Interfaces:**
- Produces: `POST /api/hikes/:id/teams/bulk { aantal, vanNummer }` → teams met naam = nummer (`"1"`…), kleur `geen`, eigen code.

**Definition of Done:**
- [x] Beheer: schakelaar "Wedstrijdmodus (veel patrouilles)" met ⓘ-uitleg; alleen te wijzigen in een concept zonder teams (K9). — `set-wedstrijd` in instellingen, 409 bij teams/niet-concept (test/wedstrijd.api.test.js), browser 375 px: na bulk uitgeschakeld met uitleg
- [x] Wedstrijdmodus aan: "Patrouilles toevoegen" vraagt aantal + eerste nummer en maakt ze in één keer aan; geen kleurkeuze; maximaal 150; dubbele nummers geweigerd. — bulk-formulier "Aantal"/"Eerste nummer", 64 in één keer in browser (teller 64/150, lijst 1,2,…,10 numeriek); >150 en dubbel 400 zonder halve aanmaak (test)
- [x] QR-blad: alle patrouilles met nummer en QR-code, 8 per A4, netjes afdrukbaar (print-voorbeeld in de browser gecontroleerd). — 64 vakken, 64 inline SVG's (6 tegelijk), PDF-controle via headless Edge (`--print-to-pdf`, kopie van het blad met vaste SVG's): 16 vakken → 2 A4-pagina's met elk 8 (2×4), zichtbare ruimte tussen inhoud en stippellijn (fixronde 1)
- [x] Test: 64 patrouilles aanmaken → 64 unieke codes, namen "1"–"64"; in wedstrijdmodus geen kleur nodig; buiten wedstrijdmodus blijft kleur verplicht. — test/wedstrijd.api.test.js (64 unieke codes, namen 1–64, kleur geen; kleur `geen` buiten wedstrijdmodus 400)
- [x] Afstand "over de weg" staat in wedstrijdmodus standaard uit (K9); GPS-afstand blijft. — aanzetten zet afstandOverWeg=false (test); uit → GPS-afstand zonder matching (test/tracking.test.js)

### Taak 16: Wedstrijdmodus — live kaart, teams en archief voor 100+ patrouilles

**Files:**
- Modify: `public/js/leiding/map.js` (neutrale stippen met nummer, checkpoint toont "12 van 32"), `public/js/leiding/main.js` (filter: zoeken op nummer i.p.v. kleurchips), `public/js/leiding/panel.js` (compacte lijst met zoekveld), `public/js/hike.js` (archief: "x van y" en lijst), `scripts/simulate.js` (`--teams N`), server waar nodig voor snelheid
- Test: `test/wedstrijd.live.test.js`; prestatiemeting met de simulator

**Definition of Done:**
- [x] Live kaart in wedstrijdmodus: elke patrouille een neutrale stip met haar nummer; geen teamkleuren; checkpoints tonen een duidelijk label "12 van 32" (aantal aangezette patrouilles dat het checkpoint haalde / totaal), op elk zoomniveau leesbaar. *(Bewijs na fix 1: 375 px, demoroute 105 checkpoints, 100 patrouilles — startweergave zoom 14: 12 compacte labels "nr 12/100", 93 als stip, 0 overlappende zichtbare labels; zoom 15: 19 labels, 0 overlap; zoom 19: volle labels "nr · x van 100", 0 overlap; raakvlak label 44 px hoog, stip 44×44; tik op stip → pop-up met "x van y gehaald". Archief: 0 overlap. test/wedstrijd.live.test.js (kiesVormen).)*
- [x] Teams-tab: compacte lijst gesorteerd op nummer met zoekveld ("Zoek nummer"), vaste volgorde (Taak 5); tik op een nummer → kaart springt naar die patrouille. *(Bewijs: zoeken "42" → 1 rij (56 px, knop 56×48), tik → kaart-tab; kaartzoeken "3" → pop-up "Patrouille 3".)*
- [x] Archief van een wedstrijdhike: dezelfde "x van y"-labels op de tijdlijn en een klassement op nummer. *(Bewijs: tijdlijn midden "16 van 100" → eind "51 van 100"; zoeken "12" → "Patrouille 12"; geen kleurlegenda.)*
- [x] Prestatie: simulator met 100 patrouilles, fix elke 3 s, 2 uur gesimuleerd: event-loop-vertraging p95 < 100 ms en `/live` < 500 ms; meting in de commitbeschrijving. Zo nodig worden zware herberekeningen (afstand, buiten de route) gedrosseld; leg dat vast in DECISIONS. *(Bewijs: 16 min, 100 teams × 1 fix/3 s, 230 012 fixes: event-loop p95 16,7 ms; `/live` p50 216 / p95 399 ms.)*
- [x] Browsercontrole op 375 px met 100 patrouilles: kaart en lijsten blijven bruikbaar (niet haperend, tikdoelen ≥ 48 px). *(Bewijs: ingebouwde browser 375 px; gewone modus met 4 teams ongewijzigd.)*

### Taak 17: Eindvalidatie, uitrol en overdracht

**Definition of Done:**
- [x] `npm test` volledig groen (aantal tests in de commit). *(537/537, 0 mislukt)*
- [x] Simulator `--scenario grondig` op de demoroute zonder fouten (4 en 6 teams) en een wedstrijdrun met 100 patrouilles; browsercontrole van alle F-eisen op 375 px (leiding, patrouille, beheer, archief) in `docs/VALIDATION.md`. *(Bewijs: VALIDATION "Ronde 2": grondig 4 en 6 teams exit 0; 100 patrouilles event-loop p95 ≤ 28 ms, `/live` p50 299 / p95 468 ms; F1–F23 alle ✅ op 375 px.)*
- [x] Eindreview (reviewer-subagent, opus/high) over alle taken; bevindingen opgelost of als bekend punt vastgelegd. *(Ready to deploy: Yes; fixgolf 42c7797, re-review schoon; Minors als bekend punt in VALIDATION.)*
- [x] Vooraf back-up van het productievolume; migratie (incl. herbouw `teams`, K1) eerst getest op een kopie; daarna image herbouwd, `docker compose up -d`, `/api/health` via de Funnel → `{"ok":true}`; aantallen vóór/na gelijk; contacten van de afgeronde hike 2 gewist. *(Back-up `hike-backup-20261205-0857.tgz`; migratie getest op verse kopie (chk17) met code 42c7797; uitrol 09:00, healthy, Funnel `{"ok":true}`; aantallen per tabel/hike vóór = na, alleen lege nieuwe tabellen; 6 teamrijen identiek, `foreign_key_check` leeg; hike 2: 0 contacten, leidingnamen op 2181 fixes gewist.)*
- [x] Bij go uit Taak 1b: lokale kaartdata in productie geïmporteerd en "Kruispunten berekenen" werkt in productie zonder Overpass. *(NL-import in de container 327 s, `osm.db` 806 MB; startlog "Lokale kaartdata: Nederland, bijgewerkt op 2026-12-04"; kruispuntberekening van de Speeltuin-route in de container met netwerk uit: gedekt, 91 kruispunten, 116 ms.)*
- [x] `docs/HANDOVER.md` bijgewerkt (status per taak, wat je op echte telefoons moet testen: volgmodus, power-ups, chat, QR-blad printen, 6 kleuren buiten).
