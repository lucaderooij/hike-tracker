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

**Status:** ✅ **goedgekeurd door de gebruiker op 2026-12-07** ("Ik keur het plan goed"). Task 1–12 zijn gebouwd, gereviewd en gepusht (2026-12-08); Task 13: overdracht gedaan, **uitrol wacht op go van de gebruiker**.
Startprompt: `docs/superpowers/plans/2026-12-07-startprompt-ronde-6.md`.
**Volgorde:** eerst de uitrol van ronde 5 (Task 1 = ronde 5 Task 9, alleen na go). Daarna Task 2, 2b en 3–9 (functies) en Task 10–12 (onderzoek).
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
| J10 | **Melding als de klok weer loopt.** Begint of eindigt de pauze op een eerder (teruggezet) moment, dan krijgt de patrouille daar uitleg bij, zodat een klok die verspringt geen vragen oproept (zie Q2). | 6 |
| J11 | Per post: **verplicht** aan of uit. Een verplichte post moet bezocht zijn voordat de patrouille verder kan met de rest van de route: checkpoints ná een niet-bezochte verplichte post tellen pas mee als de post bezocht is (keuze **B** van de gebruiker, met de beveiligingen uit Q6). | 8 |
| J12 | Leiding ziet de pauzes bij posten: in het live paneel, in het log, in de uitslag en in de CSV. | 7 |
| J13 | De drempel van de knop "Alles met kans ≥ X %" is **instelbaar** (strenger of losser), per hike. | 2 |
| J15 | Per post een schakelaar **"Alleen bedienen op de post"**: staat hij aan, dan werken de knoppen van het postscherm alleen als de leiding zelf bij de post is (eigen GPS). | 3, 7 |
| J16 | Het postscherm houdt per post bij **wanneer patrouilles automatisch aangemeld en afgemeld** zijn (tijd en reden), en toont per patrouille duidelijk **of ze al bij deze post geweest is**. | 7 |
| J17 | De teller "Nog te versturen" op het patrouillescherm **springt niet meer** tussen 0 en 1 bij een goede verbinding (zie Q11). | 2b |
| J14 | Het wegennet-onderzoek gaat verder, met: de getekende route eerst op het wegennet leggen; wegennet-hits als voorstel in routevolgorde; opnieuw meten bij verschoven routes. | 10–12 |

