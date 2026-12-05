// QR-code als SVG met het app-logo in het midden (foutcorrectie H, 30 % herstel).
import { createRequire } from 'node:module';
import QRCode from 'qrcode';
import { LOGO_DAG } from '../../public/js/shared/bos.js';

const { getPositions } = createRequire(import.meta.url)('qrcode/lib/core/alignment-pattern.js');
export const QR_MARGIN = 2;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Binnenkant van het gegenereerde logo (zonder de buitenste <svg>), zodat er geen genest <svg> ontstaat.
const LOGO_INNER = LOGO_DAG.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');

/** Logomaat in hele modules: ± 22 % van de breedte, zelfde pariteit als n (exact midden), vlak met witte rand ≤ 30 %. */
export function logoBox(n) {
  let logo = Math.round(n * 0.22);
  if ((n - logo) % 2) logo -= 1;
  while (logo > 1 && logo + 2 > n * 0.3) logo -= 2;
  const clear = logo + 2; // 1 module wit rondom
  return { logo, clear, start: (n - clear) / 2 };
}

/** Past het logo zonder een zoek- of uitlijnpatroon (5×5) te raken? Anders: QR zonder logo. */
export function logoPast(version) {
  const n = 17 + 4 * version;
  const { clear, start: s } = logoBox(n); const e = s + clear;
  const over = (r, c, size) => r < e && r + size > s && c < e && c + size > s;
  if ([[0, 0], [0, n - 8], [n - 8, 0]].some(([r, c]) => over(r, c, 8))) return false;
  return !getPositions(version).some(([r, c]) => over(r - 2, c - 2, 5));
}

export async function qrSvg(url) {
  const qr = QRCode.create(url, { errorCorrectionLevel: 'H' });
  const svg = await QRCode.toString(url, { type: 'svg', margin: QR_MARGIN, errorCorrectionLevel: 'H' });
  // <title> met de URL: handig voor verificatie en toegankelijkheid.
  let out = svg.replace(/^\s*(<svg[^>]*>)/, `$1<title>${esc(url)}</title>`);
  if (!logoPast(qr.version)) return out;
  const { logo, clear, start } = logoBox(qr.modules.size);
  const x = QR_MARGIN + start;
  const mark = `<g data-logo="hike-tracker"><rect x="${x}" y="${x}" width="${clear}" height="${clear}" rx="1" fill="#ffffff"/>` +
    `<g transform="translate(${x + 1} ${x + 1}) scale(${logo / 48})">${LOGO_INNER}</g></g>`;
  return out.replace(/<\/svg>\s*$/, `${mark}</svg>`);
}
