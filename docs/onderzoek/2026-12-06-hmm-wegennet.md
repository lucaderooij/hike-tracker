# Onderzoek: afstrepen over de meest waarschijnlijke weg (HMM over het wegennet) — ronde 4, Taak 8 (H8)

**Kort:**
- `hmm+gang+offroad` streept veel minder vaak mis dan nu: 4,53 → 1,18 % achteraf en 1,23 % live met 60 s vertraging. Vals afstrepen blijft gelijk (0,22 per 100).
- Live haalt deze variant de hele meetlat. Achteraf zakt hij alleen op rekentijd: ± 28 s per hike van 4 uur met 150 patrouilles, op één kern; de grens is 10 s.
- Gewoon HMM (zoals `mapmatch.js`) en `hmm+gang` strepen veel te vaak vals af: ± +15 per 100. Ze vallen daarom af.
- Let op: de bank meet een HMM waarschijnlijk **te gunstig**, want de bankroutes liggen exact op OSM-knopen (zie Beperkingen).
- Gemeten als aanvulling (`uit ∪ hmm+gang+offroad`: HMM streept alleen extra af): 0,51 % gemist, vals 0,36 per 100 (+0,13; 95 %-interval −0,00 tot 0,27). Live met 60 s haalt dat de hele meetlat (criterium 2 op het randje); achteraf niet, door de rekentijd.
- Advies: eerst een proef met echte GPX-routes en meer echte hikes. Daarna pas bouwen, als aanvulling live met 60 s vertraging naast het huidige afstrepen.

## Bronnen van de cijfers
- **Code:** deze commit (taak 8, `docs(onderzoek): HMM over het wegennet …`). De bankruns zijn gedraaid met dezelfde code als in deze commit, op de wijzigingen van de fixronde na (hieronder). In de fixronde zijn alleen commentaar, de gat-toets van `hmm-echt.js` en een ongebruikte aanroep in `hmm-meting.js` veranderd; de bankcijfers gelden dus nog. De echte hikes zijn opnieuw gedraaid.
- **Aanvulling `uit ∪ hmm+gang+offroad`:** berekend uit `vol.json` (hits van `uit` en de HMM-variant samen; telling en interval via `samenvat`). Geen nieuwe bankrun.
- **Volle bank:**
  - commando: `node scripts/onderzoek/hmm-bank.js --seeds 20 --werkers 3 --json <scratchpad>/t8/vol.json`;
  - 7 gebieden × 5 klassen × 8 paden × 20 seeds = 5600 runs;
  - 3792 s, op lage prioriteit met 3 werkers;
  - tabellen: `node scripts/onderzoek/hmm-rapport.js vol.json --vol` → `t8/vol.md`.
- **Gevoeligheid en OSM-fout (deelset, alleen voor de richting van het effect):**
  - commando: `hmm-bank.js --seeds 5 --werkers 3 --klassen T1,T3,T5 --ref uit --psets {…}` → `t8/gevoelig.json` (1871 s);
  - deelset: 5 seeds, klassen T1, T3 en T5.
- **Rekentijd:** `node scripts/onderzoek/hmm-meting.js` → `t8/meting.json`. Gemeten op lage prioriteit, terwijl er geen bank draaide.
- **Echte hikes:** `node scripts/onderzoek/hmm-echt.js --db <eigen kopie>` → `t8/echt.json`.
- **Prototype:** `scripts/onderzoek/hmm-afstrepen.js`. Tests: `test/hmmAfstrepen.test.js`.
- **Adapter:** `scripts/onderzoek/hmm-bank.js` geeft elke variant exact dezelfde fixes, met ontvangsttijd. De telling gaat via dezelfde `meet()`/`compact()` als de bank. De test laat zien dat een triviale regel (de hits van `uit`) exact de bank-telling geeft.
- **Literatuur:** niet nagekeken.

## Meetlat (volle set, totaal)
Wat de kolommen betekenen:
- **Δ vals:** het verschil met `uit`, met het 95 %-interval.
- **Criterium 2 (vals):** ✔ als 0 in het interval ligt én het verschil ≤ +0,5 per 100 is.
- **Criterium 4 (rekentijd):**
  - live: gemiddeld ≤ 5 ms per fix;
  - achteraf: ≤ 10 s per hike, geschat als ms per fix × 648 fixes per uur × 4 uur × 150 patrouilles.

