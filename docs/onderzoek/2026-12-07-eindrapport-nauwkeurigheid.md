# Eindrapport GPS-nauwkeurigheid (ronde 4, taak 11)

**Datum:** 7 december 2026 · **Basis:** de rapporten van taak 3 en 6–10 in `docs/onderzoek/` en hun ruwe uitvoer in de scratchpad. Voor dit rapport is
de simulatiebank **niet** opnieuw gedraaid. Ontbrekende cijfers per omgeving zijn berekend uit de bestaande `vol.json` met
`scripts/onderzoek/eindtabel.js` (zie "Bronnen van de cijfers").

> **Bijgewerkt op 2026-12-07 (ronde 5, I9/P16).** Verblijf (N5), de tweede telefoon (N8) en kalibratie bij de start zijn vervallen op verzoek van de gebruiker (2026-12-07).
> Risicocheckpoints (N7) worden getoond in beheer, zonder tip om een post te zetten, met +10 m afstreepstraal bij hoog risico, standaard aan (P8).
> `scripts/onderzoek/kalibratie.js`, `scripts/onderzoek/tweeTelefoons.js` en de verblijfsmeting blijven als archief in `scripts/onderzoek/`;
> ze worden niet gebouwd (voor de verblijfsmeting is nooit een apart script geschreven; alleen de hypothese staat in dit rapport). De cijfertabellen hieronder zijn niet veranderd.

## Kort antwoord
1. **Bouw eerst het achteraf-voorstel (taak 9, `c+ m1`).** Live blijft zoals nu; na de hike stelt een Kalman-smoother aan leiding extra checkpoints voor. Gemist daalt van 4,53 % naar 1,18 %; vals afstrepen blijft gelijk. Haalt de hele meetlat.
2. **HMM over het wegennet (taak 8) is kansrijk, maar nog niet bouwen.** Live met 60 s vertraging haalt de meetlat op de bank, maar de bank is te gunstig voor een HMM. Eerst een proef met echte GPX-routes, en voorwaarden (gevoeligheid, pad 6, GPS-gaten; zie H8).
3. **Niet bouwen:** parallelle-wegencheck (taak 7), gewone HMM (te veel vals). Twee telefoons als eis en kalibratie bij de start (taak 10): vervallen op verzoek van de gebruiker (2026-12-07). Geen van deze haalt de meetlat. De ruimere straal bij risico (taak 6) haalt de meetlat ook niet, maar is toch gebouwd als instelling: +10 m bij hoog risico, standaard aan (N7, P8).
4. **Adaptief afstrepen (`gpsAdaptief`): houden, uit, achter de serverschakelaar.** Alleen haalt het de meetlat niet (−14 %). Samen met het achteraf-voorstel helpt het nog wel (0,75 % tegen 1,18 % gemist). Niet weghalen, nog niet vervangen.
5. **Live correcties weg (H3)?** Op de cijfers: nee. Weglaten kan alleen als bewuste keuze voor eenvoud.
6. **Goedkope aanvullingen:** risico tonen in beheer, QR-code bij start en finish, telefooncheck (al gebouwd in taak 2).
7. Het grootste probleem blijft hoogbouw (Rotterdam 14,9 % gemist). Daar helpt alleen beter rekenen echt: de beste varianten halen 2,3–3,0 %.

## Wat is vergeleken
- **Simulatiebank (taak 3):** 7 gebieden × 5 telefoonklassen × 8 looppaden × 20 seeds = 5600 runs; 5400 tellen mee (Ginkel pad 8 en Zuid-Limburg pad 3 bestaan niet).
  Elke variant krijgt dezelfde fixes en dezelfde grondwaarheid als de referentie.
- **Referentie `uit`:** productie nu (`gpsAdaptief` uit, met de klokstart-fix). **`aan`:** adaptief afstrepen.
- **Meetlat (M10), "beter" = alle vier:** (1) gemist ≥ 25 % lager; (2) vals niet hoger (95 %-interval); (3) eerlijk: T1/T2 hoogstens 0,5 pp slechter;
  (4) rekentijd live ≤ 5 ms per fix, achteraf ≤ 10 s per hike van 4 uur met 150 patrouilles.
- De vinkjes hieronder komen uit de rapporten zelf. Ze zijn niet opnieuw beoordeeld.

## Eén tabel: alle varianten volgens de meetlat (totaal)
Gemist in %, vals per 100 checkpoints die echt níet gepasseerd zijn. Δ = verschil met `uit` (95 %-interval). ✔/✘ = criterium 1–4.

