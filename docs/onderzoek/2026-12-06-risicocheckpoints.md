# Onderzoek: risicocheckpoints (ronde 4, taak 6, eis H6)

Datum: 2026-12-06. Basis: commit `cc668df` + de wijzigingen van deze taak (prototype `scripts/onderzoek/risicoscore.js`,
variant `risico` in `scripts/simulatie/varianten.js`). Ruwe uitvoer staat in de scratchpad onder `t6/` (niet in git).

## Kort
- **Bron:** het goedkoopst is de lokale kaartdata uit te breiden met **bos en heide** (gemeten: osm.db + 35 tot 60 %). Gebouwen erbij maakt de
  database 5 tot 6 keer zo groot; dat is het niet waard. Onze eigen nauwkeurigheidskaart is de beste bron op termijn, maar dekt nu alleen 9 vakken.
- **Score:** een eenvoudige score (bos binnen 25 m, hoogbouw binnen 50 m, eigen kaart) is te maken. In de simulatiebank is de fout bij
  hoog-risico-checkpoints **6,2 m groter** (95 %-interval 6,0–6,4 m). Dat volgt grotendeels uit de bouw van de bank zelf (zie beperkingen).
  Op de 2 echte hikes kunnen we de score **niet toetsen**: alle 171 checkpoints vallen in dezelfde klasse.
- **Ruimere straal bij risico (+ 10 m):** gemist daalt van 4,5 % naar 3,6 % (−20 % relatief), vals blijft gelijk, goede telefoons gaan erop vooruit.
  **Haalt de meetlat niet** (nodig: −25 %). Bij de hoog-risico-checkpoints zelf daalt gemist wel sterk: 6,5 % → 2,0 %.
- **Advies:** risico alleen **tonen in beheer** en **meegeven aan het achteraf-script (taak 9)**. Nu geen ruimere straal in de app.

## O6.1 Bronnen voor de GPS-omgeving per checkpoint

### Gemeten: lokale import uitbreiden
Commando: `node patch.mjs` (kopie van `server/` met een ruimere `wayKind`/`relSelected`), daarna `node meet.mjs <variant> <provincie> <pbf-map>`
(scratchpad `t6/imp/`, uitvoer `t6/imp/meet.log`). Zelfde `importPbf` als de app; alleen de selectie is ruimer.
- **basis** = huidige import (wegen en privéterrein);
- **+ bos/heide** = ook `landuse=forest`, `natural=wood|heath|scrub`, `landuse=heath` (wegen en multipolygonen);
- **+ gebouwen** = daarbovenop alle `building=*`.

| provincie | variant | grootte database | duur import | extra wegen/vlakken | knopen |
|---|---|---|---|---|---|
| Utrecht (95 MB pbf) | basis | 53,3 MB | 9,4 s | – | 0,87 mln |
| Utrecht | + bos/heide | 72,2 MB (+ 35 %) | 11,2 s (+ 19 %) | 39 638 | 1,62 mln |
| Utrecht | + gebouwen | 326,5 MB (× 6,1) | 32,3 s (× 3,4) | + 830 115 gebouwen | 6,13 mln |
| Drenthe (61 MB pbf) | basis | 39,2 MB | 6,4 s | – | 0,83 mln |
| Drenthe | + bos/heide | 62,6 MB (+ 60 %) | 10,1 s (+ 58 %) | 48 230 | 1,69 mln |
| Drenthe | + gebouwen | 191,2 MB (× 4,9) | 18,3 s (× 2,9) | + 415 315 gebouwen | 4,31 mln |

Doorgerekend naar heel Nederland (huidige `osm.db` 806 MB; geschat met de verhoudingen hierboven, niet gemeten):
**+ bos/heide ≈ 1,1–1,3 GB**, **+ gebouwen ≈ 3,9–4,9 GB**. De importduur groeit met ± 20–60 % (bos/heide) of × 3 (gebouwen).
`osm.db` in productie en de kopie in de scratchpad zijn niet aangeraakt.

### Vergelijking van de bronnen

