import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const P = process.argv[2];
const R = {
  Knop: 'Pilvormige knop van minstens 48px hoog; `.ht-btn` plus één variant: `--primair` (één per scherm), `--secundair`, `--stil`, `--gevaar`. Maten: `--klein` (40px, alleen in compacte teamkaarten op laptop), `--groot` (64px, hoofdknop patrouille), `--blok` (volle breedte). Icoon links als inline SVG. Uitgeschakeld = 45% dekking.',
  Veld: 'Invoerveld met label erboven en hulp- of fouttekst eronder; `.ht-veld` > `.ht-veld__label` + `.ht-invoer`. Fout: `aria-invalid="true"` + `.ht-veld__fout`. Teamcodes gebruiken `.ht-invoer--code` (monospace, hoofdletters, gespatieerd, gecentreerd).',
  Schakelaar: 'Aan/uit-schakelaar met zichtbaar label; een echte checkbox onder `.ht-schakel`. Gebruikt voor "Deel mijn locatie" en "Scherm aan houden".',
  Segment: 'Tabs als pil-rail (`.ht-segment` + `.ht-segment__tab[aria-selected]`); voor Patrouille/Leiding en Kaart/Teams/Meldingen. Teller (`.ht-teller`) toont het aantal open meldingen.',
  Chip: 'Klein label in hoofdletters, voor categorie en status; `.ht-chip` met `--goed`, `--let-op`, `--fout`, `--info`, `--blad`, `--rust`, en `--dot` voor een statusstip. Altijd met een woord, nooit alleen kleur.',
  Kaart: 'Papieren kaart: `.ht-kaart` met kop (icoon in `mos`, titel in Young Serif, actie rechts). De basis voor alle panelen in leiding, beheer en geschiedenis.',
  Teamkaart: 'Eén patrouille in het leidingpaneel: schijf met letter in teamkleur, naam, nauwkeurigheid + leeftijd van de laatste locatie, klok, voortgang en acties. Zet `.ht-team--<kleur>` op de kaart; `--aandacht` (blad) als een team vertrokken is maar de klok nog niet loopt. Vervangt de gekleurde linkerrand van de huidige UI.',
  Statuslijst: 'Lijst met icoon, label en waarde voor het patrouillescherm (`.ht-status`). Waarde krijgt kleur én woord: `.ht-goed`/`.ht-let-op`/`.ht-fout` met `.ht-stip`. Drempels nauwkeurigheid: ≤10 m goed, ≤25 m let op, daarboven fout.',
  Klassement: 'Tabel met plaats, team, gemeten tijd, correcties en checkpoints (`.ht-tabel`); cijfers in monospace (`.num`). De eerste plaats krijgt een `blad`-schijf.',
  Checkpointraster: 'Resultaat per team per checkpoint in de geschiedenis (`.ht-raster` + `.ht-cel`): vol = gehaald, half-transparant = overgeslagen-goedgekeurd, gearceerd = overgeslagen-open, zwart = afgekeurd, leeg = nog niet. Nummer staat altijd in de cel.',
  Hikekaart: 'Item in de geschiedenislijst: eigen bosje links, naam in serif, datum, aantal teams of snelste tijd en een statuschip (`.ht-hikekaart`). De hele kaart is de link.',
  Menu: 'Eén menuknop rechts in de kopbalk van alle leidingpagina’s (`maakMenu()` uit `public/js/shared/menu.js`): `<details class="ht-menu">` met `.ht-menu__knop` (drie streepjes + "Menu"), in `.ht-menu__lijst` de links Live kaart, Beheer en Archief (`.ht-menu__link`, huidige pagina `aria-current="page"`) en op het leidingscherm `.ht-menu__schakelaars` (Geluid, Deel mijn locatie, altijd met tekst). Sluit bij tik erbuiten en Escape. Tikdoelen 48px.',
  Melding: 'Alle meldingen lopen via `toonMelding()` uit `public/js/shared/melding.js`: toasts (`.ht-toast`, soorten `--info`, `--fout`, `--succes` of teamschijf) in het aria-live-gebied `.ht-meldingen` bovenaan, met sluitkruisje van 48px en optionele actieknop (`.ht-toast__actie`). Ze sluiten vanzelf na 30 s (leiding kan dit aanpassen); de timer pauzeert bij hover of focus. Banners (`.ht-banner`) staan in de pagina voor scherm-, verbindings- en bevestigingsberichten. Toasts schuiven in (280ms), niet bij reduced motion.',
  Checkpoint: 'Kaartmarker van 44px voor een checkpoint: vier kwadranten (rood rechtsboven, dan met de klok mee: geel, blauw, groen) met vol, vinkje, arcering, kruis of wit, plus een nummer-pil. Teamstip = kleurstip + naam-pil; leiding grijs.',
  Klok: 'De gemeten tijd op het patrouillescherm in Atkinson Hyperlegible Mono (`.ht-klok__tijd`, 56–72px), met een statuschip eronder. Vóór vertrek gedempt met "Klok start bij vertrek".',
  Bos: 'De signatuur-illustratie: dennen in lagen als papierknipsel (`.ht-bos` in een `.ht-landschap`), met kleuren uit `bos-laag-1`…`4`, `bos-lucht` en `maan`, zodat Dag en Nacht vanzelf werken. Alleen in koppen, inloggen, lege staten en hikekaarten — nooit achter tekst die gelezen moet worden.',
  Logo: 'Het beeldmerk: een den met maan in een zacht vierkant in `den`, met "Hike Tracker" in Young Serif. Wordt ook het app-icoon (192/512px) en favicon.',
  Inloggen: 'Inlogscherm (Dag): logo, bos dat boven de kaart uitgroeit, segment Patrouille/Leiding, teamcodeveld, één primaire knop.',
  Patrouillescherm: 'Patrouillescherm (altijd Nacht): bos + teamnaam als kop, grote klok, statuslijst en de 64px hoofdknop. Links tijdens de hike, rechts vóór "Start tracking". Toont nooit kaart of voortgang.',
  Leidingscherm: 'Leiding op de telefoon (Dag): kopbalk met de menuknop (Geluid en Deel mijn locatie zitten in het menu), segment Kaart/Teams/Meldingen, toast en teamkaarten; rechts de kaart met filters, markers en zwevende locatieschakelaar.',
};
for (const [k, v] of Object.entries(R)) writeFileSync(join(P, 'components', k, 'README.md'), `# ${k}\n\n${v}\n`);
console.log(Object.keys(R).length);
