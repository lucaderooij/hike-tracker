# Onderzoek O10 — andere mogelijkheden dan beter rekenen (ronde 4, taak 10, H4)

**Vraag:** welke andere aanpak geeft meer nauwkeurigheid dan beter rekenen (HMM uit taak 8, achteraf uit taak 9), en wat kost die
(geld, werk voor leiding en patrouille, privacy, techniek)?

## Kort antwoord
- **Geen van de twee gemeten opties haalt de meetlat.** Twee telefoons per patrouille geeft 11–23 % minder gemist (eis: ≥ 25 %), en de beste
  variant (`mix samen`) streept ook vaker vals af. Kalibratie bij de start meet de fout van de telefoon goed (T4 ≈ 2, T5 ≈ 0,5), maar
  verandert met `uit` bijna niets: in productie telt de gemelde nauwkeurigheid alleen mee in drempels (welke fixes meetellen, startmarge, routematch), niet in de afstreepstraal.
- **Beter rekenen wint ruim.** Taak 9 (live `uit` + achteraf-voorstellen van een Kalman-smoother, c+ m1): 4,53 → 1,18 % gemist bij gelijke
  vals (0,22 per 100). Taak 8 (`hmm+gang+offroad live60`): 1,23 % gemist, vals 0,22. Een tweede telefoon komt niet verder dan 3,48 %.
- **Top 3** (zie onder): 1) achteraf-voorstellen uit taak 9 (geen nieuwe hardware of handelingen); 2) QR-code bij start/finish en bij
  opdrachtposten (zeker), met afstrepen op verblijf als te toetsen hypothese; 3) checklist/telefooncheck (taak 2) en, alleen als een patrouille toch twee telefoons heeft,
  beide laten meesturen. Opties 5, 6 en 7 niet doen.

## Opties 1 en 2: gemeten op de simulatiebank (volle set)
- **Run:** commit 320f7aa + deze prototypes (niet-gecommit tijdens de run), `node scripts/onderzoek/andere-bank.js --werkers 6 --json t10/vol.json`;
  7 gebieden × 8 paden × 20 seeds × 5 klassen = 5600 runs, 5400 tellen mee (Ginkel pad 8 en Zuid-Limburg pad 3 bestaan niet); 8848 s.
  Halverwege is de run teruggezet naar 4 van de 6 kernen op lage prioriteit; dat raakt alleen de looptijd, niet de cijfers.
  Ruwe JSON: `<scratchpad>/t10/vol.json`; tabellen: `node scripts/onderzoek/andere-rapport.js t10/vol.json --meting t10/meting.json`.
- **Eerlijke vergelijking:** elke variant krijgt de fixes van telefoon 1 met dezelfde seed als de referentie; telefoon 2 heeft eigen ruis
  (seed + 1000). Gemist, vals en klokstart komen uit dezelfde `meet()`/`compact()` (adapter van taak 8; test: een triviale variant geeft exact
  de telling van de bank). De grondwaarheid hangt alleen af van het ware pad.
- **Vooraf vastgelegd** (DECISIONS, vóór de run): X = 25 m; paren `gelijk` (zelfde klasse), `mix` (T1+T4, T2+T3, T3+T5, T4+T1, T5+T3),
  `gedeeld` (zelfde klasse, ρ = 0,5 gedeelde fout); samenvoegen `samen` (beide stromen), `liegt` (bij onenigheid > X valt de fix met de
  slechtste gemelde nauwkeurigheid weg), `gem` (gewogen gemiddelde, bij onenigheid de liegt-regel). Kalibratie: 60 s stilstaan op het
  startpunt, factor = 68e percentiel afstand tot het startpunt ÷ mediaan gemelde nauwkeurigheid, begrensd op [0,5; 3], minimaal 20 fixes.

### Meetlat (totaal, alle klassen)
Criterium 1: gemist ≥ 25 % lager · 2: vals niet hoger (95 %-interval) · 3: T1/T2 ≤ 0,5 pp slechter · 4: live ≤ 5 ms per fix.

