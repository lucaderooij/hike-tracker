# Voorstellen na de hike — de knop "Alles met kans ≥ X %" opnieuw gemeten, en alle cijfers op een rij

Datum: 2026-12-07 (na de eindreview van ronde 5). Alleen simulatie op de bank; geen echte GPS-data.

## Kort
- **De knop met 90 % haalt nu alle zes criteria.** In Taak 7 faalde hij op criterium 6 ("gelopen checkpoint toch afgekeurd": 5,94 %). Toen
  stonden de voorstel-hits in de volgorde van tijd. Nu staan ze in de volgorde van de route, met de fix uit de eindreview. Daarmee is het
  4,11 %: niet duidelijk anders dan zonder voorstellen (3,96 %; verschil +0,15, interval −0,33 tot 0,63).
- **Een strengere drempel geeft hier meer afgekeurde gelopen checkpoints, niet minder.** Bij 95 % en 99 % faalt criterium 6 weer. De reden:
  de knop vult maar een deel van de gaten. Een half gevulde reeks breekt de regel van drie op rij, en dan keurt de app een eerder
  overgeslagen checkpoint af.
- **Geen enkel fout voorstel**, bij geen enkele drempel. Op de bank doet m1 nooit een voorstel bij een checkpoint dat echt niet gepasseerd
  is (0 van de 4470 kansen).
- **Met de risicostraal aan** (de standaard in de app) haalt elke drempel alle zes criteria, ook 95 % en 99 %.

## Hoe gemeten
- **Script:** `scripts/onderzoek/drempel-bank.js` (commit 171415c). Het gebruikt dezelfde bank, fixes en telling als Taak 7 en Taak 10, en de
  meetlat uit `wegennet-bank.js`. Criterium 6 is gerekend met de huidige `statusesFrom` van de app (routevolgorde met de fix I-1). De
  kolom "op tijd" staat ernaast om te vergelijken met Taak 7.
- **Commando:** `node scripts/onderzoek/drempel-bank.js --seeds 20 --werkers 4 --json <scratchpad>/drempel/vol.json`. 5400 wandelingen,
  2746 s. Tabellen met `--rapport`. De ruwe uitvoer staat alleen in de scratchpad.
- **Varianten:**
  - `cK<X>+ m1` = live afstrepen + alle voorstellen met kans ≥ X;
  - `risicoK<X>+ m1` = idem met de risicostraal aan;
  - `c+ m1` en `risico+ m1` = leiding keurt alles goed (de bovengrens).
- **Controle:** `uit` geeft 4,53 % / 0,22 / 3,96 % en `c+ m1` 1,18 % / 0,22. Dat is exact gelijk aan Taak 7 en Taak 10.

## Uitkomst
| variant | knop neemt over (fout) | blijft open voor leiding | gemist % | afgekeurd terwijl gelopen % (app) | Δ t.o.v. `uit` (pp, 95 %-int.) | criteria 1–6 |
|---|---|---|---|---|---|---|
| `uit` (zonder voorstellen) | – | – | 4,53 | 3,96 | – | referentie |
| `c+ m1` (alles goedgekeurd) | 5160 (0) | 0 | 1,18 | 1,81 | −2,15 (−2,62 tot −1,68) | ✔ ✔ ✔ ✔ ✔ ✔ |
| `cK70+ m1` | 4816 (0) | 344 | 1,41 | 2,83 | −1,13 (−1,56 tot −0,70) | ✔ ✔ ✔ ✔ ✔ ✔ |
| `cK80+ m1` | 4639 (0) | 521 | 1,53 | 3,48 | −0,48 (−0,92 tot −0,04) | ✔ ✔ ✔ ✔ ✔ ✔ |
| `cK90+ m1` | 4380 (0) | 780 | 1,68 | 4,11 | +0,15 (−0,33 tot 0,63) | ✔ ✔ ✔ ✔ ✔ ✔ |
| `cK95+ m1` | 4151 (0) | 1009 | 1,80 | 4,69 | +0,72 (0,23 tot 1,21) | ✔ ✔ ✔ ✔ ✔ **✘** |
| `cK99+ m1` | 3708 (0) | 1452 | 2,07 | 5,50 | +1,54 (0,99 tot 2,09) | ✔ ✔ ✔ ✔ ✔ **✘** |
| `risico` (zonder voorstellen) | – | – | 3,61 | 0,87 | −3,09 (−3,65 tot −2,54) | ✘ (crit. 1) |
| `risico+ m1` (alles goedgekeurd) | 4817 (0) | 0 | 0,56 | 0,50 | −3,46 (−4,05 tot −2,88) | ✔ ✔ ✔ ✔ ✔ ✔ |
| `risicoK80+ m1` | 4449 (0) | 368 | 0,78 | 1,15 | −2,81 (−3,41 tot −2,22) | ✔ ✔ ✔ ✔ ✔ ✔ |
| `risicoK90+ m1` | 4239 (0) | 578 | 0,88 | 1,44 | −2,52 (−3,13 tot −1,91) | ✔ ✔ ✔ ✔ ✔ ✔ |
| `risicoK95+ m1` | 4047 (0) | 770 | 0,97 | 1,80 | −2,17 (−2,79 tot −1,54) | ✔ ✔ ✔ ✔ ✔ ✔ |
| `risicoK99+ m1` | 3653 (0) | 1164 | 1,19 | 2,30 | −1,67 (−2,32 tot −1,01) | ✔ ✔ ✔ ✔ ✔ ✔ |

