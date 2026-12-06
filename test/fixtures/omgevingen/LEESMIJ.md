# Fixtures simulatiebank (ronde 4, taak 3)

Zeven gebieden van ± 1,8 × 1,8 km voor `scripts/simulatie/` en `test/simulatie.test.js`. Gemaakt met

```
node scripts/simulatie/maak-fixtures.js --osmdb <kopie van osm.db> --pbf <map met <provincie>-latest.osm.pbf>
```

Per bestand (`<naam>.json`):
- `wegen`: alle wegen en privéterreinen in het vak, in Overpass-vorm (zoals `buildGraph`/`walkGraph` ze gebruiken), uit een kopie van
  de offline kaartdata van de app (`osm.db`, import van Geofabrik `netherlands-latest.osm.pbf`). Alleen de tags die de app gebruikt.
- `vlakken`: bos, heide, weiland, water, bebouwing en hoogbouw (gebouwen alleen met `building:levels` of `height`; hoogbouw = ≥ 6 lagen
  of ≥ 20 m), uit de Geofabrik-bestanden van de provincies, gelezen met `server/geo/pbf.js`. Geknipt op het vak, vereenvoudigd
  (Douglas-Peucker 2 m), vlakken < 50 m² weg. Binnenringen van multipolygonen worden niet bewaard.
- `route`: de vaste rondroute (gekozen met `zoekRondroute` in `scripts/simulatie/routes.js`).
- `bron`: herkomst en datum van de gegevens.

Coördinaten op 6 decimalen. Er zitten geen persoonsgegevens of hikegegevens in.

**Bron:** © OpenStreetMap-bijdragers, beschikbaar onder de Open Database License (ODbL), https://www.openstreetmap.org/copyright.
Uittreksels via Geofabrik GmbH (https://download.geofabrik.de/). De downloads en de kopie van `osm.db` staan niet in git.

## Aandeel routelengte per ruistype (steekproef elke 5 m, `omgevingsKaart`)

| gebied | open | dorp | bos | holle weg / hellingbos | hoogbouw | cps (bos / holle weg / hoogbouw) |
|---|---|---|---|---|---|---|
| Abcoude (noordrand en Gein) | 31 % | 63 % | 6 % | 0 % | 0 % | 0 / 0 / 0 van 25 |
| Veluwe (bij Hoog Soeren) | 25 % | 21 % | 53 % | 0 % | 0 % | 9 / 0 / 0 van 21 |
| Ginkelse heide (Ede) | 86 % | 5 % | 9 % | 0 % | 0 % | 5 / 0 / 0 van 23 |
| Krimpenerwaard (polder bij Haastrecht) | 100 % | 0 % | 0 % | 0 % | 0 % | 0 / 0 / 0 van 20 |
| Zuid-Limburg (Vijlenerbos) | 30 % | 4 % | 0 % | 66 % | 0 % | 0 / 12 / 0 van 21 |
| Rotterdam (Katendrecht, Kop van Zuid) | 23 % | 66 % | 0 % | 0 % | 11 % | 0 / 0 / 4 van 25 |
| Drouwenerzand (Drenthe) | 41 % | 23 % | 36 % | 0 % | 0 % | 8 / 0 / 0 van 22 |

Rotterdam haalt geen 25 % hoogbouw: in OSM hebben weinig gebouwen een aantal lagen of hoogte, en vakken met meer hoogbouw (Wilhelminapier, Weena) gaven binnen de regels (4–6 km, 15–25 checkpoints) geen rondroute.