| variant | gemist % | Δ gemist (pp, 95 %) | relatief | vals /100 | Δ vals (per 100, 95 %) | T1/T2 Δ gemist / Δ vals (pp) | ms/fix | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| uit (referentie, 1 telefoon) | 4,53 | – | – | 0,22 | – | – | 0,310 | – | – | – | ✔ |
| aan (ter vergelijking) | 3,89 | −0,64 (−0,71 tot −0,57) | −14 % | 0,04 | −0,18 (−0,35 tot −0,00) | −0,34 / 0,00 | 0,290 | ✘ | ✔ | ✔ | ✔ |
| gelijk samen | 3,66 | −0,88 (−0,97 tot −0,78) | −19 % | 0,29 | +0,07 (−0,03 tot 0,17) | −0,26 / 0,00 | 0,175 | ✘ | ✔ | ✔ | ✔ |
| gelijk liegt | 3,77 | −0,76 (−0,85 tot −0,68) | −17 % | 0,11 | −0,11 (−0,31 tot 0,09) | −0,22 / 0,00 | 0,179 | ✘ | ✔ | ✔ | ✔ |
| gelijk gem | 3,76 | −0,78 (−0,87 tot −0,69) | −17 % | 0,09 | −0,13 (−0,32 tot 0,05) | −0,34 / 0,00 | 0,279 | ✘ | ✔ | ✔ | ✔ |
| mix samen | 3,48 | −1,06 (−1,16 tot −0,95) | −23 % | 0,43 | +0,20 (0,00 tot 0,40) | −0,55 / +0,22 | 0,174 | ✘ | ✘ | ✔ | ✔ |
| mix liegt | 3,70 | −0,83 (−0,92 tot −0,74) | −18 % | 0,29 | +0,07 (−0,03 tot 0,17) | −0,25 / 0,00 | 0,169 | ✘ | ✔ | ✔ | ✔ |
| mix gem | 3,90 | −0,63 (−0,72 tot −0,54) | −14 % | 0,25 | +0,02 (−0,02 tot 0,07) | −0,15 / 0,00 | 0,300 | ✘ | ✔ | ✔ | ✔ |
| gedeeld gem (ρ = 0,5) | 4,02 | −0,52 (−0,60 tot −0,44) | −11 % | 0,04 | −0,18 (−0,38 tot 0,03) | −0,26 / 0,00 | 0,299 | ✘ | ✔ | ✔ | ✔ |
| kalib | 4,57 | +0,03 (−0,00 tot 0,07) | +1 % | 0,22 | +0,00 (0,00 tot 0,00) | −0,07 / 0,00 | 0,310 | ✘ | ✔ | ✔ | ✔ |
| kalib aan | 3,92 | −0,61 (−0,69 tot −0,54) | −14 % | 0,07 | −0,16 (−0,31 tot 0,00) | −0,33 / 0,00 | 0,303 | ✘ | ✔ | ✔ | ✔ |

**Ter vergelijking (beter rekenen):** taak 8 `hmm+gang+offroad live60` 1,23 % / 0,22 (−73 %, ✔✔✔✔); taak 9 `c+ m1` 1,18 % / 0,22
(−74 %, ✔✔✔✔); taak 9 `a+ m1` 0,75 % / 0,04.

**Rekentijd** (criterium 4): gemeten apart, één thread, rustige machine, op lage prioriteit (`laag.mjs`): `node scripts/onderzoek/andere-meting.js`
(gebieden × pad 1–8, seed 1, T3; mediaan ms per ontvangen fix; `t10/meting.json`). Niet uit de bank (die draaide halverwege op 4 kernen).
Alle varianten ≤ 0,31 ms (max 0,82 ms). Bij `samen` en `liegt` is de tijd per fix lager, maar krijgt de server ± 2× zoveel fixes per patrouille: de kosten per hike verdubbelen ongeveer.

