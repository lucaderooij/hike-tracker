# Ronde 6 — posten met automatisch pauzeren, instelbare voorsteldrempel en wegennet-onderzoek (vervolg)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Doel:**
- leiding kan een checkpoint aanvinken als **post**, met per post **automatisch pauzeren** en de keuze **verplicht**;
- de knop "Alles met kans ≥ 90 %" krijgt een **instelbare drempel**;
- het **wegennet-onderzoek gaat verder**: de getekende route eerst op het wegennet leggen en wegennet-hits als voorstel in routevolgorde.

**Architectuur:** zelfde stack (Node ≥ 24 ESM, Express, Socket.IO, `node:sqlite`, vanilla JS + Leaflet, geen build-stap).
- De pauze bij een post gebruikt de bestaande klok (`pause`/`resume` in `clock_events`), met `by = 'post:<checkpointId>'`. Er is geen
  nieuwe kloksoort nodig.
- Of een patrouille bij een post is, rekent een nieuwe pure module uit met het Kalman-filter van de voorstellen (m1). Zo telt de onzekerheid
  van de GPS mee.
- Het wegennet-onderzoek blijft onderzoek (`scripts/onderzoek/`), met vooraf vastgelegde beslisregels. Bouwen volgt alleen na een geslaagd
  beslismoment, in een volgende ronde.

**Spec:** `docs/superpowers/specs/2026-12-02-hike-tracker-design.md` + de wensen van de gebruiker van 2026-12-07 (eisen J1–J14 hieronder)
+ `docs/onderzoek/2026-12-07-wegennet-beslismoment.md` (Advies) + `docs/onderzoek/2026-12-07-voorstellen-drempel.md` (meting van de knop).

**Status:** ⏳ **wacht op goedkeuring van de gebruiker.** Er is nog niets gebouwd.
**Volgorde:** eerst de uitrol van ronde 5 (Task 1 = ronde 5 Task 9, alleen na go). Daarna Task 2–9 (functies) en Task 10–12 (onderzoek).
Het onderzoek wacht niet op de functies.

## Eisen
| # | Eis | Taak |
|---|---|---|
| J1 | Leiding vinkt in beheer een checkpoint aan als **post**. Een post blijft ook een gewoon checkpoint (afstrepen, overslaanregel, uitslag). | 3 |
| J2 | Per post: **automatisch pauzeren** aan of uit. | 3, 5 |
| J3 | **Start van de pauze**, elk apart aan/uit en tegelijk mogelijk: (a) de GPS ziet de patrouille bij de post; (b) de patrouille scant de QR-code van de post; (c) de postleiding zet de pauze aan. De eerste die gebeurt, start de pauze. | 3, 4, 5, 7 |
| J4 | **Einde van de pauze**, elk apart aan/uit en tegelijk mogelijk: (a) de patrouille loopt weg; (b) de postleiding zet hem uit; (c) de maximale pauzetijd is om (alleen als leiding een tijd invult). De eerste die gebeurt, beëindigt de pauze. | 3, 4, 5, 7 |
| J5 | Bij slechte GPS schat de app de plek met de GPS-onzekerheid erbij (Kalman, zoals bij de voorstellen), zodat de pauze niet te vroeg begint of eindigt. Een lege telefoon valt buiten dit project. | 4 |
| J6 | De patrouille **ziet dat de klok stilstaat** ("Pauze bij post …"). | 6 |
| J7 | De patrouille krijgt een **melding als de pauze begint**. | 6 |
| J8 | Is er een maximale pauzetijd, dan loopt er een **aftelling** van de resterende pauze. | 6 |
| J9 | **Waarschuwing** kort voor het einde van de maximale tijd: "Over 2 minuten loopt jullie tijd weer." | 5, 6 |
| J10 | **Melding als de klok weer loopt.** | 6 |
| J11 | Per post: **verplicht** aan of uit. Een verplichte post moet bezocht zijn voordat de patrouille verder kan met de rest van de route (zie keuze Q6). | 8 |
| J12 | Leiding ziet de pauzes bij posten: in het live paneel, in het log, in de uitslag en in de CSV. | 7 |
| J13 | De drempel van de knop "Alles met kans ≥ X %" is **instelbaar** (strenger of losser), per hike. | 2 |
| J14 | Het wegennet-onderzoek gaat verder, met: de getekende route eerst op het wegennet leggen; wegennet-hits als voorstel in routevolgorde; opnieuw meten bij verschoven routes. | 10–12 |

