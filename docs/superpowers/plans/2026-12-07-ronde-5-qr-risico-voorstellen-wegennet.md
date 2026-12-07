# Ronde 5 — QR bij start en finish, risicocheckpoints, voorstellen na de hike en het wegennet

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Doel:** de keuzes uit het eindrapport van ronde 4 (N1–N10) en het gesprek van 2026-12-07 bouwen:
- ronde 4 uitrollen;
- QR-codes bij start en finish, met een eigen sectie in beheer en losse beveiligingen;
- risicocheckpoints tonen in beheer, met een ruimere straal bij hoog risico;
- voorstellen na de hike, die leiding met de hand goedkeurt;
- de wegennet-methode (HMM) eerst onderzoeken, en alleen bij een geslaagd beslismoment bouwen.

**Architectuur:** zelfde stack (Node ≥ 24 ESM, Express, Socket.IO, `node:sqlite`, vanilla JS + Leaflet, geen build-stap).
- Alle schemawijzigingen zijn additief (nieuwe tabellen en kolommen) via `server/db/index.js`.
- `osm.db` krijgt een extra tabel `vlak` (bos, heide, water, bebouwing, hoogbouw). In productie is daarvoor een nieuwe kaartimport nodig; daar is **toestemming voor gegeven** (keuze E), uit te voeren in de uitroltaak.
- Wat in ronde 4 een prototype in `scripts/onderzoek/` was (Kalman m1, risicoscore, HMM), wordt een **eigen module onder `server/`**. Het prototype blijft ongewijzigd als archief. Een gelijkheidstest bewaakt dat de module hetzelfde rekent.

**Spec:** `docs/superpowers/specs/2026-12-02-hike-tracker-design.md` + `docs/onderzoek/2026-12-07-eindrapport-nauwkeurigheid.md` (N1–N10) + eisen I1–I16 + keuzes P1–P16 hieronder.

**Status:** ✅ Goedgekeurd door de gebruiker op 2026-12-07. **Uitgevoerd 2026-12-07:** Task 1–8 en 10 af en gepusht, Task 11 vervallen, Task 12 (overdracht) af; Task 9 (uitrol fase 1 en 2) wacht op een go. Eindreview + fixgolf gedaan.
Uitvoering na goedkeuring: subagent-driven, in een nieuwe sessie (startprompt: `docs/superpowers/plans/2026-12-07-startprompt-ronde-5.md`).
Uitgangspunt: commit `a7b088e`, `npm test` 690/690, service worker lokaal `ht-shell-v53` (productie `ht-shell-v46`).

**Volgorde:**
1. **Fase 0:** Task 1, uitrol van ronde 4. Alleen na jouw go; de andere taken wachten daar niet op.
2. **Fase 1:**
   - Task 2–3: QR bij start en finish;
   - Task 4–5: landgebruik in de kaartdata en risicocheckpoints, plus opruimen van het rapport.
3. **Fase 2:**
   - Task 6–8: voorstellen na de hike (server, controle op de bank, scherm);
   - Task 9: uitrol van fase 1 en 2 met de kaartimport, alleen na jouw go.
4. **Fase 3:**
   - Task 10: onderzoek naar het wegennet, met een beslismoment;
   - Task 11: alleen als het beslismoment slaagt, wegennet-afstrepen bouwen;
   - Task 12: overdracht, en uitrol van fase 3 alleen na jouw go.
5. **Later, buiten dit plan:**
   - beslissen over `gpsAdaptief`;
   - testen op echte telefoons (zie "Buiten dit plan").

## Eisen (wensen van de gebruiker, 2026-12-07)
| # | Eis | Task |
|---|---|---|
| I1 | Ronde 4 uitrollen, alleen na een uitdrukkelijke go. Testen op echte telefoons hoort niet bij fase 0 en is geen voorwaarde. | 1 |
| I2 | QR-code bij start en finish, met een **eigen sectie in beheer**. Daarin kies je tussen **één code** (start = finish) en **twee codes**. | 2, 3 |
| I3 | Elke beveiliging heeft een eigen schakelaar: **minimale looptijd**, **GPS-controle bij de scan** (± 50 m, melding aan leiding, geen blokkade), **wisselende finish-code** op de telefoon van leiding (elke 30 s), en **leiding scant de patrouille**. **Geen routecontrole.** Standaard aan: minimale looptijd en GPS-controle. | 2, 3 |
| I4 | Bij één code toont beheer een waarschuwing: twee keer scannen kan start en finish samen geven, en een foto van de code kan misbruikt worden. | 3 |
| I5 | De finish-scan stopt de klok. GPS blijft als controle. | 2 |
| I6 | Risicocheckpoints zijn in beheer te zien, met de **reden** ("onder bomen", "tussen hoge gebouwen"). **Geen tip** "zet hier een post". | 5 |
| I7 | Bij hoog risico is de afstreepstraal 10 m ruimer. Dit is een instelling per hike, **standaard aan**. | 5 |
| I8 | Een nieuwe kaartimport met bos, heide en gebouwen. **Toestemming gegeven.** | 4, 9 |
| I9 | Afstrepen op verblijf, twee telefoons per patrouille en kalibratie bij de start vallen weg uit het rapport en de keuzelijst. De prototypes blijven als archief. | 5 |
| I10 | Voorstellen na de hike (Kalman, `c+ m1`): de server rekent ze uit na "hike afronden" en voegt alleen toe. | 6 |
| I11 | Een scherm "Voorstellen" met akkoord of weigeren per voorstel en een kaartje. De wedstrijduitslag toont "wacht op controle". Leiding keurt altijd met de hand goed. | 8 |
| I12 | De voorstellen worden gecontroleerd op de bank, ook samen met de risicostraal, plus een replay van echte hikes. | 7 |
| I13 | De meetlat heeft dezelfde vier criteria, plus "geen fout voorstel" en "afgekeurd terwijl gelopen". De rekentijd achteraf mag ± 60 s per hike zijn. | Meetlat, 7, 10 |
| I14 | Wegennet: eerst onderzoek, met deze onderdelen: GPX-proef, gevoeligheid op de volle set, gat-regel, terugval bij pad 6, de combinatie met voorstellen en risicostraal, en HMM als voorstelmethode. Daarna een beslismoment. | 10 |
| I15 | Slaagt het beslismoment, dan het wegennet bouwen als aanvulling op live afstrepen: standaard uit, aan te zetten per hike, alleen toevoegen, binnen 60 s definitief. | 11 |
| I16 | Elk checkpoint dat een algoritme heeft toegevoegd, krijgt een **zichtbaar teken**: "via wegennet" of "na controle". Zo ziet leiding dat de software het heeft aangepast. | 8, 11 |

## Wat we al weten (ronde 4, eindrapport en analyses van 2026-12-07)
- **Cijfers op de volle bank** (5400 wandelingen):

  | Variant | Gemist | Vals per 100 | Haalt de meetlat? |
  |---|---|---|---|
  | `uit` (referentie, productie) | 4,53 % | 0,22 | — |
  | `c+ m1`: live zoals nu + voorstellen na de hike | 1,18 % | 0,22 | ✔ (1,6 s per hike) |
  | `uit ∪ hmm+gang+offroad live60` | 0,51 % | 0,36 | ✔ (vals op het randje) |
  | alle drie samen (niet vooraf vastgelegd) | 0,41 % | 0,36 | — |
  | risicostraal +10 m bij hoog risico | gemist −20 % | gelijk | — |
- **Overslaanregel:**
  - Ongeveer 80 % van de gemiste checkpoints wordt opgevangen door "3 op rij gehaald → overgeslagen, goedgekeurd".
  - Wat echt pijn doet, is **"afgekeurd terwijl gelopen"**: nu bij 3,96 % van de wandelingen minstens één keer.
  - Met `c+ m1` is dat 1,81 %, met `uit ∪ m2 live60` 0,48 %.
- **Prototypes** (blijven ongewijzigd):
  - `scripts/onderzoek/achteraf.js`: `achteraf({ cps, fixes, G, overrides, methode })`, met de parameters `ACHTERAF`;
  - `scripts/onderzoek/risicoscore.js`: `kenmerken`, `score`, `DREMPELS`;
  - `scripts/onderzoek/hmm-afstrepen.js`: `hmmAfstrepen`, `HMM`, `HMM_VARIANTEN`;
  - landgebruik uit OSM-tags: `soortVan` in `scripts/simulatie/maak-fixtures.js`.
- **Kaartdata:** de import (`server/services/osmLocal.js` → `importPbf`, worker `osmImportWorker.js`) schrijft nu alleen wegen en privéterrein (`wayKind`). Productie: `osm.db` ± 770 MB, piek 3–4 GB schijf tijdens de import (`docs/DEPLOY.md`).
- **QR en inloggen:**
  - De camera-app opent een gescande link in de browser, niet in de geïnstalleerde app.
  - Op een iPhone heeft de geïnstalleerde app (`display: standalone`) andere opslag dan Safari, dus de patrouille kan daar uitgelogd zijn.
  - Een scanner in de app zelf kan niet: er is geen QR-lees-dependency, en `BarcodeDetector` bestaat niet op iOS. Zie P3.
- **Klok:**
  - De GPS-start schrijft `clock_events` met `by: 'auto'` (`server/services/tracking.js` ± r. 245); leiding schrijft met de eigen naam.
  - De overgangen staan in `server/logic/clock.js` (`canApply`, `clockState`).
  - Correcties staan in de tabel `corrections`.
- **Afgeronde hikes zijn alleen-lezen** (`ARCHIVED_MSG`). Voorstellen beoordelen is daarop de enige uitzondering (P10).

