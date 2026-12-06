# Onderzoek: parallelle-wegencheck (ronde 4, taak 7, eis H7)

Datum: 2026-12-06. Basis: commit `a583eda` + de wijzigingen van deze taak (prototype `scripts/onderzoek/parallelCheck.js`,
varianten `parallelCheck` en `parallelCheck+gang` in `scripts/simulatie/varianten.js`). Ruwe uitvoer staat in de scratchpad onder `t7/`
(niet in git): `vol.json`, `vol.md`, `pad37.md`, `meting.json`.

## Kort
- **Wat getoetst:** de ruimere straal en routematch van "aan" (gpsAdaptief) gelden per locatie alleen als er **geen andere loopbare weg
  dichter bij** ligt dan de route. Met de **gang-regel** tellen stoep, fietspad of rijbaan naast de route (≤ 12 m, < 20°) niet als andere weg.
- **Vals afstrepen (O7.1):** in de simulatiebank wordt het **niet minder**. Het was al heel laag (0,2 per 100 bij `uit`), en de check
  verandert daar niets aan (Δ precies 0). Opvallend: `aan` zónder check strepte hier zelfs iets minder vals af (−0,18 per 100).
  De eigenlijke vraag was **niet te toetsen**: op pad 3 en 7 heeft de bank vrijwel geen checkpoints die echt niet gepasseerd worden
  (35 en 0). Het antwoord is dus "niet meetbaar", niet "werkt niet".
- **Gemist:** de check kost een deel van de winst van `aan`. `uit` 4,5 % → `aan` 3,9 % → `parallelCheck` 4,0 % → `parallelCheck+gang` 4,0 %.
  Dat is −11 % en −13 % relatief; de meetlat vraagt −25 %.
- **Gang-regel (O7.2):** werkt zoals bedoeld. Bij hoogbouw (Rotterdam) houdt hij het grootste deel van de winst vast die de check zonder
  gang weggooit (gemist 20,9 → 19,5 % zonder gang, → 17,9 % met gang; `aan` 16,7 %).
- **Kosten (O7.3):** klein. Rekentijd 10–17 µs per locatie (p50), ≤ 22 µs (p95); geheugen 0,4–2,1 MB per gebied van ± 1,8 × 1,8 km;
  opbouwen 3–32 ms. Zonder wegennet valt de check terug op het huidige gedrag.
- **Meetlat:** geen van beide varianten is "beter" (criterium 1 haalt het niet). **Advies: niet bouwen als losse live regel.** De gang-regel
  wel bewaren voor taak 8 (HMM, `hmm+gang`).

## Opzet
- Variant `parallelCheck` = `aan`, maar per fix: ligt een loopbaar wegstuk dichter bij de fix dan de route, dan **geen verruiming** voor die
  fix (extra straal 0, routematch-tolerantie als `uit`). Fixes met nauwkeurigheid ≤ 10 m krijgen bij `aan` toch geen verruiming en worden niet
  gecontroleerd.
- Loopbaar = `isWalkable` uit `server/services/walkGraph.js` (zelfde filter als het wegennet van de app). Wegennet = de wegen uit de fixture
  van het gebied (zelfde gegevens als `osm.db`). Wegstukken met beide uiteinden ≤ 3 m van de route zijn de route zelf.
- `parallelCheck+gang`: daarnaast tellen wegstukken die met een routestuk in de buurt dezelfde gang vormen niet mee.
- Alle keuzes vóór de volle meting vastgelegd in `docs/DECISIONS.md`. Meting en grondwaarheid niet veranderd; elke variant krijgt dezelfde fixes.
- Commando: `node scripts/simulatie/run.js --seeds 20 --varianten uit,aan,parallelCheck,parallelCheck+gang --json t7/vol.json --md t7/vol.md`
  (7 gebieden × 5 klassen × 8 paden × 20 seeds; 5400 tellende runs per variant; 2214 s op 6 werkers).
  Pad 3 en 7 apart: `node t7/pad37.mjs t7/vol.json t7/pad37.md` (gebruikt `tabel()` uit `run.js`).

## O7.1 Wordt vals afstrepen minder?

**Antwoord: nee, niet meetbaar.** In de bank is er bijna geen vals afstrepen om weg te nemen, en wat er is, komt niet van de verruiming.

### Totaal

