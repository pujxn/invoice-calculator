// Builds the Windows app icon from the Ledgerly logo mark: desktop/build/icon.ico (the file
// Windows uses for the installer, the desktop shortcut and the taskbar) and desktop/build/icon.png
// (used for the window on every system). Run: npm run desktop:icon
// The result is committed, so this only needs running when the logo changes.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = `${root}/desktop/build`;
const svg = readFileSync(`${root}/client/public/brand/logo-mark.svg`);

// Windows picks the closest size, so give it the usual ones.
const SIZES = [16, 24, 32, 48, 64, 128, 256];

const png = (size) =>
  sharp(svg, { density: Math.ceil((72 * size) / 64) * 2 })
    .resize(size, size)
    .png()
    .toBuffer();

// An .ico is a small header, one 16-byte entry per picture, then the pictures (PNG is allowed).
export function makeIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // width (0 means 256)
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // height
    entry.writeUInt16LE(1, 4); // colour planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

mkdirSync(out, { recursive: true });
const images = await Promise.all(SIZES.map(async (size) => ({ size, data: await png(size) })));
writeFileSync(`${out}/icon.ico`, makeIco(images));
writeFileSync(`${out}/icon.png`, await png(512));
console.log(`Wrote ${out}/icon.ico (${SIZES.join(', ')} px) and icon.png (512 px).`);
