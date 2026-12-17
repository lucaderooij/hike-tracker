// Ronde 2 Taak 1c: regio's voor het lokale wegennet (Geofabrik). Standaard heel Nederland (één bestand, ook grensgebieden
// tussen provincies). Nieuwe regio: id zoals in de Geofabrik-URL plus een Nederlandse naam.
export const OSM_REGIONS = { netherlands: 'Nederland' };
export const OSM_BASE_URL = 'https://download.geofabrik.de/europe';

/** { id, naam, pbfUrl, md5Url, polyUrl } voor een regio-id. */
export function osmRegion(id = 'netherlands', base = OSM_BASE_URL) {
  if (!/^[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(id)) throw new Error(`Ongeldige OSM_REGION: ${id}`);
  const b = base.replace(/\/$/, '');
  return { id: id.split('/').at(-1), naam: OSM_REGIONS[id] ?? id, pbfUrl: `${b}/${id}-latest.osm.pbf`,
    md5Url: `${b}/${id}-latest.osm.pbf.md5`, polyUrl: `${b}/${id}.poly` };
}

/**
 * Vast publiek adres (bv. https://hike.l9j.nl) voor QR-codes en links, of null (dan het adres van het verzoek).
 * Alleen een origin: http(s), zonder pad, query of fragment; een slash aan het eind mag.
 */
export function parsePublicUrl(v) {
  if (!v) return null;
  let u;
  try { u = new URL(v); } catch { throw new Error(`Ongeldige PUBLIC_URL: ${v} (verwacht bv. https://hike.l9j.nl)`); }
  if (!/^https?:$/.test(u.protocol) || u.pathname !== '/' || u.search || u.hash || /[?#]/.test(v) || u.username || u.password) {
    throw new Error(`Ongeldige PUBLIC_URL: ${v} (alleen http(s)://host, zonder pad, query of fragment)`);
  }
  return u.origin;
}

export function loadConfig(env = process.env) {
  if (!env.LEIDING_CODE) throw new Error('LEIDING_CODE ontbreekt');
  if (!env.TOKEN_SECRET) throw new Error('TOKEN_SECRET ontbreekt');
  const port = env.PORT ? Number(env.PORT) : 3000;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Ongeldige PORT: ${env.PORT} (geheel getal 1–65535)`);
  return {
    port,
    dataDir: env.DATA_DIR || './data',
    leidingCode: env.LEIDING_CODE,
    tokenSecret: env.TOKEN_SECRET,
    overpassUrl: env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter',
    // Alleen dev/test: lees Overpass-JSON uit dit bestand i.p.v. het netwerk (R16). Nooit in productie zetten.
    overpassFile: env.OVERPASS_FILE || null,
    // Ronde 2 Taak 1, alleen dev/test: OVERPASS_ONLY=1 → alleen OVERPASS_URL, geen publieke reserveservers.
    overpassOnly: env.OVERPASS_ONLY === '1',
    // Ronde 2 Taak 1c: lokaal wegennet in <dataDir>/osm.db; regio en downloadadres (alleen voor tests anders zetten).
    osmRegion: osmRegion(env.OSM_REGION || 'netherlands', env.OSM_BASE_URL || OSM_BASE_URL),
    // Publiek adres voor QR-codes (productie: https://hike.l9j.nl); null → adres van het verzoek.
    publicUrl: parsePublicUrl(env.PUBLIC_URL),
  };
}

// Ronde 4 Taak 12 (H11, M9): adaptief afstrepen (instelling gpsAdaptief) werkt en is zichtbaar alleen met HT_GPS_ADAPTIEF=1.
// Bij elke aanroep gelezen (niet bij import vastgezet), zodat tests en de simulatiebank de vlag per proces kunnen zetten.
export const gpsAdaptiefToegestaan = (env = process.env) => env.HT_GPS_ADAPTIEF === '1';

/** Instellingen zoals de server ze toepast: zonder de vlag staat gpsAdaptief altijd uit (de opgeslagen waarde blijft staan). */
export function effectieveInstellingen(settings) {
  if (gpsAdaptiefToegestaan() || settings?.gpsAdaptief !== true) return settings;
  return { ...settings, gpsAdaptief: false };
}