## Keuzes (✅ door de gebruiker akkoord gegeven op 2026-12-07, als K1–K10 en A–E; hier uitgewerkt)
| # | Keuze | Besluit | Alternatief (niet gekozen) |
|---|---|---|---|
| P1 | QR in een hike | Een sectie "QR bij start en finish" in beheer, **standaard uit** per hike. Zonder QR werkt alles zoals nu. | QR altijd aan |
| P2 | Eén of twee codes | Een keuze in de sectie; standaard **twee codes** (K2). | Alleen twee codes |
| P3 | Hoe een scan binnenkomt | Zie de deelpunten onder de tabel. | Scanner in de app (kan niet op iOS zonder nieuwe dependency) |
| P4 | Beveiligingen | Vier schakelaars, zie de deelpunten. **Geen routecontrole.** | — |
| P5 | Start-scan en GPS-start | Zie de deelpunten. | Scan alleen als bewijs, GPS blijft de klok starten |
| P6 | Finish-scan | De scan stopt de klok (K4). GPS-afstand tot de finish wordt alleen gecontroleerd en gemeld. | De scan alleen als bewijs |
| P7 | Bron voor bos, heide en gebouwen | Extra tabel `vlak` in `osm.db`, gevuld door dezelfde import. De indeling komt uit `soortVan` in `maak-fixtures.js`, zodat app en bank hetzelfde indelen. | Overpass bij elke route (vervallen: privacy en netwerk) |
| P8 | Risicoklasse en straal | Zie de deelpunten. | Ook "midden" een ruimere straal |
| P9 | Voorstellen: methode en moment | `c+ m1` met de parameters van ronde 4, ongewijzigd. Rekenen na "hike afronden", op de achtergrond. Alleen toevoegen. | `m4` of HMM als methode (te traag, of niet getoetst) |
| P10 | Voorstellen beoordelen | Zie de deelpunten. | Zeker-genoeg vanzelf overnemen (afgewezen, K5) |
| P11 | Oude afgeronde hikes | Krijgen **geen** voorstellen. De migratie markeert ze als "overgeslagen", zodat oude uitslagen niet ineens "wacht op controle" tonen. | Alsnog uitrekenen voor alle oude hikes |
| P12 | Teken bij algoritme-afstrepen | Eén klein, rustig label naast het checkpoint in de leidingschermen: **"na controle"** (`bron = 'voorstel'`) of **"via wegennet"** (`bron = 'wegennet'`). Ook in de log. Patrouilles zien het niet. | Ook voor patrouilles; of geen teken |
| P13 | Meetlat ronde 5 | Zie "Meetlat" (K6, K10, B). | Alleen per omgeving |
| P14 | Beslismoment wegennet | Objectief en vooraf vastgelegd (Task 10, Stap 1). Slaagt het, dan bouwt de ontwikkelsessie Task 11 zonder op jou te wachten. Faalt het, dan vervalt Task 11; het rapport legt uit waarom. | Altijd eerst aan jou vragen |
| P15 | `gpsAdaptief` | Blijft achter `HT_GPS_ADAPTIEF=1`, standaard uit (K8, N3). Geen taak in dit plan. | — |
| P16 | Prototypes van geschrapte onderzoeken | Blijven in `scripts/onderzoek/` als archief, met een notitie in het rapport (K9). | Weghalen |

**P3 – Hoe een scan binnenkomt:**
- Elke code is een link: `https://<host>/scan?h=<hikeId>&s=<soort>&k=<sleutel>`. Optioneel staan er ook `&t=<tijdvak>` of `&team=<id>` in.
  - `soort` is een van `start`, `finish`, `startfinish` (bij één code), `wissel` of `team`.
- `k` is de HMAC-SHA256 van een **geheime sleutel per hike** (`hikes.qr_sleutel`) over `"<hikeId>:<soort>[:<t of team>]"`, base64url, de eerste 16 tekens.
  - Zonder de sleutel kun je geen geldige code maken of raden.
  - "Nieuwe codes maken" in beheer vervangt de sleutel. Oude afdrukken werken daarna niet meer.
- De link opent de pagina `public/scan.html`:
  - Is de patrouille in die browser ingelogd (cookie of `ht_token`), dan meldt de pagina de scan meteen.
  - Is dat niet zo, dan vraagt de pagina eerst de patrouillecode, zoals de inlogpagina doet, en meldt daarna de scan.
  - Daarna verschijnt een grote uitkomst ("Gestart om 10:02") met een knop "Naar de patrouille-app".
- Leiding opent een `team`-code met de eigen leidinglogin. De pagina vraagt dan "Patrouille X finishen?".

**P4 – Beveiligingen** (elk een schakelaar in de sectie):
1. **Minimale looptijd** (standaard **aan**):
   - Een finish-scan telt pas als de klok minstens `minuten` gelopen heeft.
   - Beheer vult als voorstel 60 % in van de verwachte looptijd: routelengte bij 4 km/u, naar boven afgerond op 5 min. Leiding kan dat aanpassen (5–600 min).
   - Een te vroege scan wordt **geweigerd**, met de tekst "De finish telt pas na … min." Leiding krijgt een melding "finish-scan te vroeg".
   - Dit is de bescherming tegen twee keer scannen bij één code.
2. **GPS-controle bij de scan** (standaard **aan**):
   - De scanpagina vraagt één locatie op, met een time-out van 10 s.
   - Lukt dat niet, dan gebruikt de server de laatste fix van de patrouille van ≤ 2 min oud.
   - Ligt die locatie zeker verder dan 50 m van de start of finish (`afstand − accuracy > 50`), dan krijgt leiding een melding "scan op afstand (± X m)". De scan telt wel (**geen blokkade**).
   - Is er geen locatie, dan wordt dat genoteerd, zonder melding.
3. **Wisselende finish-code** (standaard uit):
   - Leiding toont op de eigen telefoon een finish-code die elke 30 s verandert (`t = floor(nu / 30 000)`).
   - De server accepteert `t` en `t − 1`.
   - Staat deze schakelaar aan, dan finisht de afgedrukte code niet meer. Het QR-blad drukt dan alleen de startcode af.
4. **Leiding scant de patrouille** (standaard uit):
   - De patrouille-app toont "Mijn finish-code". Dat is de `team`-link, alleen geldig voor leiding.
   - Ook hier finisht de afgedrukte code niet meer.
   - Staan 3 en 4 allebei aan, dan finisht een patrouille via de wisselende code of via de scan door leiding.

**P5 – Start-scan en GPS-start:**
- Wat het eerst komt, start de klok. De GPS-start blijft dus als terugval voor een vergeten scan.
- **De scan wint** van een GPS-start als alle drie gelden:
  - de klok is gestart door `auto`;
  - dat was ≤ 15 min geleden;
  - er is sindsdien geen checkpoint gehaald.

  De starttijd wordt dan de scantijd. Dat gebeurt via een correctie (`corrections`, reden "QR-start vervangt GPS-start"), zichtbaar voor leiding. Zo telt een valse GPS-start bij slechte ontvangst niet mee.
- Leiding ziet bij elke patrouille hoe de klok startte en stopte: "QR-scan", "GPS" of "leiding (naam)".

**P8 – Risicoklasse en straal:**
- De klasse komt uit `score()` van het prototype, met dezelfde `DREMPELS`, en **alleen uit de kaartkenmerken**: bos binnen 25 m, bebouwing binnen 50 m, hoogbouw binnen 50 m. Zo is ook getoetst op de bank.
- De eigen nauwkeurigheidskaart ("gemeten", band ≥ 3) verschijnt alleen als **extra reden** ("eigen metingen: slecht"). Hij verandert de klasse en de straal niet, omdat dat niet getoetst is.
- In beheer:
  - "hoog" en "midden" zijn te zien, met de reden in gewone taal ("onder bomen", "bosrand", "tussen hoge gebouwen", "bebouwing");
  - "laag" toont niets;
  - "onbekend" (geen kaartdata met `vlak`) toont één regel: "Risico onbekend: werk de kaartdata bij".
- Instelling `risicoStraal` (standaard aan): **+10 m** bovenop `radiusM`/`hitRadiusM`, alleen bij klasse "hoog".
- De klasse wordt bepaald bij het berekenen, toevoegen en verplaatsen van checkpoints, en bij "activeren" als die nog ontbreekt. Afgeronde hikes worden niet aangeraakt.

**P10 – Voorstellen beoordelen:**
- Per voorstel: akkoord of weigeren. Een besluit kan worden teruggedraaid. Akkoord → weigeren haalt de toegevoegde hit weer weg; alleen hits met `bron = 'voorstel'`.
- Eén knop **"Alles met kans ≥ 90 % overnemen"** (cK+, N1). Ook dat is handwerk: één tik plus bevestiging, met het aantal in de vraag.
- Akkoord voegt een hit toe op het moment van passeren (`bron = 'voorstel'`). De stand wordt opnieuw berekend uit de hits op volgorde van tijd. Handmatige keuzes van leiding (`overrides`) winnen altijd: daar komt geen voorstel voor.
- Dit mag ook bij een afgeronde hike. Het is de enige uitzondering op `ARCHIVED_MSG`, en elke beslissing komt in de log.

## Meetlat (P13) — geldt voor Task 7 en Task 10
- **Referentie:** het productiegedrag: `gpsAdaptief` uit, klokstart-fix, live afstrepen (`uit`).
- **Bank:** de volle set: 7 omgevingen × 5 telefoonklassen × 8 looppaden × 20 seeds = 5400 wandelingen.
  - Elke variant krijgt exact dezelfde fixes.
  - De grondwaarheid hangt alleen af van het ware looppad.
  - Een deelset mag voor verkennen, maar de conclusie komt uit de volle set.
- **"Beter" betekent alle zes:**
  1. **gemist** ≥ 25 % lager (relatief) dan de referentie;
  2. **vals afgestreept** niet hoger dan de referentie, binnen het 95 %-interval over de seeds (vermelden);
  3. **eerlijk:** telefoonklasse T1/T2 hoogstens 0,5 procentpunt slechter op gemist én vals;
  4. **rekentijd:** live ≤ 5 ms per fix; achteraf ≤ **60 s** per hike van 4 uur met 150 patrouilles (K6; geschat uit metingen);
  5. **geen fout voorstel:** **0** voorstellen bij checkpoints die echt níet gepasseerd zijn (grondwaarheid `n`), op de volle set. De bovengrens volgens de regel van drie wordt vermeld;
  6. **afgekeurd terwijl gelopen:** het aandeel wandelingen met ≥ 1 gelopen checkpoint met eindstatus `rejected` (berekend met `computeProgress`) is niet hoger dan de referentie (3,96 %), binnen het 95 %-interval.
