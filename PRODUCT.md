# Product

<!-- impeccable:product-schema 1 -->

> Afgeleid uit `docs/superpowers/specs/2026-12-02-hike-tracker-design.md` (goedgekeurd 2026-12-02) en de
> code; nog niet apart met de gebruiker doorgenomen. Punten gemarkeerd met *(afgeleid)* zijn aannames.

## Platform

web (PWA, mobiel-eerst; leiding ook op laptop)

## Users

- **Patrouilles** (scouts, jeugdleden) tijdens een hike van ~1,5 uur, buiten, vaak bij schemer of in het
  donker *(afgeleid: december-hikes)*. Hun telefoon is alleen een zender: inloggen met teamcode, scherm
  aan laten, zien dat tracking werkt en hoe lang ze onderweg zijn.
- **Leiding** (vrijwilligers van de scoutingvereniging) op telefoon of laptop, buiten langs de route of in
  het clubhuis. Volgen live waar patrouilles zijn, welke kruispunten gehaald zijn, krijgen meldingen,
  corrigeren tijden en checkpoints.
- **Beheer** (dezelfde leiding, vooraf en achteraf): hikes aanmaken, GPX uploaden, checkpoints
  controleren, teams + QR-codes, archief terugkijken en exporteren.

## Product Purpose

Een zelf-gehoste webapp voor scoutinghikes: leiding volgt patrouilles live op een kaart, kruispunt-
checkpoints worden per patrouille automatisch afgestreept, patrouilletijden worden gemeten en hikes
gearchiveerd. Succes = geen patrouille "verdwijnt" stilletjes, checkpoints kloppen met de echte
kruispunten, en de uitslag is eerlijk en uitlegbaar.

## Positioning

Gemaakt voor de routetechnieken van deze vereniging: kruispunten zijn exacte OSM-knopen waar de route
doorheen gaat (opritten/privéterrein tellen niet), met een overslaanregel (3 opeenvolgende gehaald)
en gemeten tijd per patrouille. Patrouilles zien bewust níets van kaart of voortgang.

## Operating Context

- Patrouillescherm moet ~1,5 uur aan blijven (Wake Lock); accu en leesbaarheid buiten tellen.
- Leiding schakelt op de telefoon tussen Kaart | Teams | Meldingen; op laptop kaart + zijpaneel.
- Max. 4 patrouilles per hike in vaste kleuren: rood, geel, blauw, groen. Leiding = grijs.
- Hike-levenscyclus: concept → actief → afgerond; max. één actieve hike.
- Gehost op een pc thuis (Docker + Tailscale Funnel); geen CDN, moet offline-vriendelijk blijven.

## Capabilities and Constraints

- Vanilla JS + Leaflet, geen build-stap. Dependencies alleen: express, socket.io, leaflet,
  fast-xml-parser, qrcode. Node ≥ 24.
- Alle UI-teksten in het Nederlands.
- Kaarttegels: OpenStreetMap + PDOK-luchtfoto.

## Brand Commitments

- Naam: **Hike Tracker**. Geen logo aanwezig vóór de redesign.
- Visuele referenties door de gebruiker aangeleverd in `references/` (1–4): bosgroen, geïllustreerde
  natuur in lagen, warme papieren kaarten, serif-koppen, zachte afgeronde vormen. Bindend voor de
  redesign.
- Teamkleuren rood/geel/blauw/groen zijn functioneel en blijven.

## Evidence on Hand

- Demoroute Abcoude met scenario's S1–S9 (testdata, geen echte hike).
- Geen echte foto's, logo of teamnamen; voorbeeldnamen in ontwerpen zijn fictief.

## Product Principles

1. De patrouille ziet alleen wat nodig is om te blijven zenden — nooit kaart of voortgang.
2. Leiding moet een probleem in één oogopslag zien (kleur + tekst, nooit alleen kleur).
3. Buiten bruikbaar: grote raakvlakken, hoog contrast, werkt met koude vingers en in het donker.
4. Eerlijk en uitlegbaar: elke tijd en elk checkpoint is terug te voeren op meting of correctie.

## Accessibility & Inclusion

- Raakvlakken ≥ 48 px (patrouille-hoofdknop 64 px); tekstcontrast ≥ 4,5:1.
- Teamkleur nooit als enige drager van betekenis (altijd naam/label erbij).
- `prefers-reduced-motion` respecteren.