## Keuzes (ter goedkeuring; een aanbeveling staat steeds voorop)
| # | Vraag | Aanbeveling | Alternatief |
|---|---|---|---|
| Q1 | Hoe wordt de pauze opgeslagen? | Als gewone klokpauze (`pause`/`resume`) met `by = 'post:<checkpointId>'`. Uitslag, export en "Hervat" werken dan al goed. Een automatische einde-regel beëindigt **alleen** een pauze die door de post begonnen is. Een pauze die leiding met de hand zette, blijft staan. | Een aparte tabel met postpauzes die van de looptijd wordt afgetrokken. |
| Q2 | Wanneer is een patrouille "bij de post" (GPS)? | Elke fix gaat door het Kalman-filter van m1. Het filter geeft een plek en een onzekerheid. **Bij de post**: kans ≥ 90 % dat de patrouille binnen de poststraal is, twee fixes op rij. **Weg**: kans ≤ 10 % binnen de poststraal + 10 m, 60 s aan één stuk. De poststraal is standaard 30 m (instelbaar per post, 10–100 m). | Gewone afstand zonder onzekerheid (sneller, maar bij slechte GPS vaker een verkeerde start of stop). |
| Q3 | Hoe werkt de QR-code van de post? | Een vaste QR per post (nieuw codesoort `post`, met het checkpoint-id, HMAC zoals de andere codes). De patrouille scant hem met de eigen telefoon; uitgelogd werkt via de bestaande teamcode-login. Een tweede scan beëindigt de pauze **niet** (dat staat niet in J4). Het QR-blad krijgt een blad per post. | Leiding scant de teamcode van de patrouille bij de post. |
| Q4 | Hoe bedient de postleiding de pauze? | Een **postscherm** in de leidingapp: kies "Ik sta bij post …". Je ziet dan de patrouilles bij die post (bovenaan), met grote knoppen "Pauze aan" en "Verder". De knoppen staan ook bij de patrouille in het live paneel. | Alleen knoppen in het live paneel. |
| Q5 | Wanneer komt de waarschuwing voor het einde? | 2 minuten vóór het einde van de maximale tijd. Instelbaar per hike, 1–10 min. | Vast 2 minuten. |
| Q6 | Wat betekent "verplicht"? | **(A) Melden en niet goedkeuren.** Een verplichte post wordt nooit vanzelf "overgeslagen (goedgekeurd)" door de regel van drie op rij. Hij blijft open of afgekeurd tot leiding beslist. Streept de patrouille een checkpoint ná de post af zonder de post bezocht te hebben, dan krijgt de patrouille: "Jullie hebben post … nog niet gehad. Ga eerst naar post …". Leiding krijgt een melding. **Bezocht** = afgestreept bij de post, een pauze bij de post, een QR-scan van de post of goedgekeurd door leiding. | **(B) Blokkeren.** Checkpoints ná een niet-bezochte verplichte post tellen niet mee tot de post bezocht is. Strenger, maar een fout in de GPS kan een hele route laten verdwijnen. |
| Q7 | Kan een patrouille vaker pauzeren bij dezelfde post? | Hoogstens één automatische pauze (GPS of QR) per post per patrouille. Zo begint na het einde van de maximale tijd niet meteen een nieuwe pauze. De postleiding kan altijd met de hand opnieuw pauzeren. | Opnieuw na weglopen en terugkomen. |
| Q8 | Meldingen tijdens een postpauze? | Geen melding "staat stil" en geen minuten "van de route" tijdens een postpauze. | Gewoon doorgaan met meldingen. |
| Q9 | Waar stel je de voorsteldrempel in? | Op het voorstellenscherm, naast de knop: een keuzelijst 50 / 70 / 80 / 90 / 95 / 99 %. Opgeslagen als instelling `voorstelDrempel` van de hike. Standaard 90 % (rapport "voorstellen-drempel": 90 % haalt nu alle zes criteria). | Alleen in beheer bij de geavanceerde instellingen. |

