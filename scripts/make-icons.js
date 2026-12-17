// Genereert de app-iconen in public/icons/ uit het beeldmerk van Bospad
// (docs/design-system/assets/Identiteit/hike-tracker-logo.svg: den met maan in een zacht vierkant).
//
//   icon.svg              favicon (het beeldmerk zelf)
//   icon-192/512.png      manifest "any": beeldmerk met afgeronde hoeken, transparante rand
//   maskable-192/512.png  manifest "maskable": volle groene achtergrond, den binnen de veilige cirkel (40 %)
//   apple-touch-icon.png  180 px, ondoorzichtig (iOS rondt zelf af)
//
// Rasteren met Microsoft Edge (of Chrome) headless; zet BROWSER=<pad> als die niet op de standaardplek staat.
// Gebruik: node scripts/make-icons.js
import { writeFileSync, mkdirSync, readFileSync, existsSync, rmSync, mkdtempSync, statSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = join(root, 'public', 'icons');
const logo = readFileSync(join(root, 'docs/design-system/assets/Identiteit/hike-tracker-logo.svg'), 'utf8');

// Den + maan zonder het afgeronde vierkant; middelpunt van de vorm ligt op ± (24, 25.75).
const vorm = logo.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<rect[^>]*\/>/, '');
const DEN = '#2c5a42';
const vol = (schaal) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="${DEN}"/>`
  + `<g transform="translate(24 24) scale(${schaal}) translate(-24 -25.75)">${vorm}</g></svg>`;

const svgs = {
  icon: logo.replace(' aria-hidden="true"', ''),
  maskable: vol(0.8), // verste punt (maantop) op 37,5 % van de breedte vanaf het midden: binnen de veilige 40 %
  apple: vol(0.9),
};

const BROWSERS = [process.env.BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/chromium', '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
const browser = BROWSERS.find((p) => existsSync(p));
if (!browser) throw new Error('Geen Edge/Chrome gevonden; zet BROWSER=<pad naar de browser>');

mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'icon.svg'), svgs.icon + '\n');
const tmp = mkdtempSync(join(tmpdir(), 'ht-icons-'));
function png(svg, size, uit) {
  const svgPad = join(tmp, `${uit}.svg`), html = join(tmp, `${uit}.html`);
  writeFileSync(svgPad, svg);
  writeFileSync(html, `<!doctype html><html><body style="margin:0;background:transparent">`
    + `<img src="${pathToFileURL(svgPad)}" width="${size}" height="${size}" style="display:block"></body></html>`);
  const shot = join(tmp, uit);
  execFileSync(browser, ['--headless=new', `--user-data-dir=${join(tmp, `profiel-${uit}`)}`, '--no-first-run', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000',
    `--window-size=${size},${size}`, `--screenshot=${shot}`, pathToFileURL(html).href], { stdio: 'ignore' });
  // Edge op Windows keert direct terug en schrijft de schermafdruk later: wachten tot het bestand er staat en niet meer groeit.
  let vorige = -1;
  for (let i = 0; i < 300; i++) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    const n = existsSync(shot) ? statSync(shot).size : -1;
    if (n > 0 && n === vorige) { copyFileSync(shot, join(dir, uit)); return; }
    vorige = n;
  }
  throw new Error(`Geen schermafdruk voor ${uit}`);
}
for (const s of [192, 512]) {
  png(svgs.icon, s, `icon-${s}.png`);
  png(svgs.maskable, s, `maskable-${s}.png`);
}
png(svgs.apple, 180, 'apple-touch-icon.png');
// De browser kan de profielmap nog even vasthouden; opruimen mag mislukken (tijdelijke map).
try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch { /* laat staan */ }
console.log('iconen geschreven in public/icons/');
