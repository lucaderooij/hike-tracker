# Simulatiebank: basisrun (ronde 4, taak 3)

**Datum:** 6 december 2026 · **Commit van de code:** de commit `test(simulatie): simulatiebank met zeven omgevingen in Nederland (ronde 4 taak 3)` op `main` (na fixronde 1) · **Commando:** `node scripts/simulatie/run.js --seeds 20 --seed 1 --json <scratchpad>/vol.json --md <scratchpad>/vol.md`
(6 werkers, rekentijd 1094 s). De ruwe uitkomsten (JSON) staan in de scratchpad, niet in git. Alle cijfers hieronder komen uit die run.

## Wat is getest
- **7 gebieden** (± 1,8 × 1,8 km, elk een rondroute van 4–6 km met 20–25 checkpoints): Abcoude (noordrand en Gein), Veluwe bij Hoog Soeren,
  Ginkelse heide, Krimpenerwaard bij Haastrecht, Vijlenerbos (Zuid-Limburg), Rotterdam (Katendrecht, Kop van Zuid) en Drouwenerzand (slecht bereik).
- **5 telefoonklassen:** T1 twee frequenties (fout × 0,7), T2 gewoon, T3 budget (× 1,6), T4 meldt te optimistisch (× 0,5), T5 meldt te somber (× 2).
- **8 looppaden:** 1 route volgen; 2 afsnijden over een echte andere weg; 3 echte parallelle weg 15–60 m ernaast; 4 verkeerd lopen en terug;
  5 pauze bij een checkpoint; 6 telefoon pas onderweg aan; 7 over de rijbaan in plaats van de stoep (of andersom); 8 dwars door een weiland of park.
- **20 seeds**, steeds "uit" (de referentie: zoals in productie, met de klokstart-fix) en "aan" (`gpsAdaptief`). Elke variant krijgt precies dezelfde fixes.
- Niet mogelijk en dus niet meegeteld: Ginkel pad 8 (op de heide ligt overal een pad binnen 10 m) en Zuid-Limburg pad 3 (geen evenwijdige weg 15–60 m naast de route).
  Pad 7 is in Ginkel en de Krimpenerwaard "synthetisch" (5 m opzij), omdat daar geen stoep of fietspad naast de route ligt.

**Ruis per omgeving** (68 %-fout bij T2, de test bewaakt dat): open 3 m, dorp 4,5 m, bos ± 10 m (met langzame bias 5–9 m), holle weg/hellingbos ± 11 m,
hoogbouw ± 20 m (bias dwars op de straat). Zonder mobiel bereik komen de fixes later in één keer binnen (gaten van 1–15 min, in bos en overal in Drouwenerzand;
gaten per run: zie de JSON).

**Bronnen voor de ruisgetallen** (uit de vakliteratuur; in deze sessie niet online nagelezen, dus de precieze getallen zijn een aanname binnen de bandbreedte van het plan):
- gps.gov: een smartphone zit bij open hemel meestal binnen 4,9 m (95 %).
- Zandbergen & Barbeau (2011), *Journal of Navigation* 64(3): mediaanfout 5–8,5 m buiten met A-GPS-telefoons.
- Tomaštík e.a. (2017), *Forestry* 90(2): smartphone-GNSS in bos; met blad aan de bomen duidelijk slechter.
- Merry & Bettinger (2019), *PLOS ONE* 14(7): gemiddelde fout 7–13 m in een stedelijke omgeving met bomen.
- Groves (2011), *Journal of Navigation* 64(3): tussen hoge gebouwen vooral een fout dwars op de straat.
- Android-documentatie: `accuracy` is de straal waarbinnen 68 % van de echte posities ligt.
- Verzendgaten (duur en hoe vaak): aanname, geen bron.

