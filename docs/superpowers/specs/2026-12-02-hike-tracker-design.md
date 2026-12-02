# Hike Tracker — ontwerp

Datum: 2026-12-02 · Status: goedgekeurd (2026-12-02)

## 1. Doel en waarom

Een webapp voor een scoutinghike (~1,5 uur) waarmee de **leiding** live ziet waar alle
**patrouilles** en alle leiding zijn, en per patrouille automatisch bijhoudt welke
kruispunten (checkpoints) op de uitgezette route gehaald zijn. Kruispunten zijn de basis
van de routetechnieken van de vereniging, dus ze moeten **zo nauwkeurig mogelijk** op het
echte kruispunt liggen, en privé-opritten/privéterrein tellen niet mee.

Patrouilles zien niets van kaart of voortgang; hun telefoon is alleen een "zender".

## 2. Doelen, niet-doelen, anti-doelen

**Doelen**
- Patrouille meldt zich aan met teamcode; telefoon stuurt continu locatie.
- Leiding ziet kaart met GPX-route, checkpoints, live posities van patrouilles (eigen kleur)
  en leiding, en per patrouille welke checkpoints wel/niet gehaald zijn.
- Kruispunten worden automatisch en nauwkeurig uit kaartdata afgeleid; leiding kan bijsturen.
- Overslaan van checkpoints is toegestaan als daarna 3 opeenvolgende checkpoints gehaald worden.
- Melding aan leiding als een patrouille > 5 minuten geen checkpoint raakt.
- Lokaal gehost op deze pc in een eigen Docker Compose-stack, publiek bereikbaar via HTTPS.

**Niet-doelen**
- Echte achtergrond-tracking met gesloten telefoon (kan niet in een PWA; gekozen is
  "scherm aan houden", zie §4).
- Native app / app stores.
- Accounts met wachtwoorden per persoon.

**Anti-doelen** (werkt technisch, maar is toch mislukt als…)
- Patrouilles kunnen de kaart of hun voortgang zien.
- Checkpoints liggen naast het echte kruispunt of op opritten/privéterrein.
- Een patrouille "verdwijnt" stilletjes zonder dat leiding het merkt.

## 3. Gekozen aanpak (en alternatieven)

| Aanpak | Afweging | Keuze |
|---|---|---|
| **PWA + Screen Wake Lock** voor patrouilles | Geen installatie via store; werkt zolang app open en scherm aan blijft. Accu prima voor 1,5 u. | ✅ gekozen door gebruiker |
| Bestaande tracking-app (Traccar Client) | Echte achtergrond-tracking, maar aanmelden in een andere app | ❌ |
| Eigen native app (Capacitor) | Achtergrond-tracking, maar Apple-account + TestFlight nodig | ❌ |

| Backend | Afweging | Keuze |
|---|---|---|
| **Eén Node.js-server + SQLite + WebSocket** | Alle logica (checkpoints, 5-min timer) op één plek, makkelijk in Docker, lokaal te hosten | ✅ (mijn keuze) |
| Supabase/Firebase | Timer/logica versnipperd over cloud-functies, niet lokaal | ❌ |

**Hosting:** Docker Compose-stack op deze pc. Publieke HTTPS via **Tailscale Funnel**
(al geïnstalleerd en ingelogd op deze pc) → vaste URL `https://homebound.duiker-fahrenheit.ts.net` (Funnel actief sinds 2026-12-02),
geen poort openzetten of domein nodig. Alternatief: Cloudflare Tunnel (vereist eigen domein).

## 4. Rollen en schermen

### Patrouille (PWA, telefoon)
- Aanmelden met **teamcode** (of QR-code scannen die de code invult). Sessie blijft bewaard.
- Vraagt locatietoestemming en zet **Wake Lock** aan (scherm blijft aan). Instructie:
  "laat dit scherm open staan, telefoon niet vergrendelen".
- Toont uitsluitend:
  - teamnaam, status *Tracking actief / gepauzeerd*,
  - **tijdstip laatste verzonden locatie** + "x s geleden",
  - **nauwkeurigheid van die meting** (± m, met kleur: groen ≤10 m, oranje ≤25 m, rood daarboven),
  - verbindingsstatus en aantal nog niet verzonden punten (offline buffer),
  - waarschuwing als de app op de achtergrond is geweest / wake lock wegviel.
- Geen kaart, geen checkpoints, geen voortgang.
- Meet via `watchPosition` met `enableHighAccuracy`; stuurt elke ~3 s (of bij elke nieuwe fix,
  gethrottled). Bij geen verbinding worden punten lokaal gebufferd en later verstuurd (met
  oorspronkelijke tijdstempel).

### Leiding (webapp, telefoon of laptop)
- Aanmelden met **leidingcode** + eigen naam. Deelt zelf ook locatie (zelfde mechanisme,
  wake lock optioneel).
