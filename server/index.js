import { loadConfig } from './config.js';
import { createApp } from './app.js';

const FALLBACK_OVERPASS = 'https://overpass.kumi.systems/api/interpreter';
const config = loadConfig(process.env);

async function postOverpass(url, query) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ data: query }),
  });
  if (!res.ok) throw new Error(`Overpass ${res.status}`);
  return res.json();
}

async function fetchOverpass(query) {
  try {
    return await postOverpass(config.overpassUrl, query);
  } catch {
    return postOverpass(FALLBACK_OVERPASS, query);
  }
}

const { httpServer } = createApp({ db: null, config, fetchOverpass });
httpServer.listen(config.port, () => {
  console.log(`Hike Tracker luistert op poort ${config.port}`);
});
