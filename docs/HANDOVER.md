# Overdracht — Hike Tracker

Datum: 2026-12-17 (domein hike.l9j.nl, PWA en uitrol ronde 6; 2026-12-08 ronde 6 gebouwd en gereviewd; 2026-12-07 ronde 5 gebouwd en uitgerold; 2026-12-06 ronde 4 gepland; 2026-12-05 ronde 2 en 3; 2026-12-04 uitbreidingen na eerste hike; 2026-12-03 Bospad; 2026-12-02 bouwplan) · Fase: **ronde 6, domein hike.l9j.nl en PWA uitgerold op 2026-12-17** (productie draait `331f2c1`, `ht-shell-v71`)

## Domein hike.l9j.nl en PWA (2026-12-17)
- **Live:** https://hike.l9j.nl via de bestaande Cloudflare-tunnel `rsw-aanmeldformulier` (container `patrouille-cloudflared`), met DNS-record,
  cache-regel (niet cachen, browser-TTL van de app) en http→https-redirect alleen voor dit subdomein. Details: `docs/DEPLOY.md` §5.
- **Opgeruimd:** Tailscale Funnel uit (`tailscale serve reset`), host-poort `127.0.0.1:3000` weg. De productiecontainer is opnieuw aangemaakt
  met het **bestaande** image (`docker compose up -d --no-build`, nog `7a7a1d2` / `ht-shell-v59`); data in het volume onveranderd.