- **Kaart** (Leaflet, OpenStreetMap-tegels; extra laag PDOK-luchtfoto):
  - GPX-route als lijn.
  - Patrouilles als stip in **teamkleur (rood, geel, blauw, groen)** met naam, plus spoor
    (laatste ~15 min) in dezelfde kleur. Leiding als grijze stip met naam.
  - Checkpoints genummerd in routevolgorde. Weergave:
    - **Alle teams**: elk checkpoint toont 4 kleine kwadranten, één per teamkleur:
      vol = gehaald, leeg = nog niet, gearceerd = overgeslagen (open),
      vol met vinkje = overgeslagen-goedgekeurd, zwart kruis = afgekeurd.
    - **Filter per team** (knoppen rood/geel/blauw/groen): checkpoints groot in statuskleur
      voor dat team.
- **Zijpaneel per team**: teamkleur, laatste update + nauwkeurigheid, aantal gehaald /
  overgeslagen / afgekeurd, laatst gehaald checkpoint en tijd sinds dan.
- **Meldingen**: toast + geluid + lijst "Rood: 5 min geen checkpoint". Herhaalt elke 5 min zolang
  het zo blijft; wegklikbaar. Alleen tijdens actieve hike en voor teams die gestart en nog niet
  gefinisht zijn.
- **Handmatig corrigeren**: leiding kan per team een checkpoint op gehaald / goedgekeurd /
  afgekeurd zetten.

### Beheer (leiding, zelfde app, tabblad "Beheer")
- Teams per hike aanmaken (max. 4: rood, geel, blauw, groen), teamcodes + QR tonen.
- GPX uploaden → kruispunten berekenen (§5) → checkpoint-editor: toevoegen (klik op kaart,
  plakt aan dichtstbijzijnde OSM-knoop), verwijderen, verplaatsen.
- Instellingen: afstreepstraal (standaard **15 m**, instelbaar 5–50 m), meldingsdrempel (5 min),
  vooruitkijkvenster (8 checkpoints).
- Hike activeren / afronden (zie §4b).
- Statistiek **nauwkeurigheid per team** (mediaan/90e percentiel) zodat leiding kan
  beslissen of de straal kleiner kan.

## 4b. Hikes (sessies) en geschiedenis

Alles hangt aan een **hike**: naam, datum, GPX-route, checkpoints, instellingen, teams met
kleur en code, locaties, checkpoint-statussen, tijden, correcties en meldingen.

**Levenscyclus**: `concept` → `actief` → `afgerond`.
- **Concept**: aanmaken met naam + datum, GPX uploaden, checkpoints controleren, teams
  aanmaken. Optie *Kopie van eerdere hike* (neemt route, checkpoints, instellingen en
  teamnamen over; nieuwe codes).
- **Actief**: er kan **maar één hike tegelijk actief** zijn. Alleen dan accepteren teamcodes
  locaties en lopen klokken en meldingen. Correcties op tijden zijn mogelijk.
- **Afronden**: knop *Hike afronden* (met bevestiging). Lopende klokken worden gestopt,
  teamcodes werken niet meer, alles wordt opgeslagen en de hike wordt alleen-lezen.
  *Heropenen* kan (bv. om nog een correctie te doen), daarna opnieuw afronden.

**Geschiedenispagina (leiding)**
- Lijst van alle hikes, nieuwste eerst: naam, datum, status, aantal teams, winnaar/snelste tijd.
- Detail van een hike:
  - kaart met route, checkpoints en de **gelopen sporen** van alle patrouilles in teamkleur
    (met tijdschuif om het verloop terug te kijken),
  - checkpoint-resultaat per team (gehaald / overgeslagen-goedgekeurd / afgekeurd),
  - tijden en klassement inclusief correcties en redenen,
  - log van meldingen en handmatige acties.
- **Exporteren** als CSV (tijden + checkpoint-resultaten) en de sporen als GPX per team.

## 5. Kruispunten bepalen (zo nauwkeurig mogelijk)