**Meetlat:** gemist % = echt gepasseerd (≤ 10 m) maar niet afgestreept; vals = afgestreept terwijl de patrouille > 30 m wegbleef, per 100 zulke checkpoints;
alleen-referentie = checkpoints die "uit" wel afstreept en de variant niet; klokstart = start binnen ± 30 s van het echte vertrek (niet bij pad 6).
Tussen haakjes het 95 %-interval, geclusterd op gebied|pad|seed (de 5 klassen van één seed delen pad, tijdlijn en verzendgaten); voor de klokstart het Wilson-interval. Δ = gepaard verschil met "uit" (zelfde fixes), ook geclusterd. Bij 0 gebeurtenissen staat de bovengrens volgens de regel van drie (≤ 3/N). De meting (ware klokstart en "van de route") gebruikt altijd de instellingen van de referentie, nooit die van de variant.

## Omgeving langs de route
Aandeel van de routelengte per ruistype (steekproef elke 5 m) en het aantal checkpoints in de zware ruistypes:

| gebied | open | dorp | bos | holle weg / hellingbos | hoogbouw | cps (bos / holle weg / hoogbouw) |
|---|---|---|---|---|---|---|
| Abcoude (noordrand en Gein) | 31 % | 63 % | 6 % | 0 % | 0 % | 0 / 0 / 0 van 25 |
| Veluwe (bij Hoog Soeren) | 25 % | 21 % | 53 % | 0 % | 0 % | 9 / 0 / 0 van 21 |
| Ginkelse heide (Ede) | 86 % | 5 % | 9 % | 0 % | 0 % | 5 / 0 / 0 van 23 |
| Krimpenerwaard (polder bij Haastrecht) | 100 % | 0 % | 0 % | 0 % | 0 % | 0 / 0 / 0 van 20 |
| Zuid-Limburg (Vijlenerbos) | 30 % | 4 % | 0 % | 66 % | 0 % | 0 / 12 / 0 van 21 |
| Rotterdam (Katendrecht, Kop van Zuid) | 23 % | 66 % | 0 % | 0 % | 11 % | 0 / 0 / 4 van 25 |
| Drouwenerzand (Drenthe) | 41 % | 23 % | 36 % | 0 % | 0 % | 8 / 0 / 0 van 22 |

Rotterdam haalt geen 25 % hoogbouw: in OSM hebben weinig gebouwen lagen of een hoogte, en vakken met meer hoogbouw (Wilhelminapier, Weena) gaven binnen de regels geen rondroute. Ginkel en de Krimpenerwaard zijn bijna helemaal open; Abcoude is vooral "dorp".

## Meetlattabellen
Ginkel en Zuid-Limburg zijn gemiddeld over 7 paden (pad 8 resp. pad 3 ontbreekt). Pad 7 is in Ginkel en de Krimpenerwaard synthetisch (5 m opzij). Bij "per ruistype" telt elk checkpoint naar de omgeving op zijn plek; "runs" is het aantal runs met zo'n checkpoint; klokstart en meldingen gelden per run en staan daar niet.

### Per totaal
| alles | variant | runs | gemist % (95 %-int.) | Δ gemist t.o.v. uit (pp, 95 %-int.) | vals per 100 niet-gepasseerd (95 %-int.) | Δ vals t.o.v. uit (per 100) | alleen-referentie | klokstart ± 30 s % (95 %-int.) | van de route terecht / vals | geen-cp terecht / vals | ms per fix (med.) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| alle | uit | 5400 | 4,5 (4,1–5,0) | – | 0,2 (0,0–0,4) | – | 0 | 100,0 (99,9–100,0) | 1322 / 320 | 19747 / 7478 | 0,24 |
| alle | aan | 5400 | 3,9 (3,5–4,3) | -0,64 (-0,71 tot -0,57) | 0,0 (0,0–0,1) | -0,18 (-0,35 tot -0,00) | 200 | 100,0 (99,9–100,0) | 1278 / 297 | 19744 / 7306 | 0,24 |

