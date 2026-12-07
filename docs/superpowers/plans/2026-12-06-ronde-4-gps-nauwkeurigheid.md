# Ronde 4 — GPS-nauwkeurigheid: klokstart, telefooncheck, nauwkeurigheidskaart en onderzoek

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Doel:** de wensen van 2026-12-06 uitvoeren:
- de klokstart bij slechte GPS repareren;
- de patrouille waarschuwen als batterijbesparing de GPS kan verstoren;
- een anonieme nauwkeurigheidskaart die over de hikes heen groeit, op een eigen pagina;
- een veel gevarieerdere simulatiebank (bos, heide, weiland, heuvels, stad, slecht bereik);
- grondig onderzoek naar betere nauwkeurigheid: achteraf corrigeren, bijna-live, parallelle wegen, het wegennet (HMM), risicocheckpoints en andere mogelijkheden.

**Architectuur:** zelfde stack (Node ≥ 24 ESM, Express, Socket.IO, `node:sqlite`, vanilla JS + Leaflet, geen build-stap).
- Ontwikkeltaken (1, 2, 4, 5, 11) veranderen de app.
- De simulatiebank (taak 3) en de onderzoekstaken (6–10) veranderen **niets** aan het live gedrag. Prototypes staan in `scripts/onderzoek/` en draaien op een gepatchte kopie van `server/`, zoals in de vergelijkingstest van ronde 3.
- Eén additieve schemawijziging: twee nieuwe tabellen voor de nauwkeurigheidskaart (taak 4).

**Spec:** `docs/superpowers/specs/2026-12-02-hike-tracker-design.md` + eisen H1–H12 hieronder + keuzes M1–M10.

**Status:** ✅ **Goedgekeurd door de gebruiker op 2026-12-06**, inclusief alle eisen H1–H12, alle keuzes M1–M10 (met de aangepaste M2 en M7) en de meetlat. Nog niets gebouwd.
Uitvoering: subagent-driven, in een nieuwe sessie (startprompt: `docs/superpowers/plans/2026-12-06-startprompt-ronde-4.md`).
Uitgangspunt: commit `1fcea10`+, `npm test` 596/596, service worker lokaal `ht-shell-v47` (productie `ht-shell-v46`).

**Volgorde:**
1. Taak 1 en 2: klokstart en telefooncheck.
2. Taak 3: simulatiebank. Alle onderzoek meet daarop.
3. Taak 4 en 5: nauwkeurigheidskaart.
4. Taak 6–10: onderzoek.
5. Taak 11 en 12: eindrapport en uitrolklaar maken.
6. Taak 13: uitrol, alleen na jouw toestemming.

## Eisen (wensen van de gebruiker, 2026-12-06)
| # | Eis | Taak |
|---|---|---|
| H1 | De klokstart-fix komt in het ontwikkelplan | 1 |
| H2 | Check of batterijbesparing aanstaat. Zo ja, een melding dat dit de GPS-nauwkeurigheid kan verstoren. Laat weten of dit kan. | 2 |
| H3 | Grondig onderzoek: kan een script **achteraf** met alle informatie eerlijke correcties berekenen? Werkt dat beter, dan mogen de live correcties misschien weg. | 9 |
| H4 | Onderzoek ook andere mogelijkheden die beter werken dan een achteraf-script of een live correctie | 10 |
| H5 | Een nauwkeurigheidskaart die over de tijd groeit, op een eigen pagina, voor iedereen in te zien, met alleen anonieme gegevens | 4, 5 |
| H6 | In het onderzoek naar achteraf corrigeren: is het handig om risicocheckpoints te markeren (onder bomen, tussen flats, andere risicogebieden)? | 6, 9 |
| H7 | Onderzoek de parallelle-wegencheck | 7 |
| H8 | Onderzoek de methode van navigatie-apps: de meest waarschijnlijke weg over het wegennet. Houd er rekening mee dat patrouilles (pubers) soms over de rijbaan lopen in een autoluw gebied terwijl er een voetpad is, en zich niet altijd aan de verkeersregels houden. | 8 |
| H9 | Alle tests en simulaties: meer variatie in locaties in Nederland en in omgeving (bos, heide, weiland, heuvels) en gebieden met slecht bereik | 3 (en alle onderzoekstaken) |
| H10 | Plan met superpowers. Definitions of done ook voor de onderzoeksvragen. Nog niet ontwikkelen; eerst goedkeuring. | dit plan |
| H11 | (blijvend) Adaptief afstrepen niet in productie zetten; de sessie niet archiveren | 12, 13 |
| H12 | De telefooncheck voor batterijbesparing geldt ook voor leiding (toegevoegd 2026-12-06) | 2 |