## Wat we al weten
- Kruispunt-checkpoints liggen al op knopen van het wegennet (`findJunctions`, marge `matchToleranceM` 12 m). Een checkpoint dat leiding zelf
  plaatst, schuift naar een knoop binnen 25 m (`checkpointService.js`, `SNAP_M`). De **routelijn zelf** blijft zoals hij getekend is. De app
  gebruikt hem voor de voortgang, de routeafstand en de melding "van de route". In het wegennet-onderzoek bepaalt hij de "gang": welke
  wegen bij de route horen (≤ 12 m, < 20°). GPX-proef (b) heeft precies dat nagebootst.
- In GPX-proef (b) gaf de getekende route meer checkpoints dan de echte route, bijvoorbeeld Rotterdam 55 in plaats van 25. Dat raakt mogelijk
  ook het gewone afstrepen. Task 11 zoekt dit uit.
- De meting van de knop staat in `docs/onderzoek/2026-12-07-voorstellen-drempel.md`.

## Global Constraints
- UI-teksten in eenvoudig Nederlands (B1), mobiel-eerst: controle op 375 px, tikdoelen ≥ 48 px.
- Design-systembestanden (`public/css/bospad.css`, `public/fonts/`, `icons.js`, `bos.js`) alleen via `node docs/design-system/tools/export-app.mjs`.
- Nieuw of gewijzigd bestand in de offline-shell van `public/sw.js` → cacheversie verhogen (nu `ht-shell-v59`).
- TDD voor alle logica onder `server/` (`node --test`); `npm test` blijft volledig groen.
- Schema alleen additief via een migratiestap in `server/db/index.js`: `checkpoints.post` (INTEGER 0/1) en `checkpoints.post_instellingen`
  (TEXT, JSON). Een oude database start zonder fouten (migratietest).
- Alleen de bestaande dependencies (express, socket.io, leaflet, fast-xml-parser, qrcode; dev: socket.io-client).
- Validatie zelf: `npm test`, `PORT=3001 node server/index.js`, `scripts/simulate.js`, ingebouwde browser op 375 px; niet in Docker.
- Productiedata alleen op een `docker cp`-kopie in de scratchpad. Nooit echte GPS-data, teamnamen, telefoonnummers of screenshots met echte
  data in git of rapporten.
- `gpsAdaptief` blijft verborgen en uit in productie (`HT_GPS_ADAPTIEF` nooit gezet). De Kalman-schatting van J5 staat daar los van.
- Prototypes en eerdere onderzoeksscripts in `scripts/onderzoek/` niet wijzigen; nieuwe scripts mogen ernaast.
- De map `references/` is niet van ons: nooit committen, nooit `git add -A`.
- Uitrol alleen na een uitdrukkelijke go in de chat. Tailscale/Funnel niet wijzigen.
- Eén commit per taak, push naar `origin main`; DoD-punten afvinken met bewijs; beslissingen in `docs/DECISIONS.md`.

## Review Focus
1. **Een postpauze die nooit eindigt.** De telefoon valt stil bij de post, en "weglopen" is de enige einde-regel. Dan blijft de klok stilstaan.
   De app moet zonder maximale tijd na 30 minuten pauze een melding aan leiding geven. Test in Task 5.
2. **Een handmatige pauze van leiding** wordt nooit door een automatische regel beëindigd (Q1). En een automatische pauze start niet als de
   klok niet loopt (niet gestart, al gepauzeerd, gestopt). Test in Task 5.
3. **De patrouille finisht of leiding stopt de klok tijdens een postpauze.** Dan wordt de pauze netjes afgesloten, zonder "Klok is al
   gestopt"-fout en zonder late waarschuwing of aftelling op het scherm. Test in Task 5 en 6.
