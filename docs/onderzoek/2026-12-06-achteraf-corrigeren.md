# Onderzoek: achteraf corrigeren tegen live en bijna-live (ronde 4, taak 9; H3, H6)

**Datum:** 2026-12-06 · **Prototype:** `scripts/onderzoek/achteraf.js` (+ `achteraf-bank.js`, `achteraf-rapport.js`, `achteraf-meting.js`, `achteraf-echt.js`) · **Tests:** `test/achteraf.test.js` (7)
**Volle run:** commit 89e4aa8 + dit prototype (nog niet gecommit tijdens de run), `node scripts/onderzoek/achteraf-bank.js --seeds 20 --werkers 6`,
7 gebieden × 5 klassen × 8 paden × 20 seeds = 5600 runs (5400 tellen mee; Ginkel pad 8 en Zuid-Limburg pad 3 bestaan niet). Ruwe uitvoer:
`<scratchpad>/t9/vol.json`, tabellen `<scratchpad>/t9/vol.md` (`node scripts/onderzoek/achteraf-rapport.js vol.json --meting t9/meting.json --hmm-meting t8/meting.json`).
De parameters zijn vóór de run vastgelegd in `docs/DECISIONS.md` en daarna niet veranderd.

## Kort antwoord
- **Ja, achteraf kan eerlijker.** Alle methodes missen veel minder checkpoints dan live (`uit`: 4,5 % gemist). Ze strepen niet vaker vals af.
- **Beste keuze: (c) live, plus achteraf een voorstel van de Kalman-smoother (m1) aan leiding.**
  - Bovenop `uit` (productie nu): gemist daalt van 4,53 % naar 1,18 % (−74 %). Vals blijft precies gelijk (10 van 4470 niet-gepasseerde checkpoints, 0,22 per 100).
  - Geen enkel voorstel was een vals checkpoint. Van de 5160 voorstellen waren er 3675 echt gepasseerd, 1304 gepasseerd vóórdat de telefoon aan ging (`meet()` telt die niet), 181 onbeslist (10–30 m) en 0 niet gepasseerd. Bij 0 van 4470 is de bovengrens volgens de regel van drie ≤ 0,07 per 100.
  - Rekentijd: ± 1,6 s per hike van 150 patrouilles.
  - Het voorstel is alleen "toevoegen". Leiding laat nooit een live hit schrappen: zulke voorstellen waren in 97–99 % fout.
- **Kunnen de live correcties weg? Op de cijfers: nee.** `aan` (adaptief) samen met het achteraf-voorstel (`a+ m1`) is beter dan `uit` met het voorstel (`c+ m1`):
  - gemist 0,75 % tegen 1,18 % (−0,43 pp, 95 %: −0,48 tot −0,37);
  - vals 0,04 tegen 0,22 per 100.
  - Weglaten kan alleen als **beleidskeuze** (eenvoud, H11). Dan geef je ± 0,4 pp gemist en ± 0,18 vals per 100 op. Zie O9.3.

## Methodes (O9.1)
- **Fixes:** accuracy ≤ 50 m en sprongen eruit (`dropJumps`).
- **m1, Kalman-smoother (RTS):**
  - Werkt in twee richtingen: eerst vooruit, daarna terug met de toekomstige locaties.
  - Een gat van meer dan 120 s wordt niet overbrugd.
  - Gehaald: het vloeiende spoor komt binnen 15 m van het checkpoint (dezelfde straal als live).
  - kans = Φ((15 − d)/σ).
- **m2, HMM:** `hmm+gang+offroad` uit taak 8, ongewijzigd.
- **m3, kans uit alle fixes rond de passage:**
  - σ komt uit de gemelde nauwkeurigheid, maal een risicofactor uit taak 6 (laag 1, midden 1,25, hoog 1,5).
  - Er komt een extra term bij voor lange lijnstukken (GPS-gaten).
  - kans = P(passage | kleinste afstand), met H0 = 35 m ernaast.
  - Gehaald bij kans ≥ 0,6.
