# Verbeteringen ronde 3 — Plan (concept)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Doel:** de wensen van 2026-12-05 (na de uitrol van ronde 2) uitvoeren: QR-blad goed uitgelijnd en met meer codes per A4, sneller
teams invoeren, duidelijkere route naar de wedstrijdmodus, wedstrijdmodus ook omzetten als er al patrouilles zijn, een duidelijke
datum bij de kaartdata, geen oranje menuknop en een "Wie ben jij?"-vraag die na "Later" klein bovenaan blijft staan.

**Architectuur:** zelfde stack (Node ≥ 24, Express, Socket.IO, `node:sqlite`, vanilla JS + Leaflet, geen build-stap). Geen schemawijziging nodig.

**Spec:** `docs/superpowers/specs/2026-12-02-hike-tracker-design.md` + eisen G1–G8 hieronder + keuzes L1–L6.

**Status:** ⏳ **concept, wacht op goedkeuring van de gebruiker** (vooral de keuzes L1–L6). Nog geen development gestart.

## Eisen (wensen van de gebruiker, 2026-12-05)
| # | Eis | Taak |
|---|---|---|
| G1 | QR-blad in de wedstrijdmodus: codes worden niet meer afgekapt (goede uitlijning op het papier) | 1 |
| G2 | QR-blad: meer QR-codes per A4 | 1 |
| G3 | Na "Team toevoegen" staat de cursor meteen weer in het veld Naam voor de volgende patrouille | 2 |
| G4 | Bij teams toevoegen in een concept: aanwijzing "meer dan 6 patrouilles → zet de wedstrijdmodus aan", met een link naar die instelling | 3 |
| G5 | Wedstrijdmodus: "(veel patrouilles)" wordt "(6 tot en met 150 patrouilles)"; de tekst "Dit kan alleen zolang er nog geen patrouilles zijn" verdwijnt; omzetten kan ook als er al patrouilles zijn, na de vraag "Weet je het zeker? Alle patrouilles die je nu hebt ingevuld worden verwijderd." | 4 |
| G6 | Kaartdata: na "Kaartdata bijwerken" is duidelijk dat het vandaag is opgehaald (nu staat er alleen "bijgewerkt op 4 december" = de datum van de gegevens bij Geofabrik) | 5 |
| G7 | Van Beheer naar Live kaart: de menuknop wordt niet meer oranje | 6 |
| G8 | "Wie ben jij?" bij leiding: "Later" sluit de vraag niet helemaal, maar maakt er een kleine pil bovenaan de pagina van met alleen de hoofdvraag; tik op de pil → de vraag opent weer | 7 |

## Gevonden oorzaken (onderzoek 2026-12-05)
- **G1 QR-blad**: het blad is één doorlopend raster van 2 kolommen met een vaste vakhoogte van 68 mm en een paginascheiding via
  `break-after` op elk 8e vak. Browsers houden zich in een raster niet betrouwbaar aan `break-after`; een rij kan over de paginarand
  vallen en wordt dan afgekapt. Ook schaalt de printdialoog ("Aanpassen aan pagina") soms mee. Oplossing: elke pagina een eigen
  blok met vaste A4-maat (`.qb-pagina`), met daarin het raster; scheiding tussen de blokken in plaats van tussen de vakken.
- **G6 Kaartdata**: de app toont `replicationTimestamp` van Geofabrik (de datum en tijd van de OSM-gegevens in het bestand).
  Geofabrik maakt het bestand 's nachts van de gegevens van de vorige avond. In productie: gegevens van 4 december 22:21,
  opgehaald door jou op 5 december 12:46 (`importedAt`). De update werkte dus, alleen de tekst noemt de verkeerde datum.
- **G7 Menuknop**: geen fout maar bedoeld gedrag uit E4. Een browser speelt pas geluid af na een tik op de pagina. Staat het geluid
  "aan" en heb je op de nieuwe pagina nog niet getikt, dan krijgt de menuknop een oranje aandachtsrand (`--blad`, `leiding.css` r. 212)
  tot de eerste klik. Na het openen van de Live kaart via het menu is dat altijd zo. Slepen van de kaart telt niet als klik.