| taak | variant | gemist % | Δ gemist (pp) | vals /100 | Δ vals | 1 | 2 | 3 | 4 | beter? |
|---|---|---|---|---|---|---|---|---|---|---|
| 3 | **uit** (referentie, productie) | 4,53 | – | 0,22 | – | – | – | – | ✔ | – |
| 3 | **aan** (`gpsAdaptief`) | 3,89 | −0,64 (−0,71 tot −0,57) | 0,04 | −0,18 (−0,35 tot 0,00) | ✘ (−14 %) | ✔ | ✔ | ✔ | nee |
| 6 | risico (+10 m bij hoog risico) | 3,61 | −0,92 (−1,01 tot −0,84) | 0,22 | 0,00 | ✘ (−20 %) | ✔ | ✔ | ✔ | nee |
| 7 | parallelCheck | 4,0 | −0,52 (−0,58 tot −0,45) | 0,2 | 0,00 | ✘ (−11 %) | ✔ | ✔ | ✔ | nee |
| 7 | parallelCheck+gang | 4,0 | −0,57 (−0,63 tot −0,50) | 0,2 | 0,00 | ✘ (−13 %) | ✔ | ✔ | ✔ | nee |
| 8 | hmm achteraf | 1,25 | (−72 %) | 15,53 | +15,30 (11,2 tot 19,4) | ✔ | ✘ | ✘ | ✘ (21 s) | nee |
| 8 | hmm live30 / live60 / live120 | 1,36 / 1,28 / 1,24 | (−70 / −72 / −73 %) | 15,50 | +15,28 | ✔ | ✘ | ✘ | ✔ | nee |
| 8 | hmm+gang achteraf | 1,10 | (−76 %) | 15,50 | +15,28 | ✔ | ✘ | ✘ | ✘ (20 s) | nee |
| 8 | hmm+gang live30 / live60 / live120 | 1,35 / 1,15 / 1,09 | (−70 / −75 / −76 %) | 15,50 | +15,28 | ✔ | ✘ | ✘ | ✔ | nee |
| 8 | hmm+gang+offroad achteraf (= taak 9 m2 achteraf) | 1,18 | (−74 %) | 0,22 | +0,00 (−0,20 tot 0,20) | ✔ | ✔ | ✔ | ✘ (28 s) | nee |
| 8 | hmm+gang+offroad live30 (= m2 live30) | 1,43 | (−68 %) | 0,22 | +0,00 (−0,20 tot 0,20) | ✔ | ✔ | ✔ | ✔ | **ja** |
| 8 | hmm+gang+offroad live60 (= m2 live60) | 1,23 | (−73 %) | 0,22 | +0,00 (−0,20 tot 0,20) | ✔ | ✔ | ✔ | ✔ | **ja** |
| 8 | hmm+gang+offroad live120 (= m2 live120) | 1,17 | (−74 %) | 0,22 | +0,00 (−0,20 tot 0,20) | ✔ | ✔ | ✔ | ✔ | **ja** |
| 8 | uit ∪ hmm+gang+offroad achteraf (= taak 9 c+ m2) | 0,51 | (−89 %) | 0,36 | +0,13 (−0,00 tot 0,27) | ✔ | ✔ (randje) | ✔ | ✘ | nee |
| 8 | uit ∪ hmm+gang+offroad live60 | 0,51 | (−89 %) | 0,36 | +0,13 (−0,00 tot 0,27) | ✔ | ✔ (randje) | ✔ | ✔ | **ja** |
| 9 | m1 achteraf (Kalman) | 2,22 | −2,32 (−2,73 tot −1,91) | 0,02 | −0,20 (−0,40 tot 0,00) | ✔ | ✔ | ✔ | ✔ (1,6 s) | ja |
| 9 | m3 achteraf (kans) | 2,00 | −2,54 (−2,91 tot −2,17) | 0,34 | +0,11 (−0,17 tot 0,39) | ✔ | ✔ | ✔ | ✔ (0,8 s) | ja |
| 9 | m4 achteraf (2 van 3) | 1,54 | −2,99 (−3,40 tot −2,59) | 0,18 | −0,04 (−0,25 tot 0,16) | ✔ | ✔ | ✔ | ✘ (30,3 s) | nee |
| 9 | **c+ m1** (live `uit` + voorstel m1) | **1,18** | −3,36 (−3,74 tot −2,98) | **0,22** | 0 extra (≤ 0,07) | ✔ | ✔ | ✔ | ✔ (1,6 s) | **ja** |
| 9 | c+ m3 | 0,99 | −3,55 (−3,93 tot −3,17) | 0,47 | +0,25 (−0,01 tot 0,51) | ✔ | ✔ (randje) | ✔ | ✔ (0,8 s) | ja |
| 9 | c+ m4 | 0,94 | −3,59 (−3,98 tot −3,21) | 0,34 | +0,11 (−0,02 tot 0,24) | ✔ | ✔ | ✔ | ✘ (30,3 s) | nee |
| 9 | c± m3 / c± m4 (ook schrappen) | 2,00 / 1,54 | als m3 / m4 achteraf | 0,34 / 0,18 | | ✔ | ✔ | ✔ | ✔ / ✘ | ja / nee |
| 9 | cK+ m1 (alleen toevoegen, kans ≥ 0,9) | 1,68 | −2,86 (−3,19 tot −2,52) | 0,22 | 0 extra (≤ 0,07) | ✔ | ✔ | ✔ | ✔ | ja |
| 9 | cK+ m3 | 1,29 | −3,24 (−3,61 tot −2,87) | 0,36 | +0,13 (−0,02 tot 0,29) | ✔ | ✔ | ✔ | ✔ | ja |
| 9 | cK+ m4 | 1,49 | −3,05 (−3,41 tot −2,69) | 0,22 | 0 extra (≤ 0,07) | ✔ | ✔ | ✔ | ✘ | nee |
| 9 | cK− m1 (ook schrappen bij kans ≤ 0,1) | 1,68 | −2,86 (−3,19 tot −2,52) | 0,11 | −0,11 (−0,24 tot 0,02) | ✔ | ✔ | ✔ | ✔ | ja |
| 9 | cK− m3 / cK− m4 | 1,29 / 1,49 | | 0,31 / 0,18 | +0,09 / −0,04 | ✔ | ✔ | ✔ | ✔ / ✘ | ja / nee |
| 9 | **a+ m1** (`aan` + voorstel m1) | **0,75** | −3,78 (−4,16 tot −3,41) | **0,04** | −0,18 (−0,35 tot 0,00) | ✔ | ✔ | ✔ | ✔ | **ja** |
| 9 | a+ m3 | 0,69 | −3,85 (−4,22 tot −3,47) | 0,34 | +0,11 (−0,17 tot 0,39) | ✔ | ✔ | ✔ | ✔ | ja |
| 10 | twee telefoons: gelijk samen | 3,66 | −0,88 (−0,97 tot −0,78) | 0,29 | +0,07 (−0,03 tot 0,17) | ✘ (−19 %) | ✔ | ✔ | ✔ | nee |
| 10 | gelijk liegt | 3,77 | −0,76 (−0,85 tot −0,68) | 0,11 | −0,11 (−0,31 tot 0,09) | ✘ (−17 %) | ✔ | ✔ | ✔ | nee |
| 10 | gelijk gem | 3,76 | −0,78 (−0,87 tot −0,69) | 0,09 | −0,13 (−0,32 tot 0,05) | ✘ (−17 %) | ✔ | ✔ | ✔ | nee |
| 10 | mix samen | 3,48 | −1,06 (−1,16 tot −0,95) | 0,43 | +0,20 (0,00 tot 0,40) | ✘ (−23 %) | ✘ | ✔ | ✔ | nee |
| 10 | mix liegt | 3,70 | −0,83 (−0,92 tot −0,74) | 0,29 | +0,07 (−0,03 tot 0,17) | ✘ (−18 %) | ✔ | ✔ | ✔ | nee |
| 10 | mix gem | 3,90 | −0,63 (−0,72 tot −0,54) | 0,25 | +0,02 (−0,02 tot 0,07) | ✘ (−14 %) | ✔ | ✔ | ✔ | nee |
| 10 | gedeeld gem (gedeelde fout ρ = 0,5) | 4,02 | −0,52 (−0,60 tot −0,44) | 0,04 | −0,18 (−0,38 tot 0,03) | ✘ (−11 %) | ✔ | ✔ | ✔ | nee |
| 10 | kalib (kalibratie bij de start) | 4,57 | +0,03 (−0,00 tot 0,07) | 0,22 | +0,00 | ✘ (+1 %) | ✔ | ✔ | ✔ | nee |
| 10 | kalib aan | 3,92 | −0,61 (−0,69 tot −0,54) | 0,07 | −0,16 (−0,31 tot 0,00) | ✘ (−14 %) | ✔ | ✔ | ✔ | nee |

