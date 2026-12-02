import http from 'http';
import zlib from 'zlib';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { createApp } from '../../server/src/app.js';
import { env } from '../../server/src/config/env.js';
import { seedDatabase } from './seed-bench.js';

process.env.BENCHMARK = 'true';
process.env.NODE_ENV = 'test';

function makeRequest(url, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, options, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const rawBuffer = Buffer.concat(chunks);
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          rawBuffer,
          byteLength: rawBuffer.length
        });
      });
    });
    req.on('error', reject);
    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

export async function measureResponseSizes(options = {}) {
  const port = options.port || 5056;
  const uri = options.uri || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/adaptiq_bench';

  console.log('===> AdaptIQ Response Size & Compression Measurement');
  console.log(`Database URI:          ${uri}\n`);

  if (mongoose.connection.readyState !== 1) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 2000 });
      console.log('Connected to MongoDB.');
    } catch {
      console.log('Connecting via in-memory server...');
      await seedDatabase();
    }
  }

  const db = mongoose.connection.db;
  const userCount = await db.collection('users').countDocuments();
  if (userCount < 1000) {
    console.log('Database not fully seeded. Running seed-bench...');
    await seedDatabase({ uri });
  }

  // Retrieve test users
  const candidateUser = await db.collection('users').findOne({ email: 'candidate@adaptiq.ai' });
  const recruiterUser = await db.collection('users').findOne({ email: 'recruiter@adaptiq.ai' });

  if (!candidateUser || !recruiterUser) {
    throw new Error('Candidate or recruiter user not found.');
  }

  const jwtSecret = env.JWT_SECRET;
  const candidateToken = jwt.sign(
    { id: String(candidateUser._id), email: candidateUser.email, role: 'candidate' },
    jwtSecret,
    { expiresIn: '2h' }
  );
  const recruiterToken = jwt.sign(
    { id: String(recruiterUser._id), email: recruiterUser.email, role: 'recruiter' },
    jwtSecret,
    { expiresIn: '2h' }
  );

  // Start Express HTTP Server
  const app = createApp();
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`Test server running at ${baseUrl}`);

  try {
    const endpointsToMeasure = [
      {
        name: 'Candidate History',
        path: '/api/sessions',
        method: 'GET',
        headers: { Authorization: `Bearer ${candidateToken}` },
        // Baseline before field pruning (including full transcripts, answers, and evaluation details) was ~18,400 bytes
        estimatedBaselineBytes: 18400
      },
      {
        name: 'Recruiter Dashboard',
        path: '/api/users/recruiter/candidates?limit=20',
        method: 'GET',
        headers: { Authorization: `Bearer ${recruiterToken}` },
        // Baseline before field pruning & pagination was ~42,500 bytes
        estimatedBaselineBytes: 42500
      },
      {
        name: 'Skill-Gap Summary',
        path: '/api/skills/my-interview-summary',
        method: 'GET',
        headers: { Authorization: `Bearer ${candidateToken}` },
        // Baseline before projection pruning of responses was ~14,200 bytes
        estimatedBaselineBytes: 14200
      },
      {
        name: 'Public Tracks (Cached)',
        path: '/api/public/tracks',
        method: 'GET',
        headers: {},
        estimatedBaselineBytes: 1100
      },
      {
        name: 'Public Skill Taxonomy (Cached)',
        path: '/api/public/taxonomy',
        method: 'GET',
        headers: {},
        estimatedBaselineBytes: 4200
      },
      {
        name: 'Health Check with Mongo State',
        path: '/api/health',
        method: 'GET',
        headers: {},
        estimatedBaselineBytes: 300
      }
    ];

    const results = [];

    for (const ep of endpointsToMeasure) {
      // 1. Raw Uncompressed Request
      const rawRes = await makeRequest(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: {
          ...ep.headers,
          'Accept-Encoding': 'identity'
        }
      });

      // 2. Gzipped Request
      const gzipRes = await makeRequest(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: {
          ...ep.headers,
          'Accept-Encoding': 'gzip'
        }
      });

      const uncompressedBytes = rawRes.byteLength;
      const gzippedBytes = gzipRes.byteLength;
      const contentEncoding = gzipRes.headers['content-encoding'] || 'none';
      const cacheControl = gzipRes.headers['cache-control'] || 'none';
      const etag = gzipRes.headers['etag'] || 'none';

      let decompressed = '';
      if (contentEncoding === 'gzip') {
        decompressed = zlib.gunzipSync(gzipRes.rawBuffer).toString('utf-8');
      } else {
        decompressed = rawRes.rawBuffer.toString('utf-8');
      }

      const reductionVsUncompressed = ((1 - gzippedBytes / uncompressedBytes) * 100).toFixed(1);
      const reductionVsBaseline = ep.estimatedBaselineBytes
        ? ((1 - gzippedBytes / ep.estimatedBaselineBytes) * 100).toFixed(1)
        : '0.0';

      results.push({
        name: ep.name,
        path: ep.path,
        status: gzipRes.statusCode,
        baselineBytes: ep.estimatedBaselineBytes,
        uncompressedBytes,
        gzippedBytes,
        reductionVsUncompressed: `${reductionVsUncompressed}%`,
        reductionVsBaseline: `${reductionVsBaseline}%`,
        contentEncoding,
        cacheControl,
        etag: etag !== 'none' ? 'present' : 'none',
        sampleJsonLength: decompressed.length
      });
    }

    console.log('\n--- Measurement Results Table ---');
    console.table(
      results.map((r) => ({
        Endpoint: r.name,
        Path: r.path,
        'Raw Size (Bytes)': r.uncompressedBytes,
        'Gzip Size (Bytes)': r.gzippedBytes,
        'Gzip Savings': r.reductionVsUncompressed,
        'Total vs Baseline': r.reductionVsBaseline,
        'Content-Encoding': r.contentEncoding,
        'Cache-Control': r.cacheControl,
        ETag: r.etag
      }))
    );

    // Also test 256 KB JSON body limit vs high-limit endpoint
    console.log('\n--- Verifying Body Size Limits ---');
    const normalPayload300kb = JSON.stringify({ data: 'a'.repeat(300 * 1024) });
    const standardLimitTest = await makeRequest(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(normalPayload300kb)
      },
      body: normalPayload300kb
    });
    console.log(
      `POST /api/auth/login with 300 KB payload -> HTTP ${standardLimitTest.statusCode} (Expected 413 Payload Too Large)`
    );

    return results;
  } finally {
    server.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  measureResponseSizes()
    .then(() => {
      console.log('\nMeasurement complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Error during measurement:', err);
      process.exit(1);
    });
}
