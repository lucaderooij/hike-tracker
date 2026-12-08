# Wegennet vervolg: het beslismoment (ronde 6, Taak 12)

Datum: 2026-12-08. Eis J14. Het protocol, de varianten W1–W3, de sets A–D en de beslisregels (I)–(III) stonden **vóór de eerste run** in
`docs/DECISIONS.md` ("Ronde 6 Taak 10"). De parameters van `legOpWegennet` stonden bevroren in "Ronde 6 Taak 11". De meetlat (zes criteria)
is die van "Ronde 5 Taak 7, Stap 1". Er is niets aan de regels veranderd.

## Kort
- **Controle geslaagd.** Op de volle bank geeft `uit` weer 4,53 % gemist, 0,22 vals per 100 en 3,96 % afgekeurd terwijl gelopen.
  `uit ∪ m2 live60` geeft 0,51 % / 0,36. Precies als ronde 4 en 5.
- **Regel (I) "bouwen als voorstel": ✘.** W1 en W2 (met en zonder risicostraal) doen op **elke** set foute voorstellen (criterium 5).
  W1 faalt op de ± 25 %-sets en op de getekende route (C) vaak ook op criterium 2 (meer vals).
- **Regel (II) "bouwen als steun voor m1": ✔.** W3 en W3+risico doen **0 foute voorstellen** op alle 27 sets (A, B, C en alle 24 sets van D,
  ook ± 50 %). Ze missen op A, B en C elk minder dan `c+ m1`.
- **Maar de winst van W3 boven m1 is klein.** Op A 1,04 tegen 1,18 %. Op C 0,91 tegen 0,94 % (45 checkpoints minder gemist). Op B 0,07
  tegen 0,07 % (3 checkpoints minder gemist). Bijna alle winst komt al uit m1. W3 kost achteraf 9 tot 18 keer zoveel rekentijd als m1.
- **Regel (III) is niet van toepassing.** Volgens het protocol wordt **W3 als steun voor m1** een plan voor de volgende ronde, ter
  goedkeuring van de gebruiker. **In ronde 6 wordt niets aan het wegennet gebouwd.**
- **De route op het wegennet leggen helpt het gewone afstrepen niet.** `uit-weg` mist op B 40 % meer en op C 19 % meer dan `uit`. Op A
  stijgt "afgekeurd terwijl gelopen" van 3,96 naar 5,15 %.

## Hoe gemeten
- **Script:** `scripts/onderzoek/wegennet-vervolg.js` (gecommit vóór de eerste run). Het gebruikt het prototype `hmm-afstrepen.js`
  (variant `hmm+gang+offroad`, modus `live60`), m1 uit `server/logic/voorstellen.js` en `legOpWegennet` uit
  `scripts/onderzoek/route-op-wegennet.js`. Elke variant krijgt per wandeling exact dezelfde fixes. De grondwaarheid komt alleen uit het
  ware looppad.
- **Varianten** (zie de Taak 10-rij voor de precieze tekst):
  - `uit`: referentie, gedrag van de app nu.
  - W1: `uit` plus de m2-hits die live niet had, als voorstel in routevolgorde, allemaal akkoord (bovengrens).
  - W2: W1, maar de route eerst op het wegennet gelegd.
  - W3: `c+ (m1 ∪ m2)`, waarbij een m2-voorstel alleen telt als m1 daar ook een voorstel doet, of als de m1-kans ≥ 0,90 is.
  - Alle drie ook met de risicostraal (+10 m bij "hoog").
  - Ter informatie: `uit-weg` (`uit` op de route op het wegennet) en `c+ m1` (de app nu, met alle voorstellen m1 akkoord).
- **Sets:**
  - A: volle bank, 7 gebieden, 5400 wandelingen (van 5600; 200 zonder looppad tellen niet).
  - B: GPX-proef (a): speeltuin, komoot, trk, demo; 2400 van 3200 wandelingen (zoals ronde 5).
  - C: GPX-proef (b): getekende route, 4,5 ± 1,5 m verschoven, Douglas-Peucker 5 m; 5400 wandelingen.
  - D: `SIGMA_M`, `BETA_M`, `P_OFF` elk −50, −25, +25, +50 %, op de bank en op (b): 24 sets.