| variant | gemist % | relatief | vals /100 | Δ vals (95 %) | T1/T2 Δ gemist / vals (pp) | vertraging s mediaan / p90 | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|---|---|---|---|---|
| uit (referentie) | 4,53 | – | 0,22 | – | – | −7 / −1 | – | – | – | ✔ |
| aan | 3,89 | −14 % | 0,04 | −0,18 | −0,34 / 0,00 | −8 / −1 | ✘ | ✔ | ✔ | ✔ |
| hmm achteraf | 1,25 | −72 % | 15,53 | +15,30 (11,2 tot 19,4) | −2,87 / +15,10 | −3 / 4 * | ✔ | ✘ | ✘ | ✘ (21 s) |
| hmm live30 | 1,36 | −70 % | 15,50 | +15,28 | −2,78 / +15,10 | 43 / 245 | ✔ | ✘ | ✘ | ✔ |
| hmm live60 | 1,28 | −72 % | 15,50 | +15,28 | −2,83 / +15,10 | 73 / 282 | ✔ | ✘ | ✘ | ✔ |
| hmm live120 | 1,24 | −73 % | 15,50 | +15,28 | −2,87 / +15,10 | 133 / 334 | ✔ | ✘ | ✘ | ✔ |
| hmm+gang achteraf | 1,10 | −76 % | 15,50 | +15,28 | −2,96 / +15,10 | −3 / 4 * | ✔ | ✘ | ✘ | ✘ (20 s) |
| hmm+gang live30 | 1,35 | −70 % | 15,50 | +15,28 | −2,74 / +15,10 | 43 / 244 | ✔ | ✘ | ✘ | ✔ |
| hmm+gang live60 | 1,15 | −75 % | 15,50 | +15,28 | −2,92 / +15,10 | 73 / 280 | ✔ | ✘ | ✘ | ✔ |
| hmm+gang live120 | 1,09 | −76 % | 15,50 | +15,28 | −2,97 / +15,10 | 133 / 332 | ✔ | ✘ | ✘ | ✔ |
| **hmm+gang+offroad achteraf** | 1,18 | −74 % | 0,22 | +0,00 (−0,20 tot 0,20) | −2,98 / +0,06 | −3 / 4 * | ✔ | ✔ | ✔ | ✘ (28 s) |
| **hmm+gang+offroad live30** | 1,43 | −68 % | 0,22 | +0,00 (−0,20 tot 0,20) | −2,76 / +0,06 | 43 / 243 | ✔ | ✔ | ✔ | ✔ |
| **hmm+gang+offroad live60** | 1,23 | −73 % | 0,22 | +0,00 (−0,20 tot 0,20) | −2,94 / +0,06 | 73 / 278 | ✔ | ✔ | ✔ | ✔ |
| **uit ∪ hmm+gang+offroad achteraf** (aanvulling) | 0,51 | −89 % | 0,36 | +0,13 (−0,00 tot 0,27) | −3,58 / +0,06 | zie † | ✔ | ✔ (op het randje) | ✔ | ✘ (achteraf, als boven) |
| **uit ∪ hmm+gang+offroad live60** (aanvulling) | 0,51 | −89 % | 0,36 | +0,13 (−0,00 tot 0,27) | −3,58 / +0,06 | zie † | ✔ | ✔ (op het randje) | ✔ | ✔ |
| **hmm+gang+offroad live120** | 1,17 | −74 % | 0,22 | +0,00 (−0,20 tot 0,20) | −2,99 / +0,06 | 133 / 332 | ✔ | ✔ | ✔ | ✔ |

† Voor de aanvulling is de vertraging niet apart berekend. Het is per checkpoint de eerste van de twee hits, dus nooit later dan bij `uit` of bij de HMM-variant alleen.

Criterium 2 bij de aanvulling: de ondergrens van het interval ligt net onder 0 en het verschil is +0,13 (≤ +0,5). Volgens de regel is dat ✔, maar het is op het randje: de aanvulling streept waarschijnlijk iets vaker vals af dan `uit`.

**Alleen-referentie** (checkpoints die `uit` wel vindt en de variant niet; totaal over de volle set):
- `aan` 200;
- `hmm`: achteraf 946, live30 1062, live60 979, live120 929;
- `hmm+gang`: achteraf 793, live30 1067, live60 847, live120 782;
- `hmm+gang+offroad`: achteraf 799, live30 1069, live60 854, live120 784;
- aanvulling: per definitie 0.

HMM vindt dus veel checkpoints die `uit` mist, maar mist er ook ± 800 die `uit` wel vindt. Daarom werkt de aanvulling beter dan HMM alleen.

