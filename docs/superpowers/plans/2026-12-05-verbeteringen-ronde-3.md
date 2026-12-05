# Verbeteringen ronde 3 — Implementatieplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Doel:** de wensen van 2026-12-05 (na de uitrol van ronde 2) uitvoeren:
- QR-blad goed uitgelijnd, met een keuze hoeveel codes per A4;
- sneller teams invoeren en een duidelijke route naar de wedstrijdmodus;
- wedstrijdmodus ook omzetten als er al patrouilles zijn;
- duidelijke datum bij de kaartdata, geen oranje menuknop, een "Wie ben jij?"-pil;
- rustige meldingen in de wedstrijdmodus (alleen in het meldingenscherm, sorteerbaar);
- een live route naar de finish voor patrouilles die door leiding gestopt zijn;
- de geparkeerde punten uit de eindreview van ronde 2.

**Architectuur:** zelfde stack (Node ≥ 24, Express, Socket.IO, `node:sqlite`, vanilla JS + Leaflet, geen build-stap). Geen schemawijziging nodig.

**Spec:** `docs/superpowers/specs/2026-12-02-hike-tracker-design.md` + eisen G1–G13 hieronder + keuzes L1–L9.

**Status:** ✅ **goedgekeurd door de gebruiker op 2026-12-05**, inclusief alle keuzes L1–L9, de eisen G1–G13 en Taak 12. ✅ **Uitgevoerd en uitgerold op 2026-12-05** (taken 1–13, alle DoD afgevinkt).
Uitvoering: subagent-driven, in een nieuwe sessie (startprompt: `docs/superpowers/plans/2026-12-05-startprompt-ronde-3.md`).
Volgorde: Taak 1 t/m 13.

## Eisen (wensen van de gebruiker, 2026-12-05)
| # | Eis | Taak |
|---|---|---|
| G1 | QR-blad: codes worden niet meer afgekapt (goede uitlijning op het papier) | 1 |
| G2 | QR-blad: standaard 15 per A4, en een keuze hoeveel codes per A4, alleen met opties waarbij de QR-codes goed leesbaar blijven | 1 |
| G3 | Na "Team toevoegen" staat de cursor meteen weer in het veld Naam voor de volgende patrouille | 2 |
| G4 | Bij teams toevoegen in een concept: aanwijzing "meer dan 6 patrouilles → zet de wedstrijdmodus aan", met een link naar die instelling | 3 |
| G5 | Wedstrijdmodus: "(veel patrouilles)" wordt "(7 tot en met 150 patrouilles)"; de tekst "Dit kan alleen zolang er nog geen patrouilles zijn" verdwijnt; omzetten kan ook als er al patrouilles zijn, na de vraag "Weet je het zeker? Alle patrouilles die je nu hebt ingevuld worden verwijderd." | 4 |
| G6 | Kaartdata: na "Kaartdata bijwerken" is duidelijk dat het vandaag is opgehaald (nu staat er alleen de datum van de gegevens bij Geofabrik) | 5 |
| G7 | Van Beheer naar Live kaart: de menuknop wordt niet meer oranje | 6 |
| G8 | "Wie ben jij?": "Later" sluit de vraag niet helemaal, maar maakt er een kleine pil bovenaan de pagina van met alleen de hoofdvraag; tik op de pil → de vraag opent weer | 7 |
| G9 | Wedstrijdmodus: meldingen (buiten de route, geen checkpoint) komen niet als pop-up, alleen in het meldingenscherm; zo kan één leiding de meldingen als taak bijhouden en worden de anderen niet gestoord | 8 |
| G10 | Meldingenscherm: sorteren per patrouille of op meest recent (keuze) | 8 |
| G11 | Stopt leiding een patrouille met de hand (één patrouille of "Stop alle"), dan krijgt die patrouille de live kaart te zien (ook als die uit stond) met automatisch een live route naar de finish, vanaf waar ze op dat moment is | 9 |
| G12 | Geparkeerd na eindreview ronde 2, power-ups: (1) bij een serverfout (5xx) blijft de aankoopsleutel bewaard; (2) de sleutel overleeft herladen en een herhaald antwoord wordt niet als nieuw getoond | 10 |
| G13 | Geparkeerd na eindreview ronde 2, teksten en opruimwerk: (3) "Alle aanzetten" ook in de gewone modus; (4) pop-uplijst in de wedstrijdmodus "Patrouille 12: gehaald"; (5) leesbare tekst voor `team.enable-all` en alle andere logregels; (6) één naamhulp (`weergaveNaam`) in plaats van de dubbele hulpjes | 11 |

## Gevonden oorzaken (onderzoek 2026-12-05)
- **G1 QR-blad:**
  - Het blad is één doorlopend raster van 2 kolommen met een vaste vakhoogte van 68 mm en een paginascheiding via `break-after` op elk 8e vak.
  - Browsers houden zich in een raster niet betrouwbaar aan `break-after`. Een rij kan over de paginarand vallen en wordt dan afgekapt.
  - De printdialoog ("Aanpassen aan pagina") schaalt soms mee.
  - Oplossing: elke pagina een eigen blok met vaste A4-maat, met daarin het raster. De scheiding komt tussen de blokken.
- **G6 Kaartdata:**
  - De app toont `replicationTimestamp` van Geofabrik, de datum en tijd van de OSM-gegevens in het bestand. Geofabrik maakt het bestand 's nachts van de gegevens van de vorige avond.
  - In productie: gegevens van 4 december 22:21, door de gebruiker opgehaald op 5 december 12:46 (`importedAt`).
  - De update werkte dus; alleen de tekst noemt de verkeerde datum.
- **G7 Menuknop:**
  - Geen fout, maar bedoeld gedrag uit E4. Een browser speelt pas geluid af na een tik op de pagina.
  - Staat het geluid "aan" en heb je op de nieuwe pagina nog niet getikt, dan krijgt de menuknop een oranje aandachtsrand tot de eerste klik (`--blad`, `leiding.css` r. 212).
  - Slepen van de kaart telt niet als klik.
