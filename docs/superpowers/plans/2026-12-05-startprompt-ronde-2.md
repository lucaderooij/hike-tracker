# Startprompt development-sessie — uitbreidingen ronde 2

Plak de tekst hieronder in een nieuwe sessie (Claude Code, map `Hike Tracker`).

---

Lees eerst `CLAUDE.md`, `docs/HANDOVER.md` en het plan `docs/superpowers/plans/2026-12-05-uitbreidingen-ronde-2.md`
(inclusief de Overpass-analyse, het vooronderzoek lokaal wegennet en de keuzes K1–K10). Het plan is door mij goedgekeurd op
2026-12-05, inclusief alle keuzes K1–K10 en de eisen F1–F23. Voor K1 (eenmalige herbouw van de tabel `teams` om oranje, paars en
de wedstrijdmodus mogelijk te maken) geef ik uitdrukkelijk toestemming, alleen voor die ene herbouw en met de waarborgen uit het plan.

Voer het plan uit met superpowers:subagent-driven-development, in deze volgorde: Taak 1, 1b, 1c (alleen bij go uit 1b), 2 t/m 17.
- Implementer-subagents: `model: "opus"`, `effort: "low"`. Reviewer-subagents (per taak en de eindreview): `model: "opus"`, `effort: "high"`.
  Geef dat bij elke Agent-aanroep expliciet mee.
- Per taak: implementeren → review → fixrondes → alle DoD-punten aantoonbaar afvinken in het plan → één commit → push naar `origin main`.
- Leg zelfstandige beslissingen vast in `docs/DECISIONS.md` en ga door. Ik ben vaak urenlang niet bereikbaar: stop alleen in de
  gevallen uit `docs/HANDOVER.md` → "Autonoom werken".

Toestemmingen voor deze ronde:
- Taak 1b/1c: je mag van Geofabrik (`https://download.geofabrik.de/europe/netherlands/`) de bestanden `utrecht-latest.osm.pbf`
  (± 96 MB) en `netherlands-latest.osm.pbf` (± 1,3 GB) downloaden naar de scratchpad voor de meting, en bij go het gekozen bestand
  voor productie in het Docker-volume zetten. **Geen** Docker-images van derden downloaden (optie A) zonder het mij eerst te vragen;
  optie A mag op papier vergeleken worden.
- Taak 17: back-up van het productievolume maken, de migratie (incl. de herbouw van `teams`) eerst op een kopie testen, daarna het image
  herbouwen en `docker compose up -d`. Aantallen vóór/na moeten gelijk zijn. Tailscale/Funnel niet wijzigen.

Let op:
- Productiedata alleen analyseren op een kopie (`docker cp` naar de scratchpad); nooit echte GPS-data, telefoonnummers of screenshots in git.
- Validatie zelf doen: `npm test`, `PORT=3001 node server/index.js`, `scripts/simulate.js`, en de ingebouwde browser op 375 px. Niet in Docker.
- UI-teksten in eenvoudig Nederlands (B1), tikdoelen ≥ 48 px, design-systembestanden alleen via `node docs/design-system/tools/export-app.mjs`.

Sluit af met de eindvalidatie en uitrol van Taak 17, werk `docs/HANDOVER.md` en de "Stand" in `CLAUDE.md` bij, en geef me een
samenvatting met alle beslissingen die je namens mij hebt genomen ("Rulings") en wat ik op echte telefoons moet testen.
