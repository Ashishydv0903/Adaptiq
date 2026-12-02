/**
 * @file CLI IRT Calibration Script (`npm run calibrate`)
 * Loads active questions and completed AssessmentSessions from MongoDB,
 * runs 2PL MMLE EM calibration (with c=0.25 for 4-option MCQ, 0 otherwise),
 * and stages pending_review proposals for Admin approval without modifying
 * live irtParams automatically.
 *
 * Flags:
 *   --dry-run   Compute and print table without staging pending_review records in DB
 */

import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Question, AssessmentSession } from '../models/index.js';
import { buildResponseMatrixFromSessions, calibrateItemBankEM } from '../ml/calibration.js';

export async function runCalibrationCli({ dryRun = false } = {}) {
  const ownConnection = mongoose.connection.readyState !== 1;
  if (ownConnection) {
    await mongoose.connect(env.MONGO_URI);
  }

  try {
    const questions = await Question.find({ status: 'active' })
      .select('_id title track roundType options irtParams calibration')
      .lean();

    const sessions = await AssessmentSession.find({ status: { $in: ['completed', 'reviewed'] } })
      .select('candidateId responses.questionId responses.score')
      .lean();

    const responseMatrix = buildResponseMatrixFromSessions(questions, sessions);
    const result = calibrateItemBankEM({ items: questions, responseMatrix });

    console.log('\n=== AdaptIQ 2PL MMLE-EM Calibration Summary ===');
    console.log(`Active Items:            ${questions.length}`);
    console.log(`Unique Examinees:        ${result.totalResponders} (minimum required: ${result.minRespondersRequired})`);
    console.log(`Min Item Responses:      ${result.minItemResponsesRequired}`);
    console.log(`Quadrature / Iterations: ${result.quadraturePoints} pts | ${result.iterations} EM iters (converged=${result.converged}, maxDelta=${result.maxDelta})`);

    if (!result.eligible) {
      console.log(`Status:                  UNCHANGED (${result.reason})`);
      return result;
    }

    const candidates = result.items.filter((i) => i.eligibleForUpdate && i.changed);
    console.log(`Items Eligible & Changed:${candidates.length} (never applied automatically; requires Admin review)`);

    if (candidates.length > 0) {
      console.table(
        candidates.slice(0, 25).map((item) => ({
          title: item.title.slice(0, 36),
          n: item.responseCount,
          oldA: item.oldA,
          newA: item.newA,
          seA: item.seA,
          oldB: item.oldB,
          newB: item.newB,
          seB: item.seB,
          infit: item.infit,
          outfit: item.outfit,
          sX2: item.sX2,
          fit: item.fitStatus
        }))
      );
    }

    if (!dryRun && candidates.length > 0) {
      const now = new Date();
      const ops = candidates.map((item) => ({
        updateOne: {
          filter: { _id: item.id },
          update: {
            $set: {
              'calibration.status': 'pending_review',
              'calibration.proposedParams': {
                a: item.newA,
                b: item.newB,
                c: item.c,
                seA: item.seA,
                seB: item.seB,
                infit: item.infit,
                outfit: item.outfit,
                sX2: item.sX2,
                sX2PValue: item.sX2PValue,
                fitStatus: item.fitStatus,
                responseCount: item.responseCount,
                responderCount: result.totalResponders,
                computedAt: now
              }
            }
          }
        }
      }));
      await Question.bulkWrite(ops);
      console.log(`Staged ${ops.length} calibration proposals as 'pending_review' for Admin review.`);
    } else if (dryRun) {
      console.log('Dry-run mode enabled: database left untouched.');
    }

    return result;
  } finally {
    if (ownConnection) {
      await mongoose.disconnect();
    }
  }
}

if (process.argv[1] && process.argv[1].endsWith('calibrateIrt.js')) {
  const dryRun = process.argv.includes('--dry-run');
  runCalibrationCli({ dryRun })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Calibration CLI failed:', err);
      process.exit(1);
    });
}
