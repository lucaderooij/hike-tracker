# Overdracht — Hike Tracker

Datum: 2026-12-02 · Fase: **brainstorm en plan afgerond, development nog niet gestart**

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
  (Tailscale is al geïnstalleerd en ingelogd op deze pc, naam `homebound`).

## Werkafspraken voor de development-sessie
- **Validatie gebeurt door Claude, niet in de Docker-omgeving van de gebruiker.** Claude test met
  `npm test`, lokaal `node server/index.js`, `scripts/simulate.js` en de ingebouwde browser.
  Claude voert geen `docker`-commando's uit.
- Elke taak heeft een DoD in het plan; pas af als alles aantoonbaar is afgevinkt.
- Na elke taak: commit + push naar GitHub.

## Omgeving (gecontroleerd op 2026-12-02)
- Windows 11, Node 24.22, npm 11.19, git 2.56, Docker Desktop 29.8 (alleen voor uitrol door gebruiker).
- Repository: https://github.com/lucaderooij/hike-tracker (privé), branch `main`.

## Zo start je de development-sessie
Open een nieuwe sessie in deze map en geef als opdracht bijvoorbeeld:

> Lees `docs/HANDOVER.md`, de spec en het plan. Voer het plan uit vanaf Task 1 met
> superpowers:subagent-driven-development (of executing-plans). Vink per taak de DoD af en push na elke taak.

## Open punten / acties voor de gebruiker
- Kies een uitvoeringsmethode bij start: *subagent-driven* (grondigst, aanbevolen voor dit plan met
  25 onderling afhankelijke taken) of *native* (sneller/goedkoper).
- Voor Task 5/22: een echte GPX van een te lopen route aanleveren (anders gebruikt Claude een demo-route).
- Na Task 24: Tailscale Funnel aanzetten in de Tailscale-beheerconsole en zelf `docker compose up -d --build`.
- Na Task 25: test met echte telefoons buiten (nauwkeurigheid meten → afstreepstraal bijstellen).
- Aannames om te bevestigen: max. 4 patrouilles; "Hervat na Stop" telt de tussenliggende tijd mee.