- **m4, combinatie:** gehaald als minstens 2 van de 3 methodes het zeggen.
- **Eerlijk:**
  - Eén vast algoritme met vaste parameters, voor iedereen gelijk.
  - Deterministisch (getest).
  - Per checkpoint een kans en een uitleg: dichtstbijzijnde afstand, aantal locaties, σ en het oordeel van elke methode.
  - Handmatige keuzes van leiding winnen altijd (getest).
    - Ze staan in de tabel `overrides` (`team_id`, `checkpoint_seq`, `status`).
    - Status `hit` telt als handmatig gehaald; elke andere status telt als handmatig niet gehaald.

## Cijfers (volle set, totaal)
| variant | gemist % | Δ gemist (pp, 95 %) | vals /100 | Δ vals (95 %) | T1/T2 Δ gemist / Δ vals | rekentijd | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|---|---|---|---|---|
| (a) uit (referentie) | 4,53 | – | 0,22 | – | – | live | – | – | – | ✔ |
| (a) aan (adaptief) | 3,89 | −0,64 (−0,71 tot −0,57) | 0,04 | −0,18 (−0,35 tot 0,00) | −0,34 / 0,00 | live | ✘ | ✔ | ✔ | ✔ |
| (b) m2 live30 | 1,43 | −3,10 (−3,52 tot −2,69) | 0,22 | 0,00 (−0,20 tot 0,20) | −2,76 / 0,06 | 0,078 ms/fix | ✔ | ✔ | ✔ | ✔ |
| (b) m2 live60 | 1,23 | −3,30 (−3,71 tot −2,89) | 0,22 | 0,00 (−0,20 tot 0,20) | −2,94 / 0,06 | 0,078 ms/fix | ✔ | ✔ | ✔ | ✔ |
| (b) m2 live120 | 1,17 | −3,37 (−3,77 tot −2,96) | 0,22 | 0,00 (−0,20 tot 0,20) | −2,99 / 0,06 | 0,078 ms/fix | ✔ | ✔ | ✔ | ✔ |
| (d) m1 achteraf | 2,22 | −2,32 (−2,73 tot −1,91) | 0,02 | −0,20 (−0,40 tot 0,00) | −2,65 / 0,00 | 1,6 s/hike | ✔ | ✔ | ✔ | ✔ |
| (d) m2 achteraf | 1,18 | −3,35 (−3,76 tot −2,95) | 0,22 | 0,00 (−0,20 tot 0,20) | −2,98 / 0,06 | 27,6 s/hike | ✔ | ✔ | ✔ | ✘ |
| (d) m3 achteraf | 2,00 | −2,54 (−2,91 tot −2,17) | 0,34 | +0,11 (−0,17 tot 0,39) | −2,44 / 0,22 | 0,8 s/hike | ✔ | ✔ | ✔ | ✔ |
| (d) m4 achteraf | 1,54 | −2,99 (−3,40 tot −2,59) | 0,18 | −0,04 (−0,25 tot 0,16) | −2,91 / 0,06 | 30,3 s/hike | ✔ | ✔ | ✔ | ✘ |
| (c) c+ m1 | 1,18 | −3,36 (−3,74 tot −2,98) | 0,22 (10/4470) | 0 extra (≤ 0,07) | −3,38 / 0,00 | 1,6 s/hike | ✔ | ✔ | ✔ | ✔ |
| (c) c+ m2 | 0,51 | −4,02 (−4,41 tot −3,64) | 0,36 | +0,13 (0,00 tot 0,27) | −3,58 / 0,06 | 27,6 s/hike | ✔ | ✔ | ✔ | ✘ |
| (c) c+ m3 | 0,99 | −3,55 (−3,93 tot −3,17) | 0,47 | +0,25 (−0,01 tot 0,51) | −3,42 / 0,22 | 0,8 s/hike | ✔ | ✔ | ✔ | ✔ |
| (c) c+ m4 | 0,94 | −3,59 (−3,98 tot −3,21) | 0,34 | +0,11 (−0,02 tot 0,24) | −3,46 / 0,06 | 30,3 s/hike | ✔ | ✔ | ✔ | ✘ |
| (c) c± m3 / c± m4 | 2,00 / 1,54 | als m3 / m4 achteraf | 0,34 / 0,18 | | | | ✔ | ✔ | ✔ | ✔ / ✘ |
| (c) cK+ m1 (alleen toevoegen, kans ≥ 0,9) | 1,68 | −2,86 (−3,19 tot −2,52) | 0,22 | 0 gebeurtenissen extra (≤ 0,07) | −2,98 / 0,00 | 1,6 s/hike | ✔ | ✔ | ✔ | ✔ |
| (c) cK+ m3 | 1,29 | −3,24 (−3,61 tot −2,87) | 0,36 | +0,13 (−0,02 tot 0,29) | −3,25 / 0,11 | 0,8 s/hike | ✔ | ✔ | ✔ | ✔ |
| (c) cK+ m4 | 1,49 | −3,05 (−3,41 tot −2,69) | 0,22 | 0 extra (≤ 0,07) | −3,12 / 0,00 | 30,3 s/hike | ✔ | ✔ | ✔ | ✘ |
| (c) cK− m1 (ook schrappen bij kans ≤ 0,1) | 1,68 | −2,86 (−3,19 tot −2,52) | 0,11 | −0,11 (−0,24 tot 0,02) | −2,98 / 0,00 | 1,6 s/hike | ✔ | ✔ | ✔ | ✔ |
| (c) cK− m3 / cK− m4 | 1,29 / 1,49 | | 0,31 / 0,18 | +0,09 / −0,04 | | | ✔ | ✔ | ✔ | ✔ / ✘ |
| a+ m1 = `aan` ∪ voorstel m1 (fixronde 1) | 0,75 | −3,78 (−4,16 tot −3,41) | 0,04 | −0,18 (−0,35 tot 0,00) | −3,49 / 0,00 | 1,6 s/hike | ✔ | ✔ | ✔ | ✔ |
| a+ m3 = `aan` ∪ voorstel m3 (fixronde 1) | 0,69 | −3,85 (−4,22 tot −3,47) | 0,34 | +0,11 (−0,17 tot 0,39) | −3,46 / 0,22 | 0,8 s/hike | ✔ | ✔ | ✔ | ✔ |

