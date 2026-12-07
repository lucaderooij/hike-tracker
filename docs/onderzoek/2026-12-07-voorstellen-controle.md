# Controle: voorstellen na de hike en de risicostraal (ronde 5, Taak 7)

Datum: 2026-12-07. Eisen I12, I13; meetlat P13. Varianten, criteria en beslisregels zijn **vóór de run** vastgelegd in
`docs/DECISIONS.md` ("Ronde 5 Taak 7, Stap 1", commit 53947ac) en daarna niet veranderd.

## Kort
- **Controle geslaagd:** `uit` geeft 4,53 % gemist / 0,22 vals per 100, `c+ m1` 1,18 % / 0,22: exact de ronde-4-cijfers. Ook "afgekeurd terwijl gelopen" voor `uit` is exact 3,96 %.
- **`c+ m1`** (voorstellen, leiding keurt alles goed) en **`risico+ m1`** halen alle zes criteria. **`risico`** alleen haalt criterium 1 net niet (−20,4 %, nodig −25 %). **`cK+ m1`** haalt criterium 6 niet.
- **Beslisregel (a):** `risico+ m1` haalt criterium 2 en 6 → de standaard van `risicoStraal` **blijft aan**.
- **Beslisregel (b):** `c+ m1` haalt criterium 5 (0 fout voorstellen op 5400 wandelingen) → het plan gaat door.
- **Echte hikes:** hike 1 geeft 0 voorstellen, hike 2 geeft 12 voorstellen (11 met kans ≥ 0,9); rekentijd 36–38 ms en 78–85 ms per hike.

## Hoe gemeten
- Script: `scripts/onderzoek/voorstellen-bank.js` met de **servermodules**: `voorstellenVoorTeam` (en daarmee `m1Passages`) en `BULK_KANS` uit
  `server/logic/voorstellen.js`; de risicoklasse met `score(kenmerken())` uit `server/logic/risico.js` op de vlakken van de bankfixtures
  (gelijk aan `scoreGebied` van het prototype, bewaakt door `test/risico.test.js`). Live afstrepen met de echte server (`draaiHike`), telling met
  `adapterTelling` en `samenvat` zoals in ronde 4 (`scripts/onderzoek/achteraf-bank.js`).
- Varianten, per wandeling met **exact dezelfde fixes**; grondwaarheid (`g` gepasseerd ≤ 10 m met telefoon aan, `w` gepasseerd vóór de telefoon aan
  stond, `n` > 30 m, `o` daartussen) hangt alleen van het ware pad af:
  - `uit`: productie, `risicoStraal` uit, checkpoints zonder klasse;
  - `risico`: live, checkpoints met klasse, `risicoStraal` aan (+10 m bij "hoog");
  - `c+ m1`: `uit` ∪ alle voorstellen (bovengrens: leiding keurt alles goed);
  - `risico+ m1`: `risico` ∪ alle voorstellen (voorstellen gerekend ten opzichte van de live hits van `risico`);
  - `cK+ m1`: `uit` ∪ alleen voorstellen met kans ≥ 0,9.
- "Afgekeurd terwijl gelopen" en de uitkomst van gelopen checkpoints: `scripts/onderzoek/overslaan.js` (hits op tijd gesorteerd →
  `computeProgress`; "gelopen" = grondwaarheid `g`). Getest in `test/overslaan.test.js`.
- Commando (volle set, 7 omgevingen × 5 klassen × 8 paden × 20 seeds; 5400 wandelingen tellen):
  `node scripts/onderzoek/voorstellen-bank.js --seeds 20 --werkers 4 --json <scratchpad>/t7/vol2.json` (1637 s),
  daarna `node scripts/onderzoek/voorstellen-bank.js --rapport <scratchpad>/t7/vol2.json`. Code: commit 53947ac plus de nieuwe scripts van deze taak
  (in de commit van deze taak). Ruwe uitvoer alleen in de scratchpad (`t7/vol2.json`, `t7/vol2-rapport.md`), niet in git.
- **Eerste run afgekeurd:** in de eerste volle run (`t7/vol.json`) was `risico` gelijk aan `uit`. Oorzaak: `draaiHike` zet checkpoints met
  `replaceCheckpoints`, en die schrijft de kolom `risico` niet (in de app doet `bepaalRisico` dat later met `updateCheckpoint`). Het script zet de klasse
  nu op dezelfde manier na `replaceCheckpoints`. Daarna verschilde `risico` wel (−20 % gemist, zoals ronde 4). Alle cijfers hieronder komen uit de tweede run.
  `uit`, `c+ m1` en `cK+ m1` waren in beide runs gelijk.