\* Achteraf is de tijd van het afstrepen de tijd van de fix. Dat is de geschatte passeertijd, niet het moment van beslissen: dat moment is pas ná de hike.

Vertraging live:
- De vertraging is de tijd tussen de echte passage en het afstrepen.
- Live wordt het ± de vaste vertraging + 13 s.
- De lange p90 komt door verzendgaten: de server beslist pas als er een fix binnen is van L s na de passage.

### Per omgeving (gemist % / vals per 100; volle set)
| omgeving | uit | hmm achteraf | hmm+gang achteraf | hmm+gang+offroad achteraf | hmm+gang+offroad live60 |
|---|---|---|---|---|---|
| abcoude | 0,2 / 0,0 | 0,1 / 9,8 | 0,1 / 9,8 | 0,1 / 0,0 | 0,2 / 0,0 |
| veluwe | 2,9 / 0,0 | 0,5 / 13,5 | 0,5 / 13,4 | 0,6 / 0,0 | 1,0 / 0,0 |
| ginkel | 3,2 / 0,0 | 1,5 / 0,0 | 1,5 / 0,0 | 1,5 / 0,0 | 1,5 / 0,0 |
| krimpenerwaard | 1,0 / 0,0 | 1,5 / 24,6 | 1,5 / 24,6 | 1,5 / 0,0 | 1,5 / 0,0 |
| zuid-limburg | 3,9 / 0,0 | 0,0 / 24,3 | 0,0 / 24,3 | 0,6 / 0,0 | 0,6 / 0,0 |
| rotterdam | 14,9 / 1,9 | 4,1 / 6,0 | 3,2 / 6,0 | 3,0 / 1,7 | 3,0 / 1,7 |
| drouwenerzand | 3,9 / 0,0 | 0,6 / 12,1 | 0,6 / 12,1 | 0,8 / 0,2 | 0,8 / 0,2 |

### Per looppad (gemist % / vals per 100)
| pad | uit | hmm achteraf | hmm+gang achteraf | hmm+gang+offroad achteraf | hmm+gang+offroad live60 |
|---|---|---|---|---|---|
| 1 route | 3,3 / 0,0 | 0,6 / 0,0 | 0,5 / 0,0 | 0,6 / 0,0 | 0,7 / 0,0 |
| 2 afsnijden | 11,8 / 0,3 | 1,1 / 0,3 | 0,9 / 0,3 | 1,0 / 0,3 | 1,1 / 0,3 |
| 3 parallelle weg | 4,2 / 0,0 | 1,3 / 100 | 1,1 / 100 | 0,9 / 0,0 | 1,0 / 0,0 |
| 4 verkeerd en terug | 3,1 / 0,0 | 0,5 / 0,0 | 0,4 / 0,0 | 0,5 / 0,0 | 0,5 / 0,0 |
| 5 pauze | 3,4 / 0,0 | 0,7 / 0,0 | 0,5 / 0,0 | 0,6 / 0,0 | 0,6 / 0,0 |
| 6 telefoon laat aan | 3,9 / 0,0 | 5,9 / 0,0 | 5,8 / 0,0 | 6,0 / 0,0 | 6,0 / 0,0 |
| 7 rijbaan/stoep | 3,5 / 0,0 | 0,7 / 0,0 | 0,5 / 0,0 | 0,6 / 0,0 | 0,7 / 0,0 |
| 8 weiland/park | 4,6 / 0,0 | 0,8 / 55,9 | 0,7 / 55,9 | 0,8 / 0,1 | 0,8 / 0,1 |

De volledige tabellen (met intervallen, per klasse en per ruistype) staan in `t8/vol.md` in de scratchpad.

## O8.1 — Afstrepen op het gematchte spoor
**Antwoord:** er wordt veel minder gemist, ± 72–76 % minder.

**Waarom:** de fouten van losse fixes vallen weg zodra het spoor over de weg loopt. Het grootste effect zit in:
- Rotterdam: 14,9 → 3,0 %;
- pad 2: 11,8 → ± 1 %.

**Maar het gewone model (`hmm`, zoals `mapmatch.js`) streept fors vals af.**
- **Oorzaak:** er zijn twee manieren waarop het model een stuk zonder bruikbare fixes overbrugt.
  1. **Fix zonder weg binnen 30 m:** die fix wordt overgeslagen. De overgang tussen de fixes ervoor en erna gaat met Dijkstra over het wegennet (tot 2·hemelsbreed + 100 m). Alles langs dat netwerkstuk wordt afgestreept.
  2. **Ketenbreuk** (geen overgang mogelijk, of > 200 m hemelsbreed): de twee ketens worden verbonden met het **kortste pad**.