| variant | gemist % (95 %-int.) | Δ gemist t.o.v. `uit` (pp) | relatief | vals per 100 (95 %-int.) | Δ vals (per 100) | alleen-referentie |
|---|---|---|---|---|---|---|
| uit | 4,5 (4,1–5,0) | – | – | 0,2 (0,0–0,4) | – | 0 |
| aan | 3,9 (3,5–4,3) | −0,64 (−0,71 tot −0,57) | −14 % | 0,0 (0,0–0,1) | −0,18 (−0,35 tot −0,00) | 200 |
| parallelCheck | 4,0 (3,6–4,4) | −0,52 (−0,58 tot −0,45) | −11 % | 0,2 (0,0–0,4) | 0,00 | 61 |
| parallelCheck+gang | 4,0 (3,5–4,4) | −0,57 (−0,63 tot −0,50) | −13 % | 0,2 (0,0–0,4) | 0,00 | 78 |

Klokstart ± 30 s: alle varianten 100 %. "Van de route" terecht/vals: `uit` 1322/320, de andere drie 1278/297 (de check raakt de
melding niet; het verschil komt van `aan`).

### Per omgeving (gemist %, Δ t.o.v. `uit` in pp)

| omgeving | uit | aan | parallelCheck | parallelCheck+gang | vals (alle varianten) |
|---|---|---|---|---|---|
| abcoude | 0,2 | 0,2 (−0,01) | 0,2 (0,00) | 0,2 (0,00) | 0 |
| veluwe | 2,9 | 2,0 (−0,87) | 2,3 (−0,62) | 2,2 (−0,69) | 0 |
| ginkel | 3,2 | 2,8 (−0,40) | 2,8 (−0,35) | 2,8 (−0,35) | 0 |
| krimpenerwaard | 1,0 | 1,0 (0,00) | 1,0 (0,00) | 1,0 (0,00) | 0 |
| zuid-limburg | 3,9 | 1,6 (−2,32) | 1,8 (−2,04) | 1,8 (−2,04) | 0 |
| rotterdam | 14,9 | 14,5 (−0,40) | 14,7 (−0,14) | 14,5 (−0,38) | `uit`/check 1,9; `aan` 0,4 |
| drouwenerzand | 3,9 | 3,1 (−0,80) | 3,1 (−0,77) | 3,1 (−0,77) | 0 |

Alle vals afstrepen in de bank zit in Rotterdam (ruistype dorp, vooral T3). Daar strepen `uit` en beide checks **precies even vaak** vals af;
`aan` minder. Dat past bij: de check zet de verruiming uit, en dan gedraagt de fix zich als `uit`.

### Nadruk: pad 3 (echte parallelle weg 15–60 m naast de route)

| omgeving | uit | aan | parallelCheck | parallelCheck+gang |
|---|---|---|---|---|
| veluwe | 4,8 | 4,0 | 4,2 | 4,1 |
| ginkel | 4,3 | 3,7 | 3,8 | 3,8 |
| rotterdam | 13,8 | 13,3 | 13,6 | 13,2 |
| drouwenerzand | 1,0 | 0,4 | 0,4 | 0,4 |
| abcoude, krimpenerwaard | 0 | 0 | 0 | 0 |
| **alle** | **4,2** | **3,8** | **3,9** | **3,8** |

Vals afstrepen op pad 3: **0 bij alle varianten**. Er zijn op pad 3 nauwelijks checkpoints die echt niet gepasseerd zijn (alleen in de
Krimpenerwaard telt de bank er een paar: 0, bovengrens ≤ 8,6 per 100). Zuid-Limburg heeft geen pad 3. De bank kan dus voor dit pad
**niet laten zien** of de check vals afstrepen tegenhoudt: de parallelle weg loopt in de bank meestal langs checkpoints die de patrouille daarna
toch passeert.

Per ruistype op pad 3 (gemist %): bos 2,8 / 1,2 / 1,4 / 1,3; **hoogbouw 18,5 / 11,5 / 17,0 / 13,8**; dorp 4,2 / 4,6 / 4,3 / 4,3
(volgorde uit / aan / parallelCheck / +gang).

### Nadruk: pad 7 (rijbaan in plaats van stoep, of andersom)

| omgeving | uit | aan | parallelCheck | parallelCheck+gang |
|---|---|---|---|---|
| veluwe | 2,7 | 2,0 | 2,1 | 2,1 |
| ginkel | 0,4 | 0 | 0,0 | 0,0 |
| zuid-limburg | 4,3 | 1,6 | 1,8 | 1,8 |
| rotterdam | 14,4 | 14,2 | 14,2 | 14,0 |
| drouwenerzand | 1,5 | 0,4 | 0,4 | 0,4 |
| abcoude, krimpenerwaard | ≤ 0,1 | ≤ 0,1 | ≤ 0,1 | ≤ 0,1 |
| **alle** | **3,5** | **2,8** | **2,8** | **2,8** |