### Per omgeving
| omgeving | variant | runs | gemist % (95 %-int.) | Δ gemist t.o.v. uit (pp, 95 %-int.) | vals per 100 niet-gepasseerd (95 %-int.) | Δ vals t.o.v. uit (per 100) | alleen-referentie | klokstart ± 30 s % (95 %-int.) | van de route terecht / vals | geen-cp terecht / vals | ms per fix (med.) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| abcoude | uit | 800 | 0,2 (0,0–0,4) | – | 0 (≤ 0,65) | – | 0 | 100,0 (99,5–100,0) | 321 / 0 | 3278 / 349 | 0,29 |
| abcoude | aan | 800 | 0,2 (0,0–0,4) | -0,01 (-0,02 tot 0,01) | 0 (≤ 0,65) | +0,00 (0,00 tot 0,00) | 0 | 100,0 (99,5–100,0) | 319 / 0 | 3278 / 349 | 0,28 |
| veluwe | uit | 800 | 2,9 (2,5–3,2) | – | 0 (≤ 0,47) | – | 0 | 100,0 (99,5–100,0) | 197 / 114 | 3056 / 1363 | 0,20 |
| veluwe | aan | 800 | 2,0 (1,7–2,3) | -0,87 (-1,04 tot -0,71) | 0 (≤ 0,47) | +0,00 (0,00 tot 0,00) | 1 | 100,0 (99,5–100,0) | 185 / 103 | 3072 / 1325 | 0,19 |
| ginkel | uit | 700 | 3,2 (1,8–4,6) | – | 0 (≤ 0,74) | – | 0 | 100,0 (99,4–100,0) | 299 / 15 | 2702 / 356 | 0,29 |
| ginkel | aan | 700 | 2,8 (1,3–4,2) | -0,40 (-0,50 tot -0,30) | 0 (≤ 0,74) | +0,00 (0,00 tot 0,00) | 0 | 100,0 (99,4–100,0) | 298 / 15 | 2701 / 359 | 0,29 |
| krimpenerwaard | uit | 800 | 1,0 (0,5–1,4) | – | 0 (≤ 0,23) | – | 0 | 100,0 (99,5–100,0) | 132 / 0 | 4150 / 106 | 0,26 |
| krimpenerwaard | aan | 800 | 1,0 (0,5–1,4) | +0,00 (0,00 tot 0,00) | 0 (≤ 0,23) | +0,00 (0,00 tot 0,00) | 0 | 100,0 (99,5–100,0) | 126 / 0 | 4150 / 106 | 0,26 |
| zuid-limburg | uit | 700 | 3,9 (3,5–4,2) | – | 0 (≤ 0,52) | – | 0 | 100,0 (99,4–100,0) | 221 / 106 | 3350 / 1865 | 0,24 |
| zuid-limburg | aan | 700 | 1,6 (1,3–1,8) | -2,32 (-2,60 tot -2,03) | 0 (≤ 0,52) | +0,00 (0,00 tot 0,00) | 7 | 100,0 (99,4–100,0) | 203 / 94 | 3359 / 1811 | 0,24 |
| rotterdam | uit | 800 | 14,9 (14,2–15,5) | – | 1,9 (0,1–3,6) | – | 0 | 100,0 (99,5–100,0) | 77 / 0 | 1672 / 629 | 0,28 |
| rotterdam | aan | 800 | 14,5 (13,8–15,2) | -0,40 (-0,63 tot -0,17) | 0,4 (0,0–0,9) | -1,51 (-2,89 tot -0,13) | 191 | 100,0 (99,5–100,0) | 72 / 0 | 1666 / 565 | 0,28 |
| drouwenerzand | uit | 800 | 3,9 (2,7–5,1) | – | 0 (≤ 0,55) | – | 0 | 100,0 (99,5–100,0) | 75 / 85 | 1539 / 2810 | 0,19 |
| drouwenerzand | aan | 800 | 3,1 (1,9–4,3) | -0,80 (-0,94 tot -0,66) | 0 (≤ 0,55) | +0,00 (0,00 tot 0,00) | 1 | 100,0 (99,5–100,0) | 75 / 85 | 1518 / 2791 | 0,19 |