- Die stukken lopen meestal over de route. Daardoor worden alle checkpoints die de patrouille juist oversloeg, alsnog afgestreept:
  - pad 3 (parallelle weg): 100 per 100;
  - pad 8 (weiland): 56 per 100.
- Voor de gelopen afstand is dat overbruggen redelijk. Voor afstrepen is het fout.

- Beperkingen: bank optimistisch (routes op OSM-knopen); `hmm` en `hmm+gang` strepen vals af. Advies: niet bouwen in deze vorm; wel `hmm+gang+offroad` als aanvulling (zie onderaan). Bouwwerk: zie onderaan.

## O8.2 — Pubergedrag
- **Over de rijbaan naast de stoep (pad 7):**
  - Alle HMM-varianten streepten goed af (gemist 0,5–0,7 %).
  - Er is geen straf voor het wegtype, dus een rijbaan telt als weg.
  - De gang-regel helpt een beetje (0,7 → 0,5 %).
  - Unit-test: fixes over de rijbaan naast de stoep matchen op dezelfde gang.
- **Oversteken waar het niet mag:** dat is geen apart pad op de bank. Het model kent geen verkeersregels: richting, eenrichtingsverkeer en oversteekplaatsen tellen niet mee. Een oversteek buiten een zebra is voor het model gewoon een kort stuk zonder weg; met de offroad-toestand is dat geen probleem.
- **Door gras, een park of een parkeerterrein afsnijden (pad 8):**
  - Zonder offroad-toestand gaat het mis: vals afstrepen via het kortste pad.
  - Met offroad-toestand gaat het goed (0,1 per 100).
  - Unit-test: 100 m door een weiland wordt niet naar een weg op 80 m getrokken. Dat gebeurt wel zonder offroad-toestand en met dezelfde zoekstraal.
- **Snelweg en autoweg:** blijven uitgesloten, via `isWalkable` van walkGraph.
- **Pad 6 (telefoon pas onderweg aan) wordt slechter:** 3,9 → ± 6 %.
  - **Vermoeden (niet nagemeten):** het model heeft een paar fixes nodig om "in te lopen". Het eerste stuk na het aanzetten is vaak een losse keten, waardoor een checkpoint vlak na het aanzetten wordt gemist.
  - Dat de missers bij het eerste checkpoint na het aanzetten zitten, is niet geteld.
  - Bij bouwen moet hier een terugval op het huidige afstrepen komen.

- Beperkingen: bank optimistisch (routes op OSM-knopen); oversteken niet apart getest. Advies en bouwwerk: zie onderaan (punt 3).

## O8.3 — Live tegen achteraf
- **Gemist:**
  - achteraf 1,18 %;
  - live 120 s 1,17 %;
  - live 60 s 1,23 %;
  - live 30 s 1,43 %.
- 60 s vertraging is dus ± net zo goed als achteraf.
- 30 s is iets slechter: het model kijkt dan te weinig vooruit, vooral in de Veluwe (0,6 → 2,1 %).
- **Prijs van live:** afstrepen ± L + 13 s na de passage (mediaan). Bij verzendgaten gaat de p90 tot 4–5 min.
- **Rekentijd live:** 0,05–0,08 ms per fix gemiddeld (p95 0,25 ms, max 0,7 ms). Dat is ruim onder 5 ms.
- **Rekentijd achteraf** (alles in één keer, één kern), geschat voor 4 uur × 150 patrouilles:
  - `hmm` 21 s;
  - `hmm+gang` 20 s;
  - `hmm+gang+offroad` 28 s.
  - Dat is boven de grens van 10 s. Wie achteraf wil, moet het verspreid doen: per patrouille als die klaar is (± 0,2 s per patrouille), of live al bijhouden (dan is het per definitie klaar).
- De kosten per fix groeien mee met het aantal checkpoints: `strepen` loopt per stuk spoor alle checkpointgroepen langs. Bij een hike met meer checkpoints dan de bank (20–25) is de schatting voor achteraf dus eerder te laag.
- **Graaf voorbereiden** (één keer per hike): 4–58 ms per gebied.

- Beperkingen: live-cijfers iets te gunstig (vooruitkijken in `dropJumps`); achteraf over de grens. Advies: live 60 s; bouwwerk zie onderaan (punt 3).