4. **Slechte GPS die heen en weer springt** bij de rand van de poststraal: hoogstens één pauze (Q7). Geen start en stop om de paar
   seconden. Test in Task 4 met de telefoonklasse T1.
5. **Een herladen of een tweede telefoon** van de patrouille tijdens de pauze: de aftelling en de stand kloppen weer, want ze komen van de
   server en niet van een lokale timer. Test in Task 6.

---

### Task 1: Uitrol ronde 5 (= ronde 5 Task 9) — alleen na go
De stappen en de DoD staan in het plan van ronde 5, bij Task 9. Dit is de volgorde: eerst de back-up van de database en `osm.db`, dan een
image van de laatste commit op `main`, dan de kaartimport en daarna de controles.
- [ ] Go geciteerd; Task 9 van ronde 5 afgevinkt; HANDOVER en CLAUDE.md bijgewerkt; gepusht.

### Task 2: Instelbare drempel voor "Alles met kans ≥ X %" (J13, Q9)
**Files:**
- Modify: `server/services/hikeService.js` (`SETTING_RULES`: `voorstelDrempel: { min: 50, max: 99, integer: true }`, ontbreekt → 90);
  `server/services/voorstelService.js` en `server/routes/voorstellen.js` (route `POST /api/hikes/:id/voorstellen/alles-boven` met
  `{ drempel, verwacht }`; de oude route `alles-boven-90` blijft werken met 90); `server/logic/voorstellen.js` (`BULK_KANS` wordt alleen de
  standaard); `public/js/hike/voorstellen.js` (keuzelijst naast de knop, tekst "Alles met kans ≥ X % overnemen (n)"); `public/sw.js`
- Test: `test/voorstellen.api.test.js`, `test/voorstellen.page.test.js`

**Interfaces:**
- Produces: `bulkAantal(lijst, drempel)` (client) en `voorstelService.allesBoven(hikeId, { drempel, verwacht }, by)`.

- [ ] **Stap 1: Falende tests:**
  - met drempel 80 worden voorstellen met kans 0,85 overgenomen en met kans 0,75 niet;
  - een drempel buiten 50–99 → 400 met de tekst "Drempel moet tussen 50 en 99 % liggen";
  - `verwacht` klopt niet → 409, zoals nu;
  - de keuze blijft na herladen staan (instelling van de hike);
  - de oude route werkt nog.
- [ ] **Stap 2: Bouwen**, tot de tests groen zijn; `npm test`.
- [ ] **Stap 3:** controle in de ingebouwde browser op 375 px (keuzelijst ≥ 48 px, de telling verandert mee). Verhoog `sw.js`.
- [ ] **Stap 4:** DECISIONS. Commit `feat(voorstellen): instelbare drempel voor overnemen` en push.

**DoD:**
- [ ] De drempel is per hike instelbaar (50–99 %), standaard 90 %.
- [ ] Tests groen; browsercontrole gedaan; commit gepusht.

### Task 3: Post — datamodel en beheer (J1–J4, J11, Q3)
**Files:**
- Modify: `server/db/index.js` (migratie: `checkpoints.post INTEGER NOT NULL DEFAULT 0`, `checkpoints.post_instellingen TEXT`);
  `server/db/repo.js`; `server/services/checkpointService.js` (`zetPost(checkpointId, instellingen, by)`); `server/routes/checkpoints.js`
  (`PUT /api/checkpoints/:id/post`); `public/js/beheer.js` (pop-up van een checkpoint: schakelaar "Dit is een post" en daaronder de
  instellingen); `server/logic/qr.js` (codesoort `post`, deel `${hikeId}:post:${checkpointId}`); `public/js/qr-blad.js` (blad per post); `public/sw.js`
- Create: `server/logic/post.js` (`normaliseerPost(invoer) → PostInstellingen`, validatie en standaarden)
- Test: `test/post.test.js`, `test/post.api.test.js`, `test/db.migration.test.js`

**Interfaces:**
- Produces: `PostInstellingen = { naam: string|null, straalM: 30, pauze: boolean, start: { gps: boolean, qr: boolean, leiding: boolean },
  einde: { weglopen: boolean, leiding: boolean }, maxMin: number|null (1–120), verplicht: boolean }`.
  Standaard bij aanvinken: `pauze: false`, alle `start` en `einde` aan, `maxMin: null`, `verplicht: false`.