- **G8 "Wie ben jij?":** in `public/js/shared/contact.js` maakt "Later" de kaart leeg en verbergt hem. Het patrouillescherm gebruikt hetzelfde onderdeel.
- **G9 Meldingen:** elke nieuwe melding geeft een pop-up met "Gezien" en een piep (`panel.js` → `hub.on('alert')` → `toast` + `beep`). Een power-up-aankoop geeft ook een pop-up (`main.js`). In de wedstrijdmodus kan dat met 100+ patrouilles een stroom pop-ups worden.
- **G11 Stoppen:**
  - Na een stop blijft de patrouilletelefoon locaties sturen. De leiding ziet de patrouille dus nog bewegen.
  - **Maar de server streept daarbij nog checkpoints af** (`tracking.js` kijkt bij het afstrepen niet naar de klokstatus). Loopt een gestopte patrouille via de route terug naar de finish, dan kan ze nog checkpoints "halen".
  - Meldingen voor gestopte patrouilles stopt de meldingenlus al (`alertLoop.js`).
  - Na "Hike afronden" weigert de server alles voor patrouilles (403 "Deze hike is niet actief").
  - Routeren over het wegennet bestaat al voor leiding (`server/routes/navigate.js`, `shortestPath`) en voor "Breng mij terug".

## Keuzes (alle goedgekeurd 2026-12-05)
| # | Keuze | Voorstel | Alternatief | Status |
|---|---|---|---|---|
| L1 | QR-codes per A4 | **Standaard 15** (3 × 5). Keuze op het QR-blad: **8, 12, 15 of 20 per A4**. Bij elke keuze is de QR ≥ 30 mm (8 en 12: ± 45 mm; 15 en 20: ± 33 mm). Meer dan 20 maakt de QR kleiner dan 30 mm en valt af. De keuze wordt per apparaat onthouden. *(Noot na ronde 3: QR-vak bij 15/20 vergroot naar 38 mm, zodat het symbool ook bij "Aanpassen aan pagina" ≥ 30 mm blijft; zie DECISIONS.)* | — | ✅ goedgekeurd |
| L2 | Geldt het nieuwe blad ook voor de gewone modus (max. 6 teams met naam)? | **Ja, zelfde blad en zelfde keuze**; teamnamen tot 2 regels passen in het vak | Gewone modus houdt 8 per A4 | ✅ goedgekeurd |
| L3 | Wedstrijdmodus omzetten met patrouilles | **Alleen in een concept, beide kanten op** (aan én uit), na bevestiging. Alle patrouilles van de hike worden verwijderd (ook hun aanmelding en contactgegevens); daarna voeg je ze opnieuw toe. | Alleen aanzetten met patrouilles; uitzetten pas als de lijst leeg is | ✅ goedgekeurd |
| L4 | Tekst kaartdata | **"Kaartgegevens van 4 december 2026 (Geofabrik). Opgehaald op 5 december 2026 om 12:46."** Na bijwerken met hetzelfde bestand: "Dit was al de nieuwste kaartdata." | Alleen de ophaaldatum tonen | ✅ goedgekeurd |
| L5 | Geluid nog niet actief | **Menuknop blijft neutraal**. In het menu staat bij Geluid "Tik ergens op de pagina om geluid aan te zetten". Geluid wordt al vrijgegeven bij de eerste aanraking (ook slepen of zoomen op de kaart). | Klein stipje op de menuknop | ✅ goedgekeurd |
| L6 | Pil "Wie ben jij?" | **Leiding én patrouille** (één gedeeld onderdeel). De pil blijft staan tot de gegevens zijn ingevuld, ook na herladen. | Alleen op het leidingscherm | ✅ goedgekeurd |
| L7 | Meldingen in de wedstrijdmodus | Zie de deelpunten onder de tabel. | Een schakelaar per apparaat "Meldingen als pop-up" (standaard uit in de wedstrijdmodus, aan in de gewone modus) | ✅ goedgekeurd |
| L8 | Sorteren van meldingen | Zie de deelpunten onder de tabel. | Sorteren alleen in de wedstrijdmodus | ✅ goedgekeurd |
| L9 | Route naar de finish na een handmatige stop | Zie de deelpunten onder de tabel. | Zie de deelpunten onder de tabel | ✅ goedgekeurd |

**L7 – Meldingen in de wedstrijdmodus (voorstel):**
- Geen pop-ups voor meldingen en power-up-aankopen.
- Het tabblad Meldingen toont een teller.
- Het geluid volgt de bestaande geluidsknop per apparaat, hoogstens één piep per 30 s. Zo hoort de leiding met de meldingentaak het (geluid aan), en de anderen zetten het geluid uit.
- Chatberichten aan jou blijven wel een pop-up.

**L8 – Sorteren van meldingen (voorstel):**
- Keuze **"Meest recent"** (standaard) of **"Per patrouille"**.
- "Per patrouille": groepen op patrouillenummer (of teamvolgorde in de gewone modus), met het aantal open meldingen en de nieuwste bovenaan in de groep.
- De keuze wordt per apparaat onthouden.
- Geldt in **beide modi**.

**L9 – Route naar de finish na een handmatige stop (voorstel):**
- **Wanneer:** alleen na een stop door leiding (één patrouille of "Stop alle"). Bij een automatische finish op de finish is geen route nodig.
- **Finish:** het laatste punt van de route.
- **Zichtbaarheid:** de kaart is zichtbaar zolang de klok gestopt is. "Hervat" door leiding → terug naar normaal.
- **Verversen:** de route wordt elke 30 s ververst, en meteen als de patrouille > 25 m van de getekende lijn loopt. De patrouille ziet de loopafstand en een schatting in minuten.
- **Na een stop telt er niets meer:** geen checkpoints, geen nieuwe start of finish; hervatten zet dit terug. De telefoon blijft locaties sturen, zodat leiding ziet waar ze lopen.
- **Na "Hike afronden":** de patrouille houdt de laatste route en haar eigen stip op de kaart (alleen op de telefoon, er wordt niets meer verstuurd), met "De hike is afgerond. Volg de route naar de finish." De route ververst dan niet meer.
  - Alternatief: de server geeft tot 3 uur na afronden nog een route naar de finish (geen andere gegevens).

