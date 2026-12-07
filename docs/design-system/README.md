# Hike Tracker — Bospad

Het design system voor de redesign van Hike Tracker. **Bospad** is een wandeling door een dennenbos in
lagen: zachte papieren kaarten op een korstmosgroene grond overdag, en een diep nachtbos voor de
patrouille die met de telefoon in de hand in het donker loopt. Gebaseerd op de vier referenties in
`references/` (geïllustreerd bos, papieren kaarten met serif-koppen, warme natuuraccenten, papierknipsel-blad).

> Status: **voorstel, wacht op goedkeuring.** Nog niets toegepast in de app.
>
> Zien in plaats van lezen: open [`showcase.html`](showcase.html) in een browser (werkt offline, met Dag/Nacht-schakelaar).
> Opnieuw bouwen: `node docs/design-system/tools/build.mjs` (voorbeelden) en `node docs/design-system/tools/showcase.mjs`.

## Waar het op rust

1. **Twee lichtstanden, gekozen door de situatie, niet door smaak.**
   - **Dag** (`data-theme="dag"`) — leiding, beheer, geschiedenis, inloggen. Licht korstmos (`grond`),
     papieren kaarten (`vlak`), dennengroene acties (`den`). Kaarttegels zijn licht, dus de UI eromheen ook.
   - **Nacht** (`data-theme="nacht"`) — het patrouillescherm, altijd. Het scherm blijft ~1,5 uur aan
     (Wake Lock): een donkere grond spaart accu op OLED-telefoons, verblindt niet in de schemer en laat
     de grote klok in perkament-inkt (`inkt`) het helderste ding op het scherm zijn.
2. **Het bos is het merk.** De enige illustratie is een bos van dennen in 3–4 lagen, als papierknipsel
   met een zachte schaduw tussen de lagen (`schaduw-knip`). Het groeit boven kaarten uit (inloggen,
   referentie 1) en staat achter de teamnaam op het patrouillescherm. Geen foto's, geen mascottes,
   geen emoji.
3. **Kleur draagt nooit alleen de betekenis.** Teamkleur staat altijd naast een naam of letter
   (R / G / B / Gr); status altijd naast een woord ("Loopt", "± 19 m", "6 min geen checkpoint").
4. **Buiten bruikbaar.** Elk raakvlak ≥ `raak` (48px), de hoofdknop van de patrouille `raak-groot`
   (64px). Tekst haalt 4,5:1 op zijn grond in beide thema's.

## Kleur

Strategie: **ingetogen + één merkkleur**. Groene neutralen dragen het vlak, `den` doet het werk
(acties, actieve tab, focus), `mos` is het lichte accent, `blad` (herfstblad-oranje) is het enige warme
accent en betekent altijd "let hierop, maar geen alarm".

| Rol | Token | Gebruik |
|---|---|---|
| Grond / vlak / verzonken | `grond`, `vlak`, `vlak-diep` | Pagina, kaarten, rails en tabelkoppen |
| Lijnen | `lijn`, `lijn-sterk` | Haarlijnen; veldranden (≥3:1) |
| Tekst | `inkt`, `inkt-zacht` | Hoofdtekst; metadata |
| Merk | `den`, `den-druk`, `op-den` | Primaire knop, actieve staat, focusring |
| Accent | `mos`, `mos-zacht`, `op-mos-zacht` | Serif-ondertitels, chips, voortgang |
| Warm | `blad`, `blad-zacht`, `op-blad-zacht` | Aandacht: geluid nog uit, team nog niet gestart, 1e plaats |
| Status | `goed`, `let-op`, `fout`, `info` + `-zacht` | Nauwkeurigheid (≤10 / ≤25 / >25 m), verbinding, klokstatus, hike-status |
| Teams | `team-rood`, `team-geel`, `team-blauw`, `team-groen`, `team-leiding` | Kaartstippen, sporen, schijven, kwadranten. Gelijk in beide thema's. |

`team-groen` is bewust helderder en geler dan `den`, zodat de groene patrouille op een groene UI apart
blijft. Tekst op `team-geel` is `team-op-licht`; op de andere `team-op-donker`.

## Typografie

Drie stemmen, alle drie open-source (Google Fonts, OFL) en lokaal meegeleverd in `fonts/` (woff2 + licenties +
`fonts.css`); bij het toepassen gaan ze naar `public/fonts/`, zodat de app offline en zonder CDN werkt:

- **Young Serif** (`display`) — koppen, teamnamen, hike-namen. Een stevige, zachte serif zoals de koppen
  in referentie 1 en 2. Alleen gewicht 400; nooit voor lopende tekst of kleiner dan 18px.
- **Atkinson Hyperlegible Next** (`tekst`) — alle UI-tekst. Ontworpen voor maximale leesbaarheid
  (onderscheidbare l/I/1, 0/O): precies wat je wilt op een telefoon buiten, en voor teamcodes.
- **Atkinson Hyperlegible Mono** (`cijfer`) — klokken, tijdstippen, meters, aantallen. Monospace zodat
  een lopende klok niet heen en weer springt.

Schaal: `titel-xl` 40 · `titel-l` 30 · `titel-m` 22 · `titel-s` 18 · `tekst-l` 18 · `tekst` 16 ·
`tekst-s` 14 · `label` 12 (hoofdletters, +0,09em) · `klok` 72 · `cijfer-l` 22 · `cijfer` 15.

