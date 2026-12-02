// Genereert de "Bos"-illustratie: lagen dennen als papierknipsel.
// Kleuren via CSS-variabelen zodat dag/nacht-thema werkt.
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const r = (n) => Math.round(n * 10) / 10;

function pine(x, base, h, w) {
  const tiers = 4 + Math.floor(rnd() * 3);
  const trunkH = h * 0.08, trunkW = Math.max(1.5, w * 0.09);
  const top = base - h;
  const crownBottom = base - trunkH;
  const pts = [[x, top]];
  const right = [];
  for (let i = 0; i < tiers; i++) {
    const t = (i + 1) / tiers;
    const y = top + (crownBottom - top) * t;
    const half = (w / 2) * (0.35 + 0.65 * t) * (0.92 + rnd() * 0.16);
    right.push([x + half, y + h * 0.02]);
    if (i < tiers - 1) right.push([x + half * 0.42, y - h * 0.035]);
  }
  pts.push(...right);
  pts.push([x + trunkW / 2, crownBottom], [x + trunkW / 2, base + 2], [x - trunkW / 2, base + 2], [x - trunkW / 2, crownBottom]);
  const left = right.slice().reverse().map(([px, py]) => [x - (px - x), py]);
  pts.push(...left);
  return 'M' + pts.map(([a, b]) => `${r(a)} ${r(b)}`).join('L') + 'Z';
}

function hill(baseY, amp, W, H, phase) {
  let d = `M0 ${H}L0 ${r(baseY)}`;
  for (let x = 0; x <= W; x += W / 8) {
    const y = baseY + Math.sin(x / W * Math.PI * 2 + phase) * amp;
    d += `L${r(x)} ${r(y)}`;
  }
  return d + `L${W} ${H}Z`;
}

export function forest({ W = 400, H = 160, layers = 4, density = 1, id = 'bos' } = {}) {
  seed = 7;
  const specs = [
    { base: H * 0.62, hMin: 34, hMax: 52, gap: 18, amp: 4 },
    { base: H * 0.74, hMin: 46, hMax: 70, gap: 30, amp: 5 },
    { base: H * 0.87, hMin: 62, hMax: 92, gap: 46, amp: 5 },
    { base: H * 1.0, hMin: 84, hMax: 128, gap: 90, amp: 6 },
  ].slice(4 - layers);
  const out = [];
  specs.forEach((s, li) => {
    let d = hill(s.base, s.amp, W, H, li * 1.7);
    let x = -10 + rnd() * s.gap;
    while (x < W + 10) {
      const h = s.hMin + rnd() * (s.hMax - s.hMin);
      d += pine(x, s.base + 3, h, h * (0.42 + rnd() * 0.08));
      x += (s.gap * (0.6 + rnd() * 0.8)) / density;
    }
    const n = 4 - specs.length + li + 1;
    out.push(`<path class="bos-laag-${n}" d="${d}"/>`);
  });
  return `<svg class="ht-bos" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">${out.join('')}</svg>`;
}