## Global Constraints
- UI-teksten in eenvoudig Nederlands (B1), mobiel-eerst: controle op 375 px, tikdoelen ≥ 48 px.
- Design-systembestanden (`public/css/bospad.css`, `public/fonts/`, `icons.js`, `bos.js`) alleen via `node docs/design-system/tools/export-app.mjs`.
- Nieuw bestand in de offline-shell van `public/sw.js` → cacheversie verhogen; gewijzigde shellbestanden → cacheversie verhogen.
- TDD voor alle logica onder `server/` (`node --test`); `npm test` blijft volledig groen.
- Geen schemawijziging; verwijderen van teams gebruikt de bestaande `ON DELETE CASCADE`.
- Validatie zelf: `npm test`, `PORT=3001 node server/index.js`, `scripts/simulate.js`, ingebouwde browser op 375 px; niet in Docker. Productiedata alleen op een kopie.
- Eén commit per taak, push naar `origin main`; DoD-punten afvinken met bewijs.

## Review Focus
- **Taak 4:** teams verwijderen bij het omzetten gebeurt in één transactie, alleen voor die ene hike, alleen in een concept. Tokens van verwijderde teams werken daarna niet meer.
- **Taak 9:** na een handmatige stop worden er geen checkpoints, start of finish meer gezet. Het bestaande gedrag (hervatten, automatische finish, terugval-start) blijft gelijk. De route-endpoint geeft alleen het eigen team en geen gegevens van andere teams.
- **Taak 10:** een aankoop geeft nooit dubbele straftijd, ook niet bij een 5xx, time-out of herladen.
- **Taak 1:** PDF-controle per keuze (8, 12, 15, 20), niet alleen op het scherm.
- **Algemeen:** B1-teksten, 375 px, tikdoelen ≥ 48 px, design system alleen via de export, cacheversie van de service worker verhoogd als shellbestanden veranderen.

---

### Taak 1: QR-blad goed uitgelijnd, standaard 15 per A4 en een keuze (G1, G2, L1, L2)
**Files:** `public/qr-blad.html` (stijl + keuzelijst), `public/js/qr-blad.js` (pagina-blokken), teksten "8 per A4" in beheer en `docs/DEPLOY.md`.

**Definition of Done:**
- [x] Het blad is opgebouwd uit vaste A4-pagina's (`.qb-pagina`), elk met precies het gekozen aantal codes (laatste pagina minder). De paginascheiding zit tussen pagina's, niet tussen vakken. — `.qb-pagina` 190 × 270 mm met `break-after: page` (niet op de laatste); PDF 150 patrouilles: codes per pagina 8…8/6, 12…12/6, 15…15/15, 20…20/10.
- [x] Op het scherm staat boven het blad de keuze "Codes per A4" met precies de opties 8, 12, 15 (standaard) en 20. Wisselen bouwt het blad direct opnieuw op. De keuze wordt per apparaat onthouden. — headless Edge 375 px: standaard 15, opties 8/12/15/20, wissel naar 20 → 8 pagina's direct, `localStorage ht_qr_per_a4` = 20, na herladen nog 20; select en Afdrukken 48 px hoog.
- [x] Voor elke optie: PDF-controle (headless Edge/Chrome, A4, standaardmarges) met 150 patrouilles.
  - Het aantal pagina's klopt (8 → 19, 12 → 13, 15 → 10, 20 → 8).
  - Geen vak is afgekapt of loopt over twee pagina's, en er is geen lege tussenpagina.
  - Bewijs in `docs/VALIDATION.md`: aantallen plus de eerste en laatste pagina bekeken.
- [x] Met 15 per A4 ook gecontroleerd met de printinstelling "Aanpassen aan pagina" en met "Werkelijke grootte": in beide gevallen geen afgekapte codes. — CDP printToPDF scale 1 (Werkelijke grootte) en scale 0,93 (benadering Aanpassen aan pagina, ook met preferCSSPageSize): 10 pagina's, alle vakken heel; echte printdialoog → telefoon/printertest (HANDOVER).
- [x] Bij elke optie is de QR ≥ 30 mm. Scantest vanaf de PDF met een telefooncamera, steekproef 3 codes per optie, ook in een hoek van een pagina: de juiste `/?code=…`-URL. — gedecodeerd uit de PDF (OpenCV), echte camera → telefoontest. Symbool (zonder witrand) 36,8 mm bij 8/12 en 30,6 mm bij 15/20; per optie hoek linksboven + rechtsonder + steekproef: URL = code in het vak; volle pagina's 148–149 van 150 gedecodeerd, 0 fout.
- [x] Nummer (wedstrijd) of teamnaam (gewone modus, tot 2 regels) en de code passen in het vak zonder over de kniplijn te lopen, bij elke optie. — PDF's gewone modus 6 lange namen (+ kleur) bij 8/12/15/20 bekeken: 2 regels passen, langere namen worden na 2 regels met … afgekapt (line-clamp).
- [x] Teksten "8 per A4" in app en docs aangepast. — kopcommentaar `qr-blad.js` en telefoontest in `docs/HANDOVER.md`; `docs/DEPLOY.md` en beheer noemden geen aantal (de ronde-2-historie in HANDOVER blijft staan).

### Taak 2: Focus terug op "Naam" na Team toevoegen (G3)
**Files:** `public/js/beheer.js` (submit van `team-form`).

**Definition of Done:**
- [x] Na een geslaagde "Team toevoegen" staat de cursor in het lege veld Naam en staat de kleurkeuze op de eerstvolgende vrije kleur. Je kunt meteen de volgende naam typen en op Enter drukken. (Browser 375 px: focus in Naam, veld leeg, kleur volgende vrije.)
- [x] Bij een fout (bijvoorbeeld een dubbele naam) blijft de ingevulde naam staan en staat de cursor in het veld Naam. (Server staat dubbele namen toe; getest met naam van alleen spaties → 400: waarde blijft, focus in Naam.)
- [x] Na het 6e team (het formulier verdwijnt) gaat de focus naar de aanwijzing uit Taak 3, niet naar het begin van de pagina. (Taak 3, 375 px: 6e team met Enter toegevoegd → `document.activeElement` = `#teams-wedstrijd-hint`, teller 6/6; staat de aanwijzing er niet, dan terugval op `#teams-titel`.)
- [x] Browsercontrole 375 px: 3 teams achter elkaar toevoegen alleen met het toetsenbord (naam, Enter), zonder te klikken.

### Taak 3: Aanwijzing "meer dan 6 patrouilles → wedstrijdmodus" (G4)
**Files:** `public/beheer.html`, `public/js/beheer.js`, eventueel `public/css/beheer.css`.