## Vraag 1: halen de varianten de meetlat?
**Antwoord:** `c+ m1` en `risico+ m1` halen alle zes. `risico` alleen haalt criterium 1 niet. `cK+ m1` haalt criterium 6 niet.

| variant | 1 gemist ≥ 25 % lager | 2 vals niet hoger | 3 eerlijk T1/T2 | 4 rekentijd | 5 geen fout voorstel | 6 afgekeurd terwijl gelopen | oordeel |
|---|---|---|---|---|---|---|---|
| `risico` | ✘ −20,4 % | ✔ 0,22 = 0,22 (Δ 0,00) | ✔ | ✔ 0,215 ms per fix | ✔ (geen voorstellen) | ✔ 0,87 % | niet beter (crit. 1) |
| `c+ m1` | ✔ −74,1 % | ✔ Δ 0,00 | ✔ | ✔ 1,3 s | ✔ 0 bij `n` | ✔ 3,61 % (Δ −0,35; −0,92 tot 0,21) | beter |
| `risico+ m1` | ✔ −87,6 % | ✔ Δ 0,00 | ✔ | ✔ 1,3 s | ✔ 0 bij `n` | ✔ 1,19 % (Δ −2,78; −3,47 tot −2,09) | beter |
| `cK+ m1` | ✔ −63,0 % | ✔ Δ 0,00 | ✔ | ✔ 1,3 s | ✔ 0 bij `n` | ✘ 5,94 % (Δ +1,98; 1,34 tot 2,63) | niet beter (crit. 6) |

Criterium 3 (T1/T2, verschil met `uit` in procentpunt, gemist / vals; negatief = beter): `risico` −0,33 / 0,00 en −0,74 / 0,00;
`c+ m1` −3,30 / 0,00 en −3,47 / 0,00; `risico+ m1` −3,38 / 0,00 en −3,87 / 0,00; `cK+ m1` −2,99 / 0,00 en −2,97 / 0,00.

Criterium 5: 0 voorstellen bij checkpoints met grondwaarheid `n` in alle drie de voorstelvarianten. Er zijn 4470 checkpoint-wandelingen met `n`
(5400 wandelingen); bovengrens volgens de regel van drie: 3 / 4470 = **0,067 %** per checkpoint.

### Cijfers, totaal (5400 wandelingen; interval = 95 %, cluster-robuust over gebied × pad × seed)
| variant | gemist % (95 %-int.) | Δ gemist rel. | vals per 100 (95 %-int.) | Δ vals t.o.v. uit (per 100, 95 %-int.) | T1 Δ gemist / vals (pp) | T2 Δ gemist / vals (pp) | ms per fix (med.) | voorstellen (bij n / g / w / o) | ≥ 1 afgekeurd terwijl gelopen % (95 %-int.) | Δ t.o.v. uit (pp) |
|---|---|---|---|---|---|---|---|---|---|---|
| uit | 4,53 (4,11–4,96) | – | 0,22 (0,00–0,45) | – | 0,00 / 0,00 | 0,00 / 0,00 | 0,215 | – | 3,96 (3,30–4,63) | – |
| risico | 3,61 (3,21–4,01) | -20,4 % | 0,22 (0,00–0,45) | +0,00 (0,00 tot 0,00) | -0,33 / 0,00 | -0,74 / 0,00 | 0,215 | – | 0,87 (0,48–1,26) | -3,09 (-3,65 tot -2,54) |
| c+ m1 | 1,18 (1,08–1,27) | -74,1 % | 0,22 (0,00–0,45) | +0,00 (0,00 tot 0,00) | -3,30 / 0,00 | -3,47 / 0,00 | 0,215 | 5160 (0 / 3675 / 1304 / 181) | 3,61 (2,96–4,26) | -0,35 (-0,92 tot 0,21) |
| risico+ m1 | 0,56 (0,50–0,63) | -87,6 % | 0,22 (0,00–0,45) | +0,00 (0,00 tot 0,00) | -3,38 / 0,00 | -3,87 / 0,00 | 0,215 | 4817 (0 / 3333 / 1304 / 180) | 1,19 (0,73–1,64) | -2,78 (-3,47 tot -2,09) |
| cK+ m1 | 1,68 (1,54–1,81) | -63,0 % | 0,22 (0,00–0,45) | +0,00 (0,00 tot 0,00) | -2,99 / 0,00 | -2,97 / 0,00 | 0,215 | 4380 (0 / 3127 / 1126 / 127) | 5,94 (5,04–6,84) | +1,98 (1,34 tot 2,63) |