## Keuzes (goedgekeurd op 2026-12-07; een aanbeveling staat steeds voorop)
| # | Vraag | Aanbeveling | Alternatief |
|---|---|---|---|
| Q1 | Hoe wordt de pauze opgeslagen? | Als gewone klokpauze (`pause`/`resume`) met `by = 'post:<checkpointId>'`. Uitslag, export en "Hervat" werken dan al goed. Een automatische einde-regel beëindigt **alleen** een pauze die door de post begonnen is. Een pauze die leiding met de hand zette, blijft staan. | Een aparte tabel met postpauzes die van de looptijd wordt afgetrokken. |
| Q2 | Wanneer is een patrouille "bij de post" (GPS)? | Elke fix gaat door het Kalman-filter van m1. Het filter geeft een plek en een onzekerheid. **Bij de post**: kans ≥ 90 % dat de patrouille binnen de poststraal is, twee fixes op rij. **Weg**: kans ≤ 10 % binnen de poststraal + 10 m, 60 s aan één stuk. De poststraal is standaard 30 m (instelbaar per post, 10–100 m). **De tijden worden teruggezet:** de pauze begint op het geschatte moment van aankomen (eerste fix van de reeks) en eindigt op het geschatte moment van weggaan (de laatste fix met de patrouille nog binnen de straal), niet op het moment dat de app het zeker weet. De 60 s wachten maakt de pauze dus niet langer; hij voorkomt alleen een te vroege stop. De patrouille ziet "De klok loopt weer" tot ± 60 s na het weglopen, en de klok springt dan met die tijd vooruit. **Dat wordt uitgelegd:** zodra de app twijfelt (eerste fix buiten de post), staat onder de klok "Vertrek bij post Molen gezien — we controleren het nog even." Bij de bevestiging komt de melding "De klok loopt weer sinds 14:09, toen jullie bij post Molen vertrokken. De minuut sinds jullie vertrek telt mee." Naast de klok staat 30 s lang "+1:02 (vertrek 14:09)". Bij een teruggezet begin: "De pauze telt vanaf 14:02, toen jullie bij post Molen aankwamen." Het log van leiding toont dezelfde tijden. Doel (gemeten in Task 4): fout in de pauzeduur mediaan ≤ 10 s en p95 ≤ 30 s per telefoonklasse (een fix elke 3 s). | Gewone afstand zonder onzekerheid (sneller, maar bij slechte GPS vaker een verkeerde start of stop). |
| Q3 | Hoe werkt de QR-code van de post? | Een vaste QR per post (nieuw codesoort `post`, met het checkpoint-id, HMAC zoals de andere codes). De patrouille scant hem met de eigen telefoon; uitgelogd werkt via de bestaande teamcode-login. Een tweede scan beëindigt de pauze **niet** (dat staat niet in J4). Het QR-blad krijgt een blad per post. | Leiding scant de teamcode van de patrouille bij de post. |
| Q4 | Hoe bedient de postleiding de pauze? | Een **postscherm** in de leidingapp: kies "Ik sta bij post …". Je ziet dan de patrouilles bij die post (bovenaan), met grote knoppen "Pauze aan" en "Verder". De knoppen staan ook bij de patrouille in het live paneel. Daaronder een **logboek van de post**: "14:02 Patrouille Uil aangemeld (GPS)", "14:09 afgemeld (weggelopen)", met tijd en reden, nieuwste bovenaan. Per patrouille een duidelijk teken: **Geweest** (met tijd), **Nu hier** of **Nog niet geweest**. Met **"Alleen bedienen op de post"** aan (J15) werken de knoppen alleen als de laatste eigen locatie van de leiding ≤ 2 min oud is en binnen 100 m van de post ligt (instelbaar per post, 25–500 m). Anders zijn de knoppen grijs, met: "Je bent niet bij deze post (± 340 m). Bedienen kan alleen op de post." Kijken mag altijd. | Alleen knoppen in het live paneel. |
| Q5 | Wanneer komt de waarschuwing voor het einde? | 2 minuten vóór het einde van de maximale tijd. Instelbaar per hike, 1–10 min. | Vast 2 minuten. |
| Q6 | Wat betekent "verplicht"? | **Gekozen door de gebruiker: B (blokkeren), met deze beveiligingen:** (1) checkpoints ná de post worden **nooit weggegooid**, maar krijgen de status "wacht op post …"; zodra de post bezocht is (ook later, bijvoorbeeld door een late QR-scan of een akkoord van leiding) tellen ze weer, met hun eigen tijd; (2) **bezocht** = één van vijf: afgestreept bij de post, aanwezig volgens Q2, QR-scan van de post, postleiding, of een goedgekeurd voorstel; (3) bij een verplichte post staan QR en postleiding standaard **aan**, en beheer waarschuwt als beide uit staan; (4) de melding aan de patrouille is voorzichtig: "We hebben jullie nog niet bij post … gezien. Scan de QR-code van de post of vraag het de postleiding."; (5) leiding krijgt een melding met één knop **"Post bezocht"** en een knop **"Vrijgeven zonder bezoek"**; (6) een verplichte post wordt nooit vanzelf "overgeslagen (goedgekeurd)". Ter vergelijking, keuze **A** (melden en niet goedkeuren): Een verplichte post wordt nooit vanzelf "overgeslagen (goedgekeurd)" door de regel van drie op rij. Hij blijft open of afgekeurd tot leiding beslist. Er wordt alleen gemeld, en alles telt gewoon mee. | Zonder beveiligingen blokkeren: een gemiste post laat dan de rest van de route verdwijnen. |
| Q7 | Kan een patrouille vaker pauzeren bij dezelfde post? | Hoogstens één automatische pauze (GPS of QR) per post per patrouille. Zo begint na het einde van de maximale tijd niet meteen een nieuwe pauze. De postleiding kan altijd met de hand opnieuw pauzeren. | Opnieuw na weglopen en terugkomen. |
| Q8 | Meldingen tijdens een postpauze? | Geen melding "staat stil" en geen minuten "van de route" tijdens een postpauze. | Gewoon doorgaan met meldingen. |
| Q10 | Waar komt de locatie van de leiding vandaan (J15)? | Uit de bestaande locatie die de leidingapp al verstuurt (`geoSender`). Ontbreekt die of is hij ouder dan 2 min, dan geldt "niet op de post". | De locatie van de telefoon alleen in de browser controleren (makkelijk te omzeilen). |
| Q11 | Hoe wordt de teller "Nog te versturen" stabiel (J17)? | Geen kaal getal meer, maar een rustige tekst. **"Alles verstuurd"** (groen) zolang er online hoogstens 2 locaties wachten en de laatste verzending < 30 s geleden is. Pas als er 15 s lang meer dan 2 wachten: **"12 locaties wachten"** (oranje). Offline: **"12 locaties wachten op verbinding"** (oranje). Geen verzending > 3 min: rood, zoals nu. De tekst verandert hoogstens één keer per 5 s. | Het getal houden maar dempen (alleen tonen als > 2). |
| Q9 | Waar stel je de voorsteldrempel in? | Op het voorstellenscherm, naast de knop: een keuzelijst 50 / 70 / 80 / 90 / 95 / 99 %. Opgeslagen als instelling `voorstelDrempel` van de hike. Standaard 90 % (rapport "voorstellen-drempel": 90 % haalt nu alle zes criteria). | Alleen in beheer bij de geavanceerde instellingen. |

## Risico's van keuze B (verplichte post blokkeert de rest)
| # | Wat kan misgaan | Gevolg zonder beveiliging | Hoe groot is de kans | Beveiliging in dit plan |
|---|---|---|---|---|
| B1 | De patrouille was bij de post, maar de GPS zag het niet | Alle checkpoints erna tellen niet; de patrouille krijgt een onterechte melding en loopt misschien terug | **Bovengrens** (langslopen zonder stoppen, bank `uit`): gemiddeld 4,5 % per checkpoint. Per omgeving: open land 0,2–1 %, bos/heide 2,9–3,9 %, hoogbouw (Rotterdam) 14,9 %. Bij een post staat de patrouille minuten stil met een fix elke 3 s, dus de echte kans is naar verwachting veel kleiner. **Task 4 meet hem.** Voorbeeld met de bovengrens: 3 verplichte posten × 20 patrouilles = 60 bezoeken → ± 3 keer "niet gezien" | Vijf bronnen voor "bezocht"; QR en postleiding standaard aan; niets weggooien; één knop "Post bezocht" voor leiding, met een live postvoorstel (kans) erbij; na de hike vangen de voorstellen een gemiste post ook op |
| B2 | De telefoon is leeg of staat uit bij de post | Zelfde als B1 | Buiten dit project (geen GPS) | QR met een andere telefoon via de teamcode, of de postleiding |
| B3 | De post wordt te laat vastgelegd (geen bereik, de wachtrij komt later binnen) | Tijdelijk "wacht op post"; de patrouille krijgt misschien een melding die achteraf onterecht was | Hangt af van het bereik; de wachtrij komt vrijwel altijd binnen | Alles wordt achteraf opnieuw gerekend met de eigen tijden; de melding komt pas na een checkpoint **ná** de post |
| B4 | Vals bezocht: langs de post gelopen zonder te stoppen | De patrouille mag verder zonder de opdracht | Laag: een aanmelding vraagt twee fixes met ≥ 90 % kans; vals afstrepen is 0,22 per 100 op de bank. Task 4 meet "vals aangekomen" | Postlogboek laat elke aanmelding zien; leiding kan een bezoek afkeuren |
| B5 | Een GPS-sprong streept een checkpoint ná de post af terwijl de patrouille er nog niet was | Onterechte melding "nog niet bij post …" | Zelfde orde als vals afstrepen (0,22 per 100) | De melding is voorzichtig geformuleerd; leiding ziet het in het paneel |
| B6 | Leiding vergeet een vastzittende patrouille | De uitslag klopt niet | Klein: leiding krijgt een melding en het paneel toont "wacht op post" | "Vrijgeven zonder bezoek" en "Post bezocht" ook achteraf, vóór het afronden van de hike |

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
  (TEXT, JSON), en de nieuwe tabel `post_bezoeken` (aan- en afmeldingen per post en patrouille). Een oude database start zonder fouten (migratietest).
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
6. **Een verplichte post die later bezocht blijkt** (offline wachtrij, late QR-scan, akkoord van leiding achteraf): de checkpoints erna
   tellen dan weer mee met hun eigen tijd, zonder dubbele meldingen. Test in Task 8.