### Per klasse
| klasse | variant | runs | gemist % (95 %-int.) | Δ gemist t.o.v. uit (pp, 95 %-int.) | vals per 100 niet-gepasseerd (95 %-int.) | Δ vals t.o.v. uit (per 100) | alleen-referentie | klokstart ± 30 s % (95 %-int.) | van de route terecht / vals | geen-cp terecht / vals | ms per fix (med.) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| T1 | uit | 1080 | 3,8 (3,4–4,3) | – | 0 (≤ 0,34) | – | 0 | 100,0 (99,6–100,0) | 264 / 59 | 3948 / 1455 | 0,25 |
| T1 | aan | 1080 | 3,7 (3,2–4,1) | -0,15 (-0,20 tot -0,09) | 0 (≤ 0,34) | +0,00 (0,00 tot 0,00) | 0 | 100,0 (99,6–100,0) | 263 / 58 | 3955 / 1426 | 0,24 |
| T2 | uit | 1080 | 4,3 (3,9–4,8) | – | 0 (≤ 0,34) | – | 0 | 100,0 (99,6–100,0) | 266 / 63 | 3948 / 1525 | 0,24 |
| T2 | aan | 1080 | 3,8 (3,4–4,3) | -0,53 (-0,64 tot -0,41) | 0 (≤ 0,34) | +0,00 (0,00 tot 0,00) | 8 | 100,0 (99,6–100,0) | 257 / 59 | 3955 / 1457 | 0,25 |
| T3 | uit | 1080 | 6,2 (5,7–6,7) | – | 1,0 (0,0–2,0) | – | 0 | 100,0 (99,6–100,0) | 263 / 67 | 3946 / 1549 | 0,24 |
| T3 | aan | 1080 | 4,3 (3,8–4,7) | -1,92 (-2,21 tot -1,64) | 0,1 (0,0–0,3) | -0,89 (-1,77 tot -0,02) | 148 | 100,0 (99,6–100,0) | 249 / 60 | 3930 / 1499 | 0,24 |
| T4 | uit | 1080 | 4,3 (3,8–4,7) | – | 0,1 (0,0–0,3) | – | 0 | 100,0 (99,6–100,0) | 265 / 68 | 3943 / 1494 | 0,24 |
| T4 | aan | 1080 | 4,3 (3,8–4,7) | +0,00 (0,00 tot 0,00) | 0,1 (0,0–0,3) | +0,00 (0,00 tot 0,00) | 0 | 100,0 (99,6–100,0) | 262 / 62 | 3943 / 1494 | 0,24 |
| T5 | uit | 1080 | 4,0 (3,6–4,5) | – | 0 (≤ 0,34) | – | 0 | 100,0 (99,6–100,0) | 264 / 63 | 3962 / 1455 | 0,24 |
| T5 | aan | 1080 | 3,4 (3,0–3,8) | -0,61 (-0,77 tot -0,45) | 0 (≤ 0,34) | +0,00 (0,00 tot 0,00) | 44 | 100,0 (99,6–100,0) | 247 / 58 | 3961 / 1430 | 0,24 |