- **G8 "Wie ben jij?"**: `public/js/shared/contact.js` → "Later" maakt de kaart leeg en verbergt hem (`host.hidden = true`).
  Hetzelfde onderdeel wordt op het patrouillescherm gebruikt.

## Keuzes (voorstel, ter goedkeuring)
| # | Keuze | Voorstel | Alternatief |
|---|---|---|---|
| L1 | Aantal QR-codes per A4 | **15 per A4** (3 kolommen × 5 rijen, vak 63 × 55 mm, QR 36 mm): nummer en code leesbaar, QR goed te scannen | 12 (3 × 4, QR 42 mm) of 20 (4 × 5, QR 30 mm, kleiner maar nog te scannen van dichtbij) |
| L2 | Geldt het nieuwe blad ook voor de gewone modus (max. 6 teams met naam)? | **Ja, zelfde blad**; teamnamen tot 2 regels passen in het vak | Gewone modus houdt 8 per A4 |
| L3 | Wedstrijdmodus omzetten met patrouilles | **Alleen in een concept, beide kanten op** (aan én uit), na bevestiging; alle patrouilles van de hike worden verwijderd (ook hun aanmelding en contactgegevens); daarna voeg je ze opnieuw toe | Alleen aanzetten met patrouilles, uitzetten pas als de lijst leeg is |
| L4 | Tekst kaartdata | **"Kaartgegevens van 4 december 2026 (Geofabrik). Opgehaald op 5 december 2026 om 12:46."** + na bijwerken met hetzelfde bestand: "Dit was al de nieuwste kaartdata." | Alleen de ophaaldatum tonen |
| L5 | Geluid nog niet actief | **Menuknop blijft neutraal**; in het menu staat bij Geluid "Tik ergens op de pagina om geluid aan te zetten"; geluid wordt al vrijgegeven bij de eerste aanraking (ook slepen of zoomen op de kaart), niet alleen bij een klik | Klein stipje op de menuknop als enige aanwijzing |
| L6 | Pil "Wie ben jij?" | **Leiding én patrouille** (het is één gedeeld onderdeel); de pil blijft staan tot de gegevens zijn ingevuld, ook na herladen | Alleen op het leidingscherm |

Opmerking bij G5: de gewone modus doet al 1–6 patrouilles; "6 tot en met 150" volgt jouw tekst. Wil je liever "7 tot en met 150", zeg het dan.

## Global Constraints
- UI-teksten in eenvoudig Nederlands (B1), mobiel-eerst: controle op 375 px, tikdoelen ≥ 48 px.
- Design-systembestanden (`public/css/bospad.css`, `public/fonts/`, `icons.js`, `bos.js`) alleen via `node docs/design-system/tools/export-app.mjs`.
- Nieuw bestand in de offline-shell van `public/sw.js` → cacheversie verhogen; gewijzigde shellbestanden → cacheversie verhogen.
- TDD voor alle logica onder `server/` (`node --test`); `npm test` blijft volledig groen.
- Geen schemawijziging; verwijderen van teams gebruikt de bestaande `ON DELETE CASCADE`.
- Validatie zelf: `npm test`, `PORT=3001 node server/index.js`, ingebouwde browser op 375 px; niet in Docker. Productiedata alleen op een kopie.
- Eén commit per taak, push naar `origin main`; DoD-punten afvinken met bewijs.

---

### Taak 1: QR-blad goed uitgelijnd en meer codes per A4 (G1, G2, L1, L2)
**Files:** `public/qr-blad.html` (stijl), `public/js/qr-blad.js` (pagina-blokken), eventueel `docs/DEPLOY.md` / beheer-hulptekst ("8 per A4").

**Definition of Done:**
- [ ] Het blad is opgebouwd uit vaste A4-pagina's (`.qb-pagina`), elk met precies L1 codes (laatste pagina minder); de paginascheiding zit tussen pagina's, niet tussen vakken.
- [ ] PDF-controle (headless Edge/Chrome "print to PDF", A4, standaardmarges) met 150 patrouilles: 10 pagina's (bij 15 per A4), geen vak afgekapt of over twee pagina's, geen lege tussenpagina; bewijs: aantal pagina's + visuele controle van eerste, middelste en laatste pagina in `docs/VALIDATION.md`.
- [ ] Zelfde controle met de printinstelling "Aanpassen aan pagina" en met "Werkelijke grootte": in beide gevallen geen afgekapte codes.
- [ ] Elke QR is ≥ 30 mm (bij L1 = 15: 36 mm) en wordt op het scherm van de PDF gescand naar de juiste `/?code=…`-URL (steekproef 3 codes, ook in de hoek van een pagina).
- [ ] Nummer (wedstrijd) of teamnaam (gewone modus, tot 2 regels) en de code passen in het vak zonder over de kniplijn te lopen.
- [ ] Teksten "8 per A4" in app en docs aangepast naar het nieuwe aantal.

