// Builds responsive, compressed WebP/JPEG variants of the campus photos.
// Sources live in assets-src/ (see public/img/campus/CREDITS.md for licensing).
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const OUT = 'public/img/campus';
const jobs = [
  { src: 'assets-src/fountain-ground.jpg', name: 'fountain-ground' },
  // Cropped to the upper part of the frame (removes the photographer's corner watermark area).
  { src: 'assets-src/campus-lawn.jpg', name: 'campus-lawn', extract: { left: 0, top: 0, width: 2100, height: 1340 } },
];
const widths = [640, 1280, 1920];

mkdirSync(OUT, { recursive: true });
for (const job of jobs) {
  for (const w of widths) {
    let img = sharp(job.src).rotate();
    if (job.extract) img = img.extract(job.extract);
    img = img.resize({ width: w, withoutEnlargement: true });
    await img.clone().webp({ quality: 72 }).toFile(`${OUT}/${job.name}-${w}.webp`);
  }
  // Tiny blurred placeholder for progressive loading.
  let ph = sharp(job.src).rotate();
  if (job.extract) ph = ph.extract(job.extract);
  const buf = await ph.resize({ width: 24 }).webp({ quality: 40 }).toBuffer();
  console.log(`${job.name} placeholder: data:image/webp;base64,${buf.toString('base64')}`);
}
console.log('done');
