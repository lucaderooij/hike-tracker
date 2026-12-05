# Hike Tracker — instructies voor Claude

Zelf-gehoste webapp voor scoutinghikes: leiding volgt patrouilles live op een kaart, kruispunt-checkpoints
worden per patrouille afgestreept, patrouilletijden worden gemeten en hikes gearchiveerd.

**Stand:** bouwplan (Task 1–25), Bospad-design, uitbreidingen na de eerste hike (E1–E17) en ronde 2 (F1–F23, taken 1–17,
plan 2026-12-05) zijn af; ronde 2 is op 2026-12-05 uitgerold (incl. herbouw `teams` K1 en lokale kaartdata Nederland in `osm.db`).
De app draait in productie en is op 2026-12-03 voor het eerst echt gebruikt. Volgende ronde gepland en goedgekeurd (2026-12-05):
`docs/superpowers/plans/2026-12-05-verbeteringen-ronde-3.md` (G1–G13, keuzes L1–L9, taken 1–13); development nog niet gestart —
startprompt in `docs/superpowers/plans/2026-12-05-startprompt-ronde-3.md`.

## Bronnen van waarheid
- Ontwerp: `docs/superpowers/specs/2026-12-02-hike-tracker-design.md`
- **Actief plan**: `docs/superpowers/plans/2026-12-05-verbeteringen-ronde-3.md` (taken 1–13; eisen G1–G13; keuzes L1–L9 goedgekeurd)
- Afgeronde plannen: `docs/superpowers/plans/2026-12-05-uitbreidingen-ronde-2.md` (taken 1, 1b, 1c, 2–17; eisen F1–F23; keuzes K1–K10),
  `docs/superpowers/plans/2026-12-02-hike-tracker.md` (Task 1–25), `docs/superpowers/plans/2026-12-02-bospad-toepassen.md`,
  `docs/superpowers/plans/2026-12-04-uitbreidingen-na-eerste-hike.md` (taken 1–17, eisen E1–E17)
- Overdracht / startpunt: `docs/HANDOVER.md`
- Beslissingen: `docs/DECISIONS.md` · Validatie: `docs/VALIDATION.md` · Uitrol en beheer: `docs/DEPLOY.md`
- Design system "Bospad": `DESIGN.md` en `docs/design-system/`; productcontext: `PRODUCT.md`

## Werkafspraken
- **Validatie doet Claude zelf**: `npm test`, server lokaal starten met `PORT=3001 node server/index.js`
  (localhost:3001), `scripts/simulate.js`, en UI-controle in de ingebouwde browser van de Claude-app.
  **Niet** valideren in Docker.
- **Docker mag wel voor opzetten**: images bouwen, `docker compose up -d`, status/logs bekijken. Productiestack op
  poort 3000. Tailscale Funnel is al actief: `https://homebound.duiker-fahrenheit.ts.net` → `127.0.0.1:3000`; niet wijzigen zonder bevestiging.
- **Routes**: de echte route is de Speeltuin-hike (`routes/abcoude-speeltuin-4km.gpx`, routeboekje en leidingversie in
  `routes/speeltuin-hike/`). De demoroute door **Abcoude** met scenario's S1–S9 (Task 17, `test/fixtures/`) blijft de testbasis
  voor kruispunten en de simulator.
- **Productiedata**: de database staat in Docker-volume `hike-data` (`/app/data/hike-tracker.db` in container
  `hike-tracker-hike-tracker-1`) en bevat echte hikes. Alleen analyseren op een kopie (`docker cp` naar de scratchpad);
  nooit naar de productiedatabase schrijven of hem vervangen zonder bevestiging. Echte GPS-data van patrouilles nooit in git.
- **Schemawijzigingen** alleen additief (nieuwe kolommen/tabellen) via een migratiestap, zodat de bestaande productiedatabase blijft werken.
  De eenmalige herbouw van `teams` uit plan ronde 2 (K1) is op 2026-12-05 uitgevoerd; een nieuwe niet-additieve migratie vraagt weer toestemming.
- **Design system**: `public/css/bospad.css`, `public/fonts/`, `icons.js` en `bos.js` zijn gegenereerd — nooit met de hand bewerken;
  na wijzigingen in `docs/design-system/` `node docs/design-system/tools/export-app.mjs` draaien (`test/design.parity.test.js` bewaakt dit).
  Nieuw bestand in de offline-shell van `public/sw.js` → cacheversie verhogen.
- **Uitvoering: subagent-driven.** Implementer-subagents: `model: "opus"`, `effort: "low"`. Reviewer-subagents
  (per taak en eindreview): `model: "opus"`, `effort: "high"`. Bij elke Agent-aanroep expliciet meegeven.
- Een taak is pas af als alle DoD-punten in het plan aantoonbaar zijn afgevinkt; vink ze af in het plan
  en commit dat mee.
- TDD voor alle logica onder `server/` (`node --test`).
- UI-teksten in het Nederlands, mobiel-eerst (controle op 375 px), tikdoelen ≥ 48 px.
- Alleen dependencies: express, socket.io, leaflet, fast-xml-parser, qrcode (dev: socket.io-client). Node ≥ 24, ESM, `node:sqlite`.
- Eén commit per taak; push naar `origin main` na elke afgeronde taak.
- **Autonoom werken**: de gebruiker is vaak urenlang niet bereikbaar. Zelf beslissen, vastleggen in
  `docs/DECISIONS.md` en doorgaan. Alleen stoppen in de gevallen uit `docs/HANDOVER.md` → "Autonoom werken".
