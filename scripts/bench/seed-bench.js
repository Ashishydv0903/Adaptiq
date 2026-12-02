import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');

let mongodInstance = null;

export async function startMongoMemoryServer() {
  if (!mongodInstance) {
    console.log('Starting in-memory MongoDB server...');
    mongodInstance = await MongoMemoryServer.create();
  }
  return mongodInstance;
}

export async function stopMongoMemoryServer() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (mongodInstance) {
    await mongodInstance.stop();
    mongodInstance = null;
    console.log('In-memory MongoDB stopped.');
  }
}

export async function seedDatabase(options = {}) {
  const startTime = Date.now();
  console.log('===> Starting AdaptIQ Benchmark Database Seeding');

  let uri = options.uri || process.env.MONGO_URI || process.env.MONGODB_URI;

  if (!uri) {
    // Check if local Mongo is reachable
    try {
      await mongoose.connect('mongodb://127.0.0.1:27017/adaptiq_bench', { serverSelectionTimeoutMS: 1500 });
      uri = 'mongodb://127.0.0.1:27017/adaptiq_bench';
      console.log('Connected to local MongoDB at', uri);
    } catch {
      await mongoose.disconnect().catch(() => {});
      const memoryServer = await startMongoMemoryServer();
      uri = memoryServer.getUri();
      console.log('Connected to in-memory MongoDB at', uri);
      await mongoose.connect(uri);
    }
  } else {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(uri);
    }
  }

  const db = mongoose.connection.db;

  console.log('Ensuring indexes...');
  await db.collection('users').createIndex({ email: 1 }, { unique: true });
  await db.collection('users').createIndex({ role: 1 });
  await db.collection('assessmentsessions').createIndex({ candidateId: 1, createdAt: -1 });
  await db.collection('assessmentsessions').createIndex({ status: 1, createdAt: -1 });
  await db.collection('assessmentsessions').createIndex({ track: 1, status: 1 });
  await db.collection('responseevaluations').createIndex({ sessionId: 1, questionId: 1 }, { unique: true });
  await db.collection('responseevaluations').createIndex({ sessionId: 1, createdAt: 1 });
  await db.collection('responseevaluations').createIndex({ score: 1, questionId: 1 });
  await db.collection('questions').createIndex({ track: 1, status: 1 });
  await db.collection('questions').createIndex({ skillId: 1 });
  await db.collection('reviewqueueitems').createIndex({ status: 1, createdAt: 1 });
  await db.collection('evidence').createIndex({ sessionId: 1, createdAt: 1 });
  await db.collection('evidence').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection('auditlogs').createIndex({ sessionId: 1, createdAt: 1 });

  // Pre-seed sample questions if empty
  let questionIds = [];
  const existingQuestions = await db.collection('questions').find({}, { projection: { _id: 1 } }).toArray();
  if (existingQuestions.length > 0) {
    questionIds = existingQuestions.map((q) => q._id);
  } else {
    console.log('Seeding baseline question bank...');
    const tracks = ['frontend', 'backend', 'fullstack', 'devops', 'datascience'];
    const sampleQuestions = [];
    for (let i = 1; i <= 50; i++) {
      const qId = new mongoose.Types.ObjectId();
      questionIds.push(qId);
      sampleQuestions.push({
        _id: qId,
        title: `Technical Algorithmic Challenge #${i}`,
        prompt: `Implement an optimal solution for system scaling problem ${i}.`,
        roundType: i % 4 === 0 ? 'coding' : i % 3 === 0 ? 'behavioral' : i % 2 === 0 ? 'technical' : 'mcq',
        difficultyLevel: i % 3 === 0 ? 'hard' : i % 2 === 0 ? 'medium' : 'easy',
        track: tracks[i % tracks.length],
        irt: {
          a: 1.2 + (i % 5) * 0.2,
          b: -1.5 + (i % 10) * 0.35,
          c: 0.2
        },
        idealAnswer: 'Optimal solution with linear time and logarithmic space.',
        hints: [{ level: 1, hintText: 'Consider a hash map approach.', penaltyPoints: 2 }],
        testCases: [{ input: '[1, 2, 3]', expectedOutput: '6', isHidden: false }],
        createdAt: new Date(),
        updatedAt: new Date()
      });
    }
    await db.collection('questions').insertMany(sampleQuestions);
  }

  console.log(`Using ${questionIds.length} benchmark questions.`);

  // 1. Seed 2,000 Users
  console.log('Generating 2,000 users...');
  const hashedPassword = await bcrypt.hash('Password123!', 8);
  const userDocs = [];
  const candidateIds = [];
  const demographicGroups = ['male', 'female', 'non-binary', 'underrepresented_minority', 'unspecified'];

  // Fixed test accounts
  const fixedUsers = [
    { email: 'candidate@adaptiq.ai', name: 'Candidate User', role: 'candidate', demographicGroup: 'male' },
    { email: 'recruiter@adaptiq.ai', name: 'Recruiter User', role: 'recruiter', demographicGroup: 'female' },
    { email: 'admin@adaptiq.ai', name: 'Admin User', role: 'admin', demographicGroup: 'female' }
  ];

  for (const u of fixedUsers) {
    const id = new mongoose.Types.ObjectId();
    if (u.role === 'candidate') candidateIds.push(id);
    userDocs.push({
      _id: id,
      name: u.name,
      email: u.email,
      password: hashedPassword,
      role: u.role,
      isDemo: true,
      demographicGroup: u.demographicGroup,
      profile: {
        headline: `${u.role.toUpperCase()} User`,
        targetRole: 'Senior Fullstack Engineer',
        skills: [{ skillName: 'JavaScript', mastery: 0.85, lastAssessed: new Date() }]
      },
      createdAt: new Date(Date.now() - 30 * 86400000),
      updatedAt: new Date()
    });
  }

  for (let i = 4; i <= 2000; i++) {
    const id = new mongoose.Types.ObjectId();
    const role = i <= 1800 ? 'candidate' : i <= 1950 ? 'recruiter' : 'admin';
    if (role === 'candidate') candidateIds.push(id);

    const demo = demographicGroups[i % demographicGroups.length];
    userDocs.push({
      _id: id,
      name: `Benchmark User ${i}`,
      email: `bench.user${i}@adaptiq.ai`,
      password: hashedPassword,
      role,
      isDemo: true,
      demographicGroup: demo,
      profile: {
        headline: `Software Engineer #${i}`,
        targetRole: i % 2 === 0 ? 'Fullstack Engineer' : 'Backend Engineer',
        skills: [
          { skillName: 'React', mastery: 0.7 + (i % 30) * 0.01, lastAssessed: new Date() },
          { skillName: 'Node.js', mastery: 0.65 + (i % 30) * 0.01, lastAssessed: new Date() }
        ]
      },
      createdAt: new Date(Date.now() - (i % 60) * 86400000),
      updatedAt: new Date()
    });
  }

  // Clear existing bench users
  await db.collection('users').deleteMany({ email: /@(adaptiq\.ai|bench\.test)$/ });
  await db.collection('users').insertMany(userDocs, { ordered: false });
  console.log(`✓ Seeded ${userDocs.length} users (including candidates, recruiters, admins).`);

  // 2. Seed 20,000 AssessmentSessions (completed)
  console.log('Generating 20,000 completed AssessmentSessions...');
  await db.collection('assessmentsessions').deleteMany({});

  const TOTAL_SESSIONS = 20000;
  const SESSION_BATCH_SIZE = 5000;
  const tracks = ['frontend', 'backend', 'fullstack', 'devops', 'datascience'];
  const sessionIds = [];

  for (let batchStart = 0; batchStart < TOTAL_SESSIONS; batchStart += SESSION_BATCH_SIZE) {
    const sessionBatch = [];
    const batchEnd = Math.min(batchStart + SESSION_BATCH_SIZE, TOTAL_SESSIONS);

    for (let i = batchStart; i < batchEnd; i++) {
      const sId = new mongoose.Types.ObjectId();
      sessionIds.push(sId);
      const candId = candidateIds[i % candidateIds.length];
      const track = tracks[i % tracks.length];
      const theta = Number((-2.0 + ((i * 7) % 40) * 0.1).toFixed(2));
      const percentile = Math.min(99, Math.max(10, Math.round(50 + theta * 18)));
      const score = Math.round(percentile);

      const sampleResponses = [];
      for (let r = 0; r < 5; r++) {
        const qId = questionIds[(i + r) % questionIds.length];
        sampleResponses.push({
          questionId: qId,
          roundType: r === 0 ? 'mcq' : r === 1 ? 'technical' : 'coding',
          answer: `Bench answer for question ${r + 1}`,
          score: Math.min(100, Math.max(30, 70 + ((i + r) % 30))),
          evaluatedBy: 'heuristic',
          durationSeconds: 45 + (r * 15),
          answeredAt: new Date(Date.now() - (i % 30) * 86400000)
        });
      }

      sessionBatch.push({
        _id: sId,
        candidateId: candId,
        userId: candId, // Provide both for backward compatibility
        track,
        status: 'completed',
        onRedPolicy: 'pause',
        isProctored: true,
        isDemo: true,
        abilityTheta: theta,
        abilitySem: 0.26,
        percentileScore: percentile,
        overallScore: score,
        integrityScore: 95 + (i % 6),
        trustScore: 94 + (i % 7),
        rounds: [
          { roundType: 'mcq', label: 'MCQ Screening', status: 'completed', targetQuestions: 2, completedQuestions: 2, score: 85 },
          { roundType: 'technical', label: 'Deep Technical', status: 'completed', targetQuestions: 2, completedQuestions: 2, score: 80 },
          { roundType: 'coding', label: 'Algorithms & Code', status: 'completed', targetQuestions: 1, completedQuestions: 1, score: 90 }
        ],
        responses: sampleResponses,
        completedAt: new Date(Date.now() - (i % 45) * 86400000),
        createdAt: new Date(Date.now() - (i % 45) * 86400000 - 3600000),
        updatedAt: new Date()
      });
    }

    await db.collection('assessmentsessions').insertMany(sessionBatch, { ordered: false });
    process.stdout.write(`  ... inserted ${batchEnd}/${TOTAL_SESSIONS} sessions\r`);
  }
  console.log(`\n✓ Seeded ${TOTAL_SESSIONS} completed AssessmentSessions.`);

  // 3. Seed 200,000 ResponseEvaluations (10 per session)
  console.log('Generating 200,000 ResponseEvaluations (10 per session)...');
  await db.collection('responseevaluations').deleteMany({});

  const TOTAL_EVALS = 200000;
  const EVAL_BATCH_SIZE = 10000;
  let evalCount = 0;

  for (let batchStart = 0; batchStart < TOTAL_EVALS; batchStart += EVAL_BATCH_SIZE) {
    const evalBatch = [];
    const batchEnd = Math.min(batchStart + EVAL_BATCH_SIZE, TOTAL_EVALS);

    for (let j = batchStart; j < batchEnd; j++) {
      const sIndex = Math.floor(j / 10);
      const sId = sessionIds[sIndex];
      const qIndex = j % questionIds.length;
      const qId = questionIds[qIndex];
      const score = 50 + ((j * 3) % 51);

      evalBatch.push({
        _id: new mongoose.Types.ObjectId(),
        sessionId: sId,
        questionId: qId,
        candidateAnswer: `Benchmark evaluation response for session ${sIndex} item ${j % 10}. Demonstrates algorithm complexity analysis and boundary conditions.`,
        score,
        rawScore: score,
        promptVersion: 'v1.0.0',
        model: 'gemini-3.5-flash-lite',
        isDemo: true,
        evaluatedBy: 'heuristic',
        rubricScores: {
          correctness: Math.round(score / 10),
          depth: Math.round(score / 10),
          clarity: 8,
          completeness: 8,
          relevance: 9
        },
        shap: {
          baseValue: 60.0,
          attributions: { correctness: 15.0, depth: 10.0, clarity: 5.0 }
        },
        feedback: {
          strengths: ['Clear modular code architecture', 'Effective time complexity'],
          improvements: ['Handle negative edge cases', 'Add inline documentation'],
          summary: 'Solid engineering demonstration with minor edge case oversights.'
        },
        createdAt: new Date(Date.now() - (sIndex % 45) * 86400000),
        updatedAt: new Date()
      });
    }

    await db.collection('responseevaluations').insertMany(evalBatch, { ordered: false });
    evalCount += evalBatch.length;
    process.stdout.write(`  ... inserted ${evalCount}/${TOTAL_EVALS} evaluations\r`);
  }

  const durationSec = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n✓ Seeded ${evalCount} ResponseEvaluations.`);

  // Final count validation
  const actualUsers = await db.collection('users').countDocuments();
  const actualSessions = await db.collection('assessmentsessions').countDocuments();
  const actualEvals = await db.collection('responseevaluations').countDocuments();

  console.log('\n--- BENCHMARK SEED COMPLETE ---');
  console.log(`Users in DB:                ${actualUsers.toLocaleString()}`);
  console.log(`AssessmentSessions in DB:   ${actualSessions.toLocaleString()}`);
  console.log(`ResponseEvaluations in DB:  ${actualEvals.toLocaleString()}`);
  console.log(`Elapsed Time:               ${durationSec}s\n`);

  return {
    uri,
    actualUsers,
    actualSessions,
    actualEvals,
    fixedUsers,
    sampleSessionId: sessionIds[0] ? String(sessionIds[0]) : null,
    sampleQuestionId: questionIds[0] ? String(questionIds[0]) : null
  };
}

// Auto-run if executed directly
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const keepAlive = process.argv.includes('--keep-alive');
  seedDatabase()
    .then(async (res) => {
      if (!keepAlive) {
        await mongoose.disconnect();
        if (mongodInstance) await mongodInstance.stop();
        process.exit(0);
      } else {
        console.log(`MongoDB server kept alive at: ${res.uri}`);
        console.log('Press Ctrl+C to terminate.');
      }
    })
    .catch(async (err) => {
      console.error('Seeding error:', err);
      await stopMongoMemoryServer();
      process.exit(1);
    });
}
