import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import autocannon from 'autocannon';
import jwt from 'jsonwebtoken';
import { createApp } from '../../server/src/app.js';
import { env } from '../../server/src/config/env.js';
import { seedDatabase } from './seed-bench.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');

process.env.BENCHMARK = 'true';
process.env.NODE_ENV = 'test';

export async function runApiBenchmark(options = {}) {
  const duration = options.duration || 5; // seconds per endpoint
  const port = options.port || 5055;
  const uri = options.uri || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/adaptiq_bench';

  console.log('===> AdaptIQ API Performance Benchmark (autocannon)');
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
  const adminUser = await db.collection('users').findOne({ email: 'admin@adaptiq.ai' });

  if (!candidateUser || !recruiterUser || !adminUser) {
    throw new Error('Required test users not found in database. Please run seed-bench.js first.');
  }

  // Generate valid JWT tokens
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
  const adminToken = jwt.sign(
    { id: String(adminUser._id), email: adminUser.email, role: 'admin' },
    jwtSecret,
    { expiresIn: '2h' }
  );

  // Retrieve sample completed session and question for testing
  const sampleSession = await db.collection('assessmentsessions').findOne({ status: 'completed' });
  const sampleQuestion = await db.collection('questions').findOne({});

  const sampleSessionId = sampleSession ? String(sampleSession._id) : '';
  const sampleQuestionId = sampleQuestion ? String(sampleQuestion._id) : '';

  // Create an in-progress session owned by candidate for answer submission testing
  const answerTestSessionId = new mongoose.Types.ObjectId();
  await db.collection('assessmentsessions').insertOne({
    _id: answerTestSessionId,
    candidateId: candidateUser._id,
    userId: candidateUser._id,
    track: 'fullstack',
    status: 'in_progress',
    isProctored: false,
    rounds: [
      { roundType: 'technical', label: 'Technical Round', status: 'in_progress', targetQuestions: 1000, completedQuestions: 0 }
    ],
    currentQuestionId: sampleQuestion ? sampleQuestion._id : null,
    responses: [],
    createdAt: new Date(),
    updatedAt: new Date()
  });

  // Start Express HTTP Server
  const app = createApp();
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`Server listening on ${baseUrl}\n`);

  const results = [];

  const runEndpointBench = async (config) => {
    process.stdout.write(`Testing [${config.method}] ${config.name} (${config.duration || duration}s, ${config.connections} conn) ... `);

    // If answer submission, set mock delay
    if (config.mockLlm) {
      process.env.MOCK_LLM_DELAY_MS = '300';
    } else {
      delete process.env.MOCK_LLM_DELAY_MS;
    }

    const cannonOpts = {
      url: `${baseUrl}${config.path}`,
      method: config.method,
      headers: config.headers || {},
      body: config.body || undefined,
      duration: config.duration || duration,
      connections: config.connections || 10,
      pipelining: 1
    };

    const res = await autocannon(cannonOpts);

    const p95 = res.latency.p97_5 || Math.round(((res.latency.p90 || res.latency.p50) + (res.latency.p99 || res.latency.p50)) / 2);

    const row = {
      endpoint: config.name,
      method: config.method,
      path: config.path,
      p50: res.latency.p50,
      p95: p95,
      p99: res.latency.p99,
      reqPerSec: res.requests.average,
      totalRequests: res.requests.total,
      errors: res.errors + res.timeouts + res.non2xx
    };

    results.push(row);
    console.log(`Done! p50: ${row.p50}ms | p95: ${row.p95}ms | p99: ${row.p99}ms | req/s: ${row.reqPerSec} | err: ${row.errors}`);

    // Draining pause between tests
    await new Promise((r) => setTimeout(r, 800));
  };

  try {
    // 1. POST /api/auth/login
    await runEndpointBench({
      name: 'POST /api/auth/login',
      method: 'POST',
      path: '/api/auth/login',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'candidate@adaptiq.ai', password: 'Password123!' }),
      connections: 10,
      duration: 5
    });

    // 2. GET /api/sessions (candidate history)
    await runEndpointBench({
      name: 'GET /api/sessions (candidate history)',
      method: 'GET',
      path: '/api/sessions',
      headers: { Authorization: `Bearer ${candidateToken}` },
      connections: 10,
      duration: 5
    });

    // 3. session start (POST /api/sessions/start)
    await runEndpointBench({
      name: 'POST /api/sessions/start',
      method: 'POST',
      path: '/api/sessions/start',
      headers: {
        Authorization: `Bearer ${candidateToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ track: 'fullstack' }),
      connections: 10,
      duration: 5
    });

    // 4. answer submission (LLM mocked with fixed 300 ms delay)
    await runEndpointBench({
      name: 'POST /api/sessions/:id/answer (300ms LLM mock)',
      method: 'POST',
      path: `/api/sessions/${answerTestSessionId}/answer`,
      headers: {
        Authorization: `Bearer ${candidateToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        questionId: sampleQuestionId,
        answer: 'Hash map implementation tracking seen indices for two-sum in linear time O(N).'
      }),
      mockLlm: true,
      connections: 5,
      duration: 5
    });

    // 5. recruiter dashboard (GET /api/users/recruiter/candidates)
    await runEndpointBench({
      name: 'GET /api/users/recruiter/candidates',
      method: 'GET',
      path: '/api/users/recruiter/candidates',
      headers: { Authorization: `Bearer ${recruiterToken}` },
      connections: 5,
      duration: 5
    });

    // 6. admin fairness dashboard (GET /api/fairness/overview)
    await runEndpointBench({
      name: 'GET /api/fairness/overview',
      method: 'GET',
      path: '/api/fairness/overview',
      headers: { Authorization: `Bearer ${adminToken}` },
      connections: 2,
      duration: 5
    });

    // 7. skill-gap endpoint (GET /api/skills/my-interview-summary)
    await runEndpointBench({
      name: 'GET /api/skills/my-interview-summary',
      method: 'GET',
      path: '/api/skills/my-interview-summary',
      headers: { Authorization: `Bearer ${candidateToken}` },
      connections: 10,
      duration: 5
    });

    // 8. PDF report download (GET /api/sessions/:id/export-pdf)
    await runEndpointBench({
      name: 'GET /api/sessions/:id/export-pdf',
      method: 'GET',
      path: `/api/sessions/${sampleSessionId}/export-pdf`,
      headers: { Authorization: `Bearer ${candidateToken}` },
      connections: 2,
      duration: 5
    });
  } finally {
    // Clean up test session
    await db.collection('assessmentsessions').deleteOne({ _id: answerTestSessionId });
    server.close();
  }

  console.log('\n--- AUTOCANNON BENCHMARK RESULTS ---');
  console.table(
    results.map((r) => ({
      Endpoint: r.endpoint,
      'p50 (ms)': r.p50,
      'p95 (ms)': r.p95,
      'p99 (ms)': r.p99,
      'Req/s': r.reqPerSec,
      Errors: r.errors
    }))
  );

  return results;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  runApiBenchmark()
    .then(async () => {
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch((err) => {
      console.error('Benchmark execution error:', err);
      process.exit(1);
    });
}