- Per variant ook: de uitkomst van gelopen checkpoints (gehaald / overgeslagen-goedgekeurd / overgeslagen-open / afgekeurd / open), totaal en per omgeving.
- **Echte hikes:** replay van hike 1 en 2 op een **kopie** van de productiedatabase, alleen als controle, met alleen opgetelde aantallen.
- **Rapporten:** `docs/onderzoek/2026-12-..-<onderwerp>.md`, B1-Nederlands, decimale komma. Per vraag: antwoord, cijfers, bronnen, beperkingen en advies.

## Global Constraints
- UI-teksten in eenvoudig Nederlands (B1), mobiel-eerst: controle op 375 px, tikdoelen ≥ 48 px.
- Design-systembestanden (`public/css/bospad.css`, `public/fonts/`, `icons.js`, `bos.js`) alleen via `node docs/design-system/tools/export-app.mjs`. Nieuwe tokens of iconen komen in `docs/design-system/`.
- Nieuw of gewijzigd bestand in de offline-shell van `public/sw.js` → cacheversie verhogen (nu `ht-shell-v53`).
- TDD voor alle logica onder `server/` (`node --test`); `npm test` blijft volledig groen.
- Schema alleen additief, via een migratiestap in `server/db/index.js`. Een oude database start zonder fouten (migratietest).
- Alleen de bestaande dependencies (express, socket.io, leaflet, fast-xml-parser, qrcode; dev: socket.io-client).
- Validatie zelf: `npm test`, `PORT=3001 node server/index.js`, `scripts/simulate.js`, ingebouwde browser op 375 px; niet in Docker.
- Productiedata alleen op een `docker cp`-kopie in de scratchpad. Nooit naar de productiedatabase schrijven, behalve via de app zelf na een uitrol.
- Nooit echte GPS-data, teamnamen, telefoonnummers of screenshots met echte data in git of in rapporten; alleen opgetelde aantallen.
- De map `references/` is niet van ons: nooit committen, nooit `git add -A`.
- Tailscale/Funnel niet wijzigen.
- **Uitrol** (Task 1, 9, 12) alleen na een uitdrukkelijke go van de gebruiker in de chat. De **kaartimport** in productie (Task 9) heeft toestemming, maar alleen als onderdeel van die uitrol.
- `gpsAdaptief` blijft verborgen en uit in productie (`HT_GPS_ADAPTIEF` nooit gezet).
- Prototypes in `scripts/onderzoek/` niet wijzigen (archief). Nieuwe meetscripts mogen ernaast.
- Eén commit per taak, push naar `origin main`; DoD-punten afvinken met bewijs; beslissingen in `docs/DECISIONS.md`.
- Subagents: implementers `model: "opus"`, `effort: "low"`; reviewers `model: "opus"`, `effort: "high"`.
- Rekenlimiet op deze pc: `--test-concurrency=4`, bankruns `--werkers 4`, en `NODE_OPTIONS` met de 3/4-limiet als die in de sessie gevraagd wordt.

## Review Focus
- **QR, oude of vervalste code:**
  - een code met een verkeerde `k`, van een andere hike, of van vóór "Nieuwe codes maken" → 403, en de klok verandert niet;
  - een `wissel`-code ouder dan 60 s → geweigerd;
  - een `team`-code gescand door een patrouille → 403 "Alleen leiding kan deze code scannen".
- **QR, één code en dubbel scannen:**
  - twee scans vlak na elkaar met minimale looptijd aan → start, dan "te vroeg"; de klok loopt door;
  - met minimale looptijd uit → start en finish, en beheer had gewaarschuwd;
  - een finish-scan bij een klok die niet loopt → duidelijke tekst, geen fout.
- **QR, uitgelogd in de browser** (iPhone): de scanpagina vraagt de patrouillecode en meldt daarna dezelfde scan. Er gaat geen scan verloren en er wordt er geen dubbel gemeld.
- **Risicoschaal zonder kaartdata:** een `osm.db` zonder tabel `vlak` (huidige productie vóór de import) of zonder `osm.db` → klasse `null`, geen fout, geen extra straal, en beheer toont "Risico onbekend".
- **Voorstellen en bestaande uitslagen:**
  - oude afgeronde hikes krijgen geen "wacht op controle";
  - opnieuw opstarten tijdens het rekenen rekent de hike af zonder dubbele voorstellen;
  - een voorstel voor een checkpoint met een handmatige keuze bestaat nooit;
  - akkoord → weigeren laat live hits altijd staan.

---

### Task 1: Uitrol ronde 4 naar productie — alleen na go (fase 0, I1)
**Files:**
- Modify: `docs/superpowers/plans/2026-12-06-ronde-4-gps-nauwkeurigheid.md` (Taak 13 afvinken), `docs/DEPLOY.md` (alleen als er iets anders liep), `docs/HANDOVER.md`, `CLAUDE.md` (Stand)

**Interfaces:**
- Geen code. Dit is de uitvoering van **Taak 13 van het ronde-4-plan**, met de DoD van die taak.

- [x] **Stap 1:** wacht op een uitdrukkelijke go in de chat. De andere taken wachten hier niet op. Zonder go blijft deze taak open, en de overdracht (Task 12) zegt dat.
- [x] **Stap 2:** bouw het image van **commit `a7b088e`**, niet van een latere `main`, via `git worktree add <scratchpad>/r4 a7b088e`. Zo komt er geen half gebouwd werk van ronde 5 mee.
- [x] **Stap 3:** maak een back-up van de productiedatabase (`docker cp` naar de scratchpad). Volg daarna de stappen van Taak 13 en `docs/DEPLOY.md`. Controleer met `printenv` dat `HT_GPS_ADAPTIEF` niet gezet is.
- [x] **Stap 4:** controle na de uitrol: `/api/health` geeft `ok`, `/sw.js` bevat `ht-shell-v53`, de pagina Nauwkeurigheidskaart laadt, en de telefooncheck verschijnt bij "Start tracking". Doe dit via de Funnel-URL in de ingebouwde browser, zonder in te loggen als patrouille van een echte hike. *(2026-12-07: health ok lokaal en via Funnel, `ht-shell-v53`, `/nauwkeurigheid.html` laadt; de telefooncheck is gecontroleerd in de geserveerde `patrol.js`, niet door in te loggen — in productie vul ik geen codes in.)*

**Definition of Done:**
- [x] Go van de gebruiker geciteerd in de ledger.
- [x] Productie draait `a7b088e` (`ht-shell-v53`), de back-up staat in de scratchpad, en `HT_GPS_ADAPTIEF` is niet gezet.
- [x] Taak 13 is in het ronde-4-plan afgevinkt met bewijs. HANDOVER en CLAUDE.md noemen de nieuwe productieversie. Commit `docs: uitrol ronde 4` en push. *(back-up `scratchpad/backups/hike-backup-20261207-voor-ronde4.tgz`; aantallen vóór = na)*

### Task 2: QR bij start en finish — server (I2, I3, I5, P1–P6)
**Files:**
- Create:
  - `server/logic/qr.js` (pure functies);
  - `server/services/scanService.js`;
  - `server/routes/scan.js`.
- Modify:
  - `server/db/index.js`: migratie;
  - `server/db/repo.js`: scans, sleutel, standaardinstelling;
  - `server/services/hikeService.js`: `SETTING_RULES` + `validateQr`, sleutel bij aanzetten;
  - `server/services/timingService.js`: `startDoorScan`, `stopDoorScan`;
  - `server/routes/hikes.js`: QR-SVG's, nieuwe codes, wisselcode;
  - `server/app.js`: route `/api/scan`.
- Test: `test/qr.test.js`, `test/scan.api.test.js`

**Interfaces:**
- Produces, in `server/logic/qr.js`:
  - `QR_DEFAULT = { aan: false, codes: 'twee', minLooptijd: { aan: true, minuten: null }, gpsControle: { aan: true }, wisselCode: { aan: false }, leidingScant: { aan: false } }`;
  - `SOORTEN_SCAN = ['start', 'finish', 'startfinish', 'wissel', 'team']`; `WISSEL_MS = 30_000`; `GPS_GRENS_M = 50`; `SCAN_WINT_MS = 15 * 60_000`; `LAATSTE_FIX_MS = 120_000`;
  - `qrSleutel(sleutel, deel) → string`: HMAC-SHA256 base64url, eerste 16 tekens;
  - `scanUrl(origin, { hikeId, soort, sleutel, t?, teamId? }) → string`;
  - `controleerCode({ sleutel, hikeId, soort, k, t?, teamId?, nu }) → boolean`, met `safeEqual`; `wissel` accepteert `t` en `t − 1` van `floor(nu / WISSEL_MS)`;
  - `voorstelMinuten(routeLengthM) → number`: 60 % van de looptijd bij 4 km/u, naar boven afgerond op 5 min, minimaal 5. Staat `minuten` op `null`, dan rekent de server met dit voorstel;
  - `beslisScan({ qr, soort, klok, startBy, startAt, hitsSindsStart, nu, afstandM, accuracyM }) → { actie: 'start'|'vervang_start'|'stop'|'geen', resultaat, melding: null|'afstand'|'te_vroeg' }`;
  - `resultaat` is een van `gestart`, `gefinisht`, `al_gestart`, `te_vroeg`, `niet_gestart`, `al_gefinisht`, `finish_via_leiding`.
- Tabel (additief): `scans(id INTEGER PRIMARY KEY, hike_id INTEGER NOT NULL REFERENCES hikes(id) ON DELETE CASCADE, team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE, soort TEXT NOT NULL, resultaat TEXT NOT NULL, door TEXT, lat REAL, lon REAL, accuracy REAL, afstand_m REAL, melding TEXT, gezien_op INTEGER, gezien_door TEXT, at INTEGER NOT NULL)`. Kolom `hikes.qr_sleutel TEXT`.
- Instelling `qr` in `settings_json`. Standaard `QR_DEFAULT`, via `DEFAULT_SETTINGS`; ontbreekt hij bij een oude hike, dan is QR uit.
- API:
  - `POST /api/scan` (patrouille of leiding) `{ h, s, k, t?, team?, lat?, lon?, accuracy? }` → `{ resultaat, tekst, at, klok }`. Alleen een actieve hike; `requireActiveTeam`.
  - `GET /api/hikes/:id/qr/:soort.svg` (leiding; `start|finish|startfinish`).
  - `POST /api/hikes/:id/qr/nieuw` (leiding): nieuwe sleutel.
  - `GET /api/hikes/:id/qr/wissel` (leiding) → `{ svg, geldigTot }`.
  - `GET /api/scan/mijn-code.svg` (patrouille, alleen met `leidingScant` aan en een lopende klok).
  - `GET /api/hikes/:id/scans` (leiding).
  - `POST /api/scans/:id/gezien` (leiding).
