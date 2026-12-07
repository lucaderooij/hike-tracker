// Ronde 5 Taak 2 (I2, I3, I5, P3–P6): QR bij start en finish — pure functies. Geen routecontrole (geschrapt).
import { createHmac } from 'node:crypto';
import { safeEqual } from '../auth.js';

export const QR_DEFAULT = Object.freeze({ aan: false, codes: 'twee', minLooptijd: { aan: true, minuten: null }, gpsControle: { aan: true },
  wisselCode: { aan: false }, leidingScant: { aan: false } });
export const SOORTEN_SCAN = ['start', 'finish', 'startfinish', 'wissel', 'team'];
export const WISSEL_MS = 30_000;
export const GPS_GRENS_M = 50;
export const SCAN_WINT_MS = 15 * 60_000;
export const LAATSTE_FIX_MS = 120_000;

const SUB = ['minLooptijd', 'gpsControle', 'wisselCode', 'leidingScant'];

/** QR-instellingen van een hike, aangevuld met QR_DEFAULT. Ontbreekt `qr` (oude hike), dan is QR uit. */
export function qrInstellingen(settings) {
  const q = settings?.qr ?? {};
  const out = { ...QR_DEFAULT, ...q };
  for (const k of SUB) out[k] = { ...QR_DEFAULT[k], ...(q[k] ?? {}) };
  return out;
}

/** HMAC-SHA256 van `deel` met de hikesleutel, base64url, eerste 16 tekens. */
export const qrSleutel = (sleutel, deel) => createHmac('sha256', String(sleutel)).update(deel).digest('base64url').slice(0, 16);

// Ronde 6 Taak 3 (Q3): vaste code per post, deel `${hikeId}:post:${checkpointId}`. Niet in SOORTEN_SCAN: wat een
// postscan doet, komt in een latere taak; tot dan weigert POST /api/scan hem.
export const SOORTEN_CODE = [...SOORTEN_SCAN, 'post'];
const deelVan = ({ hikeId, soort, t, teamId, checkpointId }) =>
  `${hikeId}:${soort}${soort === 'wissel' ? `:${t}` : soort === 'team' ? `:${teamId}` : soort === 'post' ? `:${checkpointId}` : ''}`;

export function scanUrl(origin, { hikeId, soort, sleutel, t, teamId, checkpointId }) {
  const p = new URLSearchParams({ h: String(hikeId), s: soort, k: qrSleutel(sleutel, deelVan({ hikeId, soort, t, teamId, checkpointId })) });
  if (soort === 'wissel') p.set('t', String(t));
  if (soort === 'team') p.set('team', String(teamId));
  if (soort === 'post') p.set('cp', String(checkpointId));
  return `${origin}/scan?${p}`;
}

export function controleerCode({ sleutel, hikeId, soort, k, t, teamId, checkpointId, nu }) {
  if (!sleutel || typeof k !== 'string' || !SOORTEN_CODE.includes(soort)) return false;
  if (soort === 'wissel') {
    const cur = Math.floor(nu / WISSEL_MS);
    if (!Number.isInteger(t) || (t !== cur && t !== cur - 1)) return false;
  }
  if (soort === 'team' && !Number.isInteger(teamId)) return false;
  if (soort === 'post' && !Number.isInteger(checkpointId)) return false;
  return safeEqual(k, qrSleutel(sleutel, deelVan({ hikeId, soort, t, teamId, checkpointId })));
}

/** 60 % van de looptijd bij 4 km/u, naar boven afgerond op 5 min, minimaal 5. */
export function voorstelMinuten(routeLengthM) {
  const min = ((Number(routeLengthM) || 0) / 4000) * 60 * 0.6;
  return Math.max(5, Math.ceil(min / 5 - 1e-9) * 5);
}

/**
 * Beslist wat een (geldige) scan doet. `qr.minLooptijd.minuten` moet al ingevuld zijn (null → voorstel, in de service).
 * actie: start | vervang_start | stop | geen. melding: afstand (GPS-controle) of te_vroeg; nooit een blokkade door GPS.
 */
export function beslisScan({ qr, soort, klok, startBy, startAt, hitsSindsStart, nu, afstandM, accuracyM, alVervangen = false }) {
  const afstand = qr.gpsControle?.aan && typeof afstandM === 'number' && afstandM - (accuracyM ?? 0) > GPS_GRENS_M ? 'afstand' : null;
  const uit = (actie, resultaat, melding = null) => ({ actie, resultaat, melding });
  // P5: scan wint van een recente GPS-start (ook bij één code), maar maar één keer per start.
  const vervang = klok.status === 'running' && startBy === 'auto' && startAt != null && nu - startAt <= SCAN_WINT_MS
    && !hitsSindsStart && !alVervangen;
  if ((soort === 'start' || soort === 'startfinish') && (klok.status === 'not_started' || vervang)) {
    return uit(klok.status === 'not_started' ? 'start' : 'vervang_start', 'gestart', afstand);
  }
  if (soort === 'start') return uit('geen', 'al_gestart');
  // Afgedrukte finish (of één code) finisht niet meer als de wisselende code of "leiding scant" aan staat.
  if ((soort === 'finish' || soort === 'startfinish') && (qr.wisselCode?.aan || qr.leidingScant?.aan)) return uit('geen', 'finish_via_leiding');
  if (klok.status === 'not_started') return uit('geen', 'niet_gestart');
  if (klok.status === 'finished') return uit('geen', 'al_gefinisht');
  // Minimale looptijd geldt voor codes die de patrouille zelf scant; leiding die de patrouille scant beslist zelf.
  if (soort !== 'team' && qr.minLooptijd?.aan && klok.elapsedMs < (qr.minLooptijd.minuten ?? 0) * 60_000) {
    return uit('geen', 'te_vroeg', 'te_vroeg');
  }
  return uit('stop', 'gefinisht', afstand);
}