### Taak 2: Focus terug op "Naam" na Team toevoegen (G3)
**Files:** `public/js/beheer.js` (submit van `team-form`).

**Definition of Done:**
- [ ] Na een geslaagde "Team toevoegen" staat de cursor in het veld Naam (leeg), de kleurkeuze staat op de eerstvolgende vrije kleur; je kunt meteen de volgende naam typen en op Enter drukken.
- [ ] Bij een fout (bv. dubbele naam) blijft de ingevulde naam staan en staat de cursor in het veld Naam.
- [ ] Na het 6e team (formulier verdwijnt) gaat de focus naar een logisch punt (de aanwijzing uit Taak 3), niet naar het begin van de pagina.
- [ ] Browsercontrole 375 px: 3 teams achter elkaar toevoegen alleen met toetsenbord (naam, Enter), zonder te klikken; op een telefoon blijft het toetsenbord open (controle in de app-browser: focus blijft in het veld).

### Taak 3: Aanwijzing "meer dan 6 patrouilles → wedstrijdmodus" (G4)
**Files:** `public/beheer.html`, `public/js/beheer.js`, eventueel `public/css/beheer.css`.

**Definition of Done:**
- [ ] In een concept in de gewone modus staat bij Teams de tekst: "Meer dan 6 patrouilles? Zet dan de wedstrijdmodus aan." met de link "Naar wedstrijdmodus".
- [ ] De link scrolt naar de schakelaar Wedstrijdmodus in Instellingen, zet de focus daarop en laat hem kort oplichten; werkt ook met toetsenbord en schermlezer (gewone link met `href="#set-wedstrijd"`).
- [ ] De aanwijzing staat er niet in de wedstrijdmodus, niet bij een actieve hike en niet in het archief.
- [ ] Bij 6/6 teams staat de aanwijzing direct onder de lijst (het formulier is dan weg).
- [ ] Tikdoel van de link ≥ 48 px hoog; browsercontrole 375 px.

### Taak 4: Wedstrijdmodus — tekst en omzetten met patrouilles (G5, L3)
**Files:** `server/services/hikeService.js` (wijzigen wedstrijdmodus), `public/beheer.html`, `public/js/beheer.js`, test `test/wedstrijd.api.test.js`.

**Definition of Done:**
- [ ] Label: "Wedstrijdmodus (6 tot en met 150 patrouilles)"; de zin "Dit kan alleen zolang er nog geen patrouilles zijn." en de bijbehorende zin in de info-pop-up zijn weg.
- [ ] Test (server): concept met patrouilles + `settings.wedstrijd` omzetten met `verwijderPatrouilles: true` → alle teams van die hike weg (ook hun contacten, aanmelding en tokens werken niet meer: 401), instelling omgezet, één logregel met het aantal; zonder die bevestiging → 409 met een duidelijke melding.
- [ ] Test (server): omzetten bij een actieve of afgeronde hike blijft 409; teams van andere hikes blijven onaangeroerd; alles in één transactie (bij fout niets verwijderd).
- [ ] Test (server): aanzetten zet "afstand over de weg" uit zoals nu; uitzetten van wedstrijdmodus met nummerpatrouilles werkt ook (L3).
- [ ] Beheer: schakelaar omzetten met patrouilles → bevestiging "Weet je het zeker? Alle 12 patrouilles die je nu hebt ingevuld worden verwijderd." (aantal ingevuld) met "Ja, verwijder en zet om" / "Annuleren"; Annuleren zet de schakelaar terug en verandert niets.
- [ ] Na omzetten: lijst leeg, juiste formulier zichtbaar (bulk of gewoon), teller klopt (0/150 of 0/6), melding "Wedstrijdmodus staat aan. De patrouilles zijn verwijderd."
- [ ] Zonder patrouilles werkt omzetten zoals nu, zonder vraag.
- [ ] Browsercontrole 375 px, beide richtingen; `docs/DECISIONS.md` bijgewerkt (K9 uit ronde 2 aangepast).

