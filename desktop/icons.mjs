// Optional rebuild of the two app icon containers from the same vector.
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
const browser = await chromium.launch();
const page = await browser.newPage();
const svg = await readFile('desktop/pae.svg', 'utf8');
const icons = [];
try {
  for (const size of [16, 32, 48, 64, 128, 256, 512, 1024]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      '<style>body{margin:0}svg{display:block;width:100%;height:auto}</style>' + svg,
    );
    icons.push([size, await page.screenshot({ omitBackground: true })]);
  }
} finally {
  await browser.close();
}
const win = icons.filter(([size]) => size <= 256);
const header = Buffer.alloc(6 + 16 * win.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(win.length, 4);
let offset = header.length;
for (const [i, [side, png]] of win.entries()) {
  const pos = 6 + 16 * i;
  header[pos] = header[pos + 1] = side % 256;
  header.writeUInt16LE(1, pos + 4);
  header.writeUInt16LE(32, pos + 6);
  header.writeUInt32LE(png.length, pos + 8);
  header.writeUInt32LE(offset, pos + 12);
  offset += png.length;
}
await writeFile('desktop/pae.ico', Buffer.concat([header, ...win.map(([, png]) => png)]));
function chunk(type, payload) {
  const h = Buffer.alloc(8);
  h.write(type);
  h.writeUInt32BE(payload.length + 8, 4);
  return Buffer.concat([h, payload]);
}
const ids = { 16: 'icp4', 32: 'icp5', 64: 'icp6', 128: 'ic07', 256: 'ic08', 512: 'ic09', 1024: 'ic10' };
const mac = icons.filter(([size]) => ids[size]).map(([size, png]) => chunk(ids[size], png));
await writeFile('desktop/pae.icns', chunk('icns', Buffer.concat(mac)));