De criteria (meetlat M10):
1. Gemist minstens 25 % lager.
2. Vals niet hoger: 0 ligt in het 95 %-interval of eronder, en het puntverschil is ≤ 0,5 per 100.
3. Eerlijk: T1/T2 hoogstens 0,5 procentpunt slechter.
4. Rekentijd: live ≤ 5 ms per fix; achteraf ≤ 10 s per hike.

Kanttekeningen:
- Criterium 2: c+ m3 haalt het maar net (+0,25; het interval begint op −0,01). c+ m2 haalt het alleen omdat de ondergrens precies op 0,00 ligt.
- c+ m1 en cK+ m1 hebben precies dezelfde vals-hits als `uit` (10 van 4470); het interval "0,00 tot 0,00" is ontaard. Eerlijker: 0 extra vals, bovengrens ≤ 0,07 per 100 (regel van drie, 3/4470).
- `cK` heette in de run één variant, maar nam óók schrappingen met kans ≤ 0,1 over. In fixronde 1 is die gesplitst: **cK−** (de oude cK) en **cK+** (alleen toevoegen). cK+ en a+ zijn achteraf berekend uit de opgeslagen hits per run in `vol.json` (zelfde fixes, zelfde grondwaarheid; `afleiden()` in `achteraf-rapport.js`); a+ was dus niet vooraf vastgelegd en is als extra controle bedoeld. De daling van vals bij cK− m1 (0,22 → 0,11) komt helemaal uit 9 schrappingen: 5 terecht (niet gepasseerd), 2 fout (wel gepasseerd, 22 %) en 2 gepasseerd vóór de telefoon aan ging.