Toelichting:
- "Beter?" bij c± m3 en cK− m1/m3: ja op de meetlat, maar schrappen niet doen: c± was in 97–99 % van de schrapvoorstellen fout, cK− in 2 van de 9 (taak 9).
- Bij taak 8 staat in het rapport het relatieve verschil, niet het verschil in pp; dat staat hier tussen haakjes.
- Taak 7 rapporteert gemist en vals met één decimaal.
- "Randje" bij criterium 2: het interval begint net onder 0 (−0,00 of −0,01). Volgens de regel is dat ✔, maar deze varianten strepen waarschijnlijk iets vaker vals af.
- Bij c+ m1, cK+ m1 en cK+ m4 is "0 extra" eerlijker dan een interval: precies dezelfde 10 valse afstrepingen als `uit` (van 4470). Bovengrens regel van drie: ≤ 0,07 per 100.
- Rekentijd taak 9 en 10 komt uit aparte metingen (één thread), niet uit de bank.

## Dezelfde varianten per omgeving
Gemist % / vals per 100. Bron per regel in de laatste kolom (zie "Bronnen van de cijfers"). Bij de meeste varianten is vals buiten Rotterdam 0 (soms een klein beetje in Zuid-Limburg en Drouwenerzand).
Uitzondering: `hmm` en `hmm+gang` strepen ook buiten Rotterdam veel vals af (behalve Ginkel) (9,8–24,6 per 100).

