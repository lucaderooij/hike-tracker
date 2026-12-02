import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from './config.js';
import { openDb } from './db/index.js';
import { createApp } from './app.js';
import { createAlertLoop } from './services/alertLoop.js';
import { fetchOverpass as postOverpass } from './geo/osm.js';

const FALLBACK_OVERPASS = 'https://overpass.kumi.systems/api/interpreter';
const config = loadConfig(process.env);

async function fetchOverpass(query) {
  try {
    return await postOverpass(config.overpassUrl, query);
  } catch (err) {
    console.warn(`Overpass primair faalde (${err.cause?.message ?? err.message}), fallback naar kumi`);
    return postOverpass(FALLBACK_OVERPASS, query);
  }
}

mkdirSync(config.dataDir, { recursive: true });
const db = openDb(join(config.dataDir, 'hike-tracker.db'));

const { app, httpServer } = createApp({ db, config, fetchOverpass });
// Loop draait altijd; tick() doet niets zolang er geen actieve hike is.
const alertLoop = createAlertLoop(app.locals.deps);
httpServer.listen(config.port, () => {
  console.log(`Hike Tracker luistert op poort ${config.port}`);
  alertLoop.start();
});
