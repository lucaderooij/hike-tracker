# Wegennet (HMM): het beslismoment (ronde 5, Taak 10)

Datum: 2026-12-07. Eisen I13, I14; keuze P14. De GPX-proef, de gevoeligheid, de varianten en beide beslisregels stonden **vóór de run** in
`docs/DECISIONS.md` ("Ronde 5 Taak 10, Stap 1", commit a943f1d, 06:28). De eerste run begon om 06:36. De meetlat (zes criteria) is die van
Taak 7 ("Ronde 5 Taak 7, Stap 1"). Er is niets aan de regels veranderd.

## Kort
- **Controle geslaagd.** `uit` geeft weer 4,53 % gemist en 0,22 vals per 100. "Afgekeurd terwijl gelopen" is weer 3,96 %.
  `uit ∪ m2 live60` geeft 0,51 % / 0,36, net als ronde 4. `c+ m1` geeft 1,18 % / 0,22, net als Taak 7.
- **Beslisregel "bouwen live": ✘.** Op de volle bank haalt `uit ∪ m2 live60 + gat-regel` alle zes criteria. Hij faalt op drie andere punten:
  - GPX-proef (a), criterium 6: 3,08 % tegen 0,04 % bij `uit`;
  - GPX-proef (b), criterium 2: +0,39 per 100, interval 0,08 tot 0,71;
  - gevoeligheid ± 25 %, criterium 2: `SIGMA_M` +25 %, `BETA_M` +25 % en `P_OFF` −25 % halen het niet.
- **Beslisregel "bouwen als voorstelmethode": ✘.** `c+ (m1 ∪ m2)` doet 6 foute voorstellen op de bank, 7 bij (a) en 17 bij (b).
  Criterium 5 vraagt 0.
- **Conclusie: geen van beide. Task 11 vervalt.** De app blijft zoals hij is: live afstrepen, met voorstellen m1 na de hike.

## Hoe gemeten
- **Scripts** (nieuw in deze taak). Prototype `hmm-afstrepen.js` en de scripts van Taak 7 zijn niet veranderd.
  - `scripts/onderzoek/wegennet-bank.js` draait alle varianten. Het gebruikt de servermodules voor live, risico en voorstellen m1.
    `adapterTelling` en `graafVoor` komen uit `hmm-bank.js`. Er is één HMM-pass (`beslis`) per wandeling, voor live60 en achteraf.
  - `scripts/onderzoek/hmm-gpx-proef.js` maakt de gebieden van GPX-proef (a) en (b).
  - `scripts/onderzoek/hmm-gevoeligheid.js` doet de 12 parametersets plus de basis.
  - `scripts/onderzoek/hmm-gatregel.js` bevat `gatRegel` en `strepenGat`. Zonder `gat` doet `strepenGat` precies hetzelfde als `strepen`.
- **Varianten.** Elke variant krijgt per wandeling exact dezelfde fixes.
  - `U+gat` = `uit ∪ m2 live60` met de gat-regel.
  - `+risico` gebruikt live met +10 m bij "hoog".
  - `+m1` voegt alle voorstellen m1 toe. Ze worden berekend ten opzichte van de hits van de variant zelf.
  - `c+ m2` voegt alle hits van m2 achteraf toe die live niet had. Ze tellen als voorstel, zoals in ronde 4.
  - `c+ (m1 ∪ m2)` voegt beide soorten voorstellen toe.
  - Voorbij "alle voorstellen akkoord" gaat het niet: dat is de bovengrens.
- **Criterium 6** volgt de app (`statusesFrom`, Taak 8). Voorstel-hits staan in routevolgorde. Live- en wegennet-hits staan op tijd.
  De kolom "op tijd" geeft de telling zoals in Taak 7. Voor `c+ m1` op de bank is dat 3,61 % (app: 3,72 %).
- **Criterium 2** is gehaald als de ondergrens van het 95 %-interval van Δ vals ≤ 0 is. Dat is dezelfde lezing als in ronde 4 ("randje").
- **Criterium 4.**
  - Live: mediaan ms per fix, server plus HMM samen.
  - Achteraf: m1 plus m2, omgerekend naar 150 patrouilles van 4 uur.
- **GPX-proef (a).** De bankruis loopt langs de echte GPX-routes. De 8 looppaden volgen deze routes.
  - Wegen en vlakken komen uit `osm-na/osm.db`. Die is alleen gelezen.
  - Checkpoints worden berekend zoals in de app: `findJunctions` op de wegen binnen route + 100 m, met `matchToleranceM` 12 en `mergeM` 5.
  - Ruisklasse: `omgevingsKaart` op de vlakken, net als de bank. Waar geen vlak ligt, geldt de basissoort "dorp", zonder bereiksgaten.
    Alle routes liggen bij Abcoude, net als bankgebied `abcoude`.
  - `route-rte.gpx` geeft **0 checkpoints** (261 m rechte lijn). Daar valt niets te meten en het looppad met pauze crasht zonder checkpoints.
    Daarom is deze route weggelaten. De eerste run met rte stopte met een fout en gaf geen cijfers.
  - Bij komoot en trk (159 en 391 m) bestaan een paar looppaden niet. Die wandelingen tellen niet mee: 2400 van de 3200 tellen.