**Definition of Done:**
- [x] In een concept in de gewone modus staat bij Teams: "Meer dan 6 patrouilles? Zet dan de wedstrijdmodus aan." met de link "Naar wedstrijdmodus". (375 px: concept met 0 en 5 teams → zichtbaar, tekst klopt.)
- [x] De link scrolt naar de schakelaar Wedstrijdmodus in Instellingen, zet de focus erop en laat hem kort oplichten. Het is een gewone link (`href="#set-wedstrijd"`), dus hij werkt ook met toetsenbord en schermlezer. (375 px: echte Enter op de link → focus `#set-wedstrijd`, rij krijgt `bh-oplicht` (achtergrond `--blad-zacht`), rij in beeld; schermafdruk bekeken. Sinds Taak 4 is de schakelaar in een concept nooit vergrendeld; de terugval naar `#wedstrijd-slot` is weg.)
- [x] De aanwijzing staat er niet in de wedstrijdmodus, niet bij een actieve hike en niet in het archief. (wedstrijd-concept 0/150 → verborgen; actieve hike → verborgen; afgeronde hike → doorgestuurd naar `/hike.html`, geen aanwijzing.)
- [x] Bij 6/6 teams staat de aanwijzing direct onder de lijst (het formulier is dan weg). (zichtbare volgorde: … `team-list`, `teams-wedstrijd-hint`.)
- [x] Het tikdoel van de link is ≥ 48 px hoog; browsercontrole 375 px. (link 48 px hoog gemeten; pagina 375 px breed, geen horizontale scroll.)

### Taak 4: Wedstrijdmodus — tekst en omzetten met patrouilles (G5, L3)
**Files:** `server/services/hikeService.js` (wijzigen wedstrijdmodus), `public/beheer.html`, `public/js/beheer.js`, test `test/wedstrijd.api.test.js`.

**Definition of Done:**
- [x] Het label is "Wedstrijdmodus (7 tot en met 150 patrouilles)". De zin "Dit kan alleen zolang er nog geen patrouilles zijn." en de bijbehorende zin in de info-pop-up zijn weg. (beheer.html; info-tekst nu "Omzetten kan alleen in een concept; patrouilles die er al zijn worden dan verwijderd."; `test/ui` toelichtingen-test groen)
- [x] Servertest: concept met patrouilles, wedstrijdmodus omzetten met `verwijderPatrouilles: true`. (`Ronde 3 Taak 4 (L3): concept met patrouilles omzetten …`: teams + contacten weg, `/api/patrol/status` 401, logregel `team.delete-all {aantal: 2}`, zonder bevestiging 409 "…2 patrouilles worden verwijderd…")
  - Alle teams van die hike zijn weg, ook hun contacten en aanmelding.
  - Hun tokens werken niet meer (401).
  - De instelling is omgezet en er is één logregel met het aantal.
  - Zonder die bevestiging volgt 409 met een duidelijke melding.
- [x] Servertest: omzetten bij een actieve of afgeronde hike blijft 409. Teams van andere hikes blijven onaangeroerd. Alles gebeurt in één transactie: bij een fout wordt niets verwijderd. (actief én afgerond 409 ook met `verwijderPatrouilles`, teams blijven; andere hike + contact onaangeroerd; `Ronde 3 Taak 4: alles in één transactie` — SQLite-trigger laat de hike-update falen → 500, 3 teams blijven, wedstrijd blijft aan)
- [x] Servertest: aanzetten zet "afstand over de weg" uit zoals nu. Uitzetten met nummerpatrouilles werkt ook (L3). (afstandOverWeg false na aanzetten; uit met 12 nummerpatrouilles → 200, 0 teams, logregel aantal 12)
- [x] Beheer: de schakelaar omzetten terwijl er patrouilles zijn geeft de vraag "Weet je het zeker? Alle 12 patrouilles die je nu hebt ingevuld worden verwijderd." (met het echte aantal), met de knoppen "Ja, verwijder en zet om" en "Annuleren". Annuleren zet de schakelaar terug en verandert niets. (375 px, echte klikken: "Weet je het zeker? Alle 2/12 patrouilles …"; `<dialog>` met knoppen 48 px; Annuleren → schakelaar terug, focus op schakelaar, 2/6 blijft)
- [x] Na omzetten: (aan: 0/150, bulkformulier, "Wedstrijdmodus staat aan. De patrouilles zijn verwijderd. Afstand over de weg staat nu uit."; uit: 0/6, teamformulier, "Wedstrijdmodus staat uit. De patrouilles zijn verwijderd. …")
  - de lijst is leeg en het juiste formulier is zichtbaar (in één keer toevoegen of één voor één);
  - de teller klopt (0/150 of 0/6);
  - er verschijnt een melding, bijvoorbeeld "Wedstrijdmodus staat aan. De patrouilles zijn verwijderd."
- [x] Zonder patrouilles werkt omzetten zoals nu, zonder vraag. (375 px: geen dialoog, direct 0/150; link in de aanwijzing focust nu altijd `#set-wedstrijd`)
- [x] Browsercontrole 375 px, beide richtingen; `docs/DECISIONS.md` bijgewerkt (K9 uit ronde 2 aangepast). (beide richtingen; DECISIONS-regel Ronde 3 Taak 4, K9 aangepast)

### Taak 5: Kaartdata — duidelijke datum (G6, L4)
**Files:** `server/services/osmLocal.js` (status), `public/js/beheer.js`, test bij de bestaande `osmLocal`-tests.

**Definition of Done:**
- [x] Beheer toont: "Kaartgegevens van <datum gegevens> (Geofabrik). Opgehaald op <datum> om <tijd>." Datum en tijd staan in Nederlandse tijd. — browser 375 px: "Lokale kaartdata: Nederland. Kaartgegevens van 4 december 2026 (Geofabrik). Opgehaald op 5 december 2026 om 12:46." (`kaartdataTekst`, `timeZone: Europe/Amsterdam`)
- [x] Test: de status geeft zowel de gegevensdatum als de ophaaldatum. Een `osm.db` zonder gegevensdatum toont alleen "Opgehaald op …". — `kaartdataTekst: …` (incl. UTC/Amsterdam-datumgrens en zomertijd) en `service: osm.db zonder gegevensdatum …`; statustest controleert `tekst`
- [x] Na "Kaartdata bijwerken": — test `bijwerken: download …`: 1e keer "Kaartdata bijgewerkt (gegevens van 24 november 2025).", zelfde bestand → "Dit was al de nieuwste kaartdata (gegevens van 24 november 2025).", nieuwer → "Kaartdata bijgewerkt (gegevens van 5 december 2025)."
  - met dezelfde gegevensdatum als nu: de melding "Dit was al de nieuwste kaartdata (gegevens van …).";
  - met nieuwere gegevens: "Kaartdata bijgewerkt (gegevens van …)."
