# Overdracht — Hike Tracker

Datum: 2026-12-03 (Bospad toegepast; eerder 2026-12-02 ~21:00) · Fase: **development afgerond (Task 1–25), productiestack draait, klaar voor test met echte telefoons**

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
1. **Test met echte telefoons (iOS + Android) via `https://homebound.duiker-fahrenheit.ts.net`**: QR scannen, locatietoestemming, scherm-aan, offline buffer. Meet de nauwkeurigheid (Beheer toont mediaan/p90) en stel de afstreepstraal bij.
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
Open een nieuwe sessie in deze map en geef als opdracht bijvoorbeeld:

> Lees `docs/HANDOVER.md`, de spec en het plan. Voer het plan uit vanaf Task 1 met
> superpowers:subagent-driven-development. Gebruik voor implementer-subagents model opus met effort low,
> en voor reviewer-subagents (per taak en de eindreview) model opus met effort high.
> Vink per taak de DoD af en push na elke taak.

## Open punten / acties voor de gebruiker
- Zie bovenaan "Wat jij nu moet doen".
- ✅ Bevestigd: max. 4 patrouilles; "Hervat na Stop" telt de tussenliggende tijd mee.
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
