/**
 * @file Converts SVG/raster screenshot assets into compressed WebP images
 * with explicit dimensions (1200x750) to reduce transfer size and prevent CLS.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const screenshotsDir = path.resolve(__dirname, '../client/public/screenshots');

async function optimizeScreenshots() {
  if (!fs.existsSync(screenshotsDir)) {
    throw new Error(`Screenshots directory missing: ${screenshotsDir}`);
  }

  const files = fs.readdirSync(screenshotsDir).filter((f) => f.endsWith('.svg'));
  const results = [];

  for (const file of files) {
    const svgPath = path.join(screenshotsDir, file);
    const webpFile = file.replace(/\.svg$/i, '.webp');
    const webpPath = path.join(screenshotsDir, webpFile);

    const svgBuf = fs.readFileSync(svgPath);
    await sharp(svgBuf, { density: 144 })
      .resize(1200, 750, { fit: 'contain', background: { r: 7, g: 16, b: 27, alpha: 1 } })
      .webp({ quality: 82, effort: 6, smartSubsample: true })
      .toFile(webpPath);

    const webpSize = fs.statSync(webpPath).size;
    results.push({
      source: file,
      output: webpFile,
      dimensions: '1200x750',
      webpBytes: webpSize,
      webpKb: `${(webpSize / 1024).toFixed(2)} KB`
    });
  }

  console.log('Optimized WebP Screenshots:');
  console.table(results);
}

optimizeScreenshots().catch((err) => {
  console.error('Image optimization failed:', err);
  process.exit(1);
});