- Realtime: `scan` naar de leidingkamer van de hike, `{ teamId, resultaat, melding, at }`.
- Klok:
  - een start door een scan schrijft `clock_events` met `by: 'qr'`;
  - een scan door leiding schrijft `by: <naam>`, met `door = 'leiding:<naam>'` in `scans`;
  - "vervang_start" schrijft een correctie met de reden "QR-start vervangt GPS-start".

- [x] **Stap 1: Schrijf de falende tests** in `test/qr.test.js`:
  - `qrSleutel` is stabiel en verschilt per hike, soort en sleutel;
  - `controleerCode` weigert een andere hike, een andere soort, een oude sleutel, en `wissel` met `t − 2`; het accepteert `t − 1`;
  - `voorstelMinuten(4000)` → 40 (4 km bij 4 km/u = 60 min × 0,6 = 36 → naar boven 40). `voorstelMinuten(0)` → 5;
  - `beslisScan`:
    - `startfinish` bij `not_started` → start;
    - `startfinish` na 3 min met minimale looptijd 40 → `te_vroeg` + melding;
    - met minimale looptijd uit → stop;
    - `finish` met `wisselCode` aan → `finish_via_leiding`;
    - een GPS-start (`auto`) 10 min oud zonder hits → `vervang_start`; 20 min oud of met een hit → `al_gestart`;
    - afstand 80 m met accuracy 20 → melding `afstand`; 80 m met accuracy 40 → geen melding; geen locatie → geen melding.
- [x] **Stap 2: Draai de tests** met `node --test test/qr.test.js` → FAIL ("Cannot find module").
- [x] **Stap 3: Bouw `server/logic/qr.js`** volgens de interfaces hierboven.
- [x] **Stap 4: Schrijf de API-tests** in `test/scan.api.test.js`, met de opzet van de bestaande api-tests:
  - een patrouillescan van `start` start de klok, met `by 'qr'` en een rij in `scans`;
  - een scan met een verkeerde `k` → 403, en de klok verandert niet;
  - na `POST /qr/nieuw` → de oude code geeft 403;
  - een `team`-code gescand door een patrouille → 403; door leiding → stop;
  - een scan op een concept-hike → 409 "De hike is nog niet begonnen"; op een afgeronde hike → 409 `ARCHIVED_MSG`;
  - een uitgeschakelde patrouille → 403 (`DISABLED_MSG`);
  - een scan zonder login → 401;
  - een melding `afstand` gaat via realtime `scan` naar leiding en staat in `GET /scans`; `gezien` zet `gezien_op`;
  - de SVG-routes vragen een leidinglogin (401/403);
  - `wissel` geeft 409 als `wisselCode` uit staat;
  - `validateQr`: onbekende sleutels, `codes` niet in `een|twee`, of `minuten` buiten 5–600 → 400 met een Nederlandse tekst;
  - een migratietest: een database zonder `scans` en zonder `qr_sleutel` start zonder fouten.
- [x] **Stap 5: Bouw** de migratie, de repo, de service, de routes en de timing-koppeling, tot de tests groen zijn. Draai daarna `npm test`: alles groen.
- [x] **Stap 6:** DECISIONS: P3–P6 als uitgevoerd, met de sleutel per hike, de 30 s-vakken en de 15 min "scan wint". Commit `feat(qr): scan bij start en finish — server` en push.

**Definition of Done:**
- [x] `test/qr.test.js` en `test/scan.api.test.js` groen; `npm test` volledig groen; de migratie is additief (migratietest). *(qr 8/8, scan.api 12/12, npm test 710/710)*
- [x] De klok start of stopt alleen via `canApply`, en een geweigerde scan verandert niets aan `clock_events`.
- [x] Er is geen routecontrole in de code of de instellingen.
- [x] DECISIONS bijgewerkt; DoD afgevinkt; commit gepusht. *(push door de controller na review)*

### Task 3: QR bij start en finish — beheer, QR-blad, scanpagina en leiding (I2–I4, P1–P5)
**Files:**
- Create: `public/scan.html`, `public/js/scan.js`
- Modify:
  - `public/js/beheer.js` (+ `public/beheer.html`): sectie "QR bij start en finish";
  - `public/js/qr-blad.js` (+ `public/qr-blad.html`): start- en finish-codes afdrukken;
  - `public/js/leiding/panel.js`: hoe de klok startte, scanmeldingen;
  - `public/js/leiding/main.js`: menu-item "Finish-code tonen";
  - `public/js/patrol.js`: "Mijn finish-code";
  - `public/sw.js`: cacheversie;
  - `server/app.js`: route `/scan`.
- Test: `test/scan.page.test.js` (pure helpers uit `public/js/scan.js`, zoals de andere paginatests)

**Interfaces:**
- Consumes: de API, de realtime `scan` en `QR_DEFAULT` uit Task 2.
- Teksten (vast):
  - **Waarschuwing bij één code:** "Let op: met één code kan een patrouille door twee keer te scannen tegelijk starten en finishen. Zet 'minimale looptijd' aan. Een foto van de code kan ook later gebruikt worden; 'GPS-controle bij de scan' helpt daartegen."
  - **Bij "Nieuwe codes maken":** "Oude afgedrukte codes werken daarna niet meer."
  - **Klokbron bij leiding:** "Gestart: 10:02 (QR-scan)" / "(GPS)" / "(leiding: Naam)", en hetzelfde voor "Gestopt".

- [x] **Stap 1: Schrijf de falende tests** in `test/scan.page.test.js` voor de pure helpers in `public/js/scan.js`: *(RED: ERR_MODULE_NOT_FOUND public/js/scan.js)*
  - `leesScanUrl(search) → { h, s, k, t, team } | null`: een ontbrekende of ongeldige `s` → null;
  - `uitkomstTekst(resultaat, { at, totaalMs, minuten })` → een vaste tekst per resultaat, bijvoorbeeld "Gestart om 10:02", "Gefinisht om 12:47. Jullie tijd: 2:45" of "De finish telt pas na 40 min.".

  Draai de tests → FAIL.
- [x] **Stap 2: Scanpagina:** *(scan.html + scan.js; 401 → patrouillecode → één nieuwe poging; leidingvraag; GREEN 8/8)*
  - de pagina leest de link en vraagt één locatie op (alleen als `gpsControle` aan staat; de server zegt dat in de 401- of 200-reactie);
  - daarna `POST /api/scan`;
  - bij een 401: het formulier "Patrouillecode", `POST /api/auth/team`, en dan precies één keer opnieuw;
  - bij leiding met een `team`-code: de vraag "Patrouille X finishen?" en dan de scan;
  - grote uitkomst, knop "Naar de patrouille-app" (`/patrol.html`).

  Draai de tests → groen.
- [x] **Stap 3: Beheer**, sectie "QR bij start en finish" (alleen leiding, in concept en actief; alleen-lezen bij afgerond): *(eigen formulier in beheer, alleen-lezen bij afgerond, geen routecontrole)*
  - schakelaar QR aan of uit;
  - keuze één of twee codes, met de waarschuwing bij één code;
  - vier beveiligingsschakelaars; bij minimale looptijd een getalveld met het voorstel `voorstelMinuten`;
  - **geen** routecontrole;
  - knoppen "Codes afdrukken" (naar het QR-blad) en "Nieuwe codes maken" (met bevestiging).
- [x] **Stap 4: QR-blad:** *(`qr-blad.html?hike=…&soort=startfinish`)*
  - een A4-pagina met de startcode en de finishcode (of één code "Start en finish"), groot, met uitleg in één zin;
  - bij `wisselCode` of `leidingScant` alleen de startcode, met de regel "Finishen gaat via de leiding".
- [x] **Stap 5: Leiding:** *(menu, klokbron via `clockState.startedBy/stoppedBy`, scanmeldingen met Gezien)*
  - menu "Finish-code tonen": volledig scherm, ververst elke 30 s, met `geldigTot` als aftelling;
  - in de patrouille-details de klokbron;
  - scanmeldingen ("scan op afstand (± 80 m)", "finish-scan te vroeg") in de bestaande meldingenlijst, met "gezien".