- **Criterium 5:** een m2-hit als voorstel bij een checkpoint dat niet gelopen is (`n`) is fout. Voor W3 telt elk overgebleven voorstel bij
  `n` als fout. Regel van drie bij 0 fout: ≤ 0,067 % (A, 4470 checkpoint-wandelingen met `n`), ≤ 0,070 % (B, 4300), ≤ 0,070 % (C, 4315).
- **Commando's** (`<s>` = scratchpad `t12`), alle met `--seeds 20 --werkers 4`:
  - A: `node scripts/onderzoek/wegennet-vervolg.js --bron bank --json <s>/vervolg-A.json` (5171 s)
  - B: `… --bron gpx-a --omg <s>/gpx-omg.json --gebieden speeltuin,komoot,trk,demo --json <s>/vervolg-B.json` (3429 s)
  - C: `… --bron gpx-b --json <s>/vervolg-C.json` (4408 s)
  - D: `… --bron bank --gevoeligheid --json <s>/vervolg-D-bank.json` (10059 s) en
    `… --bron gpx-b --gevoeligheid --json <s>/vervolg-D-gpxb.json` (10498 s)
  - Tabellen: `node scripts/onderzoek/wegennet-vervolg.js --rapport A,B,C,D-bank,D-gpxb`.
  - Ruwe uitvoer staat alleen in de scratchpad, niet in git.

### Welke code draaide
De runs liepen terwijl in dezelfde map aan de posten werd gewerkt. Het script schrijft in de JSON de commit van **HEAD op het moment van
wegschrijven**, niet bij de start:

Elke run laadt de code op het moment dat hij start (workers worden bij de start gemaakt).

| set | gestart (± tijd) op code | commit in de JSON |
|---|---|---|
| A | 15:48, `55abf8c` | `6400930` |
| B | ± 17:14, `6400930` | `3bf1ba0` |
| C | ± 18:11, `3bf1ba0` (mogelijk met nog niet gecommitte wijzigingen in `tracking.js`, `postPauze.js`, `postAanwezig.js`; die zijn tussen 18:26 en 18:57 gecommit) | `6789aa4` |
| D-bank | ± 19:25, schone `6789aa4` | `6789aa4` |
| D-gpxb | ± 22:13, schone `6789aa4` | `6789aa4` |

Gecontroleerd met `git diff 55abf8c 6789aa4` op alle bestanden die het script (recursief) importeert, plus de servermodules die de
simulatie live laadt (`services/tracking.js` en wat die importeert):
- **Alle onderzoeksscripts** (`scripts/onderzoek/`, `scripts/simulatie/`, `scripts/vergelijk-adaptief.js`) en de geo-modules zijn **niet
  veranderd**.
- **Wel veranderd** (posten, Taak 5–9 en de eindreview): `server/logic/progress.js`, `server/logic/voorstellen.js`,
  `server/logic/powerups.js`, `server/services/tracking.js`, `server/services/postPauze.js`, `server/services/postVerplicht.js`,
  `server/logic/postAanwezig.js`, `postStand.js`, `postVerplicht.js`.
- **Raakt dat de cijfers? Nee.** De nieuwe code doet alleen iets als er posten zijn:
  - `statusesFrom` en `computeProgress` krijgen een extra argument `verplicht`; zonder posten is de uitkomst gelijk aan vroeger.
  - `m1Passages` krijgt `alleenSeq`; zonder dat argument rekent hij als vroeger. `postVoorstel` is nieuw en wordt hier niet gebruikt.
  - `tracking.js`: voortgang via `teamVoortgang` (zelfde statussen als vroeger zonder posten), finish tijdens een **post**pauze, en
    `controleerVerplicht` leest eerst team, hike en checkpoints en keert dan terug als er geen posten zijn. De simulatie heeft geen posten en geen postpauzes.
  - Bewijs uit de cijfers: `uit` en `c+ m1` op A, `uit` op B en op C zijn exact gelijk aan ronde 5 (4,53 / 0,22 / 3,96; 1,18; 0,72 / 0,47 /
    0,04; 3,46 / 0,23 / 4,35), en `uit` op D-bank is gelijk aan A.
  - Waarom de cijfers ook voor C blijven staan: W3 en `c+ m1` zijn in dezelfde run gemeten (dus op dezelfde code); `uit` van C is exact
    gelijk aan ronde 5; en D-gpxb, op schone `6789aa4`, geeft dezelfde `uit` (3,46 / 0,23 / 4,35) en hetzelfde W3-niveau (0,91 %) als C.

