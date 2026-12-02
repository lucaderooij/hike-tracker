# Hike Tracker — instructies voor Claude

Zelf-gehoste webapp voor scoutinghikes: leiding volgt patrouilles live op een kaart, kruispunt-checkpoints
worden per patrouille afgestreept, patrouilletijden worden gemeten en hikes gearchiveerd.

## Bronnen van waarheid
- Ontwerp: `docs/superpowers/specs/2026-12-02-hike-tracker-design.md`
- Bouwplan (25 taken met Definition of Done): `docs/superpowers/plans/2026-12-02-hike-tracker.md`
- Overdracht / startpunt: `docs/HANDOVER.md`

## Werkafspraken
- **Validatie doet Claude zelf**: `npm test`, server lokaal starten met `node server/index.js`
  (localhost:3000), `scripts/simulate.js`, en UI-controle in de ingebouwde browser van de Claude-app.
  **Niet** valideren in de Docker-omgeving van de gebruiker: geen `docker build`/`docker compose`/containers
  starten. Docker-bestanden worden alleen geschreven; de gebruiker rolt zelf uit.
- Een taak is pas af als alle DoD-punten in het plan aantoonbaar zijn afgevinkt; vink ze af in het plan
  en commit dat mee.
- TDD voor alle logica onder `server/` (`node --test`).
- UI-teksten in het Nederlands, mobiel-eerst.
- Alleen dependencies: express, socket.io, leaflet, fast-xml-parser, qrcode. Node ≥ 24, ESM, `node:sqlite`.
- Eén commit per taak; push naar `origin main` na elke afgeronde taak.