Vals op pad 7: geen niet-gepasseerde checkpoints in de bank (kolom leeg). Per ruistype (gemist %): **hoogbouw 19,3 / 15,5 / 17,8 / 16,3**;
holle weg 7,2 / 2,8 / 3,1 / 3,1; bos 2,6 / 0,5 / 0,6 / 0,6.

### Per ruistype (alle paden, gemist %)

| ruistype | uit | aan | parallelCheck | parallelCheck+gang |
|---|---|---|---|---|
| dorp | 4,4 | 4,5 | 4,4 | 4,4 |
| open | 3,4 | 3,4 | 3,4 | 3,4 |
| bos | 4,4 | 2,5 | 2,8 | 2,7 |
| holle weg | 6,7 | 2,7 | 3,2 | 3,2 |
| hoogbouw | 20,9 | 16,7 | 19,5 | 17,9 |

In het dorp nam `aan` iets toe in gemist (+0,14 pp); de check zet dat terug op het niveau van `uit` (+0,04). Dat is het enige punt waar de
check zichtbaar "helpt", en het gaat om gemist, niet om vals.

## O7.2 Stoep, fietspad of rijbaan naast de route

**Antwoord:** de gang-regel (hoekverschil < 20°, naast elkaar, kleinste afstand ≤ 12 m) doet wat hij moet doen.
- Unit-tests (`test/parallelCheck.test.js`): stoep + rijbaan op 6 m → dezelfde gang; fietspad aan de andere kant licht schuin → dezelfde gang;
  weg op 30 m → andere weg; kruisende weg en een aftakking onder ± 39° → geen gang; grens 11,9 m wel, 12,5 m niet; evenwijdig maar ervóór
  of erachter → geen gang.
- Aantal wegstukken in een gang (`meting.json`): Rotterdam 198 van 7746 (2,6 %), Abcoude 93 van 5351 (1,7 %), Veluwe 39 van 1030 (3,8 %),
  Drouwenerzand 38 van 1596 (2,4 %), Ginkel 15 van 3165 (0,5 %), Krimpenerwaard 4 van 1092 (0,4 %), Zuid-Limburg 2 van 3087 (0,1 %). Voor fixes tot 40 m naast de route zakt het aandeel "andere weg dichterbij" door de gang-regel van 62,6 naar 47,2 %
  (Rotterdam) en van 49,9 naar 40,1 % (Abcoude).
- Effect in de bank: zonder gang verliest de check in hoogbouw 70 % van de winst van `aan` (−1,38 pp i.p.v. −4,22); met gang 30 %
  (−2,97 pp). Op pad 7 bij hoogbouw: `aan` −3,75, zonder gang −1,50, met gang −3,00 pp.
- Ook met gang blijft er een groot aandeel "andere weg dichterbij" over in de stad (47 %): zijstraten bij een kruispunt liggen per definitie
  dicht bij het checkpoint. Juist daar wil je de verruiming. Dat verklaart het grootste deel van het verlies.

## O7.3 Kosten live, en zonder wegennet

Gemeten met `node --expose-gc scripts/onderzoek/parallelCheck-meting.js` (20 000 fixes tot 40 m naast de route per gebied; uitvoer `t7/meting.json`).
Een fixture-vak is ± 1,8 × 1,8 km, iets groter dan 1,5 × 1,5 km; de cijfers zijn dus aan de veilige kant.

| gebied | wegen | wegstukken | opbouwen (ms) | geheugen (MB) | p50 (µs) | p95 (µs) | p50 / p95 met gang (µs) |
|---|---|---|---|---|---|---|---|
| abcoude | 1264 | 5351 | 27,9 | 1,53 | 11,5 | 15,6 | 9,8 / 12,4 |
| veluwe | 126 | 1030 | 3,4 | 0,36 | 10,7 | 14,2 | 9,4 / 12,5 |
| ginkel | 229 | 3165 | 7,2 | 0,97 | 13,2 | 17,9 | 11,9 / 16,0 |
| krimpenerwaard | 234 | 1092 | 6,1 | 0,43 | 11,1 | 14,0 | 9,8 / 13,0 |
| zuid-limburg | 224 | 3087 | 12,2 | 0,95 | 13,8 | 18,9 | 12,1 / 16,9 |
| rotterdam | 2363 | 7746 | 32,3 | 2,08 | 13,8 | 21,3 | 11,9 / 19,0 |
| drouwenerzand | 220 | 1596 | 17,0 | 0,58 | 17,3 | 21,9 | 15,9 / 20,8 |

- Geheugen = heap na 10 extra exemplaren gedeeld door 10 (iets te hoog: de eerste telt mee). Rasterindex met vakken van 50 m.
  Het wegennet zelf zit in de app al in het geheugen (`walkGraph`, `hike_graph`), zonder de wegtypes (`tags`). Bouwen vraagt dus de
  wegtypes erbij (of `isWalkable` vooraf toepassen, wat `buildWalkGraph` al doet).
