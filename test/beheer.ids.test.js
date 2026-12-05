// Beheer-instellingen: toelichtingen achter een ⓘ (ronde 2, Taak 4 / F5), in eenvoudige taal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../public/' + p, import.meta.url), 'utf8');
const html = read('beheer.html');
const form = html.slice(html.indexOf('id="settings-form"'), html.indexOf('</form>', html.indexOf('id="settings-form"')));
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const infos = [...form.matchAll(/data-info="([^"]*)"/g)].map((m) => decode(m[1]));

test('geen vaste toelichting meer onder een instelling', () => {
  assert.doesNotMatch(html, /bh-veldhulp|ht-veld__hulp/);
});

test('elke instelling met een toelichting heeft een ⓘ naast de titel', () => {
  const namen = [...form.matchAll(/<input[^>]*\sname="(\w+)"/g)].map((m) => m[1]);
  assert.ok(namen.length >= 13, `instellingen gevonden: ${namen.length}`);
  for (const n of namen) {
    const veld = form.split('\n').find((r) => r.includes(`name="${n}"`));
    assert.match(veld, /data-info="/, `${n} heeft geen ⓘ`);
  }
  // Labels van genummerde velden horen bij hun invoer (label for → input id), want de ⓘ staat buiten het label.
  for (const m of form.matchAll(/<label class="ht-veld__label" for="([\w-]+)"/g)) assert.match(form, new RegExp(`id="${m[1]}"`));
});

test('toelichtingen: hoogstens 3 korte zinnen, geen vaktermen', () => {
  assert.ok(infos.length >= 13);
  for (const t of infos) {
    const zinnen = t.split(/(?<=[.!?])\s+(?=[A-Z"])/).filter(Boolean);
    assert.ok(zinnen.length <= 3, `te veel zinnen: ${t}`);
    for (const z of zinnen) assert.ok(z.split(/\s+/).length <= 25, `zin te lang: ${z}`);
    assert.doesNotMatch(t, /GPS-fix|fix\b|matchtolerantie|voortgangsvenster|voortgangsmarge|vooruitkijkvenster|mediaan|\bp\d+\b/i, t);
  }
});

test('labels van (geavanceerde) instellingen zonder vaktermen', () => {
  const labels = [...form.matchAll(/class="ht-veld__label"[^>]*>([^<]*)</g)].map((m) => m[1]);
  for (const l of labels) assert.doesNotMatch(l, /matchtolerantie|voortgangsvenster|voortgangsmarge|vooruitkijkvenster|GPS-onnauwkeurigheid|meldingsdrempel/i, l);
  assert.ok(labels.some((l) => l.includes('Marge voor kruispunten en voortgang (m)')));
  // Taak 12: de marge en "Afstand buiten de route" verwijzen naar elkaar.
  const info = (id) => decode(form.split('\n').find((r) => r.includes(`for="${id}"`)).match(/data-info="([^"]*)"/)[1]);
  assert.match(info('set-matchToleranceM'), /Afstand buiten de route/);
  assert.match(info('set-offRouteM'), /marge voor kruispunten en voortgang/);
});

test('infoKnop: ⓘ-knop met aria-label, pop-up sluit met kruisje, erbuiten en Escape', () => {
  const js = read('js/shared/info.js');
  for (const s of ['export function infoKnop(titel, tekst)', '`Uitleg over ${titel}`', "icon('info')", "icon('sluit')", "'Escape'", "'pointerdown'", 'knop.focus()', "'ht-info__pop'"]) assert.ok(js.includes(s), s);
  assert.match(read('js/beheer.js'), /import \{ infoKnop \} from '\.\/shared\/info\.js'/);
  assert.match(read('js/shared/icons.js'), /\binfo:/);
  const css = read('css/bospad.css');
  assert.match(css, /\.ht-info \{[^}]*width: var\(--raak\)/); // tikdoel 48px
  assert.match(css, /\.ht-info__pop \{[^}]*width: min\(320px, calc\(100vw - 24px\)\)/); // past op 375 px
});
