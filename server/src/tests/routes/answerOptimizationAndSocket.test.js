import http from 'http';
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { io as ClientIO } from 'socket.io-client';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../../app.js';
import { initSocket } from '../../services/socket.js';
import { env } from '../../config/env.js';
import { User } from '../../models/User.js';
import { Question } from '../../models/Question.js';
import { AssessmentSession } from '../../models/AssessmentSession.js';
import { scoringCache } from '../../services/cache/scoringCache.js';
import { scoringQueue } from '../../services/scoring/scoringQueue.js';

let mongod = null;
let server = null;
let app = null;
let port = 0;
let serverUrl = '';

let candidateToken = '';
let adminToken = '';
let testCandidate = null;
let testAdmin = null;
let testQuestion = null;
let testSession = null;

process.env.BENCHMARK = 'true';
jest.setTimeout(30000);

describe('POST /answer Latency Under 1.5s Mock LLM & Socket Streaming Delivery', () => {
  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    await mongoose.connect(uri);

    // Create app and HTTP server
    app = createApp();
    server = http.createServer(app);
    initSocket(server, '*');

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        port = server.address().port;
        serverUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });

    // Create test users
    testCandidate = await User.create({
      name: 'Alice Candidate',
      email: 'alice@adaptiq.ai',
      password: 'Password123!',
      role: 'candidate'
    });

    testAdmin = await User.create({
      name: 'Admin Boss',
      email: 'admin@adaptiq.ai',
      password: 'Password123!',
      role: 'admin'
    });

    candidateToken = jwt.sign(
      { id: String(testCandidate._id), email: testCandidate.email, role: 'candidate', name: testCandidate.name },
      env.JWT_SECRET
    );

    adminToken = jwt.sign(
      { id: String(testAdmin._id), email: testAdmin.email, role: 'admin', name: testAdmin.name },
      env.JWT_SECRET
    );

    // Create test question
    testQuestion = await Question.create({
      title: 'Database Sharding and Split-Brain Recovery',
      prompt: 'Explain how to design a distributed sharding key architecture that prevents split-brain partition anomalies.',
      idealAnswer: 'Use consistent hashing, consensus algorithms (Raft/Paxos), quorum reads/writes (R+W > N), and distributed leases.',
      track: 'fullstack',
      roundType: 'technical',
      difficultyLevel: 'hard',
      status: 'active',
      keyConcepts: ['Consistent Hashing', 'Quorum', 'Consensus', 'Split-Brain']
    });
  });

  afterAll(async () => {
    await scoringQueue.drain();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
    if (mongod) {
      await mongod.stop();
    }
    delete process.env.MOCK_LLM_DELAY_MS;
  });

  beforeEach(async () => {
    scoringCache.clear();
    // Fresh session for each test
    testSession = await AssessmentSession.create({
      userId: testCandidate._id,
      candidateId: testCandidate._id,
      track: 'fullstack',
      status: 'in_progress',
      abilityTheta: 0.0,
      abilitySem: 0.95,
      percentileScore: 50.0,
      responses: [],
      integrityScore: 98,
      currentQuestionId: testQuestion._id,
      currentQuestionStartedAt: new Date(),
      currentQuestionAllowedSeconds: 120
    });
  });

  // -------------------------------------------------------------
  // TEST 1: Admin LLM Usage Analytics Endpoint
  // -------------------------------------------------------------
  test('GET /api/users/admin/llm-usage returns KPI metrics and evaluation telemetry', async () => {
    const res = await request(app)
      .get('/api/users/admin/llm-usage')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeDefined();
    expect(typeof res.body.data.totalEvaluations).toBe('number');
    expect(typeof res.body.data.totalCostUsd).toBe('number');
    expect(typeof res.body.data.totalTokens).toBe('number');
    expect(typeof res.body.data.cacheHitRate).toBe('string');
    expect(res.body.data.passesDistribution).toBeDefined();
    expect(Array.isArray(res.body.data.recentEvaluations)).toBe(true);
  });

  // -------------------------------------------------------------
  // TEST 2: Core Prompt Requirement:
  // p95 of POST /answer (LLM mocked at 1.5 s) is under 400 ms and
  // the final score still arrives by socket.
  // -------------------------------------------------------------
  test('POST /answer latency is under 400 ms when LLM is mocked at 1.5s, and final score arrives via socket', async () => {
    // 1. Mock LLM with fixed 1500 ms (1.5 seconds) delay
    process.env.MOCK_LLM_DELAY_MS = '1500';

    // 2. Connect candidate client socket to session room
    const clientSocket = ClientIO(serverUrl, {
      auth: { token: candidateToken },
      transports: ['websocket']
    });

    await new Promise((resolve) => {
      clientSocket.on('connect', () => {
        clientSocket.emit('join_session', String(testSession._id));
        resolve();
      });
    });

    // 3. Listen for final score arrival over socket
    const socketScorePromise = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Timed out waiting for socket session:scoring_completed event'));
      }, 6000);

      clientSocket.on('session:scoring_completed', (payload) => {
        clearTimeout(timeout);
        resolve(payload);
      });

      // Also listen on alias 'scoring:complete'
      clientSocket.on('scoring:complete', (payload) => {
        clearTimeout(timeout);
        resolve(payload);
      });
    });

    // 4. Measure POST /answer latency across multiple requests
    const latencies = [];
    const iterations = 5;

    for (let i = 0; i < iterations; i++) {
      const t0 = Date.now();
      const res = await request(app)
        .post(`/api/sessions/${testSession._id}/answer`)
        .set('Authorization', `Bearer ${candidateToken}`)
        .send({
          questionId: String(testQuestion._id),
          answer: 'Consistent hashing with virtual nodes and quorum read/write configuration prevents split-brain anomalies.',
          durationSeconds: 15
        });

      const elapsed = Date.now() - t0;
      latencies.push(elapsed);

      // Verify HTTP response returned immediately
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.nextQuestion).toBeDefined();
      expect(res.body.data.feedback.scoringStatus).toBe('pending');

      // Individual request MUST be well under 400 ms (even though LLM takes 1500 ms!)
      expect(elapsed).toBeLessThan(400);
    }

    // Sort latencies to compute p95
    latencies.sort((a, b) => a - b);
    const p95Index = Math.floor(latencies.length * 0.95);
    const p95Latency = latencies[p95Index] || latencies[latencies.length - 1];

    console.log(`Measured POST /answer latencies: [${latencies.join(', ')}] ms | p95: ${p95Latency} ms`);
    expect(p95Latency).toBeLessThan(400);

    // 5. Verify final score arrived via Socket.io
    const socketPayload = await socketScorePromise;
    expect(socketPayload).toBeDefined();
    expect(String(socketPayload.sessionId)).toBe(String(testSession._id));
    expect(String(socketPayload.questionId)).toBe(String(testQuestion._id));
    expect(typeof socketPayload.score).toBe('number');
    expect(socketPayload.score).toBeGreaterThan(0);
    expect(socketPayload.rubric).toBeDefined();
    expect(socketPayload.evaluatedBy).toBe('llm');

    clientSocket.disconnect();
  });
});