## Wat we al weten (onderzoek 2026-12-06)
- **Batterijbesparing (H2): rechtstreeks controleren kan niet vanuit een webapp.**
  - Android Chrome en iOS Safari hebben geen functie die zegt "batterijbesparing staat aan".
  - Een voorstel daarvoor (`prefers-reduced-power`) is nog niet ingevoerd ([W3C-discussie](https://lists.w3.org/Archives/Public/public-device-apis-log/2025May/0002.html)).
  - Wel mogelijk, als aanwijzingen:
    1. **Android (Chrome):** batterijniveau en opladen via de Battery Status API ([MDN](https://developer.mozilla.org/en-us/docs/web/api/battery_status_api)). Een bijna lege batterij betekent vaak dat besparing aan staat of gaat. Safari heeft deze API niet.
    2. **iPhone:** in de energiebesparingsmodus beperkt Safari animaties tot ± 30 beelden per seconde. Dat kunnen we meten, maar het blijft een vermoeden ("staat misschien aan").
    3. **Alle telefoons:** we zien het effect zelf. Komen GPS-updates veel trager binnen terwijl de patrouille loopt en de pagina open is, dan beperkt de telefoon de GPS. Dat is wat ertoe doet, wat de oorzaak ook is. Android beperkt locatie voor apps op de achtergrond sterk ([Android](https://developer.android.com/develop/sensors-and-location/location/battery)).
    4. **Een korte checklist vóór "Start tracking"**, met onder meer "Zet batterijbesparing uit".
  - Conclusie: een melding is mogelijk, met de tekst "staat misschien aan" of "GPS komt traag binnen", niet met zekerheid.
- **Bestaande bouwstenen:**
  - `server/geo/mapmatch.js` doet al HMM-map-matching (Viterbi), op dit moment alleen voor de gelopen afstand. Het wegennet (`walkGraph`) sluit alleen snelwegen en autowegen uit (`motorway`, `trunk`), dus rijbanen in een woonwijk tellen mee.
  - De lokale kaartdata (`osm.db`) bevat alleen wegen en privéterrein, **geen bos, heide of gebouwen**. Voor risicocheckpoints is een andere bron nodig (taak 6).
- **Uit het onderzoek van ronde 3 (720 runs):**
  - Bij 25 m onnauwkeurigheid kun je met alleen de locaties niet zien of een patrouille op het kruispunt loopt of 35 m ernaast. Minder missen zonder vaker vals af te strepen kan alleen met extra informatie (wegennet, toekomstige locaties, een tweede telefoon, de omgeving).
  - De klokstart-fix (twee regels) is getest: met slechte GPS van 55 % naar 82 % binnen ± 30 s. Bij goede telefoons verandert er niets.

## Keuzes (✅ goedgekeurd 2026-12-06; M2 en M7 daarna aangepast, zie de deelpunten)
| # | Keuze | Voorstel | Alternatief |
|---|---|---|---|
| M1 | Klokstart-fix | **Altijd**, ook als adaptief afstrepen uit staat. Het helpt bij elke instelling en goede telefoons merken er niets van. | Alleen als `gpsAdaptief` aan staat |
| M2 | Telefooncheck: wat bouwen | Alle vier de aanwijzingen hieronder. | Alleen de checklist en "GPS komt traag binnen" |
| M3 | Wie ziet de nauwkeurigheidskaart | **Iedereen met een leidingaccount** (inloggen nodig), via het menu. De app staat via Funnel op internet; een open pagina zou laten zien waar onze hikes lopen. | Openbaar zonder inloggen, met grovere vakken (100 m) |
| M4 | Wat de kaart toont | Zie de deelpunten onder de tabel. | Vakken van 25 m; of ook lopende hikes |
| M5 | Verwijderen van een hike | **Bijdragen aan de kaart blijven staan.** Ze zijn anoniem en niet terug te leiden naar een hike. Zo groeit de kaart echt. | Bijdragen gaan mee weg (vraagt per-hike-opslag) |
| M6 | Welke nauwkeurigheid per vak | Zie de deelpunten onder de tabel. | Alleen de gemelde nauwkeurigheid |
| M7 | Gegevens voor de simulatiebank | Zie de deelpunten onder de tabel. | Alles via Overpass (eerste voorstel, vervallen) |
| M8 | Prototypes van het onderzoek | Zie de deelpunten onder de tabel. | Prototypes achter extra instellingen in de app |
| M9 | Adaptief afstrepen bij een uitrol | Zie de deelpunten onder de tabel. | Niets uitrollen tot het onderzoek klaar is |
| M10 | Meetlat voor "beter" in het onderzoek | Zie "Meetlat" hieronder | Alleen per omgeving beoordelen |

**M2 – Telefooncheck (goedgekeurd, aangevuld met H12):**
1. Een checklist vóór "Start tracking" (patrouille) en bij het aanzetten van "Deel mijn locatie" (leiding).
2. Een melding "batterij bijna leeg" (Android).
3. "Batterijbesparing staat misschien aan" (iPhone, 30 beelden/s).
4. "GPS komt traag binnen" (alle telefoons).

- **Patrouille:** de melding staat op de patrouilletelefoon. Leiding ziet bij die patrouille "Telefoon: let op" met de reden.
- **Leiding:** de melding staat op het eigen leidingscherm zolang "Deel mijn locatie" aan staat of de eigen GPS gebruikt wordt (volgen, route). Andere leiding ziet in de pop-up van die leiding op de kaart "Telefoon: let op".
- Alles alleen in het geheugen van de server, niet opgeslagen.

**M4 – Wat de kaart toont (voorstel):**
- Vakken van ± 50 × 50 m.
- Alleen afgeronde hikes.
- Alleen patrouillelocaties.
- Een vak is pas zichtbaar bij **≥ 3 verschillende patrouille-bijdragen en ≥ 30 metingen**.
- Geen tijden, namen, hikes of datums per vak.

**M6 – Nauwkeurigheid per vak (voorstel):**
- **Allebei**, met een schakelaar:
  - **gemeld**: de `accuracy` van de telefoon;
  - **gemeten**: de afstand van de locatie tot het spoor over de weg (mapmatch).
- "Gemeten" vangt ook telefoons die hun nauwkeurigheid verkeerd melden.

**M7 – Gegevens voor de simulatiebank (aangepast na vraag van de gebruiker):**
- **Wegen** uit een **kopie** van de offline kaartdata (`osm.db`, heel Nederland, 806 MB) via `docker cp` naar de scratchpad. Dat zijn dezelfde gegevens als in productie, dus de simulatie gebruikt exact het wegennet van de app. Geen Overpass.
- **Bos, heide, weiland, water en gebouwen** staan niet in `osm.db`: de import neemt bewust alleen wegen en privéterrein mee (`wayKind` in `server/services/osmLocal.js`).
  - Die gegevens komen uit de **Geofabrik-bestanden van de provincies** (`.osm.pbf`: Utrecht, Gelderland, Zuid-Holland, Limburg en Drenthe). Ze worden één keer gedownload naar de scratchpad en gelezen met onze eigen PBF-lezer (`server/geo/pbf.js`, geen nieuwe dependency).
  - Openbare kaartbestanden, dus er gaat geen hikegebied naar een externe dienst.
  - De metingen van bestandsgrootte en leestijd dienen ook voor onderzoek O6.1 (de import uitbreiden).
- Het resultaat per gebied wordt als fixture in git opgeslagen, met bronvermelding (© OpenStreetMap, ODbL). Zeven kleine gebieden zonder persoonsgegevens, samen ≤ 12 MB.
- `osm.db` in productie wordt niet aangeraakt of opnieuw geïmporteerd. Lukt de kopie niet, dan pas de terugval naar Overpass, met een notitie in DECISIONS.

**M8 – Prototypes van het onderzoek (voorstel):**
- In `scripts/onderzoek/`, op een gepatchte kopie van `server/`.
- De app zelf verandert niet.
- Na het eindrapport kies jij wat er gebouwd wordt, in een nieuw plan.

**M9 – Adaptief afstrepen bij een uitrol (voorstel):**
- De schakelaar zit al in de code. Bij een uitrol van ronde 4 komt hij mee, standaard uit.
- Voorstel: **verbergen in beheer**, tenzij de server draait met `HT_GPS_ADAPTIEF=1`. De server negeert de instelling dan ook. Zo staat er niets van in productie tot jij het vrijgeeft.

## Meetlat (M10) — geldt voor taak 3 en alle onderzoekstaken
- **Referentie:** het gedrag in productie: `gpsAdaptief` uit, met de klokstart-fix uit taak 1. Daarnaast "aan" ter vergelijking.
- **Simulatiebank:**
  - alle 7 omgevingen × 5 telefoonklassen × 8 looppaden × ≥ 20 seeds;
  - een snelle deelset mag voor verkennen, maar de conclusie komt altijd uit de volle set.
- **Cijfers per variant**, totaal en per omgeving:
  - **gemist %**: echt gepasseerd, niet afgestreept;
  - **vals afgestreept**: per 100 checkpoints die echt níet gepasseerd zijn;
  - **alleen-referentie**: checkpoints die de referentie wel vindt en de variant niet;
  - **klokstart binnen ± 30 s**;
  - **"van de route"-meldingen**: terecht en vals;
  - **rekentijd** per fix (live) of per hike (achteraf).
- **"Beter" betekent alle vier:**
  1. gemist ≥ 25 % lager (relatief) dan de referentie;
  2. vals afgestreept niet hoger dan de referentie (verschil binnen de spreiding over de seeds, met het 95 %-interval vermeld);
  3. **eerlijk**: goede telefoons (klasse T1/T2) hoogstens 0,5 procentpunt slechter op gemist én vals;
  4. rekentijd live ≤ 5 ms per fix, achteraf ≤ 10 s per hike van 4 uur met 150 patrouilles (geschat uit metingen).
- **Echte hikes:** replay van hike 1 en 2 op een **kopie** van de productiedatabase, alleen als controle (geen grondwaarheid). In rapporten alleen opgetelde aantallen, geen namen, coördinaten of tijden.
- **Rapporten:**
  - plaats: `docs/onderzoek/2026-12-..-<onderwerp>.md`;
  - taal: B1-Nederlands, decimale komma;
  - per onderzoeksvraag: antwoord, cijfers, bronnen, beperkingen, advies en een schatting van het bouwwerk.

## Global Constraints
- UI-teksten in eenvoudig Nederlands (B1), mobiel-eerst: controle op 375 px, tikdoelen ≥ 48 px.
- Design-systembestanden (`public/css/bospad.css`, `public/fonts/`, `icons.js`, `bos.js`) alleen via `node docs/design-system/tools/export-app.mjs`.
- Nieuw of gewijzigd bestand in de offline-shell van `public/sw.js` → cacheversie verhogen (nu `ht-shell-v47`).
- TDD voor alle logica onder `server/` (`node --test`); `npm test` blijft volledig groen.
- Schema alleen additief, via een migratiestap in `server/db/index.js`.
- Alleen de bestaande dependencies (express, socket.io, leaflet, fast-xml-parser, qrcode; dev: socket.io-client).
- Validatie zelf: `npm test`, `PORT=3001 node server/index.js`, `scripts/simulate.js`, ingebouwde browser op 375 px; niet in Docker.
- Productiedata alleen op een `docker cp`-kopie in de scratchpad.
- Nooit echte GPS-data, teamnamen, telefoonnummers of screenshots met echte data in git.
- De map `references/` is niet van ons: nooit committen, nooit `git add -A`.
- Tailscale/Funnel niet wijzigen.
- `osm.db` in het volume niet opnieuw importeren.
- Eén commit per taak, push naar `origin main`; DoD-punten afvinken met bewijs; beslissingen in `docs/DECISIONS.md`.
- Subagents: implementers `model: "opus"`, `effort: "low"`; reviewers `model: "opus"`, `effort: "high"`.

## Review Focus
- **Taak 1, telefoon pas later aan:** een patrouille die haar telefoon pas onderweg aanzet (nooit een fix in de startcirkel) krijgt nog steeds een terugval-start. De blokkade van 120 s mag die niet tegenhouden.
- **Taak 1, start over twee batches:** de "laatste fix binnen de cirkel" komt uit de database, niet alleen uit de huidige batch. Een start over twee verzendingen (offline buffer) moet dezelfde tijd geven als in één batch.
- **Taak 2, geen valse alarmen:** stilstaan (geen nieuwe GPS-update omdat de positie niet verandert) of de pagina op de achtergrond geeft geen "GPS komt traag binnen". Een telefoon zonder Battery API (iPhone) geeft geen fout. Leiding met "Deel mijn locatie" uit en zonder eigen GPS-gebruik meet niets en krijgt geen meldingen.
- **Taak 4, privacy:**
  - De kaart-API geeft nooit hike-id's, team-id's, tijden of vakken onder de drempel.
  - Locaties van een lopende hike komen er nooit in.
  - Dubbel verwerken (opnieuw opstarten, twee keer afronden) telt niet dubbel.
- **Taak 3 en het onderzoek, eerlijke vergelijking:** elke variant krijgt exact dezelfde fixes (zelfde seed). De grondwaarheid hangt alleen af van het ware looppad, nooit van de variant.

---

### Taak 1: Klokstart-fix bij slechte GPS (H1, M1)
**Files:**
- Modify: `server/services/tracking.js` (± r. 206–275: startcirkel, terugval-start, `leaving`)
- Test: `test/klokstart.test.js` (nieuw)
- Modify: `docs/DECISIONS.md`, `docs/VALIDATION.md`

**Interfaces:**
- Geen nieuwe exports. `ingestTeam` gedraagt zich anders bij het verlaten van de startcirkel.
- Taak 3 gebruikt dit als referentie.

**Regels** (getest in ronde 3, patches `startBlok` + `zekerBuiten` in `scratchpad/exp/exp.mjs`):
- **Zeker buiten:** de klok start pas als een nauwkeurige fix `curr` verder ligt dan `startR + mS` van de start, met `mS = min(startR, max(0, accuracy − 10))`. Ontbreekt de accuracy, dan `mS = 0`.
- **Interpoleren:** de starttijd wordt geïnterpoleerd tussen `lastIn` en `curr` op de rand `startR`, zoals nu tussen `prevGood` en `curr`. `lastIn` is de laatste nauwkeurige fix binnen `startR`, ook uit eerdere batches (database).
- **`leaving`:** gebruikt dezelfde "zeker buiten"-regel.
- **Terugval-start:** wordt overgeslagen als er in de 120 s vóór de hit een nauwkeurige fix binnen `startR` van de start was.

- [x] **Stap 1: Schrijf de falende tests** in `test/klokstart.test.js` (zelfde opzet als de bestaande tracking-tests; `startRadiusM` 30):
  - `fix met accuracy 25 m op 40 m van de start start de klok niet; op 46 m wel` (mS = 15);
  - `goede telefoon (accuracy 5) start op exact hetzelfde moment als vóór de wijziging` (vergelijk met de oude interpolatie: lastIn d = 20 m t = 0 s, curr d = 50 m t = 30 s → start t = 10 s);
  - `starttijd wordt geïnterpoleerd vanaf de laatste fix binnen de cirkel, ook als er onzekere fixes tussen zitten` (lastIn t = 0 op 20 m, fix t = 10 op 40 m met accuracy 25, curr t = 20 op 60 m met accuracy 5 → start tussen 0 en 20 s, op de rand);
  - `start over twee batches geeft dezelfde tijd als in één batch`;
  - `accuracy 45 m: pas zeker buiten op > 60 m` (mS hoogstens startR);
  - `geen terugval-start zolang de patrouille in de laatste 120 s binnen de startcirkel stond` (checkpoint op 35 m van de start geraakt door een uitschieter);
  - `telefoon pas onderweg aan (geen fix in de startcirkel): terugval-start zoals nu`.
- [x] **Stap 2:** `node --test test/klokstart.test.js` → de nieuwe gedragstests falen, de tests "zoals nu" slagen. — 5 falend, 2 slagend
- [x] **Stap 3:** pas `tracking.js` aan volgens de regels hierboven.
- [x] **Stap 4:** `npm test` volledig groen. Bestaande tests worden **niet** aangepast. Moet er toch één aangepast worden, dan staat in DECISIONS waarom. — `npm test` 614/614 (met Taak 2); goudtest gesplitst (keuze B gebruiker, DECISIONS)
- [x] **Stap 5:** simulatiecontrole met `scripts/vergelijk-adaptief.js` (uit en aan). — VALIDATION Ronde 4 Taak 1
- [x] **Stap 6:** DECISIONS-rij (regels, waarom, verworpen alternatief "starten via een knop of QR", terugdraaien) en VALIDATION-sectie. Commit `fix(klok): …` en push. — commit 38a6d41, gepusht

**Definition of Done:**
- [x] Alle 7 tests hierboven bestaan en slagen; `npm test` groen. — klokstart 7/7, `npm test` 614/614
- [x] Simulatie (`vergelijk-adaptief.js`, ≥ 30 seeds), klokstart binnen ± 30 s: — paden 1–5: G0 100 %, G1 96,8 %, G2 83,4 % (aan 82,2 %), G3 14,6 → 46,0 % (VALIDATION)
  - G0 (goed) 100 %;
  - G1 ≥ 95 %;
  - G2 ≥ 80 %;
  - G3 hoger dan vóór de fix (was 16 %).
  
  Cijfers vóór en na staan in VALIDATION.
- [x] Replay van hike 1 en 2 (kopie): starttijden gelijk aan vóór de fix, of elk verschil bekeken en verklaard (alleen aantallen en seconden in VALIDATION). — 5/5 gelijk, 0 s
- [x] `scripts/simulate.js` (demoroute) start de klok nog op het verwachte moment. — klok 261 s = hele wandtijd

### Taak 2: Telefooncheck — batterijbesparing en trage GPS, voor patrouille én leiding (H2, H12, M2)
**Files:**
- Create: `public/js/shared/telefoonCheck.js` (pure functies + één gedeelde browserkoppeling `startTelefoonCheck`)
- Modify: `public/js/patrol.js`, `public/patrol.html` (checklist + meldingen), `public/js/shared/geoSender.js` (vlaggen meesturen)
- Modify: `public/js/leiding/main.js` (checklist bij "Deel mijn locatie", meldingen via `toonMelding`, ook bij de eigen GPS-watch voor volgen en route), `public/js/leiding/map.js` (pop-up van een leidingstip)
- Modify: `server/routes/locations.js` en `server/services/tracking.js` (`ingestTeam` én `ingestLeiding`: vlaggen in het geheugen), leidingpaneel `public/js/leiding/panel.js`
- Test: `test/telefoonCheck.test.js`, uitbreiding van de locaties-API-test
- Modify: `public/sw.js` (cacheversie)

**Interfaces:**
- Produces, in `telefoonCheck.js`:
  - `batterijLaag({ level, charging }) → boolean` (true als `level ≤ 0,20` en niet aan het laden);
  - `vermoedEnergieModus({ fps, isIos }) → boolean` (iPhone en gemeten 25–35 beelden/s over ≥ 1 s terwijl de pagina zichtbaar is);
  - `gpsTraag(updates, { zichtbaar }) → boolean`: `updates` is een lijst `{ ts, lat, lon }` van de laatste 3 minuten. True als de pagina zichtbaar is, de patrouille in die tijd > 100 m verplaatst is en de mediaan tussen updates > 15 s is.
  - `startTelefoonCheck({ onWijziging }) → { stop(), stand() }`: gedeelde koppeling voor patrouille en leiding. Leest de Battery API (als die er is), meet de fps alleen terwijl de pagina zichtbaar is, en krijgt GPS-updates via `bijUpdate(pos)`.
- Telefoon → server: optioneel veld `telefoon: { batterijLaag, energieModus, gpsTraag }` bij `POST /api/locations`, voor teams én leiding.
  - De server bewaart alleen de laatste stand per team of per leidingnaam, in het geheugen. Niet in de database.
  - Teams: de stand gaat mee in de teamstatus voor leiding.
  - Leiding: de stand gaat mee in het bestaande `emitLocation` (`kind: 'leiding'`) als `telefoon`.

- [x] **Stap 1:** tests voor de drie pure functies. Grenzen: — 9/9 `test/telefoonCheck.test.js` (eerst rood)
  - level 0,20 → laag;
  - level 0,21 → niet;
  - aan het laden → nooit;
  - fps 30 op iOS → true;
  - fps 60 → false;
  - geen iOS → false;
  - stilstaan met updates elke 40 s → niet traag;
  - lopen 150 m met updates elke 20 s → traag;
  - pagina verborgen → nooit.
- [x] **Stap 2:** API-test: — 2 tests in `test/patrol.api.test.js` (eerst rood, nu 14/14)
  - het veld `telefoon` wordt geaccepteerd en verschijnt bij leiding, zowel van een team als van een leiding (in het `location`-event);
  - ontbreekt het veld, dan verandert er niets;
  - onbekende velden worden genegeerd;
  - niets ervan in de tabel `fixes`.
- [x] **Stap 3:** de functies, de koppeling en de server bouwen. — `public/js/shared/telefoonCheck.js`, `tracking.telefoonVan`
- [x] **Stap 4:** UI en controle in de browser (zie DoD). — zie VALIDATION Ronde 4 Taak 2
- [x] **Stap 5:** DECISIONS (ook: "direct detecteren kan niet", met bronnen), VALIDATION, telefoontest in `docs/HANDOVER.md`. Commit `feat(patrouille): …` en push. — commit gemaakt; pushen doet de controller

**Definition of Done:**
- [x] Vóór "Start tracking" staat een korte checklist (B1): — patrouille, Sluiten 48 px, terug na stop
  - "Zet batterijbesparing uit."
  - "Zet locatie op nauwkeurig."
  - "Houd deze pagina open en het scherm aan."
  
  De checklist kan dicht en komt bij elke nieuwe start terug.
- [x] Meldingen op de patrouilletelefoon, met de bestaande `meld(...)`. Ze verdwijnen vanzelf als de oorzaak weg is. — alle drie gezien en verdwenen in de browser
  - **Batterij:** "Je batterij is bijna leeg (15 %). De telefoon gebruikt de GPS dan minder vaak. Laad hem op of zet batterijbesparing uit."
  - **iPhone:** "Batterijbesparing staat misschien aan. Dat kan de GPS minder nauwkeurig maken. Zet hem uit als dat kan."
  - **Traag:** "Je locatie komt traag binnen. Zet batterijbesparing uit en houd deze pagina open."
- [x] Leiding ziet in het teampaneel bij die patrouille "Telefoon: let op" met de reden in B1. Na 5 minuten zonder vlag is de melding weg. — gezien; vervallen via `resterendMs` (unit-test)
- [x] **Leiding (H12):** — checklist, meldingen, uit = geen check (browser)
  - Bij het aanzetten van "Deel mijn locatie" verschijnt dezelfde korte checklist (zonder "Start tracking").
  - Zolang "Deel mijn locatie" aan staat of de eigen GPS gebruikt wordt (volgen, route), geeft het leidingscherm dezelfde drie meldingen via `toonMelding`. De tekst is aangepast aan leiding: "Je locatie komt traag binnen. Zet batterijbesparing uit en houd deze pagina open."
  - Staat "Deel mijn locatie" uit en wordt de eigen GPS niet gebruikt, dan geen meldingen en geen metingen.
- [x] Andere leiding ziet in de pop-up van die leidingstip op de kaart "Telefoon: let op" met de reden. Na 5 minuten zonder vlag is dat weg. — gezien in de pop-up
- [x] Browsercontrole op 375 px met nep-waarden (`window.__fakeGeo…`, een nagebootste Battery API en fps), op het patrouillescherm én het leidingscherm: — beide schermen, geen fout zonder Battery API
  - alle drie de meldingen verschijnen en verdwijnen;
  - geen fout zonder Battery API;
  - tikdoelen ≥ 48 px.
- [x] Unit- en API-tests groen; `npm test` groen; cacheversie verhoogd. — `npm test` 615/615 (na fixronde 1), `ht-shell-v48`
- [x] In HANDOVER staat een telefoontest, voor patrouille én leiding: Android met batterijbesparing aan en uit, iPhone met energiebesparingsmodus aan en uit. Verwachte uitkomst per geval. — sectie "Telefoontest telefooncheck"

### Taak 3: Simulatiebank met gevarieerde omgevingen in Nederland (H9, M7, M10)
**Files:**
- Create:
  - `scripts/simulatie/omgevingen.js`: definities;
  - `scripts/simulatie/maak-fixtures.js`: maakt één keer de fixtures. Wegen uit een kopie van `osm.db` (`openOsmDb`, bbox-opvraag). Landgebruik en gebouwen uit de Geofabrik-bestanden van de provincies, gelezen met `server/geo/pbf.js` (M7).
  - `test/fixtures/omgevingen/*.json`: wegen + landgebruik + gebouwen, vereenvoudigd;
  - `scripts/simulatie/routes.js`: rondroute en checkpoints per gebied;
  - `scripts/simulatie/ruis.js`: GPS-ruis per omgeving en telefoonklasse;
  - `scripts/simulatie/paden.js`: ware looppaden;
  - `scripts/simulatie/netwerk.js`: mobiel bereik;
  - `scripts/simulatie/varianten.js`: gepatchte kopie van `server/` per variant;
  - `scripts/simulatie/run.js`: werkers, seeds, tabellen.
- Test: `test/simulatie.test.js`
- Hergebruik: de exports van `scripts/vergelijk-adaptief.js` (`rng`, `waarheid`, `meet`, `draaiHike`, …). Dat script blijft werken.

**Interfaces:**
- Produces:
  - `laadOmgeving(naam) → { naam, wegen (Overpass-vorm), vlakken: [{ soort: 'bos'|'heide'|'weiland'|'water'|'bebouwing'|'hoogbouw', ring }], route, checkpoints }`;
  - `ruisVoor({ omgevingSoort, telefoonKlasse, rng }) → { fout(lat, lon, t) → {dLat, dLon}, gemeld(fout) → accuracy|null }`;
  - `draaiBank({ varianten, seeds, deelset?, werkers }) → resultaten[]`;
  - `tabel(resultaten, { per: 'omgeving'|'klasse'|'pad' }) → markdown`.
- De onderzoekstaken 6–10 voegen alleen varianten toe. De meting en de grondwaarheid zijn hier vastgelegd.

**Omgevingen** (7 gebieden, elk ± 1,5 × 1,5 km, rondroute 4–6 km met 15–25 kruispunt-checkpoints via `server/geo/junctions.js`):

| # | Gebied | Omgeving | Bijzonder |
|---|---|---|---|
| 1 | Abcoude (bestaande demoroute) | dorp, open | referentie, heen-en-terugstukken |
| 2 | Veluwe (Hoog Soeren) | gemengd bos | bladerdak, veel paden naast elkaar |
| 3 | Ginkelse heide (Ede) | heide met bosranden | open, weinig kruispunten |
| 4 | Krimpenerwaard (polder) | weiland | lange rechte wegen, sloten |
| 5 | Zuid-Limburg (Epen/Gulpen) | heuvels, holle wegen, hellingbos | deels afgeschermde hemel |
| 6 | Rotterdam (Kop van Zuid) | stad met hoogbouw | spiegelende gevels, stoep naast rijbaan |
| 7 | Drents bosgebied (Drouwenerzand) | bos en zand, **slecht mobiel bereik** | verzendgaten |

**Ruis** (bronnen in het rapport; fout als 2D-normaal plus langzame bias):

| Omgeving | Fout (68 %) |
|---|---|
| Open: heide, weiland | 2–4 m |
| Dorp | 3–6 m |
| Bos met blad | 7–12 m, langzame bias 5–10 m |
| Holle weg / hellingbos | 8–15 m |
| Hoogbouw | 10–30 m, bias dwars op de straat |

- **Telefoonklassen:**
  - **T1:** twee frequenties, × 0,7;
  - **T2:** gewoon, × 1;
  - **T3:** budget, × 1,6;
  - **T4:** meldt te optimistisch (gemeld × 0,5);
  - **T5:** meldt te somber (gemeld × 2).
- **Mobiel bereik:** in gebied 7 en in alle bosvlakken zijn er gaten van 1–15 min. De fixes komen dan later in één batch binnen (de offline buffer van `geoSender`).

**Looppaden** (grondwaarheid zoals ronde 3: ≤ 10 m van een checkpoint = gepasseerd, > 30 m = niet gepasseerd):
1. route volgen;
2. afsnijden over een echte andere weg uit de fixture;
3. **echte parallelle weg** uit het wegennet (15–60 m naast de route);
4. verkeerd lopen en terugkomen;
5. pauze bij een checkpoint;
6. telefoon pas onderweg aan;
7. **over de rijbaan in plaats van over de stoep of het fietspad ernaast** (gebied 1 en 6);
8. **dwars door een weiland, park of parkeerterrein** (stukje buiten het wegennet).

- [x] **Stap 1:** `maak-fixtures.js` maakt per gebied één keer de fixture (M7): — 7 fixtures, 2,4 MB
  - **wegen** uit een kopie van `osm.db` (`docker cp hike-tracker-hike-tracker-1:/app/data/osm.db` naar de scratchpad; alleen lezen) via `openOsmDb`, in dezelfde Overpass-vorm die `buildGraph`/`walkGraph` al gebruiken;
  - **landgebruik** (`landuse`/`natural`: bos, heide, weiland, water) en **gebouwen** (met `building:levels` of `height`) uit de Geofabrik-bestanden van de provincies in de scratchpad, gelezen met `server/geo/pbf.js`;
  - coördinaten afgerond op 6 decimalen, alleen de nodige tags;
  - totaal ≤ 12 MB;
  - bronvermelding in `test/fixtures/omgevingen/LEESMIJ.md`;
  - de downloads en de `osm.db`-kopie blijven buiten git.
- [x] **Stap 2:** tests in `test/simulatie.test.js`: — 8/8 (na fixronde 1)
  - elke fixture laadt, heeft ≥ 15 checkpoints en een gesloten rondroute;
  - de ruis per omgeving valt binnen de gekozen bandbreedte (mediaan van 10 000 trekkingen);
  - pad 3 heeft echt een weg 15–60 m naast de route;
  - pad 7 ligt binnen 12 m van de route;
  - de grondwaarheid is gelijk bij dezelfde seed, ongeacht de variant;
  - een verzendgat levert dezelfde fixes in een latere batch.
- [x] **Stap 3:** bouwen.
- [x] **Stap 4:** volle basisrun "uit" en "aan" (met de klokstart-fix) → `docs/onderzoek/2026-12-..-simulatiebank-basis.md`. — 1094 s, rapport `docs/onderzoek/2026-12-06-simulatiebank-basis.md`
- [x] **Stap 5:** VALIDATION en DECISIONS (gebieden, ruisgetallen met bronnen). Commit `test(simulatie): …` en push. — gepusht na review

**Definition of Done:**
- [x] 7 gebieden, 5 telefoonklassen, 8 looppaden, ≥ 20 seeds, uit en aan: alles draait reproduceerbaar (`--seed`), met werkers, in ≤ 20 min op deze pc. Gemeten tijd staat in VALIDATION. — 18,2 min, 6 werkers
- [x] Een deelset (`--snel`) draait in ≤ 2 min. — 35 s
- [x] Het basisrapport bevat de meetlattabel per omgeving, per telefoonklasse en per looppad, met 95 %-intervallen. Het noemt minstens 3 opvallende uitkomsten in B1.
- [x] De klokstart-fix van taak 1 is in alle 7 gebieden gecontroleerd. T1/T2 halen ≥ 95 % binnen ± 30 s in de open gebieden; afwijkingen zijn verklaard. — T1/T2 100 % in alle 7 gebieden
- [x] `test/simulatie.test.js` en `npm test` groen; `scripts/vergelijk-adaptief.js` geeft dezelfde uitkomst als vóór deze taak (zelfde seed). — 8/8, `npm test` 623/623, vergelijk-adaptief identiek op ms/fix na
- [x] Geen echte data in fixtures of rapport.

### Taak 4: Nauwkeurigheidskaart — opbouw en API (H5, M3–M6)
**Files:**
- Create: `server/logic/nauwkeurigheidKaart.js` (pure functies), `server/services/nauwkeurigheidKaart.js` (verwerken, inhalen, opvragen), `server/routes/nauwkeurigheid.js`
- Modify:
  - `server/db/index.js`: migratie, 2 nieuwe tabellen;
  - `server/db/repo.js`;
  - `server/services/hikeService.js`: na `finish` verwerken;
  - `server/app.js`: route;
  - `server/index.js`: inhalen bij opstarten.
- Test: `test/nauwkeurigheidKaart.test.js`, `test/nauwkeurigheid.api.test.js`

**Interfaces:**
- Produces, in `server/logic/nauwkeurigheidKaart.js`:
  - `CEL_M = 50`; `MIN_BIJDRAGEN = 3`; `MIN_METINGEN = 30`; `BANDEN = [5, 10, 20, 50, null]` (= `ACC_BANDEN`);
  - `celVan(lat, lon) → { sleutel: 'r:c', lat, lon }`: vast raster rond 52,2° NB. Δlat = 50/111 320, Δlon = 50/(111 320·cos 52,2°). Het midden van het vak wordt teruggegeven.
  - `bijdragenVanTeam(fixes, gematchtPad|null) → Map<sleutel, { n, gemeld: number[5], gemeten: number[5] }>`:
    - fixes binnen het klokvenster, sprongen eruit (`cleanFixes`);
    - per vak uitgedund tot ≥ 10 s tussen metingen, zodat stilstaan niet overheerst;
    - "gemeten" alleen als er een gematcht pad is.
  - `voegSamen(cellen, bijdrage) → cellen`: per team telt `bijdragen` per vak één keer op.
  - `zichtbaar(cel) → boolean`.
- Tabellen (additief):
  - `nk_cel(sleutel TEXT PRIMARY KEY, lat REAL, lon REAL, n INTEGER, bijdragen INTEGER, gemeld_json TEXT, gemeten_json TEXT)`;
  - `nk_hike(hike_id INTEGER PRIMARY KEY, verwerkt_op INTEGER)`: zonder foreign key, zodat bijdragen blijven na verwijderen (M5). Het verwerkingsmoment staat alleen hier, nooit per vak.
- API: `GET /api/nauwkeurigheid/kaart` (leiding, M3) → `{ vakken: [{ lat, lon, n, gemeld: [pct×5], gemeten: [pct×5] | null }], hikes: <aantal>, celM: 50 }`. Alleen vakken waarvoor `zichtbaar` geldt.

- [x] **Stap 1:** tests voor de pure functies: — `test/nauwkeurigheidKaart.test.js` 5/5 (RED: `ACC_BANDEN` nog los)
  - raster: twee punten 30 m uit elkaar in hetzelfde of een buurvak, consistent;
  - uitdunnen: 1 uur stilstaan in één vak met fixes elke 3 s geeft ≤ 360 metingen;
  - `bijdragen` telt een team per vak één keer;
  - zichtbaar alleen bij ≥ 3 bijdragen en ≥ 30 metingen.
- [x] **Stap 2:** service- en API-tests: — `test/nauwkeurigheid.api.test.js` 5/5 (RED: service bestond niet)
  - afronden van een hike verwerkt die hike precies één keer;
  - opnieuw opstarten of twee keer afronden verandert niets;
  - lopende en concept-hikes komen er nooit in;
  - een verwijderde hike laat de vakken staan;
  - het antwoord bevat geen `hike_id`, `team`, `ts` of naam (controle op alle sleutels);
  - vakken onder de drempel ontbreken;
  - zonder leidinglogin → 401; patrouilletoken → 403;
  - inhalen bij opstarten verwerkt bestaande afgeronde hikes die nog niet in `nk_hike` staan.
- [x] **Stap 3:** bouwen. — logic, service, route, migratie, finish-hook, inhalen in `server/index.js`. "Gemeten" gebruikt `matchTrack` met het opgeslagen wegennet (`hike_graph`). Ontbreekt dat, dan alleen "gemeld".
- [x] **Stap 4:** controle op een **kopie** van de productiedatabase: inhalen werkt, en de aantallen en rekentijd staan in VALIDATION (geen coördinaten). — kopie: 2 hikes verwerkt (103 / 190 ms), opvragen 0,3 ms, 9 zichtbare vakken; VALIDATION
- [x] **Stap 5:** DECISIONS (raster, drempels, waarom geen tijden, M5). Commit `feat(kaart): …` en push. — DECISIONS; commit gemaakt, pushen doet de controller

**Definition of Done:**
- [x] Alle tests hierboven groen; — `npm test` 635/635, migratietest + echte opstart op kopie zonder fouten; `npm test` groen; migratie additief (oude database start zonder fouten).
- [x] Op de kopie: hike 1 en 2 verwerkt. — 103 en 190 ms; opvragen 0,3 ms; 9 zichtbare vakken.
  - Het aantal zichtbare vakken staat in VALIDATION.
  - Verwerken duurt ≤ 5 s per hike.
  - Opvragen duurt ≤ 200 ms.
- [x] Privacy aangetoond met de sleuteltest en een vak met 2 bijdragen dat niet zichtbaar is. — test 'afronden verwerkt…' (sleutels exact, vak B 2 bijdragen/40 metingen ontbreekt).

### Taak 5: Pagina "Nauwkeurigheidskaart" (H5, M3, M6)
**Files:**
- Create: `public/nauwkeurigheid.html`, `public/js/nauwkeurigheid.js`, eventueel `public/css/nauwkeurigheid.css`
- Modify: menu (`public/js/shared/menu.js`) en het GPS-overzicht in beheer (link "Bekijk de nauwkeurigheidskaart"), `public/sw.js`

**Interfaces:** consumes `GET /api/nauwkeurigheid/kaart` uit taak 4.

**Definition of Done:**
- [x] Een Leaflet-kaart met de vakken als gekleurde vierkanten in 5 kleuren voor de banden (≤ 5, 5–10, 10–20, 20–50, > 50 m). Kleuren uit het design system; per vak de mediaanband. — `--goed/--mos/--let-op/--team-oranje/--fout`; `mediaanBand` getest (`test/mediaanBand.test.js` 4/4); API geeft `p` per vak
  - Legenda in B1.
  - Tik op een vak → "± 8 m nauwkeurig (mediaan), 240 metingen van 5 patrouilles" (gemeten of gemeld volgens de schakelaar).
- [x] Schakelaar "Gemeld door telefoon" / "Gemeten langs de weg", met een `data-info` die het verschil in B1 uitlegt.
- [x] Bovenaan een korte uitleg:
  - "Deze kaart groeit met elke afgeronde hike.
  - Hij toont alleen samengevoegde, anonieme gegevens.
  - Een vak verschijnt pas als er genoeg metingen zijn van verschillende patrouilles."
  
  Daaronder het aantal hikes waaruit de kaart bestaat.
- [x] Lege stand: "Nog te weinig gegevens. Na een paar hikes vult de kaart zich."
- [x] Te bereiken via het menu (leiding) en via een link in het GPS-overzicht van beheer. Zonder login → doorsturen naar de login. — menu-link (actief), knop in beheer 48 px, zonder token → `/`
- [x] Browsercontrole op 375 px en desktop met de gegevens van de kopie op poort 3001: vakken zichtbaar, tik werkt, schakelaar werkt, geen horizontale scroll, tikdoelen ≥ 48 px. Screenshots alleen in de scratchpad. — 9 vakken, echte tik + schakelaar, scrollX 0, geen tikdoel < 48 px (375 px en 883 px); lege stand op lege database
- [x] Cacheversie van `sw.js` verhoogd; `npm test` groen. Commit `feat(kaart): pagina …` en push. — `ht-shell-v49`, `npm test` 639/639; push door de controller

### Taak 6: Onderzoek — risicocheckpoints (H6)
**Onderzoeksvragen:**
- **O6.1** Welke bronnen kunnen per checkpoint de GPS-omgeving geven en wat kosten ze? Vergelijk:
  - OSM via Overpass bij het maken van de route;
  - de lokale import (`osm.db`) uitbreiden met bos, heide en gebouwen. Meten op de provinciebestanden uit taak 3: hoeveel groter wordt `osm.db` en hoeveel langer duurt de import. `osm.db` in productie blijft staan.
  - Copernicus Tree Cover Density (20 m);
  - PDOK (BGT, 3D BAG voor gebouwhoogte);
  - onze eigen nauwkeurigheidskaart (taak 4).
  
  Per bron: dekking, grootte, bijwerken, privacy (wie ziet het hikegebied), parsen zonder nieuwe dependency.
- **O6.2** Welke eenvoudige risicoscore per checkpoint is te maken (bijvoorbeeld boomkruinen binnen 25 m, gebouwhoogte en -dichtheid binnen 50 m, eigen gemeten fout), en klopt die met de simulatiebank en de 2 echte hikes?
- **O6.3** Wat doen we met een risicocheckpoint? Opties:
  - alleen tonen in beheer;
  - voor iedereen dezelfde ruimere straal;
  - zwaarder meewegen in het achteraf-script (taak 9);
  - leiding vragen een post te zetten.

**Definition of Done:**
- [x] Rapport `docs/onderzoek/2026-12-..-risicocheckpoints.md` beantwoordt O6.1–O6.3 met een vergelijkingstabel van bronnen (gemeten groottes, niet geschat, waar mogelijk) en bronvermelding. — `docs/onderzoek/2026-12-06-risicocheckpoints.md`; import gemeten op Utrecht en Drenthe (+ 35–60 % bos/heide, × 5–6 gebouwen); Copernicus/BGT/3D BAG-groottes niet nagekeken
- [x] Prototype `scripts/onderzoek/risicoscore.js` met unit-tests op de score-functie (bos, open, hoogbouw). Het berekent de score voor alle checkpoints van de 7 gebieden en de Speeltuin-route. — `test/risicoscore.test.js` 7/7; 157 + 84 checkpoints gescoord
- [x] Meting op de simulatiebank: de echte fout van gesimuleerde fixes bij hoog- tegen laagrisico-checkpoints (verschil met 95 %-interval). — hoog − laag + 6,2 m (6,0–6,4), let op: kringredenering
- [x] Meting op de echte hikes: gemelde en gemeten fout per risicoklasse, alleen totalen. — 171 checkpoints, alle "midden": geen contrast
- [x] Variant "ruimere straal bij risico, voor iedereen gelijk" gemeten volgens de meetlat. — gemist −20 % (✗ criterium 1), vals gelijk, T1/T2 ✓, 0,24 ms
- [x] Advies met bouwschatting en een eventueel benodigde schemawijziging (alleen additief). Commit `docs(onderzoek): …` en push. — ± 2,5–3 dagen; kolommen `checkpoints.risico`, `risico_redenen` (additief); push door de controller

### Taak 7: Onderzoek — parallelle-wegencheck (H7)
**Onderzoeksvragen:**
- **O7.1** Wordt vals afstrepen minder als de ruimere straal of routematch alleen geldt als er geen andere loopbare weg dichter bij de fix ligt dan de route?
- **O7.2** Hoe voorkomen we dat een stoep, fietspad of rijbaan naast de route als "andere weg" telt? Voorstel om te toetsen: wegen die binnen 12 m ongeveer evenwijdig lopen (hoekverschil < 20°) horen bij dezelfde "gang".
- **O7.3** Wat kost het live (wegennet in het geheugen, rasterindex, rekentijd per fix), en wat als het wegennet ontbreekt?

**Definition of Done:**
- [x] Prototype-variant `parallelCheck` (en `parallelCheck+gang`) in `scripts/onderzoek/`, op de simulatiebank, met unit-tests voor de gang-regel. Testgevallen:
  - stoep + rijbaan → dezelfde gang;
  - weg op 30 m → andere weg;
  - kruisende weg → geen gang. — `scripts/onderzoek/parallelCheck.js`, varianten in `scripts/simulatie/varianten.js`; `test/parallelCheck.test.js` 11/11
- [x] Volle meetlatrun tegen de referentie en tegen "aan", per omgeving, met nadruk op pad 3 (parallelle weg) en pad 7 (rijbaan in plaats van stoep). — 5400 runs per variant, uit/aan/parallelCheck/+gang, 2214 s; pad 3/7 per omgeving en ruistype in het rapport
- [x] Rekentijd per fix gemeten (p50/p95) en geheugen voor het wegennet van 1,5 × 1,5 km. — p50 10–17 µs, p95 ≤ 22 µs, 0,4–2,1 MB per vak van 1,8 km
- [x] Rapport `docs/onderzoek/2026-12-..-parallelle-wegen.md` met antwoord op O7.1–O7.3, conclusie volgens de meetlat en advies met bouwschatting. Commit en push. — `docs/onderzoek/2026-12-06-parallelle-wegen.md`; meetlat: niet beter (−11/−13 %); push door de controller

### Taak 8: Onderzoek — meest waarschijnlijke weg over het wegennet (HMM) voor voetgangers (H8)
**Onderzoeksvragen:**
- **O8.1** Als het afstrepen uitgaat van het gematchte spoor (`server/geo/mapmatch.js`) in plaats van de losse fixes, hoeveel minder wordt er gemist en vals afgestreept? Een checkpoint is dan gepasseerd als het spoor door de kruispuntknoop gaat, of er binnen R langs komt.
- **O8.2** Hoe gaat de methode om met pubergedrag?
  - Over de rijbaan in een autoluw gebied naast het voetpad lopen.
  - Oversteken waar het niet mag.
  - Door gras, een park of een parkeerterrein afsnijden.
  - Te toetsen aanpassingen:
    - geen straf voor wegtype;
    - wegen in dezelfde gang (taak 7) als gelijkwaardig zien;
    - een "buiten het wegennet"-toestand met een vaste kans, zodat een stuk door een weiland niet op een verre weg wordt gedrukt;
    - snelweg en autoweg blijven uitgesloten.
- **O8.3** Live (met vertraging: beslissen na 30, 60 of 120 s, "vaste vertraging") en achteraf (hele spoor). Wat is het verschil?
- **O8.4** Wat gebeurt er zonder wegennet, bij een fout in OSM (ontbrekend pad) of bij een privéterrein?

**Definition of Done:**
- [x] Prototypes in `scripts/onderzoek/hmm-afstrepen.js`: — `test/hmmAfstrepen.test.js` 4/4
  - `hmm` (zoals `mapmatch.js`);
  - `hmm+gang`;
  - `hmm+gang+offroad`;
  - elk live-met-vertraging (30/60/120 s) en achteraf.
  
  Unit-tests: een fix-reeks over de rijbaan naast de stoep matcht op dezelfde gang; een stuk van 100 m door een weiland wordt niet naar een weg op 80 m getrokken.
- [x] Volle meetlatrun voor alle varianten, per omgeving en per looppad (vooral 3, 4, 7 en 8). Ook de vertraging tot afstrepen: mediaan en p90. — 5600 runs, `t8/vol.json`; live60 73/278 s
- [x] Gevoeligheid van σ, β en de offroad-kans (± 50 %). — deelset 5 seeds, `t8/gevoelig.json`
- [x] Gesimuleerde OSM-fout: één pad uit het wegennet gehaald waar de patrouille wel loopt. Gevolg gemeten. — gemist 1,30 → 2,44 % (offroad), vals gelijk
- [x] Replay op de echte hikes (kopie): verschillen met de huidige hits geteld en elk verschil bekeken (alleen aantallen in het rapport). — 29 alleen-HMM, 5 alleen-replay, ingedeeld naar afstand/gat
- [x] Rapport `docs/onderzoek/2026-12-06-hmm-wegennet.md` met O8.1–O8.4, conclusie volgens de meetlat, rekentijd en advies. Commit en push. — commit gemaakt; push door de controller

### Taak 9: Onderzoek — achteraf corrigeren tegen live en bijna-live (H3, H6)
**Onderzoeksvragen:**
- **O9.1** Kan een script na afloop, met alle locaties (ook die van ná het checkpoint), eerlijker vaststellen welke checkpoints gepasseerd zijn dan de live-beslissing?
  - Eerlijk betekent:
    - hetzelfde vaste algoritme voor iedereen;
    - herhaalbaar;
    - per checkpoint uitlegbaar (kans, dichtstbijzijnde passage, gebruikte locaties);
    - handmatige keuzes van leiding blijven altijd staan.
  - Te vergelijken methodes:
    1. vloeiend maken met toekomstige locaties (Kalman-smoother, vooruit en terug);
    2. HMM over het hele spoor (taak 8);
    3. kans per checkpoint uit alle locaties rond de passage, gewogen naar nauwkeurigheid en risicoscore (taak 6);
    4. een combinatie.
- **O9.2** Wat is beter:
  - (a) alleen live;
  - (b) bijna-live (vertraging 30–120 s);
  - (c) live voorzichtig, plus achteraf een voorstel aan leiding;
  - (d) alleen achteraf?
  
  Wat blijft er live nodig? Live kaart, "geen checkpoint"- en "van de route"-meldingen, en de wedstrijdstand tijdens de hike.
- **O9.3** Kunnen de live correcties weg (adaptief, ruimere routematch)? Onder welke voorwaarden?
- **O9.4** Hoe zou leiding een achteraf-correctie zien en goedkeuren? Een lijst "voorstel: cp 12 gehaald (kans 94 %)". En hoe werkt dat in de wedstrijdmodus (uitslag pas na het script)?

**Definition of Done:**
- [x] Prototype `scripts/onderzoek/achteraf.js` — `test/achteraf.test.js` 7/7 — dat een afgeronde hike (database of simulatie) leest en per team per checkpoint `{ status, kans, uitleg }` geeft. Unit-tests:
  - deterministisch;
  - handmatige overrides blijven;
  - een goed spoor geeft dezelfde hits als live.
- [x] (5600 runs, `<scratchpad>/t9/vol.json`) Volle meetlatrun voor (a) t/m (d) en methodes 1–4, per omgeving, telefoonklasse en looppad. Ook "vals afgestreept dat live wel en achteraf niet gebeurt" en omgekeerd.
- [x] (m1 1,6 s, m3 0,8 s, m4 30 s per hike) Rekentijd per hike gemeten en geschat voor 150 patrouilles × 4 uur.
- [x] (`<scratchpad>/t9/echt.json`) Replay echte hikes (kopie): voorstellen van het script geteld en per stuk bekeken (alleen aantallen).
- [x] (`docs/onderzoek/2026-12-06-achteraf-corrigeren.md`; push door de controller) Rapport `docs/onderzoek/2026-12-..-achteraf-corrigeren.md`:
  - antwoord op O9.1–O9.4;
  - een duidelijk ja of nee op "kunnen de live correcties weg", met de cijfers;
  - een schets van hoe leiding het zou gebruiken (B1);
  - bouwschatting.
  
  Commit en push.

### Taak 10: Onderzoek — andere mogelijkheden (H4)
**Onderzoeksvraag O10:** welke andere aanpak geeft meer nauwkeurigheid dan beter rekenen, en wat kost die (geld, werk voor leiding en patrouille, privacy, techniek)?

Te onderzoeken, per optie gemeten waar dat kan, anders uit de literatuur:
1. **Twee telefoons per patrouille** (sporen samenvoegen; liegende telefoon herkennen). Simuleren op de simulatiebank.
2. **Kalibratie bij de start**: 1 minuut stilstaan. De spreiding tegenover de gemelde nauwkeurigheid geeft een correctiefactor per telefoon. Simuleren met T4/T5.
3. **QR- of NFC-code op een checkpoint** of bij de start en finish: zeker afstrepen of starten, maar werk vooraf.
4. **Afstrepen op verblijf**: stilstaan bij een opdracht-checkpoint.
5. **Leiding op posten** met de eigen telefoon als referentie (differentiële correctie: gedeelde fout van telefoons in hetzelfde gebied).
6. **Een native app-schil** (TWA of Capacitor: betere locatie op de achtergrond, Fused Location). Alleen literatuur; dit verandert de stack en de dependencies.
7. **Ruwe GNSS-metingen** (alleen native, Android). Alleen literatuur.

**Definition of Done:**
- [x] Opties 1 en 2 gesimuleerd met de volle meetlatrun (prototype in `scripts/onderzoek/`); opties 3–7 beoordeeld met bronnen. — 5600 runs, `andere-bank.js`; 5 bronnen nagekeken, rest gemarkeerd
- [x] Per optie in een tabel: verwachte winst (gemist/vals), kosten, extra handelingen, privacy, past het in de huidige stack (ja/nee), bouwschatting. — tabel "Alle opties naast elkaar"
- [x] Rapport `docs/onderzoek/2026-12-..-andere-mogelijkheden.md` met een top 3 en de redenen. Commit en push. — `2026-12-06-andere-mogelijkheden.md`; push door de controller

### Taak 11: Eindrapport en keuzes voor het volgende plan
**Definition of Done:**
- [x] `docs/onderzoek/2026-12-..-eindrapport-nauwkeurigheid.md` (B1): — `docs/onderzoek/2026-12-07-eindrapport-nauwkeurigheid.md`: totaaltabel (45 varianten, ✔/✘ per criterium) + tabel per omgeving (elke variant, ontbrekende uit `vol.json` via `scripts/onderzoek/eindtabel.js`); H3, H4, H6, H7, H8; volgorde bouwen; `gpsAdaptief` houden achter de schakelaar
  - één tabel met alle varianten uit taak 6–10 volgens de meetlat (totaal en per omgeving);
  - antwoorden op H3, H4, H6, H7 en H8 in gewone taal;
  - een duidelijk advies: wat bouwen, wat niet, in welke volgorde;
  - wat er gebeurt met adaptief afstrepen (houden, vervangen, weghalen).
- [x] Een lijst keuzes voor de gebruiker, in de vorm van M1–M10, als begin van het volgende plan. — N1–N10 in het eindrapport (tabel Keuze | Voorstel | Alternatief + deelpunten N2, N9)
- [ ] Geen codewijziging aan de app in deze taak. Commit en push. Melding aan de gebruiker met de link. — geen wijziging in `server/`/`public/` ✔; commit ✔; push en melding door controller

### Taak 12: Uitrolklaar maken — adaptief afstrepen verborgen (H11, M9)
**Files:** `server/config.js` (`gpsAdaptiefToegestaan = process.env.HT_GPS_ADAPTIEF === '1'`), `server/services/hikeService.js` (instelling negeren als niet toegestaan), `server/services/tracking.js`, `public/js/beheer.js` (schakelaar verbergen), `server/routes/hikes.js` (`GET /api/hikes/:id` geeft `functies: { gpsAdaptief: boolean }` mee), test.

**Definition of Done:**
- [x] Tests: — `test/adaptiefVlag.test.js` 5/5 (RED 1/5 → GREEN 5/5); afstrepen én "van de route" (alertLoop) via de services
  - zonder `HT_GPS_ADAPTIEF=1` heeft `gpsAdaptief: true` in de instellingen geen effect op het afstrepen (zelfde hits als uit);
  - de schakelaar staat niet in beheer; — via de API: `functies.gpsAdaptief === false` zonder vlag; beheer.js verbergt dan de hele rij
  - opslaan van andere instellingen laat de bestaande waarde staan; — ook als een oude client `false` meestuurt
  - mét de vlag werkt alles zoals nu. — extra hit in het bestaande a = 25-scenario; simulatiebank `--snel` `aan`/`uit` identiek aan vóór de wijziging
- [x] `docker-compose.yml` zet de vlag **niet**. — alleen `env_file: .env`; `.env` en compose bevatten geen `HT_GPS_ADAPTIEF`
- [x] Browsercontrole op 375 px: schakelaar onzichtbaar zonder de vlag, zichtbaar met de vlag. — controller, lokaal :3001: zonder vlag rij `display:none`, `functies.gpsAdaptief=false`; met `HT_GPS_ADAPTIEF=1` rij zichtbaar (label 48 px hoog, past op 375 px), `functies=true`
- [x] `npm test` groen — `node --test --test-concurrency=4`: 679/679. DECISIONS: rij 2026-12-07 Taak 12. Commit.
- [x] Push (controller). — na review (Approved)

### Taak 13: Uitrol naar productie — alleen na toestemming
**Definition of Done:**
- [x] De gebruiker heeft in de chat toestemming gegeven voor deze uitrol.
- [x] Back-up van het productievolume (`docs/DEPLOY.md` §4), image herbouwen, `docker compose up -d`. — 2026-12-07: `hike-backup-20261207-voor-ronde4.tgz` (321 MB) + `docker cp`-kopie in de scratchpad; image van `a7b088e`
- [x] Aantallen vóór en na gelijk (controle op een `docker cp`-kopie). — hikes 4, teams 71, checkpoints 353, fixes 7832, hits 199, clock_events 26 (vóór = na)
- [x] De nauwkeurigheidskaart is ingehaald voor de bestaande afgeronde hikes. — log `Nauwkeurigheidskaart: 2 hike(s) verwerkt in 459 ms`; `nk_hike` 2
- [x] Adaptief afstrepen staat niet zichtbaar. `printenv HT_GPS_ADAPTIEF` leeg
- [x] Tailscale/Funnel niet gewijzigd; `osm.db` niet opnieuw geïmporteerd.
- [x] `docs/HANDOVER.md` en de "Stand" in `CLAUDE.md` bijgewerkt, met telefoontests (klokstart met slechte GPS, batterijbesparing Android/iPhone voor patrouille én leiding, kaartpagina).
