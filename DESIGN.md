# Design — Hike Tracker "Bospad"

Status: **toegepast (2026-12-03)** op alle pagina's in `public/` (inloggen, patrouille, leiding + kaart, beheer, geschiedenis, hike-detail). `public/css/bospad.css`, `public/fonts/`, `icons.js` en `bos.js` worden gegenereerd met `node docs/design-system/tools/export-app.mjs`.

- Merkboek, regels en schermkeuzes: [`docs/design-system/README.md`](docs/design-system/README.md)
- Tokens (bron van waarheid): [`docs/design-system/tokens.json`](docs/design-system/tokens.json)
- Componentstijlen (worden de basis van `public/css/`): [`docs/design-system/components/bundle.css`](docs/design-system/components/bundle.css)
- **Showcase (alles visueel op één pagina, Dag/Nacht):** [`docs/design-system/showcase.html`](docs/design-system/showcase.html)
- Voorbeelden per component en scherm: `docs/design-system/components/<Naam>/preview.html`
- Lettertypen (offline, OFL): `docs/design-system/fonts/`
- Bekijkbaar (privé artifact): https://claude.ai/artifact/4krhD8bRPsF8EpV14G8Nys
- Gebaseerd op `references/1.jpeg`–`4.jpeg`.

## In één alinea

Dennenbos in lagen als papierknipsel. **Dag** (leiding, beheer, geschiedenis, inloggen): korstmosgroene
grond `#e8ebdc`, papieren kaarten `#f7f7ef`, dennengroene acties `#2c5a42`, warm herfstblad-accent
`#b8661a` alleen voor "let hierop". **Nacht** (patrouillescherm, altijd): diep nachtbos `#0d1812`, kaarten
`#16241b`, perkament-inkt `#eeeada`, mos-groene actie `#8fbf6a` — spaart accu op OLED tijdens 1,5 uur
scherm-aan en verblindt niet in de schemer. Koppen in **Young Serif**, UI-tekst in **Atkinson Hyperlegible
Next**, klokken en getallen in **Atkinson Hyperlegible Mono**. Pil-knoppen ≥ 48px (patrouille 64px),
kaarthoeken 22px, papierschaduwen. Teamkleuren rood/geel/blauw/groen blijven, altijd met naam of letter.

## Hoofdtokens

| Token | Dag | Nacht |
|---|---|---|
| grond | #e8ebdc | #0d1812 |
| vlak | #f7f7ef | #16241b |
| inkt / inkt-zacht | #1b2a20 / #526050 | #eeeada / #a7b39f |
| den (primair) | #2c5a42 | #8fbf6a |
| mos (accent) | #4a7432 | #a9cf85 |
| blad (warm) | #b8661a | #eaa24c |
| goed / let-op / fout / info | #22693a / #995300 / #a5302a / #2c6180 | #7fcf8d / #f3b65c / #f28b7f / #90c4e0 |
| team rood/geel/blauw/groen | #d7392b / #f1bd22 / #2b66d1 / #3aa655 | idem |

Ruimte 4·8·12·16·20·28·40·64 px · radius 8 / 14 / 22 / 32 / pil · raakvlak 48 / 64 px.
