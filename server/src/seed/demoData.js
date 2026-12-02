/**
 * @file Comprehensive Demo Data Seeder
 * Populates realistic, rich demo data across all roles:
 * - Demo users: Candidate (Alan Turing), Recruiter (Grace Hopper), Admin (Ada Lovelace) + cohort candidates
 * - 12 completed assessment sessions with realistic theta trajectories
 * - Explainable AI evaluations with SHAP attributions, rubric scores, and counterfactuals
 * - Comprehensive learning roadmap with milestone progress
 * - Proctoring events (red alerts, yellow warnings, and recruiter-dismissed anomalies)
 * - Review-queue items (flagged responses with low AI confidence)
 * - Admin question approval queue (pending AI-generated questions)
 *
 * All demo records are marked with isDemo: true.
 */

import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import {
  User,
  Skill,
  Question,
  Resource,
  AssessmentSession,
  ResponseEvaluation,
  Roadmap,
  Evidence,
  ReviewQueueItem,
  AuditLog
} from '../models/index.js';
import { seedDatabase } from './index.js';
import poolCache from '../services/cache/poolCache.js';
import pdfCache from '../services/report/pdfCache.js';
import {
  extractScoringFeatures,
  DEFAULT_RIDGE_WEIGHTS,
  DEFAULT_RIDGE_BASELINE,
  DEFAULT_RIDGE_INTERCEPT
} from '../ml/scoringModel.js';
import { calculateLinearShapValues } from '../ml/shap.js';

function makeDemoSnapshotSvg(label, timestampText, accent = '#f59e0b') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270" viewBox="0 0 480 270">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#071322"/>
      <stop offset="100%" stop-color="#0f2942"/>
    </linearGradient>
  </defs>
  <rect width="480" height="270" fill="url(#bg)"/>
  <circle cx="240" cy="108" r="42" fill="#1e3a5f" stroke="${accent}" stroke-width="3"/>
  <path d="M170 230 C170 175, 310 175, 310 230" fill="#1e3a5f" stroke="${accent}" stroke-width="2.5"/>
  <rect x="16" y="16" width="230" height="28" rx="6" fill="#0b192c" fill-opacity="0.88" stroke="${accent}"/>
  <text x="26" y="34" fill="#ffffff" font-family="monospace" font-size="12" font-weight="bold">${label}</text>
  <rect x="16" y="230" width="180" height="24" rx="5" fill="#0b192c" fill-opacity="0.85"/>
  <text x="24" y="246" fill="#94a3b8" font-family="monospace" font-size="11">${timestampText}</text>
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

