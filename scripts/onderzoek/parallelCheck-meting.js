#!/usr/bin/env node
// Ronde 4 Taak 7 (O7.3): kosten van de parallelle-wegencheck per gebied: opbouwtijd, geheugen (heap vóór/na, met gc) en rekentijd
// per fix (p50/p95) voor fixes tot 40 m naast de route. Draaien met: node --expose-gc scripts/onderzoek/parallelCheck-meting.js
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OMGEVINGEN, FIXTURE_DIR } from '../simulatie/omgevingen.js';
import { maakCheck } from './parallelCheck.js';

const gc = globalThis.gc ?? (() => {});
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
let seed = 7; const u = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const uit = [];
for (const o of OMGEVINGEN) {
  const fx = JSON.parse(readFileSync(join(FIXTURE_DIR, `${o.naam}.json`), 'utf8'));
  const route = fx.route.map(([lat, lon]) => ({ lat, lon }));
  const ways = fx.wegen.elements.filter((e) => e.type === 'way').length;
  gc(); gc(); const h0 = process.memoryUsage().heapUsed;
  const t0 = performance.now();
  const c = maakCheck(fx.wegen, route);
  const bouwMs = performance.now() - t0;
  // geheugen: 10 extra exemplaren vasthouden en delen door 10 (één meting is te klein t.o.v. de ruis van de gc)
  const vast = Array.from({ length: 10 }, () => maakCheck(fx.wegen, route));
  gc(); gc(); const h1 = (process.memoryUsage().heapUsed - h0) / vast.length + h0;
  const fixes = Array.from({ length: 20000 }, () => {
    const p = route[Math.floor(u() * route.length)], r = 40 * Math.sqrt(u()), a = 2 * Math.PI * u();
    return { lat: p.lat + (r * Math.sin(a)) / 111195, lon: p.lon + (r * Math.cos(a)) / (111195 * Math.cos((p.lat * Math.PI) / 180)) };
  });
  for (const f of fixes.slice(0, 2000)) c.andereWegDichter(f, { gang: true }); // opwarmen
  const t = { zonder: [], gang: [] }; let ja = 0, jaG = 0;
  for (const f of fixes) {
    let s = performance.now(); ja += c.andereWegDichter(f); t.zonder.push(performance.now() - s);
    s = performance.now(); jaG += c.andereWegDichter(f, { gang: true }); t.gang.push(performance.now() - s);
  }
  uit.push({ gebied: o.naam, ways, ...c.stats, bouwMs: +bouwMs.toFixed(1), heapMB: +((h1 - h0) / 2 ** 20).toFixed(2), json: +(JSON.stringify(fx.wegen).length / 2 ** 20).toFixed(2),
    p50: +(pct(t.zonder, 0.5) * 1000).toFixed(1), p95: +(pct(t.zonder, 0.95) * 1000).toFixed(1), p50g: +(pct(t.gang, 0.5) * 1000).toFixed(1), p95g: +(pct(t.gang, 0.95) * 1000).toFixed(1),
    andereWeg: +(ja / fixes.length * 100).toFixed(1), andereWegGang: +(jaG / fixes.length * 100).toFixed(1) });
}
console.log(JSON.stringify(uit, null, 1));