### Per pad
| pad | variant | runs | gemist % (95 %-int.) | Δ gemist t.o.v. uit (pp, 95 %-int.) | vals per 100 niet-gepasseerd (95 %-int.) | Δ vals t.o.v. uit (per 100) | alleen-referentie | klokstart ± 30 s % (95 %-int.) | van de route terecht / vals | geen-cp terecht / vals | ms per fix (med.) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | uit | 700 | 3,3 (2,4–4,2) | – | – | – | 0 | 100,0 (99,5–100,0) | 0 / 0 | 2464 / 996 | 0,25 |
| 1 | aan | 700 | 2,6 (1,7–3,5) | -0,70 (-0,89 tot -0,52) | – | – | 19 | 100,0 (99,5–100,0) | 0 / 0 | 2468 / 958 | 0,25 |
| 2 | uit | 700 | 11,8 (9,6–14,1) | – | 0,3 (0,0–0,6) | – | 0 | 100,0 (99,5–100,0) | 888 / 164 | 2541 / 1022 | 0,26 |
| 2 | aan | 700 | 11,3 (9,1–13,6) | -0,47 (-0,64 tot -0,31) | 0,1 (0,0–0,1) | -0,24 (-0,48 tot -0,01) | 24 | 100,0 (99,5–100,0) | 859 / 154 | 2545 / 1006 | 0,26 |
| 3 | uit | 600 | 4,2 (3,1–5,2) | – | 0 (≤ 8,57) | – | 0 | 100,0 (99,4–100,0) | 8 / 0 | 2114 / 694 | 0,25 |
| 3 | aan | 600 | 3,8 (2,8–4,8) | -0,41 (-0,57 tot -0,25) | 0 (≤ 8,57) | +0,00 (0,00 tot 0,00) | 26 | 100,0 (99,4–100,0) | 6 / 0 | 2111 / 669 | 0,25 |
| 4 | uit | 700 | 3,1 (2,3–3,9) | – | – | – | 0 | 100,0 (99,5–100,0) | 416 / 156 | 3116 / 1046 | 0,24 |
| 4 | aan | 700 | 2,5 (1,7–3,3) | -0,61 (-0,80 tot -0,41) | – | – | 31 | 100,0 (99,5–100,0) | 404 / 143 | 3124 / 1026 | 0,24 |
| 5 | uit | 700 | 3,4 (2,5–4,3) | – | – | – | 0 | 100,0 (99,5–100,0) | 0 / 0 | 3061 / 1119 | 0,24 |
| 5 | aan | 700 | 2,8 (1,9–3,7) | -0,57 (-0,74 tot -0,40) | – | – | 34 | 100,0 (99,5–100,0) | 0 / 0 | 3061 / 1108 | 0,23 |
| 6 | uit | 700 | 3,9 (2,9–4,8) | – | – | – | 0 | – | 0 / 0 | 1861 / 697 | 0,23 |
| 6 | aan | 700 | 2,8 (1,9–3,6) | -1,10 (-1,48 tot -0,72) | – | – | 15 | – | 0 / 0 | 1868 / 683 | 0,23 |
| 7 | uit | 700 | 3,5 (2,6–4,4) | – | – | – | 0 | 100,0 (99,5–100,0) | 0 / 0 | 2452 / 1063 | 0,26 |
| 7 | aan | 700 | 2,8 (1,9–3,7) | -0,70 (-0,90 tot -0,50) | – | – | 25 | 100,0 (99,5–100,0) | 0 / 0 | 2444 / 1038 | 0,26 |
| 8 | uit | 600 | 4,6 (3,4–5,8) | – | 0 (≤ 0,26) | – | 0 | 100,0 (99,4–100,0) | 10 / 0 | 2138 / 841 | 0,23 |
| 8 | aan | 600 | 4,0 (2,8–5,2) | -0,65 (-0,88 tot -0,42) | 0 (≤ 0,26) | +0,00 (0,00 tot 0,00) | 26 | 100,0 (99,4–100,0) | 9 / 0 | 2123 / 818 | 0,22 |

### Per ruistype
| ruistype bij het checkpoint | variant | runs | gemist % (95 %-int.) | Δ gemist t.o.v. uit (pp, 95 %-int.) | vals per 100 niet-gepasseerd (95 %-int.) | Δ vals t.o.v. uit (per 100) | alleen-referentie | klokstart ± 30 s % (95 %-int.) | van de route terecht / vals | geen-cp terecht / vals | ms per fix (med.) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| dorp | uit | 5400 | 4,4 (3,8–5,0) | – | 1,5 (0,1–2,9) | – | – | – | – / – | – / – | 0,24 |
| dorp | aan | 5400 | 4,5 (3,9–5,1) | +0,14 (0,05 tot 0,24) | 0,3 (0,0–0,7) | -1,22 (-2,33 tot -0,11) | – | – | – / – | – / – | 0,24 |
| open | uit | 5400 | 3,4 (3,0–3,9) | – | 0 (≤ 0,11) | – | – | – | – / – | – / – | 0,24 |
| open | aan | 5400 | 3,4 (3,0–3,8) | -0,05 (-0,07 tot -0,02) | 0 (≤ 0,11) | +0,00 (0,00 tot 0,00) | – | – | – / – | – / – | 0,24 |
| bos | uit | 2300 | 4,4 (3,6–5,1) | – | 0 (≤ 0,83) | – | – | – | – / – | – / – | 0,21 |
| bos | aan | 2300 | 2,5 (1,8–3,2) | -1,86 (-2,08 tot -1,65) | 0 (≤ 0,83) | +0,00 (0,00 tot 0,00) | – | – | – / – | – / – | 0,21 |
| holleweg | uit | 700 | 6,7 (6,0–7,3) | – | 0 (≤ 0,53) | – | – | – | – / – | – / – | 0,24 |
| holleweg | aan | 700 | 2,7 (2,3–3,1) | -3,97 (-4,44 tot -3,49) | 0 (≤ 0,53) | +0,00 (0,00 tot 0,00) | – | – | – / – | – / – | 0,24 |
| hoogbouw | uit | 800 | 20,9 (19,1–22,7) | – | 0 (≤ 10,00) | – | – | – | – / – | – / – | 0,28 |
| hoogbouw | aan | 800 | 16,7 (14,9–18,4) | -4,22 (-5,24 tot -3,19) | 0 (≤ 10,00) | +0,00 (0,00 tot 0,00) | – | – | – / – | – / – | 0,28 |

