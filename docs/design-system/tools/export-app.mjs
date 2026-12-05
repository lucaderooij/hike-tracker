// Exporteert het design system naar de app (public/): bospad.css, fonts, icons.js, bos.js.
// Pure build*-functies (gebruikt door test/design.parity.test.js); schrijft alleen als script.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ic, logo, val, tokensCss, ICON_SVG_ATTRS } from './build.mjs';
import { forest } from './forest.mjs';

const P = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(P, '..', '..');
const PUB = join(ROOT, 'public');
const HEAD = '/* GEGENEREERD door docs/design-system/tools/export-app.mjs — niet met de hand bewerken. */\n';
const JSHEAD = '// GEGENEREERD door docs/design-system/tools/export-app.mjs — niet met de hand bewerken.\n';
const nl = (s) => s.replace(/\r\n/g, '\n');

export function buildAppCss() {
  const fonts = nl(readFileSync(join(P, 'fonts', 'fonts.css'), 'utf8')).replace(/url\("(?!\/|https?:)/g, 'url("/fonts/');
  const bundle = nl(readFileSync(join(P, 'components', 'bundle.css'), 'utf8'));
  return `${HEAD}${fonts.trimEnd()}\n\n/* ---- tokens ---- */\n${tokensCss()}\n/* ---- componenten (bundle.css) ---- */\n${bundle.trimEnd()}\n`;
}

export function buildIconsJs() {
  const entries = Object.entries(ic).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join('\n');
  return `${JSHEAD}export const ICONS = {\n${entries}\n};\n\n` +
    `export function icon(name, cls = '') {\n` +
    `  return \`<svg ${ICON_SVG_ATTRS}\${cls ? \` class="\${cls}"\` : ''}>\${ICONS[name] ?? ''}</svg>\`;\n}\n`;
}

export function buildBosJs() {
  // forest() zet zijn seed bij elke aanroep terug, dus deterministisch.
  const BOS = {
    kop: forest({ W: 360, H: 200, layers: 4 }),
    kaart: forest({ W: 340, H: 150 }),
    klein: forest({ W: 240, H: 90, layers: 3 }),
  };
  const entries = Object.entries(BOS).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join('\n');
  return `${JSHEAD}export const BOS = {\n${entries}\n};\n\nexport const LOGO = ${JSON.stringify(logo)};\n\n` +
    `// Zelfde logo met vaste dag-kleuren (voor losse SVG's, bv. het logo in de QR-code).\n` +
    `export const LOGO_DAG = ${JSON.stringify(logo.replace(/var\(--([a-z0-9-]+)\)/g, (_, n) => val(n, 'dag')))};\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(join(PUB, 'css'), { recursive: true });
  mkdirSync(join(PUB, 'fonts'), { recursive: true });
  writeFileSync(join(PUB, 'css', 'bospad.css'), buildAppCss());
  writeFileSync(join(PUB, 'js', 'shared', 'icons.js'), buildIconsJs());
  writeFileSync(join(PUB, 'js', 'shared', 'bos.js'), buildBosJs());
  const F = join(P, 'fonts');
  const files = readdirSync(F).filter((f) => f.endsWith('.woff2') || /^OFL-.*\.txt$/.test(f));
  for (const f of files) copyFileSync(join(F, f), join(PUB, 'fonts', f));
  console.log('ok: bospad.css, icons.js, bos.js,', files.length, 'fontbestanden');
}