- [x] De info-pop-up bij Kaartdata legt in één zin uit dat Geofabrik de gegevens één keer per dag klaarzet, van de dag ervoor. — ⓘ naast de titel Kaartdata: "Geofabrik zet de kaartgegevens één keer per dag klaar, met de gegevens van de dag ervoor." (gezien in de browser)
- [x] Het startlog van de server noemt beide datums; `docs/DEPLOY.md` §4b is aangepast. — startlog: "Lokale kaartdata: Nederland. Kaartgegevens van 4 december 2026 (Geofabrik). Opgehaald op 5 december 2026 om 12:46."; §4b bijgewerkt
- [x] Browsercontrole 375 px met een lokaal geïmporteerd bestand. — eigen testserver met mini-`osm.db` (gemaakt met `importPbf`, gegevens 4-12-2026 22:21, opgehaald 5-12-2026 12:46) in de scratchpad, daarna opgeruimd

### Taak 6: Menuknop niet oranje als het geluid nog niet actief is (G7, L5)
**Files:** `public/css/leiding.css`, `public/js/leiding/panel.js`.

**Definition of Done:**
- [x] De menuknop krijgt nooit meer de oranje aandachtsstijl; de regel in `leiding.css` (r. 212) is weg. — regels `.ht-menu:has(.leiding-geluid.attention)` en `.leiding-geluid.attention` weg; browser: `.ht-menu__knop` achtergrond transparant, rand neutraal (`--lijn`).
- [x] Geluid wordt vrijgegeven bij de eerste aanraking of toets op de pagina (`pointerdown`/`keydown`, ook slepen en knijpen op de kaart), niet alleen bij een klik. — listeners `pointerdown`/`pointerup`/`touchend`/`keydown`/`click` (capture) in `panel.js`; browser: kaart verslepen → "Geluid aan".
- [x] Zolang het geluid nog niet vrij is, staat in het menu bij Geluid: "Tik ergens op de pagina om geluid aan te zetten". Daarna staat er "Geluid aan". — browser: na Beheer → Live kaart staat "Tik ergens op de pagina om geluid aan te zetten", na slepen "Geluid aan".
- [x] Een melding die binnenkomt vóór de eerste aanraking wordt nog steeds getoond (zonder geluid). — codepad `hub.on('alert')` → `renderAlerts(); toast(a); beep()` ongewijzigd; `beep()` stopt stil zonder AudioContext (code-inspectie, geen live melding gesimuleerd).
- [x] Browsercontrole: Beheer → menu → Live kaart: de menuknop is neutraal; na het verslepen van de kaart is het geluid vrij (te zien aan de knoptekst). — 375 px, eigen testserver: menuknop neutraal, na slepen knoptekst "Geluid aan".

### Taak 7: "Wie ben jij?" wordt een pil na "Later" (G8, L6)
**Files:** `public/js/shared/contact.js`, CSS via het design system (nieuw onderdeel "pil" als dat er nog niet is), `public/leiding.html`, `public/patrol.html`.

**Definition of Done:**
- [x] "Later" vervangt de kaart door een pil op dezelfde plek bovenaan de pagina, met de tekst "Wie ben jij?" en een klein persoon-icoon. De pil bedekt geen knoppen van de kopbalk of de kaart. — ✔ browser 375 px leiding en patrouille: pil in de paginastroom op de plek van de kaart, onder de kopbalk, bedekt niets; icoon `persoon`
- [x] Tik op de pil → de volledige vraag opent weer, met de al ingevulde waarden en de focus in het eerste lege veld. — ✔ leiding: naam "Test" bleef staan, focus op leeg Telefoonnummer; patrouille: focus op leeg Naam
- [x] Na Opslaan verdwijnt de pil. Na herladen zonder ingevulde gegevens verschijnt eerst weer de volledige vraag, en na "Later" weer de pil. — ✔ Opslaan → `#contact-prompt` hidden; herladen met contact → niets; herladen zonder → eerst volledige vraag, na Later weer pil (beide schermen)
- [x] De pil is ≥ 48 px hoog, leesbaar in het Dag-thema (leiding) en het Nacht-thema (patrouille), en heeft een toegankelijke naam ("Vul je naam en telefoonnummer in"). — ✔ gemeten hoogte 48 px; Dag: inkt op vlak met den-rand; Nacht: #eeeada op #16241b; aria-label "Vul je naam en telefoonnummer in" · Ronde 3 Taak 11: aria-label is nu "Wie ben jij? Vul je naam en telefoonnummer in" (WCAG 2.5.3, zichtbare tekst in de naam)
- [x] Browsercontrole 375 px op het leidingscherm en het patrouillescherm (L6), met en zonder ingevulde gegevens. — ✔ gedaan op 375 px, leiding en patrouille, met en zonder gegevens (eigen testserver, tokens zonder contact)

### Taak 8: Meldingen in de wedstrijdmodus alleen in het meldingenscherm, met sorteren (G9, G10, L7, L8)
**Files:** `public/js/leiding/panel.js` (meldingen, sorteren), `public/js/leiding/main.js` (power-up-pop-up), CSS via het design system of `leiding.css`, eventueel een pure sorteerhelper in `public/js/shared/` met unittest.

