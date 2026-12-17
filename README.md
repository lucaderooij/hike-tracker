# Hike Tracker

Zelf-gehoste webapp voor scoutinghikes:

- **Patrouilles** melden zich aan met een teamcode; hun telefoon (PWA, scherm blijft aan) deelt live de locatie
  en toont alleen de lopende tijd, laatste verzending en GPS-nauwkeurigheid.
- **Leiding** ziet een kaart met de GPX-route, live posities van alle patrouilles (rood/geel/blauw/groen) en
  leiding, automatisch afgestreepte kruispunt-checkpoints, meldingen bij 5 minuten zonder checkpoint,
  tijdmeting met pauze/correcties en een archief van alle hikes.

Stack: Node.js ≥ 24 (ESM, `node:sqlite`), Express, Socket.IO, Leaflet. Geen bundler, geen frontend-framework.

## Ontwikkelen

Git Bash:

```
npm i
npm test
PORT=3001 LEIDING_CODE=test TOKEN_SECRET=test DATA_DIR=./data node server/index.js
```

PowerShell:

```
npm i
npm test
$env:PORT='3001'; $env:LEIDING_CODE='test'; $env:TOKEN_SECRET='test'; $env:DATA_DIR='./data'; node server/index.js
```

Open http://localhost:3001. Nep-patrouilles laten lopen: `node scripts/simulate.js` (zie het script voor opties).
Offline of als Overpass plat ligt: voeg `OVERPASS_FILE=test/fixtures/demo-overpass.json` toe
(alleen voor ontwikkeling, nooit in productie).

## Productie

Docker Compose-stack, alleen publiek bereikbaar via **https://hike.l9j.nl** (Cloudflare Tunnel). Installeerbaar als app (PWA).
Zie [docs/DEPLOY.md](docs/DEPLOY.md).

## Documentatie

- [docs/DEPLOY.md](docs/DEPLOY.md) — uitrollen, back-ups, checklist dag van de hike
- [docs/HANDOVER.md](docs/HANDOVER.md) — overdracht en status
- [docs/DECISIONS.md](docs/DECISIONS.md) — vastgelegde beslissingen
