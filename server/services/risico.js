// Ronde 5 Taak 5 (I6, I7, P8): risico van checkpoints uit de lokale kaartdata (osm.db, tabel `vlak`) en de eigen
// nauwkeurigheidskaart. Zonder `vlak` (of zonder osm.db) → klasse null, zonder fout. De vlakken gaan nooit mee naar buiten.
import { DREMPELS, risicoVan, mediaanBandVan } from '../logic/risico.js';
import { celVan, zichtbaar } from '../logic/nauwkeurigheidKaart.js';

const ZOEK_M = Math.max(DREMPELS.straalBosM, DREMPELS.straalGebouwM);
const ONBEKEND = Object.freeze({ klasse: null, redenen: [] });

/**
 * osmDb: { vlakken: boolean, vlakkenRond(lat, lon, m) } (openOsmDb) of null; nkCel: (sleutel) → cel uit nk_cel of null.
 * → { klasse: 'laag'|'midden'|'hoog'|null, redenen: string[] }
 */
export function bepaalRisico({ osmDb, nkCel } = {}, cp) {
  if (!osmDb?.vlakken || typeof osmDb.vlakkenRond !== 'function') return { ...ONBEKEND, redenen: [] };
  const vlakken = osmDb.vlakkenRond(cp.lat, cp.lon, ZOEK_M);
  let band = null;
  if (nkCel) {
    const cel = nkCel(celVan(cp.lat, cp.lon).sleutel);
    if (cel && zichtbaar(cel)) band = mediaanBandVan(cel.gemeten);
  }
  return risicoVan(cp, vlakken, band);
}

/**
 * Zet het risico van alle checkpoints van een hike (concept of bij activeren). Een afgeronde hike wordt nooit herberekend.
 * Fouten bij het opzoeken: loggen en klasse null (het risico mag berekenen/verplaatsen/activeren nooit breken).
 */
export function createRisico({ repo, osmLocal = null, log = console }) {
  const bron = () => { try { return osmLocal?.vlakBron?.() ?? null; } catch { return null; } };
  const nkCel = (s) => repo.nkCel(s);

  function voorCheckpoint(cp, osmDb = bron()) {
    try { return bepaalRisico({ osmDb, nkCel }, cp); } catch (e) {
      log.error?.(`Risico niet bepaald: ${e.message}`); return { klasse: null, redenen: [] };
    }
  }

  function zetVoorHike(hikeId, { alleen, alleenOntbrekend = false } = {}) {
    const hike = repo.getHike(Number(hikeId));
    if (!hike || hike.status === 'finished') return 0;
    const osmDb = bron();
    let n = 0;
    for (const cp of repo.listCheckpoints(hike.id)) {
      if (alleen && !alleen.includes(cp.id)) continue;
      if (alleenOntbrekend && cp.risico != null) continue; // activeren: bestaande klasse nooit overschrijven
      const r = voorCheckpoint(cp, osmDb);
      repo.updateCheckpoint(cp.id, { risico: r.klasse, risicoRedenen: r.klasse == null ? null : JSON.stringify(r.redenen) });
      n++;
    }
    return n;
  }

  return { voorCheckpoint, zetVoorHike, beschikbaar: () => !!bron()?.vlakken };
}
