import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from './config.js';
import { openDb } from './db/index.js';
import { createApp } from './app.js';
import { createAlertLoop } from './services/alertLoop.js';
import { fetchOverpassAny, OVERPASS_ENDPOINTS } from './geo/osm.js';
import { createOsmLocal } from './services/osmLocal.js';

const config = loadConfig(process.env);

// Ronde 2 Taak 16: prestatiemeting (alleen met HT_PERF=1). Event-loop-vertraging per interval en cumulatief naar stdout;
// geen endpoint. Interval in ms via HT_PERF_MS (standaard 30000).
if (process.env.HT_PERF === '1') {
  const { monitorEventLoopDelay } = await import('node:perf_hooks');
  const per = monitorEventLoopDelay({ resolution: 10 }); per.enable();
  const totaal = monitorEventLoopDelay({ resolution: 10 }); totaal.enable();
  const ms = (ns) => (ns / 1e6).toFixed(1);
  const regel = (h) => `p50=${ms(h.percentile(50))} p95=${ms(h.percentile(95))} p99=${ms(h.percentile(99))} max=${ms(h.max)} ms`;
  setInterval(() => {
    console.log(`[perf] event-loop interval ${regel(per)} | totaal ${regel(totaal)}`);
    per.reset();
  }, Number(process.env.HT_PERF_MS) || 30000).unref();
}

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
console.info(osmStatus ? `Lokale kaartdata: ${osmStatus.regioNaam}. ${osmStatus.tekst}`
  : 'Geen lokale kaartdata — kaartdata komt van Overpass');

const { app, httpServer } = createApp({ db, config, fetchOverpass, osmLocal });
// Ronde 4 Taak 4: afgeronde hikes die nog niet in de nauwkeurigheidskaart zitten alsnog verwerken.
try {
  const t0 = Date.now();
  const { verwerkt } = app.locals.deps.nauwkeurigheidKaart.inhalen();
  if (verwerkt) console.info(`Nauwkeurigheidskaart: ${verwerkt} hike(s) verwerkt in ${Date.now() - t0} ms`);
} catch (e) { console.error(`Nauwkeurigheidskaart: inhalen mislukt (${e.message})`); }
// Ronde 5 Taak 6: voorstel-runs die bij een herstart nog 'bezig' waren opnieuw rekenen (oude voorstellen eerst weg).
try {
  const t0 = Date.now();
  const { verwerkt } = app.locals.deps.voorstelService.inhalen();
  if (verwerkt) console.info(`Voorstellen: ${verwerkt} hike(s) verwerkt in ${Date.now() - t0} ms`);
} catch (e) { console.error(`Voorstellen: inhalen mislukt (${e.message})`); }
// Loop draait altijd; tick() doet niets zolang er geen actieve hike is.
const alertLoop = createAlertLoop(app.locals.deps);
httpServer.listen(config.port, () => {
  console.log(`Hike Tracker luistert op poort ${config.port}`);
  alertLoop.start();
});