Uitgangspunt: een checkpoint ligt **exact op de knoop in de OpenStreetMap-kaart** waar paden
samenkomen, niet op de (vaak een paar meter afwijkende) GPX-lijn. In Nederland zijn OSM-knopen
meestal op enkele meters nauwkeurig (overgetrokken van luchtfoto's).

1. **Data ophalen**: Overpass API, alle `highway=*` wegen in de bounding box van de route + 100 m,
   met knoop-ID's en coördinaten en alle tags.
2. **Filteren — tellen niet mee als kruispunt-arm**:
   - `access` / `foot` = `private`, `no`, `customers`, `delivery`
   - `service` = `driveway`, `parking_aisle`, `drive-through`, `emergency_access`
   - `highway` = `construction`, `proposed`, `platform`, `corridor`, `elevator`
   - `area=yes` (pleinen als vlak), `indoor=yes`
   - wegen die volledig binnen een gebied met `access=private` liggen (waar herkenbaar)
3. **Route op de kaart leggen (map matching)**: bepaal welke OSM-wegsegmenten de GPX-route
   volgt (beide eindknopen binnen ~12 m van de route en richting komt overeen). Resultaat: de
   reeks OSM-knopen die de route passeert, geordend op afstand langs de route.
4. **Kruispunt** = gepasseerde knoop waar, na filtering, **≥ 3 wegarmen** samenkomen (minstens één
   arm hoort niet bij de route zelf). Een route die twee keer over hetzelfde kruispunt komt,
   levert twee checkpoints (elke passage apart).
5. **Route buiten OSM-paden** (dwars door veld): waar de GPX-lijn een geldige OSM-weg
   geometrisch kruist zonder dat hij die volgt, komt een checkpoint op het snijpunt.
5b. **Rotondes** tellen als één kruispunt (checkpoint op het midden van de rotonde).
5c. **Ongelijkvloerse kruisingen** (bruggen, tunnels, onderdoorgangen) tellen nooit als kruispunt.
6. Kruispunten die < 5 m van elkaar liggen worden samengevoegd (instelbaar, mag 0).
7. Leiding controleert en corrigeert in de editor (§4). Na wijzigen wordt volgorde opnieuw
   bepaald op afstand langs de route.

Als Overpass niet bereikbaar is: melding + leiding kan checkpoints handmatig plaatsen.

## 6. Checkpoints afstrepen en overslaan

**Afstrepen**
- Een checkpoint is gehaald als het **lijnstuk tussen twee opeenvolgende locaties** binnen
  de afstreepstraal van het checkpoint komt (zo mis je er geen tussen twee metingen).
- Metingen met nauwkeurigheid slechter dan 50 m tellen niet voor afstrepen (wel op kaart).
- Alleen checkpoints **na** het laatst gehaalde checkpoint, binnen het vooruitkijkvenster
  (standaard 8), komen in aanmerking; bij meerdere binnen bereik: laagste nummer. Zo telt
  teruglopen of een later deel van de route dat dichtbij ligt niet verkeerd.

**Overslaan** (per team, checkpoints in routevolgorde)
- Haalt een team checkpoint *k* terwijl het vorige gehaalde *j* was en *k > j+1*, dan krijgen
  *j+1 … k−1* status **overgeslagen (open)**.
- Haalt het team daarna **3 opeenvolgende checkpoints** (*k, k+1, k+2*), dan worden alle open
  overgeslagen checkpoints **goedgekeurd**.
- Komt er een nieuw gat voordat die reeks van 3 rond is, dan worden de eerder open
  overgeslagen checkpoints **afgekeurd**; het nieuwe gat wordt open.
- Aan het eind van de hike blijven open checkpoints "open" (leiding beslist handmatig).
- Statussen: `nog niet`, `gehaald`, `overgeslagen-open`, `overgeslagen-goedgekeurd`, `afgekeurd`.

**5-minutenmelding**
- Per team: timer vanaf laatst gehaald checkpoint (of vanaf eerste locatie na start hike).
- > 5 min zonder nieuw checkpoint → melding aan alle ingelogde leiding met teamnaam/-kleur.
  Herhaalt elke 5 min. Stopt als team het laatste checkpoint heeft gehaald of hike gestopt is.

## 6b. Tijdmeting per patrouille

**Klok per team** met statussen `niet gestart` → `loopt` ⇄ `gepauzeerd` → `gefinisht`.
Verlopen tijd = som van alle "loopt"-intervallen (pauzes tellen niet mee). Server is de bron
van waarheid (servertijd); telefoons rekenen de lopende tijd lokaal door vanaf de door de
server gestuurde stand, zodat een haperende verbinding de klok niet laat verspringen.

**Starten**
- Automatisch: zodra de hike actief is en de patrouille binnen de afstreepstraal van het
  **startpunt** (eerste punt van de GPX-route) komt en daarna weer wegloopt.
- Handmatig door leiding: knop *Start* per team, plus *Start alle teams*.
- Patrouille krijgt een melding op het scherm (met trilling): **"Jullie tijd is gestart!"**

**Finish**
- Automatisch: de klok stopt zodra de patrouille binnen de afstreepstraal van het
  **laatste punt van de route** (finish) komt — los van de checkpoints.
  Om rondroutes (start = finish) niet direct te laten stoppen telt dit pas als de patrouille
  ≥ 50% van de route heeft afgelegd (laatst gehaalde checkpoint ligt op ≥ 50% van de
  routelengte), of — bij een route zonder checkpoints — als de klok ≥ 10 min loopt.
- Handmatig: knop *Stop* per team.
- Patrouille ziet meteen **"Gefinisht — eindtijd 1:27:43"**.

**Patrouillescherm** toont: lopende tijd (uu:mm:ss), "gepauzeerd" tijdens pauze, eindtijd na
finish. Bonustijd/correcties ziet de patrouille niet.

**Leiding**
- Tijdenoverzicht per patrouille (in teamkleur): status, starttijd, lopende/gemeten tijd,
  pauzeduur, correcties, **eindtijd na correctie**, gesorteerd op eindtijd (klassement).
- Knoppen per team: **Start**, **Pauze**, **Hervat**, **Stop**. Ook *Pauzeer alle / Hervat alle*.
- **Correcties na afloop** (en ook tijdens): regel toevoegen met ± minuten/seconden en een
  reden, bv. "−2:00 bonus opdracht" of "+5:00 straf". Meerdere regels per team, te verwijderen.
  Eindtijd = gemeten tijd + som van correcties.
- Handmatige *Stop* is te herroepen (*Hervat*) als hij per ongeluk gegeven is; de tijd tussen
  Stop en Hervat telt dan gewoon mee (alsof er nooit gestopt is).
- Alle tijdacties worden gelogd (wie, wanneer).

**Samenhang met de 5-minutenmelding**: tijdens pauze, vóór start en na finish geen melding;
de 5-minutentimer loopt alleen als de klok loopt.

## 7. Techniek

- **Server**: Node.js 24, Express, Socket.IO (live updates + automatisch herverbinden),
  SQLite via ingebouwde `node:sqlite` (geen native build), alles in één container.
- **Frontend**: vanilla JS (ES modules), Leaflet; geen build-stap. PWA-manifest + service worker
  (app-shell cachen, offline buffer in IndexedDB).
- **Authenticatie**: teamcode (6 tekens) en leidingcode; server geeft ondertekend token
  (cookie). Leidingcode/beheer via omgevingsvariabele in `.env`.
- **Opslag**: SQLite-bestand op een Docker volume (teams, route, checkpoints, locaties,
  checkpoint-status, meldingen).
- **Docker**: `docker-compose.yml` met service `hike-tracker` (poort 3000 op localhost),
  volume `hike-data`, `restart: unless-stopped`.
- **Publiek**: `tailscale funnel 3000` op de host → vaste HTTPS-URL. Eenmalig Funnel aanzetten
  in de Tailscale-beheerconsole.
- **Tests**: unit-tests (node:test) voor kruispuntdetectie (met vaste OSM-testdata) en de
  afstreep/overslaan/melding-logica.

## 8. Hosten op deze pc — werkt het voor de vereniging?

Ja, met deze randvoorwaarden:
- **Capaciteit** is geen probleem: 4 patrouilles + ~10 leiding die elke paar seconden een
  locatie sturen is verwaarloosbaar voor een pc en een thuisverbinding.
- **Pc moet aan blijven** tijdens de hike: slaapstand uit, Docker Desktop en Tailscale draaiend.
  Valt pc of internet thuis weg, dan stopt het live beeld; telefoons bufferen locaties en
  sturen ze na herstel na, dus checkpoints worden alsnog afgestreept.
- **Publiek bereikbaar via HTTPS** (verplicht voor locatie in de browser) zonder poorten open
  te zetten; telefoons hoeven geen Tailscale te installeren.
- **Beveiliging**: de URL is publiek; alleen wie een team- of leidingcode heeft kan iets.
  Codes kunnen per hike opnieuw gegenereerd worden.

## 9. Beslissingen die bij de bouwer liggen
- Exacte styling/opmaak (Nederlandse UI, mobiel-eerst).
- Geluid voor melding, icoontjes.
- Bewaartermijn: alles blijft bewaard; een hike kan door leiding verwijderd worden (met bevestiging).

## 10. Aannames

Bevestigd door gebruiker (2026-12-02):
- Maximaal **4 patrouilles** (één per kleur). ✅
- **Hervat na Stop** telt de tijd tussen Stop en Hervat **mee** (alsof er nooit gestopt is). ✅

Overige aannames (mijn keuzes):
- Afstreepstraal standaard 15 m; bijstelbaar na het zien van de gemeten nauwkeurigheid.
- Vooruitkijkvenster 8 checkpoints; samenvoegafstand 5 m.
- Afgekeurd = er komt een nieuw gat voordat de reeks van 3 rond is.
- Tijd start automatisch bij het startpunt van de route (of handmatig door leiding).
- Bonustijd = correctie in ± tijd met reden; negatief = tijd eraf, positief = straftijd erbij.
- Patrouille ziet alleen de gemeten tijd, niet de correcties.
- Maximaal één actieve hike tegelijk; afgeronde hikes zijn alleen-lezen tot heropenen.
