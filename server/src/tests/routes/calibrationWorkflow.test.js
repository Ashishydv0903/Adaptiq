/**
 * @file API Integration Tests for 2PL MMLE Calibration & Admin Review Workflow
 * Verifies:
 *  - Admin calibration status per item (`expert_estimate` -> `pending_review` -> `empirically_calibrated`)
 *  - Minimum threshold enforcement (>= 200 examinees, >= 30 responses per item)
 *  - Proposals never apply automatically; requires explicit admin approval or rejection
 *  - CLI `runCalibrationCli` execution against live Mongo collections
 */

import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../../app.js';
import { env } from '../../config/env.js';
import { User, Question, AssessmentSession } from '../../models/index.js';
import { calculateProbability } from '../../ml/irt.js';
import { runCalibrationCli } from '../../scripts/calibrateIrt.js';

let mongod = null;
const app = createApp();
jest.setTimeout(30000);

function createPrng(seed = 123456) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Admin 2PL MMLE Calibration Review & Approval Workflow', () => {
  let adminToken = '';
  let adminUser = null;
  let candidateIds = [];
  let questions = [];

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    adminUser = await User.create({
      name: 'Ada Lovelace',
      email: 'admin-cal@adaptiq.ai',
      password: 'AdminPassword123!',
      role: 'admin'
    });

    adminToken = jwt.sign(
      { id: adminUser._id.toString(), email: adminUser.email, role: 'admin', name: adminUser.name },
      env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    // Create 12 active questions: 10 will get >= 120 responses, 2 will get only 10 responses (< 30)
    const docs = [];
    for (let i = 0; i < 12; i++) {
      docs.push({
        title: `Calibration Workflow Item ${i + 1}`,
        prompt: `Explain distributed engineering concept #${i + 1}`,
        track: 'backend',
        roundType: i % 3 === 0 ? 'mcq' : 'technical',
        difficultyLevel: 'medium',
        irtParams: { a: 1.0, b: 0.0, c: i % 3 === 0 ? 0.25 : 0.0 },
        options:
          i % 3 === 0
            ? [
                { text: 'Correct', isCorrect: true },
                { text: 'Wrong 1', isCorrect: false },
                { text: 'Wrong 2', isCorrect: false },
                { text: 'Wrong 3', isCorrect: false }
              ]
            : [],
        idealAnswer: `Reference benchmark answer ${i + 1}`
      });
    }
    questions = await Question.insertMany(docs);
    candidateIds = Array.from({ length: 210 }, () => new mongoose.Types.ObjectId());
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  test('Shows expert_estimate status initially and rejects calibration update when < 200 examinees', async () => {
    const statusRes = await request(app)
      .get('/api/users/admin/calibration-status')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.summary.totalActive).toBe(12);
    expect(statusRes.body.data.summary.expertEstimates).toBe(12);
    expect(statusRes.body.data.summary.empiricallyCalibrated).toBe(0);

    const calRes = await request(app)
      .post('/api/users/admin/recalibrate-irt')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(calRes.status).toBe(200);
    expect(calRes.body.data.eligible).toBe(false);
    expect(calRes.body.data.proposedCount).toBe(0);
  });

  test('Stages MMLE proposals as pending_review without mutating live irtParams, then requires admin approval/rejection', async () => {
    const rand = createPrng(777);
    const trueParams = questions.map((_, idx) => ({
      a: 1.1 + (idx % 4) * 0.25,
      b: -1.5 + idx * 0.25,
      c: idx % 3 === 0 ? 0.25 : 0.0
    }));

    const sessionDocs = candidateIds.map((candId, j) => {
      const theta = -2.0 + (j / candidateIds.length) * 4.0;
      const responses = [];
      for (let i = 0; i < questions.length; i++) {
        // Items 10 and 11 only receive 10 responses (< 30 gating threshold)
        if (i >= 10 && j >= 10) continue;
        const p = calculateProbability(theta, trueParams[i].b, trueParams[i].a, trueParams[i].c);
        const passed = rand() < p;
        responses.push({
          questionId: questions[i]._id,
          roundType: questions[i].roundType,
          score: passed ? 0.85 : 0.35
        });
      }
      return {
        candidateId: candId,
        track: 'backend',
        status: 'completed',
        responses
      };
    });
    await AssessmentSession.insertMany(sessionDocs);

    // 1. Trigger recalibration via API
    const calRes = await request(app)
      .post('/api/users/admin/recalibrate-irt')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(calRes.status).toBe(200);
    expect(calRes.body.data.eligible).toBe(true);
    expect(calRes.body.data.totalResponders).toBe(210);
    expect(calRes.body.data.calibratedEligibleCount).toBe(10);
    expect(calRes.body.data.unchangedCount).toBe(2);

    // Verify live irtParams remain untouched BEFORE admin approval
    const stagedDocs = await Question.find({}).lean();
    const eligibleStaged = stagedDocs.filter((q) => q.calibration?.status === 'pending_review');
    const gatedUntouched = stagedDocs.filter((q) => q.calibration?.status === 'expert_estimate');

    expect(eligibleStaged.length).toBeGreaterThanOrEqual(8);
    expect(gatedUntouched.length).toBe(2);
    for (const q of eligibleStaged) {
      expect(q.irtParams.a).toBe(1.0);
      expect(q.irtParams.b).toBe(0.0);
      expect(q.calibration.proposedParams.a).not.toBeNull();
      expect(q.calibration.proposedParams.seA).toBeGreaterThan(0);
      expect(q.calibration.proposedParams.seB).toBeGreaterThan(0);
      expect(typeof q.calibration.proposedParams.infit).toBe('number');
      expect(typeof q.calibration.proposedParams.sX2).toBe('number');
    }

    // 2. Admin approves half, rejects one
    const toApprove = eligibleStaged.slice(0, 3).map((q) => String(q._id));
    const toReject = [String(eligibleStaged[3]._id)];

    const approveRes = await request(app)
      .post('/api/users/admin/calibration/approve')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ questionIds: toApprove });

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.approvedCount).toBe(3);

    const rejectRes = await request(app)
      .post('/api/users/admin/calibration/reject')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ questionIds: toReject });

    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.rejectedCount).toBe(1);

    // 3. Verify approved items updated live irtParams and rejected item reverted cleanly
    const finalStatusRes = await request(app)
      .get('/api/users/admin/calibration-status')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(finalStatusRes.status).toBe(200);
    expect(finalStatusRes.body.data.summary.empiricallyCalibrated).toBe(3);

    const approvedItem = await Question.findById(toApprove[0]).lean();
    expect(approvedItem.calibration.status).toBe('empirically_calibrated');
    expect(approvedItem.calibration.approvedBy).toBe('admin-cal@adaptiq.ai');
    expect(approvedItem.irtParams.b).not.toBe(0.0);

    const rejectedItem = await Question.findById(toReject[0]).lean();
    expect(rejectedItem.calibration.status).toBe('expert_estimate');
    expect(rejectedItem.irtParams.a).toBe(1.0);
    expect(rejectedItem.irtParams.b).toBe(0.0);

    // 4. Verify CLI dry-run executes cleanly over live DB collections
    const cliResult = await runCalibrationCli({ dryRun: true });
    expect(cliResult.eligible).toBe(true);
    expect(cliResult.totalResponders).toBe(210);
  });
});