- **GPX-proef (b).** Per bankgebied krijgt de app een "getekende route".
  - Het ware pad (de bankroute) is naar één vaste kant verschoven, over 4,5 ± 1,5 m (golvend over 400 m), bemonsterd om de 2 m
    en vereenvoudigd met Douglas-Peucker 5 m.
  - De wandelaars lopen langs de echte route.
  - Checkpoints, routeafstand en de gang van het wegennet komen uit de getekende route. Rotterdam krijgt zo 55 checkpoints in plaats van 25.
- **Commando's** (`<s>` = scratchpad `t10`). Code: commit a943f1d plus de scripts van deze taak.
  - `node scripts/onderzoek/wegennet-bank.js --seeds 20 --werkers 4 --json <s>/bank.json` (1940 s)
  - `node scripts/onderzoek/hmm-gpx-proef.js --maak --osmdb <scratchpad>/osm-na/osm.db --uit <s>/gpx-omg.json`
  - `node scripts/onderzoek/hmm-gpx-proef.js --bron gpx-a --omg <s>/gpx-omg.json --gebieden speeltuin,komoot,trk,demo --seeds 20 --werkers 4 --json <s>/gpx-a.json` (1333 s)
  - `node scripts/onderzoek/hmm-gpx-proef.js --bron gpx-b --seeds 20 --werkers 4 --json <s>/gpx-b.json` (1639 s)
  - `node scripts/onderzoek/hmm-gevoeligheid.js --seeds 20 --werkers 4 --json <s>/gev.json` (2078 s)
  - Tabellen: `--rapport <json>` met hetzelfde script.
  - Ruwe uitvoer staat alleen in de scratchpad, niet in git.

## Vraag 1: haalt `uit ∪ m2 live60 + gat-regel` de meetlat? (regel "bouwen live")
| set | wandelingen | gemist % `uit` → `U+gat` | vals per 100 `uit` → `U+gat` (Δ, 95 %-int.) | afgekeurd terwijl gelopen % `uit` → `U+gat` (Δ pp, 95 %-int.) | criteria 1–6 |
|---|---|---|---|---|---|
| volle bank | 5400 | 4,53 → 0,51 (−88,7 %) | 0,22 → 0,36 (+0,13; −0,0045 tot 0,27) | 3,96 → 1,76 (−2,20; −2,90 tot −1,51) | ✔ ✔ ✔ ✔ ✔ ✔ |
| GPX-proef (a) | 2400 | 0,72 → 0,04 (−94,3 %) | 0,47 → 0,63 (+0,16; −0,05 tot 0,37) | 0,04 → 3,08 (+3,04; 1,70 tot 4,38) | ✔ ✔ ✔ ✔ ✔ **✘** |
| GPX-proef (b) | 5400 | 3,46 → 0,38 (−89,1 %) | 0,23 → 0,63 (+0,39; 0,08 tot 0,71) | 4,35 → 5,13 (+0,78; −0,25 tot 1,81) | ✔ **✘** ✔ ✔ ✔ ✔ |

- Criterium 3 (T1/T2, Δ gemist / vals in pp):
  - bank: −3,30 / 0,00 en −3,85 / 0,11;
  - (a): −0,54 / 0,00 en −0,61 / 0,12;
  - (b): −2,13 / 0,23 en −2,64 / 0,12.
- Criterium 4: 0,269 / 0,329 / 0,295 ms per fix (mediaan; grens 5 ms). Het HMM-deel alleen kost 0,055–0,083 ms per fix.
- Criterium 5: er zijn geen voorstellen, dus de eis is vanzelf gehaald.
- **Bij (a)** komt "afgekeurd terwijl gelopen" van de lange routes met veel checkpoints: speeltuin (91) en demo (105).
  - Speeltuin gaat van 0,00 naar 2,50 %, demo van 0,13 naar 6,75 %.
  - Waarschijnlijke oorzaak (niet apart onderzocht): de wegennet-hits komen 60 s later binnen. Daardoor vallen ze soms buiten de volgorde, en dan keurt de overslaanregel gelopen checkpoints af.
- **Gevoeligheid** (volle bank, `U+gat`, criterium 2):