| bron | dekking | grootte | bijwerken | privacy (wie ziet het hikegebied) | parsen zonder nieuwe dependency |
|---|---|---|---|---|---|
| OSM via Overpass bij het maken van de route | heel NL; bos/heide goed, gebouwhoogte zelden getagd | per route klein (± 1 MB, schatting, niet gemeten) | altijd actueel | **Overpass-server ziet het gebied** van elke route | ja (JSON, zoals nu) |
| Lokale import uitbreiden (osm.db) | heel NL; bos/heide goed; hoogte alleen bij gebouwen met `height`/`building:levels` | gemeten: + 35–60 % (bos/heide), × 5–6 (gebouwen) | bij "Kaartdata bijwerken" in Beheer (handmatig, `docs/DEPLOY.md`) | niemand: alles lokaal | ja (eigen PBF-lezer) |
| Copernicus Tree Cover Density | Europa, raster 10 m (de opdracht noemt 20 m; de huidige reeks is 10 m), jaren 2018–2021, nu jaarlijks | **niet nagekeken** (geen download gedaan) | jaarlijks, met vertraging | download lokaal: niemand | **nee**: GeoTIFF vraagt een eigen lezer (LZW/deflate), te bouwen maar werk |
| PDOK BGT | NL, zeer gedetailleerd (gebouwen, wegen, water, terreinen) | **niet nagekeken** | doorlopend | via OGC API: PDOK ziet het gebied; als download niet | GML/JSON: te parsen; begroeiingstypen in BGT niet nagekeken |
| PDOK / 3D BAG (gebouwhoogte) | alle gebouwen in NL, met hoogte uit AHN | **niet nagekeken** | "regelmatig" | via WFS: dienst ziet het gebied | CityJSON/GeoPackage; GeoPackage = SQLite, dus te lezen met `node:sqlite` |
| Eigen nauwkeurigheidskaart (taak 4) | alleen waar we gehiked hebben: **9 zichtbare vakken (2 hikes)** op de productiekopie | klein (tabel in de app-database) | groeit na elke hike | niemand buiten de app | ja (bestaat al) |