## Klokstart per gebied (T1 en T2)
In alle 7 gebieden haalt de klokstart bij T1 en T2 **100 %** binnen ± 30 s (160 runs per gebied en klasse; Ginkel en Zuid-Limburg 140). Ook T3 haalt 100 %. Er zijn dus geen afwijkingen te verklaren. Let op: de ruis in deze bank is lager dan de slechtste modellen (G2/G3) uit ronde 3; daar bleef de klokstart onder de 95 %.

## Opvallende uitkomsten
1. **Tussen hoogbouw gaat het het vaakst mis.** Bij checkpoints tussen hoogbouw mist "uit" 20,9 % (aan 16,7 %); Rotterdam als geheel 14,9 %, de andere gebieden 0,2–3,9 %. Rotterdam is ook het enige gebied met valse afstrepingen (1,9 per 100, vooral bij "dorp"-checkpoints in de stad); "aan" verlaagt dat naar 0,4, maar mist daar 191 checkpoints die "uit" wel vond.
2. **"Aan" helpt vooral in het zware regime.** Holle weg/hellingbos 6,7 → 2,7 % gemist (−4,0 pp), bos 4,4 → 2,5 % (−1,9 pp), hoogbouw −4,2 pp. Per gebied haalt alleen Zuid-Limburg (3,9 → 1,6 %) en de Veluwe (2,9 → 2,0 %) de eis "≥ 25 % minder gemist". Bij "dorp"-checkpoints is "aan" juist iets slechter (+0,14 pp, 0,05 tot 0,24).
3. **Goede telefoons worden niet slechter met "aan".** T1 −0,15 pp, T2 −0,53 pp gemist; vals afgestreept 0 bij beide. De budgettelefoon wint het meest (T3: 6,2 → 4,3 %).
4. **Geen bereik geeft veel valse meldingen "geen checkpoint".** In Drouwenerzand zijn er meer valse (2810) dan terechte (1539) meldingen: de patrouille loopt door, maar de fixes komen pas na het gat binnen. Een meldingsprobleem, geen afstreepprobleem.
5. **Een telefoon die te optimistisch meldt (T4) merkt niets van "aan"** (4,3 % bij beide): de adaptieve straal vertrouwt de gemelde nauwkeurigheid.
6. **Afsnijden kost ook echte checkpoints.** Bij pad 2 mist "uit" 11,8 % van de checkpoints die de patrouille wél passeerde (pad 1: 3,3 %). Waarschijnlijk door de volgorde na een overgeslagen stuk; niet verder uitgezocht.

## Beperkingen
- Eén patrouille per hike; de ruis is gesimuleerd (zie bronnen) en de gaten zijn een aanname.
- Binnenringen van multipolygonen worden niet bewaard.
- Hoogbouw komt alleen uit gebouwen met lagen of hoogte in OSM; Rotterdam heeft 11 % hoogbouw langs de route en 4 checkpoints in hoogbouw.