- Checkpoint-JSON krijgt `post: boolean` en `postInstellingen: PostInstellingen|null`.

- [ ] **Stap 1: Falende tests:**
  - een oude database krijgt de kolommen zonder fouten, en bestaande checkpoints zijn geen post;
  - `normaliseerPost` vult de standaarden in en weigert met een duidelijke tekst: `straalM` buiten 10–100, `maxMin` buiten 1–120, en
    pauze aan terwijl geen enkele start-regel aan staat ("Kies minstens één manier waarop de pauze begint");
  - alleen leiding mag een post zetten; een patrouille krijgt 403;
  - een post kan alleen gezet worden bij een hike die nog niet is afgerond;
  - de QR-code `post` met het verkeerde checkpoint-id wordt geweigerd.
- [ ] **Stap 2: Bouwen**, tot de tests groen zijn.
- [ ] **Stap 3: Beheer** in de ingebouwde browser op 375 px:
  - een post staat op de kaart met een eigen teken (nieuw icoon via `docs/design-system/` en `export-app.mjs`);
  - de instellingen zijn in B1-Nederlands;
  - het QR-blad heeft een blad per post.

  Verhoog `sw.js`.
- [ ] **Stap 4:** DECISIONS. Commit `feat(post): checkpoint als post — datamodel en beheer` en push.

**DoD:**
- [ ] Migratie additief en getest; post aan en uit te zetten in beheer; QR-blad per post.
- [ ] Tests groen; browsercontrole gedaan; commit gepusht.

### Task 4: Post — aanwezigheid met GPS-onzekerheid (J3a, J4a, J5, Q2, Q7)
**Files:**
- Create: `server/logic/postAanwezig.js`
- Test: `test/postAanwezig.test.js`

**Interfaces:**
- Consumes: het Kalman-filter van m1 uit `server/logic/voorstellen.js`. Haal de filterstap eruit als export, zonder dat m1 anders gaat
  rekenen; de gelijkheidstest van m1 blijft groen.
- Produces: `maakAanwezigheid({ post: { lat, lon, straalM } }) → { stap(fix) → 'aangekomen' | 'weg' | null, toestand: 'weg' | 'bij' }`.
  Regels uit Q2: aangekomen = kans ≥ 0,9 binnen `straalM`, twee fixes op rij; weg = kans ≤ 0,1 binnen `straalM + 10`, 60 s aan één stuk.

- [ ] **Stap 1: Falende tests**, met nagebootste fixes uit `scripts/simulatie/` (klassen T1–T5):
  - een patrouille die 10 min bij de post staat en dan wegloopt → precies één `aangekomen` en één `weg`;
  - langs de post lopen zonder te stoppen, op 20 m → geen `aangekomen`;
  - T1 (slechte GPS) die 10 min op 25 m van de rand staat → hoogstens één `aangekomen` en geen `weg` zolang hij blijft staan;
  - een gat van 3 min zonder fixes bij de post → geen `weg`;
  - m1 rekent hetzelfde als vóór de refactor (bestaande gelijkheidstest).
- [ ] **Stap 2: Bouwen**, tot de tests groen zijn.
- [ ] **Stap 3:** meet de foutkansen op de bank per klasse (te vroeg weg, nooit aangekomen) met een nieuw script
  `scripts/onderzoek/post-bank.js` en zet het resultaat in VALIDATION. Commit `feat(post): aanwezigheid bij de post met GPS-onzekerheid` en push.

**DoD:**
- [ ] Tests groen; m1 ongewijzigd; bankmeting per klasse in VALIDATION; commit gepusht.