Kolom "voorstellen": aantal overgenomen voorstellen, verdeeld naar grondwaarheid `n` / `g` / `w` / `o`. Een voorstel bij `w` (gepasseerd vóór de
telefoon aan stond) of `o` (10–30 m) telt niet als fout.

### Uitkomst van gelopen checkpoints (grondwaarheid `g`), totaal
| variant | gelopen cps | gehaald | overgeslagen-goedgekeurd | overgeslagen-open | afgekeurd | open | wandelingen met ≥ 1 afgekeurd |
|---|---|---|---|---|---|---|---|
| uit | 109440 | 104479 | 3995 | 305 | 313 | 348 | 214 / 5400 |
| risico | 109440 | 105490 | 3329 | 264 | 59 | 298 | 47 / 5400 |
| c+ m1 | 109440 | 105441 | 3174 | 96 | 661 | 68 | 195 / 5400 |
| risico+ m1 | 109440 | 106638 | 2259 | 61 | 464 | 18 | 64 / 5400 |
| cK+ m1 | 109440 | 105736 | 2557 | 136 | 936 | 75 | 321 / 5400 |

### Per omgeving
| omgeving | variant | gemist % | vals per 100 | voorstellen (bij n) | ≥ 1 afgekeurd terwijl gelopen % | gehaald / overg.-goedg. / overg.-open / afgekeurd / open |
|---|---|---|---|---|---|---|
| abcoude | uit | 0,22 | 0,00 | – | 0,00 | 18360 / 40 / 0 / 0 / 0 |
| abcoude | risico | 0,22 | 0,00 | – | 0,00 | 18360 / 40 / 0 / 0 / 0 |
| abcoude | c+ m1 | 0,05 | 0,00 | 256 (0) | 0,00 | 18375 / 25 / 0 / 0 / 0 |
| abcoude | risico+ m1 | 0,05 | 0,00 | 256 (0) | 0,00 | 18375 / 25 / 0 / 0 / 0 |
| abcoude | cK+ m1 | 0,05 | 0,00 | 224 (0) | 0,00 | 18375 / 25 / 0 / 0 / 0 |
| veluwe | uit | 2,89 | 0,00 | – | 3,50 | 14878 / 403 / 6 / 30 / 3 |
| veluwe | risico | 2,10 | 0,00 | – | 0,75 | 14999 / 312 / 0 / 6 / 3 |
| veluwe | c+ m1 | 0,92 | 0,00 | 301 (0) | 2,50 | 14909 / 381 / 5 / 22 / 3 |
| veluwe | risico+ m1 | 0,25 | 0,00 | 283 (0) | 0,38 | 15012 / 302 / 0 / 3 / 3 |
| veluwe | cK+ m1 | 1,12 | 0,00 | 271 (0) | 3,50 | 14883 / 398 / 6 / 30 / 3 |
| ginkel | uit | 3,15 | 0,00 | – | 0,14 | 13767 / 111 / 42 / 1 / 294 |
| ginkel | risico | 3,15 | 0,00 | – | 0,14 | 13767 / 111 / 42 / 1 / 294 |
| ginkel | c+ m1 | 0,30 | 0,00 | 716 (0) | 0,86 | 13776 / 296 / 36 / 93 / 14 |
| ginkel | risico+ m1 | 0,30 | 0,00 | 716 (0) | 0,86 | 13776 / 296 / 36 / 93 / 14 |
| ginkel | cK+ m1 | 0,65 | 0,00 | 619 (0) | 0,71 | 13946 / 156 / 58 / 34 / 21 |
| krimpenerwaard | uit | 0,96 | 0,00 | – | 0,00 | 13534 / 12 / 119 / 0 / 0 |
| krimpenerwaard | risico | 0,96 | 0,00 | – | 0,00 | 13534 / 12 / 119 / 0 / 0 |
| krimpenerwaard | c+ m1 | 0,00 | 0,00 | 336 (0) | 0,00 | 13665 / 0 / 0 / 0 / 0 |
| krimpenerwaard | risico+ m1 | 0,00 | 0,00 | 336 (0) | 0,00 | 13665 / 0 / 0 / 0 / 0 |
| krimpenerwaard | cK+ m1 | 0,01 | 0,00 | 333 (0) | 0,00 | 13664 / 0 / 1 / 0 / 0 |
| zuid-limburg | uit | 3,87 | 0,00 | – | 9,86 | 12742 / 371 / 50 / 92 / 0 |
| zuid-limburg | risico | 0,83 | 0,00 | – | 0,71 | 13145 / 67 / 38 / 5 / 0 |
| zuid-limburg | c+ m1 | 3,38 | 0,00 | 89 (0) | 9,14 | 12795 / 341 / 34 / 85 / 0 |
| zuid-limburg | risico+ m1 | 0,54 | 0,00 | 62 (0) | 0,71 | 13172 / 53 / 25 / 5 / 0 |
| zuid-limburg | cK+ m1 | 3,73 | 0,00 | 25 (0) | 10,00 | 12757 / 360 / 44 / 94 / 0 |
| rotterdam | uit | 14,89 | 1,89 | – | 14,12 | 15805 / 2579 / 0 / 186 / 0 |
| rotterdam | risico | 13,05 | 1,89 | – | 4,13 | 16146 / 2379 / 0 / 45 / 0 |
| rotterdam | c+ m1 | 2,57 | 1,89 | 2616 (0) | 12,88 | 16376 / 1746 / 0 / 448 / 0 |
| rotterdam | risico+ m1 | 2,30 | 1,89 | 2326 (0) | 6,13 | 16954 / 1254 / 0 / 362 / 0 |
| rotterdam | cK+ m1 | 4,62 | 1,89 | 2162 (0) | 26,38 | 16590 / 1241 / 0 / 739 / 0 |
| drouwenerzand | uit | 3,88 | 0,00 | – | 0,38 | 15393 / 479 / 88 / 4 / 51 |
| drouwenerzand | risico | 2,97 | 0,00 | – | 0,25 | 15539 / 408 / 65 / 2 / 1 |
| drouwenerzand | c+ m1 | 1,05 | 0,00 | 846 (0) | 0,25 | 15545 / 385 / 21 / 13 / 51 |
| drouwenerzand | risico+ m1 | 0,18 | 0,00 | 838 (0) | 0,13 | 15684 / 329 / 0 / 1 / 1 |
| drouwenerzand | cK+ m1 | 1,31 | 0,00 | 746 (0) | 0,88 | 15521 / 377 / 27 / 39 / 51 |


