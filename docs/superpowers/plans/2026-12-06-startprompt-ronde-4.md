# Startprompt development-sessie — ronde 4 (GPS-nauwkeurigheid)

Plak de tekst hieronder in een nieuwe sessie (Claude Code, map `Hike Tracker`).

---

Lees eerst `CLAUDE.md`, `docs/HANDOVER.md` en het plan `docs/superpowers/plans/2026-12-06-ronde-4-gps-nauwkeurigheid.md`.
Lees in het plan ook "Wat we al weten", de keuzes M1–M10, de Meetlat en de Review Focus.

Het plan is door mij goedgekeurd op 2026-12-06. Dat geldt voor alle eisen H1–H12, alle keuzes M1–M10 (met de aangepaste M2 en M7) en de meetlat.
- De enige schemawijziging in deze ronde is additief: de twee tabellen van Taak 4 (`nk_cel`, `nk_hike`), via een migratiestap.
- Een niet-additieve migratie is niet toegestaan.

Voer het plan uit met superpowers:subagent-driven-development, in deze volgorde: Taak 1 t/m 12.
- **Subagents:**
  - implementer-subagents: `model: "opus"`, `effort: "low"`;
  - reviewer-subagents (per taak en de eindreview): `model: "opus"`, `effort: "high"`.
  
  Geef dat bij elke Agent-aanroep expliciet mee.
- **Per taak:** implementeren → review → fixrondes → alle DoD-punten aantoonbaar afvinken in het plan → één commit → push naar `origin main`.
- **Onderzoekstaken (3, 6–10):** zelfde werkwijze. De reviewer controleert vooral of de meting eerlijk is:
  - elke variant krijgt exact dezelfde fixes (zelfde seed);
  - de grondwaarheid hangt alleen af van het ware looppad;
  - de conclusie volgt de Meetlat;
  - de cijfers in het rapport komen echt uit de run.
- **Lange runs:** simulatie- en vergelijkingsruns draaien op de achtergrond. Werk ondertussen verder waar dat kan en stop alle processen die je start.
- **Zelf beslissen:** leg zelfstandige beslissingen vast in `docs/DECISIONS.md` en ga door. Ik ben vaak urenlang niet bereikbaar. Stop alleen in de gevallen uit `docs/HANDOVER.md` → "Autonoom werken".

Toestemmingen voor deze ronde:
- **Productiedatabase:** een kopie maken met `docker cp` naar de scratchpad (alleen lezen), voor de replays en de controle van Taak 4.
- **Offline kaartdata:** een kopie van `osm.db` maken met `docker cp hike-tracker-hike-tracker-1:/app/data/osm.db` naar de scratchpad (alleen lezen), voor de wegen in de simulatiebank (M7).
- **Kaartbestanden downloaden:** één keer de openbare Geofabrik-bestanden (`.osm.pbf`) van Utrecht, Gelderland, Zuid-Holland, Limburg en Drenthe naar de scratchpad, voor bos, heide, weiland, water en gebouwen (M7, en metingen voor O6.1). Nooit in git.

Niet toegestaan zonder mijn uitdrukkelijke toestemming in de chat:
- **Taak 13, uitrol naar productie.** Geen `docker compose up`, geen nieuw image in productie. Stop na Taak 12 en vraag het mij.
- Adaptief afstrepen (`gpsAdaptief`) in productie zichtbaar of actief maken (zie M9, Taak 12).
- Tailscale/Funnel wijzigen.
- `osm.db` in het volume vervangen of opnieuw importeren.
- Naar de productiedatabase schrijven.

Let op:
- **Gegevens:** productiedata alleen analyseren op een kopie. Nooit echte GPS-data, teamnamen, telefoonnummers of screenshots met echte data in git of in de rapporten; alleen opgetelde aantallen.
- **Validatie** doe je zelf: `npm test`, `PORT=3001 node server/index.js`, `scripts/simulate.js` en de ingebouwde browser op 375 px. Niet in Docker.
- **Taak 1:** bestaande tests niet aanpassen om ze groen te krijgen. Controleer ook de start over twee batches en de telefoon die pas onderweg aan gaat.
- **Taak 2:** de telefooncheck geldt voor patrouille én leiding (H12). Controleer beide schermen in de browser met nagebootste waarden.
- **Taak 4:** privacy aantonen met de sleuteltest (geen hike-id's, team-id's, tijden of namen in het antwoord) en een vak onder de drempel.
- **UI en design system:** UI-teksten in eenvoudig Nederlands (B1), tikdoelen ≥ 48 px. Design-systembestanden alleen via `node docs/design-system/tools/export-app.mjs`. Cacheversie van `public/sw.js` verhogen als shellbestanden veranderen (nu `ht-shell-v47`).
- **Git:** de map `references/` is niet van ons: nooit committen, nooit `git add -A`.

Sluit af na Taak 12 met de eindreview en één fixgolf.
- Werk `docs/HANDOVER.md` en de "Stand" in `CLAUDE.md` bij.
- Stuur me een melding (PushNotification) als alles klaar is, of als je moet stoppen.
- Geef me een samenvatting met:
  - alle beslissingen die je namens mij hebt genomen ("Rulings");
  - de belangrijkste uitkomsten van het onderzoek (link naar het eindrapport van Taak 11);
  - wat ik op echte telefoons moet testen;
  - de vraag of ik toestemming geef voor de uitrol (Taak 13).