### Per telefoonklasse (gemist % / vals per 100)
| klasse | uit | aan | gelijk samen | gelijk gem | mix samen | mix liegt | gedeeld gem | kalib | kalib aan |
|---|---|---|---|---|---|---|---|---|---|
| T1 | 3,8 / 0,0 | 3,7 / 0,0 | 3,8 / 0,0 | 3,6 / 0,0 | 3,9 / 0,0 | 3,9 / 0,0 | 3,7 / 0,0 | 3,8 / 0,0 | 3,7 / 0,0 |
| T2 | 4,3 / 0,0 | 3,8 / 0,0 | 3,8 / 0,0 | 3,8 / 0,0 | 3,2 / 0,4 | 3,8 / 0,0 | 4,0 / 0,0 | 4,2 / 0,0 | 3,8 / 0,0 |
| T3 | 6,2 / 1,0 | 4,3 / 0,1 | 3,4 / 1,2 | 4,3 / 0,3 | 3,3 / 1,0 | 3,6 / 1,0 | 5,0 / 0,1 | 6,4 / 1,0 | 4,5 / 0,3 |
| T4 | 4,3 / 0,1 | 4,3 / 0,1 | 3,8 / 0,2 | 3,7 / 0,1 | 3,7 / 0,1 | 3,8 / 0,1 | 3,9 / 0,1 | 4,1 / 0,1 | 3,8 / 0,0 |
| T5 | 4,0 / 0,0 | 3,4 / 0,0 | 3,4 / 0,0 | 3,3 / 0,0 | 3,4 / 0,6 | 3,5 / 0,3 | 3,6 / 0,0 | 4,3 / 0,0 | 3,8 / 0,0 |

Bij budgettelefoons (T3) geeft het realistische geval met gedeelde fout (`gedeeld gem`) −20 % (4,97 tegen 6,20; criterium 1 ✘). Alleen met
onafhankelijke fouten haalt een tweede telefoon daar de 25 % (−31 tot −48 %); `aan` alleen haalt bij T3 ook al −31 %.

Per gebied valt de winst van twee telefoons op in Zuid-Limburg (holle wegen: 3,9 → 0,6–2,0 % gemist, −49 tot −85 %) en op de Veluwe
(`gelijk gem` 2,9 → 1,9 %, −34 %). In Rotterdam (hoogbouw) helpt het nauwelijks en stijgt vals bij `samen`.

**Vals-cijfers rusten op weinig gebeurtenissen:** 2 tot 19 valse afstrepingen op 4470 niet-gepasseerde checkpoints per variant
(bv. `gelijk samen` tegen `gelijk liegt`: 0,29 → 0,11 per 100 = 13 tegen 5). Kleine verschillen in vals zijn dus onzeker.

### Per omgeving (gemist % / vals per 100)
| omgeving | uit | aan | gelijk samen | gelijk gem | mix samen | gedeeld gem | kalib |
|---|---|---|---|---|---|---|---|
| abcoude | 0,2 / 0,0 | 0,2 / 0,0 | 0,2 / 0,0 | 0,2 / 0,0 | 0,2 / 0,0 | 0,2 / 0,0 | 0,2 / 0,0 |
| veluwe | 2,9 / 0,0 | 2,0 / 0,0 | 2,6 / 0,0 | 1,9 / 0,0 | 2,4 / 0,0 | 2,2 / 0,0 | 2,9 / 0,0 |
| ginkel | 3,2 / 0,0 | 2,8 / 0,0 | 2,8 / 0,0 | 2,8 / 0,0 | 2,7 / 0,0 | 3,0 / 0,0 | 3,2 / 0,0 |
| krimpenerwaard | 1,0 / 0,0 | 1,0 / 0,0 | 1,0 / 0,0 | 1,0 / 0,0 | 1,0 / 0,0 | 1,0 / 0,0 | 1,0 / 0,0 |
| zuid-limburg | 3,9 / 0,0 | 1,6 / 0,0 | 0,8 / 0,2 | 1,0 / 0,0 | 0,6 / 0,3 | 2,0 / 0,2 | 3,8 / 0,0 |
| rotterdam | 14,9 / 1,9 | 14,5 / 0,4 | 13,4 / 2,3 | 14,3 / 0,8 | 12,6 / 3,2 | 14,5 / 0,2 | 15,1 / 1,9 |
| drouwenerzand | 3,9 / 0,0 | 3,1 / 0,0 | 2,8 / 0,0 | 3,0 / 0,0 | 2,8 / 0,0 | 3,3 / 0,0 | 3,9 / 0,0 |

In de hoogbouw (Rotterdam) helpt een tweede telefoon nauwelijks: beide telefoons zien dezelfde gevels, en een extra spoor geeft ook extra
valse treffers.

