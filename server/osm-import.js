#!/usr/bin/env node
// Ronde 2 Taak 1c: lokaal wegennet importeren uit een bestaand bestand (eerste import, of zonder download vanuit de app).
//   node server/osm-import.js <bestand.osm.pbf> <bestand.poly>
// Schrijft <DATA_DIR>/osm.db (DATA_DIR standaard ./data; in Docker /app/data). Verwerkt in een worker naar een tijdelijk
// bestand en schakelt dan in één stap om; een draaiende server ziet het nieuwe bestand bij de volgende opzoeking.
// Het PBF-bestand blijft staan (zelf verwijderen). Regio-naam: OSM_REGION (standaard netherlands → "Nederland").
import { readFileSync, mkdirSync } from 'node:fs';
import { createOsmLocal } from './services/osmLocal.js';
import { osmRegion } from './config.js';

const [pbf, poly] = process.argv.slice(2);
if (!pbf || !poly) { console.error('gebruik: node server/osm-import.js <bestand.osm.pbf> <bestand.poly>'); process.exit(2); }
const dataDir = process.env.DATA_DIR || './data';
mkdirSync(dataDir, { recursive: true });
const region = osmRegion(process.env.OSM_REGION || 'netherlands');
const local = createOsmLocal({ dataDir, region });
const t0 = Date.now(); let lastP = -1;
try {
  const meta = await local.importFile(pbf, readFileSync(poly, 'utf8'), (p) => {
    if (p.procent >= lastP + 5) { lastP = p.procent; console.log(`${p.procent}% (${p.fase})`); }
  });
  console.log(JSON.stringify({ ...meta, bestand: local.file, seconden: Math.round((Date.now() - t0) / 1000) }, null, 2));
  local.close();
} catch (e) {
  console.error('Import mislukt:', e.message);
  process.exit(1);
}
