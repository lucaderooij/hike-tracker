# Startprompt development-sessie — ronde 6 (posten, instelbare drempel, wegennet vervolg)

Plak de tekst hieronder in een nieuwe sessie (Claude Code, map `Hike Tracker`).

---

Lees eerst deze bestanden:
- `CLAUDE.md`;
- `docs/HANDOVER.md`;
- het plan `docs/superpowers/plans/2026-12-07-ronde-6-posten-drempel-wegennet.md`.

Lees in het plan ook "Wat we al weten", de keuzes Q1–Q11, de risico's B1–B6 van keuze B, de Global Constraints en de Review Focus.
Lees voor de achtergrond `docs/onderzoek/2026-12-07-voorstellen-drempel.md` en `docs/onderzoek/2026-12-07-wegennet-beslismoment.md`.

Het plan is door mij goedgekeurd op 2026-12-07. Dat geldt voor:
- alle eisen J1–J17;
- alle keuzes Q1–Q11, met keuze **B** voor de verplichte post (blokkeren, met de zes beveiligingen uit Q6);
- de uitleg aan de patrouille bij een klok die verspringt (Q2, J10);
- de voorstellen voor posten, achteraf en live (Task 8);
- het onderzoeksplan voor het wegennet (Task 10–12) met de meetlat van zes criteria.

Task 1 (uitrol ronde 5) is al gedaan: productie draait `7a7a1d2` (`ht-shell-v59`). Begin bij Task 2.

Schemawijzigingen in deze ronde mogen alleen additief zijn, via een migratiestap in `server/db/index.js`:
- `checkpoints.post` (INTEGER NOT NULL DEFAULT 0) en `checkpoints.post_instellingen` (TEXT, JSON);
- de nieuwe tabel `post_bezoeken`, met een index op `(hike_id, checkpoint_id)`;
- nieuwe sleutels in de bestaande hike-instellingen (zoals `voorstelDrempel`) en nieuwe waarden in bestaande tekstkolommen (zoals de
  override `vrijgegeven`), zolang daar geen CHECK-regel voor aangepast hoeft te worden.

Een niet-additieve migratie is niet toegestaan.

Voer het plan uit met superpowers:subagent-driven-development, in de volgorde Task 2, 2b, 3 t/m 13.
- **Subagents:**
  - implementers: `model: "opus"`, `effort: "low"`;
  - reviewers (per taak en de eindreview): `model: "opus"`, `effort: "high"`.

  Geef dat bij elke Agent-aanroep expliciet mee.
- **Per taak:** implementeren → review → fixrondes → alle DoD-punten aantoonbaar afvinken in het plan → één commit → push naar `origin main`.
- **Uitrol (Task 13):** alleen na mijn uitdrukkelijke go in de chat. Doe zonder go de overdracht en de eindreview, en laat de uitrol open.
- **Onderzoek (Task 10–12):**
  - leg de varianten, sets en beslisregels vast in DECISIONS **vóór** de eerste run, en commit dat (Task 10);
  - elke variant krijgt exact dezelfde fixes; neem de controle (`uit` en `uit ∪ m2 live60`) exact over;
  - de conclusie volgt de vooraf vastgelegde regels, de cijfers in het rapport komen echt uit de run;
  - slaagt een beslisregel, dan schrijf je het bouwen als voorstel voor de volgende ronde. **Bouw het wegennet niet in deze ronde.**
  - het onderzoek wacht niet op de functies: draai de lange runs op de achtergrond terwijl de functietaken doorgaan.
- **Lange runs:** bankruns met `--werkers 4`, tests met `--test-concurrency=4`. Stop alle processen die je start.
- **Zelf beslissen:** leg zelfstandige beslissingen vast in `docs/DECISIONS.md` en ga door. Ik ben vaak urenlang niet bereikbaar. Stop alleen
  in de gevallen uit `docs/HANDOVER.md` → "Autonoom werken", en als de pauzeduur in Task 4 de doelen niet haalt (mediaan ≤ 10 s en p95 ≤ 30 s
  fout op de pauzeduur): meld dan de cijfers en de opties, maar bouw door aan de taken die er niet van afhangen.

Toestemmingen voor deze ronde:
- **Productiedatabase:** een kopie maken met `docker cp` naar de scratchpad, alleen om te lezen (replays en tellingen).
- **Kaartbestanden:** de bestanden uit eerdere sessies mogen gelezen worden (niet verplaatsen of wijzigen):
  - `C:/Users/lucad/AppData/Local/Temp/claude/s/311707384151/scratchpad/geofabrik/netherlands-latest.osm.pbf` en `netherlands.poly`;
  - `C:/Users/lucad/AppData/Local/Temp/claude/s/443563455891/scratchpad/geofabrik/` (provincies).

  Zijn ze weg, dan mag je ze één keer opnieuw downloaden van Geofabrik naar je eigen scratchpad. Nooit in git.

Niet toegestaan zonder mijn uitdrukkelijke toestemming in de chat:
- **Uitrol naar productie.** Geen `docker compose up` en geen nieuw image in productie.
- Adaptief afstrepen (`gpsAdaptief`) in productie zichtbaar of actief maken. `HT_GPS_ADAPTIEF` wordt nooit gezet.
- Tailscale/Funnel wijzigen.
- Naar de productiedatabase of de productie-`osm.db` schrijven, anders dan via de app zelf na een uitrol.

Let op:
- **Gegevens:** productiedata alleen analyseren op een kopie. Nooit echte GPS-data, teamnamen, telefoonnummers of screenshots met echte data
  in git of in de rapporten; alleen opgetelde aantallen.
- **Validatie** doe je zelf: `npm test`, `PORT=3001 node server/index.js`, `scripts/simulate.js` en de ingebouwde browser op 375 px. Niet in Docker.
- **Prototypes en eerdere onderzoeksscripts** in `scripts/onderzoek/` niet wijzigen; ze zijn archief. Nieuwe scripts mogen ernaast.
- **Post en klok:** een handmatige pauze van leiding wordt nooit door een automatische regel beëindigd. Teruggezette tijden nooit vóór het
  laatste klokevent van die patrouille. De patrouille krijgt altijd uitleg als de klok verspringt.
- **Postscherm:** de knoppen werken alleen op de post als "Alleen bedienen op de post" aan staat; de server controleert dat zelf (403).
- **Verplichte post:** niets wordt weggegooid; checkpoints na een niet-bezochte verplichte post krijgen `wacht_op_post` en tellen weer mee
  zodra de post bezocht is.
- **UI en design system:**
  - UI-teksten in eenvoudig Nederlands (B1), tikdoelen ≥ 48 px;
  - design-systembestanden alleen via `node docs/design-system/tools/export-app.mjs`;
  - cacheversie van `public/sw.js` verhogen als shellbestanden veranderen (nu `ht-shell-v59`).
- **Git:** de map `references/` is niet van ons: nooit committen, nooit `git add -A`.

Sluit af na Task 13 met de eindreview en één fixgolf.
- Werk `docs/HANDOVER.md` en de "Stand" in `CLAUDE.md` bij.
- Stuur me een melding (PushNotification) als alles klaar is, of als je moet stoppen.
- Geef me een samenvatting met:
  - alle beslissingen die je namens mij hebt genomen ("Rulings");
  - de gemeten nauwkeurigheid van de pauzeduur (Task 4) en de uitkomst van het wegennet-beslismoment (Task 12);
  - wat er in productie staat en wat nog op mijn go wacht.