## O8.4 — Zonder wegennet, OSM-fout, privéterrein
- **Zonder wegennet:**
  - Het prototype geeft `null`. De adapter valt dan terug op het huidige afstrepen (`uit`); getest.
  - In de app geldt dat ook voor hikes waarvan `hike_graph` ontbreekt: op de kopie had 1 hike geen opgeslagen wegennet.
- **Gesimuleerde OSM-fout** (deelset van 5 seeds; per run is 150 m route vóór één echt gepasseerd checkpoint uit het wegennet gehaald):
  - Gemist **over alle checkpoints** loopt op:
    - `hmm` 1,30 → 2,02 %;
    - `hmm+gang` 1,16 → 1,78 %;
    - `hmm+gang+offroad` 1,30 → 2,44 %.
    - Ter vergelijking: `uit` 4,65 %.
  - Bij **het checkpoint zelf** achter het gat:
    - `hmm+gang+offroad` 4,2 % gemist, net als `uit` (34/810);
    - `hmm+gang` 4,9 %;
    - `hmm` 5,8 %.
  - Het nadeel zit dus vooral in de checkpoints eromheen: rond het gat loopt het spoor buiten het wegennet of over een omweg.
  - Vals afstrepen verandert niet.
  - Conclusie: een ontbrekend pad maakt HMM slechter, maar het blijft beter dan nu.
- **Privéterrein:** `buildWalkGraph` laat wegen op privéterrein weg. Loopt een hike daar wel (met toestemming), dan is het voor het model hetzelfde als een OSM-fout. Met offroad-toestand wordt er niets vals afgestreept, maar checkpoints op dat terrein worden niet via het spoor gevonden. Terugval op het huidige afstrepen nodig.

- Beperkingen: deelset van 5 seeds; privéterrein niet gesimuleerd. Advies: terugval op het huidige afstrepen (punt 3 onderaan). Bouwwerk: inbegrepen in de schatting van punt 3.

## Gevoeligheid (deelset, 5 seeds; σ, β en offroad-kans ± 50 %)
| `hmm+gang+offroad` achteraf | gemist % | vals /100 |
|---|---|---|
| standaard (σ 10, β 15, P_off 0,05) | 1,30 | 0,67 (= uit) |
| σ 5 | 2,45 | 0,67 |
| σ 15 | 1,25 | 1,68 (+1,0) |
| β 7,5 | 1,51 | 0,50 |
| β 22,5 | 1,16 | 1,34 (+0,7) |
| P_off 0,025 | 1,22 | 1,17 (+0,5) |
| P_off 0,075 | 1,33 | 0,67 |

- **De standaard zit dicht bij de rand.**
  - σ + 50 %, β + 50 % en P_off − 50 % falen elk op criterium 2 (vals +1,0, +0,7 en +0,5 per 100). σ + 50 % faalt ook op criterium 3.
  - σ − 50 % verdubbelt gemist bijna (1,30 → 2,45 %).
- σ kleiner geeft meer missers: fixes vallen dan sneller buiten het wegennet.
- σ groter, β groter of een kleinere offroad-kans geven meer vals afstrepen. Het spoor wordt dan vaker over de weg getrokken.
- `hmm` en `hmm+gang` blijven bij elke instelling op ± +19 vals per 100. Hun probleem is het overbruggen, niet de parameters.

## Echte hikes (eigen kopie van de productiedatabase; alleen aantallen)
- **Wat er is gedraaid:**
  - 3 hikes met een opgeslagen wegennet, 4 teams, 262 checkpoints; 1 hike zonder wegennet is overgeslagen.
  - Huidige code (replay): 199 hits.
- **`hmm` achteraf** (live 30/60/120 s gaf dezelfde aantallen):
  - 223 hits, waarvan 194 gelijk aan de replay;
  - 29 hits alleen bij HMM;
  - 5 hits alleen bij de replay.
- **Elk verschil is automatisch bekeken** op twee dingen: de kleinste afstand van een bruikbare fix tot het checkpoint, en of het checkpoint in een GPS-gat (> 60 s) ligt.
- **De 29 hits alleen bij HMM:**
  - 11 hebben een fix ≤ 15 m van het checkpoint en geen gat. Waarschijnlijk echt gepasseerd en nu gemist.
  - 4 hebben geen gat, maar de dichtstbijzijnde fix ligt 15–50 m weg (3 op 15–30 m, 1 op 30–50 m). Onzeker.
  - 14 liggen in een GPS-gat: 3 op 15–30 m, 3 op 30–50 m en 8 met elke fix > 50 m weg. Die komen van het overbruggen en zijn **onzeker**.
  - De gat-toets gebruikt de afstand van het checkpoint tot het lijnstuk tussen twee opeenvolgende fixes. In de fixronde is die gecorrigeerd: 18 → 14 in een gat.