| variant | abcoude | veluwe | ginkel | krimpenerwaard | zuid-limburg | rotterdam | drouwenerzand | bron |
|---|---|---|---|---|---|---|---|---|
| uit | 0,2 / 0,0 | 2,9 / 0,0 | 3,2 / 0,0 | 1,0 / 0,0 | 3,9 / 0,0 | 14,9 / 1,9 | 3,9 / 0,0 | A |
| aan | 0,2 / 0,0 | 2,0 / 0,0 | 2,8 / 0,0 | 1,0 / 0,0 | 1,6 / 0,0 | 14,5 / 0,4 | 3,1 / 0,0 | A |
| risico | 0,2 / 0 | 2,1 / 0 | 3,2 / 0 | 1,0 / 0 | 0,8 / 0 | 13,1 / 1,9 | 3,0 / 0 | B |
| parallelCheck | 0,2 / 0 | 2,3 / 0 | 2,8 / 0 | 1,0 / 0 | 1,8 / 0 | 14,7 / 1,9 | 3,1 / 0 | C |
| parallelCheck+gang | 0,2 / 0 | 2,2 / 0 | 2,8 / 0 | 1,0 / 0 | 1,8 / 0 | 14,5 / 1,9 | 3,1 / 0 | C |
| hmm achteraf | 0,1 / 9,8 | 0,5 / 13,5 | 1,5 / 0,0 | 1,5 / 24,6 | 0,0 / 24,3 | 4,1 / 6,0 | 0,6 / 12,1 | D |
| hmm live30 | 0,1 / 9,8 | 0,9 / 13,4 | 1,7 / 0,0 | 1,5 / 24,6 | 0,2 / 24,3 | 4,1 / 6,0 | 0,6 / 12,1 | D |
| hmm live60 | 0,1 / 9,8 | 0,6 / 13,4 | 1,6 / 0,0 | 1,5 / 24,6 | 0,0 / 24,3 | 4,1 / 6,0 | 0,6 / 12,1 | D |
| hmm live120 | 0,1 / 9,8 | 0,4 / 13,4 | 1,5 / 0,0 | 1,5 / 24,6 | 0,0 / 24,3 | 4,1 / 6,0 | 0,6 / 12,1 | D |
| hmm+gang achteraf | 0,1 / 9,8 | 0,5 / 13,4 | 1,5 / 0,0 | 1,5 / 24,6 | 0,0 / 24,3 | 3,2 / 6,0 | 0,6 / 12,1 | D |
| hmm+gang live30 | 0,3 / 9,8 | 1,9 / 13,4 | 1,7 / 0,0 | 1,5 / 24,6 | 0,2 / 24,3 | 3,1 / 6,0 | 0,6 / 12,1 | D |
| hmm+gang live60 | 0,2 / 9,8 | 0,8 / 13,4 | 1,6 / 0,0 | 1,5 / 24,6 | 0,0 / 24,3 | 3,1 / 6,0 | 0,6 / 12,1 | D |
| hmm+gang live120 | 0,1 / 9,8 | 0,4 / 13,4 | 1,5 / 0,0 | 1,5 / 24,6 | 0,0 / 24,3 | 3,1 / 6,0 | 0,6 / 12,1 | D |
| hmm+gang+offroad achteraf | 0,1 / 0,0 | 0,6 / 0,0 | 1,5 / 0,0 | 1,5 / 0,0 | 0,6 / 0,0 | 3,0 / 1,7 | 0,8 / 0,2 | D |
| hmm+gang+offroad live30 | 0,3 / 0,0 | 2,1 / 0,0 | 1,6 / 0,0 | 1,5 / 0,0 | 0,7 / 0,0 | 2,9 / 1,7 | 0,8 / 0,2 | D |
| hmm+gang+offroad live60 | 0,2 / 0,0 | 1,0 / 0,0 | 1,5 / 0,0 | 1,5 / 0,0 | 0,6 / 0,0 | 3,0 / 1,7 | 0,8 / 0,2 | D |
| hmm+gang+offroad live120 | 0,1 / 0,0 | 0,5 / 0,0 | 1,5 / 0,0 | 1,5 / 0,0 | 0,6 / 0,0 | 3,0 / 1,7 | 0,8 / 0,2 | D |
| uit ∪ hmm+gang+offroad live60 | 0,0 / 0,0 | 0,2 / 0,0 | 0,0 / 0,0 | 0,0 / 0,0 | 0,5 / 0,0 | 2,3 / 2,8 | 0,1 / 0,2 | **E8** |
| uit ∪ hmm+gang+offroad achteraf (= c+ m2) | 0,0 / 0,0 | 0,2 / 0,0 | 0,0 / 0,0 | 0,0 / 0,0 | 0,5 / 0,0 | 2,3 / 2,8 | 0,1 / 0,2 | **E9** |
| m1 achteraf | 0,1 / 0,0 | 1,4 / 0,0 | 1,9 / 0,0 | 1,5 / 0,0 | 5,4 / 0,0 | 3,4 / 0,2 | 2,3 / 0,0 | F |
| m3 achteraf | 0,0 / 0,0 | 0,8 / 0,0 | 1,6 / 0,0 | 1,5 / 0,0 | 2,5 / 0,0 | 6,0 / 2,8 | 1,1 / 0,0 | F |
| m4 achteraf | 0,0 / 0,0 | 0,9 / 0,0 | 1,6 / 0,0 | 1,5 / 0,0 | 2,6 / 0,0 | 3,2 / 1,5 | 1,2 / 0,0 | F |
| c+ m1 | 0,0 / 0,0 | 0,9 / 0,0 | 0,3 / 0,0 | 0,0 / 0,0 | 3,4 / 0,0 | 2,6 / 1,9 | 1,0 / 0,0 | F |
| c+ m3 | 0,0 / 0,0 | 0,6 / 0,0 | 0,2 / 0,0 | 0,0 / 0,0 | 2,4 / 0,0 | 2,9 / 4,0 | 0,6 / 0,0 | **E9** |
| c+ m4 | 0,0 / 0,0 | 0,7 / 0,0 | 0,2 / 0,0 | 0,0 / 0,0 | 2,4 / 0,0 | 2,6 / 2,8 | 0,6 / 0,0 | F |
| c± m3 | 0,0 / 0,0 | 0,8 / 0,0 | 1,6 / 0,0 | 1,5 / 0,0 | 2,5 / 0,0 | 6,0 / 2,8 | 1,1 / 0,0 | **E9** |
| c± m4 | 0,0 / 0,0 | 0,9 / 0,0 | 1,6 / 0,0 | 1,5 / 0,0 | 2,6 / 0,0 | 3,2 / 1,5 | 1,2 / 0,0 | **E9** |
| cK+ m1 | 0,0 / 0,0 | 1,1 / 0,0 | 0,6 / 0,0 | 0,0 / 0,0 | 3,7 / 0,0 | 4,6 / 1,9 | 1,3 / 0,0 | F |
| cK+ m3 | 0,0 / 0,0 | 0,9 / 0,0 | 0,3 / 0,0 | 0,0 / 0,0 | 3,3 / 0,0 | 3,5 / 3,0 | 1,0 / 0,0 | **E9** |
| cK+ m4 | 0,1 / 0,0 | 1,1 / 0,0 | 0,4 / 0,0 | 0,0 / 0,0 | 3,7 / 0,0 | 3,8 / 1,9 | 1,2 / 0,0 | **E9** |
| cK− m1 | 0,0 / 0,0 | 1,1 / 0,0 | 0,6 / 0,0 | 0,0 / 0,0 | 3,7 / 0,0 | 4,6 / 0,9 | 1,3 / 0,0 | **E9** |
| cK− m3 | 0,0 / 0,0 | 0,9 / 0,0 | 0,3 / 0,0 | 0,0 / 0,0 | 3,3 / 0,0 | 3,5 / 2,6 | 1,0 / 0,0 | **E9** |
| cK− m4 | 0,1 / 0,0 | 1,1 / 0,0 | 0,4 / 0,0 | 0,0 / 0,0 | 3,7 / 0,0 | 3,8 / 1,5 | 1,2 / 0,0 | F (als "cK m4") |
| a+ m1 | 0,0 / 0,0 | 0,4 / 0,0 | 0,1 / 0,0 | 0,0 / 0,0 | 1,4 / 0,0 | 2,6 / 0,4 | 0,4 / 0,0 | F |
| a+ m3 | 0,0 / 0,0 | 0,3 / 0,0 | 0,1 / 0,0 | 0,0 / 0,0 | 1,0 / 0,0 | 2,9 / 2,8 | 0,2 / 0,0 | **E9** |
| gelijk samen | 0,2 / 0,0 | 2,6 / 0,0 | 2,8 / 0,0 | 1,0 / 0,0 | 0,8 / 0,2 | 13,4 / 2,3 | 2,8 / 0,0 | G |
| gelijk liegt | 0,2 / 0,0 | 2,6 / 0,0 | 2,8 / 0,0 | 1,0 / 0,0 | 0,9 / 0,0 | 13,9 / 0,9 | 2,9 / 0,0 | G |
| gelijk gem | 0,2 / 0,0 | 1,9 / 0,0 | 2,8 / 0,0 | 1,0 / 0,0 | 1,0 / 0,0 | 14,3 / 0,8 | 3,0 / 0,0 | G |
| mix samen | 0,2 / 0,0 | 2,4 / 0,0 | 2,7 / 0,0 | 1,0 / 0,0 | 0,6 / 0,3 | 12,6 / 3,2 | 2,8 / 0,0 | G |
| mix liegt | 0,2 / 0,0 | 2,5 / 0,0 | 2,7 / 0,0 | 1,0 / 0,0 | 0,9 / 0,2 | 13,6 / 2,3 | 2,9 / 0,0 | G |
| mix gem | 0,2 / 0,0 | 1,9 / 0,0 | 2,7 / 0,0 | 1,0 / 0,0 | 1,4 / 0,0 | 14,8 / 2,1 | 3,1 / 0,0 | G |
| gedeeld gem | 0,2 / 0,0 | 2,2 / 0,0 | 3,0 / 0,0 | 1,0 / 0,0 | 2,0 / 0,2 | 14,5 / 0,2 | 3,3 / 0,0 | G |
| kalib | 0,2 / 0,0 | 2,9 / 0,0 | 3,2 / 0,0 | 1,0 / 0,0 | 3,8 / 0,0 | 15,1 / 1,9 | 3,9 / 0,0 | G |
| kalib aan | 0,2 / 0,0 | 2,2 / 0,0 | 2,8 / 0,0 | 1,0 / 0,0 | 1,6 / 0,0 | 14,5 / 0,6 | 3,1 / 0,0 | G |