**Definition of Done:**
- [x] In de wedstrijdmodus geeft een nieuwe melding (buiten de route, geen checkpoint) **geen pop-up**. De melding komt in het meldingenscherm en de teller op het tabblad Meldingen gaat omhoog. — ✔ simulator 100 patrouilles: 799 meldingen, 0 `.ht-toast` (MutationObserver), teller 799
- [x] In de wedstrijdmodus geeft een power-up-aankoop geen pop-up. De aankoop blijft zichtbaar bij de patrouille (zoals nu). — ✔ `main.js` `socket.on('powerup')`: `toonMelding` alleen als `!isWedstrijd`; lijst bij het team ongewijzigd (codecontrole, niet live getest)
- [x] Chatberichten aan jou blijven een pop-up (L7). — ✔ `chat.js` ongewijzigd (codecontrole)
- [x] Geluid in de wedstrijdmodus: alleen als de geluidsknop op dat apparaat aan staat, en hoogstens één piep per 30 s, ook bij 20 meldingen tegelijk (getest met de simulator). — ✔ `maakPiepRem(30000)` + test "piep-rem … 20 meldingen tegelijk"; simulator: 1 piep per golf van ~100 meldingen (laatste meting 3 golven → 3 piepen, ≥ 55 s uit elkaar); window wordt alleen verbruikt als de audio vrij is
- [x] In de gewone modus blijft alles zoals nu (pop-up met "Gezien", geluid). — ✔ pad `!wd()` → `toast` + `beep` ongewijzigd (codecontrole)
- [x] In het meldingenscherm staat de keuze **"Meest recent"** (standaard) of **"Per patrouille"**. De keuze wordt per apparaat onthouden en geldt in beide modi (L8). — ✔ `#melding-volgorde`, `ht_melding_volgorde` overleeft herladen (browser)
- [x] "Per patrouille": per patrouille één groep met kop "Patrouille 12 · 3 meldingen", gesorteerd op patrouillenummer (gewone modus: vaste teamvolgorde). Binnen de groep staat de nieuwste melding bovenaan. "Gezien" werkt per melding. — ✔ browser: koppen "Patrouille 1 · 2 meldingen" …, nieuwste boven; Gezien per melding (500 → teller 500 na klik)
- [x] Unittest voor het sorteren: beide volgordes, nummers 2 < 10 < 100, gelijke tijden, lege lijst. — ✔ `test/meldingVolgorde.test.js` 6/6
- [x] Een nieuwe of afgehandelde melding laat de lijst niet verspringen terwijl je erin scrolt: de scrollpositie blijft behouden. — ✔ anker bovenste zichtbare melding: 100 nieuwe meldingen → 115 → 114 px; Gezien → volgende schuift op de plek
- [x] Simulator met 100 patrouilles en meldingsdrempel 1 min (veel meldingen): geen enkele pop-up op het leidingscherm, de lijst blijft bruikbaar op 375 px en er zijn geen lange blokkades (bewijs in `docs/VALIDATION.md`). — ✔ 0 pop-ups, 375 px zonder horizontale scroll, langste taak na bundelen 111 ms bij 800 meldingen (vóór bundelen 52–125 ms) (zie VALIDATION)
- [x] Tikdoelen ≥ 48 px; browsercontrole 375 px. — ✔ selects 50,7 px, Gezien 48 px, 375 px

### Taak 9: Live route naar de finish na een handmatige stop (G11, L9)
**Files:**
- server: `server/services/tracking.js` (niet afstrepen na stop), nieuwe route voor de patrouille (bijvoorbeeld `GET /api/patrol/naar-finish?from=lat,lon`, hergebruik van `walkGraph` en `shortestPath` zoals in `navigate.js`), `/api/patrol/status` (vlag "naar de finish");
- patrouillescherm: `public/js/patrol.js` en `public/js/patrol/map.js`;
- tests: `test/tracking*.test.js` en een nieuwe `test/naar-finish.api.test.js`.

**Definition of Done:**
- [x] Servertest: na een stop door leiding (één patrouille of "Stop alle") worden er bij nieuwe locaties **geen checkpoints meer afgestreept** en geen automatische start of finish meer gezet. Na "Hervat" werkt afstrepen weer zoals nu. Bestaande tests blijven groen. — `test/tracking.test.js` "Ronde 3 Taak 9" (5 tests, waaronder "Stop alle" via timingService en auto- vs handstop) + `stoppedByLeiding` in `test/clock.test.js`; "Stop alle" via `test/naar-finish.api.test.js`; `npm test` 556/556
- [x] Servertest: de patrouille-route naar de finish: — `test/naar-finish.api.test.js` (2 tests: wegennet, buiten kaartgebied, zonder wegennet, 409, tokB 409 / leiding 403 / geen of kapotte token 401)
  - geeft bij een gestopte patrouille een pad over het wegennet van de opgegeven positie naar het laatste punt van de route, met afstand en loopminuten;
  - zonder wegennet of buiten het kaartgebied: een rechte lijn met "bij benadering";
  - een lopende patrouille krijgt 409;
  - het werkt alleen voor het eigen team; een ander token krijgt 401 of 403.
- [x] Servertest: `/api/patrol/status` meldt "naar de finish" alleen na een stop door leiding (`by` ≠ `auto`), niet na een automatische finish. — `test/naar-finish.api.test.js` "/api/patrol/status: naarFinish …" (ook Stop alle en ongedaan maken)
- [x] Patrouillescherm, na een stop door leiding: — browser 375 px: met `patrolMap` uit verscheen Kaart met route en tekst "… 1,9 km, ± 22 min." 0,4 s na de stop (socket)
  - het tabblad Kaart verschijnt en opent vanzelf, ook als leiding de live kaart voor patrouilles uit had staan;
  - de kaart toont de eigen positie, de route naar de finish en de tekst "De leiding heeft jullie tijd gestopt. Loop naar de finish: 1,2 km, ± 15 min.";
  - dit gebeurt binnen ± 15 s na de stop (via de live verbinding of de statuscheck), zonder herladen.
- [x] De route ververst elke 30 s, en direct als de patrouille > 25 m van de getekende lijn loopt. De afstand en minuten lopen mee. — browser: 100 m verzet → binnen 4 s nieuwe route (1,3 km, ± 16 min); stilstaan → 1 aanvraag per 30 s
- [x] "Hervat" door leiding → de route verdwijnt, de kaart volgt weer de instelling van leiding en de klok loopt weer. — browser: binnen 3 s balk en route weg, tab Kaart weg (instelling uit), klok loopt
- [x] Na "Hike afronden" houdt het patrouillescherm de laatste route en de eigen stip (alleen lokaal, er wordt niets verstuurd), met de tekst "De hike is afgerond. Volg de route naar de finish." (L9). — browser: tekst getoond, route en lokaal bewegende stip, 0 aanvragen daarna; ook na herladen
- [x] De leiding blijft gestopte patrouilles op de live kaart zien bewegen tot de hike is afgerond, en ze geven geen meldingen. — simulator: gestopte rood bleef nieuwe fixes sturen (positie op /live verandert), hits bevroren; `alertLoop.js` slaat `finished` over
- [x] Simulator plus browser op 375 px: — VALIDATION.md Ronde 3 Taak 9
  - 2 patrouilles, één gestopt halverwege;
  - de gestopte patrouille ziet de route naar de finish en streept onderweg niets af;
  - de andere patrouille merkt niets;
  - daarna "Stop alle": beide zien hun route.