---

### Task 1: Uitrol ronde 5 (= ronde 5 Task 9) — alleen na go
De stappen en de DoD staan in het plan van ronde 5, bij Task 9. Dit is de volgorde: eerst de back-up van de database en `osm.db`, dan een
image van de laatste commit op `main`, dan de kaartimport en daarna de controles.
- [x] Go geciteerd; Task 9 van ronde 5 afgevinkt; HANDOVER en CLAUDE.md bijgewerkt; gepusht. _(2026-12-07, productie `7a7a1d2`.)_

### Task 2: Instelbare drempel voor "Alles met kans ≥ X %" (J13, Q9)
**Files:**
- Modify: `server/services/hikeService.js` (`SETTING_RULES`: `voorstelDrempel: { min: 50, max: 99, integer: true }`, ontbreekt → 90);
  `server/services/voorstelService.js` en `server/routes/voorstellen.js` (route `POST /api/hikes/:id/voorstellen/alles-boven` met
  `{ drempel, verwacht }`; de oude route `alles-boven-90` blijft werken met 90); `server/logic/voorstellen.js` (`BULK_KANS` wordt alleen de
  standaard); `public/js/hike/voorstellen.js` (keuzelijst naast de knop, tekst "Alles met kans ≥ X % overnemen (n)"); `public/sw.js`
- Test: `test/voorstellen.api.test.js`, `test/voorstellen.page.test.js`

**Interfaces:**
- Produces: `bulkAantal(lijst, drempel)` (client) en `voorstelService.allesBoven(hikeId, { drempel, verwacht }, by)`.

- [x] **Stap 1: Falende tests:** _(RED: 3 api-tests en de page-import faalden vóór de bouw)_
  - met drempel 80 worden voorstellen met kans 0,85 overgenomen en met kans 0,75 niet;
  - een drempel buiten 50–99 → 400 met de tekst "Drempel moet tussen 50 en 99 % liggen";
  - `verwacht` klopt niet → 409, zoals nu;
  - de keuze blijft na herladen staan (instelling van de hike);
  - de oude route werkt nog.
- [x] **Stap 2: Bouwen**, tot de tests groen zijn; `npm test`. _(volledige suite 788/788 groen)_
- [x] **Stap 3:** controle in de ingebouwde browser op 375 px (keuzelijst ≥ 48 px, de telling verandert mee). Verhoog `sw.js`. _(375 px: keuzelijst 50 px, knop 48 px; telling 2 → 3 → 5 bij 90/80/50 %; keuze 50 % blijft na herladen; `ht-shell-v60`)_
- [x] **Stap 4:** DECISIONS. Commit `feat(voorstellen): instelbare drempel voor overnemen` en push. _(DECISIONS-rij ronde 6 Taak 2)_

**DoD:**
- [x] De drempel is per hike instelbaar (50–99 %), standaard 90 %. _(SETTING_RULES `voorstelDrempel`, route `PUT …/voorstellen/drempel`, standaard 90)_
- [x] Tests groen; browsercontrole gedaan; commit gepusht. _(788/788; 375 px: keuzelijst 50 px, telling 2→3→5; `bf9d317` gepusht; review goedgekeurd.)_

### Task 2b: Rustige teller "Nog te versturen" op het patrouillescherm (J17, Q11)
**Files:**
- Modify: `public/js/patrol.js` (`renderStatus`); `public/patrol.html` (label "Versturen"); `public/sw.js`
- Create: `public/js/patrol/wachtrij.js` (`wachtrijStand({ queued, online, lastSentAt }, nu, vorige) → { tekst, toestand, sinds }`)
- Test: `test/patrol.wachtrij.test.js`

- [x] **Stap 1: Falende tests** _(test/patrol.wachtrij.test.js: RED = module ontbreekt; GREEN 7/7)_ voor `wachtrijStand`:
  - online, wisselend 0 en 1 in de wachtrij, laatste verzending 3 s geleden → steeds "Alles verstuurd" (`goed`);
  - online, 3 wachtend gedurende 10 s → nog "Alles verstuurd"; na 15 s → "3 locaties wachten" (`let-op`);
  - offline met 12 → "12 locaties wachten op verbinding" (`let-op`);
  - laatste verzending > 3 min geleden terwijl er getrackt wordt → `fout`, zoals nu;
  - de tekst verandert hoogstens één keer per 5 s (behalve van en naar offline);
  - enkelvoud: "1 locatie wacht".
