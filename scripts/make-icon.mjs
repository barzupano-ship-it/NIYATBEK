import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const size = 256;
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/desktop');
const pixels = Buffer.alloc(size * size * 4, 255);
const orange = [201, 106, 56];
const white = [255, 255, 255];

function setPixel(x, y, rgb) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const i = (y * size + x) * 4;
  pixels[i] = rgb[0];
  pixels[i + 1] = rgb[1];
  pixels[i + 2] = rgb[2];
  pixels[i + 3] = 255;
}

function fill(rgb) {
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) setPixel(x, y, rgb);
  }
}

function fillRect(x0, y0, x1, y1, rgb) {
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) setPixel(x, y, rgb);
  }
}

fill(orange);
fillRect(58, 52, 86, 204, white);
fillRect(58, 176, 128, 204, white);
fillRect(148, 52, 176, 204, white);
fillRect(148, 52, 210, 80, white);
fillRect(148, 116, 198, 144, white);

function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const header = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([header, data])));
  return Buffer.concat([length, header, data, crc]);
}

const raw = Buffer.alloc((size * 4 + 1) * size);
for (let y = 0; y < size; y += 1) {
  raw[y * (size * 4 + 1)] = 0;
  pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(size, 0);
ihdr.writeUInt32BE(size, 4);
ihdr[8] = 8;
ihdr[9] = 6;
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0)),
]);
fs.writeFileSync(path.join(dir, 'icon.png'), png);

const png32 = png;
const ico = Buffer.alloc(22 + png32.length);
ico[0] = 0;
ico[2] = 1;
ico[4] = 1;
ico[6] = 0;
ico[7] = 0;
ico[8] = 0;
ico[9] = 0;
ico[10] = 32;
ico[12] = png32.length & 0xff;
ico[13] = (png32.length >> 8) & 0xff;
ico[14] = (png32.length >> 16) & 0xff;
ico[15] = (png32.length >> 24) & 0xff;
ico[18] = 22;
png32.copy(ico, 22);
fs.writeFileSync(path.join(dir, 'icon.ico'), ico);
console.log('Wrote icon.png and icon.ico');