- Rekentijd ≤ 22 µs per fix, ruim onder de 5 ms van de meetlat. In de bank is de mediane tijd per fix voor het hele verwerken gelijk aan `uit`
  (0,24–0,25 ms).
- **Zonder wegennet** (nog niet opgehaald, mislukt, of geen wegen in het gebied): `magVerruimen` geeft `true`, dus het **huidige gedrag**
  (verruiming zoals de instelling zegt). Getest in `test/parallelCheck.test.js`. Gevolg: zolang het wegennet ontbreekt, is er geen
  bescherming, maar ook niets slechter dan nu.

## Meetlat (M10)

| variant | 1. gemist ≥ 25 % lager | 2. vals niet hoger | 3. T1/T2 ≤ 0,5 pp slechter | 4. ≤ 5 ms per fix | beter? |
|---|---|---|---|---|---|
| aan (vergelijking) | ✗ −14 % | ✓ −0,18 (−0,35 tot −0,00) | ✓ T1 −0,15, T2 −0,53 pp (beter) | ✓ 0,25 ms | nee |
| parallelCheck | ✗ −11 % | ✓ 0,00 | ✓ T1 −0,04, T2 −0,27 pp (beter); vals 0 | ✓ ≤ 22 µs extra | **nee** |
| parallelCheck+gang | ✗ −13 % | ✓ 0,00 | ✓ T1 −0,06, T2 −0,34 pp (beter); vals 0 | ✓ ≤ 21 µs extra | **nee** |

Criterium 1 kon de check niet halen: hij kan alleen de ruimere straal van `aan` weer wegnemen, en `aan` haalt zelf maar −14 %. De echte
vraag (minder vals afstrepen) kon de bank niet toetsen.

Ten opzichte van `aan`: beide checks missen iets vaker (+0,12 en +0,07 pp) en strepen iets vaker vals af (+0,18 per 100, alleen Rotterdam T3).

## Beperkingen
- De bank heeft weinig checkpoints die echt niet gepasseerd worden, zeker op pad 3 en 7. Vals afstrepen is daardoor bijna niet te meten
  (bovengrenzen tot 8,6 per 100 op pad 3). Een betere toets vraagt een pad dat langs een checkpoint op een parallelle weg loopt **zonder** het
  later te passeren.
- Zuid-Limburg pad 3 en Ginkel pad 8 bestaan niet; pad 7 is deels synthetisch (Ginkel, Krimpenerwaard). Rotterdam heeft maar 11 % hoogbouw
  langs de route. Ruisbronnen zijn deels aanname.
- Fixture-wegen zijn hetzelfde als `osm.db`, maar een echt wegennet kan wegen missen (paadjes) of te veel hebben (privé); dat test de bank niet.
- Echte hikes niet gebruikt: zonder grondwaarheid zegt een replay niets over vals afstrepen, en de 2 echte hikes hadden `gpsAdaptief` uit.
- **Route en wegennet vallen in de bank samen.** Elke bankroute is uit de OSM-graaf zelf gebouwd (`zoekRondroute`, `maak-fixtures.js`), dus
  routepunten liggen precies op OSM-knopen en de regel "route zelf ≤ 3 m" werkt daar perfect. Een echte GPX uit een ander programma kan
  meer dan 3 m naast de OSM-weg liggen; dan telt de eigen weg als "andere weg" (zonder gang-regel) en valt de ruimere straal weg. De bank is
  hier dus optimistisch voor de check.
- Literatuur niet nagekeken.

## Advies en bouwschatting
- **Niet bouwen** als losse regel bovenop `aan`: het lost een probleem op (vals afstrepen naast een parallelle weg) dat de bank niet laat zien,
  en het kost een deel van de winst van `aan`.
- **Gang-regel bewaren** (`zelfdeGang` in `scripts/onderzoek/parallelCheck.js`) voor taak 8: bij HMM-matching (`hmm+gang`) kan hij voorkomen
  dat het spoor tussen stoep en rijbaan heen en weer springt.
- Als het later toch nodig blijkt (bv. een echte hike met vals afstrepen naast een parallelle weg): bouwen kost **± 1 dag** — de check als
  pure functie in `server/logic/`, index per hike naast `walkGraph` (wegtypes meebewaren of vooraf filteren), aanroep op twee regels in
  `tracking.js`, tests. Dan alleen gebruiken met de gang-regel, en de route eerst naar het OSM-wegennet snappen (echte GPX-routes liggen soms
  meer dan 3 m naast de OSM-weg); dat snappen kost ± 0,5 dag extra, samen dus ± 1,5 dag.