## Regel (I): W1 of W2 als voorstel
Regel: W1 of W2 (± risico) haalt alle zes criteria op A, B, C en op elke ± 25 %-set van D (bank en gpx-b).

| variant | A | B | C | D bank ± 25 % (6 sets) | D gpx-b ± 25 % (6 sets) | regel (I) |
|---|---|---|---|---|---|---|
| W1 | ✘ (5) | ✘ (5) | ✘ (2, 5) | ✘ alle; crit. 2 ook bij `SIGMA_M` +25, `BETA_M` +25, `P_OFF` −25 | ✘ alle (2, 5); bij `SIGMA_M` +25 ook crit. 3 | ✘ |
| W2 | ✘ (5) | ✘ (5) | ✘ (5) | ✘ alle; crit. 2 ook bij `SIGMA_M` +25, `BETA_M` +25, `P_OFF` −25 | ✘ alle (5); bij `SIGMA_M` +25 ook crit. 2 | ✘ |
| W1+risico | ✘ (5) | ✘ (5) | ✘ (2, 5) | als W1 | als W1 | ✘ |
| W2+risico | ✘ (5) | ✘ (5) | ✘ (5) | als W2 | als W2 | ✘ |

Foute voorstellen (aantal):

| set | W1 | W2 | W1+risico | W2+risico |
|---|---|---|---|---|
| A (bank) | 6 | 5 | 6 | 5 |
| B (gpx-a) | 7 | 1 | 7 | 1 |
| C (gpx-b) | 17 | 9 | 16 | 9 |
| D bank, ± 25 % | 5–13 | 4–12 | 5–13 | 4–12 |
| D bank, ± 50 % | 5–33 | 4–30 | 5–33 | 4–30 |
| D gpx-b, ± 25 % | 12–34 | 4–21 | 11–33 | 4–20 |
| D gpx-b, ± 50 % | 6–66 | 4–49 | 5–65 | 3–48 |

- Een ruimere `SIGMA_M` of `BETA_M` laat het aantal snel oplopen: gpx-b `SIGMA_M` +50 % geeft 66 (W1) en 49 (W2); `BETA_M` +50 % 29 en 19.
- De route eerst op het wegennet leggen (W2) halveert ongeveer de fouten op de getekende route, maar haalt ze niet naar 0.
- Op A komen de fouten uit Rotterdam (W1 5, W2 4) en Drouwenerzand (1 en 1). Op B vooral uit speeltuin (W1 6).

**Antwoord: ✘.** Net als in ronde 5 faalt het op criterium 5. W2 lost het vals-probleem van de getekende route grotendeels op (C: crit. 2
wel gehaald), maar er blijven foute voorstellen.

## Regel (II): W3 als steun voor m1
Regel: W3 (± risico) heeft 0 foute voorstellen op A, B, C en alle sets van D (ook ± 50 %), **en** mist minder dan `c+ m1` op A, B en C.

| set | `c+ m1` gemist % | W3 gemist % | W3+risico gemist % | fout W3 / W3+risico | crit. 1–6 W3 | achteraf s (150 × 4 h) `c+ m1` → W3 |
|---|---|---|---|---|---|---|
| A (bank) | 1,18 (1,08–1,27) | 1,04 (0,95–1,14) | 0,44 (0,38–0,49) | 0 / 0 | ✔ ✔ ✔ ✔ ✔ ✔ | 1,7 → 30,1 |
| B (gpx-a) | 0,07 (0,04–0,10) | 0,07 (0,04–0,10) | 0,07 (0,04–0,10) | 0 / 0 | ✔ ✔ ✔ ✔ ✔ ✔ | 5,0 → 46,8 |
| C (gpx-b) | 0,94 (0,86–1,02) | 0,91 (0,83–0,99) | 0,29 (0,25–0,32) | 0 / 0 | ✔ ✔ ✔ ✔ ✔ ✔ | 1,9 → 26,7 |
| D bank (12 sets) | – | 1,04–1,06 | 0,43–0,45 | 0 / 0 | – | – |
| D gpx-b (12 sets) | – | 0,91–0,92 | 0,29–0,30 | 0 / 0 | – | – |