- **De 5 hits alleen bij de replay:**
  - 2 met een fix 15–30 m van het checkpoint;
  - 1 met een fix ≤ 15 m;
  - 2 in een gat.
- **`hmm+gang+offroad`:** 222 hits, 193 gelijk, dezelfde 29 extra en 6 alleen bij de replay.
- Er is geen grondwaarheid, dus dit is alleen een controle. Wel valt op dat de offroad-toestand op echte hikes de gat-overbruggingen niet tegenhoudt. Met alleen een GPS-gat (zonder weiland) blijft de keten bestaan en wordt over de weg geschat.
- **Rekentijd:** 0,04 ms per fix (mediaan).
- Beperkingen, advies en bouwwerk: zie de algemene secties onderaan.

## Beperkingen
- **De bankroutes liggen exact op OSM-knopen.** Elke route is uit de OSM-graaf zelf gebouwd.
  - Het checkpoint is daardoor precies een knoop van het wegennet, en de route valt samen met wegen.
  - Een echte GPX uit een ander programma ligt vaak enkele meters naast de OSM-weg, of volgt een pad dat niet in OSM staat. Dan ligt een checkpoint niet meer op het gematchte spoor binnen 10 m.
  - Ook de gang-projectie werkt dan minder goed.
  - **Een HMM wordt op deze bank dus waarschijnlijk te gunstig gemeten.** Het echte voordeel is kleiner; hoeveel, weten we niet.
- De bank heeft weinig checkpoints die echt níet gepasseerd worden. De intervallen voor vals afstrepen zijn daarom breed, vooral in de deelset.
- Zuid-Limburg pad 3 en Ginkel pad 8 bestaan niet. Pad 7 is deels synthetisch. Rotterdam heeft maar 11 % hoogbouw langs de route. De ruisbronnen zijn deels aanname.
- Gevoeligheid en OSM-fout zijn gemeten op een deelset (5 seeds, T1/T3/T5). Alleen de richting van het effect telt, niet de exacte cijfers.
- **Live-cijfers zijn iets te gunstig, vooral live30.** `voorbewerk`/`dropJumps` draait op de hele fixreeks: `dropJumps` houdt fixes vast tot 3 (`REANCHOR_N`) en kan tot 2 eerder bewaarde punten weghalen (`MAX_POP`). Het prototype kijkt live dus tot ± 3 fixes vooruit.
- Klok en meldingen zijn in de adapter die van `uit`: alleen het afstrepen wisselt.
- Achteraf zijn de tijden van het afstrepen geschatte passeertijden, geen beslismomenten.
- Rekentijd gemeten op lage prioriteit met 3 werkers (bank) of één proces (meting). Dat is een voorzichtige schatting.
- Echte hikes: 4 teams is weinig, en er is geen grondwaarheid.
- Literatuur niet nagekeken.

## Advies en bouwwerk
1. **Niet bouwen: `hmm` en `hmm+gang`.** Ze strepen te vaak vals af.
2. **`hmm+gang+offroad` live met 60 s vertraging is kansrijk**, maar eerst een proef op de echte Speeltuin-route.
   - Doel: zien hoe groot het voordeel nog is als de route niet exact op OSM ligt.
   - Bouwwerk van de proef: ± 0,5 dag. De bank uitbreiden met routes die als GPX (verschoven, vereenvoudigd) worden ingelezen.
3. **Als de proef goed uitvalt**, bouwen als **aanvulling**: HMM streept alleen extra af, het huidige afstrepen blijft. Daarbij:
   - terugval zonder wegennet;
   - bij pad 6 (telefoon pas onderweg aan);
   - bij privéterrein;
   - bij GPS-gaten geen afstrepen via een geschat stuk (gat > 60 s → geen hits op dat stuk). Dat is nodig om de onzekere hits van de echte hikes te vermijden.
   - beide manieren van overbruggen afdekken (Dijkstra over een overgeslagen fix én het kortste pad bij een ketenbreuk): geen afstrepen op zo'n stuk;
   - Schatting: 2–3 dagen. Viterbi per team in `tracking.js` (live, in het geheugen, herstart vanaf de opgeslagen fixes), tests, en een instelling (standaard uit).
4. **Achteraf alleen per patrouille**, niet in één keer voor de hike: één keer alles kost ± 28 s.
