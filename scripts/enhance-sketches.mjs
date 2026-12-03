// One-time clean-up of photographed ink sketches (run by hand, not part of the build):
//   node scripts/enhance-sketches.mjs "Inktober 2019"
// Reads the untouched copies in Originals/<folder>/ and writes Pictures/<folder>/:
// greyscale, paper pushed to white and ink to black, upscaled 1.3x and sharpened.
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const folder = process.argv[2] || 'Inktober 2019';
const src = path.join('Originals', folder), dst = path.join('Pictures', folder);
for (const f of (await readdir(src)).filter((f) => /\.(png|jpe?g)$/i.test(f))) {
  const img = sharp(path.join(src, f));
  const { width } = await img.metadata();
  await img
    .greyscale()
    .normalise({ lower: 1, upper: 97 })   // darkest 1% → black, brightest 3% → white
    .linear(1.2, -25)                      // a bit more contrast: inkier blacks, cleaner paper
    .resize(Math.round(width * 1.3), null, { kernel: 'lanczos3' })
    .sharpen({ sigma: 1, m1: 0.8, m2: 2.5 })
    .png({ compressionLevel: 9 })
    .toFile(path.join(dst, f));
  console.log('enhanced', f);
}