**Rekentijd.** Gemeten met één thread (`<scratchpad>/t9/meting.json`), maar terwijl de bank met 12 werkers draaide. Dit is dus een voorzichtige schatting (eerder te hoog dan te laag).
- Er zijn 640–648 fixes per uur. Een hike van 4 uur met 150 patrouilles heeft dus ± 389 000 fixes.

| methode | gemiddeld | p95 | per hike (gemiddeld) | per hike (p95) |
|---|---|---|---|---|
| m1 | 0,0042 ms/fix | 0,0104 ms/fix | 1,6 s | 4,0 s |
| m3 | 0,0020 ms/fix | | 0,8 s | 1,0 s |
| m1 + m3 + m4 zonder HMM | | | 2,7 s | 8,4 s |
| m2 (HMM, uit taak 8) | | | 27,6 s | 96 s |

- m4 = m1 + m3 + m2, dus ± 30 s per hike. Daarmee zakt m4 op criterium 4.
- De `ms`-waarden in `vol.json` zijn **niet** gebruikt. De run is per ongeluk twee keer tegelijk gestart (12 werkers), dus die tijden zijn te hoog. De uitkomsten zelf zijn gelijk, want de seeds liggen vast.

**Vals en gemist: live tegen achteraf** (aantallen checkpoints, volle set)

| variant | vals: live wel, variant niet | vals: variant wel, live niet | gemist door de variant, live vond het | live miste het, variant vindt het |
|---|---|---|---|---|
| m1 achteraf | 9 | 0 | 1140 | 3675 |
| m2 achteraf | 6 | 6 | 733 | 4403 |
| m3 achteraf | 6 | 11 | 1106 | 3883 |
| m4 achteraf | 7 | 5 | 658 | 3932 |
| c+ m1 | 0 | 0 | 0 | 3675 |

- "Alleen achteraf" (d) mist checkpoints die live wel vindt. Voor m1 zijn dat er 1140, vooral op pad 6: daar gaat de telefoon onderweg uit (m1 7,2 % tegen live 3,9 %).
- Daarom is de vereniging met live (c+) beter dan (d).

**Per omgeving** (gemist % / vals per 100):
- In Rotterdam (hoogbouw) zit de grootste winst: uit 14,9 / 1,9, m1 achteraf 3,4 / 0,2, c+ m4 2,6 / 2,8.
- In Zuid-Limburg doet m1 achteraf het slechter dan live (5,4 tegen 3,9).
- In Abcoude is er bijna niets te winnen (0,2 % gemist).

**Per klasse:** elke klasse wint. T3 wint relatief het minst, maar absoluut het meest (uit 6,2 → c+ m4 2,1: −4,1 pp).

**Per risicoklasse (taak 6):** checkpoints met hoog risico zijn met m1 achteraf nog vaak gemist (5,7 %); c+ m1 3,5 %, cK+ m1 5,0 %. Met de HMM (1,0 %), c+ m4 (2,4 %) en a+ m1 (1,5 %) is dat minder.
c+ m1 en cK+ m1 staan per omgeving, klasse, pad en risico in `vol-fix1.md`. Rotterdam: c+ m1 2,6 / 1,9, a+ m1 2,6 / 0,4. De risicofactor in m3 helpt beperkt (m3 2,8 %). Alle tabellen staan in `vol.md`.

## O9.2: welke vorm is beter
- **(a) Alleen live:** de slechtste op gemist (4,5 %).
- **(b) Bijna-live (HMM, 30–120 s vertraging):**
  - Haalt alle vier de criteria, met ± 1,2–1,4 % gemist.
  - Nadelen:
    - De wedstrijdstand loopt 30–120 s achter.
    - De HMM is zwaar per hike.
    - Uit taak 8 bekend: de bank is te gunstig voor de HMM, omdat de routes precies op OSM-knopen liggen.
