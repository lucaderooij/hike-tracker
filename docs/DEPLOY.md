# Uitrollen en beheren (productie)

De productiestack draait met Docker Desktop op deze Windows-pc en is publiek bereikbaar via Tailscale Funnel:
**https://homebound.duiker-fahrenheit.ts.net** → `http://127.0.0.1:3000` (container `hike-tracker`).

## 1. `.env` (geheimen)

Het bestand `.env` staat in de hoofdmap van de repo (naast `docker-compose.yml`). Het is git-ignored en mag
**nooit** gecommit of gedeeld worden. Het bevat:

| Variabele | Betekenis |
|---|---|
| `LEIDING_CODE` | De code waarmee leiding inlogt. Is al willekeurig gegenereerd; open `.env` om hem te zien. |
| `TOKEN_SECRET` | Geheime sleutel (32 random bytes) waarmee inlogtokens worden ondertekend. Niet delen. |

Nieuwe machine: kopieer `.env.example` naar `.env` en vul beide waarden in (de commentaarregels in
`.env.example` leggen uit hoe).

Zet **nooit** `OVERPASS_FILE` in `.env`: dat is alleen voor ontwikkeling (de server leest dan vaste testdata).

Zet **nooit** `HT_GPS_ADAPTIEF` in `.env`: dan wordt adaptief afstrepen zichtbaar en actief (H11).

**Kies een sterke leidingcode.** Er is geen rate limiting op de login; iedereen op internet kan codes proberen.
Gebruik minstens 12 willekeurige tekens of 4 willekeurige woorden. Een code als `scouting2026` is onveilig.

LEIDING_CODE wijzigen:
1. Open `.env` in een teksteditor en pas `LEIDING_CODE=...` aan (geen spaties of aanhalingstekens).
2. `docker compose up -d` (maakt de container opnieuw aan met de nieuwe waarde; `restart` alleen leest `.env`
   niet opnieuw in).
