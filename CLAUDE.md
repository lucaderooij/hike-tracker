# Hike Tracker — instructies voor Claude

Zelf-gehoste webapp voor scoutinghikes: leiding volgt patrouilles live op een kaart, kruispunt-checkpoints
worden per patrouille afgestreept, patrouilletijden worden gemeten en hikes gearchiveerd.

## Bronnen van waarheid
- Ontwerp: `docs/superpowers/specs/2026-12-02-hike-tracker-design.md`
- Bouwplan (25 taken met Definition of Done): `docs/superpowers/plans/2026-12-02-hike-tracker.md`
- Overdracht / startpunt: `docs/HANDOVER.md`

## Werkafspraken
- **Validatie doet Claude zelf**: `npm test`, server lokaal starten met `PORT=3001 node server/index.js`
  (localhost:3001), `scripts/simulate.js`, en UI-controle in de ingebouwde browser van de Claude-app.
  **Niet** valideren in Docker.
- **Docker mag wel voor opzetten**: images bouwen, `docker compose up -d`, status/logs bekijken. Productiestack op
  poort 3000. Tailscale Funnel is al actief: `https://homebound.duiker-fahrenheit.ts.net` → `127.0.0.1:3000`; niet wijzigen zonder bevestiging.
- Er is nog geen echte route: kruispunten worden getest met de demoroute door **Abcoude** met scenario's S1–S9 (Task 17).
- **Uitvoering: subagent-driven.** Implementer-subagents: `model: "opus"`, `effort: "low"`. Reviewer-subagents
  (per taak en eindreview): `model: "opus"`, `effort: "high"`. Bij elke Agent-aanroep expliciet meegeven.
- Een taak is pas af als alle DoD-punten in het plan aantoonbaar zijn afgevinkt; vink ze af in het plan
  en commit dat mee.
- TDD voor alle logica onder `server/` (`node --test`).
- UI-teksten in het Nederlands, mobiel-eerst.
- Alleen dependencies: express, socket.io, leaflet, fast-xml-parser, qrcode. Node ≥ 24, ESM, `node:sqlite`.
- Eén commit per taak; push naar `origin main` na elke afgeronde taak.
- **Autonoom werken**: de gebruiker is vaak urenlang niet bereikbaar. Zelf beslissen, vastleggen in
  `docs/DECISIONS.md` en doorgaan. Alleen stoppen in de gevallen uit `docs/HANDOVER.md` → "Autonoom werken".
