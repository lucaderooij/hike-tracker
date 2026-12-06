// Pagina's van de leiding: doorverwijzing Geschiedenis → Archief en één menuknop (ronde 2, Taak 3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const read = (p) => readFileSync(join(PUBLIC, p), 'utf8');

test('/geschiedenis.html stuurt door naar /archief.html', async () => {
  const { httpServer, io } = createApp({ db: null, config: loadConfig({ LEIDING_CODE: 'x', TOKEN_SECRET: 'y' }) });
  await new Promise((r) => httpServer.listen(0, r));
  try {
    const base = `http://localhost:${httpServer.address().port}`;
    const res = await fetch(`${base}/geschiedenis.html`, { redirect: 'manual' });
    assert.equal(res.status, 301);
    assert.equal(res.headers.get('location'), '/archief.html');
    const archief = await fetch(`${base}/archief.html`);
    assert.equal(archief.status, 200);
    assert.match(await archief.text(), /<h1 class="ht-balk__titel">Archief<\/h1>/);
  } finally {
    io.close();
    await new Promise((r) => httpServer.close(() => r()));
  }
});

test('nergens in de UI staat nog "Geschiedenis"', () => {
  const hits = [];
  const walk = (dir) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) { if (f !== 'vendor' && f !== 'fonts' && f !== 'icons') walk(p); continue; }
      if (!/\.(html|js|css|webmanifest)$/.test(f)) continue;
      if (/Geschiedenis/.test(readFileSync(p, 'utf8'))) hits.push(p);
    }
  };
  walk(PUBLIC);
  assert.deepEqual(hits, []);
});

test('leiding, beheer, archief en hike-detail: alleen logo, titel en de menuknop in de balk', () => {
  const pages = { 'leiding.html': ['js/leiding/main.js', 'live'], 'beheer.html': ['js/beheer.js', 'beheer'], 'archief.html': ['js/archief.js', 'archief'], 'hike.html': ['js/hike.js', 'archief'], 'nauwkeurigheid.html': ['js/nauwkeurigheid.js', 'nauwkeurigheid'] };
  for (const [page, [js, actief]] of Object.entries(pages)) {
    const header = read(page).match(/<header[\s\S]*?<\/header>/)[0];
    assert.doesNotMatch(header, /bh-nav|leiding-menu|<details/, `${page}: losse navigatie in de balk`);
    // Schakelaars mogen alleen in de verborgen houder staan die maakMenu leegt.
    const zichtbaar = header.replace(/<div id="menu-schakelaars" hidden>[\s\S]*?\n    <\/div>\n/, '');
    assert.doesNotMatch(zichtbaar, /<button|<nav|<input/, `${page}: knop buiten het menu`);
    assert.ok(read(js).includes(`maakMenu(`) && read(js).includes(`actief: '${actief}'`), `${page}: maakMenu met actief=${actief}`);
  }
  assert.match(read('js/leiding/main.js'), /schakelaars: \[\.\.\.\$\('menu-schakelaars'\)\.children\]/);
});

test('menu.js: Live kaart, Beheer, Archief en de knop "Menu" met drie streepjes', () => {
  const js = read('js/shared/menu.js');
  for (const s of ["'Live kaart'", "'Beheer'", "'Archief'", "'/leiding.html'", "'/beheer.html'", "'/archief.html'", "icon('menu')", '<span>Menu</span>', 'closeOnOutside(menu)', "aria-current"]) assert.ok(js.includes(s), s);
  const sw = read('sw.js');
  for (const s of ["'/js/shared/menu.js'", "'/js/shared/info.js'", "'/archief.html'", "'/js/archief.js'", "'/css/archief.css'", "'/nauwkeurigheid.html'", "'/js/nauwkeurigheid.js'", "'/css/nauwkeurigheid.css'", "'/js/shared/mediaanBand.js'"]) assert.ok(sw.includes(s), s);
  // Ronde 4 Taak 5: nauwkeurigheidskaart in het menu en vanuit het GPS-overzicht in beheer.
  assert.ok(js.includes("'/nauwkeurigheid.html'") && js.includes("'Nauwkeurigheidskaart'"));
  assert.match(read('beheer.html'), /href="\/nauwkeurigheid.html"[^>]*>[^<]*Bekijk de nauwkeurigheidskaart/);
  assert.doesNotMatch(sw, /ht-shell-v18'/);
});
