import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { buildAppCss, buildIconsJs, buildBosJs } from '../docs/design-system/tools/export-app.mjs';
import { TEAM_COLORS, TEAM_ON, TEAM_LETTER } from '../public/js/shared/colors.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const tokens = JSON.parse(read('docs/design-system/tokens.json'));

test('bospad.css is up to date with the design system', () => {
  assert.equal(read('public/css/bospad.css'), buildAppCss());
});

test('bospad.css loads no remote fonts', () => {
  const css = read('public/css/bospad.css');
  assert.ok(!css.includes('fonts.googleapis'));
  assert.ok(!/@import\s+url\(\s*["']?http/i.test(css));
});

test('every font file referenced by bospad.css exists in public/fonts', () => {
  const urls = [...read('public/css/bospad.css').matchAll(/url\("?(\/fonts\/[^")]+)"?\)/g)].map((m) => m[1]);
  assert.ok(urls.length >= 6);
  for (const u of urls) assert.ok(existsSync(new URL('../public' + u, import.meta.url)), u);
});

test('every font file referenced by bospad.css is precached in sw.js SHELL', () => {
  const urls = [...read('public/css/bospad.css').matchAll(/url\("?(\/fonts\/[^")]+)"?\)/g)].map((m) => m[1]);
  const shell = read('public/sw.js').match(/const SHELL = \[([\s\S]*?)\];/)[1];
  const listed = new Set([...shell.matchAll(/'([^']+)'/g)].map((m) => m[1]));
  for (const u of urls) assert.ok(listed.has(u), `${u} ontbreekt in SHELL`);
});

test('TEAM_COLORS equals the team tokens', () => {
  for (const k of ['rood', 'geel', 'blauw', 'groen', 'oranje', 'paars']) {
    const t = tokens.color.tokens.find((x) => x.name === `team-${k}`);
    assert.equal(TEAM_COLORS[k].toLowerCase(), t.value.toLowerCase(), k);
  }
});

function lum(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('TEAM_ON gives readable text on every team colour', () => {
  for (const k of ['rood', 'geel', 'blauw', 'groen', 'oranje', 'paars']) {
    assert.ok(contrast(TEAM_ON[k], TEAM_COLORS[k]) >= 4.5, `${k}: ${contrast(TEAM_ON[k], TEAM_COLORS[k])}`);
  }
});

test('icons.js and bos.js match the generator', () => {
  assert.equal(read('public/js/shared/icons.js'), buildIconsJs());
  assert.equal(read('public/js/shared/bos.js'), buildBosJs());
  assert.equal(buildBosJs(), buildBosJs());
});

test('TEAM_LETTER: eigen, verschillende letter per teamkleur', () => {
  const kleuren = ['rood', 'geel', 'blauw', 'groen', 'oranje', 'paars'];
  assert.deepEqual(Object.keys(TEAM_LETTER).sort(), [...kleuren].sort());
  for (const k of kleuren) assert.ok(TEAM_LETTER[k] && TEAM_LETTER[k].length <= 2, k);
  assert.equal(new Set(kleuren.map((k) => TEAM_LETTER[k])).size, 6);
});

test('public/fonts is byte-identical to docs/design-system/fonts', () => {
  const abs = (p) => new URL('../' + p, import.meta.url);
  const src = 'docs/design-system/fonts';
  const files = readdirSync(abs(src)).filter((f) => f.endsWith('.woff2') || /^OFL-.*\.txt$/.test(f));
  assert.ok(files.length > 0);
  for (const f of files) {
    assert.ok(existsSync(abs(`public/fonts/${f}`)), `ontbreekt: public/fonts/${f}`);
    assert.ok(readFileSync(abs(`${src}/${f}`)).equals(readFileSync(abs(`public/fonts/${f}`))), `verschilt: ${f}`);
  }
  const extra = readdirSync(abs('public/fonts')).filter((f) => !files.includes(f));
  assert.deepEqual(extra, [], 'public/fonts bevat bestanden die niet uit het design system komen');
});

test('team-oranje en team-paars: tekstkleur en contrast ≥ 4,5 vastgelegd in tokens.json', () => {
  const val = (n) => tokens.color.tokens.find((x) => x.name === n).value;
  for (const k of ['oranje', 'paars']) {
    const t = tokens.color.tokens.find((x) => x.name === `team-${k}`);
    const c = contrast(val(t.onColor), t.value);
    assert.ok(c >= 4.5 && t.contrast >= 4.5, k);
    assert.equal(t.contrast, Math.round(c * 100) / 100, k);
    assert.equal(TEAM_ON[k].replace('#fff', '#ffffff').toLowerCase(), val(t.onColor).toLowerCase(), k);
  }
});