Wat opvalt per omgeving:
- **Rotterdam (hoogbouw)** is overal het moeilijkst. Live-trucs (aan, risico, check, twee telefoons) komen niet onder 12,6 %. De beste rekenvarianten (c+ m1, a+ m1, hmm+gang+offroad en de aanvulling) halen 2,3–3,0 %.
- **Zuid-Limburg (holle wegen):** m1 achteraf doet het hier slechter dan live (5,4 %). De HMM (0,6 %) en `aan` (1,6 %) doen het hier goed. `a+ m1` 1,4 %.
- **Krimpenerwaard:** alle HMM- en m1/m3/m4-varianten alleen missen hier 1,5 % tegen 1,0 % live. Samen met live (c+, a+) is het 0,0 %. Daarom: altijd aanvullen, nooit vervangen.
- **Abcoude:** er valt bijna niets te winnen (0,2 %).
- Vals in Rotterdam is gebaseerd op weinig gebeurtenissen; kleine verschillen (bv. 1,9 tegen 2,8) zijn onzeker.

Geen variant zonder cijfers per omgeving: voor elke variant in de totaaltabel staat er een regel. Alleen c± m3 en c± m4 zijn per omgeving gelijk aan
m3 en m4 achteraf (de live hits worden daar volledig overschreven), zoals al in het totaal.

## Antwoorden op de vragen