### Optie 1 — twee telefoons: antwoord
- **Winst:** −14 tot −23 % gemist met onafhankelijke fouten; met een realistische gedeelde fout (ρ = 0,5) maar −11 %. Twee telefoons op
  dezelfde plek zien grotendeels dezelfde fout (boomkruin, gevel), dus de werkelijke winst ligt eerder bij `gedeeld` dan bij `gelijk`.
- **Liegende telefoon herkennen:** de twee waren het in 2,3–2,7 % van de meetmomenten oneens (> 25 m; bij ρ = 0,5: 0,6 %). De regel
  "slechtst gemelde valt weg" haalt vals omlaag (gelijk: 0,29 → 0,11 per 100), maar herkent een telefoon die te optimistisch meldt (T4)
  niet: die meldt juist de béste nauwkeurigheid. Met twee telefoons kun je niet zien wíe liegt, alleen dát ze het oneens zijn.
- **Kosten:** een tweede telefoon per patrouille met app, GPS aan en accu vol (veel pubers hebben er een, maar niet elke patrouille wil
  er twee laten meesturen); 2× zoveel locaties naar de server; leiding moet een tweede telefoon per patrouille koppelen. Accu: per
  telefoon gelijk aan nu.
- **Advies:** niet als eis. Wel mogelijk maken als gratis extra als het bouwen goedkoop is (de server accepteert nu één telefoon per patrouille;
  koppelen van een tweede vraagt ± 1–2 dagen werk). Niet vóór de achteraf-voorstellen van taak 9.

### Optie 2 — kalibratie bij de start: antwoord
- **De factor zelf klopt:** mediaan T1–T3 ≈ 1,0 (p10–p90 0,74–1,35), T4 2,06 (1,47–2,72), T5 0,51 (in 47,5 % begrensd op 0,5).
  Eén minuut is wel kort: de GPS-fout hangt ± 30 s samen, dus een minuut geeft maar ± 2 onafhankelijke metingen (spreiding 0,74–1,35 bij een telefoon die eerlijk meldt).
- **Effect op afstrepen:** nihil tot negatief. `kalib` +1 % gemist (T5 +7 %: meer slechte fixes tellen mee), T4 −4 %. Met `aan`
  (straal hangt af van de gemelde nauwkeurigheid) evenveel als `aan` zonder kalibratie (−14 %). T1/T2 niet slechter (criterium 3 ✔).
- **Waarom:** in productie (`uit`) gebruikt de app de gemelde nauwkeurigheid alleen in drempels (maxAccuracyM, de startmarge, de tolerantie
  voor de routematch en de status "van de route"); de afstreepstraal is vast. Een betere
  nauwkeurigheidsschatting verandert dus weinig. Bij methodes die de nauwkeurigheid wél als gewicht gebruiken (HMM taak 8, Kalman taak 9) kan
  de factor helpen; dat is niet gemeten.
- **Kosten:** één minuut stilstaan bij de start (kan tijdens de uitleg), geen geld. **Advies:** niet bouwen voor het afstrepen. Hooguit later als
  invoer voor de achteraf-methode, en als bron voor de nauwkeurigheidskaart ("deze telefoon meldt te optimistisch").

## Alle opties naast elkaar
| optie | verwachte winst gemist / vals | kosten (geld) | extra handelingen | privacy | past in huidige stack | bouwschatting |
|---|---|---|---|---|---|---|
| 1 twee telefoons | −11 tot −23 % gemist (gemeten); vals gelijk, bij `mix samen` hoger | geen (eigen telefoons); 2× serververkeer | 2e telefoon mee, koppelen, opladen | 2e telefoon deelt ook locatie | ja | 1–2 dagen |
| 2 kalibratie start | ± 0 % (gemeten); vals gelijk | geen | 1 min stilstaan bij de start | geen extra | ja | 1 dag |
| 3 QR/NFC-code | op posten met code: gemist en vals ≈ 0; klokstart/finish exact; kruispunten: niets (niet gemeten) | printen, ophangen | leiding: codes plaatsen en ophalen; patrouille: scannen | geen extra | ja (QR); NFC alleen Android-Chrome | 2–3 dagen |
| 4 afstrepen op verblijf | hypothese, niet gemeten: minder gemist bij opdrachtposten met ≥ 2–3 min verblijf (bias blijft); kruispunten: niets | geen | geen (posten markeren) | geen extra | ja | 1–2 dagen |
| 5 leiding als referentie | niet te meten op de bank; in een webapp naar verwachting klein of negatief (browser geeft alleen posities; andere chips, filters en plekken) | geen | leiding op vaste plek met app aan | leiding deelt locatie (bestaat al) | ja, maar zinloos zonder ruwe metingen | 3–5 dagen |
| 6 native schil (TWA/Capacitor) | TWA: niets; Capacitor: minder gaten op de achtergrond, fout per fix ± gelijk (literatuur, niet gemeten) | Apple € 99/jaar, Google $ 25 | app installeren i.p.v. link | achtergrondlocatie: extra toestemming | **nee** (nieuwe dependencies) | weken + onderhoud |
| 7 ruwe GNSS | mogelijk meters beter op Android-topmodellen (literatuur); iPhone niet | als 6 | als 6 | als 6 | **nee** | maanden |
| *ter vergelijking: taak 9 c+ m1* | −74 % gemist, vals gelijk (gemeten) | geen | leiding keurt voorstellen goed na de hike | geen extra | ja | zie taak 9 |
| *ter vergelijking: taak 8 hmm live60* | −73 % gemist, vals gelijk (gemeten) | geen | geen | geen extra | ja | zie taak 8 |

