// Vangnet: elke id die de frontend-JS opvraagt moet in de bijbehorende HTML-pagina staan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../public/' + p, import.meta.url), 'utf8');
const leiding = readdirSync(new URL('../public/js/leiding/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => 'js/leiding/' + f);

const PAIRS = [
  [['js/login.js'], 'index.html'],
  [['js/patrol.js'], 'patrol.html'],
  [leiding, 'leiding.html'],
  [['js/beheer.js'], 'beheer.html'],
  [['js/geschiedenis.js'], 'geschiedenis.html'],
  [['js/hike.js'], 'hike.html'],
];

// Ids die de JS zelf aanmaakt (bijv. via innerHTML) en dus niet in de statische HTML staan.
const ALLOW = new Set([]);

for (const [files, page] of PAIRS) {
  test(`ids used by ${files.join(', ')} exist in ${page}`, () => {
    const html = read(page);
    const ids = new Set();
    for (const f of files) {
      const js = read(f);
      for (const m of js.matchAll(/(?:\$|getElementById)\(\s*['"]([\w-]+)['"]\s*\)/g)) ids.add(m[1]);
      // querySelector('#x …') / querySelectorAll('#x …'): het leidende #id van de selector.
      for (const m of js.matchAll(/querySelector(?:All)?\(\s*['"`]#([\w-]+)/g)) ids.add(m[1]);
    }
    // Als attribuut (\sid="x"), zodat data-id="x" niet meetelt.
    const missing = [...ids].filter((id) => !ALLOW.has(id) && !new RegExp(`\\sid=["']${id}["']`).test(html));
    assert.deepEqual(missing, []);
  });
}
