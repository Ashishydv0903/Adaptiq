/**
 * @file Lighthouse CI Benchmark Runner for AdaptIQ
 * Serves client/dist with gzip compression + SPA fallback + stubbed /api responses
 * (so authenticated Dashboard routes render cleanly without backend flakiness),
 * and runs Lighthouse CI (desktop & mobile) for Landing (/), Login (/login), and Dashboard (/candidate/dashboard).
 */

import fs from 'fs';
import http from 'http';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import lighthouse from 'lighthouse';
import puppeteer from 'puppeteer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');
const distDir = path.join(rootDir, 'client', 'dist');

const PREVIEW_PORT = 4179;
const API_PORT = 5000;
const BASE_URL = `http://127.0.0.1:${PREVIEW_PORT}`;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm'
};

function getChromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

function startDistServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = (req.url || '/').split('?')[0];

      // Handle stubbed /api endpoints cleanly if requested on preview origin
      if (reqUrl.startsWith('/api/')) {
        return handleMockApi(req, res, reqUrl);
      }

      let filePath = path.join(distDir, reqUrl === '/' ? 'index.html' : reqUrl);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        // SPA fallback
        filePath = path.join(distDir, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const acceptEncoding = req.headers['accept-encoding'] || '';
      const raw = fs.readFileSync(filePath);

      res.setHeader('Content-Type', contentType);
      if (reqUrl.startsWith('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }

      if (acceptEncoding.includes('gzip') && /\.(html|js|css|svg|json)$/.test(ext) && raw.length > 1024) {
        const compressed = zlib.gzipSync(raw);
        res.setHeader('Content-Encoding', 'gzip');
        res.writeHead(200);
        res.end(compressed);
      } else {
        res.writeHead(200);
        res.end(raw);
      }
    });

    server.on('error', reject);
    server.listen(PREVIEW_PORT, '127.0.0.1', () => resolve(server));
  });
}

function handleMockApi(req, res, reqUrl) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  let body = { success: true, data: {} };
  if (reqUrl.includes('/auth/me')) {
    body = {
      success: true,
      data: {
        user: {
          _id: 'bench_user',
          name: 'Benchmark Candidate',
          email: 'bench@adaptiq.dev',
          role: 'candidate'
        }
      }
    };
  } else if (reqUrl.includes('/public/stats')) {
    body = {
      success: true,
      data: { questionsCount: 168, skillsCount: 84, tracksCount: 7, roundsCount: 5 }
    };
  } else if (reqUrl.includes('/sessions/my/history')) {
    body = {
      success: true,
      data: {
        sessions: [
          {
            _id: 's_1',
            track: 'fullstack',
            status: 'completed',
            abilityTheta: 1.24,
            percentileScore: 89.2,
            integrityScore: 98,
            createdAt: new Date().toISOString()
          }
        ]
      }
    };
  } else if (reqUrl.includes('/users/leaderboard')) {
    body = {
      success: true,
      data: {
        leaderboard: [
          { _id: 'u1', name: 'Sarah Connor', track: 'fullstack', percentileScore: 94.2, abilityTheta: 1.65 }
        ]
      }
    };
  }

  const json = Buffer.from(JSON.stringify(body));
  res.setHeader('Content-Type', 'application/json');
  res.writeHead(200);
  res.end(json);
}

function startMockApiServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = (req.url || '/').split('?')[0];
      handleMockApi(req, res, reqUrl);
    });
    server.on('error', () => resolve(null)); // Port already used by real backend -> fine
    server.listen(API_PORT, '127.0.0.1', () => resolve(server));
  });
}