- [x] **Stap 6: Patrouille:** bij `leidingScant` en een lopende klok de knop "Mijn finish-code". Die toont de QR groot, met de tekst "Laat deze code scannen door de leiding bij de finish." *(`/api/patrol/status` → `mijnFinishCode`)*
- [x] **Stap 7: Controle in de ingebouwde browser** op 375 px (`PORT=3001`, testhike): *(alle scenario's doorlopen, zie VALIDATION; sw v55)*
  - beheer: aanzetten, één code met waarschuwing, afdrukken;
  - scannen: link openen als patrouille, en uitgelogd (code invullen);
  - start, te vroeg, finish;
  - wisselcode met verlopen tijdvak;
  - `team`-code door leiding;
  - meldingen bij leiding.

  Tikdoelen ≥ 48 px. Verhoog `sw.js` en voeg `scan.html` en `scan.js` toe aan de shell als dat past.
- [x] **Stap 8:** VALIDATION (de doorlopen scenario's). Commit `feat(qr): beheer, QR-blad, scanpagina en leiding` en push. *(VALIDATION bijgewerkt; push door de controller na review)*

**Definition of Done:**
- [x] `test/scan.page.test.js` groen; `npm test` volledig groen. *(8/8; npm test 720/720)*
- [x] Alle scenario's uit Stap 7 doorlopen en in VALIDATION genoteerd, zonder echte data. *(VALIDATION "Ronde 5 — Task 3")*
- [x] De waarschuwing bij één code staat er letterlijk; routecontrole komt nergens voor. *(test in scan.page.test.js)*
- [x] `sw.js` verhoogd; DoD afgevinkt; commit gepusht. *(sw v55, DoD afgevinkt; push door de controller na review)*

### Task 4: Landgebruik in de kaartdata (I8, P7)
**Files:**
- Create: `server/geo/landgebruik.js` (`soortVan`, overgenomen uit `scripts/simulatie/maak-fixtures.js`)
- Modify:
  - `server/services/osmLocal.js`: `importPbf` schrijft ook de tabel `vlak`; `openOsmDb` meldt of `vlak` bestaat;
  - `server/services/osmImportWorker.js` (indien nodig);
  - `scripts/simulatie/maak-fixtures.js`: importeert `soortVan` uit `server/geo/landgebruik.js`, zodat er één bron is;
  - `docs/DEPLOY.md`: grootte, duur en schijfruimte van de nieuwe import.
- Test: `test/landgebruik.test.js`, uitbreiding van `test/osmLocal.test.js` (of de bestaande import-test)

**Interfaces:**
- Produces:
  - `soortVan(tags) → 'bos'|'heide'|'weiland'|'water'|'bebouwing'|'hoogbouw'|null`, exact zoals in ronde 4;
  - in `osm.db`: `vlak(id INTEGER PRIMARY KEY, soort TEXT NOT NULL, minlat REAL, minlon REAL, maxlat REAL, maxlon REAL, ring TEXT NOT NULL)`, met `ring` als JSON `[[lat, lon], …]` op 6 decimalen en een index op `(minlat, minlon)`;
  - alleen de soorten **bos, heide, water, bebouwing, hoogbouw**. Weiland niet: de risicoscore gebruikt het niet, en het spaart ruimte;
  - `vlakkenRond(osmDb, lat, lon, straalM) → [{ soort, ring }]`: zoekt op bbox; geeft een lege lijst als `vlak` ontbreekt;
  - `heeftVlakken(osmDb) → boolean`.
- `osm.db` wordt alleen via de normale import opnieuw gemaakt (`osm-import.js` of "Kaartdata bijwerken"). Er is geen migratie van een oude `osm.db`.

- [x] **Stap 1: Schrijf de falende tests:**
  - `soortVan` geeft voor 12 tag-combinaties dezelfde uitkomst als de kopie in `maak-fixtures.js` van commit `a7b088e`: neem die als vaste verwachting in de test op;
  - een import van een kleine test-PBF (bestaande fixture, of een gegenereerde) schrijft `vlak`-rijen met de juiste soort en een geldige bbox;
  - `vlakkenRond` vindt een bosvlak binnen 25 m en niet op 200 m;
  - op een `osm.db` zonder `vlak` geeft `heeftVlakken` false en `vlakkenRond` een lege lijst.

  Draai de tests → FAIL. *(RED: `no such table: vlak` in 3 tests; soortVan al groen)*
- [x] **Stap 2: Bouw** de functies en de importuitbreiding (ways en multipolygon-relaties, zoals `maak-fixtures.js` ze leest). Draai de tests → groen, en dan `npm test`. *(landgebruik 7/7; volledige suite groen)*
- [x] **Stap 3: Meet op heel Nederland, lokaal:**
  - download `netherlands-latest.osm.pbf` één keer van Geofabrik naar de scratchpad;
  - draai `node server/osm-import.js <pbf> <poly>` (poly van Geofabrik) naar een `DATA_DIR` in de scratchpad, en meet grootte, duur en piekgeheugen voor en na de uitbreiding.
  - **Grens:** de `osm.db` groeit hoogstens 600 MB en de import duurt hoogstens 2× zo lang. Haalt de import dat niet, dan eerst vlakken kleiner dan 200 m² weglaten (behalve hoogbouw) en de ring vereenvoudigen tot 2 m. Leg dat vast in DECISIONS en meet opnieuw. *(zonder vereenvoudiging 1648 MB → vereenvoudiging toegepast: 1124 MB (+355 MB), 207 s (was 181 s); VALIDATION)*
- [x] **Stap 4:** DEPLOY: de nieuwe grootte, de duur, de benodigde vrije schijfruimte, en dat "Kaartdata bijwerken" de tabel vult. DECISIONS (P7, de soorten, de grens). Commit `feat(kaart): bos, heide en gebouwen in osm.db` en push. *(DEPLOY en DECISIONS bijgewerkt; commit gemaakt)*
  - [x] commit gepusht (push door de controller na review)

**Definition of Done:**
- [x] De tests groen; `npm test` volledig groen; `maak-fixtures.js` gebruikt `server/geo/landgebruik.js`, en de fixtures veranderen niet (`git status` schoon na het opnieuw draaien voor één gebied). *(abcoude: oude en nieuwe code byte-gelijk; fixture teruggezet, `git status` schoon)*
- [x] De meting van heel Nederland staat in VALIDATION en DEPLOY, en blijft binnen de grens (of de vereenvoudiging is vastgelegd en opnieuw gemeten). *(vereenvoudiging vastgelegd, 1124 MB / 207 s)*
- [x] De productie-`osm.db` is **niet** aangeraakt: dat gebeurt in Task 9. *(alleen scratchpad gebruikt; geen Docker)*

### Task 5: Risicocheckpoints en risicostraal; rapport opruimen (I6, I7, I9, P8, P16)
**Files:**
- Create:
  - `server/logic/risico.js`: `DREMPELS`, `kenmerken`, `score` en `redenTekst`, overgenomen uit `scripts/onderzoek/risicoscore.js`;
  - `server/services/risico.js`.
- Modify:
  - `server/db/index.js` (migratie) en `server/db/repo.js`;
  - `server/services/checkpointService.js`: risico bij berekenen, toevoegen en verplaatsen;
  - `server/services/hikeService.js`: `risicoStraal` in `SETTING_RULES`, risico bij activeren;
  - `server/services/tracking.js` (± r. 85): extra straal;
  - `public/js/beheer.js`: markering, reden, instelling;
  - `public/sw.js`;
  - `docs/onderzoek/2026-12-07-eindrapport-nauwkeurigheid.md`: opruimen.
- Test: `test/risico.test.js`, `test/risico.api.test.js`, uitbreiding van een bestaande tracking-test

**Interfaces:**
- Consumes: `vlakkenRond`, `heeftVlakken` (Task 4).
- Produces:
  - `server/logic/risico.js` met **dezelfde** `DREMPELS` en uitkomsten als het prototype; `score(k)` geeft `{ klasse, redenen }`.
  - `redenTekst(reden)` zet de reden om in gewone taal:
    - "onder bomen" → "onder bomen";
    - "bosrand" → "aan de bosrand";
    - "hoogbouw" → "tussen hoge gebouwen";
    - "bebouwing" → "tussen gebouwen";
    - extra reden → "eigen metingen: slecht".
  - `RISICO_EXTRA_M = 10`.
  - `bepaalRisico({ osmDb, nkCel }, cp) → { klasse: 'laag'|'midden'|'hoog'|null, redenen: string[] }`. Geeft `null` zonder `vlak`. De gemeten band uit `nk_cel` (vak van het checkpoint) voegt alleen een reden toe en verandert de klasse niet.
- Kolommen (additief): `checkpoints.risico TEXT`, `checkpoints.risico_redenen TEXT` (JSON).
- Instelling `risicoStraal: { boolean: true }`; in `DEFAULT_SETTINGS` `true`.
- Live: `hitRadiusM` van een checkpoint met klasse "hoog" wordt `(hitRadiusM ?? radiusM) + 10` als `risicoStraal` aan staat. Dit staat los van `gpsAdaptief` en telt daar gewoon bij op.
- API: `GET /api/hikes/:id` levert per checkpoint `risico` en `risicoRedenen`. De vlakken zelf gaan nooit mee.

- [x] **Stap 1: Schrijf de falende tests:** (RED op f74349c: 7 falend)
  - `test/risico.test.js`: voor alle checkpoints van de 7 bankgebieden geeft `server/logic/risico.js` dezelfde klasse en redenen als `scoreGebied` uit het prototype (gelijkheidstest);
  - `redenTekst` geeft de teksten hierboven;
  - de gemeten band 3 maakt van "laag" geen "hoog", maar voegt wel de reden toe;
  - `test/risico.api.test.js`:
    - berekenen of verplaatsen zet het risico;
    - zonder `vlak` blijft het risico `null`, zonder fout;
    - een afgeronde hike wordt nooit herberekend;
    - `risicoStraal` valideert (400 bij een niet-boolean);
    - een oude database migreert;
  - de tracking-test: een fix op 22 m van een "hoog"-checkpoint (`radiusM` 15) wordt afgestreept met `risicoStraal` aan, en niet met `risicoStraal` uit; bij "midden" nooit.

  Draai de tests → FAIL.
- [x] **Stap 2: Bouw** de logica, de service, de migratie, de koppeling met checkpoints en de extra straal. Draai de tests → groen, en dan `npm test`. (5/5, 5/5, tracking 51/51; `npm test` 739/739)
- [x] **Stap 3: Beheer** (375 px): (browser gecontroleerd, zie VALIDATION Task 5)
  - checkpoints met "hoog" krijgen een duidelijke markering op de kaart en in de lijst, "midden" een rustige;
  - de pop-up en de lijst tonen "Risico: hoog — onder bomen, tussen hoge gebouwen";
  - **geen tip** "zet hier een post";
  - bovenaan één regel "N checkpoints met hoog risico (straal +10 m)" of "Risico onbekend: werk de kaartdata bij";
  - de instelling "Ruimere straal bij hoog risico (+10 m)" staat aan als standaard.

  Een nieuwe markeerstijl komt via het design system. Controleer dit in de browser met een lokale `osm.db` met `vlak` (Task 4) en de Speeltuin-route.
- [x] **Stap 4: Speeltuin-controle:** (prototype en app: 0 hoog, 84 midden, 0 laag) de klassen van de Speeltuin-checkpoints zijn gelijk aan die van `node scripts/onderzoek/risicoscore.js speeltuin` uit ronde 4. Noteer alleen de aantallen per klasse in VALIDATION.
- [x] **Stap 5: Rapport opruimen** (I9, P16) in het eindrapport:
  - verblijf (N5), de tweede telefoon (N8) en kalibratie bij de start zijn "vervallen op verzoek van de gebruiker (2026-12-07)";
  - N7 zonder de tip "zet een post", met "+10 m bij hoog risico, standaard aan";
  - een notitie dat `kalibratie.js`, `tweeTelefoons.js` en de verblijfsmeting als archief in `scripts/onderzoek/` blijven;
  - de cijfertabellen blijven staan.
- [x] **Stap 6:** DECISIONS (P8). Commit `feat(risico): risicocheckpoints in beheer en ruimere straal` en push. (push door de controller na review)

**Definition of Done:**
- [x] De gelijkheidstest met het prototype is groen op alle bankgebieden; `npm test` volledig groen; de migratie is additief. (739/739; twee `addColumn`)
- [x] Beheer is gecontroleerd op 375 px, zonder de tip "zet hier een post".
- [x] De Speeltuin-klassen zijn gelijk aan ronde 4 (aantallen in VALIDATION).
- [x] Het eindrapport is bijgewerkt (I9); `sw.js` verhoogd; DoD afgevinkt; commit gepusht. (rapport, v56 en DoD: ja; push door de controller na review)

### Task 6: Voorstellen na de hike — server (I10, P9–P11)
**Files:**
- Create:
  - `server/logic/voorstellen.js`: Kalman m1, overgenomen uit `scripts/onderzoek/achteraf.js`;
  - `server/services/voorstelService.js`;
  - `server/routes/voorstellen.js`.
- Modify:
  - `server/db/index.js`: migratie; oude afgeronde hikes → "overgeslagen";
  - `server/db/repo.js`: `hits.bron`, voorstellen, runs;
  - `server/services/hikeService.js`: na `finish` → `planVerwerking`, zoals de nauwkeurigheidskaart;
  - `server/index.js`: inhalen bij opstarten;
  - `server/services/timingService.js` (of een helper): stand en uitslag weten van `bron`;
  - `server/app.js`: route.
- Test: `test/voorstellen.test.js`, `test/voorstellen.api.test.js`, `test/voorstellen.gelijk.test.js`

**Interfaces:**
- Produces, in `server/logic/voorstellen.js`:
  - `M1 = { MAX_ACC_M: 50, GAP_S: 120, R_M: 15, UIT_M: 30, Q: 0.3, ACC_SIGMA: 0.7, MIN_ACC_M: 3 }`, exact de waarden van `ACHTERAF` in ronde 4;
  - `m1Passages({ cps, fixes, P = M1 }) → [{ seq, at, kans, afstandM, locaties }]`: dezelfde hits als `achteraf(...).methodes.m1` (gelijkheidstest);
  - `voorstellenVoorTeam({ cps, fixes, hits, overrides, klokVan, klokTot }) → { voorstellen: [{ seq, at, kans, afstandM, locaties }], zonder: [{ seq, reden: 'geen_gegevens'|'ver_weg', dichtstbijM }] }`;
    - neemt alleen fixes binnen het klokvenster;
    - laat checkpoints weg die al een hit of een handmatige keuze hebben;
    - `zonder` bevat de niet-gehaalde checkpoints zonder voorstel: "geen gegevens" (geen bruikbare fix binnen 60 m en een gat over het checkpoint) of "ver weg";
  - `BULK_KANS = 0.9`.
- Tabellen (additief):
  - `voorstellen(id INTEGER PRIMARY KEY, hike_id INTEGER NOT NULL REFERENCES hikes(id) ON DELETE CASCADE, team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE, checkpoint_seq INTEGER NOT NULL, at INTEGER NOT NULL, kans REAL NOT NULL, afstand_m REAL, locaties INTEGER, methode TEXT NOT NULL DEFAULT 'm1', status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','akkoord','geweigerd')), beslist_door TEXT, beslist_op INTEGER, UNIQUE (team_id, checkpoint_seq, methode))`;
  - `voorstel_run(hike_id INTEGER PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('bezig','klaar','overgeslagen','fout')), gestart_op INTEGER, klaar_op INTEGER, ms INTEGER, fout TEXT)`;
  - kolom `hits.bron TEXT` (`null` = live, `'voorstel'`, `'wegennet'`).
- Service `createVoorstelService({ repo, realtime, now })`:
  - `planVerwerking(hikeId)`: per patrouille via `setImmediate`, zodat de server niet blokkeert;
  - `verwerk(hikeId)`: idempotent;
  - `inhalen()`: runs met `bezig` opnieuw, de oude voorstellen van die hike eerst weg;
  - `lijst(hikeId)`;
  - `beslis(id, 'akkoord'|'geweigerd', by)`;
  - `neemAllesOver(hikeId, by)`;
  - `stand(hikeId) → { status, open, teamsOpen: [teamId] }`.
- API (leiding):
  - `GET /api/hikes/:id/voorstellen` → `{ run: { status, ms }, teams: [{ teamId, voorstellen: [{ id, seq, at, kans, afstandM, locaties, status, uitleg }], zonder: [...] }] }`;
  - `GET /api/voorstellen/:id/spoor` → fixes van die patrouille van `at − 120 s` tot `at + 120 s` (lat, lon, accuracy, ts) en het checkpoint, voor het kaartje;
  - `POST /api/voorstellen/:id` `{ besluit: 'akkoord'|'geweigerd' }`;
  - `POST /api/hikes/:id/voorstellen/alles-boven-90` `{ verwacht: <aantal> }` → 409 als het aantal intussen veranderd is.
- Akkoord voegt `hits(team_id, checkpoint_seq, at, bron 'voorstel')` toe. Van akkoord naar geweigerd verwijdert alleen die hit. Elk besluit komt in `action_log`. Het werkt ook bij een afgeronde hike (de uitzondering uit P10).
- `uitleg` is één regel, bijvoorbeeld "kans 94 %, 3 locaties rond de passage, dichtstbij 8 m" (decimale komma).

- [x] **Stap 1: Schrijf de falende tests:** (RED: `voorstellen.api.test.js` ERR_MODULE_NOT_FOUND `voorstelService.js`; logica en gelijkheidstest zie rapport)
  - `test/voorstellen.gelijk.test.js`: op ≥ 200 bankwandelingen (alle omgevingen, alle telefoonklassen en paden; vaste seeds) geeft `m1Passages` exact dezelfde `seq` en `at` als `achteraf({ … methode: 'm1' }).methodes.m1.hits`;
  - `test/voorstellen.test.js`:
    - een checkpoint met een live hit of een override krijgt geen voorstel;
    - fixes buiten het klokvenster tellen niet mee;
    - een GPS-gat over een checkpoint geeft `zonder` met "geen gegevens";
    - een spoor dat 40 m wegblijft geeft "ver weg";
  - `test/voorstellen.api.test.js`:
    - afronden → run `klaar` met voorstellen, en het antwoord van `finish` wacht daar niet op;
    - twee keer afronden of opnieuw opstarten geeft geen dubbele voorstellen;
    - na de migratie staan oude afgeronde hikes op "overgeslagen" zonder voorstellen;
    - akkoord voegt een hit met `bron 'voorstel'` toe, en de stand wordt "gehaald";
    - weigeren na akkoord haalt alleen die hit weg; live hits blijven;
    - "alles ≥ 90 %" neemt alleen kans ≥ 0,9 over, en geeft 409 bij een verkeerd `verwacht`;
    - patrouille → 403; zonder login → 401;
    - een migratietest.

  Draai de tests → FAIL.
- [x] **Stap 2: Bouw** de logica (overnemen, niet herschrijven: dezelfde volgorde van rekenen), de service, de migratie, de finish-hook, het inhalen en de routes. Draai de tests → groen, en dan `npm test`. (gelijk 2/2 op 280 bankwandelingen, logica 6/6, API 7/7; `npm test` 755/755)
- [x] **Stap 3:** DECISIONS (P9–P11, het klokvenster, "zonder"-redenen). Commit `feat(voorstellen): voorstellen na de hike — server` en push. (DECISIONS: 1 regel; commit lokaal, push door de controller na review)

**Definition of Done:**
- [x] De gelijkheidstest met het prototype is groen; alle tests groen; `npm test` volledig groen; de migratie is additief. (280 wandelingen; 755/755; `addColumn` + `CREATE TABLE IF NOT EXISTS`, migratietest)
- [x] Een afgeronde hike blijft verder alleen-lezen: alleen de voorstel-routes mogen erin schrijven (getest). (test "afgeronde hike blijft alleen-lezen" + bestaande `archive.readonly.test.js` groen)
- [x] DoD afgevinkt; commit gepusht. (DoD: ja; push door de controller na review)

### Task 7: Controle — voorstellen en risicostraal op de bank en echte hikes (I12, I13, meetlat)
**Files:**
- Create:
  - `scripts/onderzoek/voorstellen-bank.js`: bank met de servermodules, varianten en meetlat;
  - `scripts/onderzoek/overslaan.js`: de uitkomst van gelopen checkpoints via `computeProgress`, overgenomen uit de analyse van 2026-12-07;
  - `docs/onderzoek/2026-12-..-voorstellen-controle.md`.
- Modify: `docs/DECISIONS.md`, `docs/VALIDATION.md`
- Test: `test/overslaan.test.js` (kleine handgemaakte gevallen)

**Interfaces:**
- Consumes:
  - `m1Passages`, `voorstellenVoorTeam` (Task 6);
  - `bepaalRisico` of de bankvlakken, en `RISICO_EXTRA_M` (Task 5);
  - de bank (`scripts/simulatie/run.js`: `samenvat`, `telt`);
  - `scripts/onderzoek/eindtabel.js` `unie`.
- Varianten (vooraf vastgelegd in DECISIONS, Stap 1):
  - `uit` (referentie);
  - `risico` (live met +10 m bij "hoog");
  - `c+ m1` (uit + voorstellen, alle voorstellen akkoord);
  - `risico+ m1`;
  - `cK+ m1` (alleen kans ≥ 0,9 akkoord).

- [x] **Stap 1:** leg in DECISIONS vooraf vast: de varianten, dat "alle voorstellen akkoord" de bovengrens is (leiding keurt goed), en de zes meetlatcriteria. **Dit gebeurt vóór de run en wordt daarna niet aangepast.** — *DECISIONS-rij "Ronde 5 Taak 7, Stap 1", commit 53947ac (04:57), vóór de eerste run.*
- [x] **Stap 2: Schrijf de falende tests** voor `overslaan.js` in `test/overslaan.test.js`:
  - een wandeling met hits 1, 2, 4, 5, 6 → cp 3 "overgeslagen, goedgekeurd";
  - twee missers op rij met daarna maar één hit → "afgekeurd terwijl gelopen";
  - de telling per wandeling ("≥ 1 afgekeurd terwijl gelopen").

  Draai de tests → FAIL. Bouw `overslaan.js`. Draai de tests → groen. — *RED (module ontbreekt) → GREEN 5/5.*
- [x] **Stap 3:** draai de **volle bank** (5400) op de achtergrond met `--werkers 4`. Controle: `uit` en `c+ m1` geven exact de ronde-4-cijfers (4,53 % / 0,22 en 1,18 % / 0,22). Wijkt er iets af, dan eerst uitzoeken, niet doorgaan. — *5400 wandelingen, 1637 s: `uit` 4,53 % / 0,22, `c+ m1` 1,18 % / 0,22 (exact). Eerste run afgekeurd (risicoklasse niet in de database gezet), opgelost en opnieuw gedraaid.*
- [x] **Stap 4:** replay van hike 1 en 2 op een **kopie** van de productiedatabase: per hike het aantal voorstellen, het aandeel met kans ≥ 0,9, de rekentijd per hike en de rekentijd per patrouille. Alleen aantallen. — *hike 1: 0 voorstellen; hike 2: 12 (11 met kans ≥ 0,9); 36–85 ms per hike.*
- [x] **Stap 5: Rapport** met de zes criteria per variant, totaal en per omgeving, de uitkomst van gelopen checkpoints, en de rekentijd geschat voor 4 uur en 150 patrouilles. Daarbij deze conclusies:
  - **Haalt `risico+ m1` criterium 2 of 6 niet**, dan zet DECISIONS de standaard van `risicoStraal` op **uit** (Task 5 wordt in deze taak aangepast: `DEFAULT_SETTINGS` en de teksten), en meldt de overdracht dat;
  - **haalt `c+ m1` criterium 5 niet**, dan stopt het plan voor fase 2 (een stopgeval: vraag het de gebruiker). — *`docs/onderzoek/2026-12-07-voorstellen-controle.md`: (a) gehaald → `risicoStraal` blijft aan; (b) gehaald → door.*
- [x] **Stap 6:** commit `docs(onderzoek): controle voorstellen en risicostraal` en push. (push door de controller na review)

**Definition of Done:**
- [x] De cijfers komen uit de volle run (bron en commando in het rapport), en `uit` en `c+ m1` zijn gelijk aan ronde 4. — *rapport, "Hoe gemeten".*
- [x] Alle zes criteria zijn per variant beoordeeld; de conclusie volgt de vooraf vastgelegde regels. — *rapport Vraag 1; DECISIONS-rij "Ronde 5 Taak 7 — uitkomst".*
- [x] De replay staat in het rapport met alleen aantallen; er staat geen echte data in git. — *rapport Vraag 3; ruwe uitvoer alleen in de scratchpad.*
- [x] DoD afgevinkt; commit gepusht. (push door de controller na review)

### Task 8: Voorstellen — scherm, "wacht op controle" en het teken bij algoritme-afstrepen (I11, I16, P10, P12)
**Files:**
- Create:
  - `public/js/hike/voorstellen.js`: sectie op de hikepagina;
  - `public/js/shared/bron.js`: het label per `bron`.
- Modify:
  - `public/js/hike.js` (+ `public/hike.html`): sectie "Voorstellen", klassement;
  - `public/js/leiding/panel.js` en `public/js/leiding/map.js`: label bij checkpoints;
  - `server/services/export.js`: kolom "Controle";
  - `public/sw.js`.
- Test: `test/bron.test.js`, `test/voorstellen.page.test.js` (pure helpers), uitbreiding van `test/export.test.js`

**Interfaces:**
- Consumes: de voorstel-API en `stand(hikeId)` (Task 6).
- Produces:
  - `bronLabel(bron) → null | 'na controle' | 'via wegennet'`;
  - `CSV_HEADER` krijgt aan het eind `;Controle`, met de waarde "open voorstellen: N", "wordt berekend" of leeg.
- Vaste teksten:
  - **Banner:** "Uitslag voorlopig: N voorstellen wachten op controle." Tijdens het rekenen: "Voorstellen worden berekend …"
  - **Per patrouille in het klassement:** "wacht op controle".
  - **Knop:** "Alles met kans ≥ 90 % overnemen (N)". De bevestiging noemt N.

- [x] **Stap 1: Schrijf de falende tests:**
  - `bronLabel`;
  - de pure helpers van de voorstellensectie: groepering per patrouille, sortering op checkpointnummer, en een teller van de open voorstellen;
  - `export.test.js`: de kolom "Controle" bij open voorstellen en leeg zonder.

  Draai de tests → FAIL. Bouw `bron.js`, de helpers en de exportkolom. Draai de tests → groen.
- [x] **Stap 2: Sectie "Voorstellen"** op de hikepagina (alleen leiding, alleen bij een afgeronde hike):
  - per patrouille de voorstellen met uitleg, "akkoord" en "weigeren", en terugdraaien;
  - een kaartje per voorstel (Leaflet): het checkpoint, de fixes ± 2 min en de straal;
  - per patrouille ook de niet-gehaalde checkpoints zonder voorstel, met "geen gegevens" of "ver weg (± X m)";
  - de knop "Alles met kans ≥ 90 % overnemen".
- [x] **Stap 3: "Wacht op controle":** de banner en het label per patrouille in het klassement van de hikepagina, zolang er open voorstellen zijn of de run nog bezig is. In de wedstrijdmodus geldt dit voor de compacte lijst en het zoekveld net zo.
- [x] **Stap 4: Teken bij algoritme-afstrepen** (I16):
  - het label van `bronLabel` naast checkpoints met `bron` in de leidingschermen (paneel, kaart-pop-up en hikepagina);
  - de log noemt "via voorstel goedgekeurd door Naam";
  - patrouilles zien het niet.
- [x] **Stap 5: Controle in de ingebouwde browser** op 375 px met een testhike, afgerond met `scripts/simulate.js`:
  - voorstellen verschijnen;
  - akkoord, weigeren en terugdraaien;
  - bulk ≥ 90 %;
  - de banner verdwijnt als alles beoordeeld is;
  - het label "na controle" is zichtbaar;
  - wedstrijdmodus met 100+ patrouilles: de lijst blijft vlot.

  Verhoog `sw.js`.
- [x] **Stap 6:** VALIDATION. Commit `feat(voorstellen): scherm, wacht op controle en teken` en push.

**Definition of Done:**
- [x] Tests groen; `npm test` volledig groen; alle scenario's uit Stap 5 doorlopen en in VALIDATION genoteerd.
- [x] Een oude afgeronde hike toont geen banner en geen sectie met voorstellen (alleen "geen voorstellen voor deze hike").
- [x] `sw.js` verhoogd; DoD afgevinkt.
- [x] commit gepusht (push door de controller na review)

### Task 9: Uitrol fase 1 en 2 met de kaartimport — alleen na go (I8)
**Files:**
- Modify: `docs/DEPLOY.md`, `docs/HANDOVER.md`, `CLAUDE.md` (Stand), `docs/VALIDATION.md`

- [x] **Stap 1:** wacht op een uitdrukkelijke go in de chat. Task 10 wacht hier niet op.
- [x] **Stap 2:**
  - maak een back-up van de productiedatabase **en** van `osm.db` (`docker cp`);
  - controleer de vrije schijfruimte tegen de meting uit Task 4;
  - bouw het image van de commit van Task 8 en start het (`docker compose up -d --build`, volgens DEPLOY);
  - controleer `printenv`: `HT_GPS_ADAPTIEF` is niet gezet.
- [x] **Stap 3: Kaartimport** (toestemming gegeven, I8): start in beheer "Kaartdata bijwerken" en volg de voortgang. Noteer achteraf de grootte, de duur en `heeftVlakken = true`.
- [x] **Stap 4: Controle na de uitrol:**
  - `/api/health` geeft `ok` en `/sw.js` bevat de nieuwe cacheversie;
  - de migraties zijn gelukt (oude hikes zichtbaar, uitslagen ongewijzigd, geen "wacht op controle");
  - risico zichtbaar bij een concept-hike;
  - QR-sectie aanwezig en standaard uit.

**Definition of Done:**
- [x] Go geciteerd in de ledger; back-ups staan in de scratchpad.
- [x] De import is af, met de grootte en duur in VALIDATION; de oude uitslagen zijn ongewijzigd.
- [x] HANDOVER en CLAUDE.md bijgewerkt. Commit `docs: uitrol ronde 5 fase 1 en 2` en push.

_Uitgevoerd 2026-12-07 (commit `7a7a1d2` in productie). Afwijkingen: de import liep via de import-CLI in de container in plaats van de beheerknop (Claude logt niet in op productie; zelfde code), en "risico zichtbaar bij een concept-hike" is alleen-lezen gecontroleerd met de productiekaart, omdat bestaande hikes pas een klasse krijgen na een actie van de leiding. Zie VALIDATION en DECISIONS._

### Task 10: Onderzoek — wegennet (HMM) met beslismoment (I13, I14, P14)
**Files:**
- Create:
  - `scripts/onderzoek/hmm-gpx-proef.js`;
  - `scripts/onderzoek/hmm-gevoeligheid.js`;
  - `docs/onderzoek/2026-12-..-wegennet-beslismoment.md`.
- Modify: `docs/DECISIONS.md`, `scripts/simulatie/paden.js` (alleen als de "getekende route" een nieuw looppadtype wordt)
- Test: `test/hmm-gatregel.test.js` (de gat-regel als pure functie)

**Interfaces:**
- Consumes:
  - `hmmAfstrepen`, `HMM`, `HMM_VARIANTEN` uit het prototype (ongewijzigd), variant `hmm+gang+offroad`, modus `live60`;
  - `voorstellenVoorTeam` (Task 6), `RISICO_EXTRA_M` (Task 5), `overslaan.js` (Task 7).
- Produces:
  - `gatRegel(stappen) → stappen`: een checkpoint mag niet afgestreept worden op een stuk dat de HMM overbrugt via een kortste pad over een GPS-gat > `HMM.GAP_MS`, of op een stuk vóór de eerste fix (pad 6);
  - de conclusie van het beslismoment: **"bouwen live"**, **"bouwen als voorstelmethode"**, beide of geen van beide.

- [x] **Stap 1: Vooraf vastleggen** (commit a943f1d, 06:28, vóór de eerste run om 06:36) in DECISIONS, vóór er iets draait. Dit wordt daarna niet aangepast:
  - **GPX-proef:**
    - (a) de echte GPX-routes als waar looppad, met ruis van de bank: `routes/abcoude-speeltuin-4km.gpx`, `test/fixtures/route-komoot.gpx`, `route-trk.gpx` en `route-rte.gpx`, `demo-route.gpx`. De checkpoints komen uit de app (`server/geo/junctions` via de normale berekening);
    - (b) de 7 bankgebieden met een "getekende route": het ware pad 3–6 m zijwaarts verschoven en vereenvoudigd tot 5 m (Douglas-Peucker), om een route uit een tekenprogramma na te bootsen;
  - **gevoeligheid:** `SIGMA_M`, `BETA_M` en `P_off` elk ± 25 % en ± 50 %, op de **volle** set;
  - **varianten:**
    - `uit` (referentie);
    - `uit ∪ m2 live60`;
    - `uit ∪ m2 live60` + gat-regel;
    - + `risico`;
    - + voorstellen m1;
    - alle drie samen;
    - m2 als voorstelmethode (`c+ m2`, `c+ (m1 ∪ m2)`);
  - **beslisregel "bouwen live":** `uit ∪ m2 live60 + gat-regel` haalt alle zes criteria
    - op de volle bank;
    - **en** op de GPX-proef (a) en (b);
    - **en** criterium 2 (vals) blijft gehaald bij ± 25 % op elke parameter;
  - **beslisregel "bouwen als voorstelmethode":** `c+ (m1 ∪ m2)` haalt criterium 5 ("geen fout voorstel") en 4 (≤ 60 s per hike) op bank en GPX-proef, en geeft minder gemist dan `c+ m1`.
- [x] **Stap 2: Schrijf de falende tests** voor `gatRegel` in `test/hmm-gatregel.test.js`:
  - een hit op een overbrugd stuk over een gat van 90 s verdwijnt;
  - een hit vóór de eerste fix (de telefoon gaat onderweg aan) verdwijnt;
  - een hit op een gewoon gematcht stuk blijft.

  Draai de tests → FAIL. Bouw `gatRegel`. Draai de tests → groen.
- [x] **Stap 3:** draai de GPX-proef, de gevoeligheid en de varianten op de achtergrond, met `--werkers 4`. Meet ook de rekentijd per fix (live) en per hike (achteraf).
- [x] **Stap 4: Rapport** met per beslisregel ✔ of ✘ en de cijfers. Bij "bouwen": de parameters, de gat-regel en de terugval (geen wegennet, privéterrein, pad 6) zoals Task 11 ze bouwt. Bij "niet bouwen": waarom, en wat er nodig zou zijn (bijvoorbeeld echte proefloopdata).
- [x] **Stap 5:** commit `docs(onderzoek): wegennet — beslismoment` en push. **Slaagt geen van beide regels, dan vervalt Task 11.** Ga dan naar Task 12 en meld het in de overdracht. (commit gemaakt; push door de controller na review. Uitkomst: geen van beide → Task 11 vervalt.)

**Definition of Done:**
- [x] De beslisregels stonden vóór de run in DECISIONS (de commit-tijd is ouder dan de run).
- [x] De cijfers komen uit de volle runs, met bronnen en commando's in het rapport; de gat-regel is getest.
- [x] Het rapport geeft een eenduidige uitkomst per beslisregel; DoD afgevinkt.
- [x] Commit gepusht (push door de controller na review).

### Task 11: Wegennet-afstrepen bouwen — alleen als Task 10 "bouwen" zegt (I15, I16, P12)

> **Vervallen (2026-12-07):** geen beslisregel van Task 10 slaagde (zie `docs/onderzoek/2026-12-07-wegennet-beslismoment.md`). Er is niets gebouwd; de stappen hieronder blijven open als archief.
**Files:**
- Create:
  - `server/logic/wegennet.js`: incrementele Viterbi met 60 s vertraging, overgenomen uit `hmm-afstrepen.js`, plus `gatRegel`;
  - `server/services/wegennetAfstrepen.js`.
- Modify:
  - `server/services/tracking.js`: na een fixbatch de wegennet-stap;
  - `server/services/hikeService.js`: `wegennet` in `SETTING_RULES`, standaard uit;
  - `server/db/repo.js`;
  - `public/js/beheer.js`: instelling;
  - `public/sw.js`;
  - bij "voorstelmethode": `server/logic/voorstellen.js` en `voorstelService.js` (methode `m2`, dezelfde tabel).
- Test: `test/wegennet.test.js`, `test/wegennet.gelijk.test.js`, `test/wegennet.api.test.js`

**Interfaces:**
- Consumes:
  - de parameters en de gat-regel uit het rapport van Task 10;
  - `hike_graph` (het wegennet per hike);
  - `hits.bron` en `bronLabel` (Task 6 en 8).
- Produces:
  - instelling `wegennet: { boolean: true }`, ontbreekt → uit; zichtbaar in beheer als "Extra afstrepen via het wegennet (tot 60 s later)";
  - live hits met `bron = 'wegennet'`, **alleen voor checkpoints zonder hit en zonder override**, met `at` = het moment van passeren;
  - binnen 60 s na de fix definitief, daarna nooit meer gewijzigd;
  - terugval: zonder `hike_graph`, op privéterrein of vóór de eerste fix doet de wegennet-stap niets, en het gewone afstrepen werkt zoals nu.

- [ ] **Stap 1: Schrijf de falende tests:**
  - `wegennet.gelijk.test.js`: op ≥ 200 bankwandelingen geven `server/logic/wegennet.js` + `gatRegel` dezelfde hits als het prototype `live60` + `gatRegel`;
  - `wegennet.test.js`:
    - nooit een hit op een checkpoint met een live hit of override;
    - een hit verandert niet meer na 60 s;
    - zonder wegennet → geen hits;
    - pad 6 → geen hits vóór de eerste fix;
  - `wegennet.api.test.js`:
    - met de instelling uit verandert er niets (gelijk aan de bestaande tracking-tests);
    - met de instelling aan → een hit met `bron 'wegennet'` en realtime update;
    - rekentijd ≤ 5 ms per fix (gemiddelde over een bankwandeling, met een marge voor CI).

  Draai de tests → FAIL.
- [ ] **Stap 2: Bouw** de module, de service en de koppeling, tot de tests groen zijn; daarna `npm test`. Bij "voorstelmethode": `m2` als extra voorstelbron, met dezelfde akkoordregels en de uitleg "via wegennet".
- [ ] **Stap 3: Controle in de ingebouwde browser** met `scripts/simulate.js` (Abcoude-demoroute) en `wegennet` aan:
  - het label "via wegennet" verschijnt bij een later afgestreept checkpoint;
  - de stip op de kaart loopt niet achter;
  - een gearceerd checkpoint wordt binnen ± 60 s vol, zonder heen-en-weer.

  Verhoog `sw.js`.
- [ ] **Stap 4:** DECISIONS en VALIDATION. Commit `feat(wegennet): extra afstrepen via het wegennet (standaard uit)` en push.

**Definition of Done:**
- [ ] De gelijkheidstest is groen; alle tests groen; `npm test` volledig groen.
- [ ] Standaard uit; met uit gelijk gedrag; het label "via wegennet" is zichtbaar voor leiding (I16).
- [ ] DoD afgevinkt; commit gepusht.

### Task 12: Overdracht ronde 5 en uitrol fase 3 — uitrol alleen na go
**Files:**
- Modify: `docs/HANDOVER.md`, `CLAUDE.md` (Stand en bronnen), `docs/DEPLOY.md`, dit plan (status)

- [x] **Stap 1:** zet in HANDOVER en CLAUDE.md:
  - wat af is;
  - wat in productie staat (Task 1 en 9: ja of nee);
  - de uitkomst van het beslismoment;
  - de lokale en productieversie van `sw.js`;
  - de openstaande punten uit "Buiten dit plan".
- [x] **Stap 2:** heeft Task 11 iets gebouwd, dan wacht de uitrol van fase 3 op een uitdrukkelijke go. Daarbij een back-up, `printenv`, `/api/health` en de cacheversie in `/sw.js`, en de instelling `wegennet` staat uit bij bestaande hikes. *(n.v.t.: Task 11 vervallen, geen fase 3)*
- [x] **Stap 3:** commit `docs: overdracht na ronde 5` en push.

**Definition of Done:**
- [x] HANDOVER en CLAUDE.md kloppen met `git log` en productie; de uitrol van fase 3 is gedaan na een geciteerde go, of staat als open punt genoteerd.
- [x] De eindreview (subagent-driven) is klaar en de fixgolf is verwerkt. *(eindreview 485ff67..0c9ca68 "with fixes"; fixgolf `0c8621d`, herreview goedgekeurd)*

## Buiten dit plan (later, geen taak)
- **Checkpoint als post met automatisch pauzeren** (wens 2026-12-07): plannen ná de uitrol van Task 9, niet in deze ronde. Zie `docs/HANDOVER.md` → "Volgende functie".
- **`gpsAdaptief`** (K8, N3): aanzetten, weghalen of laten, na echte data uit fase 2 en eventueel fase 3.
- **Testen op echte telefoons:** jij bepaalt wanneer. Het plan wacht er niet op.
  - een solo-proefloop op de Speeltuin-route, eventueel met iemand met een Android-telefoon;
  - de telefooncheck testen;
  - QR scannen met de gewone camera, ook op een iPhone met de app op het beginscherm;
  - de klokstart;
  - gaten met het scherm uit.

  Daarna een replay van die data met voorstellen en, als die gebouwd is, de wegennet-methode (alleen aantallen in rapporten).