3. Bestaande leiding-logins blijven geldig tot `TOKEN_SECRET` wijzigt. Iedereen uitloggen: wijzig ook
   `TOKEN_SECRET` (nieuwe waarde: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
   Let op: dan moeten ook patrouilles opnieuw inloggen.

## 2. Stack starten en bekijken

Alle commando's in de hoofdmap van de repo (PowerShell of Git Bash). Controleer vóór elke
`docker compose up -d --build` dat `git status` schoon is: het image wordt gebouwd uit de bestanden zoals ze nu
in de map staan, ook half afgemaakte wijzigingen.

```
docker compose up -d --build        # bouwen en (opnieuw) starten
docker compose ps                   # status; moet "(healthy)" tonen
docker compose logs -f --tail 100   # logs volgen (Ctrl+C om te stoppen)
docker compose restart              # herstarten
docker compose down                 # stoppen (data blijft bewaard in het volume)
```

Controle: http://localhost:3000/api/health of https://homebound.duiker-fahrenheit.ts.net/api/health geeft
`{"ok":true}`.

## 3. Bijwerken na een `git pull`

```
git pull
git status                          # moet schoon zijn ("nothing to commit, working tree clean")
docker compose up -d --build
docker compose ps
docker compose exec hike-tracker printenv HT_GPS_ADAPTIEF   # moet niets tonen (H11)
```

De eerste start na de update met de nauwkeurigheidskaart verwerkt eerst alle afgeronde hikes (synchroon, vóórdat de server luistert; de start duurt dan iets langer); in
`docker compose logs --tail 100` staat dan `Nauwkeurigheidskaart: N hike(s) verwerkt in X ms`.

De database staat in het volume `hike-tracker_hike-data` en blijft behouden.
**Nooit** `docker compose down -v` gebruiken: `-v` verwijdert het volume en dus alle hikes.

## 4. Back-up van de data

De database (SQLite met WAL) staat in het volume `hike-tracker_hike-data`. Stop de stack altijd even tijdens een
back-up, zodat de back-up consistent is (alle WAL-data staat dan in het databasebestand). De back-up gebruikt het eigen image `hike-tracker:latest`
(geen download nodig) en schrijft een gedateerd bestand in de huidige map (de repo-map; `*.tgz` is git-ignored).

PowerShell:

```
docker compose stop
docker run --rm --user root -v hike-tracker_hike-data:/data -v "${PWD}:/backup" hike-tracker:latest tar czf "/backup/hike-backup-$(Get-Date -Format yyyyMMdd-HHmm).tgz" -C /data .
docker compose start
```

cmd.exe (aanhalingstekens zijn nodig vanwege de spatie in het pad):

```
docker compose stop
for /f %d in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmm"') do docker run --rm --user root -v hike-tracker_hike-data:/data -v "%cd%:/backup" hike-tracker:latest tar czf /backup/hike-backup-%d.tgz -C /data .
docker compose start
```

Maak een back-up vóór en na elke hike. Hikes zijn daarnaast los te exporteren via Archief.

Terugzetten (vervang datum en tijd door die van de back-up):

PowerShell:

```
docker compose stop
docker run --rm --user root -v hike-tracker_hike-data:/data -v "${PWD}:/backup" hike-tracker:latest sh -c "rm -rf /data/* && tar xzf /backup/hike-backup-20261202-1830.tgz -C /data && chown -R node:node /data"
docker compose start
```

cmd.exe:

```
docker compose stop
docker run --rm --user root -v hike-tracker_hike-data:/data -v "%cd%:/backup" hike-tracker:latest sh -c "rm -rf /data/* && tar xzf /backup/hike-backup-20261202-1830.tgz -C /data && chown -R node:node /data"
docker compose start
```

## 4b. Lokale kaartdata (wegennet, Ronde 2 Taak 1c)

De app zoekt wegen en paden (voor kruispunten en voor afstand/navigatie) eerst op in een eigen bestand met het wegennet van
Nederland: `osm.db` in hetzelfde volume als de database (`/app/data/osm.db`, apart van `hike-tracker.db`). Valt het gebied van een
route (route + 1500 m) niet helemaal binnen Nederland (de grens uit `netherlands.poly` van Geofabrik), dan gebruikt de app
zoals vroeger Overpass via internet. Het bestand overleeft `docker compose up -d --build` (het staat in het volume, niet in het image).

**Status**: Beheer → kaart "Kaartdata": *Lokale kaartdata: Nederland. Kaartgegevens van 4 december 2026 (Geofabrik). Opgehaald op
5 december 2026 om 12:46.* (de eerste datum is die van de OSM-gegevens in het bestand; Geofabrik zet die één keer per dag klaar, met de
gegevens van de dag ervoor; de tweede is wanneer de app het bestand heeft opgehaald, in Nederlandse tijd) of
*Geen lokale kaartdata — kaartdata komt van internet (Overpass)*. De server logt hetzelfde bij het starten. Na "Kaartdata bijwerken"
meldt Beheer *Kaartdata bijgewerkt (gegevens van …).* of, als Geofabrik nog geen nieuwer bestand had, *Dit was al de nieuwste
kaartdata (gegevens van …).*

**Eerste import** (eenmalig, vanuit een al gedownload bestand; het gaat ook met de knop "Kaartdata bijwerken", zie hieronder).
Download `netherlands-latest.osm.pbf` (± 1,4 GB) en `netherlands.poly` van https://download.geofabrik.de/europe/ (controleer het
md5-getal uit `netherlands-latest.osm.pbf.md5`). Kopieer ze in het volume en importeer in de draaiende container (PowerShell, vanuit
de map met de bestanden; de server blijft draaien en pakt `osm.db` bij de volgende opzoeking op):

```
docker cp netherlands-latest.osm.pbf hike-tracker-hike-tracker-1:/app/data/
docker cp netherlands.poly hike-tracker-hike-tracker-1:/app/data/
docker compose exec -u root hike-tracker chown node:node /app/data/netherlands-latest.osm.pbf /app/data/netherlands.poly
docker compose exec hike-tracker node server/osm-import.js /app/data/netherlands-latest.osm.pbf /app/data/netherlands.poly
docker compose exec hike-tracker rm /app/data/netherlands-latest.osm.pbf /app/data/netherlands.poly
docker compose logs --tail 20
```

De import duurt ± 4 minuten (gemeten op deze pc) en toont de voortgang in procenten. Daarna moet Beheer "Lokale kaartdata:
Nederland. Kaartgegevens van … (Geofabrik). Opgehaald op … om …." tonen. Zonder Docker (ontwikkelen): `DATA_DIR=./data node server/osm-import.js <pbf> <poly>`.