export async function runLighthouseSuite(label = 'snapshot', preset = 'mobile') {
  console.log(`\n===> Starting static dist server for Lighthouse CI (${label} [${preset}])...`);
  const distServer = await startDistServer();
  const mockApiServer = await startMockApiServer();

  const desktopConfig =
    preset === 'desktop'
      ? {
          extends: 'lighthouse:default',
          settings: {
            formFactor: 'desktop',
            screenEmulation: {
              mobile: false,
              width: 1350,
              height: 940,
              deviceScaleFactor: 1,
              disabled: false
            },
            throttlingMethod: 'devtools',
            throttling: {
              rttMs: 40,
              throughputKbps: 10240,
              cpuSlowdownMultiplier: 1,
              requestLatencyMs: 0,
              downloadThroughputKbps: 0,
              uploadThroughputKbps: 0
            }
          }
        }
      : undefined;

  let browser;
  try {
    const executablePath = getChromePath();
    const debugPort = 9229;
    browser = await puppeteer.launch({
      executablePath,
      headless: 'new',
      args: [
        `--remote-debugging-port=${debugPort}`,
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu'
      ]
    });

    const authPage = await browser.newPage();
    await authPage.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await authPage.evaluate(() => {
      localStorage.setItem(
        'adaptiq_access_token',
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6ImJlbmNoX3VzZXIiLCJyb2xlIjoiY2FuZGlkYXRlIn0.mock'
      );
      localStorage.setItem('adaptiq_refresh_token', 'bench_refresh_token');
      localStorage.setItem(
        'adaptiq_user',
        JSON.stringify({
          _id: 'bench_user',
          name: 'Benchmark Candidate',
          email: 'bench@adaptiq.dev',
          role: 'candidate'
        })
      );
    });
    await authPage.close();

    const routes = [
      { name: 'Landing', url: `${BASE_URL}/`, disableStorageReset: false },
      { name: 'Login', url: `${BASE_URL}/login`, disableStorageReset: false },
      { name: 'Dashboard', url: `${BASE_URL}/candidate/dashboard`, disableStorageReset: true }
    ];

    const results = [];

    for (const route of routes) {
      console.log(`Running Lighthouse CI audit on ${route.name} (${route.url})...`);
      const runnerResult = await lighthouse(
        route.url,
        {
          port: debugPort,
          output: 'json',
          logLevel: 'error',
          onlyCategories: ['performance'],
          disableStorageReset: route.disableStorageReset
        },
        desktopConfig
      );

      const lhr = runnerResult.lhr;
      const perfScore = Math.round((lhr.categories.performance.score || 0) * 100);
      const lcpMs = lhr.audits['largest-contentful-paint']?.numericValue || 0;
      const tbtMs = lhr.audits['total-blocking-time']?.numericValue || 0;
      const cls = lhr.audits['cumulative-layout-shift']?.numericValue || 0;
      const fcpMs = lhr.audits['first-contentful-paint']?.numericValue || 0;

      const networkItems = lhr.audits['network-requests']?.details?.items || [];
      const jsTransferBytes = networkItems
        .filter((item) => item.resourceType === 'Script')
        .reduce((sum, item) => sum + (item.transferSize || 0), 0);
      const imageWebpCount = networkItems.filter((item) => item.mimeType === 'image/webp').length;
      const lcpElement = lhr.audits['largest-contentful-paint-element']?.details?.items?.[0]?.node?.snippet || 'unknown';

      results.push({
        route: route.name,
        url: route.url.replace(BASE_URL, ''),
        performance: perfScore,
        fcpMs: Math.round(fcpMs),
        lcpMs: Math.round(lcpMs),
        tbtMs: Math.round(tbtMs),
        cls: Number(cls.toFixed(4)),
        initialJsTransferKb: Number((jsTransferBytes / 1024).toFixed(2)),
        webpImages: imageWebpCount,
        lcpElement: lcpElement.slice(0, 60)
      });
    }

    console.log(`\n--- LIGHTHOUSE CI RESULTS (${label.toUpperCase()}) ---`);
    console.table(results);
    return results;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (distServer) distServer.close();
    if (mockApiServer) mockApiServer.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const label = process.argv[2] || 'baseline';
  const preset = process.argv[3] || 'mobile';
  runLighthouseSuite(label, preset)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Lighthouse benchmark error:', err);
      process.exit(1);
    });
}