- [x] **Stap 2: Bouwen.** Het getal in de oude vorm verdwijnt; het cijferfont alleen als er een getal staat. _(public/js/patrol/wachtrij.js; renderStatus; `ht-num` alleen bij een getal)_
- [x] **Stap 3:** controle in de ingebouwde browser op 375 px, met `scripts/simulate.js` (goede verbinding: de tekst blijft staan;
  offline zetten via DevTools: de tekst wordt oranje met het aantal). Verhoog `sw.js`. _(375 px, simulator + fakegeo: online 20 s steeds "Alles verstuurd"; offline via `navigator.onLine`-override + `offline`-event + geblokkeerde API-fetch: oranje "1/2/3 locaties wachten op verbinding"; terug online direct "Alles verstuurd"; `ht-shell-v61`)_
- [x] **Stap 4:** commit `fix(patrouille): rustige teller voor versturen` en push. _(f00f241, fixes 69285cd en bed98ad; gepusht)_

**DoD:**
- [x] Bij een goede verbinding springt er niets meer; offline is het aantal duidelijk; commit gepusht. _(koude start, GPS-gat en trage verbinding blijven "Alles verstuurd" (tests + scenario's); offline oranje met aantal (375 px); review na 2 fixrondes schoon)_

### Task 3: Post — datamodel en beheer (J1–J4, J11, J15, Q3, Q6)
**Files:**
- Modify: `server/db/index.js` (migratie: `checkpoints.post INTEGER NOT NULL DEFAULT 0`, `checkpoints.post_instellingen TEXT`, tabel
  `post_bezoeken (id, hike_id, team_id, checkpoint_id, soort 'aan'|'af', reden, at, by)` met index op `(hike_id, checkpoint_id)`);
  `server/db/repo.js`; `server/services/checkpointService.js` (`zetPost(checkpointId, instellingen, by)`); `server/routes/checkpoints.js`
  (`PUT /api/checkpoints/:id/post`); `public/js/beheer.js` (pop-up van een checkpoint: schakelaar "Dit is een post" en daaronder de
  instellingen); `server/logic/qr.js` (codesoort `post`, deel `${hikeId}:post:${checkpointId}`); `public/js/qr-blad.js` (blad per post); `public/sw.js`
- Create: `server/logic/post.js` (`normaliseerPost(invoer) → PostInstellingen`, validatie en standaarden)
- Test: `test/post.test.js`, `test/post.api.test.js`, `test/db.migration.test.js`

**Interfaces:**
- Produces: `PostInstellingen = { naam: string|null, straalM: 30, pauze: boolean, start: { gps: boolean, qr: boolean, leiding: boolean },
  einde: { weglopen: boolean, leiding: boolean }, maxMin: number|null (1–120), verplicht: boolean, alleenOpLocatie: boolean,
  bedienAfstandM: 100 (25–500) }`.
  Standaard bij aanvinken: `pauze: false`, alle `start` en `einde` aan, `maxMin: null`, `verplicht: false`, `alleenOpLocatie: false`.
  Wordt `verplicht` aangezet, dan gaan `start.qr` en `start.leiding` standaard aan (Q6, beveiliging 3).
- Checkpoint-JSON krijgt `post: boolean` en `postInstellingen: PostInstellingen|null`.

- [x] **Stap 1: Falende tests:** _(test/post.test.js, test/post.api.test.js, test/db.migration.test.js: RED, 11 tests)_
  - een oude database krijgt de kolommen zonder fouten, en bestaande checkpoints zijn geen post;
  - `normaliseerPost` vult de standaarden in en weigert met een duidelijke tekst: `straalM` buiten 10–100, `maxMin` buiten 1–120, en
    pauze aan terwijl geen enkele start-regel aan staat ("Kies minstens één manier waarop de pauze begint");
  - alleen leiding mag een post zetten; een patrouille krijgt 403;
  - een post kan alleen gezet worden bij een hike die nog niet is afgerond;
  - de QR-code `post` met het verkeerde checkpoint-id wordt geweigerd;
  - een verplichte post met QR én postleiding uit geeft in beheer de waarschuwing "Bij een verplichte post kan de patrouille alleen via GPS
    bezocht worden. Zet de QR-code of de postleiding aan." (opslaan mag wel).
- [x] **Stap 2: Bouwen**, tot de tests groen zijn. _(11/11 groen; volle suite 815/815)_
- [x] **Stap 3: Beheer** _(375 px: teken op marker, schakelaars 48 px, waarschuwing, QR-blad 1 blad per post; sw v62)_ in de ingebouwde browser op 375 px:
  - een post staat op de kaart met een eigen teken (nieuw icoon via `docs/design-system/` en `export-app.mjs`);
  - de instellingen zijn in B1-Nederlands;
  - het QR-blad heeft een blad per post.

  Verhoog `sw.js`.
- [x] **Stap 4:** DECISIONS. _(rij Taak 3)_ Commit `feat(post): checkpoint als post — datamodel en beheer` en push.

**DoD:**
- [x] Migratie additief en getest; post aan en uit te zetten in beheer; QR-blad per post. _(test/db.migration.test.js, post.api.test.js; browser: aan/uit en QR-blad met 1 blad per post)_
- [x] Tests groen; browsercontrole gedaan; commit gepusht. _(fce8223 + fixronde 1: 822 tests, 821 groen + mapmatch-rekentijd alleen groen; 375 px: 8 markers op gelijke afstand, slepen verplaatst het juiste checkpoint, postteken zichtbaar)_

### Task 4: Post — aanwezigheid met GPS-onzekerheid (J3a, J4a, J5, Q2, Q7)
**Files:**
- Create: `server/logic/postAanwezig.js`
- Test: `test/postAanwezig.test.js`

**Interfaces:**
- Consumes: het Kalman-filter van m1 uit `server/logic/voorstellen.js`. Haal de filterstap eruit als export, zonder dat m1 anders gaat
  rekenen; de gelijkheidstest van m1 blijft groen.
- Produces: `maakAanwezigheid({ post: { lat, lon, straalM } }) → { stap(fix) → 'aangekomen' | 'weg' | null, toestand: 'weg' | 'bij' }`.
  Regels uit Q2: aangekomen = kans ≥ 0,9 binnen `straalM`, twee fixes op rij; weg = kans ≤ 0,1 binnen `straalM + 10`, 60 s aan één stuk.
  Elke gebeurtenis heeft `{ soort, at, bevestigdOp }`: `at` is het teruggezette moment (aankomen = eerste fix van de reeks, weg = laatste
  fix nog binnen `straalM`), `bevestigdOp` het moment dat de regel het zeker wist.
  De aanwezigheid draait voor **elke** post, ook zonder pauze: hij bepaalt ook "bezocht" (Task 8) en het postlogboek (Task 7).

- [x] **Stap 1: Falende tests**, met nagebootste fixes uit `scripts/simulatie/` (klassen T1–T5): _(test/postAanwezig.test.js, RED: ERR_MODULE_NOT_FOUND; fixes uit nieuw scripts/simulatie/post.js)_
  - een patrouille die 10 min bij de post staat en dan wegloopt → precies één `aangekomen` en één `weg`;
  - langs de post lopen zonder te stoppen, op 20 m → geen `aangekomen`;
  - T1 (slechte GPS) die 10 min op 25 m van de rand staat → hoogstens één `aangekomen` en geen `weg` zolang hij blijft staan;
  - een gat van 3 min zonder fixes bij de post → geen `weg`;
  - `at` van `weg` ligt binnen 10 s van het echte vertrek (rustige GPS), niet 60 s later;
  - m1 rekent hetzelfde als vóór de refactor (bestaande gelijkheidstest).
- [x] **Stap 2: Bouwen**, tot de tests groen zijn. _(6/6 groen; m1-gelijkheid test/voorstellen.gelijk.test.js + achteraf.test.js groen; aanvulling stilstaan ≤ 0,6 m/s in DECISIONS)_
- [x] **Stap 3:** _(post-bank.js, 3640 runs in ± 3 s; VALIDATION "Ronde 6 Taak 4"; nooit aangekomen 0 %; T3 p95 53 s > 30 s → gemeld met opties A/B)_ meet op de bank, per telefoonklasse en per omgeving, met een nieuw script `scripts/onderzoek/post-bank.js` (patrouilles
  die 3–15 min bij een post staan):
  - **nooit aangekomen** (gemiste post) en **vals aangekomen** (langsgelopen zonder te stoppen);
  - **te vroeg weg**;
  - de **fout in de pauzeduur** (mediaan en p95).

  Doel: mediaan ≤ 10 s en p95 ≤ 30 s. "Nooit aangekomen" telt voor de risico's van keuze B (Q6) en komt in het rapport per omgeving.
  Zet het resultaat in VALIDATION. Commit `feat(post): aanwezigheid bij de post met GPS-onzekerheid` en push.

**DoD:**
- [x] Tests groen; m1 ongewijzigd; bankmeting _(tests groen, m1-gelijkheid groen; doel pauzeduur niet gehaald voor T3 (p95 53 s) en in bos; verschil gemeld aan de gebruiker; opties A/B gemeten, standaard Q2; commits 7517084, 4fdbef1, c7d402e)_ per klasse en omgeving in VALIDATION (doel pauzeduur gehaald, of het verschil gemeld); commit gepusht.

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
  - realtime `postPauze { teamId, checkpointId, postNaam, status: 'aan' | 'uit' | 'waarschuwing' | 'vertrek_twijfel' | 'vertrek_vervalt', reden, eindigtOm: number|null, at, bevestigdOp }`
    (`at` = het teruggezette moment, `bevestigdOp` = nu; het verschil is de sprong die de patrouille uitgelegd krijgt);
  - `GET /api/patrol/status` krijgt `postPauze: { postNaam, sinds, eindigtOm } | null`.
  - Een GPS-start of GPS-einde schrijft het klokevent met het teruggezette `at` uit Task 4, maar nooit vóór het laatste klokevent van
    die patrouille. Elke aan- en afmelding komt in `post_bezoeken`.

- [x] **Stap 1: Falende tests:** _(test/postPauze.test.js 30 tests, test/postPauze.api.test.js 9 tests; zie task-5-report)_
  - elke start-regel apart (GPS, QR, leiding) start de pauze, maar alleen als die regel aan staat;
  - elke einde-regel apart (weg, leiding, max) beëindigt hem, maar alleen als die regel aan staat;
  - een handmatige pauze van leiding (`by` zonder `post:`) wordt niet automatisch beëindigd;
  - geen start als de klok niet loopt;
  - stoppen of finishen tijdens een postpauze → de pauze is netjes dicht en er komt geen waarschuwing meer;
  - Q7: na het einde start de GPS geen tweede pauze bij dezelfde post, maar leiding kan het wel;
  - de waarschuwing komt 2 min vóór het einde (`postWaarschuwMin`, 1–10, standaard 2);
  - na 30 min zonder einde-regel → een melding aan leiding ("Patrouille … staat al 30 minuten op pauze bij post …");
  - geen stilstandmelding tijdens een postpauze;
  - de looptijd in de uitslag telt de postpauze niet mee;
  - het einde door weglopen staat op het teruggezette moment, dus de pauze is niet 60 s te lang;
  - een teruggezet moment vóór het laatste klokevent wordt dat klokevent.
- [x] **Stap 2: Bouwen**, tot de tests groen zijn; `npm test`. _(volledige suite 870/870 groen; commits 9fdc796, 55abf8c, 41add35)_
- [x] **Stap 3:** DECISIONS. Commit `feat(post): automatisch pauzeren bij een post` en push.

**DoD:**
- [x] Alle regels uit J3, J4, Q1, Q7 en Q8 getest; Review Focus 1–3 getest; commit gepusht. _(RF1: "30 min op pauze zonder maximale tijd → één melding…"; RF2 (teruggezette tijden): "einde door weglopen…", "een teruggezet moment vóór het laatste klokevent…"; RF3: "stoppen door leiding tijdens een postpauze…", "finish door GPS tijdens een postpauze…", "scan na een stop…"; Q8: "Q8: geen routeminuten uit een postpauze…"; gepusht 9fdc796, 55abf8c, 41add35)_

### Task 6: Post — patrouillescherm (J6–J10)
**Files:**
- Modify: `public/patrol.html`, `public/js/patrol.js` (blok "Pauze bij post …" met aftelling); `public/js/shared/melding.js` (indien
  nodig); `public/sw.js`
- Test: `test/patrol.post.test.js` (pure helpers: tekst en aftelling uit `eindigtOm` en de servertijd)

- [x] **Stap 1: Falende tests** voor de helpers: _(test/patrol.post.test.js, 9 tests; server: test/postPauze.test.js "postLabel … zonder naam")_
  - `pauzeTekst({ postNaam, eindigtOm }, nu)` → "Pauze bij post Molen — nog 4:59" of zonder maximale tijd "Pauze bij post Molen — de klok staat stil";
  - de meldingteksten: start "De klok staat stil: pauze bij post Molen.", waarschuwing "Over 2 minuten loopt jullie tijd weer.",
    einde "De klok loopt weer.";
  - bij een teruggezet einde (GPS): tijdens het controleren "Vertrek bij post Molen gezien — we controleren het nog even."; daarna de
    melding "De klok loopt weer sinds 14:09, toen jullie bij post Molen vertrokken. De minuut sinds jullie vertrek telt mee." (of
    "De 2 minuten sinds …") en 30 s lang "+1:02 (vertrek 14:09)" naast de klok;
  - bij een teruggezet begin: "De pauze telt vanaf 14:02, toen jullie bij post Molen aankwamen.";
  - valt het vertrek toch weg (de patrouille blijft), dan verdwijnt de regel "we controleren het nog even" zonder melding;
  - de aftelling volgt de servertijd (klokverschil telefoon); na herladen komt de stand uit `/api/patrol/status`.
- [x] **Stap 2: Bouwen.** Een melding (30 s, met piep zoals bij de andere patrouillemeldingen) bij start, waarschuwing en einde. _(melding 30 s + trilling/toon; a636460)_
- [x] **Stap 3:** controle in de ingebouwde browser op 375 px, met `scripts/simulate.js` en een post met maximaal 5 min: start, aftelling,
  waarschuwing, einde, en herladen midden in de pauze. Verhoog `sw.js`. _(gedaan: GPS-fixes i.p.v. simulate, post max 5 min; sw v67)_
- [x] **Stap 4:** commit `feat(post): pauze zichtbaar voor de patrouille` en push. _(a636460, fix 9569aa0; 880/880 groen)_

**DoD:**
- [x] J6–J10 in de browser gezien; Review Focus 5 getest; commit gepusht. _(375 px, GPS-fixes, post max 5 min: twijfelregel, teruggezet begin/einde, +1:21-chip, einde door max; herladen midden in pauze uit /api/patrol/status; a636460 + 9569aa0 gepusht)_

### Task 7: Post — leiding: postscherm, paneel, log, uitslag (J3c, J4b, J12, J15, J16, Q4, Q10)
**Files:**
- Modify: `public/leiding.html`, `public/js/leiding/panel.js` (label "Pauze bij post …" en de knoppen "Pauze aan" en "Verder");
  `public/js/leiding/main.js` (postscherm); `public/js/hike/logTekst.js`; `server/services/export.js` (CSV-kolom `Pauze bij posten` in
  minuten); `server/routes/hikes.js` (uitslag: pauzetijd bij posten per team; `GET /api/hikes/:id/posten/:checkpointId` met logboek en stand
  per patrouille); `server/services/postPauze.js` (locatiecheck van de leiding op de server, Q10); `public/sw.js`
- Create: `public/js/leiding/postscherm.js`
- Test: `test/postscherm.page.test.js`, `test/export.test.js`

- [x] **Stap 1: Falende tests:** _(RED vastgelegd; `test/postStand.test.js`, `test/postscherm.api.test.js`, `test/postscherm.page.test.js`, `test/export.test.js`)_
  - het postscherm sorteert patrouilles "bij de post" bovenaan en dan op afstand;
  - "Pauze aan" en "Verder" roepen `postPauze` aan met reden `leiding`;
  - een knop is alleen te zien als de regel aan staat;
  - de CSV heeft de kolom met de juiste minuten;
  - het log toont "Pauze bij post Molen (GPS)", "… (QR)", "… (leiding: <naam>)" en de reden van het einde;
  - het postlogboek toont elke aan- en afmelding met tijd en reden ("14:02 Patrouille Uil aangemeld (GPS)", "14:09 afgemeld
    (weggelopen)"), nieuwste bovenaan, en werkt live bij;
  - per patrouille precies één stand: **Nu hier**, **Geweest** (met tijd) of **Nog niet geweest**;
  - met `alleenOpLocatie` aan geeft de server 403 "Je bent niet bij deze post" als de laatste leidinglocatie ontbreekt, ouder is dan 2 min
    of verder dan `bedienAfstandM` ligt; met de schakelaar uit werkt het overal; kijken mag altijd.
- [x] **Stap 2: Bouwen.** _(`a85f0dd` + fixronde 1 `525116f`)_
- [x] **Stap 3:** controle in de ingebouwde browser op 375 px (postscherm met 3 patrouilles, knoppen ≥ 48 px). Verhoog `sw.js`. _(375 px: postscherm 3 patrouilles, knoppen 48 px, grijze Q4-staat en kaartknop; sw v68)_
- [x] **Stap 4:** commit `feat(post): postscherm en overzicht voor leiding` en push. _(`a85f0dd`, `525116f` gepusht)_

**DoD:**
- [x] J12, J15, J16 en Q4 zichtbaar; tests groen; commit gepusht. _(906/906 groen; review schoon)_

### Task 8: Verplichte post — keuze B met beveiligingen (J11, Q6)
**Files:**
- Modify: `server/logic/progress.js` (`statusesFrom` met verplichte posten); `server/services/tracking.js` (melding bij een checkpoint ná
  een niet-bezochte verplichte post); `server/services/postPauze.js` (`bezocht`); `server/routes/hikes.js` en `public/js/hike/*` (status
  "wacht op post …" in uitslag en paneel); `public/js/leiding/panel.js` (knoppen "Post bezocht" en "Vrijgeven zonder bezoek");
  `public/js/patrol.js`; `public/sw.js`
- Test: `test/progress.test.js`, `test/post.verplicht.test.js`

**Interfaces:**
- Produces: `statusesFrom({ …, verplicht: Map<seq, bezochtOp: number|null> })`. Hits ná een verplichte post die nog niet bezocht is, krijgen
  status `wacht_op_post`. Ze blijven bewaard en tellen weer mee, met hun eigen tijd, zodra de post bezocht is (ook als dat later wordt vastgelegd).
- `bezocht(teamId, checkpointId) → number|null` (vroegste moment) uit vijf bronnen: hit op de post, aanmelding in `post_bezoeken`,
  `post`-scan, postleiding, of een override `hit` / goedgekeurd voorstel.
- **Voorstellen:** een post is ook een checkpoint, dus de controle na de hike (m1) doet ook voorstellen voor posten. Een goedgekeurd
  voorstel telt als bezocht, en de checkpoints erna tellen dan met terugwerkende kracht weer mee. Omdat die controle pas na het afronden
  draait, komt er **ook een live postvoorstel**: krijgt een patrouille "wacht op post …", dan rekent de server m1 op de fixes tot nu toe,
  alleen voor die post. Leiding ziet dan in de melding "Waarschijnlijk wel geweest (kans 94 %, dichtstbij 8 m)" met de knop "Post bezocht".
  Zonder voorstel: "Geen spoor bij de post gevonden."
- "Vrijgeven zonder bezoek" = override `vrijgegeven` op de post: de hits erna tellen, de post zelf telt niet als gehaald.

- [x] **Stap 1: Falende tests:** _(test/post.verplicht.test.js, test/postVerplicht.logic.test.js, test/progress.test.js; RED vastgelegd, fixronde 1 ook)_
  - een niet-bezochte verplichte post zet de checkpoints erna op `wacht_op_post`; er wordt niets weggegooid;
  - een late QR-scan of een akkoord van leiding zet ze terug op `hit`, met hun eigen tijd;
  - elk van de vijf bronnen van "bezocht" werkt;
  - de regel van drie op rij keurt een verplichte post nooit vanzelf goed;
  - "Vrijgeven zonder bezoek" laat de hits erna meetellen; de post blijft niet gehaald;
  - een gewone post en een gewoon checkpoint werken zoals nu;
  - de melding aan de patrouille ("We hebben jullie nog niet bij post … gezien. Scan de QR-code van de post of vraag het de postleiding.")
    en aan leiding komt één keer per post per patrouille, en niet meer na een bezoek;
  - uitslag en export tonen "wacht op post …" en tellen die checkpoints niet als gehaald;
  - na de hike: een goedgekeurd voorstel voor de post maakt de checkpoints erna weer `hit`;
  - tijdens de hike: het live postvoorstel geeft dezelfde kans als m1 achteraf op dezelfde fixes, en rekent ≤ 50 ms per patrouille.
- [x] **Stap 2: Bouwen**; `npm test`. _(930/930 met --test-concurrency=4; live postvoorstel ± 19 ms warm voor 3600 fixes)_
- [x] **Stap 3:** controle in de ingebouwde browser op 375 px: patrouille, paneel en uitslag. Verhoog `sw.js`. DECISIONS. _(375 px: patrouillemelding, paneel "Wacht op post Knopen" met knoppen 48 px hoog, uitslag "2 wacht op post", na "Post bezocht" weer hit; sw v69)_
  Commit `feat(post): verplichte post (blokkeren met beveiligingen)` en push.

**DoD:**
- [x] Keuze B met de zes beveiligingen uit Q6 gebouwd en getest; niets wordt weggegooid; voorstellen (achteraf en live) tellen als bezocht; commit gepusht. _(f71cb86, 09cb383)_

### Task 9: Validatie posten (alle J's)
- [x] `scripts/simulate.js` met een scenario met 2 posten:
  - één met maximaal 5 min en alle regels aan;
  - één verplicht (keuze B), met QR en postleiding aan; één patrouille slaat hem over en één komt laat terug.

  10 teams, waarvan 1 met slechte GPS (T1). Leg de uitkomst vast in VALIDATION.
  _(`--scenario posten`, fixronde 1: echte loopsnelheid en een fix per 3 s bij posten, 12 patrouilles; slechte GPS = T3 en T5 in bos (T1 is de beste klasse, R6), T1 als referentie;
  21 GPS-pauzes, hoogstens 1 per post per patrouille; fout t.o.v. tijd binnen de straal −3 tot +7 s, t.o.v. de stilstand +35 tot +44 s; max precies 300 s;
  4 meldingen post_verplicht (1 per patrouille); wacht_op_post → 0 na terugkeer, "Post bezocht", vrijgeven en late QR; CSV klopt; dekkingstabel en 3 bevindingen
  (o.a. late QR-scan start een pauze die niet vanzelf stopt). VALIDATION "Ronde 6 Taak 9")_
- [x] Browsercontrole op 375 px: beheer, patrouille, leiding en postscherm. Screenshots alleen met nepdata.
  _(alle knoppen ≥ 48 px, geen horizontale scroll; aandachtspunt: post-pop-up in beheer breder dan de kaart — VALIDATION)_
- [x] DoD afgevinkt; commit `docs: validatie posten` en push.

### Task 10: Wegennet vervolg — voorregistratie (J14)
- [x] Leg vóór de eerste run in `docs/DECISIONS.md` vast:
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
- [x] Commit `docs(decisions): wegennet vervolg — vooraf vastgelegd` en push. Dit gebeurt **vóór** elke run. _(rij "Ronde 6 Taak 10" in DECISIONS, vóór de eerste run.)_

### Task 11: Route op het wegennet leggen (onderzoeksmodule)
**Files:**
- Create: `scripts/onderzoek/route-op-wegennet.js` (`legOpWegennet(route, graph) → { route, afwijkingM: { mediaan, p95, max }, stukkenZonderWeg }`),
  met map-matching van de dicht bemonsterde routelijn via `server/geo/mapmatch.js`
- Test: `test/route-op-wegennet.test.js`

- [x] **Stap 1: Falende tests:** _(test/route-op-wegennet.test.js, 4 tests; RED: module ontbrak; GREEN 4/4)_
  - een route die al op OSM ligt, blijft binnen 1 m gelijk;
  - een route die 4,5 m naast de weg ligt, komt op de weg;
  - een stuk dwars door een weiland (geen weg binnen 25 m) blijft zoals getekend en telt in `stukkenZonderWeg`;
  - een rotonde of een lus blijft één doorlopende lijn.
- [x] **Stap 2: Bouwen.** _(scripts/onderzoek/route-op-wegennet.js; analyse scripts/onderzoek/route-op-wegennet-analyse.js: Rotterdam getekend 55, op wegennet 26, echt 25; oorzaak = verschuiving naar parallelle fiets-/voetpaden, niet DP; parameters in DECISIONS)_ Zoek ook uit waarom de getekende route in GPX-proef (b) meer checkpoints gaf (Rotterdam 55 in plaats van 25):
  met de getekende route, met de route op het wegennet en met de echte route, per gebied. Zet het in het rapport.
- [x] **Stap 3:** commit `feat(onderzoek): route op het wegennet leggen` en push. _(commits 2821f2a en f41b841, gepusht naar origin/main)_

### Task 12: Wegennet vervolg — runs en beslismoment
- [x] Draai alle sets uit Task 10 in de achtergrond (`--werkers 4`). Neem de controle exact over. _(A, B, C, D-bank, D-gpxb gedraaid; controle `uit` 4,53 / 0,22 / 3,96 en `uit ∪ m2 live60` 0,51 / 0,36 exact)_
- [x] Schrijf het rapport `docs/onderzoek/2026-12-..-wegennet-vervolg.md`: per regel ✔/✘, cijfers, beperkingen en advies. Ook: wat
  het op het wegennet leggen betekent voor het **gewone** afstrepen (aantal checkpoints, gemist en vals bij `uit` met en zonder). _(`docs/onderzoek/2026-12-08-wegennet-vervolg.md`)_
- [x] Zet de uitkomst in DECISIONS en VALIDATION. Commit `docs(onderzoek): wegennet vervolg — beslismoment` en push. _(rij "Ronde 6 Taak 12"; VALIDATION-sectie ronde 6 Taak 12)_
- [x] Slaagt een regel, dan komt het bouwen als plan in de volgende ronde, ter goedkeuring. Slaagt er geen, dan wachten we op echte
  proefloopdata. _(regel (II) geslaagd → voorstel volgende ronde: W3 als steun voor m1, ter goedkeuring; niets gebouwd in ronde 6)_

### Task 13: Overdracht ronde 6 en uitrol — uitrol alleen na go
- [x] HANDOVER en CLAUDE.md bijgewerkt: wat af is, wat in productie staat, de uitkomst van Task 12, en de `sw.js`-versie lokaal en in productie. _(HANDOVER sectie "Ronde 6"; CLAUDE.md Stand; lokaal `ht-shell-v70`, productie `ht-shell-v59`)_
- [x] Eindreview (subagent-driven) en één fixgolf. _(fixgolf `6ad88b7`, e2e herhaald `6789aa4`; VALIDATION gecorrigeerd in de overdrachtscommit)_
- [ ] (wacht op go van de gebruiker) Uitrol na een geciteerde go: back-up, `printenv`, `/api/health`, `/sw.js`; bestaande checkpoints zijn geen post.
- [x] Commit `docs: overdracht na ronde 6` en push.

## Buiten dit plan
- Testen op echte telefoons (de gebruiker bepaalt wanneer), nu ook de postpauze: GPS bij een echte post, de QR van de post en de aftelling met het scherm uit.
- `gpsAdaptief` (K8, N3): beslissen na echte data.
- Opnieuw rekenen van voorstellen na een run met `fout`.
