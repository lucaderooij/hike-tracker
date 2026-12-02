// Geo-hulpfuncties. Punten zijn {lat, lon}. Segmentberekeningen in lokale XY (meters).
const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

export function haversineM(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function makeProjector(origin) {
  const kx = R * Math.cos(rad(origin.lat)) * Math.PI / 180, ky = R * Math.PI / 180;
  return {
    toXY: (p) => ({ x: (p.lon - origin.lon) * kx, y: (p.lat - origin.lat) * ky }),
    toLatLon: ({ x, y }) => ({ lat: origin.lat + y / ky, lon: origin.lon + x / kx }),
  };
}

function ptSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return { dist: Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)), t };
}

function segX(a1, a2, b1, b2) {
  const rx = a2.x - a1.x, ry = a2.y - a1.y, sx = b2.x - b1.x, sy = b2.y - b1.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null; // evenwijdig/collineair of nul-lengte
  const qx = b1.x - a1.x, qy = b1.y - a1.y;
  const ta = (qx * sy - qy * sx) / den, tb = (qx * ry - qy * rx) / den;
  const eps = 1e-9;
  if (ta < -eps || ta > 1 + eps || tb < -eps || tb > 1 + eps) return null;
  return { x: a1.x + ta * rx, y: a1.y + ta * ry, ta: Math.max(0, Math.min(1, ta)), tb: Math.max(0, Math.min(1, tb)) };
}

export function distPointSegmentM(p, a, b) {
  const pr = makeProjector(a);
  return ptSeg(pr.toXY(p), pr.toXY(a), pr.toXY(b));
}

export function distSegmentSegmentM(a1, a2, b1, b2) {
  const pr = makeProjector(a1);
  const [A1, A2, B1, B2] = [a1, a2, b1, b2].map(pr.toXY);
  if (segX(A1, A2, B1, B2)) return 0;
  return Math.min(ptSeg(A1, B1, B2).dist, ptSeg(A2, B1, B2).dist, ptSeg(B1, A1, A2).dist, ptSeg(B2, A1, A2).dist);
}

export function segmentIntersection(a1, a2, b1, b2) {
  const pr = makeProjector(a1);
  const r = segX(...[a1, a2, b1, b2].map(pr.toXY));
  if (!r) return null;
  const ll = pr.toLatLon(r);
  return { lat: ll.lat, lon: ll.lon, ta: r.ta, tb: r.tb };
}

export function polylineLengths(points) {
  const out = [];
  let acc = 0;
  points.forEach((p, i) => { if (i > 0) acc += haversineM(points[i - 1], p); out.push(acc); });
  return out;
}

export function bearingDeg(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

export function angleDiffDeg(a, b) {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}
