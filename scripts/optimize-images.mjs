// Runs after `vite build`: replaces the full-size photos copied into dist/
// with web-sized versions, so the live site loads much faster.
// Your originals in Pictures/ are never touched.
import { readdir, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const DIST = 'dist';
const MAX_EDGE = 1600; // longest side in pixels — plenty for a painting on screen
const QUALITY = 80;

// includes subfolders, e.g. the book pages in Inktober2019/
const files = (await readdir(DIST, { recursive: true })).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
let before = 0, after = 0;

for (const file of files) {
  const p = path.join(DIST, file);
  const original = (await stat(p)).size;
  const img = sharp(p).rotate().resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true });
  const ext = path.extname(file).toLowerCase();
  // book pages (in subfolders) are black-and-white ink: a little more compression is invisible
  const isPage = file.includes(path.sep);
  const q = isPage ? 72 : QUALITY;
  let out = p;
  let buf;
  if (ext === '.png') {
    // Paintings don't need transparency: save PNGs as JPEGs (much smaller), same name + .jpg
    buf = await img.flatten({ background: '#ffffff' }).jpeg({ quality: q, mozjpeg: true }).toBuffer();
    out = p.replace(/\.png$/i, '.jpg');
  } else if (ext === '.webp') {
    buf = await img.webp({ quality: QUALITY }).toBuffer();
  } else {
    buf = await img.jpeg({ quality: q, mozjpeg: true }).toBuffer();
  }
  await sharp(buf).toFile(out);
  if (out !== p) await unlink(p);
  before += original;
  after += buf.length;
  console.log(`${file}${out !== p ? ' (→ .jpg)' : ''}: ${(original / 1e6).toFixed(1)} MB → ${(buf.length / 1e6).toFixed(2)} MB`);
}

console.log(`\nImages: ${(before / 1e6).toFixed(1)} MB → ${(after / 1e6).toFixed(1)} MB`);