- **(c) Live voorzichtig plus achteraf een voorstel:**
  - **c+ m1** is het beste evenwicht: 1,18 % gemist, vals precies gelijk, 0 foute voorstellen, 1,6 s.
  - **cK+ m1** (alleen toevoegingen met kans ≥ 90 %): 1,68 % gemist, vals gelijk aan `uit` (0,22). Minder werk (0,81 voorstel per team-hike), maar meer gemist.
  - **Werklast voor leiding (c+ m1):** gemiddeld 0,96 voorstellen per team per hike. Bij 64 % van de teams is er geen enkel voorstel. 181 voorstellen gingen over een checkpoint op 10–30 m (onbeslist).
  - Schrappen (c±) moet je niet doen: 97–99 % van de schrap-voorstellen was fout. Ook alleen zekere schrappingen (cK−, kans ≤ 0,1) waren nog in 2 van de 9 gevallen fout.
- **(d) Alleen achteraf:** beter dan live, maar slechter dan (c), omdat het checkpoints verliest die live goed had.
- **Wat live nodig blijft:**
  - de live kaart;
  - de meldingen "geen checkpoint" en "van de route" (deze varianten veranderen daar niets aan; dat zijn de cijfers van `uit`);
  - een voorlopige wedstrijdstand (live hits).

## O9.3: kunnen de live correcties weg?
**Op de cijfers: nee.** De live correcties (`aan`: adaptief afstrepen en ruimere routematch) voegen nog iets toe, ook als het achteraf-voorstel er is.

| vergelijking (gepaard, zelfde fixes) | gemist % | vals per 100 | Δ gemist (pp, 95 %) | Δ vals (95 %) |
|---|---|---|---|---|
| a+ m1 (`aan` ∪ m1) tegen c+ m1 (`uit` ∪ m1) | 0,75 (819/109 440) tegen 1,18 (1286/109 440) | 0,04 (2/4470) tegen 0,22 (10/4470) | −0,43 (−0,48 tot −0,37) | −0,18 (−0,35 tot 0,00) |
| a+ m3 tegen c+ m3 | 0,69 tegen 0,99 | 0,34 tegen 0,47 | −0,30 (−0,34 tot −0,26) | −0,13 (−0,27 tot 0,00) |

- Volgens de meetlat is `aan` houden naast achteraf "beter": −36 % gemist en vals niet hoger. Het vals-voordeel komt bijna helemaal uit Rotterdam (hoogbouw).
- Zonder achteraf wint `aan` live maar 0,64 pp gemist (−14 %, zakt op criterium 1). Mét achteraf is de extra winst 0,43 pp.
- **"Ja" kan alleen als beleidskeuze.** Dan geef je op: ± 0,4 pp gemist en ± 0,18 vals per 100 niet-gepasseerde checkpoints (± 2 op 1000). Wat je ermee wint:
  - Eenvoud: één afstreepregel live, met dezelfde straal voor iedereen.
  - H11: adaptief staat nu niet in productie, en dat blijft zo zonder extra risico of uitleg.
- **Advies:** eerst het achteraf-voorstel (c+ m1) bouwen; dat geeft verreweg de meeste winst. Of `aan` daarna ook live aan moet, is een aparte keuze voor de gebruiker (H11). De cijfers spreken eerder vóór aan dan ertegen.

## Echte hikes (kopie, alleen controle, alleen aantallen)
`node scripts/onderzoek/achteraf-echt.js --db <scratchpad>/t9/prod/hike-tracker.db`, uitvoer `<scratchpad>/t9/echt.json`.

**Omvang:** 4 hikes, 4 teams met fixes, 341 team-checkpoints (team × checkpoint; eerder stond hier 353, dat was per hike geteld), 199 live hits. 3 van de 4 hikes hebben een wegennet. Er zijn geen handmatige overrides in de kopie.

| methode | toevoegen | schrappen | m4 |
|---|---|---|---|
| m1 | 12 voorstellen; 11 met een fix ≤ 15 m, 1 op 15–30 m in een GPS-gat; 11 met kans ≥ 90 % | 10 voorstellen, alle met kans ≤ 10 %, 8 in een GPS-gat (zie de beperking over gaten) | – |
| m2 (HMM) | 29 voorstellen, waarvan 12 op > 30 m in een GPS-gat; dat zijn waarschijnlijk overbruggingen | – | – |
| m4 | 13 voorstellen | 8 voorstellen | 204 gehaald, tegen 199 live |