| set | gemist % | vals per 100 | Δ vals (95 %-int.) | crit. 2 |
|---|---|---|---|---|
| basis | 0,51 | 0,36 | +0,13 (−0,00 tot 0,27) | ✔ |
| `SIGMA_M` −50 % / −25 % | 0,94 / 0,63 | 0,34 / 0,34 | +0,11 (−0,02 tot 0,24) beide | ✔ / ✔ |
| `SIGMA_M` +25 % / +50 % | 0,46 / 0,46 | 0,51 / 0,96 | +0,29 (0,06 tot 0,52) / +0,74 (0,34 tot 1,13) | **✘ / ✘** |
| `BETA_M` −50 % / −25 % | 0,61 / 0,54 | 0,36 / 0,36 | +0,13 (−0,03 tot 0,30) beide | ✔ / ✔ |
| `BETA_M` +25 % / +50 % | 0,49 / 0,47 | 0,51 / 0,60 | +0,29 (0,06 tot 0,52) / +0,38 (0,06 tot 0,70) | **✘ / ✘** |
| `P_OFF` −50 % / −25 % | 0,48 / 0,50 | 0,49 / 0,43 | +0,27 (0,06 tot 0,47) / +0,20 (0,04 tot 0,36) | **✘ / ✘** |
| `P_OFF` +25 % / +50 % | 0,52 / 0,53 | 0,36 / 0,36 | +0,13 (−0,00 tot 0,27) beide | ✔ / ✔ |

**Antwoord: ✘.** Op de bank ligt vals precies op het randje. Een iets ruimere parameter, een route uit een tekenprogramma of een lange route met veel
checkpoints duwt hem over de grens. Bij lange routes gaat ook criterium 6 mis. De gat-regel veranderde in geen enkele run een hit
(`U+gat` = `uit ∪ m2 live60` in alle drie de sets): in de bank en de proef komen geen overbrugde gaten > 60 s voor.

## Vraag 2: is m2 bruikbaar als voorstelmethode? (regel "bouwen als voorstelmethode")
| set | `c+ m1` gemist % | `c+ (m1 ∪ m2)` gemist % | voorstellen (fout bij `n`) | crit. 5 | achteraf (150 × 4 h) | crit. 4 |
|---|---|---|---|---|---|---|
| volle bank | 1,18 | 0,41 | 6095 (**6**) | **✘** | 22,8 s | ✔ |
| GPX-proef (a) | 0,07 | 0,04 | 1178 (**7**) | **✘** | 36,0 s | ✔ |
| GPX-proef (b) | 0,94 | 0,23 | 7079 (**17**) | **✘** | 25,1 s | ✔ |

- Regel van drie bij 0 fout zou ≤ 0,067 % per checkpoint zijn (4470 checkpoint-wandelingen met `n`). Het gemeten aantal is 6, dus 0,13 %.
  Alle foute voorstellen komen van m2. `c+ m2` alleen heeft er ook 6, 7 en 17.
- "Minder gemist dan `c+ m1`" is wel gehaald (0,41 tegen 1,18).

**Antwoord: ✘.** Criterium 5 faalt op alle drie de sets. Een foutief voorstel kost leiding een fout punt als ze het goedkeurt. Juist daar telt een
voorstel als "betrouwbaar".

## Overige varianten (volle bank, ter informatie)
| variant | gemist % | vals per 100 | afgekeurd terwijl gelopen % (app / op tijd) |
|---|---|---|---|
| `U+gat+risico` | 0,44 | 0,36 | 0,74 / 0,74 |
| `U+gat+m1` | 0,41 | 0,36 | 3,67 / 1,74 |
| `U+gat+risico+m1` | 0,34 | 0,36 | 2,59 / 0,72 |
| `c+ m2` | 0,51 | 0,36 | 2,56 / 1,44 |

Bij (b) halen alle varianten met m2 criterium 2 niet (vals 0,63–0,65). `U+gat+m1` en `U+gat+risico+m1` halen daar ook criterium 6 niet
(7,98 % en 7,13 %).

## Beperkingen
- Alles is simulatie. Ruis, looppaden en de getekende route zijn modellen. Er zijn geen echte proefloopdata met het wegennet.
- GPX-proef (a) rust vooral op twee lange routes, speeltuin en demo. De drie testbestanden zijn heel kort, en `route-rte.gpx` doet niet mee.
- De afgeleide ruisklasse voor (a) gebruikt vlakken uit osm.db. Daar staat geen "weiland" in, dus open land zonder vlak telt als "dorp".
- Gevoeligheid is alleen op de bank gemeten, niet op de GPX-proef, zoals vooraf vastgelegd.

## Advies
- **Niet bouwen.** Task 11 vervalt. Het plan gaat naar Task 12. De overdracht meldt dit.
- Wat nodig zou zijn om de vraag opnieuw te stellen, met een nieuwe, vooraf vastgelegde regel:
  1. echte proefloopdata langs een getekende route;
  2. een HMM die vals niet laat stijgen bij een verschoven route, bijvoorbeeld door een getekende route eerst op het wegennet te leggen;
  3. voor live: wegennet-hits die de overslaanregel niet verstoren, bijvoorbeeld door ze als voorstel in routevolgorde te zetten;
  4. voor voorstellen: m2 alleen als ondersteuning van m1, of een strengere drempel, zodat er 0 foute voorstellen overblijven.