**Bijwerken**: Beheer → "Kaartdata bijwerken". De server downloadt `netherlands-latest.osm.pbf`, `.md5` en `netherlands.poly` van
Geofabrik, controleert het md5-getal, verwerkt het bestand op de achtergrond (worker thread; een lopende hike merkt er niets van) naar
`osm.db.nieuw` en wisselt pas daarna in één stap om. Mislukt iets, dan blijft de oude kaartdata gewoon werken en verschijnt een
melding. Het PBF-bestand wordt na afloop verwijderd. Advies: elke paar weken bijwerken en niet vlak vóór een hike. Kruispunten van
bestaande hikes veranderen niet door bijwerken; alleen een nieuwe berekening gebruikt de nieuwe kaart. Data van Overpass die in
`osm_cache` staat, wordt niet meer gebruikt voor gebieden die lokaal gedekt zijn.

Sinds ronde 5 (Task 4) vult dezelfde import ook de tabel `vlak` (bos, heide, water, bebouwing, hoogbouw; voor de risicocheckpoints).
"Kaartdata bijwerken" (of `osm-import.js`) vult die tabel vanzelf; een oudere `osm.db` zonder `vlak` blijft werken, maar heeft geen
landgebruik tot de volgende keer bijwerken. Er is geen aparte migratie.

**Ruimte en geheugen** (gemeten voor heel Nederland, december 2026):

| | |
|---|---|
| Schijf in rust | `osm.db` ± 1,1 GB (1124 MB; was 769 MB vóór de tabel `vlak`) |
| Schijf tijdens bijwerken | ± 4–5 GB piek: download 1,4 GB + tijdelijk bestand + nieuw `osm.db` (1,1 GB) naast het oude |
| Geheugen | ± 1,1 GB extra tijdens het verwerken (gemeten piek 1057 MB; was 565 MB) (daarna weer vrij); opzoeken per hike kost vrijwel niets |
| Tijd | download (afhankelijk van de verbinding) + ± 3,5–4 minuten verwerken (gemeten 207 s; was 181 s) |

Docker Desktop draait in WSL2: controleer dat WSL genoeg geheugen mag gebruiken (standaard de helft van het RAM; een eigen grens
staat in `%UserProfile%\.wslconfig` onder `[wsl2]` als `memory=`; houd minstens 3 GB aan; de import piekt op ± 1,1 GB bovenop de draaiende app) en dat de schijf van WSL/Docker
(`docker system df`) ± 5 GB vrije ruimte heeft vóór het bijwerken.

**Risicocheckpoints na de import:** de risicoklasse wordt berekend bij het activeren van een hike, alleen voor checkpoints die nog geen
klasse hebben. In een groot bos (gemeten rond Ginkelse heide, 40 checkpoints) duurt dat op de laptop ± 1,6–1,8 s, in Docker misschien iets
langer. Activeren kan dus een paar seconden duren. Ronde 5 heeft geen fase 3: het wegennet-afstrepen (Task 11) is vervallen.

**Back-up en terugzetten**: de back-up uit hoofdstuk 4 neemt `osm.db` mee (± 1,1 GB extra, maakt het archief groter). Dat hoeft niet:
de kaartdata is altijd opnieuw te maken (hij is afgeleid van Geofabrik en bevat geen hikegegevens). Na terugzetten van een back-up zonder `osm.db` toont Beheer "Geen lokale kaartdata": klik "Kaartdata bijwerken"
(of doe de eerste import opnieuw). Tot dan werkt de app met Overpass.

**Terug naar alleen Overpass**: `docker compose exec hike-tracker rm /app/data/osm.db` (de app valt dan direct terug op Overpass).

## 5. Tailscale Funnel (al actief)

