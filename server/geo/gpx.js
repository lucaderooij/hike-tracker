// GPX inlezen: trk (alle segmenten aaneen) heeft voorrang boven rte. Waypoints worden genegeerd.
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { haversineM } from './geo.js';

const ARRAYS = new Set(['trk', 'trkseg', 'trkpt', 'rte', 'rtept']);
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseAttributeValue: false,
  removeNSPrefix: true,
  isArray: (name) => ARRAYS.has(name),
});

const toPt = (p) => ({ lat: Number(p?.['@_lat']), lon: Number(p?.['@_lon']) });
const valid = (p) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
const nameOf = (n) => (n == null ? null : typeof n === 'object' ? String(n['#text'] ?? '').trim() || null : String(n).trim() || null);

export function parseGpx(xml) {
  if (typeof xml !== 'string' || !xml.trim() || XMLValidator.validate(xml) !== true) throw new Error('Ongeldig GPX-bestand');
  let doc;
  try { doc = parser.parse(xml); } catch { throw new Error('Ongeldig GPX-bestand'); }
  const gpx = doc?.gpx;
  if (gpx === undefined) throw new Error('Ongeldig GPX-bestand');

  const trks = Array.isArray(gpx?.trk) ? gpx.trk : [];
  const rtes = Array.isArray(gpx?.rte) ? gpx.rte : [];
  let raw = trks.flatMap((t) => (t?.trkseg ?? []).flatMap((s) => s?.trkpt ?? []));
  let src = trks;
  if (!raw.length) { raw = rtes.flatMap((r) => r?.rtept ?? []); src = rtes; }

  const points = [];
  for (const p of raw.map(toPt).filter(valid)) {
    if (points.length && haversineM(points.at(-1), p) < 0.5) continue;
    points.push(p);
  }
  if (!points.length) throw new Error('GPX bevat geen route of track');

  let lengthM = 0;
  for (let i = 1; i < points.length; i++) lengthM += haversineM(points[i - 1], points[i]);
  const name = nameOf(src[0]?.name) ?? nameOf(gpx?.metadata?.name);
  return { name, points, lengthM };
}
