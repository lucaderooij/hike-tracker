import { test } from 'node:test';
import assert from 'node:assert/strict';
import { haversineM, makeProjector, distPointSegmentM, distSegmentSegmentM, segmentIntersection, polylineLengths, bearingDeg, angleDiffDeg } from '../server/geo/geo.js';

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} not within ${tol} of ${b}`);

test('haversine Amsterdam CS -> Dam (<0.5% van referentie)', () => {
  const d = haversineM({ lat: 52.3791, lon: 4.9003 }, { lat: 52.3731, lon: 4.8926 });
  // Onafhankelijke referentie (vlakke benadering, 1 graad lat = 111195 m): dLat 667.2 m, dLon 522.5 m -> 847.4 m.
  // De in het plan genoemde 830 m klopt geometrisch niet; zie docs/DECISIONS.md.
  const ref = Math.hypot(0.006 * 111195, 0.0077 * 111195 * Math.cos((52.3761 * Math.PI) / 180));
  assert.ok(Math.abs(d - ref) / ref < 0.005, `${d} vs ${ref}`);
  near(d, 847, 10);
});

test('projector round-trip', () => {
  const pr = makeProjector({ lat: 52.3, lon: 4.9 });
  const p = { lat: 52.301, lon: 4.902 };
  const back = pr.toLatLon(pr.toXY(p));
  near(back.lat, p.lat, 1e-9); near(back.lon, p.lon, 1e-9);
  const xy = pr.toXY(p); near(Math.hypot(xy.x, xy.y), haversineM({ lat: 52.3, lon: 4.9 }, p), 0.5);
});

const pr = makeProjector({ lat: 52.3, lon: 4.9 });
const P = (x, y) => pr.toLatLon({ x, y });

test('distPointSegmentM: 10 m ten noorden van midden', () => {
  const r = distPointSegmentM(P(0, 10), P(-50, 0), P(50, 0));
  near(r.dist, 10, 0.2); near(r.t, 0.5, 0.01);
});

test('distPointSegmentM: nul-lengte segment', () => {
  const r = distPointSegmentM(P(3, 4), P(0, 0), P(0, 0));
  near(r.dist, 5, 0.05); assert.equal(r.t, 0);
});

test('segmentIntersection kruisend', () => {
  const r = segmentIntersection(P(-50, 0), P(50, 0), P(10, -30), P(10, 30));
  assert.ok(r);
  near(haversineM(r, P(10, 0)), 0, 0.5); near(r.ta, 0.6, 0.01); near(r.tb, 0.5, 0.01);
});

test('segmentIntersection niet kruisend / evenwijdig -> null', () => {
  assert.equal(segmentIntersection(P(0, 0), P(10, 0), P(20, -5), P(20, 5)), null);
  assert.equal(segmentIntersection(P(0, 0), P(10, 0), P(0, 5), P(10, 5)), null);
});

test('distSegmentSegmentM evenwijdig 20 m', () => {
  near(distSegmentSegmentM(P(0, 0), P(100, 0), P(0, 20), P(100, 20)), 20, 0.2);
  assert.equal(distSegmentSegmentM(P(-50, 0), P(50, 0), P(10, -30), P(10, 30)), 0);
});

test('angleDiffDeg / bearingDeg', () => {
  assert.equal(angleDiffDeg(350, 10), 20);
  assert.equal(angleDiffDeg(10, 350), 20);
  near(bearingDeg(P(0, 0), P(0, 100)), 0, 0.5);
  near(bearingDeg(P(0, 0), P(100, 0)), 90, 0.5);
  near(bearingDeg(P(0, 0), P(-100, 0)), 270, 0.5);
});

test('polylineLengths', () => {
  const pts = [P(0, 0), P(100, 0), P(100, 50)];
  const L = polylineLengths(pts);
  assert.equal(L[0], 0); assert.ok(L[1] > 0 && L[2] > L[1]);
  near(L[2], haversineM(pts[0], pts[1]) + haversineM(pts[1], pts[2]), 1e-6);
});