**Hoe groot is "minder"?** Exacte aantallen gemiste checkpoints (alle wandelingen die tellen opgeteld):

| set | gelopen checkpoints | `c+ m1` gemist | W3 gemist | verschil |
|---|---|---|---|---|
| A | 109.440 | 1286 | 1143 | 143 minder (−11 %) |
| B | 144.420 | 105 | 102 | **3 minder** (−3 %) |
| C | 142.300 | 1337 | 1292 | **45 minder** (−3 %) |

- De regel zegt "minder", niet "duidelijk minder". De regel is dus geslaagd.
- Op A is het verschil duidelijk. Op C is het klein en de intervallen overlappen. Op B is het verschil 3 checkpoints op ruim 144.000; op twee
  decimalen staat er 0,07 tegen 0,07 % (−90,2 % tegen −89,9 % ten opzichte van `uit`).
- Het grootste deel van de winst komt al uit m1: van `uit` naar `c+ m1` gaat gemist op A van 4,53 naar 1,18 %, W3 haalt daar nog 0,13 pp af.
- W3+risico mist veel minder (A 0,44, C 0,29 %), maar dat komt vooral door de risicostraal live, niet door m2. Een eerlijke vergelijking
  met m1 is W3 zonder risico. Ter vergelijking: `risico+ m1` (risicostraal plus m1, zonder m2) gaf in ronde 5 op de bank al 0,56 %
  (`2026-12-07-voorstellen-controle.md`); W3+risico haalt daar op A nog 0,12 pp af.
- W3 is achteraf **9 tot 18 keer trager** dan m1 (A 30,1 tegen 1,7 s; B 46,8 tegen 5,0 s; C 26,7 tegen 1,9 s, voor 150 patrouilles van
  4 uur). Bijna alle tijd zit in m2 achteraf (A 27,7 s); de m1-kans zelf kost 0,7–1,9 s. Criterium 4 blijft ruim gehaald.
- W3 hangt bijna niet af van de HMM-parameters: over alle 24 sets van D beweegt gemist hoogstens 0,02 pp. Dat past bij het idee: m1
  beslist, m2 vult alleen aan waar m1 het eens is.
- "Afgekeurd terwijl gelopen" (crit. 6): W3 1,76 % op A, 0,04 % op B, 1,48 % op C (`c+ m1`: 1,81 / 0,04 / 1,59 %).

**Antwoord: ✔.**

## De route op het wegennet en het gewone afstrepen (`uit` tegen `uit-weg`)
| set | checkpoints (som per gebied) `uit` → `uit-weg` | gemist % `uit` → `uit-weg` | vals per 100 | afgekeurd terwijl gelopen % | crit. 1–6 `uit-weg` |
|---|---|---|---|---|---|
| A (bank, ware route) | 157 → 156 | 4,53 → 4,39 (−3 %) | 0,22 → 0,25 | 3,96 → **5,15** | ✘ ✔ ✔ ✔ ✔ ✘ |
| B (gpx-a) | 202 → 207 | 0,72 → **1,01** (+40 %) | 0,47 → 0,34 | 0,04 → 0,04 | ✘ ✔ ✔ ✔ ✔ ✔ |
| C (gpx-b, getekend) | 203 → 162 | 3,46 → **4,13** (+19 %) | 0,23 → 0,19 | 4,35 → 5,00 | ✘ ✔ ✘ ✔ ✔ ✔ |

Per gebied, set C (getekende route; ware route: 157 checkpoints):