### Task 5: Post — pauze starten en beëindigen (J2–J4, J9, Q1, Q7, Q8)
**Files:**
- Create: `server/services/postPauze.js`
- Modify: `server/services/tracking.js` (na elke fix de aanwezigheid per post bijwerken); `server/services/scanService.js` (scan van
  een `post`-code); `server/services/timingService.js` (pauze met `by = 'post:<id>'`); `server/services/alertLoop.js` (maximale tijd,
  waarschuwing, en de melding na 30 min zonder einde-regel); `server/logic/alerts.js` (geen stilstand of "van de route" tijdens een postpauze);
  `server/realtime.js` (event `postPauze` naar `team:<id>` en `hike:<id>`)
- Test: `test/postPauze.test.js`, `test/postPauze.api.test.js`

**Interfaces:**
- Produces:
  - `postPauze.start(teamId, checkpointId, { reden: 'gps' | 'qr' | 'leiding' }, by)` en
    `postPauze.einde(teamId, { reden: 'weg' | 'leiding' | 'max' | 'klok' }, by)`;
  - realtime `postPauze { teamId, checkpointId, postNaam, status: 'aan' | 'uit' | 'waarschuwing', reden, eindigtOm: number|null, at }`;
  - `GET /api/patrol/status` krijgt `postPauze: { postNaam, sinds, eindigtOm } | null`.

- [ ] **Stap 1: Falende tests:**
  - elke start-regel apart (GPS, QR, leiding) start de pauze, maar alleen als die regel aan staat;
  - elke einde-regel apart (weg, leiding, max) beëindigt hem, maar alleen als die regel aan staat;
  - een handmatige pauze van leiding (`by` zonder `post:`) wordt niet automatisch beëindigd;
  - geen start als de klok niet loopt;
  - stoppen of finishen tijdens een postpauze → de pauze is netjes dicht en er komt geen waarschuwing meer;
  - Q7: na het einde start de GPS geen tweede pauze bij dezelfde post, maar leiding kan het wel;
  - de waarschuwing komt 2 min vóór het einde (`postWaarschuwMin`, 1–10, standaard 2);
  - na 30 min zonder einde-regel → een melding aan leiding ("Patrouille … staat al 30 minuten op pauze bij post …");
  - geen stilstandmelding tijdens een postpauze;
  - de looptijd in de uitslag telt de postpauze niet mee.
- [ ] **Stap 2: Bouwen**, tot de tests groen zijn; `npm test`.
- [ ] **Stap 3:** DECISIONS. Commit `feat(post): automatisch pauzeren bij een post` en push.

**DoD:**
- [ ] Alle regels uit J3, J4, Q1, Q7 en Q8 getest; Review Focus 1–3 getest; commit gepusht.

### Task 6: Post — patrouillescherm (J6–J10)
**Files:**
- Modify: `public/patrol.html`, `public/js/patrol.js` (blok "Pauze bij post …" met aftelling); `public/js/shared/melding.js` (indien
  nodig); `public/sw.js`
- Test: `test/patrol.post.test.js` (pure helpers: tekst en aftelling uit `eindigtOm` en de servertijd)

- [ ] **Stap 1: Falende tests** voor de helpers:
  - `pauzeTekst({ postNaam, eindigtOm }, nu)` → "Pauze bij post Molen — nog 4:59" of zonder maximale tijd "Pauze bij post Molen — de klok staat stil";
  - de meldingteksten: start "De klok staat stil: pauze bij post Molen.", waarschuwing "Over 2 minuten loopt jullie tijd weer.",
    einde "De klok loopt weer.";
  - de aftelling volgt de servertijd (klokverschil telefoon); na herladen komt de stand uit `/api/patrol/status`.
- [ ] **Stap 2: Bouwen.** Een melding (30 s, met piep zoals bij de andere patrouillemeldingen) bij start, waarschuwing en einde.
- [ ] **Stap 3:** controle in de ingebouwde browser op 375 px, met `scripts/simulate.js` en een post met maximaal 5 min: start, aftelling,
  waarschuwing, einde, en herladen midden in de pauze. Verhoog `sw.js`.
- [ ] **Stap 4:** commit `feat(post): pauze zichtbaar voor de patrouille` en push.

**DoD:**
- [ ] J6–J10 in de browser gezien; Review Focus 5 getest; commit gepusht.

