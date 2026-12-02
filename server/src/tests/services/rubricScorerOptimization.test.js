import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import {
  evaluateRubric,
  evaluateRubricHeuristic,
  checkShouldRunMultiPasses,
  RUBRIC_PROMPT_VERSION
} from '../../services/scoring/rubricScorer.js';
import { scoringCache } from '../../services/cache/scoringCache.js';
import { ScoringQueue } from '../../services/scoring/scoringQueue.js';
import { ScoringJob } from '../../models/ScoringJob.js';
import { Question } from '../../models/Question.js';
import { AssessmentSession } from '../../models/AssessmentSession.js';
import { ResponseEvaluation } from '../../models/ResponseEvaluation.js';

let mongod = null;

describe('Fast & Cost-Aware Rubric Scorer Optimization Suite', () => {
  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    await mongoose.connect(uri);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongod) {
      await mongod.stop();
    }
  });

  beforeEach(async () => {
    scoringCache.clear();
    delete process.env.MOCK_LLM_DELAY_MS;
    if (mongoose.connection.readyState === 1) {
      await ScoringJob.deleteMany({});
      await ResponseEvaluation.deleteMany({});
      await AssessmentSession.deleteMany({});
    }
  });

  const sampleQuestion = {
    _id: new mongoose.Types.ObjectId(),
    title: 'Distributed In-Memory Cache Invalidation',
    prompt: 'How would you architect a distributed cache invalidation pipeline with high consistency?',
    idealAnswer: 'Use Redis Pub/Sub, CDC with Kafka, version vectors, and lease-based TTL locks.'
  };

  const sampleAnswer =
    'We implement write-through caching with Redis clusters and Kafka CDC events to publish cache invalidation keys asynchronously to edge replicas.';

  // -------------------------------------------------------------
  // TEST 1: Timeout Fallback & Heuristic Degradation
  // -------------------------------------------------------------
  describe('1. Per-Call Timeout Fallback & Retries', () => {
    test('Falls back to local heuristic scorer when LLM call exceeds timeout', async () => {
      // Simulate slow LLM taking 300ms while timeout is set strictly to 50ms
      process.env.MOCK_LLM_DELAY_MS = '300';

      const result = await evaluateRubric({
        question: sampleQuestion,
        candidateAnswer: sampleAnswer,
        timeoutMs: 50,
        maxRetries: 1,
        options: { bypassCache: true }
      });

      expect(result).toBeDefined();
      expect(result.evaluatedBy).toBe('heuristic');
      expect(result.isHeuristic).toBe(true);
      expect(result.model).toBe('local-heuristic-ridge');
      expect(result.rubricScores.correctness).toBeGreaterThanOrEqual(1.0);
      expect(result.rubricScores.correctness).toBeLessThanOrEqual(10.0);
      expect(result.dimensionDetails.correctness.justification).toContain('Offline heuristic estimate');
      expect(result.meta).toBeDefined();
      expect(result.meta.passesRun).toBe(0);
    });
  });

  // -------------------------------------------------------------
  // TEST 2: 24-Hour Cache Hit
  // -------------------------------------------------------------
  describe('2. 24-Hour Evaluation Cache', () => {
    test('Caches evaluation and serves identical query with cacheHit: true and 0 LLM calls', async () => {
      // First call: Cache miss -> evaluated and cached
      const firstResult = await evaluateRubric({
        question: sampleQuestion,
        candidateAnswer: sampleAnswer
      });

      expect(firstResult).toBeDefined();
      expect(firstResult.evaluatedBy).toBe('llm');
      expect(firstResult.cacheHit).toBeFalsy();

      // Check scoringCache stats
      const statsAfterMiss = scoringCache.getStats();
      expect(statsAfterMiss.size).toBe(1);

      // Second call with identical (promptVersion, model, questionId, answerHash)
      const cachedResult = await evaluateRubric({
        question: sampleQuestion,
        candidateAnswer: sampleAnswer
      });

      expect(cachedResult).toBeDefined();
      expect(cachedResult.cacheHit).toBe(true);
      expect(cachedResult.evaluatedBy).toBe('llm');
      expect(cachedResult.rubricScores).toEqual(firstResult.rubricScores);

      const statsAfterHit = scoringCache.getStats();
      expect(statsAfterHit.hits).toBe(1);
    });

    test('Different answers for same question produce separate cache keys', async () => {
      const answerA = 'Using write-through cache pattern with strict Redis locking.';
      const answerB = 'Completely different approach relying on local LRU cache with 60s TTL.';

      const keyA = scoringCache.generateKey({
        promptVersion: RUBRIC_PROMPT_VERSION,
        model: 'gemini-1.5-flash',
        questionId: sampleQuestion._id,
        candidateAnswer: answerA
      });

      const keyB = scoringCache.generateKey({
        promptVersion: RUBRIC_PROMPT_VERSION,
        model: 'gemini-1.5-flash',
        questionId: sampleQuestion._id,
        candidateAnswer: answerB
      });

      expect(keyA).not.toBe(keyB);
    });
  });

  // -------------------------------------------------------------
  // TEST 3: Adaptive-Pass Logic
  // -------------------------------------------------------------
  describe('3. Adaptive-Passes Decision Logic', () => {
    test('Concise non-borderline answer runs exactly 1 pass (runCount = 1)', async () => {
      // Deterministic fallback yields ~8.0 (far from 6.0/7.0 boundary), concise answer
      const conciseAnswer =
        'We enforce unique Idempotency-Key headers in Redis with atomic SETNX locks and 409 status returns.';

      const result = await evaluateRubric({
        question: sampleQuestion,
        candidateAnswer: conciseAnswer,
        adaptive: true,
        options: { bypassCache: true }
      });

      expect(result.runCount).toBe(1);
      expect(result.meta.passesRun).toBe(1);
      expect(result.averageVariance).toBe(0);
    });

    test('Triggers 3 passes when answer is long (>= 80 words)', async () => {
      // Construct an answer with >= 80 words
      const longAnswer = `
        To build a highly available and consistent distributed caching infrastructure, we adopt a multi-layered
        architecture consisting of local in-memory L1 caches and centralized Redis cluster L2 caches.
        When mutations occur on the primary database, we utilize Change Data Capture via Kafka Connect to stream
        row-level changes directly into an event topic. Distributed cache invalidation workers consume from this
        topic and execute selective key evictions using versioned leases to prevent stale read race conditions.
        Furthermore, we employ consistent hashing rings to partition keys evenly across physical shards, mitigating
        hotspotting and ensuring partition tolerance during node rebalancing or transient network split-brain partitions.
      `.trim();

      const words = longAnswer.split(/\s+/).filter(Boolean);
      expect(words.length).toBeGreaterThanOrEqual(80);

      const result = await evaluateRubric({
        question: sampleQuestion,
        candidateAnswer: longAnswer,
        adaptive: true,
        options: { bypassCache: true }
      });

      expect(result.runCount).toBe(3);
      expect(result.meta.passesRun).toBe(3);
    });

    test('checkShouldRunMultiPasses detects borderline scores near decision boundary', () => {
      // Near pass boundary (mean = 6.0)
      const borderlinePass = {
        correctness: { score: 6.0, evidenceQuotes: [] },
        depth: { score: 5.8, evidenceQuotes: [] },
        clarity: { score: 6.2, evidenceQuotes: [] },
        completeness: { score: 5.9, evidenceQuotes: [] },
        relevance: { score: 6.1, evidenceQuotes: [] }
      };

      const decision = checkShouldRunMultiPasses({
        firstPass: borderlinePass,
        candidateAnswer: sampleAnswer,
        isFlaggedSession: false
      });

      expect(decision.shouldRunMultiPass).toBe(true);
      expect(decision.reason).toBe('near_decision_boundary');
    });

    test('Flagged session forces 3 passes regardless of answer length or scores', async () => {
      const shortAnswer = 'We use redis locks.';

      const result = await evaluateRubric({
        question: sampleQuestion,
        candidateAnswer: shortAnswer,
        adaptive: true,
        isFlaggedSession: true,
        options: { bypassCache: true }
      });

      expect(result.runCount).toBe(3);
      expect(result.meta.passesRun).toBe(3);
    });
  });

  // -------------------------------------------------------------
  // TEST 4: Queue Recovery After Server Restart
  // -------------------------------------------------------------
  describe('4. Persistent Scoring Queue & Restart Recovery', () => {
    test('Recovers pending and interrupted jobs from MongoDB on restart and completes them', async () => {
      const testSessionId = new mongoose.Types.ObjectId();
      const testQuestionId = new mongoose.Types.ObjectId();

      // Seed 2 pending jobs and 1 interrupted 'processing' job directly into MongoDB
      await ScoringJob.create([
        {
          sessionId: testSessionId,
          questionId: testQuestionId,
          candidateAnswer: 'Answer 1: Database sharding and read replicas.',
          status: 'pending',
          attempts: 0
        },
        {
          sessionId: testSessionId,
          questionId: testQuestionId,
          candidateAnswer: 'Answer 2: Redis distributed locking with Redlock algorithm.',
          status: 'processing', // Simulated crash during processing
          attempts: 1
        }
      ]);

      // Instantiate a new fresh queue instance to simulate a server restart
      const freshQueue = new ScoringQueue(4);
      expect(freshQueue.queue.length).toBe(0);

      // Trigger recovery
      const recoveredCount = await freshQueue.recoverPendingJobs();
      expect(recoveredCount).toBe(2);

      // Wait for queue workers to finish processing recovered jobs
      await freshQueue.drain();

      // Verify all jobs in MongoDB transitioned to completed
      const remainingUnfinished = await ScoringJob.countDocuments({
        status: { $in: ['pending', 'processing'] }
      });
      expect(remainingUnfinished).toBe(0);

      const completedJobs = await ScoringJob.find({ status: 'completed' });
      expect(completedJobs.length).toBe(2);
      expect(completedJobs[0].result).toBeDefined();
      expect(completedJobs[0].completedAt).toBeDefined();
    });
  });
});