| gebied | checkpoints getekend → op wegennet (echt) | afwijking van de getekende lijn mediaan / p95 / max (m) | gemist % `uit` → `uit-weg` |
|---|---|---|---|
| abcoude | 32 → 30 (25) | 4,5 / 7,9 / 8,6 | 1,34 → 1,63 |
| veluwe | 24 → 20 (21) | 4,0 / 6,8 / 9,4 | 3,17 → 2,00 |
| ginkel | 24 → 23 (23) | 4,0 / 6,5 / 8,5 | 3,51 → 2,66 |
| krimpenerwaard | 19 → 20 (20) | 3,8 / 7,3 / 10,1 | 0,09 → 0,82 |
| zuid-limburg | 20 → 21 (21) | 4,3 / 7,9 / 10,7 | 3,78 → 4,01 |
| rotterdam | **55 → 25** (25) | 3,2 / 7,0 / 8,8 | 5,32 → **13,51** |
| drouwenerzand | 29 → 23 (22) | 3,2 / 7,3 / 9,4 | 4,58 → 4,49 |

- **Waarom gaf de getekende route meer checkpoints?** (Taak 11) Vooral door de zijwaartse verschuiving van ± 4,5 m, niet door
  Douglas-Peucker: de verschoven lijn kruist apart getekende fietspaden en stoepen naast de rijbaan, en telt zo hetzelfde kruispunt dubbel.
  In Rotterdam liggen 39 van de 55 getekende checkpoints binnen 12 m van een echt checkpoint, terwijl er maar 25 echte zijn.
- **Op het wegennet** valt het meeste weg: totaal 203 → 162 (echt 157), Rotterdam 55 → 25. Maar in Rotterdam legt de map-matching de lijn
  op een paar plekken op het parallelle fiets- of voetpad (4 extra, 5 echte checkpoints weg). Daar stijgt gemist van 5,32 naar 13,51 %.
- Op B komt de stijging vooral van **komoot** (5 → 9 checkpoints; afwijking p95 18,9 m, max 21,3 m): gemist 0,05 → 49,02 %. Op A
  (route ligt al op de weg) verandert het aantal bijna niet (157 → 156), maar Rotterdam gaat van 14,12 naar 24,38 % afgekeurd terwijl gelopen.
- **Conclusie:** de route op het wegennet leggen helpt het gewone afstrepen niet. Het haalt dubbele checkpoints weg, maar kost elders
  gelopen checkpoints. Niet doen in de app zoals het nu is.

## Gevoeligheid (set D, samengevat)
- `uit ∪ m2 live60` (live, zonder voorstel) haalt op de bank criterium 2 niet bij `SIGMA_M` +25/+50, `BETA_M` +25/+50 en `P_OFF` −25/−50,
  net als in ronde 5. Op gpx-b haalt hij criterium 2 alleen bij `SIGMA_M` −50 % (en daar faalt criterium 6).
- W1/W2: zie de tabel bij regel (I): meer foute voorstellen bij grotere `SIGMA_M` en `BETA_M` en bij kleinere `P_OFF`.
- W3 en W3+risico: overal 0 fout en vrijwel dezelfde gemist-cijfers (zie regel (II)).

## Beperkingen
- Alles is simulatie: ruis, looppaden en de getekende route zijn modellen. Er zijn **geen echte proefloopdata**.
- 0 foute voorstellen betekent niet "nooit fout": met de regel van drie is het foutpercentage per niet-gelopen checkpoint ≤ ~0,07 %.
- B rust vooral op twee lange routes (speeltuin, demo). `route-rte.gpx` doet niet mee (0 checkpoints).
- De winst van W3 boven m1 is op B en C klein. Bij echte data kan die winst ook wegvallen.
- De code-commit in de JSON is die van het wegschrijven, niet van de start (zie "Welke code draaide"); de gebruikte code bleef voor deze
  simulatie gelijk.

## Advies
- **Regel (II) is geslaagd.** Volgens het protocol komt **"W3 als steun voor m1"** als plan in de volgende ronde, **ter goedkeuring van de
  gebruiker**. In ronde 6 wordt niets aan het wegennet gebouwd.
- Weeg bij die keuze eerlijk af: W3 voegt weinig toe boven m1 (A −143, B −3, C −45 gemiste checkpoints), kost achteraf 9–18× de rekentijd
  en vraagt de HMM-code in de app. Een redelijke keuze is ook: niet bouwen en eerst echte proefloopdata verzamelen.
- W1/W2 (wegennet-hits als voorstel) niet bouwen: altijd foute voorstellen.
- De route niet automatisch op het wegennet leggen: het gewone afstrepen wordt er slechter van.