- Het per-stuk-oordeel ging automatisch: afstand van de dichtstbijzijnde fix en of het checkpoint in een gat ligt.
- **Conclusie:** de toevoegingen van m1 zien er bijna allemaal echt uit (een fix ≤ 15 m). De echte hikes passen bij de bank.
- De rekentijd op de echte hikes was 0,06–0,17 ms per fix voor alles samen, inclusief de HMM (twee metingen; de hoge terwijl de bank draaide).

## O9.4: hoe leiding het gebruikt (schets)
1. Na "Hike afronden" draait het script. Elk team krijgt een lijst met voorstellen, bijvoorbeeld: **"cp 12 gehaald? (kans 94 %, 3 locaties rond de passage, dichtstbij 8 m)"**, met de knoppen **Overnemen** en **Negeren**. Het prototype maakt deze tekst al (`uitlegTekst`).
2. Er zijn alleen voorstellen om toe te voegen. Een live hit wordt nooit voorgesteld om te schrappen. Handmatige keuzes blijven staan en verschijnen niet in de lijst.
3. Optie: "Alles met kans ≥ 90 % overnemen" in één tik. Dat neemt alleen toevoegingen over (cK+), nooit schrappingen.
4. **Wedstrijdmodus:**
   - Tijdens de hike staat er "voorlopige stand".
   - Na het afronden toont de uitslag de status "wacht op controle", tot leiding de voorstellen heeft bekeken (gemiddeld ± 1 per team).
   - Daarna is de uitslag definitief.
5. Voorstellen en keuzes komen in het logboek (`repo.log`), zodat de keuzes herhaalbaar en uitlegbaar zijn.

## Beperkingen
- Simulatiebank: de ruisbronnen zijn deels een aanname. Rotterdam heeft maar 11 % hoogbouw langs de route. Pad 7 is deels synthetisch. Voor de HMM liggen de routes op OSM-knopen.
- m1 en m3 hebben geen wegennet nodig. m2/m4 wel, en zonder wegennet is m4 = m1 én m3.
- Op de echte hikes is er geen grondwaarheid, en er waren geen overrides om te controleren. Die regel is alleen met unit-tests bewezen.
- **Kans van m1 in GPS-gaten is mis-gekalibreerd.** Een gat > 120 s breekt het spoor; zonder punten erin wordt de afstand groot en de kans ≈ 0. Dat betekent "geen gegevens", niet "zeker niet". Advies voor de bouw: toon "geen gegevens" aan leiding en stel nooit schrappen voor op basis van een gat (8 van de 10 schrap-voorstellen op de echte hikes lagen in een gat).
- **Overrides in het prototype:** de vijf app-statussen (`pending`, `hit`, `skipped_open`, `skipped_approved`, `rejected`) worden er twee (`hit` = gehaald, de rest = niet). En `methodes.*.hits` negeert overrides; alleen `oordeel` past ze toe. Voor de bouw: alle vijf de statussen behouden en de voorstellen altijd ná de overrides berekenen.
- Zonder wegennet vallen m2-varianten in de bank terug op de referentie (gemarkeerd `zonderWegennet`). In deze run had elk gebied een wegennet, dus dat had geen effect.
- Bronnen uit de literatuur (RTS-smoother, HMM-map-matching) zijn voor dit rapport niet opnieuw nagekeken.

## Bouwschatting (c+ m1, met cK+-knop)
- Server: de module `logic/achteraf.js` (m1 + kans + uitleg, ± 200 regels, TDD).
- Een tabel `voorstellen` (additief).
- Een stap bij afronden, plus API-routes voor overnemen en negeren.
- Scherm "Voorstellen" in beheer/resultaten, met de status "wacht op controle" in de wedstrijdmodus.
- Samen ± 2–3 dagdelen werk, plus 1 dagdeel voor tests en UI-controle op 375 px.
- De HMM (m2/m4) eerst niet. Die kost meer rekentijd en geeft maar weinig extra winst als leiding de voorstellen toch nakijkt.
