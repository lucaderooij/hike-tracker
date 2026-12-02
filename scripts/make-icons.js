// Genereert public/icons/icon-{192,512}.png: groen vlak met witte letters "HT".
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
// 5x5-bitmaps voor H en T
const H = ['10001', '10001', '11111', '10001', '10001'];
const T = ['11111', '00100', '00100', '00100', '00100'];

function png(size) {
  const bg = [0x1f, 0x4d, 0x3a], fg = [255, 255, 255];
  const cell = Math.floor(size / 16), gx = 11 * cell, ox = Math.floor((size - gx) / 2), oy = Math.floor((size - 5 * cell) / 2);
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let on = false;
      const cx = Math.floor((x - ox) / cell), cy = Math.floor((y - oy) / cell);
      if (x >= ox && y >= oy && cy < 5) {
        if (cx < 5) on = H[cy][cx] === '1';
        else if (cx >= 6 && cx < 11) on = T[cy][cx - 6] === '1';
      }
      const c = on ? fg : bg, i = y * (size * 3 + 1) + 1 + x * 3;
      raw[i] = c[0]; raw[i + 1] = c[1]; raw[i + 2] = c[2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const dir = new URL('../public/icons/', import.meta.url);
mkdirSync(dir, { recursive: true });
for (const s of [192, 512]) writeFileSync(new URL(`icon-${s}.png`, dir), png(s));
console.log('iconen geschreven');
