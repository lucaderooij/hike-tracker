export function loadConfig(env = process.env) {
  if (!env.LEIDING_CODE) throw new Error('LEIDING_CODE ontbreekt');
  if (!env.TOKEN_SECRET) throw new Error('TOKEN_SECRET ontbreekt');
  return {
    port: env.PORT ? Number(env.PORT) : 3000,
    dataDir: env.DATA_DIR || './data',
    leidingCode: env.LEIDING_CODE,
    tokenSecret: env.TOKEN_SECRET,
    overpassUrl: env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter',
    // Alleen dev/test: lees Overpass-JSON uit dit bestand i.p.v. het netwerk (R16). Nooit in productie zetten.
    overpassFile: env.OVERPASS_FILE || null,
  };
}