- [x] `docs/DECISIONS.md`: niet afstrepen na een stop is vastgelegd. — DECISIONS.md Ronde 3 Taak 9

### Taak 10: Power-up-aankoopsleutel robuust (G12)
**Files:** `public/js/patrol.js` (sleutels), `server/routes/powerups.js` en `server/logic/powerups.js` (herhaald antwoord), `test/powerups*.test.js`.

**Definition of Done:**
- [x] De bewaarde sleutel wordt alleen gewist bij een antwoord met status 2xx of 4xx. Bij 5xx, een time-out of geen verbinding blijft hij bewaard en gebruikt de volgende poging dezelfde sleutel (punt 1). Test of browsercontrole met een nagebootste 502. — bewijs: browser 375 px, nep-502 (verzoek bereikt de server, pagina krijgt 502) 2× en daarna offline 1×: alle 3 pogingen met dezelfde sleutel, sleutel blijft in sessionStorage; 409 "Even wachten" wist hem wel. Fix 1: bewust afwijkend van "2xx of 4xx": ook 401/403 bewaren de sleutel (zie DECISIONS); een 2xx zonder geldig antwoord bewaart hem ook — browser: nep-403 en nep-200 met HTML na echte boeking, daarna gewoon kopen → herhaald antwoord, 1 correctie.
- [x] Sleutels staan in `sessionStorage` per team en soort. Herladen tijdens of na een mislukte aankoop en daarna opnieuw kopen geeft geen tweede straf (punt 2). — bewijs: sleutel `ht_pusleutel_<team>_<soort>` stond er na herladen nog; opnieuw kopen → leiding-API `/api/hikes/1/live`: 1 correctie (+5 min) en 1 aankoop na 4 pogingen.
- [x] Servertest: een herhaalde aankoop met dezelfde sleutel geeft het opgeslagen antwoord met `herhaald: true` en het oorspronkelijke tijdstip, zonder nieuwe correctie. — bewijs: `test/powerups.api.test.js` "Taak 10 (G12): herhaalde aankoop … geen nieuwe correctie" (later en elders gekocht: zelfde antwoord, `at` = eerste tijdstip, 1 correctie).
- [x] Het patrouillescherm toont een herhaald antwoord als "Dit had je om 12:03 al gekocht: …", niet als een nieuw antwoord (punt 2). — bewijs: na herladen toonde het scherm "Dit had je om 16:20 al gekocht: Ja, je loopt op de route" (tijd via `Europe/Amsterdam`).
- [x] Bestaande power-up-tests blijven groen. Browsercontrole 375 px met een trage of uitgevallen verbinding (devtools offline of een nep-502). — bewijs: `npm test` 557/557 groen; browsercontrole 375 px met nep-502 en offline (zie hierboven).

### Taak 11: Kleine teksten en opruimwerk uit de eindreview (G13)
**Files:** `public/js/beheer.js` (Alle aanzetten), `public/js/leiding/map.js` en `panel.js` (namen), `public/js/hike.js` (logteksten), `public/js/shared/stand.js` (`weergaveNaam`), test voor de logteksten.

**Definition of Done:**
- [x] "Alle aanzetten" verschijnt ook in de gewone modus bij een actieve hike met ≥ 1 uitgezet team. Het gebruikt hetzelfde endpoint en dezelfde bevestiging als in de wedstrijdmodus (punt 3). — ✔ beheer.js: voorwaarde zonder `wedstrijd`; browser 375 px gewone hike met 2 uitgezet: knop zichtbaar (48 px), bevestiging "2 patrouilles weer aanzetten? …", daarna knop weg en geen "Doet niet mee" meer
- [x] De pop-uplijst van een checkpoint in de wedstrijdmodus toont "Patrouille 12: gehaald" (status in kleine letters, via `weergaveNaam`) (punt 4). — ✔ browser 375 px wedstrijdhike: "1 van 9 gehaald", "Patrouille 1: gehaald", "Patrouille 3: nog niet"; gewone modus ongewijzigd ("Team rood: Nog niet")
- [x] Het actielogboek in het archief toont voor elke logactie een Nederlandse tekst, bijvoorbeeld `team.enable-all` → "Alle patrouilles aangezet (12)" (punt 5). — ✔ teksten in `public/js/hike/logTekst.js` (nieuw: team.bulk, team.enable/disable, team.enable-all, checkpoint.technique, clock.all.undo_stop, activate met aantal); browser: "Alle patrouilles aangezet (10)", "Klok Patrouille 4 gestart"
- [x] Test: alle actienamen die de server logt (`repo.log(…, '<actie>'`) hebben een tekst in `hike.js`, zodat een nieuwe actie zonder tekst de test laat falen. — ✔ `test/logTekst.test.js` (2 tests; templates `clock.${…}`/`clock.all.${…}` uitgeklapt uit TEAM_ACTIONS/ALL_ACTIONS/record(); RED: zonder team.enable-all/team.bulk faalt hij)
- [x] `naamVan` (panel.js) en `titel` (map.js) zijn vervangen door `weergaveNaam` uit `shared/stand.js`; geen dubbele naamhulp meer (grep-bewijs) (punt 6). — ✔ `grep -rn "naamVan\|const titel" public/js` → alleen een niet-verwante veldlabel-variabele in beheer.js; ook de inline kopieën in panel.js (meldingtekst, groepkop) en de archieflog gebruiken nu `weergaveNaam`
- [x] Browsercontrole 375 px in beide modi: teams-lijst, pop-up checkpoint, archief-logboek. — ✔ teams-lijst (beheer + leiding Teams), checkpoint-pop-up en archief-logboek in een gewone en een wedstrijdhike; scrollWidth 375

### Taak 12: teksten van de geavanceerde instellingen verduidelijken (goedgekeurd 2026-12-05)
**Waarom:** het label "Hoe ver van de route nog 'op de route' is" zegt iets anders dan wat de instelling doet. Het is de marge voor
het vinden van kruispunten en voor het bijhouden van de voortgang (2 × de waarde), niet de grens voor "buiten de route" (die is
"Afstand buiten de route").