export async function seedDemoData() {
  try {
    logger.info('🚀 Initiating AdaptIQ comprehensive demo data seed...');
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(env.MONGO_URI);
      logger.info(`Connected to MongoDB: ${env.MONGO_URI}`);
    }

    // 1. Ensure foundation skills and questions are present
    const questionCount = await Question.countDocuments();
    if (questionCount === 0) {
      logger.info('Base questions missing, running initial database seed...');
      await seedDatabase({ useExistingConnection: true });
    }

    // 2. Clean up previous demo data & users
    const demoEmails = [
      'candidate@adaptiq.ai',
      'recruiter@adaptiq.ai',
      'admin@adaptiq.ai',
      'elena.rostova@example.com',
      'sarah.connor@example.com',
      'marcus.vance@example.com',
      'aisha.khan@example.com',
      'chen.wei@example.com',
      'carlos.mendez@example.com',
      'david.bowman@example.com',
      'alex.rivera@example.com'
    ];

    const existingDemoUsers = await User.find({
      $or: [{ isDemo: true }, { email: { $in: demoEmails } }]
    }).select('_id').lean();
    const existingDemoUserIds = existingDemoUsers.map((u) => u._id);

    const existingDemoSessions = await AssessmentSession.find({
      $or: [{ isDemo: true }, { candidateId: { $in: existingDemoUserIds } }]
    }).select('_id').lean();
    const existingDemoSessionIds = existingDemoSessions.map((s) => s._id);

    await Evidence.deleteMany({
      $or: [
        { sessionId: { $in: existingDemoSessionIds } },
        { candidateId: { $in: existingDemoUserIds } }
      ]
    });
    await ReviewQueueItem.deleteMany({
      $or: [
        { sessionId: { $in: existingDemoSessionIds } },
        { candidateId: { $in: existingDemoUserIds } }
      ]
    });
    await AuditLog.deleteMany({
      $or: [
        { sessionId: { $in: existingDemoSessionIds } },
        { actorId: { $in: existingDemoUserIds } }
      ]
    });
    await User.deleteMany({ $or: [{ isDemo: true }, { email: { $in: demoEmails } }] });
    await AssessmentSession.deleteMany({ _id: { $in: existingDemoSessionIds } });
    await ResponseEvaluation.deleteMany({
      $or: [{ isDemo: true }, { sessionId: { $in: existingDemoSessionIds } }]
    });
    await Roadmap.deleteMany({
      $or: [{ isDemo: true }, { candidateId: { $in: existingDemoUserIds } }]
    });
    await Question.deleteMany({ isDemo: true });

    logger.info('Cleaned previous demo records.');

    // 3. Create Demo Users
    const demoCandidate = await User.create({
      name: 'Alan Turing (Candidate)',
      email: 'candidate@adaptiq.ai',
      password: 'Candidate@123456',
      role: 'candidate',
      demographicGroup: 'minority',
      isDemo: true,
      profile: {
        headline: 'Senior Full-Stack Engineer & Distributed Systems Architect',
        targetRole: 'Senior Fullstack Engineer',
        resumeFileName: 'alan_turing_senior_resume.pdf',
        resumeText: `ALAN TURING - Senior Fullstack & Distributed Systems Engineer
Experience:
- Lead Architect at Bletchley Tech (2021-Present): Designed high-throughput microservices handling 50k req/s using Node.js, TypeScript, Kafka, and Redis.
- Senior Software Engineer at Enigma Software (2018-2021): Implemented React single-page applications, REST APIs, and MongoDB sharded clusters.
Skills: JavaScript, TypeScript, React, Node.js, Express, Redis, Docker, Kubernetes, PostgreSQL, MongoDB, Distributed Transactions, IRT Systems.`,
        savedJDText: `Senior Fullstack Engineer (Fintech Scale)
Requirements:
- 5+ years building distributed web applications with React and Node.js
- In-depth mastery of caching layers (Redis), event-driven architectures (Kafka), and database indexing
- Solid algorithms, system design, and security best practices`,
        resumeUpdatedAt: new Date(Date.now() - 3600000 * 24 * 2)
      }
    });

    const demoRecruiter = await User.create({
      name: 'Grace Hopper (Recruiter)',
      email: 'recruiter@adaptiq.ai',
      password: 'Recruiter@123456',
      role: 'recruiter',
      demographicGroup: 'majority',
      isDemo: true
    });

    const demoAdmin = await User.create({
      name: 'Ada Lovelace (Admin)',
      email: 'admin@adaptiq.ai',
      password: 'Admin@123456',
      role: 'admin',
      demographicGroup: 'majority',
      isDemo: true
    });

    // Additional cohort candidates for recruiter candidate lists and EEOC fairness analytics
    const cohortCandidates = [
      { name: 'Elena Rostova', email: 'elena.rostova@example.com', group: 'majority', role: 'candidate' },
      { name: 'Sarah Connor', email: 'sarah.connor@example.com', group: 'majority', role: 'candidate' },
      { name: 'Marcus Vance', email: 'marcus.vance@example.com', group: 'minority', role: 'candidate' },
      { name: 'Aisha Khan', email: 'aisha.khan@example.com', group: 'minority', role: 'candidate' },
      { name: 'Chen Wei', email: 'chen.wei@example.com', group: 'minority', role: 'candidate' },
      { name: 'Carlos Mendez', email: 'carlos.mendez@example.com', group: 'minority', role: 'candidate' },
      { name: 'David Bowman', email: 'david.bowman@example.com', group: 'majority', role: 'candidate' },
      { name: 'Alex Rivera', email: 'alex.rivera@example.com', group: 'minority', role: 'candidate' }
    ];

    const createdCohortUsers = [];
    for (const c of cohortCandidates) {
      const u = await User.create({
        name: c.name,
        email: c.email,
        password: 'Password@123456',
        role: 'candidate',
        demographicGroup: c.group,
        isDemo: true
      });
      createdCohortUsers.push(u);
    }

    logger.info(`✅ Seeded demo users: 1 Candidate, 1 Recruiter, 1 Admin, plus ${createdCohortUsers.length} cohort candidates`);

    // 4. Fetch Question Bank
    const allQuestions = await Question.find({ status: 'active' }).limit(30);
    const fallbackQId = allQuestions[0]?._id || new mongoose.Types.ObjectId();

    // Helper to generate realistic theta trajectories
    const candidatePool = [demoCandidate, ...createdCohortUsers];
    const tracks = ['fullstack', 'backend', 'frontend', 'devops', 'datascience'];

    // 5. Seed 12 Completed Sessions with realistic theta trajectories and proctoring events
    logger.info('Seeding 12 completed assessment sessions with realistic IRT latent trait calibration...');

    const sessionsData = [
      // 1. High Performer (Alan Turing) - Complete Explainable Demo Report + Integrity Timeline
      {
        candidate: demoCandidate,
        track: 'fullstack',
        status: 'completed',
        isProctored: true,
        theta: +1.65,
        sem: 0.28,
        percentile: 94.2,
        integrityScore: 86,
        integrityStatus: 'YELLOW',
        redAlerts: false,
        hasTimelineDemoEvents: true,
        dismissed: false,
        flaggedReview: false
      },
      // 2. Strong Backend Candidate (Elena) - Clean Proctoring
      {
        candidate: createdCohortUsers[0],
        track: 'backend',
        status: 'completed',
        isProctored: true,
        theta: +1.82,
        sem: 0.26,
        percentile: 96.5,
        integrityScore: 100,
        integrityStatus: 'GREEN',
        redAlerts: false,
        dismissed: false,
        flaggedReview: false
      },
      // 3. Medium Frontend Performer (Sarah) - 1 Red Alert (Multiple Faces) - Recruiter Dismissed
      {
        candidate: createdCohortUsers[1],
        track: 'frontend',
        status: 'reviewed',
        isProctored: true,
        theta: +0.72,
        sem: 0.32,
        percentile: 76.4,
        integrityScore: 82,
        integrityStatus: 'ORANGE',
        redAlerts: true,
        dismissed: true,
        flaggedReview: true
      },
      // 4. Junior Fullstack Candidate (Marcus) - Red Alert Active (Cell Phone Detected)
      {
        candidate: createdCohortUsers[2],
        track: 'fullstack',
        status: 'flagged',
        isProctored: true,
        theta: -0.45,
        sem: 0.38,
        percentile: 32.6,
        integrityScore: 45,
        integrityStatus: 'RED',
        redAlerts: true,
        dismissed: false,
        flaggedReview: true
      },
      // 5. Solid DevOps Candidate (Aisha) - Clean Proctoring
      {
        candidate: createdCohortUsers[3],
        track: 'devops',
        status: 'completed',
        isProctored: true,
        theta: +1.15,
        sem: 0.30,
        percentile: 87.5,
        integrityScore: 96,
        integrityStatus: 'GREEN',
        redAlerts: false,
        dismissed: false,
        flaggedReview: false
      },
      // 6. Data Science Specialist (Chen) - Minor Yellow Alert (Tab Switch)
      {
        candidate: createdCohortUsers[4],
        track: 'datascience',
        status: 'completed',
        isProctored: true,
        theta: +1.40,
        sem: 0.29,
        percentile: 91.9,
        integrityScore: 88,
        integrityStatus: 'YELLOW',
        redAlerts: false,
        dismissed: false,
        flaggedReview: false
      },
      // 7. Fullstack Mid-level (Carlos) - Clean Proctoring
      {
        candidate: createdCohortUsers[5],
        track: 'fullstack',
        status: 'completed',
        isProctored: true,
        theta: +0.25,
        sem: 0.34,
        percentile: 59.8,
        integrityScore: 95,
        integrityStatus: 'GREEN',
        redAlerts: false,
        dismissed: false,
        flaggedReview: false
      },
      // 8. Backend Senior (David) - Clean Proctoring
      {
        candidate: createdCohortUsers[6],
        track: 'backend',
        status: 'completed',
        isProctored: true,
        theta: +1.28,
        sem: 0.31,
        percentile: 89.9,
        integrityScore: 99,
        integrityStatus: 'GREEN',
        redAlerts: false,
        dismissed: false,
        flaggedReview: false
      },
      // 9. Frontend Lead (Alex) - Review Queue item (borderline heuristic evaluation)
      {
        candidate: createdCohortUsers[7],
        track: 'frontend',
        status: 'completed',
        isProctored: true,
        theta: +0.95,
        sem: 0.33,
        percentile: 82.9,
        integrityScore: 94,
        integrityStatus: 'GREEN',
        redAlerts: false,
        dismissed: false,
        flaggedReview: true
      },
      // 10. Alan Turing 2nd Assessment (DevOps Track) - Practice Sandbox
      {
        candidate: demoCandidate,
        track: 'devops',
        status: 'completed',
        isProctored: false,
        theta: +0.88,
        sem: 0.33,
        percentile: 81.1,
        integrityScore: 100,
        integrityStatus: 'GREEN',
        redAlerts: false,
        dismissed: false,
        flaggedReview: false
      },
      // 11. Backend Architect (Marcus) - Multiple Looking Away Events (Orange Alert)
      {
        candidate: createdCohortUsers[2],
        track: 'backend',
        status: 'completed',
        isProctored: true,
        theta: +0.55,
        sem: 0.35,
        percentile: 70.8,
        integrityScore: 78,
        integrityStatus: 'ORANGE',
        redAlerts: false,
        dismissed: true,
        flaggedReview: false
      },
      // 12. Fullstack Graduate (Aisha) - Clean Practice Track
      {
        candidate: createdCohortUsers[3],
        track: 'fullstack',
        status: 'completed',
        isProctored: false,
        theta: +0.10,
        sem: 0.36,
        percentile: 53.9,
        integrityScore: 100,
        integrityStatus: 'GREEN',
        redAlerts: false,
        dismissed: false,
        flaggedReview: false
      }
    ];

    const createdSessions = [];

    for (let i = 0; i < sessionsData.length; i++) {
      const s = sessionsData[i];
      const sessionStartDate = new Date(Date.now() - 3600000 * 24 * (12 - i));
      const sessionEndDate = new Date(sessionStartDate.getTime() + 1000 * 60 * 35);

      // Build realistic theta trajectory across 5 questions
      const finalTheta = s.theta;
      const trajectory = [
        { theta: 0.0, sem: 1.0, score: 70 },
        { theta: Number((finalTheta * 0.35).toFixed(2)), sem: 0.72, score: finalTheta > 0 ? 80 : 45 },
        { theta: Number((finalTheta * 0.65).toFixed(2)), sem: 0.52, score: finalTheta > 0 ? 85 : 50 },
        { theta: Number((finalTheta * 0.88).toFixed(2)), sem: 0.38, score: finalTheta > 0 ? 90 : 40 },
        { theta: finalTheta, sem: s.sem, score: finalTheta > 0 ? 92 : 35 }
      ];

      const responses = [];
      const proctorEvents = [];
      const auditLog = [];
      const trustDeductions = [];

      if (s.hasTimelineDemoEvents) {
        const t1 = new Date(sessionStartDate.getTime() + 1000 * 60 * 4);
        const t2 = new Date(sessionStartDate.getTime() + 1000 * 60 * 9);
        const t3 = new Date(sessionStartDate.getTime() + 1000 * 60 * 15);
        proctorEvents.push(
          {
            eventType: 'tab_switch',
            severity: 'WARNING',
            timestamp: t1,
            scoreDeduction: 5,
            metadata: { durationSeconds: 4, message: 'Candidate briefly switched window focus while reading prompt.' }
          },
          {
            eventType: 'looking_away',
            severity: 'HIGH',
            timestamp: t2,
            scoreDeduction: 6,
            metadata: { yawDeg: 28, durationMs: 3200, message: 'Sustained off-axis head gaze (>25 deg) for 3.2s.' }
          },
          {
            eventType: 'paste_anomaly',
            severity: 'WARNING',
            timestamp: t3,
            scoreDeduction: 3,
            metadata: { charCount: 42, message: 'Short snippet pasted into code scratchpad.' }
          }
        );
        auditLog.push(
          { eventType: 'tab_switch', severity: 'WARNING', deduction: 5, durationMs: 4000, timestamp: t1 },
          { eventType: 'looking_away', severity: 'HIGH', deduction: 6, durationMs: 3200, timestamp: t2 },
          { eventType: 'paste_anomaly', severity: 'WARNING', deduction: 3, durationMs: 0, timestamp: t3 }
        );
        trustDeductions.push(
          { reason: 'Window blur / tab switch (4s)', points: 5, timestamp: t1 },
          { reason: 'Off-screen gaze excursion (>25°)', points: 6, timestamp: t2 },
          { reason: 'Clipboard snippet paste (42 chars)', points: 3, timestamp: t3 }
        );
      }

      // Add proctoring events if flagged or red
      if (s.redAlerts) {
        proctorEvents.push({
          eventType: 'multiple_faces',
          severity: 'CRITICAL',
          timestamp: new Date(sessionStartDate.getTime() + 1000 * 60 * 8),
          scoreDeduction: 25,
          metadata: { faceCount: 2, message: 'Secondary face identified in camera viewport.' }
        });
        auditLog.push({
          eventType: 'multiple_faces',
          severity: 'CRITICAL',
          deduction: 25,
          timestamp: new Date(sessionStartDate.getTime() + 1000 * 60 * 8),
          metadata: { faceCount: 2 }
        });
      }

      if (s.integrityStatus === 'YELLOW' || s.integrityStatus === 'ORANGE') {
        proctorEvents.push({
          eventType: 'tab_switch',
          severity: 'WARNING',
          timestamp: new Date(sessionStartDate.getTime() + 1000 * 60 * 12),
          scoreDeduction: 10,
          metadata: { durationSeconds: 6, message: 'Browser window blur / focus loss.' }
        });
        auditLog.push({
          eventType: 'tab_switch',
          severity: 'WARNING',
          deduction: 10,
          timestamp: new Date(sessionStartDate.getTime() + 1000 * 60 * 12)
        });
      }

      const recruiterNotes = [];
      if (s.dismissed) {
        recruiterNotes.push({
          note: 'Proctoring review complete: candidate had an in-room monitor reflection. False positive cleared.',
          authorEmail: 'recruiter@adaptiq.ai',
          authorRole: 'recruiter',
          createdAt: new Date(sessionEndDate.getTime() + 1000 * 60 * 15)
        });
      }

      // Generate responses
      for (let qIdx = 0; qIdx < trajectory.length; qIdx++) {
        const step = trajectory[qIdx];
        const question = allQuestions[qIdx % allQuestions.length] || allQuestions[0];
        const qId = question._id || fallbackQId;

        const isFlaggedForHumanReview = s.flaggedReview && qIdx === 2;

        responses.push({
          questionId: qId,
          roundType: question.roundType || (qIdx === 2 ? 'coding' : 'technical'),
          answer: `Demonstration response covering architectural patterns, trade-offs, and scaling bounds for ${question.title || 'engineering topic'}.`,
          score: step.score,
          evaluatedBy: isFlaggedForHumanReview ? 'heuristic' : 'llm',
          thetaAfter: step.theta,
          semAfter: step.sem,
          answeredAt: new Date(sessionStartDate.getTime() + 1000 * 60 * (qIdx * 6 + 4)),
          durationSeconds: 120,
          confidenceScore: isFlaggedForHumanReview ? 0.38 : 0.88,
          reviewStatus: isFlaggedForHumanReview ? 'flagged_review' : 'not_flagged',
          serverValidatedTimer: {
            allowedSeconds: 180,
            actualSeconds: 120,
            timeExpired: false
          }
        });
      }

      const sessionDoc = await AssessmentSession.create({
        candidateId: s.candidate._id,
        track: s.track,
        status: s.status,
        isProctored: s.isProctored,
        isDemo: true,
        targetRole: `${s.track.charAt(0).toUpperCase() + s.track.slice(1)} Engineer`,
        targetCompany: 'Fintech Cloud Technologies',
        abilityTheta: s.theta,
        abilitySem: s.sem,
        percentileScore: s.percentile,
        integrityScore: s.integrityScore,
        integrityStatus: s.integrityStatus,
        integrityMetrics: {
          facePresencePct: s.integrityStatus === 'RED' ? 72 : s.hasTimelineDemoEvents ? 94 : 98,
          focusRetentionPct: s.integrityStatus === 'RED' ? 68 : s.hasTimelineDemoEvents ? 91 : 96,
          tabSwitchCount: s.integrityStatus === 'RED' ? 4 : (s.hasTimelineDemoEvents || s.integrityStatus === 'YELLOW') ? 1 : 0,
          cameraAvailable: true,
          micAvailable: true,
          trustScore: s.integrityScore,
          trustDeductions
        },
        recruiterNotes,
        proctoringEvents: proctorEvents,
        auditLog: auditLog,
        responses: responses,
        totalQuestions: 5,
        startedAt: sessionStartDate,
        completedAt: sessionEndDate
      });

      createdSessions.push(sessionDoc);

      if (s.hasTimelineDemoEvents || s.redAlerts) {
        const firstEventTs = proctorEvents[0]?.timestamp || new Date(sessionStartDate.getTime() + 1000 * 60 * 4);
        const secondEventTs = proctorEvents[1]?.timestamp || new Date(sessionStartDate.getTime() + 1000 * 60 * 9);
        await Evidence.create([
          {
            sessionId: sessionDoc._id,
            candidateId: s.candidate._id,
            alertId: `demo-ev-${i}-1`,
            eventType: proctorEvents[0]?.eventType || 'looking_away',
            severity: s.redAlerts ? 'red' : 'yellow',
            mediaType: 'snapshot',
            storageProvider: 'local',
            mimeType: 'image/svg+xml',
            snapshotBase64: makeDemoSnapshotSvg(
              s.redAlerts ? 'ALERT: MULTIPLE FACES' : 'GAZE EXCURSION (+4m)',
              '00:04:12 • Confidence 91%',
              s.redAlerts ? '#f43f5e' : '#f59e0b'
            ),
            capturedAt: firstEventTs,
            metadata: { source: 'demo', label: 'Webcam capture during event #1' }
          },
          {
            sessionId: sessionDoc._id,
            candidateId: s.candidate._id,
            alertId: `demo-ev-${i}-2`,
            eventType: proctorEvents[1]?.eventType || 'paste_anomaly',
            severity: 'orange',
            mediaType: 'snapshot',
            storageProvider: 'local',
            mimeType: 'image/svg+xml',
            snapshotBase64: makeDemoSnapshotSvg(
              'FOCUS CHECK (+9m)',
              '00:09:05 • Confidence 88%',
              '#fb923c'
            ),
            capturedAt: secondEventTs,
            metadata: { source: 'demo', label: 'Webcam capture during event #2' }
          }
        ]);
      }

      if (s.flaggedReview) {
        await ReviewQueueItem.create({
          sessionId: sessionDoc._id,
          questionId: responses[2]?.questionId || fallbackQId,
          candidateId: s.candidate._id,
          candidateName: s.candidate.name,
          triggerReason: s.redAlerts ? 'INTEGRITY_ANOMALY' : 'LOW_AI_CONFIDENCE',
          severity: s.redAlerts ? 'CRITICAL' : 'HIGH',
          originalScore: responses[2]?.score || 55,
          confidenceScore: s.redAlerts ? 0.38 : 0.62,
          candidateAnswer: responses[2]?.answer || 'Flagged demo candidate response',
          rubricEvidence: ['Requires recruiter inspection of integrity timeline and rubric consensus.'],
          status: 'pending'
        });
      }

      // Create rich ResponseEvaluation records for first 2 responses with 7 SHAP contributions & 3-pass variance
      for (let rIdx = 0; rIdx < Math.min(2, responses.length); rIdx++) {
        const resp = responses[rIdx];
        const demoRubricScores = rIdx === 0 && s.hasTimelineDemoEvents
          ? { correctness: 8.8, depth: 7.8, clarity: 8.6, completeness: 8.0, relevance: 9.0 }
          : {
              correctness: Math.min(10, Math.max(1, Math.round(resp.score / 10))),
              depth: Math.min(10, Math.max(1, Math.round(resp.score / 10 - 0.5))),
              clarity: 8.5,
              completeness: 8.0,
              relevance: 9.0
            };
        const conceptCovRatio = rIdx === 0 && s.hasTimelineDemoEvents ? 0.82 : 0.78;
        const semSimRatio = rIdx === 0 && s.hasTimelineDemoEvents ? 0.86 : 0.80;
        const sevenFeatures = extractScoringFeatures({
          rubricScores: demoRubricScores,
          conceptCoverageRatio: conceptCovRatio,
          semanticSimilarity: semSimRatio
        });
        const shapFull = calculateLinearShapValues({
          features: sevenFeatures,
          weights: DEFAULT_RIDGE_WEIGHTS,
          intercept: DEFAULT_RIDGE_INTERCEPT,
          baseline: DEFAULT_RIDGE_BASELINE
        });
        const answerExcerpt1 = 'Using Cache-Aside with Redis TTL jitter keeps database read latency predictable while preventing thundering-herd stampedes.';
        const answerExcerpt2 = 'Idempotent event consumers and write-behind replication preserve consistency across service boundaries.';
        const demoAnswerText = rIdx === 0 && s.hasTimelineDemoEvents
          ? `${answerExcerpt1} ${answerExcerpt2} However, cross-region quorum leases could still improve partition tolerance.`
          : resp.answer;

        await ResponseEvaluation.create({
          sessionId: sessionDoc._id,
          questionId: resp.questionId,
          candidateAnswer: demoAnswerText,
          score: Math.round(shapFull.predictedScore),
          rawScore: shapFull.predictedScore,
          isDemo: true,
          evaluatedBy: resp.evaluatedBy,
          model: 'gemini-2.5-flash',
          variance: 0.0625,
          semanticSimilarity: semSimRatio,
          features: sevenFeatures,
          rubricScores: demoRubricScores,
          rubricDetails: {
            passesRun: 3,
            variance: 0.0625,
            passes: [
              { pass: 1, correctness: 8.5, depth: 7.5, clarity: 8.5, completeness: 8.0, relevance: 9.0, composite: 82.9 },
              { pass: 2, correctness: 9.0, depth: 8.0, clarity: 8.6, completeness: 8.0, relevance: 9.0, composite: 85.2 },
              { pass: 3, correctness: 8.8, depth: 7.8, clarity: 8.6, completeness: 8.0, relevance: 9.0, composite: 84.3 }
            ],
            correctness: {
              score: demoRubricScores.correctness,
              justification: 'Accurately explains Cache-Aside read/write flow and Redis TTL stampede protection.',
              evidenceQuotes: [answerExcerpt1],
              verifiedQuotes: [answerExcerpt1]
            },
            depth: {
              score: demoRubricScores.depth,
              justification: 'Identifies thundering-herd jitter and idempotent event handling; partition lease details could be deeper.',
              evidenceQuotes: [answerExcerpt2],
              verifiedQuotes: [answerExcerpt2]
            },
            clarity: {
              score: demoRubricScores.clarity,
              justification: 'Concise systems terminology with logical progression.',
              evidenceQuotes: [answerExcerpt1],
              verifiedQuotes: [answerExcerpt1]
            },
            completeness: {
              score: demoRubricScores.completeness,
              justification: 'Covers caching, TTL jitter, and consumer idempotency; omits explicit quorum lease math.',
              evidenceQuotes: [answerExcerpt2],
              verifiedQuotes: [answerExcerpt2]
            },
            relevance: {
              score: demoRubricScores.relevance,
              justification: 'Directly answers distributed caching reliability trade-offs without filler.',
              evidenceQuotes: [answerExcerpt1],
              verifiedQuotes: [answerExcerpt1]
            }
          },
          conceptCoverage: {
            coverageRatio: conceptCovRatio,
            coveredConcepts: ['Cache-Aside Pattern', 'TTL Jitter', 'Idempotent Consumers', 'Write-Behind Replication'],
            missingConcepts: ['Distributed Cache Invalidation', 'Split-Brain Quorum Leases']
          },
          shap: shapFull,
          shapAttributions: shapFull.attributions,
          counterfactuals: [
            {
              concept: 'Distributed Cache Invalidation',
              currentStatus: 'Partial Coverage',
              potentialGain: 8,
              simulatedScore: Math.min(100, Math.round(shapFull.predictedScore + 8)),
              currentScore: Math.round(shapFull.predictedScore),
              recommendation: 'Explicitly describe Cache-Aside probabilistic early expiration and CDC invalidation streams.',
              dimension: 'depth'
            },
            {
              concept: 'Split-Brain Mitigation',
              currentStatus: 'Missing',
              potentialGain: 6,
              simulatedScore: Math.min(100, Math.round(shapFull.predictedScore + 14)),
              currentScore: Math.round(shapFull.predictedScore),
              recommendation: 'Detail quorum read/write consistency leases under network partitions.',
              dimension: 'correctness'
            }
          ],
          feedback: {
            strengths: [
              'Clear and structured explanation of service architecture boundaries.',
              'Solid grasp of Cache-Aside TTL jitter and idempotent consumers.'
            ],
            improvements: [
              'Include explicit fault isolation and CDC invalidation streams.',
              'Detail quorum lease trade-offs under network partitions.'
            ],
            summary: 'Strong technical foundations with concise architectural vocabulary.'
          }
        });
      }
    }

    logger.info(`✅ Seeded ${createdSessions.length} complete sessions across 5 tracks with realistic theta trajectories.`);

    // 6. Seed Learning Roadmap for demoCandidate
    logger.info('Seeding candidate personalized learning roadmap...');
    const demoRoadmap = await Roadmap.create({
      candidateId: demoCandidate._id,
      targetRole: 'Senior Fullstack Engineer',
      matchPercentage: 74,
      isDemo: true,
      skillGaps: [
        {
          skillName: 'Distributed Caching (Redis)',
          currentMastery: 0.35,
          requiredLevel: 0.75,
          gap: 0.40,
          priority: 'Critical'
        },
        {
          skillName: 'Kubernetes Container Orchestration',
          currentMastery: 0.45,
          requiredLevel: 0.70,
          gap: 0.25,
          priority: 'Critical'
        },
        {
          skillName: 'Database Indexing & Query Plans',
          currentMastery: 0.55,
          requiredLevel: 0.75,
          gap: 0.20,
          priority: 'Medium'
        }
      ],
      milestones: [
        {
          title: 'Milestone 1: High-Performance Distributed Caching',
          description: 'Master Redis caching strategies, TTL jitter, cache stampede prevention, and CDC invalidation pipelines.',
          durationWeeks: 2,
          skillsTargeted: ['Distributed Caching (Redis)'],
          resources: [
            {
              title: 'Redis Patterns and Anti-Patterns in High Scale Apps',
              type: 'article',
              url: 'https://redis.io/docs/manual/patterns/',
              difficulty: 'Intermediate'
            },
            {
              title: 'Building Cache-Aside with Asynchronous Invalidation in Node.js',
              type: 'project',
              url: 'https://github.com/adaptiq/redis-cache-aside-demo',
              difficulty: 'Advanced'
            }
          ]
        },
        {
          title: 'Milestone 2: Kubernetes Deployment & Reliability',
          description: 'Learn Helm charts, readiness/liveness probes, rolling updates, and cluster autoscaling.',
          durationWeeks: 3,
          skillsTargeted: ['Kubernetes Container Orchestration'],
          resources: [
            {
              title: 'Production Kubernetes Cluster Architecture Guide',
              type: 'doc',
              url: 'https://kubernetes.io/docs/concepts/architecture/',
              difficulty: 'Advanced'
            }
          ]
        }
      ]
    });

    logger.info(`✅ Seeded personalized learning roadmap for ${demoCandidate.name} (74% match, 3 priority gaps)`);

    // 7. Seed Admin Approval Queue with 3 Pending AI Questions
    logger.info('Seeding admin AI question approval queue...');
    const pendingQuestions = [
      {
        title: 'Distributed Saga Pattern & Compensating Transactions',
        prompt: 'Design a distributed transaction workflow for a financial trading microservice. Contrast Choreography vs Orchestration and explain rollbacks under partial network failures.',
        difficultyLevel: 'hard',
        track: 'backend',
        roundType: 'system_design',
        topic: 'Distributed Systems',
        status: 'pending',
        isDemo: true,
        idealAnswer: 'Implement an orchestrator state machine with idempotent event compensation logs and dead-letter queues.',
        testCases: []
      },
      {
        title: 'React Concurrent Rendering & Fiber Reconciliation',
        prompt: 'Explain how React Fiber schedules high-priority user interactions over background re-renders. What are the performance implications of useTransition vs useDeferredValue?',
        difficultyLevel: 'medium',
        track: 'frontend',
        roundType: 'technical',
        topic: 'React Architecture',
        status: 'pending',
        isDemo: true,
        idealAnswer: 'Fiber uses cooperative yielding via MessageChannel to maintain 60 FPS while deferring non-urgent subtrees.',
        testCases: []
      },
      {
        title: 'Zero-Downtime Database Migration & Expanding Blueprints',
        prompt: 'Explain the Expand-Contract pattern for safely migrating a high-throughput table with 100M+ rows without table locks or downtime.',
        difficultyLevel: 'hard',
        track: 'fullstack',
        roundType: 'system_design',
        topic: 'Databases & Infrastructure',
        status: 'pending',
        isDemo: true,
        idealAnswer: 'Add new column nullable, backfill asynchronously with batch triggers, transition writes to dual-mode, switch reads, and remove old column.',
        testCases: []
      }
    ];

    for (const pq of pendingQuestions) {
      await Question.create(pq);
    }

    // 8. Seed one deterministic Mantel-Haenszel Category C Biased Item for Fairness DIF Audit
    await Question.create({
      title: 'Idiomatic Colloquial Monologue',
      prompt: 'Analyze the colloquial regional workplace idiom and rewrite it for enterprise stakeholder alignment.',
      difficultyLevel: 'hard',
      track: 'fullstack',
      roundType: 'technical',
      topic: 'Communication & Culture Fit',
      status: 'review',
      isDemo: true,
      idealAnswer: 'Focus strictly on measurable API SLAs and neutral engineering terminology free of cultural idioms.',
      difStats: {
        deltaMH: -2.42,
        alphaMH: 0.35,
        category: 'C',
        chiSquare: 14.8,
        pValue: 0.00012,
        flaggedForBias: true,
        lastAuditedAt: new Date()
      },
      testCases: []
    });

    logger.info('✅ Seeded 3 pending AI questions and 1 Mantel-Haenszel biased DIF item');

    // Invalidate caches
    poolCache.invalidateAll();
    poolCache.invalidateSkillTaxonomy();
    poolCache.invalidateSkillGraph();
    pdfCache.clear?.();

    logger.info('🎉 AdaptIQ Demo Data Seed Completed Successfully!');
    return {
      success: true,
      demoSessionId: createdSessions[0]?._id ? String(createdSessions[0]._id) : null,
      flaggedSessionId: createdSessions[3]?._id ? String(createdSessions[3]._id) : null,
      sessionsCount: createdSessions.length,
      usersCount: 3 + createdCohortUsers.length,
      roadmapId: demoRoadmap._id
    };
  } catch (err) {
    logger.error(`❌ Demo seed error: ${err.message}`);
    throw err;
  }
}

// Allow direct CLI execution: node src/seed/demoData.js
if (process.argv[1] && process.argv[1].endsWith('demoData.js')) {
  seedDemoData()
    .then(() => {
      logger.info('Demo seed finished. Exiting.');
      process.exit(0);
    })
    .catch((err) => {
      logger.error('Demo seed script failed:', err);
      process.exit(1);
    });
}