## Top 3 (tegen wat taak 8 en 9 al halen)
De vraag was: is er iets béter dan beter rekenen? **Nee.** Geen enkele andere mogelijkheid komt in de buurt van −73/−74 %. De top 3
is daarom wat het rekenen aanvult:
1. **Achteraf-voorstellen (taak 9) / HMM (taak 8) bouwen** — de grootste winst, geen extra werk voor patrouilles, past in de stack.
2. **QR-code bij start en finish en bij opdrachtposten** — zeker afstrepen en starten precies daar waar rekenen het moeilijkst is
   (klok, posten in het bos of tussen flats); goedkoop en past in de stack. Niet voor gewone kruispunten (te veel werk vooraf).
   Daarnaast, als **hypothese** om eerst op de bank te toetsen: afstrepen op verblijf (≥ 2–3 min) bij opdrachtposten; de winst is niet gemeten.
3. **Telefooncheck (taak 2) en, waar het vanzelf kan, een tweede telefoon** — een tweede telefoon helpt vooral bij budgettelefoons (T3 −20 % met gedeelde fout; alleen met onafhankelijke fout −31 tot −48 %),
   maar niet genoeg over alles en kost handelingen; alleen bouwen als het goedkoop mee kan.
Niet doen: kalibratie bij de start (geen effect), leiding als referentie (zinloos zonder ruwe metingen), native schil en ruwe GNSS
(andere stack, veel werk, winst onzeker).

## Beperkingen
- Telefoon 2 krijgt de ware positie van moment t maar de tijd t + 1 s (± 1 m verschil bij wandeltempo). Hij meet op dezelfde momenten en verstuurt op dezelfde momenten als telefoon 1. Werkelijke gaten (één telefoon in de
  tas) zijn niet gesimuleerd; dat zou twee telefoons iets gunstiger maken.
- De gedeelde fout (ρ = 0,5) is een aanname; echte gedeelde fout is niet gemeten.
- De nauwkeurigheid van het gewogen gemiddelde (1/√(1/a1²+1/a2²)) neemt onafhankelijke fouten aan; bij `gedeeld` (ρ = 0,5) is die te zeker.
- Kalibratie op het startpunt: de bank neemt aan dat het startpunt exact bekend is en dat de telefoon daar stilstaat.
- Bekende beperkingen van de bank: Rotterdam maar 11 % hoogbouw langs de route; T1/T2 klokstart 100 %; ruisbronnen deels aanname.
- Opties 3–7 zijn niet gemeten. Echte hikes niet gebruikt: er is maar één telefoon per patrouille en geen kalibratieminuut.

## Opties 3–7: beoordeeld met bronnen

### 3. QR- of NFC-code op een checkpoint, of bij start en finish
- **Wat:** de patrouille scant bij een post een code; dat streept zeker af (of start/stopt de klok).
- **Winst:** voor de checkpoints mét code: gemist en vals bijna 0 (de scan is het bewijs). Voor de klok: start en finish exact.
  Voor de vele kruispunt-checkpoints zonder code verandert niets. Niet gemeten op de bank (de bank kent geen handelingen).
