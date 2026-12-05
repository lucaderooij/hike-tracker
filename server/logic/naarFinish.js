// Ronde 3 Taak 9 (G11, L9): looproute van de eigen positie naar de finish (laatste routepunt) voor een gestopte patrouille.
// Over het wegennet (shortestPath, zoals navigate.js en "Breng mij terug"); zonder wegennet of buiten het kaartgebied
// een rechte lijn met bijbenadering = true.
import { shortestPath } from '../geo/shortestPath.js';
import { haversineM } from '../geo/geo.js';

const WALK_KMH = 5;
const ll = (p) => (Array.isArray(p) ? { lat: p[0], lon: p[1] } : p);
export const loopMinuten = (m) => Math.max(1, Math.round((m / 1000 / WALK_KMH) * 60));

/** @returns {{ pad: number[][], afstandM: number, loopMin: number, bijbenadering: boolean, finish: number[] } | null} */
export function naarFinish({ route, graph, pos }) {
  if (!route?.length) return null;
  const doel = ll(route.at(-1));
  const finish = [doel.lat, doel.lon];
  const r = graph ? shortestPath(graph, pos, doel) : null;
  if (r) {
    // Pad begint bij de eigen positie: het stukje naar het wegennet hoort erbij (lijn en afstand).
    const pad = r.path.map((p) => (Array.isArray(p) ? p : [p.lat, p.lon]));
    const aanloopM = pad.length ? haversineM(pos, ll(pad[0])) : 0;
    if (aanloopM > 0) pad.unshift([pos.lat, pos.lon]);
    const afstandM = Math.round(r.distanceM + aanloopM);
    return { pad, afstandM, loopMin: loopMinuten(afstandM), bijbenadering: false, finish };
  }
  const afstandM = Math.round(haversineM(pos, doel));
  return { pad: [[pos.lat, pos.lon], finish], afstandM, loopMin: loopMinuten(afstandM), bijbenadering: true, finish };
}
