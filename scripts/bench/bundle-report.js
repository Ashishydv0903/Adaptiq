import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');
const clientDir = path.join(rootDir, 'client');
const distAssetsDir = path.join(clientDir, 'dist', 'assets');

export async function runBundleReport(options = { runBuild: true }) {
  console.log('===> AdaptIQ Bundle Report');
  
  if (options.runBuild) {
    console.log('Running client build...');
    execSync('npm --prefix client run build', { cwd: rootDir, stdio: 'inherit' });
  }

  if (!fs.existsSync(distAssetsDir)) {
    throw new Error(`Dist assets directory not found at: ${distAssetsDir}`);
  }

  const files = fs.readdirSync(distAssetsDir);
  const chunkRows = [];

  for (const file of files) {
    const ext = path.extname(file);
    if (!['.js', '.css'].includes(ext)) continue;

    const fullPath = path.join(distAssetsDir, file);
    const content = fs.readFileSync(fullPath);
    const rawBytes = content.length;
    const gzipBytes = zlib.gzipSync(content, { level: 9 }).length;

    chunkRows.push({
      file,
      type: ext.replace('.', '').toUpperCase(),
      rawBytes,
      rawKb: (rawBytes / 1024).toFixed(2),
      gzipBytes,
      gzipKb: (gzipBytes / 1024).toFixed(2)
    });
  }

  // Sort by gzip size descending
  chunkRows.sort((a, b) => b.gzipBytes - a.gzipBytes);

  console.log('\n--- BUNDLE CHUNK GZIP SIZES ---');
  console.table(
    chunkRows.map((r) => ({
      'Chunk Name': r.file,
      Type: r.type,
      'Raw Size (kB)': `${r.rawKb} kB`,
      'Gzip Size (kB)': `${r.gzipKb} kB`
    }))
  );

  const totalRaw = (chunkRows.reduce((acc, r) => acc + r.rawBytes, 0) / 1024).toFixed(2);
  const totalGzip = (chunkRows.reduce((acc, r) => acc + r.gzipBytes, 0) / 1024).toFixed(2);

  console.log(`\nTotal Chunks: ${chunkRows.length}`);
  console.log(`Total Raw Size: ${totalRaw} kB (${(totalRaw / 1024).toFixed(2)} MB)`);
  console.log(`Total Gzip Size: ${totalGzip} kB (${(totalGzip / 1024).toFixed(2)} MB)\n`);

  return {
    chunks: chunkRows,
    totalRawKb: totalRaw,
    totalGzipKb: totalGzip
  };
}

// Auto-run if executed directly
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const shouldBuild = !process.argv.includes('--no-build');
  runBundleReport({ runBuild: shouldBuild }).catch((err) => {
    console.error('Bundle report failed:', err);
    process.exit(1);
  });
}