## Vorm, ruimte en diepte

- Hoeken: kaarten `radius-l` (22px), illustratiekaarten `radius-xl` (32px), velden en toasts `radius-m`,
  knoppen en chips altijd pil (`radius-rond`, referentie 4).
- Ruimte in stappen van `ruimte-1`…`ruimte-8` (4–64px). Paginamarge telefoon `ruimte-4`, kaart-binnenmarge
  `ruimte-5`, tussen kaarten `ruimte-6`.
- Diepte is papier: `schaduw-kaart` (net los van de grond) en `schaduw-zwevend` (boven de kaart:
  toasts, kaartbediening). Geen gloed, geen glas, geen verlopen behalve de nevel achter de teamnaam.

## Componenten

| Component | Waarvoor |
|---|---|
| Knop | Primair (den), secundair (omlijnd), stil, gevaar, groot (64px), blok |
| Veld | Label boven, hulp/fout onder; `--code` voor teamcodes (monospace, gespatieerd) |
| Schakelaar | "Deel mijn locatie", "Scherm aan houden" |
| Segment | Patrouille/Leiding; Kaart/Teams/Meldingen met teller |
| Chip | Labels en statussen (Concept/Actief/Afgerond, Loopt/Pauze/Gefinisht/Niet gestart) |
| Kaart | Papieren kaart met icoon + serif-titel + actie rechts (referentie 2) |
| Teamkaart | Schijf met letter, naam, nauwkeurigheid, klok, voortgangsbalk, acties. Vervangt de oude gekleurde linkerrand. |
| Statuslijst | Patrouillestatus met icoon, label, waarde in kleur + woord |
| Klok | Gemeten tijd op het patrouillescherm |
| Melding / Banner | Toast boven de kaart (met teamschijf), banners in de pagina |
| Checkpoint | Kaartmarker met kwadrant per team + nummer |
| Checkpointraster | Resultaat per team in de geschiedenis |
| Klassement | Tabel met plaats, team, tijden in monospace |
| Hikekaart | Item in de geschiedenislijst met eigen bosje |
| Pil | Kleine knop bovenaan (≥ 48px) die een uitgestelde vraag weer opent, zoals "Wie ben jij?" met persoon-icoon |
| Bos, Logo | Identiteit |

## Kaart (Leaflet)

- OSM-tegels krijgen een lichte demping (`filter: saturate(.75) sepia(.08)`) zodat route (`den`, 4px) en
  teamkleuren eruit springen; de luchtfoto blijft ongemoeid.
- Teamstip = cirkel in teamkleur met witte rand + label-pil met naam; spoor in teamkleur, 60% dekking.
- Leiding = grijze stip (`team-leiding`) met naam.
- Checkpoint = 44px marker met vier kwadranten (rood rechtsboven, dan met de klok mee) + nummer-pil.
  Bij teamfilter: dezelfde marker, maar alleen dat kwadrant als volle cirkel.
- Kaartbediening (zoom, laagkeuze, legenda) als `vlak`-pillen met `schaduw-zwevend`.

## Iconen

Eén eigen lijnset, 24px raster, lijn 1,9px, ronde uiteinden, kleur via `currentColor` (inline SVG,
geen icon-font, geen extra dependency): kaart, teams, bel, geluid, geluid-uit, locatie, klok, signaal,
wachtrij, richt (nauwkeurigheid), sluit, vink, pauze, play, vlag, instellingen, archief, export, den
(logo/menu), waarschuwing, scherm, terug, persoon, post (tent met vlaggetje: een post op de kaart).

## Beweging

Rustig en functioneel: toasts schuiven 12px naar binnen (280ms, ease-out), knoppen zakken 1px bij
indrukken, schakelaars glijden 180ms. Geen pulserende knoppen meer; "geluid nog niet aan" wordt een
`blad`-gekleurde knop. Alles uit bij `prefers-reduced-motion`.

## Toon

Kort, Nederlands, tegen de lezer: "Laat dit scherm open staan", "Tik op de knop zodat het scherm aan
blijft". Statussen zijn één woord. Getallen met eenheid en spatie: "± 6 m", "3 s geleden".
Voorbeeldnamen in dit systeem (De Vossen, De Uilen, Winterhike Abcoude) zijn verzonnen.

## Wat er per scherm verandert

- **Inloggen** — logo, bos dat boven de kaart uitgroeit, segment Patrouille/Leiding, grote codeveld.
- **Patrouille** — altijd Nacht. Bos + teamnaam als kop, grote monospace klok, statuslijst met iconen,
  64px hoofdknop. Nog steeds geen kaart of voortgang.
- **Leiding** — Dag. Kopbalk met hike-naam + geluid-knop (blad als nog uit), segment met teller,
  teamkaarten met voortgangsbalk, toasts met teamschijf, kaart met nieuwe markers en zwevende
  "Deel mijn locatie".
- **Beheer** — dezelfde kaarten en velden; stappen (Hike → Route → Checkpoints → Teams → Activeren) als
  genummerde kaarten; QR-codes op wit binnen een kaart.
- **Geschiedenis** — hikekaarten met bosje; detail met kaart, klassement en checkpointraster.