- **Techniek:** QR kan al met de huidige stack (de app maakt al QR-codes met `qrcode`; scannen kan met de camera van de telefoon via een link
  naar de app). Web NFC werkt alleen in Chrome op Android, niet in Safari op de iPhone (MDN: "Limited availability", niet Baseline) → voor
  iPhone-patrouilles alleen QR.
- **Kosten:** codes printen en ophangen vóór de hike, weghalen erna; patrouille moet stoppen en scannen. Kans dat een code wordt
  weggehaald of gedeeld (foto van de code) — dan is de scan geen bewijs meer. Een code per post met een geheime sleutel per hike beperkt dat.
- **Privacy:** geen extra gegevens.
- **Bron:** MDN, Web NFC API (nagekeken 2026-12-06). Verder geen bron nodig: bestaande eigen techniek.

### 4. Afstrepen op verblijf (stilstaan bij een opdracht-checkpoint)
- **Wat:** bij een opdrachtpost staat de patrouille minuten stil. Veel fixes op één plek → het gemiddelde ligt veel dichter bij de echte plek
  dan één fix (ruis middelt uit; bias niet).
- **Winst:** alleen voor opdracht-checkpoints, die in onze hikes in de minderheid zijn. **Hypothese, niet gemeten:** minder gemist als de patrouille
  ≥ 2–3 minuten blijft, maar niet 0: de langzame bias (± 5 min) middelt niet uit, en onder `uit` levert zo'n verblijf al veel fixes op; vals blijft laag zolang de verblijfsplek > 35 m van een ander checkpoint ligt. Kruispunt-checkpoints (waar het meeste
  gemist wordt) hebben er niets aan. De bank meet dit niet apart (stops op de looppaden zijn kort); niet gemeten.
- **Techniek:** past in de stack (een regel in `server/`, zoals de bestaande afstreepregel); de 60 s-kalibratie hieronder laat zien dat
  1 minuut stilstaan door de samenhang van de GPS-fout in de tijd maar ± 2 onafhankelijke metingen geeft. Minimaal 2–3 minuten verblijf.
- **Kosten:** geen geld, geen extra handelingen. Leiding markeert opdrachtposten (bestaat al als soort checkpoint? zo niet: één veld).
- **Privacy:** geen extra gegevens.
- **Bron:** geen literatuur nagekeken; dit volgt uit het ruismodel van de bank (samenhang 30 s, bias 300 s) en uit optie 2 hieronder.

### 5. Leiding op posten als referentie (differentiële correctie)
- **Wat:** een stilstaande leidingtelefoon op een bekende plek meet zijn eigen fout; die fout trekken we af van patrouilles in de buurt.
- **Literatuur:** echte differentiële correctie tussen telefoons werkt op **ruwe metingen** (pseudoranges per satelliet), niet op de
  posities die de browser geeft. Onderzoek naar samenwerkende telefoons (JRC, Politecnico di Torino, SmartCoop/ENAC) meldt volgens de zoeksamenvattingen (niet nagekeken) winst van ± 3 m
  of ± 40 % — maar met ruwe GNSS-gegevens, native apps en dezelfde satellieten. Ook verschillen telefoons onderling sterk (chip,
  antenne, firmware), zodat de fout van telefoon A niet die van telefoon B is. Alleen de zoekresultaten en samenvattingen gezien; de artikelen zelf **niet nagekeken**.
- **De bank kan optie 5 niet meten:** hij modelleert geen differentiële correctie (de ρ-variant van optie 1 zegt hier niets over; meer gedeelde
  fout maakt aftrekken juist effectiever). Het oordeel rust op wat is nagekeken: de browser geeft alleen posities, geen ruwe metingen; de
  leidingtelefoon heeft een andere chip en ander filter en staat op een andere plek (multipath hangt af van de precieze plek). Hoe groot de
  gedeelde fout tussen een post en een patrouille op 200 m is, weten we niet; een correctie kan helpen of schaden.
- **Kosten:** leiding moet op vaste, bekende plekken staan met de app open; meer werk, en de app vraagt nieuwe logica.
- **Privacy:** locatie van leiding wordt al gedeeld ("Deel mijn locatie"); geen nieuwe soort gegevens.
- **Oordeel:** niet doen in de webapp. Alleen zinvol samen met optie 7 (native, ruwe metingen).