### Task 7: Post — leiding: postscherm, paneel, log, uitslag (J3c, J4b, J12, Q4)
**Files:**
- Modify: `public/leiding.html`, `public/js/leiding/panel.js` (label "Pauze bij post …" en de knoppen "Pauze aan" en "Verder");
  `public/js/leiding/main.js` (postscherm); `public/js/hike/logTekst.js`; `server/services/export.js` (CSV-kolom `Pauze bij posten` in
  minuten); `server/routes/hikes.js` (uitslag: pauzetijd bij posten per team); `public/sw.js`
- Create: `public/js/leiding/postscherm.js`
- Test: `test/postscherm.page.test.js`, `test/export.test.js`

- [ ] **Stap 1: Falende tests:**
  - het postscherm sorteert patrouilles "bij de post" bovenaan en dan op afstand;
  - "Pauze aan" en "Verder" roepen `postPauze` aan met reden `leiding`;
  - een knop is alleen te zien als de regel aan staat;
  - de CSV heeft de kolom met de juiste minuten;
  - het log toont "Pauze bij post Molen (GPS)", "… (QR)", "… (leiding: <naam>)" en de reden van het einde.
- [ ] **Stap 2: Bouwen.**
- [ ] **Stap 3:** controle in de ingebouwde browser op 375 px (postscherm met 3 patrouilles, knoppen ≥ 48 px). Verhoog `sw.js`.
- [ ] **Stap 4:** commit `feat(post): postscherm en overzicht voor leiding` en push.

**DoD:**
- [ ] J12 en Q4 zichtbaar; tests groen; commit gepusht.

### Task 8: Verplichte post (J11, Q6)
**Files:**
- Modify: `server/logic/progress.js` (een verplichte post wordt niet vanzelf "overgeslagen (goedgekeurd)"); `server/services/tracking.js`
  (melding aan de patrouille en leiding bij een checkpoint ná een niet-bezochte verplichte post); `public/js/patrol.js`; `public/sw.js`
- Test: `test/progress.test.js`, `test/post.verplicht.test.js`

**Interfaces:**
- Produces: `statusesFrom({ …, verplicht: Set<seq> })`. Een overgeslagen verplichte post blijft `skipped_open` tot een override.
  `bezocht(teamId, checkpointId)` = een hit, een postpauze, een `post`-scan of een override `hit`.

- [ ] **Stap 1: Falende tests:**
  - de regel van drie op rij keurt een verplichte post niet goed;
  - een gewone post en een gewoon checkpoint werken zoals nu;
  - de melding komt één keer per post per patrouille en niet meer na een bezoek;
  - Q6 (B) alleen als de gebruiker die kiest: dan tellen hits ná de post niet tot het bezoek.
- [ ] **Stap 2: Bouwen**; `npm test`; DECISIONS. Commit `feat(post): verplichte post` en push.

**DoD:**
- [ ] De gekozen variant van Q6 is gebouwd en getest; commit gepusht.

### Task 9: Validatie posten (alle J's)
- [ ] `scripts/simulate.js` met een scenario met 2 posten:
  - één met maximaal 5 min en alle regels aan;
  - één verplicht, met alleen leiding.

  10 teams, waarvan 1 met slechte GPS (T1). Leg de uitkomst vast in VALIDATION.
- [ ] Browsercontrole op 375 px: beheer, patrouille, leiding en postscherm. Screenshots alleen met nepdata.
- [ ] DoD afgevinkt; commit `docs: validatie posten` en push.