### H3 — Kan een script achteraf eerlijke correcties berekenen, en mogen de live correcties dan weg?
- **Ja, achteraf kan eerlijker.** De beste vorm is **live houden en achteraf voorstellen doen aan leiding** (`c+ m1`): 4,53 → 1,18 % gemist, vals precies gelijk,
  geen enkel fout voorstel op de bank, ± 1,6 s rekentijd per hike. Leiding keurt gemiddeld ± 1 voorstel per patrouille goed; bij 64 % van de patrouilles is er geen.
- Alleen achteraf (zonder live) is slechter dan samen: het verliest checkpoints die live wel vond (vooral als de telefoon onderweg uit gaat).
- Voorstellen om live hits te **schrappen**: niet doen. Die waren in 97–99 % fout.
- **Mogen de live correcties (`aan`) weg?** **Op de cijfers: nee.** Met het voorstel erbij is `aan` nog steeds beter dan `uit`: `a+ m1` 0,75 % gemist en 0,04 vals,
  `c+ m1` 1,18 % en 0,22 (verschil −0,43 pp, 95 %: −0,48 tot −0,37). Weglaten kan alleen als bewuste keuze voor eenvoud; je levert dan ± 0,4 pp gemist en ± 2 valse afstrepingen per 1000 in.

### H4 — Zijn er andere mogelijkheden die beter werken dan rekenen?
- **Nee.** Geen andere aanpak komt in de buurt van −73/−74 %.
  - Twee telefoons per patrouille: −11 tot −23 % gemist; de beste vorm (`mix samen`) streept ook vaker vals af. Twee telefoons op dezelfde plek zien grotendeels dezelfde fout.
    Bij budgettelefoons (T3) −20 % met een gedeelde fout (ρ = 0,5); alleen met onafhankelijke fouten −31 tot −48 %.
    Top-3-advies van taak 10: als een patrouille toch twee telefoons heeft, beide laten meesturen — alleen bouwen als het goedkoop mee kan. De tweede telefoon is vervallen op verzoek van de gebruiker (2026-12-07).
  - Kalibratie bij de start: meet de fout van de telefoon goed, maar verandert het afstrepen niet (+1 %). Vervallen op verzoek van de gebruiker (2026-12-07).
  - QR-code bij een post: zeker afstrepen en een zekere klokstart, maar alleen waar een code hangt. Niet gemeten; geen hulp bij gewone kruispunten.
  - Afstrepen op verblijf bij opdrachtposten: hypothese, niet gemeten. Vervallen op verzoek van de gebruiker (2026-12-07).
  - Leiding als referentie, native app, ruwe GNSS: niet doen (zinloos in een webapp, of een andere stack en veel werk).

### H6 — Is het handig om risicocheckpoints te markeren?
- **Tonen: ja. De straal aanpassen: op de meetlat nee**, maar toch gebouwd als instelling (+10 m bij hoog risico, standaard aan; N7, P8). Een ruimere straal (+10 m) bij risico geeft −20 % gemist; de meetlat vraagt −25 %.
  Bij de hoog-risicocheckpoints zelf daalt gemist wel sterk (6,5 → 2,0 %).
- Het risico tonen in beheer is goedkoop en helpt leiding.
- Als invoer voor het achteraf-script kan het helpen: op hoog-risicocheckpoints mist m3 (met risicofactor) 2,78 % tegen m1 (zonder) 5,74 % (taak 9, `t9/vol.md`, per risicoklasse). m3 en m1 verschillen ook op andere punten, dus dit isoleert de risicofactor niet.
- Kanttekening: op de 2 echte hikes kon de score niet getoetst worden (alle checkpoints in dezelfde klasse), en op de bank is de extra fout bij risico grotendeels zo ingebouwd.

### H7 — Werkt de parallelle-wegencheck?
- **Niet bouwen.** De check kost een deel van de winst van `aan` (−11 en −13 % in plaats van −14 %) en het probleem dat hij moet oplossen
  (vals afstrepen naast een parallelle weg) komt op de bank bijna niet voor. Het antwoord is dus "niet meetbaar", niet "werkt niet".
- De gang-regel (stoep, fietspad en rijbaan horen bij dezelfde weg) werkt wel en zit nu in de HMM-variant.

### H8 — Werkt de methode van navigatie-apps (meest waarschijnlijke weg over het wegennet)?
- **Gewone HMM: nee.** Hij streept veel te vaak vals af (± +15 per 100), omdat hij patrouilles op een weg "plakt" ook als ze dwars door een weiland lopen.
- **HMM met gang-regel én een "offroad"-toestand: veelbelovend.** Live met 60 s vertraging: 1,23 % gemist, vals gelijk; haalt de hele meetlat.
  Als aanvulling op live (`uit ∪ …`): 0,51 % gemist, vals 0,36 (op het randje).
- Pubergedrag op de bank: over de rijbaan (pad 7) en door een park of weiland (pad 8) gaan goed met de gang-regel en de offroad-toestand. Oversteken waar het niet mag is niet apart getest.
- **Maar:** de bankroutes liggen precies op de wegen van OSM. Echte GPX-routes liggen vaak een paar meter ernaast; dan is de winst kleiner. Hoeveel, weten we niet.
  Achteraf in één keer kost hij ± 28 s per hike (te veel); per patrouille of live gaat het wel.
- **Verdere voorbehouden (taak 8):**
  - De standaardinstelling zit dicht bij de rand: σ +50 %, β +50 % en P_off −50 % falen elk op criterium 2 (deelset).
  - Pad 6 (telefoon pas onderweg aan) wordt slechter: 3,9 → ± 6 % gemist.
  - Op de echte hikes liggen 14 van de 29 extra hits in een GPS-gat: de offroad-toestand houdt het overbruggen van gaten niet tegen.
  - De live-cijfers zijn iets te gunstig, omdat `dropJumps` een paar fixes vooruitkijkt.