### Taak 5: Kaartdata — duidelijke datum (G6, L4)
**Files:** `server/services/osmLocal.js` (status), `public/js/beheer.js`, test `test/osmLocal.test.js` (of bestaande).

**Definition of Done:**
- [ ] Beheer toont: "Kaartgegevens van <datum gegevens> (Geofabrik). Opgehaald op <datum> om <tijd>." (datum en tijd in Nederlandse tijd).
- [ ] Test: status geeft zowel de gegevensdatum als de ophaaldatum; bestaande `osm.db` zonder gegevensdatum toont alleen "Opgehaald op …".
- [ ] Na "Kaartdata bijwerken" met een bestand dat dezelfde gegevensdatum heeft als nu: melding "Dit was al de nieuwste kaartdata (gegevens van …)."; met nieuwere gegevens: "Kaartdata bijgewerkt (gegevens van …)."
- [ ] Info-pop-up bij Kaartdata legt in één zin uit dat Geofabrik de gegevens één keer per dag klaarzet, van de dag ervoor.
- [ ] Startlog van de server noemt beide datums; `docs/DEPLOY.md` §4b aangepast.
- [ ] Browsercontrole 375 px met een lokaal geïmporteerd bestand.

### Taak 6: Menuknop niet oranje bij geluid dat nog niet actief is (G7, L5)
**Files:** `public/css/leiding.css`, `public/js/leiding/panel.js`.

**Definition of Done:**
- [ ] De menuknop krijgt nooit meer de oranje aandachtsstijl; de regel in `leiding.css` (r. 212) is weg.
- [ ] Geluid wordt vrijgegeven bij de eerste aanraking of toets op de pagina (`pointerdown`/`keydown`, ook slepen en knijpen op de kaart), niet alleen bij een klik.
- [ ] Zolang geluid nog niet vrij is, staat in het menu bij Geluid: "Tik ergens op de pagina om geluid aan te zetten"; daarna "Geluid aan".
- [ ] Een melding met geluid die binnenkomt vóór de eerste aanraking wordt nog steeds als melding getoond (zonder geluid), zoals nu.
- [ ] Browsercontrole: Beheer → menu → Live kaart: menuknop neutraal; kaart verslepen → geluid vrij (controle via de knoptekst).

### Taak 7: "Wie ben jij?" wordt een pil na "Later" (G8, L6)
**Files:** `public/js/shared/contact.js`, CSS via het design system (nieuw onderdeel "pil" als dat er nog niet is) of `app.css`, `public/leiding.html`, `public/patrol.html`.

**Definition of Done:**
- [ ] "Later" vervangt de kaart door een pil op dezelfde plek bovenaan de pagina met de tekst "Wie ben jij?" (en een klein persoon-icoon); de pil bedekt geen knoppen van de kopbalk of de kaart.
- [ ] Tik op de pil → de volledige vraag opent weer, met de al ingevulde waarden; focus in het eerste lege veld.
- [ ] Na Opslaan verdwijnt de pil; na herladen zonder ingevulde gegevens verschijnt de vraag weer (eerst volledig; na "Later" weer de pil).
- [ ] Pil ≥ 48 px hoog, leesbaar in Dag-thema (leiding) en Nacht-thema (patrouille), heeft een toegankelijke naam ("Vul je naam en telefoonnummer in").
- [ ] Browsercontrole 375 px op leidingscherm en patrouillescherm (L6), met en zonder ingevulde gegevens.

### Taak 8 (voorstel, alleen na jouw akkoord): teksten van de geavanceerde instellingen verduidelijken
**Waarom:** het label "Hoe ver van de route nog 'op de route' is" zegt iets anders dan wat de instelling doet (zie uitleg in de chat:
het is de marge voor het vinden van kruispunten en voor het bijhouden van de voortgang, niet de grens voor "buiten de route").

