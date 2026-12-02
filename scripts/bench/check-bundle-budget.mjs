/**
 * @file Bundle Size Regression Gate (+10% max tolerance)
 * Usage:
 *   node scripts/bench/check-bundle-budget.mjs           # compares existing dist against baseline
 *   node scripts/bench/check-bundle-budget.mjs --build   # runs vite build then compares
 *   node scripts/bench/check-bundle-budget.mjs --update  # updates bundle-budget.json baseline
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { runBundleReport } from './bundle-report.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BUDGET_PATH = path.join(__dirname, 'bundle-budget.json');
const MAX_REGRESSION_RATIO = 1.1; // +10% fail gate

export async function checkBundleBudget({ build = false, update = false } = {}) {
  const report = await runBundleReport({ runBuild: build });

  const jsChunks = report.chunks.filter((c) => c.type === 'JS');
  const totalJsGzipBytes = jsChunks.reduce((acc, c) => acc + c.gzipBytes, 0);
  const entryChunk = jsChunks.find((c) => c.file.startsWith('index-')) || jsChunks[0];
  const entryGzipBytes = entryChunk ? entryChunk.gzipBytes : 0;

  if (update || !fs.existsSync(BUDGET_PATH)) {
    const snapshot = {
      updatedAt: new Date().toISOString(),
      maxRegressionPct: 10,
      baselineTotalJsGzipBytes: totalJsGzipBytes,
      baselineEntryJsGzipBytes: entryGzipBytes,
      baselineTotalJsGzipKb: Number((totalJsGzipBytes / 1024).toFixed(2)),
      baselineEntryJsGzipKb: Number((entryGzipBytes / 1024).toFixed(2))
    };
    fs.writeFileSync(BUDGET_PATH, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
    console.log(`Updated bundle baseline at ${BUDGET_PATH}:`, snapshot);
    return { passed: true, snapshot };
  }

  const budget = JSON.parse(fs.readFileSync(BUDGET_PATH, 'utf8'));
  const maxTotalAllowed = Math.ceil(budget.baselineTotalJsGzipBytes * MAX_REGRESSION_RATIO);
  const maxEntryAllowed = Math.ceil(budget.baselineEntryJsGzipBytes * MAX_REGRESSION_RATIO);

  const totalPct = ((totalJsGzipBytes / budget.baselineTotalJsGzipBytes - 1) * 100).toFixed(2);
  const entryPct = ((entryGzipBytes / budget.baselineEntryJsGzipBytes - 1) * 100).toFixed(2);

  console.log('--- BUNDLE BUDGET CHECK (+10% Regression Gate) ---');
  console.log(
    `Total JS Gzip: ${(totalJsGzipBytes / 1024).toFixed(2)} kB vs baseline ${(budget.baselineTotalJsGzipBytes / 1024).toFixed(2)} kB (${totalPct}%, limit <= ${(maxTotalAllowed / 1024).toFixed(2)} kB)`
  );
  console.log(
    `Entry JS Gzip: ${(entryGzipBytes / 1024).toFixed(2)} kB vs baseline ${(budget.baselineEntryJsGzipBytes / 1024).toFixed(2)} kB (${entryPct}%, limit <= ${(maxEntryAllowed / 1024).toFixed(2)} kB)`
  );

  if (totalJsGzipBytes > maxTotalAllowed) {
    throw new Error(
      `Bundle size regression: Total JS gzip (${totalJsGzipBytes} B) exceeds +10% limit (${maxTotalAllowed} B).`
    );
  }
  if (entryGzipBytes > maxEntryAllowed) {
    throw new Error(
      `Bundle size regression: Entry JS gzip (${entryGzipBytes} B) exceeds +10% limit (${maxEntryAllowed} B).`
    );
  }

  console.log('Bundle budget check PASSED.');
  return {
    passed: true,
    totalJsGzipBytes,
    entryGzipBytes,
    budget
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const build = process.argv.includes('--build');
  const update = process.argv.includes('--update');
  checkBundleBudget({ build, update }).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
