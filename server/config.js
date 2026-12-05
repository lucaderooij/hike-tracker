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
  };
}