- **Uitgerold op 2026-12-17 (samen met ronde 6, commit `331f2c1`):** `PUBLIC_URL` (alle QR-codes naar https://hike.l9j.nl, ongeacht het adres waarmee Beheer geopend is) en de
  PWA (manifest met maskable-iconen en snelkoppelingen, iconen uit het Bospad-beeldmerk, Apple-tags, service worker op elke pagina, knop
  "Installeer als app", `ht-shell-v71`).
- **Uitrol 2026-12-17:** back-up `hike-backup-20261217-0142-voor-r6.tgz` (repo-map, git-ignored, 464 MB incl. `osm.db`); image gebouwd uit een
  schone worktree van `331f2c1`; `docker compose up -d --no-build`, healthy; `HT_GPS_ADAPTIEF` niet gezet, `PUBLIC_URL=https://hike.l9j.nl`;
  `/api/health` ok via hike.l9j.nl, `/sw.js` → `ht-shell-v71`, alle 71 shellbestanden 200; headless Edge op productie: SW actief, 71 bestanden
  gecachet, geen installeerbaarheidsfouten. Database (kopie vóór en na): 21 tabellen met gelijke aantallen, nieuw alleen `post_bezoeken`,
  `checkpoints.post` en `checkpoints.post_instellingen`, 0 bestaande checkpoints als post, `integrity_check` ok. Niet gecontroleerd in productie:
  inloggen als leiding/patrouille en een gescande QR-code (geen inlogcode ingevuld).
- **Gevolgen:** oude QR-codes en bladwijzers naar `homebound.duiker-fahrenheit.ts.net` werken niet meer → QR-codes opnieuw printen. Hike 6
  ("Rondje Abcoude 3,8 km (snackbar)", 11 december) staat nog op *actief*; laatste GPS-fix 12 december.

## Ronde 6 (2026-12-07/08, autonoom, subagent-driven) — af en gepusht, **niet uitgerold**
Plan: `docs/superpowers/plans/2026-12-07-ronde-6-posten-drempel-wegennet.md` (taken 1–13; eisen J1–J17; keuzes Q1–Q11; risico's B1–B6).
Elke taak: implementer (opus/low) → review (opus/high) → fixrondes → één commit, gepusht. Daarna eindreview en één fixgolf (`6ad88b7`),
e2e `posten` herhaald (`6789aa4`).

| Taak | Status |
|---|---|
| 1 Uitrol ronde 5 | ✅ productie `7a7a1d2` (`ht-shell-v59`) |
| 2 Instelbare drempel "Alles met kans ≥ X %" | ✅ |
| 2b Rustige teller "Nog te versturen" | ✅ |
| 3–8 Posten: datamodel/beheer, aanwezigheid, pauze, patrouillescherm, leiding (postscherm, log, uitslag), verplichte post | ✅ |
| 9 Validatie posten | ✅ `docs/VALIDATION.md` → "Ronde 6 Taak 9" (en herhaling na de fixgolf) |
| 10–11 Wegennet: voorregistratie en onderzoeksmodule | ✅ |
| 12 Wegennet — beslismoment | ✅ rapport `docs/onderzoek/2026-12-08-wegennet-vervolg.md` |
| 13 Overdracht | ✅ dit document; **uitrol wacht op go** |

- **Stand:** `npm test` 957/957. Laatste codecommits `6ad88b7` (fixgolf) en `6789aa4` (validatie e2e); daarna alleen docs.
- **Lokaal vs productie:** lokaal (`main`) service worker `ht-shell-v70`; productie draait nog `7a7a1d2` met `ht-shell-v59`. In ronde 6 is
  niets uitgerold.
- **Wegennet (Task 12):** regel (I) ✘ (W1/W2 geven foute voorstellen op elke set); regel (II) ✔: W3 (± risico) 0 foute voorstellen op alle
  27 sets en minder gemist dan `c+ m1` alleen (A 1143 tegen 1286, B 102 tegen 105, C 1292 tegen 1337 checkpoints; op B en C dus maar
  een klein verschil). "W3 als steun voor m1" is een **voorstel voor de volgende ronde, ter goedkeuring**; niets van het wegennet is gebouwd.
- **Pauzeduur (Task 4):** het doel is niet gehaald; de standaard bleef Q2. Opties en cijfers: `docs/VALIDATION.md` → "Ronde 6 Taak 4" → "Opties A en B". A verkort alleen de pauzefout (T3 p95 53 → 19 s), verder verandert er niets; B doet hetzelfde én geeft ruim twee keer minder "vals aangekomen" (bv. T3 12,9 → 4,3 %), maar iets vaker "nooit aangekomen" bij een post naast het kruispunt (T3 op 25 m 3,2 → 4,8 %).

**Wacht op de gebruiker:**
1. ~~Go voor de uitrol van ronde 6~~ — gegeven en uitgerold op 2026-12-17.
2. **Keuze pauzeduur A / B / Q2** (advies: B, om het ruim twee keer kleinere aantal valse aankomsten; zie punt Pauzeduur hierboven). Omzetten = één regel `export const POST_OPTIE = …` in `server/logic/postAanwezig.js` (nu `'Q2'`).
3. **Bevestiging R10:** het einde van een postpauze is nu "laatste fix niet zeker buiten straal+10 m" in plaats van "laatste fix binnen de
   straal". Daardoor duurt de pauze ongeveer 10 s langer dan met de oude regel: post-bank mediaan fout met teken −5 → +5 s (`docs/DECISIONS.md`,
   "Ronde 6 eindreview-fixgolf"); e2e einde t.o.v. tijd binnen de straal −3..+2 s → +6..+13 s (`docs/VALIDATION.md`). Terugdraaien = één regel in `server/logic/postAanwezig.js`.
4. **Goedkeuring voorstel W3** (wegennet als steun voor m1) voor de volgende ronde.

**Geparkeerd voor de volgende ronde (uit de eindreview):**
- skew-regel voor oude wachtrij-fixes (Q10-leeftijd);
- log-koppeling van een verre QR-scan gaat op team + 5 s in plaats van op `checkpointId`;
- beheer-pop-up op 375 px: 172 px breed in plaats van 195 px;
- GPS-finish vraagt een fix ≤ 15 m van het route-einde; telefoonklasse T3 (grootste foutfactor) in bos haalt dat soms niet (in de e2e: 15,7 m) →
  finish-QR of leiding als terugval (bestaand gedrag);
- de waarschuwing "nog 2 min" komt bij de meeste patrouilles pas na vertrek;
- B4: zet een verplichte post niet ± 20–30 m van een ander checkpoint (een gewone hit telt dan als bezoek);
- flaky timingtest `test/mapmatch.test.js`;
- kaart-zoomknoppen 44 × 44 px (onder 48 px).

**Uitrol ronde 6 — uitgevoerd op 2026-12-17** (zie "Domein hike.l9j.nl en PWA" bovenaan); zo is het gedaan (volgens `docs/DEPLOY.md`):
- back-up van het volume `hike-data` (database én `osm.db`) en een `docker cp`-kopie van de database;
- image bouwen van de laatste commit op `main` vanuit een aparte worktree (zonder `references/`), `docker compose up -d`;
- `printenv` in de container: `HT_GPS_ADAPTIEF` niet gezet;
- `/api/health` ok via https://hike.l9j.nl (en `docker compose exec`); `/sw.js` toont `ht-shell-v71`; `printenv PUBLIC_URL` = `https://hike.l9j.nl`;
- op een kopie van de database: aantallen vóór = na, migraties gelukt, en **bestaande checkpoints zijn geen post**.

## Ronde 5 (2026-12-07, autonoom, subagent-driven) — af en uitgerold (2026-12-07)
Plan: `docs/superpowers/plans/2026-12-07-ronde-5-qr-risico-voorstellen-wegennet.md` (taken 1–12; eisen I1–I16; keuzes P1–P16; meetlat).
Elke taak: implementer (opus/low) → review (opus/high) → fixrondes → één commit, gepusht. Daarna eindreview over 485ff67..0c9ca68 en één fixgolf.

| Taak | Status |
|---|---|
| 1 Uitrol ronde 4 | ✅ na go, productie draait `a7b088e` (`ht-shell-v53`); zie "Ronde 4" hieronder |
| 2–3 QR bij start en finish | ✅ server, scanpagina `/scan.html`, QR-sectie in beheer (standaard uit), QR-blad, finish-code voor leiding en patrouille; "scan wint" over een GPS-start (≤ 15 min, nog geen hits) |
| 4 Landgebruik in de kaartdata | ✅ tabel `vlak` in `osm.db` (bos, heide, water, bebouwing, hoogbouw); import heel NL lokaal: 1124 MB (+355 MB), 207 s, piek 1057 MB |
| 5 Risicocheckpoints | ✅ hoog/midden-markering in beheer, +10 m straal bij "hoog" (`risicoStraal`, standaard aan); zonder `vlak` → "Risico onbekend", verder alles als voorheen |
| 6 Voorstellen na de hike (server) | ✅ m1 (Kalman), tabellen `voorstellen`, `voorstel_run`, `voorstel_zonder`, kolom `hits.bron`; oude afgeronde hikes → `overgeslagen` |
| 7 Controle voorstellen + risicostraal | ✅ rapport `docs/onderzoek/2026-12-07-voorstellen-controle.md`: `c+ m1` en `risico+ m1` halen alle zes criteria; `risicoStraal` blijft aan; `cK+ m1` (knop "Alles ≥ 90 %") faalt criterium 6 → zie advies hieronder |
| 8 Voorstellen — scherm | ✅ hikepagina: "wacht op controle", Akkoord/Afwijzen/Terugdraaien, label "na controle" (`bronLabel`), CSV-kolom `Controle` |
| 9 Uitrol fase 1 en 2 met kaartimport | ✅ na go, productie draait `7a7a1d2` (`ht-shell-v59`); kaart met `vlak` geïmporteerd; zie "Uitrol" hieronder |
| 10 Wegennet — beslismoment | ✅ rapport `docs/onderzoek/2026-12-07-wegennet-beslismoment.md`: **geen beslisregel geslaagd** |
| 11 Wegennet bouwen | ✖ **vervallen** (gevolg van Task 10) |
| 12 Overdracht | ✅ dit document |

- **Stand:** `npm test` 784/784 bij de fixgolf `0c8621d`. Service worker lokaal en in productie `ht-shell-v59`.
- **Eindreview:** "with fixes", 0 kritiek, 1 belangrijk: een akkoord op een voorstel met een vroeg passeermoment haalde live gehaalde checkpoints
  weg. Opgelost in de fixgolf: de volgorde in `statusesFrom` wordt nu ook naar onderen begrensd door live hits. Ook opgelost:
  - "scan wint" na een pauze;
  - geen nieuwe piep bij een herhaalde te vroege scan;
  - een tekst bij oude hikes zonder voorstellen;
  - een herlaadfout na snel beslissen;
  - de vrije-ruimtecheck van de kaartimport (5 GB);
  - het WSL-geheugenadvies (3 GB).
- **Beslismoment wegennet (Task 10), uitkomst:**
  - "Bouwen live" ✘. Op de volle bank haalt het alle criteria, maar het faalt op de GPX-proef (a), criterium 6; op de GPX-proef (b),
    criterium 2; en bij ± 25 % gevoeligheid (`SIGMA_M`, `BETA_M`, `P_OFF`).
  - "Bouwen als voorstelmethode" ✘: 6/7/17 foute voorstellen (bank/a/b), terwijl er 0 mogen zijn.
  - De app blijft dus bij live afstrepen + voorstellen m1. In het rapport onder "Advies" staat wat nodig is om de vraag opnieuw te stellen
    (echte proefloopdata, een HMM die bij een verschoven route niet meer vals afstreept, een nieuwe vooraf vastgelegde regel).
  - Let op: de bank heeft geen tijdgaten in de fixes. De gat-regel is daar dus nooit echt getoetst.
- **Knop "Alles met kans ≥ 90 %" (opnieuw gemeten na de eindreview):** met de huidige app-volgorde haalt 90 % alle zes criteria; strenger (95/99 %) faalt zonder risicostraal op criterium 6. Zie `docs/onderzoek/2026-12-07-voorstellen-drempel.md`. Instelbare drempel: plan ronde 6 Task 2.
- **Plan ronde 6** (posten met automatisch pauzeren, instelbare drempel, wegennet vervolg): `docs/superpowers/plans/2026-12-07-ronde-6-posten-drempel-wegennet.md`, **goedgekeurd op 2026-12-07** (inmiddels gebouwd; zie "Ronde 6" bovenaan).

**Uitrol fase 1 en 2 (Task 9), 2026-12-07 na go van de gebruiker:**
- back-up van het hele volume `hike-data` (database én `osm.db`) als tar in de scratchpad (321 MB); vrij op C: vóór de import 121 GB;
- image gebouwd van `7a7a1d2` (laatste commit op `main`, met de fixgolf; geen wegennetcode) vanuit een aparte worktree, zodat `references/`
  buiten het image blijft; container `healthy`, 0 herstarts, `HT_GPS_ADAPTIEF` niet gezet;
- kaartimport met de import-CLI in de container (zelfde code als de beheerknop "Kaartdata bijwerken"; inloggen in productie doet Claude
  niet): 386 s, `osm.db` 1124 → 1179 MB, 978.860 vlakken, kaartdatum 6 december 2026; daarna de container herstart zodat de server de nieuwe
  kaart laadt;
- controle: `/api/health` ok (lokaal en via Funnel), `/sw.js` → `ht-shell-v59`; op een kopie van de database: aantallen hikes, teams, hits en
  checkpoints vóór = na, migraties gelukt, oude afgeronde hikes `overgeslagen` (geen "wacht op controle"); QR staat bij alle hikes uit;
- risico: alleen-lezen controle met de productiekaart op de 182 checkpoints van de niet-afgeronde hikes → allemaal "midden (tussen gebouwen)",
  zoals verwacht in Abcoude. **Let op:** bestaande hikes hebben nog géén klasse opgeslagen. Die komt pas als je in beheer de kruispunten
  opnieuw berekent, een checkpoint toevoegt of verplaatst, of de hike activeert. De al actieve hike 4 "Test 2" krijgt er geen.

De risicoberekening bij het activeren duurt in een groot bos ± 1,6–1,8 s per 40 checkpoints (gemeten op de laptop); in Docker mogelijk iets langer.

**Testen op echte telefoons (ronde 5; jij bepaalt wanneer):**
- QR scannen met de gewone camera (iPhone, ook met de app op het beginscherm, en Android), als leiding en als uitgelogde patrouille;
- "scan wint" bij een te vroege GPS-start;
- finish-code op het scherm van leiding en patrouille;
- een solo-proefloop op de Speeltuin-route, daarna een replay met voorstellen (alleen aantallen in rapporten).

**Open punten (buiten het plan):**
- `gpsAdaptief` (K8, N3): aanzetten, weghalen of laten, na echte data;
- het opnieuw berekenen van voorstellen na een run met `fout` (nu meldt het scherm alleen de fout);
- productie: hike 4 "Test 2" staat nog op actief.
- Kleine punten die bewust open blijven staan in `docs/DECISIONS.md`.

**(Gebouwd in ronde 6.) Volgende functie (wens gebruiker 2026-12-07; pas ná de uitrol van ronde 5 / Task 9 plannen, nog niet bouwen): checkpoint als post met
automatisch pauzeren.**
- Leiding kan in beheer een checkpoint aanvinken als **post** (een plek waar leiding staat en patrouilles iets doen).
- Per post een keuze **"Automatisch pauzeren" aan/uit**: met "aan" pauzeert de patrouilleklok vanzelf zolang de patrouille bij de post is,
  zodat wachten bij een drukke post de looptijd niet beïnvloedt.
- De klok kent al `running ⇄ paused` (`server/logic/clock.js`); de functie bouwt daarop voort.
- Vragen voor het ontwerp (brainstorm in de planningssessie):
  - wanneer begint de pauze: GPS binnen de cirkel van de post, een QR-scan bij de post, of een tik door de postleiding;
  - wanneer stopt hij: bij het verlaten van de cirkel, door de postleiding, of na een maximale tijd;
  - wat gebeurt er bij slechte GPS of een telefoon die uitvalt bij de post;
  - ziet de patrouille dat de klok stilstaat, en hoe ziet leiding het (live paneel, uitslag, log);
  - telt een post ook als gewoon checkpoint (afstrepen, overslaanregel), en mag een post ook een punt zijn dat geen kruispunt is.

## Ronde 4 (2026-12-06/07, autonoom, subagent-driven) — af en uitgerold (2026-12-07)
Plan: `docs/superpowers/plans/2026-12-06-ronde-4-gps-nauwkeurigheid.md` (taken 1–13; eisen H1–H12; keuzes M1–M10; meetlat).
Taken 1–12 zijn gebouwd, gereviewd en gepusht; na de eindreview is één fixgolf gedaan (legenda, band 0 "5 m of beter",
telefooncheck robuust bij stilstaan, batterijmelding per 5 %, uitrolnoot `HT_GPS_ADAPTIEF`).
- **Nieuw in de app:** klokstart-fix (altijd aan, M1); telefooncheck (batterijbesparing, batterij bijna leeg, "GPS komt traag binnen")
  voor patrouille én leiding, met "Telefoon: let op" bij leiding; nauwkeurigheidskaart op een eigen pagina (`/nauwkeurigheid.html`,
  alleen leiding); adaptief afstrepen (`gpsAdaptief`) alleen zichtbaar en actief met `HT_GPS_ADAPTIEF=1` (H11: nooit in productie).
- **Onderzoek:** het eindrapport `docs/onderzoek/2026-12-07-eindrapport-nauwkeurigheid.md` bundelt alle varianten op de meetlat;
  de keuzes **N1–N10** daarin zijn het startpunt van het volgende plan.
- **Stand:** `npm test` 690/690 bij `a7b088e`.
- **Uitrol (Taak 13 = ronde 5 Task 1), 2026-12-07 na go van de gebruiker:** image gebouwd van commit `a7b088e` (aparte worktree, geen
  ronde-5-werk mee); stack even gestopt, back-up van het hele volume (`hike-backup-20261207-voor-ronde4.tgz`, 321 MB incl. `osm.db`, in de
  scratchpad van de sessie — zet hem over naar een vaste plek als je hem wilt bewaren) en een `docker cp`-kopie van de database; daarna
  `docker compose up -d --build`. Healthy, `printenv HT_GPS_ADAPTIEF` leeg, log `Nauwkeurigheidskaart: 2 hike(s) verwerkt in 459 ms`,
  `/api/health` ok (lokaal en Funnel), `/sw.js` → `ht-shell-v53`, `/nauwkeurigheid.html` laadt. Aantallen vóór = na (hikes 4, teams 71,
  checkpoints 353, fixes 7832, hits 199, clock_events 26, corrections 4, alerts 4, action_log 152); nieuw: `nk_cel` 142, `nk_hike` 2.
  Tailscale/Funnel en `osm.db` niet aangeraakt. Niet gecontroleerd: inloggen als leiding/patrouille in productie (geen wachtwoord ingevuld);
  de telefooncheck zit wel in de geserveerde `patrol.js`.
- **Testen op echte telefoons** (eindrapport N9 en plan Taak 2/13):
  - klokstart met slechte GPS (start niet te vroeg of te laat);
  - telefooncheck op minstens één iPhone en één Android, patrouille én leiding (zie de tabel "Telefoontest telefooncheck" hieronder);
  - de kaartpagina `/nauwkeurigheid.html` (legenda, tikken op een vak, schakelaar gemeld/gemeten) op 375 px;
  - een proefloop op de Speeltuin-route met 2–3 telefoons van verschillende klassen, daarna replay en het achteraf-voorstel (alleen aantallen in rapporten);
  - QR scannen met de gewone camera op iPhone en Android;
  - locatie met het scherm uit / telefoon in de zak: hoe groot zijn de gaten echt?

## Ronde 3 (2026-12-05, autonoom, subagent-driven)
Plan: `docs/superpowers/plans/2026-12-05-verbeteringen-ronde-3.md` (taken 1–13; eisen G1–G13; keuzes L1–L9), alle DoD afgevinkt.
Elke taak: implementer (opus/low) → review (opus/high) → fixrondes met herreview → één commit, gepusht. Daarna eindreview over alles + één fixgolf (`81707c8`).

| Fase | Status |
|---|---|
| Tests | ✅ `npm test`: 560 tests, 560 geslaagd |
| Simulator | ✅ `--scenario grondig` met 4 teams zonder fouten; wedstrijdrun 100 patrouilles met meldingen, 5 losse stops + "Stop alle": gestopte patrouilles strepen niets meer af; burst van 100 telefoons `/status` p95 229 ms, `/naar-finish` p95 284 ms; event-loop p95 ≤ 44 ms, geen blokkade > 1 s |
| Validatie | ✅ G1–G13 op 375 px in de browser — `docs/VALIDATION.md` → "Ronde 3 (2026-12-05)"; QR-blad als PDF voor 8/12/15/20 per A4 (19/13/10/8 pagina's bij 150 patrouilles) |
| Eindreview | ✅ "with fixes": 0 kritiek, 1 belangrijk (alleen documentatie, zie bekende punten), kleine punten in één fixgolf opgelost, herreview schoon |
| Uitrol | ✅ back-up `hike-backup-20261205-1731-voor-ronde3.tgz` (repo-map, git-ignored, 321 MB incl. `osm.db`), image herbouwd, `docker compose up -d`, healthy; `/api/health` via de Funnel → `{"ok":true}`; service worker `ht-shell-v44` |
| Productiedatabase | ✅ geen schemawijziging; aantallen op een `docker cp`-kopie vóór = na (hikes 4, teams 61, checkpoints 353, fixes 7831, hits 199, klokevents 20, correcties 3, meldingen 4, action_log 137). Lokale kaartdata (`osm.db`) is blijven staan, niet opnieuw geïmporteerd |

**Status per taak:** 1 QR-blad in vaste A4-pagina's, standaard 15, keuze 8/12/15/20 · 2 focus terug op Naam · 3 aanwijzing "Meer dan 6
patrouilles?" met link · 4 wedstrijdmodus omzetten met patrouilles (alleen concept, na vraag met het aantal) · 5 kaartdata met gegevens- én
ophaaldatum · 6 menuknop neutraal, geluid vrij bij eerste aanraking · 7 "Wie ben jij?"-pil · 8 meldingen in de wedstrijdmodus alleen in het
meldingenscherm, sorteren · 9 na stop door leiding niets meer afstrepen + live route naar de finish · 10 power-up-sleutel robuust ·
11 "Alle aanzetten" ook gewone modus, logteksten, één naamhulp · 12 uitleg geavanceerde instellingen · 13 eindvalidatie en uitrol — **allemaal ✅**.

**Let op in productie:** hike 4 "Test 2" staat nog op **actief** (6 uitgezette teams, geen locaties) en hike 3 is een concept met 50
patrouilles. Rond "Test 2" af als je hem niet meer nodig hebt; zolang hij actief is kun je geen andere hike activeren.

**Testen op echte telefoons (ronde 3, kon niet in de ingebouwde browser):**
- QR-blad printen op een echte printer met **elke keuze (8, 12, 15, 20 per A4)**, zowel "Werkelijke grootte" als "Aanpassen aan pagina";
  knippen en scannen met een telefooncamera, ook een code in een hoek. Sinds de fix na ronde 3 is het QR-symbool bij elke keuze
  ≥ 33 mm op werkelijke grootte en nog ≥ 31 mm bij "Aanpassen aan pagina" (getest met 93 %; A4 op Letter is ± 94 %, met een brede printerrand ± 90 %); pas onder
  ± 90 % schaal zakt hij onder 30 mm. Controleer dit toch één keer op een echte printer.
  **Na de fix "geen afgesneden rij"** is elk blok 184 × 250 mm, zodat het ook past met Letter-papier en marges van 12,7 mm: controleer dat het aantal
  bladen klopt (150 codes bij 15 per A4 = 10 bladen), dat de onderste rij niet naar een volgend blad gaat en dat het laatste blad niet leeg is. Probeer
  dit ook met Firefox, Safari en vanaf een telefoon, en één keer met Letter als papierformaat. Scan bij 15 en 20 per A4 ook een vak met een naam van twee regels
  met een echte telefoon (de naam staat ± 1,8 mm van het symbool). Gaat het printen tóch mis, noteer dan browser, apparaat, papierformaat en
  marge-instelling: de oorzaak is alleen nagebootst (Letter + 12,7 mm), niet in de echte omgeving gevonden. De echte printer blijft de eindtoets.
  **Nieuw: de QR heeft nu het app-logo in het midden** (foutcorrectie H). Scan daarom extra goed met een paar telefoons, ook een ouder toestel.
- Route naar de finish **buiten met echte GPS**: patrouille stoppen (los en "Stop alle"), kaart opent vanzelf, afstand/minuten lopen mee,
  route ververst als je afwijkt, "Hervat" haalt de route weg, na "Hike afronden" blijft de laatste route staan. Ook met de live kaart uit.
- "Wie ben jij?"-pil op **iPhone en Android** (leiding en patrouille): Later → pil, tik → vraag terug, opslaan → pil weg.
- Geluid: menuknop blijft neutraal; na de eerste aanraking (ook slepen van de kaart) staat er "Geluid aan" en klinkt een melding (iOS en Android).
- Wedstrijdmodus met veel telefoons: geen pop-ups voor meldingen en aankopen, hoogstens één piep per 30 s, sorteren "Per patrouille".
- Power-up met een slechte verbinding: twee keer tikken / opnieuw proberen / herladen geeft één straf; herhaald antwoord "Dit had je om … al gekocht".
- Teams invoeren met alleen het toetsenbord op een telefoon (naam, Enter, volgende naam).
- **Na ronde 3, niet uitgerold:** schakelaar "Afstrepen aanpassen aan de GPS" (`gpsAdaptief`, standaard uit). Eerst de vergelijking op echte
  hikes (opdracht E); daarna buiten testen met een slechte en een goede telefoon naast elkaar: geen extra hits op paden naast het kruispunt.

**Bekende punten ronde 3 (bewust open; details in `docs/DECISIONS.md`):**
- **Adaptief afstrepen (`gpsAdaptief`, standaard uit) — gebouwd en getest, NIET uitgerold; wacht op een besluit van de gebruiker.**
  Vergelijkingstest: `scripts/vergelijk-adaptief.js` (± 46 min), uitkomst in `docs/VALIDATION.md`. Open punten vóór een eventuele uitrol:
  (1) een "van de route"-reeks die door de tijdgrens voor onzekere fixes is beëindigd, komt terug na één zekere fix buiten de route
  (`server/logic/offRoute.js`, sinceAt valt dan terug op de oude fix; geen echte schade, wel een te hoge minutenteller);
  (2) bijstellen volgens de test: routematch niet adaptief, of k 0,5 (minder vals afstrepen); (3) klokstart als cp 0 net buiten de startcirkel ligt.
- **GPS-overzicht, heel slechte GPS:** is de p90 boven ± 50 m, dan adviseert beheer een marge boven 25 m en waarschuwt het daar meteen
  tegen (kruispunten naast de route). Komt bij de echte metingen (p90 ± 18 m) niet voor. De grens van 3 patrouilles telt teams per hike;
  drie kleine hikes met steeds dezelfde ene patrouille tellen dus als 3.
- **Stop per ongeluk:** checkpoints die een patrouille passeert tussen een stop en "Hervat" of "Stop alle ongedaan maken" tellen niet
  mee (ze komen op "overgeslagen"). Na "Hervat" is dat de bedoeling (L9), na ongedaan maken van een vergissing niet. Zet zo'n checkpoint
  dan in het teampaneel met de hand op gehaald.
- Na "Hike afronden" ziet een patrouille dat binnen ± 30 s (geen live bericht naar teams). Is de hike afgerond voordat de telefoon ooit
  een route ophaalde, dan ziet ze "Deze hike is niet actief" in plaats van een route (alternatief "route tot 3 uur na afronden" niet gekozen).
- De server accepteert twee teams met dezelfde naam (gewone modus).
- Na omzetten van de wedstrijdmodus zien andere open beheerschermen de lege lijst pas na herladen.
- "Kaartdata bijwerken" is in de browser niet echt geklikt (± 1,4 GB); de meldingen zijn getest met een nagebootste Geofabrik-server.
- Archief in de wedstrijdmodus: "Team 12 verwijderd" i.p.v. "Patrouille 12"; correcties staan live en in het archief in iets andere notatie.

## Ronde 2 (2026-12-05, autonoom, subagent-driven)
Plan: `docs/superpowers/plans/2026-12-05-uitbreidingen-ronde-2.md` (taken 1, 1b, 1c, 2–17; eisen F1–F23; keuzes K1–K10), alle DoD afgevinkt.
Elke taak: implementer (opus/low) → review (opus/high) → fixrondes → één commit, gepusht. Daarna eindreview over alles + één fixgolf (`42c7797`).

| Fase | Status |
|---|---|
| Tests | ✅ `npm test`: 537 tests, 537 geslaagd |
| Simulator | ✅ `--scenario grondig` met 4 en 6 teams zonder fouten; wedstrijdrun 100 patrouilles: event-loop p95 ≤ 28 ms, `/live` p95 468 ms |
| Validatie | ✅ F1–F23 op 375 px in de browser, geen ❌ — `docs/VALIDATION.md` → "Ronde 2 (2026-12-05)" |
| Eindreview | ✅ "ready to deploy"; 7 kleine punten opgelost in één fixgolf, rest als bekend punt (zie onder) |
| Uitrol | ✅ back-up `hike-backup-20261205-0857.tgz` (repo-map, git-ignored), image herbouwd, `docker compose up -d`, healthy; `/api/health` via de Funnel → `{"ok":true}` |
| Productiedatabase | ✅ migratie eerst getest op een verse kopie, daarna in productie: aantallen per tabel en per hike vóór = na (hikes 3, teams 6, alleen nieuwe lege tabellen erbij); herbouw `teams` (K1): 6 teamrijen identiek (id, naam, kleur, code), `foreign_key_check` leeg. Afgeronde hike 2: geen contacten meer, leidingnamen op 2181 leidinglocaties gewist (locaties blijven) |
| Lokale kaartdata | ✅ Nederland (Geofabrik, gegevens van 4 december 2026) geïmporteerd in `/app/data/osm.db` (806 MB, 5,5 min); server logt "Lokale kaartdata: Nederland, bijgewerkt op 2026-12-04". Kruispunten van de Speeltuin-route in de container zonder netwerk: 91 in 0,1 s. Bijwerken: Beheer → "Kaartdata bijwerken" (elke paar weken, niet vlak vóór een hike) |

**Status per taak:** 1 kaartdata ophalen met voortgang + duidelijke fout · 1b onderzoek lokaal wegennet (go: eigen import) ·
1c lokaal wegennet Nederland (`osm.db`, knop "Kaartdata bijwerken") · 2 meldingen met kruisje, 30 s · 3 één menuknop, "Archief" ·
4 info-icoontjes in eenvoudige taal · 5 vaste volgorde, geen dubbele naam · 6 volgmodus navigeren · 7 archief-spoor met tijdlijn en
afspeelsnelheid · 8 archief alleen-lezen + persoonsgegevens wissen bij afronden · 9 niet-aangemelde patrouilles uitzetten + wachtscherm ·
10 live kaart voor patrouilles als instelling · 11–12 power-ups · 13 chat · 14 zes kleuren (oranje, paars) + herbouw `teams` ·
15 wedstrijdmodus aanmaken (tot 150, QR-blad 8 per A4) · 16 wedstrijdmodus live/teams/archief · 17 eindvalidatie en uitrol — **allemaal ✅**.

**Testen op echte telefoons (ronde 2, kon niet in de ingebouwde browser; ✅ = door jou getest op 2026-12-05):**
- ✅ getest op een echte telefoon (2026-12-05) — Volgmodus (navigeren) met echte GPS, ook knijpzoomen tijdens volgen en "Volg mij" na verslepen.
- Power-ups onderweg, ook met een trage verbinding (één keer straftijd, ook bij twee keer tikken of opnieuw proberen).
- ✅ getest op een echte telefoon (2026-12-05) — Chat: berichten en meldingen op de patrouilletelefoon, typen met het toetsenbord open op een iPhone.
- Wachtscherm: patrouille meldt zich aan vóór de start → gaat vanzelf verder als je de hike activeert.
- QR-blad printen op een echte printer (standaard 15 per A4, ook 8, 12 en 20 proberen; knippen, scannen; printdialoog "Aanpassen aan pagina" en "Werkelijke grootte").
- 6 kleuren buiten in de zon (oranje/rood, paars/blauw uit elkaar te houden) en de kleine vakjes bij 5–6 patrouilles.
- ✅ getest op een echte telefoon (2026-12-05) — "Deel mijn locatie", meldingen die na 30 s verdwijnen, info-pop-ups, scrollen bij correcties op een iPhone.
- Service worker: geen registratiefout, offline herladen werkt (cache nu `ht-shell-v44`, na ronde 3).
- Wedstrijdmodus met 100+ echte telefoons (of zoveel als je hebt): kaart, Teams-lijst, zoeken op nummer.
- Teampop-up op de leidingkaart past volledig in beeld.

**Bekende punten (bewust open; details in `docs/DECISIONS.md`):**
- ~~Power-up-sleutel gewist bij 5xx / overleeft herladen niet~~ — opgelost in ronde 3 (Taak 10).
- ~~"Alle aanzetten" alleen in de wedstrijdmodus; "12: Gehaald"; ruwe tekst `team.enable-all`~~ — opgelost in ronde 3 (Taak 11).
- Leidingnamen blijven na afronden in de logboekvelden (wie deed welke correctie of klokactie); telefoonnummers, contacten en chat worden gewist.
- `/live` met 100 patrouilles: p95 ± 0,5 s (doel gehaald, weinig marge op deze pc).

## Uitbreidingen na eerste hike (2026-12-04, autonoom, subagent-driven)
Plan: `docs/superpowers/plans/2026-12-04-uitbreidingen-na-eerste-hike.md` (17 taken, eisen E1–E17), alle DoD afgevinkt.
Elke taak: implementer (opus/low) → review (opus/high) → fixrondes → één commit, gepusht. Daarna eindreview over alles + één fixgolf.

| Fase | Status |
|---|---|
| Tests | ✅ `npm test`: 387 tests, 387 geslaagd |
| Simulator | ✅ `--scenario grondig` op de demoroute zonder fouten |
| Validatie | ✅ E1–E17 op 375 px in de browser: geen ❌; ⚠️ alleen wat een echte telefoon vraagt (zie hieronder) — `docs/VALIDATION.md` |
| Eindreview | ✅ "ready to deploy" na één fixgolf (meldingen robuust, plausibiliteit "over de weg", pop-up op mobiel) |
| Uitrol | ✅ image herbouwd, `docker compose up -d`, healthy; `/api/health` via de Funnel → `{"ok":true}` |
| Productiedatabase | ✅ gemigreerd (additief): hikes 3, teams 6, checkpoints 171, fixes 7804, hits 199, klokevents 16, meldingen 4, action_log 88 — vóór en na gelijk. Back-up vooraf: `data/backups/hike-backup-20261204-2218-voor-uitbreidingen.tgz` (git-ignored; terugzetten: `docs/DEPLOY.md` §4) |

**Status per taak:** 1 startstraal + terugval-start · 2 melding "buiten de route" + `migrate(db)` · 3 Stop alle met ongedaan maken ·
4 geluidsknop · 5 Deel mijn locatie bewaard · 6 sluiten bij tik erbuiten · 7 datumveld · 8 naam + telefoon bij inloggen ·
9 pop-up met belknop · 10 teamkleur → team, Google Maps, route op de kaart · 11 patrouillekaart · 12 routetechniek als checkpoint ·
13 checkpointkleuren volgen de tijdlijn · 14 gelopen afstand · 15 spike map matching (go met voorwaarden) · 16 spoor en afstand
over de weg · 17 eindvalidatie en uitrol — **allemaal ✅**. Replay van hike 2 (kopie): over de weg Blauw 2145, Rood 4688, Groen 2900 m
(gefilterde GPS 2311 / 4171 / 2518 m); elk team liep ~50 % van de geplande route.

**Testen op echte telefoons (kon niet in de ingebouwde browser):**
- ✅ getest op een echte telefoon (2026-12-05) — Bellen vanuit de pop-up (naam + nummer van team of leiding).
- ✅ getest op een echte telefoon (2026-12-05) — "Route hierheen" (Google Maps) en "Route op deze kaart" met je eigen GPS; pop-up na tik op een teamkleur volledig in beeld (375 px).
- Patrouillekaart (tab Kaart) met echte GPS: alleen eigen stip en eigen spoor.
- ✅ getest op een echte telefoon (2026-12-05) — Geluidsknop aan/uit en daadwerkelijk geluid bij een melding.
- ✅ getest op een echte telefoon (2026-12-05) — Locatietoestemming en "Deel mijn locatie": na echt herladen blijft hij aan; bij geweigerde toegang gaat hij uit.
- ✅ getest op een echte telefoon (2026-12-05) — Datumveld in Beheer op een iPhone.
- ✅ getest op een echte telefoon (2026-12-05) — Routetechniek-marker op een echte route (de demoroute heeft geen routetechnieken).

**Bekende punten (bewust open, details in `docs/DECISIONS.md` → "Eindreview"):**
- **Beslissing voor jou: bewaartermijn contactgegevens.** Namen en telefoonnummers (ook van patrouilleleden, minderjarigen) blijven
  onbeperkt in de tabel `contacts`; leidingcontacten blijven ook na verwijderen van een hike. Kies een termijn (bv. wissen x dagen na afronden).
- Het wegennet (Overpass) wordt per hike één keer opgehaald en bewaard; bij de eerste `/results` of `/live` na de uitrol toont de afstand
  nog "GPS" tot het binnen is. Overpass was op 2026-12-04 slecht bereikbaar (alle drie de endpoints soms fout) → dan blijft het GPS-afstand.
- "Over de weg" valt per team terug op GPS-afstand als > 15 % van het spoor geen weg binnen 30 m heeft (kompasroute, veld) of de
  weg-afstand > 1,25 × de GPS-afstand is. In de eerste paar honderd meter kan de live afstand daardoor wisselen tussen "weg" en "GPS".
- Gelopen afstand: gaten in het spoor (telefoon in slaap) tellen als rechte lijn → onderschat; heel lang stilstaan met slechte GPS
  telt een paar tientallen meters mee.
- "Buiten de route" blijft melden voor een team dat buiten de route staat en geen fixes meer stuurt.
- Simulator met `--speed` > ~4 loopt sneller dan de sprongdrempel (6 m/s): de afstand op de leidingkaart is dan te laag (verwacht).

## Eindstatus (development-sessie, autonoom uitgevoerd)
| Fase | Status | Document |
|---|---|---|
| Brainstorm / ontwerp | ✅ afgerond en goedgekeurd | `docs/superpowers/specs/2026-12-02-hike-tracker-design.md` |
| Bouwplan | ✅ alle 25 taken af; DoD afgevinkt (behalve "echte route", wacht op jou) | `docs/superpowers/plans/2026-12-02-hike-tracker.md` |
| Development | ✅ Task 1–25 af, elke taak gereviewd (spec + kwaliteit) + eindreview over alles | git log op `main` |
| Tests | ✅ `npm test`: 265 tests, 265 geslaagd | `test/` |
| Validatie | ✅ 94 spec-eisen: 81 ✅, 13 ⚠️ (vooral: alleen op echte telefoon te testen), 0 ❌ | `docs/VALIDATION.md` |
| Beslissingen | ✅ alle zelfstandige keuzes vastgelegd | `docs/DECISIONS.md` |
| Uitrol | ✅ Docker-stack `hike-tracker` draait **healthy** op 127.0.0.1:3000, gebouwd vanaf de definitieve code; `https://homebound.duiker-fahrenheit.ts.net/api/health` → `{"ok":true}` | `docs/DEPLOY.md` |

**Status per taak:** 1 basis+health · 2 geo · 3 GPX · 4 OSM-graaf · 5 kruispunten · 6 afstrepen/overslaan · 7 klok ·
8 meldingsregel · 9 database · 10 inloggen · 11 hikes/teams-API · 12 GPX-upload/checkpoint-editor-API · 13 locaties/realtime ·
14 tijdbediening/correcties · 15 meldingenloop · 16 resultaten/export · 17 demoroute Abcoude + simulator · 18 frontend/PWA ·
19 patrouillescherm · 20 live kaart · 21 teampaneel/meldingen · 22 beheer · 23 geschiedenis · 24 Docker/DEPLOY · 25 eindvalidatie — **allemaal ✅**.

**Belangrijkste inhoudelijke bijsturingen tijdens de bouw** (details in `docs/DECISIONS.md`):
- Kruispuntdetectie robuuster gemaakt op echte OSM-data (best passende arm, gesplitste rotondes, stoepen/oversteekplaatsen tellen niet als zijarm).
- Afstrepen gebruikt nu **routevoortgang** (map matching): een checkpoint op een later routedeel dat vlakbij ligt (heen-en-terug, lus) telt niet meer te vroeg; rotonde-checkpoints worden gehaald via straal + afstand tot route. Getest met GPS-ruis 3–8 m op de demoroute.
- Extra hike-instellingen (onder "Geavanceerd" in Beheer): `maxSpeedMps`, `progressSlackM`, `progressWindowM`.
- "Hervat na Stop" vanuit pauze telt de tussentijd als pauze; "Hervat alle" heropent geen gefinishte teams.
- QR-code leidt nu naar `/?code=…` (werkt ook op een telefoon met een oude sessie).

## Bospad toegepast (2026-12-03)
Het design system "Bospad" (`DESIGN.md`, `docs/design-system/`) is in 8 taken op de hele app toegepast
(plan: `docs/superpowers/plans/2026-12-02-bospad-toepassen.md`). Gedrag, ids, API-aanroepen en aria-semantiek zijn gelijk gebleven.
- **Wat er veranderde:** Dag-thema op inloggen, leiding, beheer, geschiedenis en hike-detail; Nacht-thema altijd op het patrouillescherm.
  Eigen lettertypen uit `public/fonts/` (Young Serif, Atkinson Hyperlegible Next/Mono), iconen als inline SVG, teamschijven met letter
  (R/G/B/Gr), checkpointmarkers en -raster in de nieuwe stijl, tikdoelen ≥ 48px. Oude kleuren en ongebruikte CSS zijn weg;
  elke pagina laadt `/css/bospad.css` als eerste eigen stylesheet, daarna `app.css` (+ pagina-CSS). Service worker: `ht-shell-v8`.
- **CSS opnieuw genereren** na een wijziging in `docs/design-system/tokens.json`, `components/bundle.css`, iconen of fonts:
  `node docs/design-system/tools/export-app.mjs` (schrijft `public/css/bospad.css`, `public/fonts/`, `public/js/shared/icons.js` en `bos.js`;
  nooit met de hand bewerken), daarna `node docs/design-system/tools/build.mjs` en `node docs/design-system/tools/showcase.mjs` voor de
  previews/showcase. `test/design.parity.test.js` faalt als iets niet opnieuw gegenereerd is. Voeg je een bestand toe aan de SHELL in
  `public/sw.js`, verhoog dan de cacheversie.
- **Wat nog bij jou ligt:** Docker-image opnieuw bouwen en `docker compose up -d` om Bospad op poort 3000 / de Funnel te zetten;
  offline-check op een echte telefoon (service worker `ht-shell-v10` actief, vliegtuigmodus, herladen toont inloggen/patrouille met de juiste
  lettertypen — in de ingebouwde browser van de Claude-app kan geen service worker draaien); en de bewust open gelaten punten:
  markerdichtheid bij overzichtszoom (44px-markers overlappen), teamkaartknoppen die op een telefoon over twee regels lopen,
  witrand (stille zone) van de QR-code (serverwijziging), het `<details>`-menu op het leidingscherm dat niet sluit bij klikken
  buiten/Escape, de kopstructuur van hike.html, lange teamnamen die op een telefoon worden afgekapt zonder manier om ze volledig te zien, en hike.html die „Laden…" blijft tonen bij een onbekend hike-id.

## Wat jij nu moet doen (zie ook `docs/VALIDATION.md` → "Acties voor de gebruiker")
1. **Test met echte telefoons (iOS + Android) via `https://homebound.duiker-fahrenheit.ts.net`**: QR scannen, locatietoestemming, scherm-aan, offline buffer. Meet de nauwkeurigheid (Beheer toont "GPS-nauwkeurigheid (laatste 3 hikes)" met advies, na de eerste afgeronde hike) en stel de afstreepstraal bij.
2. **Leidingcode**: staat in `.env` in de projectmap (niet in git). Wijzigen kan daar; daarna `docker compose up -d` (zie DEPLOY §1). `TOKEN_SECRET` staat in hetzelfde bestand — niet delen.
3. **Echte route kiezen**: GPX uploaden in Beheer, kruispunten controleren op de luchtfoto, en de route als extra testfixture laten toevoegen (open DoD-punt Task 25).
4. **Dag van de hike**: volg de checklist in `docs/DEPLOY.md` §7 (incl. controleren dat de QR-URL met `https://homebound…/?code=` begint en dat alle teams na vertrek op *Loopt* staan).
5. Overpass (kaartdata) was vandaag af en toe onbereikbaar (502): bij een fout later opnieuw "Kruispunten berekenen" of checkpoints handmatig plaatsen.
6. Een paar kleine restpunten staan als "Bekende beperkingen" in `docs/VALIDATION.md` (o.a. parkeerplaatsingangen tellen als kruispunt; vrijliggende fietspaden geven soms twee checkpoints naast de weg — in de editor te verwijderen/verplaatsen).

## Oorspronkelijke stand vóór development

## Belangrijkste besluiten (en waarom)
- **PWA met Screen Wake Lock** voor patrouilles i.p.v. native app/Traccar. Een website kan geen locatie
  doorgeven als het scherm uit is; voor een hike van ~1,5 uur is "scherm aan laten" acceptabel.
- **Eén Node.js-server + SQLite + Socket.IO**, frontend vanilla JS + Leaflet, geen build-stap.
- **Kruispunten = exacte OpenStreetMap-knopen** waar de route doorheen gaat met ≥1 geldige zijarm;
  opritten/privé-wegen/privéterrein tellen niet mee. Leiding kan bijsturen in een editor.
- **Afstreepstraal 15 m** standaard (5–50 m instelbaar), afstrepen op het lijnstuk tussen metingen.
- **Overslaanregel**: overgeslagen checkpoints worden goedgekeurd na 3 opeenvolgende gehaalde;
  nieuw gat vóór die 3 → eerdere overgeslagen afgekeurd.
- **Tijdmeting** per team (auto-start bij vertrek van startpunt, auto-finish bij eindpunt, handmatig
  start/pauze/hervat/stop, correcties met reden). Patrouille ziet alleen gemeten tijd.
- **Hikes als sessies** (concept → actief → afgerond, max. één actief) met geschiedenispagina en export.
- **Hosting op deze pc** in een eigen Docker Compose-stack, publiek via **Tailscale Funnel**
  (Tailscale op deze pc, naam `homebound`). **Funnel is actief** sinds 2026-12-02:
  `https://homebound.duiker-fahrenheit.ts.net` → `http://127.0.0.1:3000`. Tot de stack draait (Task 24) geeft die URL een 502.

## Werkafspraken voor de development-sessie
- **Validatie gebeurt door Claude, niet in Docker.** Claude test met `npm test`, lokaal
  `PORT=3001 node server/index.js`, `scripts/simulate.js` en de ingebouwde browser.
- **Docker mag Claude wel gebruiken om de stack op te zetten** (bouwen, starten, status/logs) in Task 24.
  Publiek zetten via Tailscale Funnel pas na bevestiging van de gebruiker.
- **Kruispunten worden getest met een demoroute door Abcoude** (gegenereerd over echte OSM-paden,
  Task 17) met 9 scenario's: dorpskern, opritten/privé, rotonde, brug/onderdoorgang, heen-en-terug,
  buitengebied, mix van wegtypes, oversteek doorgaande weg, rondroute. Simulator-scenario `grondig`
  test overslaan/goedkeuren/afkeuren, slechte GPS, offline buffer en meldingen.
- **Uitvoering: subagent-driven** (gekozen). Development door subagents met **Opus 5.5 op effort low**,
  controle door reviewer-subagents met **Opus 5.5 op effort high**.
- Elke taak heeft een DoD in het plan; pas af als alles aantoonbaar is afgevinkt.
- Na elke taak: commit + push naar GitHub.

## Omgeving (gecontroleerd op 2026-12-02)
- Windows 11, Node 24.22, npm 11.19, git 2.56, Docker Desktop 29.8 (voor de productiestack, niet voor validatie).
- Repository: https://github.com/lucaderooij/hike-tracker (privé), branch `main`.

## Zo start je de development-sessie
**Actueel:** ronde 6 is af en gepusht, maar niet uitgerold. De volgende sessie begint bij "Ronde 6" bovenaan → "Wacht op de gebruiker"
(uitrol na go, en de vier beslissingen) en "Startpunt volgende sessie".
Ronde 6 (plan `docs/superpowers/plans/2026-12-07-ronde-6-posten-drempel-wegennet.md`) is gebouwd op 2026-12-07/08; gestart met `docs/superpowers/plans/2026-12-07-startprompt-ronde-6.md`.
Ronde 5 (plan `docs/superpowers/plans/2026-12-07-ronde-5-qr-risico-voorstellen-wegennet.md`) is af en uitgerold op 2026-12-07; gestart met `docs/superpowers/plans/2026-12-07-startprompt-ronde-5.md`.
Ronde 4 (plan `docs/superpowers/plans/2026-12-06-ronde-4-gps-nauwkeurigheid.md`) is gebouwd; gestart met `docs/superpowers/plans/2026-12-06-startprompt-ronde-4.md`.
Ronde 3 (plan `docs/superpowers/plans/2026-12-05-verbeteringen-ronde-3.md`) is af en uitgerold op 2026-12-05.
Ronde 3 is gestart met de prompt uit `docs/superpowers/plans/2026-12-05-startprompt-ronde-3.md`.
Ronde 2 is af en uitgerold (2026-12-05).

Eerdere rondes werden gestart met:

> Lees `docs/HANDOVER.md`, de spec en het plan. Voer het plan uit vanaf Task 1 met
> superpowers:subagent-driven-development. Gebruik voor implementer-subagents model opus met effort low,
> en voor reviewer-subagents (per taak en de eindreview) model opus met effort high.
> Vink per taak de DoD af en push na elke taak.

## Telefoontest telefooncheck (ronde 4 Taak 2)
Doe dit op echte telefoons, buiten, met een actieve testhike. Loop telkens ± 3 minuten (> 100 m) met de pagina open.

| Telefoon | Wie | Instelling | Verwacht |
|---|---|---|---|
| Android (Chrome) | patrouille | batterijbesparing uit, batterij > 20 % | checklist vóór "Start tracking"; geen meldingen; leiding ziet geen "Telefoon: let op" |
| Android (Chrome) | patrouille | batterijbesparing aan | als de GPS trager wordt: "Je locatie komt traag binnen…"; bij ≤ 20 % en niet laden: "Je batterij is bijna leeg (x %)…"; leiding ziet "Telefoon: let op" met reden, 5 min na de laatste vlag weg |
| iPhone (Safari) | patrouille | energiebesparingsmodus uit | geen meldingen (geen Battery API, geen fout) |
| iPhone (Safari) | patrouille | energiebesparingsmodus aan | "Batterijbesparing staat misschien aan…" (± 30 beelden/s); evt. ook "traag" |
| Android en iPhone | leiding | "Deel mijn locatie" uit, geen route | geen checklist, geen meldingen |
| Android | leiding | "Deel mijn locatie" aan, besparing aan / uit | checklist bij aanzetten; meldingen als bij de patrouille (aan) of geen (uit); andere leiding ziet "Telefoon: let op" in de pop-up |
| iPhone | leiding | "Deel mijn locatie" aan of route op de kaart, energiebesparing aan / uit | "staat misschien aan" bij aan; niets bij uit |

Ook controleren: scherm even uit of andere app → bij terugkomst geen "traag" door die pauze.

## Open punten / acties voor de gebruiker
- Zie bovenaan "Ronde 6" → "Wacht op de gebruiker" (uitrol na go en de vier beslissingen).
- ✅ Bevestigd: max. 6 patrouilles (ronde 2; wedstrijdmodus tot 150); "Hervat na Stop" telt de tussenliggende tijd mee.
- ✅ Tailscale Funnel aangezet en goedgekeurd.

## Subagent-driven of alles in één sessie?
| | Subagent-driven | Native (één sessie) |
|---|---|---|
| Wie bouwt | Per taak een nieuwe agent met alleen spec + die taak | Eén sessie bouwt alle 25 taken achter elkaar |
| Controle | Na elke taak checkt een aparte reviewer tegen spec en DoD, vóór de volgende taak | Pas aan het eind één review over alles |
| Context | Elke agent begint fris; geen ruis van 24 eerdere taken | Context groeit en wordt samengevat; details van eerdere taken vervagen |
| Kosten/tijd | Hoger (elke taak en review leest opnieuw in) | Lager en sneller |
| Fouten | Vroeg gevonden, vóórdat latere taken erop bouwen | Laat gevonden; een fout in Task 5-8 kan doorwerken in 13-25 |

**Advies: subagent-driven**, omdat de kern (kruispunten, overslaanregel, klok) vroeg in het plan zit en
alles daarna erop bouwt, en omdat de DoD per taak dan door een onafhankelijke reviewer wordt gecontroleerd
in plaats van door dezelfde sessie die het bouwde.

## Autonoom werken (gebruiker is urenlang niet bereikbaar)
De development-sessie werkt **zelfstandig door tot Task 25 af is**. Uitgangspunt: zelf beslissen, vastleggen,
doorgaan. Vraag de gebruiker alleen om input als het **uiterst nodig** is.

**Wel stoppen en vragen (alleen dan):**
1. Er zijn geheimen, wachtwoorden, betaalgegevens of accounts van de gebruiker nodig.
2. Een actie is onomkeerbaar of raakt iets buiten deze repo: data van de gebruiker verwijderen,
   force-push/geschiedenis herschrijven, Tailscale/Funnel of systeeminstellingen wijzigen,
   de repo publiek maken.
3. Een spec-eis blijkt onmogelijk én elk alternatief verandert duidelijk wat leiding of patrouilles zien of doen.
4. Alle resterende taken zijn geblokkeerd (na ≥ 3 verschillende oplossingspogingen per blokkade).
   Bij één geblokkeerde taak: eerst doorgaan met taken die er niet van afhangen.

**Niet stoppen, maar zelf oplossen en vastleggen in `docs/DECISIONS.md`:**
- Onduidelijkheden in spec of plan → kies wat het beste past bij de bedoeling van de spec (§1 en anti-doelen).
- Reviewer vindt een probleem → laat de implementer het fixen en opnieuw reviewen; spec-twijfel → beslissen + loggen.
- Externe dienst (Overpass) faalt → opnieuw proberen met backoff, alternatieve endpoint
  (`https://overpass.kumi.systems/api/interpreter`), of later in de taak opnieuw.
- Testscenario in Abcoude niet te vinden → dichtstbijzijnde alternatief kiezen, loggen.

**Usage-limits:** een geplande watchdog (elke 20 min) stuurt de development-sessie "Watchdog: … ga verder" als die > 15 min stilstaat terwijl het plan niet af is; de sessie controleert dan git status en DoD-vinkjes, herstart afgebroken subagents (zelfde model/effort) en werkt door. Commit + push na elke taak beperkt werkverlies.

**Formaat `docs/DECISIONS.md`:** per beslissing: datum/tijd, taak, beslissing, reden, verworpen alternatief,
"terugdraaien = …". De gebruiker leest dit bestand na terugkomst.

**Bij het einde (of als een stopreden optreedt):** `docs/HANDOVER.md` bijwerken met status per taak,
open punten en wat de gebruiker moet doen; alles committen en pushen.