**Definition of Done:**
- [ ] Nieuwe labels en info-teksten (B1) voor: matchtolerantie, hoogste loopsnelheid, extra afstand, voortgangsvenster en afstreepstraal, elk met een voorbeeld; geen gedragswijziging.
- [ ] De twee "route"-instellingen (buiten de route, matchtolerantie) staan in de info-teksten met hun onderlinge verschil.
- [ ] Browsercontrole 375 px; info-pop-ups passen in beeld.

### Taak 9: Eindvalidatie en uitrol
**Definition of Done:**
- [ ] `npm test` volledig groen (aantal in de commit).
- [ ] Browsercontrole van G1–G8 op 375 px in `docs/VALIDATION.md` (sectie "Ronde 3").
- [ ] Eindreview (reviewer-subagent, opus/high) over alle taken; bevindingen opgelost of als bekend punt vastgelegd.
- [ ] Back-up van het productievolume, image herbouwd, `docker compose up -d`, `/api/health` via de Funnel → `{"ok":true}`; aantallen vóór/na gelijk.
- [ ] `docs/HANDOVER.md` en de "Stand" in `CLAUDE.md` bijgewerkt.

---

## Openstaande punten die nog niet in een plan staan
**Testen op echte telefoons (ronde 2):** volgmodus met GPS en knijpzoomen; power-ups met trage verbinding; chat met toetsenbord op
iPhone; wachtscherm → vanzelf verder; QR-blad op een echte printer; 6 kleuren buiten in de zon en kleine vakjes bij 5–6 patrouilles;
"Deel mijn locatie"; meldingen 30 s; info-pop-ups; scrollen bij correcties op iPhone; service worker en offline herladen;
wedstrijdmodus met veel telefoons; teampop-up past in beeld. Uit ronde 1 nog: bellen vanuit de pop-up, "Route hierheen" (Google Maps),
geluid van meldingen, locatietoestemming, iPhone-datumveld, routetechniek-markering op de echte route.

**Geparkeerd na de eindreview van ronde 2 (klein, bekend):**
1. Power-up: bij een serverfout (5xx) wordt de bewaarde sleutel gewist → zelden een dubbele straf (leiding kan de correctie verwijderen).
2. Power-up: de sleutel overleeft herladen niet; na "Nee" en opnieuw kopen kan een oud antwoord als nieuw verschijnen.
3. "Alle aanzetten" alleen in de wedstrijdmodus (niet voor een uitgezet team in de gewone modus).
4. Pop-uplijst in de wedstrijdmodus toont "12: Gehaald" in plaats van "Patrouille 12: gehaald".
5. Het actielogboek toont de ruwe tekst `team.enable-all`.
6. Dubbele naamhulpjes naast `weergaveNaam` (technisch opruimwerk).

**Kleine punten uit de taakreviews (zichtbaar voor gebruikers):**
- Leidingkaart: patrouillestippen kunnen bij uitzoomen over een checkpointlabel liggen; de "Jij"-stip is grijs (kan opvallender).
- Hoge teampop-up (2 contacten) kan na een tik op een kleurchip net onder de filterbalk vallen.
- Volgmodus: pijltjestoetsen en muiswiel tijdens slepen pauzeren het volgen niet/te snel.
- Instructiebalk op de patrouillekaart (na "Breng mij terug") verdwijnt niet vanzelf.
- Chat: twee leiding met dezelfde naam zijn niet te onderscheiden; op een breed scherm (≥ 900 px) staat de chat onderaan zonder teller.
- Patrouillescherm op een concept: Start-knop en tabbladen zijn heel even zichtbaar vóór het wachtscherm.
- Archiefmeldingen gebruiken niet overal dezelfde tekst ("Hike is niet actief" vs. "afgerond").
- Kaartdata: de Overpass-buffer (`osm_cache`) verloopt nooit (alleen relevant buiten Nederland).
- Leidingnamen blijven na afronden in de logboekvelden (bewuste keuze, zie `docs/DECISIONS.md`); wil je dat ook die gewist worden, dan is dat één extra stap.

**Uit eerdere rondes nog open (zie `docs/HANDOVER.md`):** parkeerplaatsingangen tellen soms als kruispunt; vrijliggende fietspaden
geven soms twee checkpoints naast de weg (in de editor te verwijderen); "buiten de route" blijft melden voor een team dat geen
locaties meer stuurt; gaten in het spoor (telefoon in slaap) tellen als rechte lijn.