### 6. Native app-schil (TWA of Capacitor)
- **TWA (Trusted Web Activity):** opent de webapp in Chrome binnen een Android-app. De pagina krijgt daarmee **geen** native functies:
  de app en de webinhoud delen alleen gegevens via URL's (Chrome for Developers, nagekeken). Locatie op de achtergrond verandert dus
  niet. TWA lost ons probleem niet op.
- **Capacitor:** echte native schil. De standaard Geolocation-plugin ondersteunt **geen** locatie op de achtergrond (Capacitor-docs,
  nagekeken); daarvoor is een extra (community-)plugin nodig. Android beperkt locatie op de achtergrond voor apps sterk
  ("a few times an hour"), tenzij met een voorgrondmelding (Android Developers, battery, nagekeken). De Fused Location Provider combineert
  GPS, wifi, gsm en bewegingssensoren — in de stad of het bos kan dat betere posities geven dan alleen GPS, maar Chrome op Android
  gebruikt voor de webpagina al dezelfde locatiediensten van het systeem; hoeveel winst er overblijft is **niet gemeten** en uit de bronnen niet te halen.
- **Winst:** vooral **minder gaten** (telefoon in de zak, scherm uit), niet een kleinere fout per fix. Gaten zijn op de bank niet de
  grootste bron van gemist (de verzendgaten in het bos worden al opgevangen door de buffer).
- **Kosten:** verandert de stack en de dependencies (Capacitor + plugin, Android Studio, voor iOS Xcode en een Apple-ontwikkelaarsaccount
  € 99/jaar; Google Play eenmalig $ 25). Patrouilles moeten een app installeren in plaats van een link openen. Grote bouwklus en
  blijvend onderhoud (store-regels, OS-updates). **Past niet in de huidige stack.**
- **Privacy:** een app met achtergrondlocatie vraagt extra toestemming en een Play-verklaring; meer verantwoordelijkheid.

### 7. Ruwe GNSS-metingen (alleen native, Android)
- **Literatuur:** ruwe metingen zijn verplicht vanaf Android 10; > 90 % van de Android-telefoons heeft ze; veel topmodellen ondersteunen
  L1 en L5 (twee frequenties), sommige ook draaggolffase (Android Developers, Raw GNSS measurements, nagekeken). Met eigen verwerking
  (en correcties) zijn betere posities dan de standaardpositie mogelijk; de Google Smartphone Decimeter Challenge laat zien dat
  dit onderzoeksniveau is (zelfde pagina; de uitslagen zelf **niet nagekeken**).
- **Beperkingen:** alleen Android, alleen native; iPhones hebben geen ruwe metingen (niet nagekeken in een Apple-bron; algemeen bekend). Velden
  verschillen per chip. Dit is een specialistisch project (GNSS-rekenwerk, correctiedata ophalen), ver buiten de omvang van dit project.
- **Kosten:** als optie 6 plus maanden werk aan GNSS-verwerking. **Past niet in de huidige stack.**
- **Privacy:** als optie 6.

## Bronnen
- MDN, *Web NFC API* — https://developer.mozilla.org/en-US/docs/Web/API/Web_NFC_API (nagekeken 2026-12-06)
- Chrome for Developers, *Trusted Web Activity* — https://developer.chrome.com/docs/android/trusted-web-activity (nagekeken)
- Capacitor, *Geolocation API* — https://capacitorjs.com/docs/apis/geolocation (nagekeken)
- Android Developers, *Optimize location for battery* — https://developer.android.com/develop/sensors-and-location/location/battery (nagekeken)
- Android Developers, *Raw GNSS measurements* — https://developer.android.com/guide/topics/sensors/gnss (nagekeken)
- Samenwerkende telefoons (alleen zoekresultaat/samenvatting gezien, artikelen **niet nagekeken**):
  JRC121062 (https://publications.jrc.ec.europa.eu/repository/handle/JRC121062), Minetto e.a., DGNSS (https://iris.polito.it/bitstream/11583/2959227/3/Minetto-DGNSS.pdf),
  Verheyde e.a., SmartCoop (https://www.tesa.prd.fr/documents/26/verheyde-smartcoop-algorithm-improving-smartphones-position-accuracy-and-reliability-through-collaborative.pdf)
