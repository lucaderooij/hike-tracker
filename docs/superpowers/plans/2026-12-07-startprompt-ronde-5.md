# Startprompt development-sessie — ronde 5 (QR, risico, voorstellen, wegennet)

Plak de tekst hieronder in een nieuwe sessie (Claude Code, map `Hike Tracker`), **pas nadat het plan is goedgekeurd**.

---

Lees eerst deze bestanden:
- `CLAUDE.md`;
- `docs/HANDOVER.md`;
- het plan `docs/superpowers/plans/2026-12-07-ronde-5-qr-risico-voorstellen-wegennet.md`.

Lees in het plan ook "Wat we al weten", de keuzes P1–P16, de Meetlat en de Review Focus.

Het plan is door mij goedgekeurd op <datum>. Dat geldt voor:
- alle eisen I1–I16;
- alle keuzes P1–P16;
- de meetlat met zes criteria.

Schemawijzigingen in deze ronde mogen alleen additief zijn, via een migratiestap:
- `scans`, `hikes.qr_sleutel`;
- `checkpoints.risico` en `checkpoints.risico_redenen`;
- `voorstellen`, `voorstel_run`, `hits.bron`;
- in `osm.db` de tabel `vlak`.

Een niet-additieve migratie is niet toegestaan.

Voer het plan uit met superpowers:subagent-driven-development, in de volgorde Task 1 t/m 12.
- **Subagents:**
  - implementers: `model: "opus"`, `effort: "low"`;
  - reviewers (per taak en de eindreview): `model: "opus"`, `effort: "high"`.

  Geef dat bij elke Agent-aanroep expliciet mee.
- **Per taak:** implementeren → review → fixrondes → alle DoD-punten aantoonbaar afvinken in het plan → één commit → push naar `origin main`.
- **Uitroltaken (Task 1, 9 en 12):** voer die alleen uit na mijn uitdrukkelijke go in de chat. Ga zonder go door met de volgende taak en laat de uitroltaak open.
- **Onderzoek en controle (Task 7 en 10):**
  - leg de varianten en de beslisregels vast in DECISIONS **vóór** de run, en commit dat;
  - elke variant krijgt exact dezelfde fixes;
  - de conclusie volgt de vooraf vastgelegde regels;
  - de cijfers in het rapport komen echt uit de run.
- **Beslismoment wegennet (Task 10):** slaagt een beslisregel, dan bouw je Task 11 zonder op mij te wachten. Slaagt er geen, dan vervalt Task 11.
- **Lange runs:** draai bankruns en imports op de achtergrond, met `--werkers 4` en `--test-concurrency=4`. Werk ondertussen verder waar dat kan, en stop alle processen die je start.
- **Zelf beslissen:** leg zelfstandige beslissingen vast in `docs/DECISIONS.md` en ga door. Ik ben vaak urenlang niet bereikbaar. Stop alleen in de gevallen uit `docs/HANDOVER.md` → "Autonoom werken", en als `c+ m1` in Task 7 criterium 5 ("geen fout voorstel") niet haalt.

Toestemmingen voor deze ronde:
- **Productiedatabase:** een kopie maken met `docker cp` naar de scratchpad, alleen om te lezen (replays in Task 7 en 10).
- **Kaartbestanden downloaden:**
  - één keer `netherlands-latest.osm.pbf` en het bijbehorende `.poly`-bestand van Geofabrik naar de scratchpad, voor de meting in Task 4;
  - de provinciebestanden van ronde 4 mogen opnieuw, als ze uit de scratchpad verdwenen zijn.

  Nooit in git.
- **Kaartimport in productie (`osm.db` opnieuw maken met bos, heide en gebouwen):** toegestaan, maar alleen als onderdeel van Task 9, dus na mijn go voor die uitrol, en met een back-up van `osm.db` vooraf.

Niet toegestaan zonder mijn uitdrukkelijke toestemming in de chat:
- **Uitrol naar productie** (Task 1, 9 en 12). Geen `docker compose up` en geen nieuw image in productie.
- Adaptief afstrepen (`gpsAdaptief`) in productie zichtbaar of actief maken. `HT_GPS_ADAPTIEF` wordt nooit gezet.
- Tailscale/Funnel wijzigen.
- Naar de productiedatabase schrijven, anders dan via de app zelf na een uitrol.

Let op:
- **Gegevens:** productiedata alleen analyseren op een kopie. Nooit echte GPS-data, teamnamen, telefoonnummers of screenshots met echte data in git of in de rapporten; alleen opgetelde aantallen.
- **Validatie** doe je zelf: `npm test`, `PORT=3001 node server/index.js`, `scripts/simulate.js` en de ingebouwde browser op 375 px. Niet in Docker.
- **Prototypes** in `scripts/onderzoek/` niet wijzigen; ze zijn archief. De servermodules krijgen een gelijkheidstest tegen het prototype.
- **QR:** er is geen routecontrole (die is geschrapt). Test ook de scan als patrouille die in de browser uitgelogd is.
- **Risico:** geen tip "zet hier een post". Zonder tabel `vlak` werkt alles zoals nu, met "Risico onbekend".
- **UI en design system:**
  - UI-teksten in eenvoudig Nederlands (B1), tikdoelen ≥ 48 px;
  - design-systembestanden alleen via `node docs/design-system/tools/export-app.mjs`;
  - cacheversie van `public/sw.js` verhogen als shellbestanden veranderen (nu `ht-shell-v53`).
- **Git:** de map `references/` is niet van ons: nooit committen, nooit `git add -A`.

Sluit af na Task 12 met de eindreview en één fixgolf.
- Werk `docs/HANDOVER.md` en de "Stand" in `CLAUDE.md` bij.
- Stuur me een melding (PushNotification) als alles klaar is, of als je moet stoppen.
- Geef me een samenvatting met:
  - alle beslissingen die je namens mij hebt genomen ("Rulings");
  - de uitkomst van de controle (Task 7) en van het beslismoment (Task 10);
  - wat er in productie staat en welke uitrol nog op mijn go wacht.