Bronnen (nagekeken op 2026-12-06): [3DBAG documentatie](https://docs.3dbag.nl/en/) (formaten, CC BY 4.0),
[PDOK BGT](https://www.pdok.nl/introductie/-/article/basisregistratie-grootschalige-topografie-bgt-) (inhoud en OGC API's),
[EEA-catalogus Tree Cover Density 2018, 10 m](https://sdi.eea.europa.eu/catalogue/srv/api/records/486f77da-d605-423e-93a9-680760ab6791) en
de productpagina [Copernicus HRL Tree Cover Density](https://land.copernicus.eu/api/en/products/high-resolution-layer-tree-cover-density) (die pagina gaf een
foutmelding (503); de gegevens komen uit de zoekresultaten). Bestandsgroottes van Copernicus, BGT en 3D BAG zijn **niet nagekeken**.

**Antwoord:** voor "onder bomen" is de lokale import met bos/heide de beste keuze: gemeten klein, geen externe dienst, al in de bestaande update.
Voor hoogbouw is OSM zwak (hoogte zelden getagd). 3D BAG is de goede bron, maar groot en niet nagekeken. Voor een scoutinghike (bos, dorp)
is hoogbouw zelden van belang. De eigen kaart is op termijn de eerlijkste bron (meet echte fouten), maar dekt nog bijna niets.

## O6.2 Risicoscore

Prototype `scripts/onderzoek/risicoscore.js`, tests `test/risicoscore.test.js` (7/7). Drempels vooraf vastgelegd in `docs/DECISIONS.md`:
- **hoog**: ≥ 50 % bos binnen 25 m, óf hoogbouw (≥ 6 lagen of ≥ 20 m) binnen 50 m, óf mediaan "gemeten" op de eigen kaart 20 m of meer;
- **midden**: 20–50 % bos binnen 25 m, óf ≥ 50 % bebouwing binnen 50 m, óf mediaan 10–20 m;
- **laag**: de rest.

### Score per checkpoint (`node scripts/onderzoek/risicoscore.js gebieden`, `… speeltuin --pbf <map>`)
| gebied | checkpoints | laag | midden | hoog |
|---|---|---|---|---|
| Abcoude | 25 | 25 | 0 | 0 |
| Veluwe | 21 | 1 | 11 | 9 |
| Ginkel | 23 | 18 | 5 | 0 |
| Krimpenerwaard | 20 | 20 | 0 | 0 |
| Zuid-Limburg | 21 | 6 | 3 | 12 |
| Rotterdam | 25 | 13 | 8 | 4 |
| Drouwenerzand | 22 | 8 | 7 | 7 |
| **Speeltuin-route** (84 kruispunten uit `kruispunten.json`) | 84 | 0 | 84 (bebouwing) | 0 |

De regel "bebouwing → midden" is te grof: `landuse=residential` dekt het hele dorp, dus elke Speeltuin-checkpoint wordt "midden".
Een dorp geeft in de praktijk weinig extra fout (zie hieronder).

### Simulatiebank: echte fout van de fixes bij hoog- tegen laagrisico-checkpoints
`node scripts/onderzoek/risicoscore.js bank --seeds 20` (`t6/bankfout.json`, 16 s). Fixes waarvan de ware positie ≤ 30 m van een checkpoint ligt;
7 gebieden × 8 paden × 20 seeds × 5 telefoonklassen; 1080 clusters (gebied|pad|seed), cluster-bootstrap 2000×.

| risico | fixes | gemiddelde fout | mediaan | 95e percentiel |
|---|---|---|---|---|
| laag | 485 905 | 3,2 m | 2,7 m | 7,3 m |
| midden | 180 515 | 5,2 m | 4,1 m | 13,4 m |
| hoog | 181 870 | 9,3 m | 7,9 m | 22,2 m |

**Verschil hoog − laag: + 6,2 m (95 %-interval 6,0–6,4 m).** Per telefoonklasse hetzelfde beeld (T1 laag 2,1 / hoog 6,1 m; T3 laag 4,8 / hoog 14,0 m).

**Let op (kringredenering):** de ruis in de bank komt uit dezelfde vlakken als de score. Dat de score klopt met de bank, bewijst dus vooral
dat de score de bedoelde plekken vindt, niet dat hij in het echt klopt.

In de volle meetlatrun (zie O6.3) is gemist bij `uit`: laag 2,4 %, midden 8,3 %, hoog 6,5 %. "Midden" heeft het hoogste gemist-percentage;
vermoedelijk door Rotterdam (8 checkpoints "midden" door bebouwing, met hoogbouw in de buurt; niet per gebied uitgesplitst). De score rangschikt dus niet strak.

### Echte hikes (kopie van de productiedatabase, alleen totalen)
De score laat hier het deel "eigen kaart" bewust weg: die kaart komt uit dezelfde 2 hikes, dus dat zou een kringredenering zijn.
`node scripts/onderzoek/risicoscore.js echt --prod <kopie> --pbf <map>` (`t6/echt.json`). Fixes binnen het klokvenster en ≤ 30 m van een checkpoint;
"gemeten" = afstand tot het gematchte pad, zoals de nauwkeurigheidskaart.

| klasse | checkpoints | fixes | gemeld mediaan / p90 | gemeten mediaan / p90 | gemeten > 20 m |
|---|---|---|---|---|---|
| laag | 0 | 0 | – | – | – |
| midden | 171 | 4 389 | 4,1 / 9,1 m | 2,1 / 8,5 m | 3,0 % |
| hoog | 0 | 0 | – | – | – |
| *extra, niet vooraf gekozen:* enig bos binnen 25 m | 10 | 179 | 3,8 / 5,2 m | 2,0 / 4,8 m | 0 % |
| *extra:* geen bos binnen 25 m | 161 | 4 210 | 4,1 / 9,2 m | 2,1 / 8,8 m | 3,1 % |

**Antwoord:** beide echte hikes liggen in een dorp; alle checkpoints zijn "midden". Er is geen contrast, dus de score is op echte data niet te toetsen.
De fout is daar klein (mediaan 2–4 m). Pas na hikes in bos of stad kan de eigen kaart dit beantwoorden.

## O6.3 Wat doen we met een risicocheckpoint?

### Gemeten: variant `risico` (ruimere straal, voor iedereen gelijk)
Hoog-risico-checkpoints krijgen straal + 10 m (15 → 25 m). Vooraf vastgelegd (DECISIONS). Volle bank: 7 × 5 × 8 × 20 seeds, 5400 meegetelde runs
per variant, 6 werkers, 1666 s. Commando: `node scripts/simulatie/run.js --varianten uit,aan,risico --json t6/vol.json --md t6/vol.md`;
meetlat: `node scripts/onderzoek/risicoscore.js analyse --bankjson t6/vol.json` (`t6/analyse.json`).

| variant | gemist % (95 %-int.) | Δ gemist (pp) | relatief | vals per 100 (95 %-int.) | Δ vals | T1/T2 Δ gemist / Δ vals | alleen-referentie | ms per fix | klokstart ± 30 s |
|---|---|---|---|---|---|---|---|---|---|
| uit (ref.) | 4,53 (4,11–4,96) | – | – | 0,22 (0,00–0,45) | – | – | – | 0,25 | 100 % |
| aan | 3,89 (3,47–4,32) | −0,64 (−0,71 tot −0,57) | −14 % | 0,04 (0,00–0,11) | −0,18 (−0,35 tot 0,00) | −0,34 / 0,00 | 200 | 0,25 | 100 % |
| risico | 3,61 (3,21–4,01) | −0,92 (−1,01 tot −0,84) | −20 % | 0,22 (0,00–0,45) | 0,00 (0,00 tot 0,00) | −0,53 / 0,00 | 47 | 0,24 | 100 % |

| meetlat | aan | risico |
|---|---|---|
| 1. gemist ≥ 25 % lager | ✗ (−14 %) | ✗ (−20 %) |
| 2. vals niet hoger | ✓ | ✓ |
| 3. eerlijk T1/T2 (≤ 0,5 pp slechter) | ✓ | ✓ |
| 4. ≤ 5 ms per fix | ✓ | ✓ |

Per risicoklasse (gemist): hoog 6,52 → **1,95 %** (risico) en 3,82 % (aan); midden 8,34 → 8,41 %, laag gelijk (2,39 %).
Teller per checkpoint, risico t.o.v. uit (5400 meegetelde runs): nieuw afgestreept 1072 hoog, 17 midden, 2 laag; niet meer afgestreept 13 hoog en 34 midden.
Alleen-referentie 47 (37 in Rotterdam, 10 in Zuid-Limburg). Dat is een **buureffect**: een ruimere straal op één checkpoint verandert via de volgorde en het vooruitkijken
welke checkpoints erna worden afgestreept. (Met ook de niet-meegetelde runs van de ontbrekende paden: 1130 / 17 / 2 nieuw.)
Per gebied het meest in Zuid-Limburg (−3,0 pp) en Rotterdam (−1,8 pp); Rotterdam blijft met 13,1 % het slechtste gebied.
Vals afstrepen stijgt niet, ook niet bij 25 m, maar dat zegt weinig: van de 198 keer dat een hoog-checkpoint (in 93 runs gebied|pad|seed; × 5 klassen = 990)
echt "niet" gepasseerd is, ligt het ware pad maar 4× op 30–40 m en 27× op 40–60 m (21× op 60–100 m, 146× verder dan 100 m).
Echte parallelle paden op 20–30 m komen vaker voor dan de bank laat zien; dat risico is hier dus onderschat.

### Opties
| optie | oordeel |
|---|---|
| alleen tonen in beheer | **ja**: goedkoop, leiding weet waar ze op moet letten en kan zelf corrigeren |
| voor iedereen dezelfde ruimere straal | **nu niet**: haalt de meetlat niet (−20 % i.p.v. −25 %); vals-risico bij echte parallelle paden niet gemeten. Opnieuw bekijken samen met taak 7 (parallelle wegen) |
| zwaarder meewegen in het achteraf-script (taak 9) | **ja, als invoer**: de klasse per checkpoint is een goedkope extra kennis voor een achteraf-beslissing |
| leiding vragen een post te zetten | **ja, als tip in beheer** bij "hoog" (bijv. "Onder bomen: zet hier een post of controleer handmatig"); geen automatische regel |

## Advies en bouwschatting
1. **Import uitbreiden met bos/heide** (niet gebouwen): `wayKind`/`relSelected` + een kleine functie "aandeel bos binnen 25 m". ± 0,5 dag + tests.
   osm.db wordt ± 1,1–1,3 GB; het komt erin bij de volgende keer "Kaartdata bijwerken" in Beheer (handmatig, `docs/DEPLOY.md`). De schijfpiek tijdens bijwerken (nu ± 3–4 GB) groeit met ± 0,3–0,5 GB.
2. **Score per checkpoint** bij het opslaan van de route (`replaceCheckpoints`), met de eigen kaart als extra bron waar een vak zichtbaar is. ± 1 dag.
   De regel "bebouwing → midden" laten vallen (te grof), of vervangen door hoogbouw uit 3D BAG als we ooit in een stad hiken.
3. **Tonen in beheer** (icoon + reden + tip "zet een post") en doorgeven aan taak 9. ± 1 dag.
4. Totaal ± 2,5–3 dagen. **Schemawijziging (alleen additief):** `ALTER TABLE checkpoints ADD COLUMN risico TEXT` (laag/midden/hoog, NULL = onbekend)
   en `ADD COLUMN risico_redenen TEXT` (JSON), via een migratiestap in `server/db/index.js`. Bestaande hikes blijven werken (NULL).

## Beperkingen
- Herkomst: steekproef-reproductie van 4 jobs van de bankrun met de commit van deze taak (na amend: zie `git log`): identiek.
- De bank maakt de ruis uit dezelfde vlakken als de score: de + 6,2 m is grotendeels zo ingebouwd.
- Gebouwen in de fixtures alleen met `building:levels`/`height`; hoogbouw wordt dus gemist waar die tags ontbreken.
- Rotterdam: slechts 11 % hoogbouw langs de route; Ginkel pad 8 en Zuid-Limburg pad 3 bestaan niet; ruisbronnen deels aanname.
- Echte hikes: 2 hikes, één omgeving (dorp), geen grondwaarheid.
- Copernicus, BGT en 3D BAG: groottes en inhoud niet zelf gemeten.
- De doorrekening naar heel Nederland is een schatting uit twee provincies.