Risicoklassen (server) per gebied, laag / midden / hoog: abcoude 25/0/0, veluwe 1/11/9, ginkel 18/5/0, krimpenerwaard 20/0/0, zuid-limburg 6/3/12,
rotterdam 13/8/4, drouwenerzand 8/7/7. Waar geen "hoog" is (abcoude, ginkel, krimpenerwaard), is `risico` gelijk aan `uit`.

**Beperkingen:**
- "Alle voorstellen akkoord" is de bovengrens; in het echt keurt leiding met de hand. `cK+ m1` (alleen de knop "kans ≥ 90 %") is slechter op
  criterium 6: een deel van de hits erbij breekt een reeks van 3 op rij, waardoor eerder overgeslagen checkpoints alsnog "afgekeurd" worden.
- `c+ m1` heeft wel meer afgekeurde gelopen checkpoints in totaal (661 tegen 313), maar verdeeld over minder wandelingen (195 tegen 214). Het criterium
  telt wandelingen.
- In de plananalyse van 2026-12-07 stond voor `c+ m1` 1,81 % "afgekeurd terwijl gelopen"; hier is het 3,61 %. **Oorzaak (nagerekend):** die
  analyse zette de hits op **volgnummer** (seq), niet op tijd. `computeProgress` slaat een hit over als het volgnummer niet hoger is dan het laatste
  al geziene volgnummer in de tijd. Een voorstel met een passeermoment ná een live hit op een hoger volgnummer verandert na "akkoord" de stand dus
  niet. In een steekproef van de review (rotterdam en veluwe, paden 1–3, seeds 1–2, alle klassen; **steekproef, niet de volle set**) gold dat voor
  45 van 113 voorstellen (± 40 %). De tabel met uitkomsten past daarbij: `c+ m1` neemt 3675 voorstellen bij `g` over, maar "gehaald" stijgt maar met 962.
  Criterium 6 in beide volgordes (95 %-interval, cluster-robuust; Δ t.o.v. `uit` in procentpunt):

  | variant | op tijd (zoals de app nu) | Δ | op volgnummer | Δ |
  |---|---|---|---|---|
  | `uit` | 3,96 (3,30–4,63) | – | 3,96 (3,30–4,63) | – |
  | `risico` | 0,87 (0,48–1,26) | −3,09 (−3,65 tot −2,54) | 0,87 (0,48–1,26) | −3,09 (−3,65 tot −2,54) |
  | `c+ m1` | 3,61 (2,96–4,26) | −0,35 (−0,92 tot 0,21) | 1,81 (1,35–2,28) | −2,15 (−2,62 tot −1,68) |
  | `risico+ m1` | 1,19 (0,73–1,64) | −2,78 (−3,47 tot −2,09) | 0,50 (0,19–0,81) | −3,46 (−4,05 tot −2,88) |
  | `cK+ m1` | 5,94 (5,04–6,84) | +1,98 (1,34 tot 2,63) | 4,11 (3,41–4,81) | +0,15 (−0,33 tot 0,63) |

  Commando: `node <scratchpad>/t7/seqvolgorde.mjs <scratchpad>/t7/vol2.json` (zelfde `overslaan.js` en `afgekeurdAandeel`, hits op volgnummer).
  **De beslisregels blijven in beide volgordes gelijk:** `c+ m1` en `risico+ m1` halen criterium 6 in beide. `cK+ m1` haalt het op tijd niet; op
  volgnummer ligt de puntwaarde ook boven `uit` (4,11 tegen 3,96), maar het interval van het verschil bevat 0. Het oordeel "niet beter" voor `cK+ m1`
  volgt uit de vooraf vastgelegde berekening (op tijd, zoals de app). Besluit (DECISIONS): voorstel-hits tellen in de app voortaan mee in
  route-volgorde (Taak 8).