- **Voorwaarden om te bouwen:** de GPX-proef, een gevoeligheidstoets op de volle set, geen hits op overbrugde of kortste-pad-stukken (gat-regel),
  en terugval op het huidige afstrepen bij pad 6, privéterrein en zonder wegennet.

## Advies: wat bouwen, wat niet, in welke volgorde
1. **Achteraf-voorstellen (`c+ m1`, met de knop "alles ≥ 90 % overnemen" = cK+).** Grootste winst, geen extra werk voor patrouilles, eerlijk en uitlegbaar.
   Bouwschatting uit taak 9: ± 3–4 dagdelen, plus een tabel `voorstellen` (additief).
2. **Risico tonen in beheer** (taak 6): import uitbreiden met bos/heide en een score per checkpoint, alleen tonen. ± 2,5–3 dagen; additieve kolommen.
3. **QR-code bij start en finish** (taak 10): zekere klokstart en -stop (op de bank niet aangetoond, zie N4). ± 2–3 dagen (inclusief opdrachtposten).
4. **Proef HMM met echte GPX-routes** op de bank (± 0,5 dag), samen met de gevoeligheid en pad 6. Valt dat goed uit, dan de HMM bouwen **als aanvulling** live met 60 s vertraging (± 2–3 dagen), standaard uit, met de gat-regel en terugval (zie H8).
5. **Niet bouwen:** parallelle-wegencheck, gewone HMM en `hmm+gang`, leiding als referentie, native app, ruwe GNSS.
   Kalibratie bij de start en twee telefoons als eis: vervallen op verzoek van de gebruiker (2026-12-07). De ruimere straal bij risico is toch gebouwd als instelling (N7).

### Adaptief afstrepen (`gpsAdaptief`, variant `aan`)
- **Advies: houden, achter de serverschakelaar, standaard uit.** Niet weghalen en nu niet vervangen.
- **Waarom houden:** samen met het achteraf-voorstel geeft `aan` de beste balans (`a+ m1`: 0,75 % gemist, 0,04 vals), en het is eerlijk voor goede telefoons.
  Weghalen kost ± 0,4 pp gemist. Niet de laagste gemist: `uit ∪ hmm+gang+offroad live60` (0,51 %) en `a+ m3` (0,69 %) missen minder, maar strepen vaker vals af.
  Voorbehoud: het vals-verschil rust op 2 tegen 10 gebeurtenissen, en a+ was in taak 9 niet vooraf vastgelegd (alleen als extra controle bedoeld).
- **Waarom niet aanzetten zonder meer:** alleen haalt `aan` de meetlat niet (−14 %). De grootste winst komt van het achteraf-voorstel; dat eerst.
- **Mogelijke vervanger later:** `uit ∪ hmm+gang+offroad live60` (0,51 % gemist, vals 0,36 op het randje), maar pas na de GPX-proef en de voorwaarden bij H8. Tot die tijd is er geen
  gemeten vervanger die beter én bewezen is.
- Taak 12 zal de schakelaar verbergen achter `HT_GPS_ADAPTIEF=1`; dat past bij dit advies. Of hij ooit aan gaat in productie, beslis jij (H11).

## Keuzes voor het volgende plan
| # | Keuze | Voorstel | Alternatief |
|---|---|---|---|
| N1 | Wat eerst bouwen | **Achteraf-voorstellen `c+ m1`** met cK+-knop, scherm "Voorstellen" en "wacht op controle" in de wedstrijdmodus. | Eerst de HMM live (taak 8), zonder voorstellen |
| N2 | Live of achteraf | **Live houden zoals nu + achteraf voorstellen.** Zie de deelpunten. | Bijna-live HMM met 60 s vertraging als enige verbetering |
| N3 | `gpsAdaptief` | **Houden achter `HT_GPS_ADAPTIEF=1`, standaard uit.** Opnieuw kijken na N1 en N6. | Weghalen uit de code (eenvoud; ± 0,4 pp gemist meer) |
| N4 | QR bij start en finish | **Ja, bij start en finish.** Opdrachtposten optioneel. Niet op kruispunten. Let op: een code kan weggehaald of gefotografeerd en gedeeld worden (geheime sleutel per hike beperkt dat). Op de bank is de klokstart al 100 % binnen ± 30 s, dus de winst voor de klok is daar niet aangetoond. | Geen QR; alleen GPS |
| N5 | Verblijf-hypothese | **Vervallen op verzoek van de gebruiker (2026-12-07).** (Was: eerst op de bank toetsen.) | — |
| N6 | HMM | **Eerst de GPX-proef op de bank** (± 0,5 dag), plus gevoeligheid (volle set) en pad 6; bij goede uitkomst bouwen als aanvulling, live 60 s, standaard uit, met gat-regel en terugval bij pad 6 en privéterrein. | Nu bouwen zonder proef; of helemaal niet |
| N7 | Risicocheckpoints | **Tonen in beheer**, met **+10 m bij hoog risico, standaard aan** (P8); import uitbreiden met bos/heide. | Niets bouwen; of alleen tonen |
| N8 | Echte data met een tweede telefoon | **Vervallen op verzoek van de gebruiker (2026-12-07).** (Was: meetproef op één hike en eventueel beide telefoons laten meesturen.) | — |
| N9 | Testen op echte telefoons | Zie de deelpunten. | Alleen de bank en replay van echte hikes |
| N10 | Meetlat volgend plan | **Dezelfde meetlat (M10)**, plus een eis "geen fout voorstel" voor achteraf. | Alleen per omgeving beoordelen |

