# Overdracht — Hike Tracker

Datum: 2026-12-02 · Fase: **brainstorm en plan afgerond, Funnel actief, development nog niet gestart**

## Waar staan we
| Fase | Status | Document |
|---|---|---|
| Brainstorm / ontwerp | ✅ afgerond en goedgekeurd | `docs/superpowers/specs/2026-12-02-hike-tracker-design.md` |
| Bouwplan | ✅ afgerond, 25 taken met Definition of Done | `docs/superpowers/plans/2026-12-02-hike-tracker.md` |
| Development | ⏳ nog niet gestart — begint bij **Task 1** | — |
| Uitrol | ⏳ door gebruiker, na Task 24 | `docs/DEPLOY.md` (wordt in Task 24 geschreven) |

Er is nog **geen applicatiecode**; de repo bevat alleen documentatie.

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
- Uitvoeringsmethode is gekozen: subagent-driven (implementer Opus 5.5 low, reviewer Opus 5.5 high).
- Later: zodra een echte route gekozen is, de GPX aanleveren; die wordt dan als extra test toegevoegd.
- Na Task 25: test met echte telefoons buiten (nauwkeurigheid meten → afstreepstraal bijstellen).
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