### Task 10: Wegennet vervolg — voorregistratie (J14)
- [ ] Leg vóór de eerste run in `docs/DECISIONS.md` vast:
  - **Varianten** (elke variant krijgt exact dezelfde fixes):
    - `uit`;
    - `uit ∪ m2 live60` (de vorige ronde, als controle);
    - **W1** = `uit` ∪ m2-hits **als voorstel in routevolgorde** (bron `voorstel`, de huidige `statusesFrom`);
    - **W2** = W1 met de **route op het wegennet gelegd** (Task 11) vóór de checkpoints, de gang en de routeafstand;
    - **W3** = `c+ (m1 ∪ m2)` waarbij een m2-voorstel alleen telt als m1 het ook vindt of de kans ≥ de drempel uit Task 2 is;
    - alle drie ook met de risicostraal.
  - **Sets:** de volle bank, GPX-proef (a) met speeltuin, komoot, trk en demo, GPX-proef (b), en de gevoeligheid ± 25 % en ± 50 %
    (`SIGMA_M`, `BETA_M`, `P_OFF`) op de volle bank **én** op (b).
  - **Meetlat:** dezelfde zes criteria als ronde 5.
  - **Controle:** `uit` 4,53 % / 0,22 / 3,96 % en `uit ∪ m2 live60` 0,51 % / 0,36.
  - **Beslisregels:**
    - "bouwen als voorstel": W1 of W2 haalt alle zes op alle sets en de gevoeligheid ± 25 %;
    - "bouwen als steun voor m1": W3 heeft 0 foute voorstellen op alle sets en minder gemist dan `c+ m1`;
    - anders: niet bouwen, en wachten op echte proefloopdata.
- [ ] Commit `docs(decisions): wegennet vervolg — vooraf vastgelegd` en push. Dit gebeurt **vóór** elke run.

### Task 11: Route op het wegennet leggen (onderzoeksmodule)
**Files:**
- Create: `scripts/onderzoek/route-op-wegennet.js` (`legOpWegennet(route, graph) → { route, afwijkingM: { mediaan, p95, max }, stukkenZonderWeg }`),
  met map-matching van de dicht bemonsterde routelijn via `server/geo/mapmatch.js`
- Test: `test/route-op-wegennet.test.js`

- [ ] **Stap 1: Falende tests:**
  - een route die al op OSM ligt, blijft binnen 1 m gelijk;
  - een route die 4,5 m naast de weg ligt, komt op de weg;
  - een stuk dwars door een weiland (geen weg binnen 25 m) blijft zoals getekend en telt in `stukkenZonderWeg`;
  - een rotonde of een lus blijft één doorlopende lijn.
- [ ] **Stap 2: Bouwen.** Zoek ook uit waarom de getekende route in GPX-proef (b) meer checkpoints gaf (Rotterdam 55 in plaats van 25):
  met de getekende route, met de route op het wegennet en met de echte route, per gebied. Zet het in het rapport.
- [ ] **Stap 3:** commit `feat(onderzoek): route op het wegennet leggen` en push.

### Task 12: Wegennet vervolg — runs en beslismoment
- [ ] Draai alle sets uit Task 10 in de achtergrond (`--werkers 4`). Neem de controle exact over.
- [ ] Schrijf het rapport `docs/onderzoek/2026-12-..-wegennet-vervolg.md`: per regel ✔/✘, cijfers, beperkingen en advies. Ook: wat
  het op het wegennet leggen betekent voor het **gewone** afstrepen (aantal checkpoints, gemist en vals bij `uit` met en zonder).
- [ ] Zet de uitkomst in DECISIONS en VALIDATION. Commit `docs(onderzoek): wegennet vervolg — beslismoment` en push.
- [ ] Slaagt een regel, dan komt het bouwen als plan in de volgende ronde, ter goedkeuring. Slaagt er geen, dan wachten we op echte
  proefloopdata.

### Task 13: Overdracht ronde 6 en uitrol — uitrol alleen na go
- [ ] HANDOVER en CLAUDE.md bijgewerkt: wat af is, wat in productie staat, de uitkomst van Task 12, en de `sw.js`-versie lokaal en in productie.
- [ ] Eindreview (subagent-driven) en één fixgolf.
- [ ] Uitrol na een geciteerde go: back-up, `printenv`, `/api/health`, `/sw.js`; bestaande checkpoints zijn geen post.
- [ ] Commit `docs: overdracht na ronde 6` en push.

## Buiten dit plan
- Testen op echte telefoons (de gebruiker bepaalt wanneer), nu ook de postpauze: GPS bij een echte post, de QR van de post en de aftelling met het scherm uit.
- `gpsAdaptief` (K8, N3): beslissen na echte data.
- Opnieuw rekenen van voorstellen na een run met `fout`.
