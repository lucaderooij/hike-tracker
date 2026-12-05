# Startprompt development-sessie — verbeteringen ronde 3

Plak de tekst hieronder in een nieuwe sessie (Claude Code, map `Hike Tracker`).

---

Lees eerst `CLAUDE.md`, `docs/HANDOVER.md` en het plan `docs/superpowers/plans/2026-12-05-verbeteringen-ronde-3.md`
(inclusief "Gevonden oorzaken", de keuzes L1–L9 en de Review Focus). Het plan is door mij goedgekeurd op 2026-12-05, inclusief alle
keuzes L1–L9, de eisen G1–G13 en Taak 12. Er is geen schemawijziging nodig; een niet-additieve migratie is in deze ronde niet toegestaan.

Voer het plan uit met superpowers:subagent-driven-development, in deze volgorde: Taak 1 t/m 13.
- Implementer-subagents: `model: "opus"`, `effort: "low"`. Reviewer-subagents (per taak en de eindreview): `model: "opus"`, `effort: "high"`.
  Geef dat bij elke Agent-aanroep expliciet mee.
- Per taak: implementeren → review → fixrondes → alle DoD-punten aantoonbaar afvinken in het plan → één commit → push naar `origin main`.
- Leg zelfstandige beslissingen vast in `docs/DECISIONS.md` en ga door. Ik ben vaak urenlang niet bereikbaar: stop alleen in de
  gevallen uit `docs/HANDOVER.md` → "Autonoom werken".

Toestemmingen voor deze ronde:
- Taak 13: back-up van het productievolume maken (`docs/DEPLOY.md` §4), het image herbouwen en `docker compose up -d`. Aantallen vóór/na
  moeten gelijk zijn (controle op een `docker cp`-kopie). Tailscale/Funnel niet wijzigen. De lokale kaartdata (`osm.db`) in het volume
  blijft staan; niet opnieuw importeren.

Let op:
- Productiedata alleen analyseren op een kopie (`docker cp` naar de scratchpad); nooit echte GPS-data, telefoonnummers of screenshots in git.
- Validatie zelf doen: `npm test`, `PORT=3001 node server/index.js`, `scripts/simulate.js`, en de ingebouwde browser op 375 px. Niet in Docker.
- Taak 1: controleer het QR-blad als PDF (headless Edge/Chrome) voor elke keuze 8, 12, 15 en 20 per A4, niet alleen op het scherm.
- Taak 9: een gestopte patrouille mag onderweg naar de finish geen checkpoints meer afstrepen; test dat met de simulator.
- UI-teksten in eenvoudig Nederlands (B1), tikdoelen ≥ 48 px, design-systembestanden alleen via `node docs/design-system/tools/export-app.mjs`.
- De map `references/` is niet van ons: nooit committen, nooit `git add -A`.

Sluit af met de eindvalidatie en uitrol van Taak 13, werk `docs/HANDOVER.md` en de "Stand" in `CLAUDE.md` bij, en geef me een
samenvatting met alle beslissingen die je namens mij hebt genomen ("Rulings") en wat ik op echte telefoons moet testen.
