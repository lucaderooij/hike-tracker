# Hike Tracker — instructies voor Claude

Zelf-gehoste webapp voor scoutinghikes: leiding volgt patrouilles live op een kaart, kruispunt-checkpoints
worden per patrouille afgestreept, patrouilletijden worden gemeten en hikes gearchiveerd.

**Stand:** bouwplan (Task 1–25), Bospad-design, uitbreidingen na de eerste hike (E1–E17), ronde 2 (F1–F23) en ronde 3
(G1–G13) zijn af en uitgerold. Na ronde 3 zijn nog QR-fixes, het anonieme GPS-overzicht en kleinere beheerwijzigingen uitgerold.
**Ronde 4 (GPS-nauwkeurigheid, H1–H12) is af en uitgerold op 2026-12-07** (ronde 5 Task 1: productie draait commit `a7b088e`,
`ht-shell-v53`). Adaptief afstrepen (`gpsAdaptief`) is alleen actief en zichtbaar met `HT_GPS_ADAPTIEF=1` (nooit in productie).
**Ronde 5 (QR, risicocheckpoints, voorstellen na de hike, wegennet; I1–I16, P1–P16) is af en uitgerold op 2026-12-07** (Task 9:
productie draait commit `7a7a1d2`, `ht-shell-v59`, kaart met `vlak`). Beslismoment wegennet (Task 10): geen regel geslaagd → Task 11 vervallen.
**Ronde 6** (posten met automatisch pauzeren, instelbare drempel, wegennet vervolg; J1–J17, Q1–Q11) is **gebouwd en gereviewd op 2026-12-08,
nog niet uitgerold** (productie draait nog `7a7a1d2`, `ht-shell-v59`; lokaal `ht-shell-v70`). Wegennet (Task 12): regel (II) geslaagd → "W3 als steun
voor m1" is een voorstel voor de volgende ronde, ter goedkeuring; niets gebouwd. Wat op de gebruiker wacht: `docs/HANDOVER.md`.
**2026-12-17:** domein `hike.l9j.nl` (Cloudflare Tunnel) live, Funnel en localhost-poort opgeruimd; `PUBLIC_URL` voor QR-codes en PWA
(installeerbaar, `ht-shell-v71`) gebouwd op `main`, nog niet in het image (uitrol samen met ronde 6).

## Bronnen van waarheid
- Ontwerp: `docs/superpowers/specs/2026-12-02-hike-tracker-design.md`
- **Huidig plan** (gebouwd 2026-12-08, uitrol wacht op go): `docs/superpowers/plans/2026-12-07-ronde-6-posten-drempel-wegennet.md`
  (Task 1–13; eisen J1–J17; keuzes Q1–Q11; risico's B1–B6); startprompt `docs/superpowers/plans/2026-12-07-startprompt-ronde-6.md`
- **Laatste plan** (af en uitgerold 2026-12-07): `docs/superpowers/plans/2026-12-07-ronde-5-qr-risico-voorstellen-wegennet.md`
  (Task 1–12; eisen I1–I16; keuzes P1–P16; meetlat met zes criteria); rapporten `docs/onderzoek/2026-12-07-voorstellen-controle.md`
  en `docs/onderzoek/2026-12-07-wegennet-beslismoment.md`
- Vorig plan (af; Taak 13 uitrol = ronde 5 Task 1, uitgevoerd): `docs/superpowers/plans/2026-12-06-ronde-4-gps-nauwkeurigheid.md` (taken 1–13;
  eisen H1–H12; keuzes M1–M10); eindrapport `docs/onderzoek/2026-12-07-eindrapport-nauwkeurigheid.md` (keuzes N1–N10)
- Laatste afgeronde plan: `docs/superpowers/plans/2026-12-05-verbeteringen-ronde-3.md` (taken 1–13; eisen G1–G13; keuzes L1–L9)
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
- **Docker mag wel voor opzetten**: images bouwen, `docker compose up -d`, status/logs bekijken. De productiestack is **alleen**
  bereikbaar via `https://hike.l9j.nl` (Cloudflare Tunnel van `patrouille-cloudflared` over Docker-netwerk `patrouille-app_default`;
  geen host-poort, Tailscale Funnel is uit sinds 2026-12-17). Tunnel, DNS en Cloudflare-regels niet wijzigen zonder bevestiging;
  de tunnel bedient ook rsw.l9j.nl en run.l9j.nl. Zie `docs/DEPLOY.md` §5.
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