- De bank gebruikt alle fixes (geen klokvenster); in de app rekent de server alleen binnen start–stop. In de bank begint de telefoon pas bij het
  pad, dus dit maakt weinig uit.
- Vals per 100 is bij alle varianten gelijk (0,22); alle valse hits komen van live afstrepen (vooral Rotterdam), niet van voorstellen.

## Vraag 2: hoeveel rekentijd kost het?
**Antwoord:** ruim binnen de grens. Live: mediaan 0,215 ms per fix (grens 5 ms), met en zonder risicostraal gelijk. Achteraf (`voorstellenVoorTeam`):
gemiddeld 1,90 ms per wandeling (mediaan 1,68, max 39,0), 2,16 ms per patrouille-uur → **geschat 1,3 s voor 150 patrouilles × 4 uur** (grens 60 s).
**Beperking:** gemeten in 4 werkers tegelijk op één laptop; de max is één uitschieter.

## Vraag 3: wat doen voorstellen op de echte hikes?
**Antwoord:** weinig en meestal zeker. Replay op een kopie van de productiedatabase (geen schrijfacties op het origineel; Docker en productie niet
aangeraakt), zelfde rekenstap als `voorstelService` (klokvenster, live hits en overrides, alleen aangezette patrouilles):

| hike | patrouilles | checkpoints | voorstellen | met kans ≥ 0,9 | rekentijd per hike | per patrouille (gem.) |
|---|---|---|---|---|---|---|
| 1 | 1 | 86 | 0 | – | 36–38 ms | 36–38 ms |
| 2 | 4 | 85 | 12 | 11 (92 %) | 78–85 ms | ± 20 ms (max ± 34 ms) |

Commando: `node scripts/onderzoek/voorstellen-bank.js --replay <scratchpad>/t7/replay-db/hike-tracker.db --hikes 1,2` (3 keer; bereik van de drie).
**Beperkingen:** alleen aantallen; er is geen grondwaarheid voor echte hikes, dus of de voorstellen kloppen is hier niet te zeggen. Hike 2 heeft veel
checkpoints "zonder voorstel" (niet gehaald en geen passage volgens m1); dat zijn vooral stukken die de patrouilles niet liepen.

## Advies
- Fase 2 gaat door: voorstellen na de hike voegen veel toe (gemist −74 %) zonder één fout voorstel op de volle bank.
- `risicoStraal` blijft standaard aan (beslisregel a). Samen met voorstellen is het de beste variant (gemist 0,56 %, afgekeurd terwijl gelopen 1,19 %).
- Laat leiding voorstellen bij voorkeur één voor één bekijken; de knop "alles met kans ≥ 90 %" haalt minder en geeft vaker "afgekeurd terwijl gelopen"
  (op tijd duidelijk slechter dan `uit`; op volgnummer nog steeds hoger dan `uit` als puntwaarde).
- Laat voorstel-hits na "akkoord" in route-volgorde meetellen (Taak 8), zodat akkoord het checkpoint echt gehaald maakt.
  Overweeg in Task 8 een duidelijke uitleg of een controle van de overgeslagen checkpoints na de bulkknop.