- Een drempel van 50 % is hetzelfde als alles goedkeuren. m1 doet alleen een voorstel als de geschatte afstand ≤ 15 m is, dus de kans is
  altijd ≥ 50 %.
- Vals per 100 is overal 0,22. Alle valse hits komen van het live afstrepen (Rotterdam), niet van voorstellen.
- Rekentijd achteraf: ± 1,5 s voor 150 patrouilles van 4 uur (grens 60 s).
- **Per gebied:** het verschil zit vooral in Rotterdam (hoogbouw), waar `uit` 14,9 % mist. Afgekeurd terwijl gelopen is daar:
  - `uit` 14,1 % en alles goedkeuren (`c+ m1`) 3,4 %;
  - knop op 80 % 12,8 % en op 90 % 16,8 %;
  - met de risicostraal: knop op 90 % 7,6 %.

  In de andere gebieden zijn de verschillen klein (≤ 0,4 pp).

## Alle cijfers over voorstellen achteraf tot nu toe
| bron | wat | uitkomst |
|---|---|---|
| Ronde 4, taak 9 (bank) | `c+ m1` naast andere methodes (m2, m3, m4, cK±) | `c+ m1` 1,18 % gemist (−74 %), vals gelijk (0,22); aanbevolen als eerste bouwstap (N1) |
| Ronde 5, Taak 7 (bank) | `c+ m1`, `risico+ m1`, `cK+ m1`, criterium 6 op tijd | `c+ m1` en `risico+ m1` halen alle zes; 5160 voorstellen, 0 fout; `cK+ m1` faalde op criterium 6 (5,94 %) |
| Ronde 5, Taak 7 (echte hikes, kopie) | replay hike 1 en 2 | hike 1: 0 voorstellen; hike 2: 12 voorstellen, waarvan 11 met kans ≥ 90 %; 36–85 ms per hike |
| Ronde 5, Taak 10 (GPX-proef a en b) | `c+ m1` langs echte en getekende routes | gemist 0,07 % (a) en 0,94 % (b); 0 foute voorstellen van m1 (de foute kwamen van m2) |
| Ronde 5, Taak 10 (bank) | `c+ (m1 ∪ m2)` | gemist 0,41 %, maar 6 / 7 / 17 foute voorstellen (bank / a / b), allemaal van m2 |
| Deze meting (bank, app-volgorde) | knop bij 50–99 %, met en zonder risicostraal | zie de tabel hierboven: 0 fout bij elke drempel; zonder risicostraal faalt ≥ 95 % op criterium 6 |

## Voor- en nadelen
**Voordelen van voorstellen achteraf:**
- veel minder gemist: van 4,53 % naar 1,18 % (alles goedgekeurd), of 0,56 % samen met de risicostraal;
- op de bank en de GPX-proeven nooit een fout voorstel;
- leiding houdt de controle: niets telt zonder akkoord, en "Terugdraaien" kan altijd;
- weinig rekentijd (± 1,5 s per grote hike).

**Nadelen en risico's:**
- het werkt pas na de hike (of tijdens, als leiding kijkt), niet live voor de patrouille;
- handwerk: bij een strenge drempel blijven er meer voorstellen open (bij 90 % ± 15 %, bij 99 % ± 28 %);
- een half gevulde reeks kan via de overslaanregel een eerder overgeslagen checkpoint afkeuren; dat speelt vooral in Rotterdam;
- het bewijs is simulatie. De bank kent bijna geen echte "niet gepasseerd"-gevallen dicht bij de route (4470 kansen). Dat de
  foutkans 0 is, is daarom een bovengrens van ≤ 0,067 % (regel van drie), geen garantie. Echte data: maar 12 voorstellen.

## Advies
1. **Standaarddrempel 90 %**, instelbaar 50–99 % (Task 2 van ronde 6). 90 % haalt nu alle zes criteria, ook zonder risicostraal. Met de
   risicostraal aan (de standaard) haalt elke drempel ze. Een lagere drempel scoort op de bank iets beter, maar de bank is gunstig: de
   kans is de veiligheidsmarge voor de echte wereld.
2. **Na de knop de rest even nalopen.** Wat open blijft, is vrijwel altijd gelopen (op de bank 100 %). Alles goedkeuren gaf op de bank de
   beste cijfers.
3. **Risicostraal aan laten.** Samen met voorstellen is dat de beste combinatie (0,56 % gemist, 0,50 % afgekeurd terwijl gelopen).
4. **Niet strenger dan 90 % zonder risicostraal.** Bij 95 % en 99 % faalt criterium 6.
5. **Echte proefloopdata verzamelen** en de replay herhalen. Pas dan weten we of de foutkans ook buiten de simulatie 0 is.

## Beperkingen
- Alles is simulatie (dezelfde bank als ronde 4 en 5). De bankroutes liggen precies op OSM.
- In de app keurt leiding met de hand; deze tabel rekent "de knop en verder niets" en "alles goedgekeurd" als de twee uitersten.
- Klokvenster: zie Taak 7 (de bank gebruikt alle fixes).
