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
```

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

Maak een back-up vóór en na elke hike. Hikes zijn daarnaast los te exporteren via Geschiedenis.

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