Funnel is op 2026-12-02 aangezet en hoeft niet opnieuw. Zo is het ingesteld (ter referentie):
1. Tailscale geïnstalleerd en ingelogd op deze pc.
2. In de Tailscale-beheerconsole (https://login.tailscale.com/admin) HTTPS-certificaten en Funnel toegestaan voor
   dit apparaat (de console/CLI biedt dit aan bij de eerste keer; in de ACL komt een `nodeAttrs`-regel met `funnel`).
3. `tailscale funnel --bg 3000` — blijft actief, ook na herstart van de pc.

Controleren (verandert niets):

```
tailscale funnel status
```

Verwacht: `https://homebound.duiker-fahrenheit.ts.net (Funnel on)` met `|-- / proxy http://127.0.0.1:3000`.
Staat `tailscale` niet in PATH: `& "C:\Program Files\Tailscale\tailscale.exe" funnel status`.

## 6. Pc geschikt maken als server (eenmalig)

- **Slaapstand uit**: Instellingen → Systeem → Energie → Scherm, slaapstand en sluimerstand → slaapstand op
  **Nooit** (aan netstroom). Het scherm mag wel uit. Laptop: bij dichtklappen "Niets doen"
  (Configuratiescherm → Energiebeheer → Het gedrag van de aan/uit-knoppen bepalen).
- **Docker Desktop bij aanmelden starten**: Docker Desktop → Settings → General → "Start Docker Desktop when you
  sign in". De container start daarna vanzelf (`restart: unless-stopped`).
- **Tailscale bij aanmelden starten**: Tailscale-icoon → Preferences → Run at startup (standaard aan).
- **Let op: na een herstart van Windows starten Docker Desktop en Tailscale pas nadat iemand zich heeft aangemeld.** Na een (update-)herstart moet dus iemand op de pc inloggen, anders is de site onbereikbaar. Alternatief: automatisch aanmelden instellen (Sysinternals Autologon of `netplwiz`), met het bijbehorende beveiligingsrisico.
- **Windows Update**: stel actieve uren in rond de hike, zodat de pc niet tijdens de hike herstart.

## 7. Checklist "dag van de hike"

1. Pc aan, aan de lader, slaapstand uit, geen geplande updates.
2. Docker Desktop draait; `docker compose ps` toont `(healthy)`.
3. Tailscale draait; `tailscale funnel status` toont Funnel on.
4. Open https://homebound.duiker-fahrenheit.ts.net/api/health op een telefoon via **4G (niet wifi)** → `{"ok":true}`.
5. Testlogin met één telefoon: leiding inloggen, kaart en route zichtbaar.
6. Hike controleren (route, checkpoints, patrouilles) en **activeren**.
7. Open Beheer via de publieke Funnel-URL (niet via localhost) en controleer bij één team dat de QR-URL (de
   `<title>` van de SVG, of scan hem) begint met `https://homebound.duiker-fahrenheit.ts.net/?code=`.
8. Teamcodes/QR-codes uitdelen; laat elke patrouille inloggen en controleer dat hun positie op de kaart verschijnt.
   **Eén telefoon per patrouille**: twee telefoons op dezelfde code sturen door elkaar heen locaties.
9. Na vertrek: controleer dat elk team op *Loopt* staat (oranje kaart = nog niet gestart), anders **Start** of
   **Start alle** — een team dat niet loopt krijgt geen 5-minutenmeldingen.
10. Na afloop: hike beëindigen, exporteren en een back-up maken (sectie 4).

## 8. Problemen oplossen

| Symptoom | Oorzaak / oplossing |
|---|---|
| URL geeft **502 Bad Gateway** | Stack draait niet. `docker compose ps`; zo nodig `docker compose up -d`. Draait Docker Desktop? |
| URL helemaal onbereikbaar | Pc in slaap/uit, Tailscale niet verbonden, of de pc is herstart en niemand is aangemeld (Docker Desktop en Tailscale starten pas na aanmelden). Check `tailscale funnel status`. |
| Container niet `healthy` / start niet | `docker compose logs --tail 100`. Ontbreekt `LEIDING_CODE` of `TOKEN_SECRET` in `.env`, dan stopt de server direct. |
| Kruispunten zoeken faalt | Overpass (OpenStreetMap-dienst) is overbelast of offline; de server probeert automatisch een tweede server. Probeer later opnieuw of plaats checkpoints handmatig op de kaart. |
| Leiding kan niet inloggen | Controleer de code in `.env`; na wijzigen `docker compose up -d`. |
| Patrouilletelefoon stuurt geen locatie | Locatietoegang voor de browser toestaan, scherm aan laten, app open houden. |
