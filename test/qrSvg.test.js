import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import QRCode from 'qrcode';
import { qrSvg, logoBox, logoPast, QR_MARGIN } from '../server/services/qrSvg.js';

const AP = createRequire(import.meta.url)('qrcode/lib/core/alignment-pattern.js');
const PROD = 'https://homebound.duiker-fahrenheit.ts.net/?code=ABC123';
const LANG = 'https://homebound.duiker-fahrenheit.ts.net:1234/?code=ABC123'; // 60 tekens → versie 7

const raakt = (n, version, s, e) => {
  const finder = [[0, 0], [0, n - 8], [n - 8, 0]].some(([r, c]) => r < e && r + 8 > s && c < e && c + 8 > s);
  const align = AP.getPositions(version).some(([r, c]) => r - 2 < e && r + 3 > s && c - 2 < e && c + 3 > s);
  return finder || align;
};

test('lengtes van de test-URL\'s', () => {
  assert.equal(PROD.length, 55); assert.equal(QRCode.create(PROD, { errorCorrectionLevel: 'H' }).version, 6);
  assert.equal(LANG.length, 60); assert.equal(QRCode.create(LANG, { errorCorrectionLevel: 'H' }).version, 7);
});

for (const url of [PROD, 'http://localhost:3001/?code=ABC123', 'https://localhost:49999/?code=ZZ99XY']) {
  test(`QR met logo: foutcorrectie H, logo gecentreerd en vrij van patronen (${url})`, async () => {
    const svg = await qrSvg(url);
    const qr = QRCode.create(url, { errorCorrectionLevel: 'H' });
    const n = qr.modules.size;
    const vb = Number(svg.match(/viewBox="0 0 (\d+) \1"/)[1]);
    assert.equal(vb - 2 * QR_MARGIN, n, 'modulebreedte past bij foutcorrectie H');
    assert.ok(svg.includes(`<title>${url}</title>`));
    assert.equal((svg.match(/<svg/g) || []).length, 1, 'geen genest <svg>');
    const g = svg.match(/<g data-logo="hike-tracker"><rect x="(\d+)" y="\1" width="(\d+)" height="\2"[^>]*fill="#ffffff"\/><g transform="translate\((\d+) \3\) scale\(([\d.]+)\)">/);
    assert.ok(g, 'logo-element aanwezig');
    const [x, clear, lx, sc] = g.slice(1).map(Number);
    const l = Math.round(sc * 48);
    assert.equal(x - QR_MARGIN, n - (x - QR_MARGIN) - clear, 'exact gecentreerd');
    assert.equal(lx, x + 1); assert.equal(clear, l + 2);
    assert.ok(clear <= 0.3 * n); assert.ok(Math.abs(l / n - 0.22) <= 0.04);
    assert.ok(!/var\(--/.test(svg));
    assert.ok(!raakt(n, qr.version, x - QR_MARGIN, x - QR_MARGIN + clear));
  });
}

test('URL van 60 tekens (versie 7): geen logo, QR blijft geldig', async () => {
  const svg = await qrSvg(LANG);
  assert.ok(!svg.includes('data-logo'));
  assert.ok(svg.includes(`<title>${LANG}</title>`));
});

test('versies 1–40 (H): logo alleen als geen zoek- of uitlijnpatroon geraakt wordt', () => {
  const met = [];
  for (let v = 1; v <= 40; v++) {
    const n = 17 + 4 * v; const b = logoBox(n);
    assert.ok(b.clear <= 0.3 * n); assert.equal((n - b.clear) % 2, 0);
    assert.equal(logoPast(v), !raakt(n, v, b.start, b.start + b.clear), `versie ${v}`);
    if (logoPast(v)) met.push(v);
  }
  // Vast anker, los van de formule: bij H past het logo alleen in versie 1–6 en 20 (onafhankelijk nagerekend per cel).
  assert.deepEqual(met, [1, 2, 3, 4, 5, 6, 20]);
});
