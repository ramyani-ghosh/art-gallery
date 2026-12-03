// Runs after `vite build`: replaces the full-size photos copied into dist/
// with web-sized versions, so the live site loads much faster.
// Your originals in Pictures/ are never touched.
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const DIST = 'dist';
const MAX_EDGE = 1600; // longest side in pixels — plenty for a painting on screen
const QUALITY = 80;

const files = (await readdir(DIST)).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
let before = 0, after = 0;

for (const file of files) {
  const p = path.join(DIST, file);
  const original = (await stat(p)).size;
  const img = sharp(p).rotate().resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true });
  const ext = path.extname(file).toLowerCase();
  const buf =
    ext === '.png' ? await img.png({ compressionLevel: 9, palette: true }).toBuffer()
    : ext === '.webp' ? await img.webp({ quality: QUALITY }).toBuffer()
    : await img.jpeg({ quality: QUALITY, mozjpeg: true }).toBuffer();
  await sharp(buf).toFile(p);
  before += original;
  after += buf.length;
  console.log(`${file}: ${(original / 1e6).toFixed(1)} MB → ${(buf.length / 1e6).toFixed(2)} MB`);
}

console.log(`\nImages: ${(before / 1e6).toFixed(1)} MB → ${(after / 1e6).toFixed(1)} MB`);
