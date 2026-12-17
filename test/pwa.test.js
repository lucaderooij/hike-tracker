// PWA: installeerbaar manifest, iconen uit het Bospad-beeldmerk en dezelfde <head> op elke app-pagina.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pub = (f) => new URL(`../public/${f}`, import.meta.url);
const read = (f) => readFileSync(pub(f), 'utf8');
const pngMaat = (f) => { const b = readFileSync(pub(f)); assert.equal(b.toString('latin1', 1, 4), 'PNG', f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const APP_PAGINAS = ['index.html', 'patrol.html', 'leiding.html', 'beheer.html', 'scan.html', 'archief.html', 'hike.html', 'nauwkeurigheid.html'];

test('manifest: installeerbaar (naam, id, start_url, standalone, any- en maskable-iconen van 192 en 512 px)', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.name, 'Hike Tracker');
  assert.ok(m.short_name && m.short_name.length <= 12);
  assert.equal(m.id, '/');
  assert.equal(m.start_url, '/');
  assert.equal(m.scope, '/');
  assert.equal(m.display, 'standalone');
  assert.equal(m.lang, 'nl');
  assert.ok(m.description);
  for (const doel of ['any', 'maskable']) {
    for (const maat of ['192x192', '512x512']) {
      const i = m.icons.find((x) => x.purpose === doel && x.sizes === maat);
      assert.ok(i, `${doel} ${maat}`);
      assert.equal(i.type, 'image/png');
      assert.deepEqual(pngMaat(i.src.slice(1)), maat.split('x').map(Number), i.src);
    }
  }
  for (const s of m.shortcuts ?? []) assert.ok(s.name && s.url.startsWith('/'), s.name);
});

test('iconen: apple-touch-icon 180 px en svg-favicon met het beeldmerk', () => {
  assert.deepEqual(pngMaat('icons/apple-touch-icon.png'), [180, 180]);
  assert.match(read('icons/icon.svg'), /^<svg[^>]*viewBox="0 0 48 48"/);
});

test('elke app-pagina: manifest, iconen, Apple-tags, theme-color en service worker', () => {
  for (const p of APP_PAGINAS) {
    const h = read(p);
    assert.match(h, /<link rel="manifest" href="\/manifest\.webmanifest">/, p);
    assert.match(h, /<link rel="icon" href="\/icons\/icon\.svg" type="image\/svg\+xml">/, p);
    assert.match(h, /<link rel="apple-touch-icon" href="\/icons\/apple-touch-icon\.png">/, p);
    assert.match(h, /<meta name="apple-mobile-web-app-title" content="Hike Tracker">/, p);
    assert.match(h, /<meta name="mobile-web-app-capable" content="yes">/, p);
    assert.match(h, /<meta name="theme-color" content="#[0-9a-f]{6}">/, p);
    assert.match(h, /<script src="\/js\/sw-register\.js"><\/script>/, p);
  }
});

test('service worker: nieuwe iconen en installeerscript in de offline-shell', () => {
  const sw = read('sw.js');
  for (const f of ['/icons/icon.svg', '/icons/maskable-192.png', '/icons/maskable-512.png', '/icons/apple-touch-icon.png', '/js/shared/installeer.js']) {
    assert.ok(sw.includes(`'${f}'`), f);
  }
  assert.doesNotMatch(sw, /ht-shell-v70'/);
});

test('inlogscherm: knop "Installeer als app" en uitleg voor iPhone, standaard verborgen', () => {
  const h = read('index.html');
  assert.match(h, /id="installeer"[^>]*hidden/);
  assert.match(h, /id="installeer-knop"[^>]*>Installeer als app</);
  assert.match(h, /id="installeer-ios"[^>]*hidden/);
  assert.match(read('js/login.js'), /from '\.\/shared\/installeer\.js'/);
});
