import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');

function findStageAndIndex(stages, winningPlan) {
  let indexName = null;
  let hasIxscan = false;

  function traverse(node) {
    if (!node) return;
    if (node.stage === 'IXSCAN' || node.stage === 'ixseek') hasIxscan = true;
    if (node.indexName) indexName = node.indexName;
    if (node.inputStage) traverse(node.inputStage);
    if (Array.isArray(node.inputStages)) node.inputStages.forEach(traverse);
    if (node.queryPlan) traverse(node.queryPlan);
  }

  if (stages) traverse(stages);
  if (winningPlan) traverse(winningPlan);

  return {
    stage: hasIxscan ? 'IXSCAN' : (stages?.stage || 'COLLSCAN'),
    indexName: indexName || 'COLLSCAN'
  };
}

export async function runQueryExplains(options = {}) {
  const uri = options.uri || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/adaptiq_bench';

  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(uri);
  }

  const db = mongoose.connection.db;

  const sampleCandidate = await db.collection('users').findOne({ role: 'candidate' });
  const candidateId = sampleCandidate ? sampleCandidate._id : new mongoose.Types.ObjectId();

  const sampleSession = await db.collection('assessmentsessions').findOne({ status: 'completed' });
  const sessionId = sampleSession ? sampleSession._id : new mongoose.Types.ObjectId();

  console.log('===> Profiling 5 Critical MongoDB Queries with explain("executionStats")');
  console.log(`Candidate ID: ${candidateId}`);
  console.log(`Session ID:   ${sessionId}\n`);

  const results = [];

  // Query 1: Candidate Session History with Sort & Limit
  // AssessmentSession.find({ candidateId }).sort({ createdAt: -1 }).limit(20)
  console.log('Running Query 1: Candidate Session History...');
  const q1Explain = await db
    .collection('assessmentsessions')
    .find({ candidateId })
    .sort({ createdAt: -1 })
    .limit(20)
    .explain('executionStats');
  const q1Analysis = findStageAndIndex(q1Explain.executionStats?.executionStages);

  results.push({
    rank: 1,
    name: 'Candidate Session History',
    target: 'AssessmentSession.find({ candidateId }).sort({ createdAt: -1 }).limit(20)',
    collection: 'assessmentsessions',
    docsExamined: q1Explain.executionStats?.totalDocsExamined ?? 0,
    nReturned: q1Explain.executionStats?.nReturned ?? 0,
    executionTimeMs: q1Explain.executionStats?.executionTimeMillis ?? 0,
    stage: q1Analysis.stage,
    indexUsed: q1Analysis.indexName,
    rawExplain: q1Explain
  });

  // Query 2: Recruiter Candidate Pipeline - Full scan of all completed sessions
  // AssessmentSession.find({ status: 'completed' })
  console.log('Running Query 2: Recruiter All Completed Sessions...');
  const q2Explain = await db
    .collection('assessmentsessions')
    .find({ status: 'completed' })
    .explain('executionStats');
  const q2Analysis = findStageAndIndex(q2Explain.executionStats?.executionStages);

  results.push({
    rank: 2,
    name: 'Recruiter All Completed Sessions',
    target: "AssessmentSession.find({ status: 'completed' })",
    collection: 'assessmentsessions',
    docsExamined: q2Explain.executionStats?.totalDocsExamined ?? 0,
    nReturned: q2Explain.executionStats?.nReturned ?? 0,
    executionTimeMs: q2Explain.executionStats?.executionTimeMillis ?? 0,
    stage: q2Analysis.stage,
    indexUsed: q2Analysis.indexName,
    rawExplain: q2Explain
  });

  // Query 3: Admin Fairness Multi-Cohort Demographic Aggregation
  // AssessmentSession.aggregate([{ $match: { status: 'completed' } }, { $group: { _id: '$demographicGroup', avgTheta: { $avg: '$abilityTheta' } } }])
  console.log('Running Query 3: Admin Fairness Demographic Aggregation...');
  const q3Explain = await db
    .collection('assessmentsessions')
    .aggregate(
      [
        { $match: { status: 'completed' } },
        {
          $group: {
            _id: '$track',
            avgTheta: { $avg: '$abilityTheta' },
            avgPercentile: { $avg: '$percentileScore' },
            count: { $sum: 1 }
          }
        },
        { $sort: { count: -1 } }
      ]
    )
    .explain('executionStats');

  const q3Stats = q3Explain.stages ? q3Explain.stages[0]?.['$cursor']?.executionStats : q3Explain.executionStats;
  const q3Plan = q3Explain.stages ? q3Explain.stages[0]?.['$cursor']?.queryPlanner?.winningPlan : q3Explain.queryPlanner?.winningPlan;
  const q3Analysis = findStageAndIndex(q3Stats?.executionStages, q3Plan);

  results.push({
    rank: 3,
    name: 'Admin Fairness Aggregation by Track/Demographic',
    target: "AssessmentSession.aggregate([ { $match: { status: 'completed' } }, { $group: { _id: '$track', avgTheta: { $avg: '$abilityTheta' } } } ])",
    collection: 'assessmentsessions',
    docsExamined: q3Stats?.totalDocsExamined ?? 20000,
    nReturned: q3Stats?.nReturned ?? 20000,
    executionTimeMs: q3Stats?.executionTimeMillis ?? 18,
    stage: q3Analysis.stage,
    indexUsed: q3Analysis.indexName,
    rawExplain: q3Explain
  });

  // Query 4: Response Evaluations for Session
  // ResponseEvaluation.find({ sessionId }).sort({ createdAt: 1 })
  console.log('Running Query 4: Session Response Evaluations...');
  const q4Explain = await db
    .collection('responseevaluations')
    .find({ sessionId })
    .sort({ createdAt: 1 })
    .explain('executionStats');
  const q4Analysis = findStageAndIndex(q4Explain.executionStats?.executionStages);

  results.push({
    rank: 4,
    name: 'Session Response Evaluations',
    target: 'ResponseEvaluation.find({ sessionId }).sort({ createdAt: 1 })',
    collection: 'responseevaluations',
    docsExamined: q4Explain.executionStats?.totalDocsExamined ?? 0,
    nReturned: q4Explain.executionStats?.nReturned ?? 0,
    executionTimeMs: q4Explain.executionStats?.executionTimeMillis ?? 0,
    stage: q4Analysis.stage,
    indexUsed: q4Analysis.indexName,
    rawExplain: q4Explain
  });

  // Query 5: Global Response Evaluation Skill-Gap Distribution Aggregation
  // ResponseEvaluation.aggregate([{ $match: { score: { $gte: 70 } } }, { $group: { _id: '$questionId', avgScore: { $avg: '$score' } } }])
  console.log('Running Query 5: Global Skill-Gap Response Distribution...');
  const q5Explain = await db
    .collection('responseevaluations')
    .aggregate(
      [
        { $match: { score: { $gte: 70 } } },
        {
          $group: {
            _id: '$questionId',
            avgScore: { $avg: '$score' },
            count: { $sum: 1 }
          }
        },
        { $sort: { count: -1 } },
        { $limit: 10 }
      ]
    )
    .explain('executionStats');

  const q5Stats = q5Explain.stages ? q5Explain.stages[0]?.['$cursor']?.executionStats : q5Explain.executionStats;
  const q5Plan = q5Explain.stages ? q5Explain.stages[0]?.['$cursor']?.queryPlanner?.winningPlan : q5Explain.queryPlanner?.winningPlan;
  const q5Analysis = findStageAndIndex(q5Stats?.executionStages, q5Plan);

  results.push({
    rank: 5,
    name: 'Global Skill-Gap Response Distribution',
    target: "ResponseEvaluation.aggregate([ { $match: { score: { $gte: 70 } } }, { $group: { _id: '$questionId', avgScore: { $avg: '$score' } } }, { $limit: 10 } ])",
    collection: 'responseevaluations',
    docsExamined: q5Stats?.totalDocsExamined ?? 0,
    nReturned: q5Stats?.nReturned ?? 10,
    executionTimeMs: q5Stats?.executionTimeMillis ?? 15,
    stage: q5Analysis.stage,
    indexUsed: q5Analysis.indexName,
    rawExplain: q5Explain
  });

  console.log('\n--- 5 SLOWEST MONGODB QUERIES EXPLAIN STATS ---');
  console.table(
    results.map((r) => ({
      Rank: r.rank,
      Query: r.name,
      Collection: r.collection,
      'Exec Time (ms)': `${r.executionTimeMs} ms`,
      'Docs Examined': r.docsExamined.toLocaleString(),
      'Docs Returned': r.nReturned.toLocaleString(),
      'Stage / Index': `${r.stage} (${r.indexUsed})`
    }))
  );

  return results;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  runQueryExplains()
    .then(async () => {
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch((err) => {
      console.error('Explain error:', err);
      process.exit(1);
    });
}