**N2 – Live of achteraf (voorstel):**
- Live blijft nodig voor de kaart, de meldingen "geen checkpoint" en "van de route", en een voorlopige stand.
- Achteraf alleen **toevoegen**, nooit live hits schrappen. Handmatige keuzes van leiding winnen altijd.
- In een GPS-gat toont het voorstel "geen gegevens", niet "zeker niet".

**N9 – Testen op echte telefoons (voorstel):**
- De telefooncheck van taak 2 (batterijbesparing, "GPS komt traag binnen") op minstens één iPhone en één Android, patrouille én leiding.
- Een proefloop op de Speeltuin-route met 2–3 telefoons van verschillende klassen, daarna replay en het achteraf-voorstel op die data (alleen aantallen in rapporten).
- QR scannen met de gewone camera op iPhone en Android (opent de app op de juiste pagina).
- Locatie met het scherm uit / telefoon in de zak: hoe groot zijn de gaten echt?

## Bronnen van de cijfers
Alle bestanden onder `<scratchpad>` = `C:/Users/lucad/AppData/Local/Temp/claude/s/443563455891/scratchpad` (niet in git). Geen nieuwe bankrun.

| code | wat | bron |
|---|---|---|
| totaal | totaaltabel | de meetlattabellen in de rapporten: `2026-12-06-simulatiebank-basis.md` (uit/aan), `-risicocheckpoints.md`, `-parallelle-wegen.md`, `-hmm-wegennet.md`, `-achteraf-corrigeren.md`, `-andere-mogelijkheden.md` |
| A | uit, aan per omgeving | rapport taak 3, tabel "Per omgeving" (`<scratchpad>/t3/vol.md`) |
| B | risico per omgeving | `<scratchpad>/t6/vol.md` (`node scripts/simulatie/run.js --varianten uit,aan,risico --json t6/vol.json --md t6/vol.md`) |
| C | taak 7 per omgeving | rapport taak 7, tabel "Per omgeving" (gemist) en de tekst eronder (vals: 0, behalve Rotterdam 1,9) |
| D | taak 8 per omgeving | `<scratchpad>/t8/vol.md`, tabel "Gemist % / vals per 100 per omgeving" (`node scripts/onderzoek/hmm-rapport.js t8/vol.json --vol`) |
| E8 | aanvulling live60 per omgeving | `node scripts/onderzoek/eindtabel.js <scratchpad>/t8/vol.json --varianten "uit,hmm+gang+offroad live60" --unie "uit+hmm+gang+offroad live60"` |
| E9 | taak 9-varianten die in geen tabel stonden | `node scripts/onderzoek/eindtabel.js <scratchpad>/t9/vol.json --afleiden --varianten "uit,m2 live30,m2 live120,c+ m1,c+ m2,c+ m3,c± m3,c± m4,cK+ m1,cK+ m3,cK+ m4,cK− m1,cK− m3,cK− m4,a+ m1,a+ m3"` |
| F | taak 9 per omgeving | `<scratchpad>/t9/vol.md` en `<scratchpad>/t9/vol-fix1.md` (`achteraf-rapport.js`) |
| G | taak 10 per omgeving | `<scratchpad>/t10/rapport.md` (`node scripts/onderzoek/andere-rapport.js t10/vol.json --meting t10/meting.json`) |

- `eindtabel.js` gebruikt dezelfde telling als de rapporten (`kruistabel` uit `hmm-rapport.js` → `samenvat` uit `scripts/simulatie/run.js`) en voor taak 9
  dezelfde afleiding (`afleiden` uit `achteraf-rapport.js`). Controle: c+ m1, cK+ m1 en a+ m1 per omgeving komen exact overeen met `vol-fix1.md`;
  m2 live30/live120 met de hmm+gang+offroad-kolommen van taak 8.
- De aanvulling achteraf staat per omgeving niet in taak 8. Daarvoor is `c+ m2` uit de run van taak 9 gebruikt: dat is dezelfde regel (`uit` ∪ `hmm+gang+offroad achteraf`)
  op dezelfde fixes, en het totaal is gelijk (0,51 / 0,36). Ter controle ook uit `t8/vol.json` berekend (`eindtabel.js … --unie "uit+hmm+gang+offroad achteraf"`): per omgeving exact gelijk.

## Beperkingen
- Alles rust op één simulatiebank: ruisbronnen deels aanname, Rotterdam maar 11 % hoogbouw langs de route, pad 7 deels synthetisch, weinig checkpoints die echt níet gepasseerd worden (vals rust bij de meeste varianten op 2–19 gebeurtenissen; bij `hmm` en `hmm+gang` zijn het er veel meer).
- **De bankroutes liggen precies op OSM.** Dat maakt vooral de HMM te gunstig; ook de parallelle-wegencheck.
- Echte hikes: 2–4 hikes, één soort omgeving (dorp), geen grondwaarheid; alleen gebruikt als controle.
- Rekentijden zijn gemeten op lage prioriteit; ze zijn eerder te hoog dan te laag.
- Taak 7 rapporteert met één decimaal; die cijfers zijn niet herberekend.
