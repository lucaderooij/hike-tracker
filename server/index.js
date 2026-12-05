import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from './config.js';
import { openDb } from './db/index.js';
import { createApp } from './app.js';
import { createAlertLoop } from './services/alertLoop.js';
import { fetchOverpassAny, OVERPASS_ENDPOINTS } from './geo/osm.js';
import { createOsmLocal } from './services/osmLocal.js';

const config = loadConfig(process.env);

if (config.overpassFile) console.info(`Overpass uit bestand: ${config.overpassFile}`);

async function fetchOverpass(query, opts) {
  // R16: dev/test-only, leest vaste Overpass-data uit een bestand (bv. test/fixtures/demo-overpass.json).
  if (config.overpassFile) return JSON.parse(readFileSync(config.overpassFile, 'utf8'));
  // Uitbreiding Taak 16: OVERPASS_URL eerst, dan overpass-api.de → kumi → private.coffee (geen maps.mail.ru).
  const urls = config.overpassOnly ? [config.overpassUrl] : [...new Set([config.overpassUrl, ...OVERPASS_ENDPOINTS])];
  return fetchOverpassAny(query, urls, opts);
}

mkdirSync(config.dataDir, { recursive: true });
const db = openDb(join(config.dataDir, 'hike-tracker.db'));

// Ronde 2 Taak 1c: lokaal wegennet (apart bestand in dezelfde datamap/volume); Overpass blijft de reserve.
const osmLocal = createOsmLocal({ dataDir: config.dataDir, region: config.osmRegion });
const osmStatus = osmLocal.status().lokaal;
console.info(osmStatus ? `Lokale kaartdata: ${osmStatus.regioNaam}, bijgewerkt op ${new Date(osmStatus.bijgewerktOp ?? osmStatus.verwerktOp).toISOString().slice(0, 10)}`
  : 'Geen lokale kaartdata — kaartdata komt van Overpass');

const { app, httpServer } = createApp({ db, config, fetchOverpass, osmLocal });
// Loop draait altijd; tick() doet niets zolang er geen actieve hike is.
const alertLoop = createAlertLoop(app.locals.deps);
httpServer.listen(config.port, () => {
  console.log(`Hike Tracker luistert op poort ${config.port}`);
  alertLoop.start();
});