**Definition of Done:**
- [x] Nieuwe labels en info-teksten (B1), elk met een voorbeeld, voor: matchtolerantie, hoogste loopsnelheid, extra afstand, voortgangsvenster en afstreepstraal. Het gedrag verandert niet. ✔ `public/beheer.html`: 6 nieuwe teksten met voorbeeld (marge 12 m → 2× = 24 m, 3 m/s → 180 m/min, 75 m → 255 m, venster 960–1040 m, straal 15 m); in `server/services/hikeService.js` alleen de foutmeldingsteksten gelijkgetrokken met de labels (eindreview), gedrag ongewijzigd; `test/beheer.ids.test.js` groen.
- [x] De info-teksten leggen het verschil uit tussen "Afstand buiten de route" en de matchtolerantie. ✔ beide ⓘ verwijzen naar elkaar ("Dit is niet Afstand buiten de route…" / "staat los van de marge…").
- [x] Browsercontrole 375 px; de info-pop-ups passen in beeld. ✔ 375×812: alle 6 pop-ups binnen beeld (links ≥ 12, rechts ≤ 363, onder ≤ 645 px), niet afgekapt.

### Taak 13: Eindvalidatie en uitrol
**Definition of Done:**
- [x] `npm test` volledig groen (aantal in de commit). — 560/560 groen (~28 s), zie VALIDATION "Ronde 3 → Eindvalidatie".
- [x] Simulator `--scenario grondig` met 4 teams zonder fouten, en een wedstrijdrun met 100 patrouilles (meldingen, stoppen, route naar de finish). — grondig exit 0 (rood 105, geel 102+3, blauw 102+3, groen 103+1+1 afgekeurd); wedstrijd 100 teams: 15 meldingen, 5 handmatig gestopt + "Stop alle" (95), 0 extra hits na stop, naar-finish 100× 200, event-loop p95 20–44 ms per 5 s.
- [x] Browsercontrole van G1–G13 op 375 px in `docs/VALIDATION.md` (sectie "Ronde 3"). — tabel "Eindvalidatie"; live: wedstrijd power-up geen pop-up, chat wel, gewone melding pop-up met Gezien, "Stop alle" annuleren + bevestigen.
- [x] Eindreview (reviewer-subagent, opus/high) over alle taken; bevindingen opgelost of als bekend punt vastgelegd. — "With fixes", 0 Critical; 1 Important (stopvenster, alleen documentatie → bekend punt in HANDOVER); kleine punten in fixgolf `81707c8` (403 "uitgezet" ≠ afgerond, foutmeldingen = labels, DECISIONS-kolommen), herreview schoon.
- [x] Back-up van het productievolume, image herbouwd, `docker compose up -d`, `/api/health` via de Funnel → `{"ok":true}`; aantallen vóór/na gelijk. — back-up `hike-backup-20261205-1731-voor-ronde3.tgz` (321 MB, git-ignored; bevat db + WAL + osm.db); image herbouwd, container healthy, startlog noemt beide kaartdatums; Funnel `/api/health` → `{"ok":true}`, `sw.js` → `ht-shell-v44`. Aantallen op `docker cp`-kopie vóór = na (hikes 4, teams 61, checkpoints 353, fixes 7831, hits 199, clock_events 20, corrections 3, alerts 4, action_log 137, overige 0/3). Geen migratie nodig.
- [x] `docs/HANDOVER.md` en de "Stand" in `CLAUDE.md` bijgewerkt, met wat er op echte telefoons getest moet worden (minstens: QR-blad printen met elke keuze, route naar de finish buiten met echte GPS, "Wie ben jij?"-pil op iPhone en Android).

---

## Openstaande punten die nog niet in een plan staan
**Testen op echte telefoons — nog open:**
- power-ups met een trage verbinding;
- wachtscherm → vanzelf verder als de hike start;
- QR-blad printen op een echte printer;
- 6 kleuren buiten in de zon, en de kleine vakjes bij 5–6 patrouilles;
- service worker en offline herladen;
- wedstrijdmodus met veel telefoons;
- teampop-up past in beeld.

**Testen op echte telefoons — gedaan door de gebruiker (2026-12-05):**
- volgmodus met GPS;
- chat met toetsenbord op een iPhone;
- "Deel mijn locatie";
- meldingen die na 30 s verdwijnen;
- info-pop-ups;
- scrollen bij correcties op een iPhone;
- bellen vanuit de pop-up en "Route hierheen";
- geluid van meldingen;
- locatietoestemming;
- datumveld op een iPhone;
- routetechniek-markering op de echte route.

**Kleine punten uit de taakreviews van ronde 2 (zichtbaar voor gebruikers, nog niet ingepland):**
- Leidingkaart: patrouillestippen kunnen bij uitzoomen over een checkpointlabel liggen. De "Jij"-stip is grijs (kan opvallender).
- Hoge teampop-up (2 contacten) kan na een tik op een kleurchip net onder de filterbalk vallen.
- Volgmodus: pijltjestoetsen en muiswiel tijdens slepen pauzeren het volgen niet of te snel.
- Instructiebalk op de patrouillekaart (na "Breng mij terug") verdwijnt niet vanzelf.
- Chat: twee leiding met dezelfde naam zijn niet te onderscheiden. Op een breed scherm (≥ 900 px) staat de chat onderaan zonder teller.
- Patrouillescherm bij een concept: Start-knop en tabbladen zijn heel even zichtbaar vóór het wachtscherm.
- Archiefmeldingen gebruiken niet overal dezelfde tekst ("Hike is niet actief" en "afgerond").
- Kaartdata: de Overpass-buffer (`osm_cache`) verloopt nooit (alleen van belang buiten Nederland).
- Leidingnamen blijven na afronden in de logboekvelden staan (bewuste keuze, zie `docs/DECISIONS.md`).

**Uit eerdere rondes nog open (zie `docs/HANDOVER.md`):**
- Parkeerplaatsingangen tellen soms als kruispunt.
- Vrijliggende fietspaden geven soms twee checkpoints naast de weg (in de editor te verwijderen).
- "Buiten de route" blijft melden voor een team dat geen locaties meer stuurt.
- Gaten in het spoor (telefoon in slaap) tellen als rechte lijn.
