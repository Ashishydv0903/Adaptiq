import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../../app.js';
import { User } from '../../models/index.js';
import { env } from '../../config/env.js';
import { connectMongoMemory, disconnectMongoMemory } from '../setupMongoMemory.js';

describe('Demo Mode Endpoints, Explainable Report, Skill Root Cause & Mantel-Haenszel DIF', () => {
  jest.setTimeout(60000);
  const app = createApp();
  let demoSessionId;
  let candidateToken;
  let adminToken;

  beforeAll(async () => {
    await connectMongoMemory();
  });

  afterAll(async () => {
    await disconnectMongoMemory();
  });

  test('POST /api/public/demo/reset seeds 3 role users, completed SHAP report, root cause gaps & DIF item', async () => {
    const res = await request(app).post('/api/public/demo/reset');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.demoSessionId).toBeTruthy();
    expect(res.body.data.flaggedSessionId).toBeTruthy();
    expect(res.body.data.sessionsCount).toBeGreaterThanOrEqual(12);

    demoSessionId = res.body.data.demoSessionId;

    const [candidate, admin] = await Promise.all([
      User.findOne({ email: 'candidate@adaptiq.ai' }).lean(),
      User.findOne({ email: 'admin@adaptiq.ai' }).lean()
    ]);
    expect(candidate).toBeTruthy();
    expect(admin).toBeTruthy();

    candidateToken = jwt.sign(
      { id: String(candidate._id), email: candidate.email, role: candidate.role },
      env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    adminToken = jwt.sign(
      { id: String(admin._id), email: admin.email, role: admin.role },
      env.JWT_SECRET,
      { expiresIn: '1h' }
    );
  });

  test('GET /api/public/demo/status returns prefilled session IDs and accounts', async () => {
    const res = await request(app).get('/api/public/demo/status');
    expect(res.status).toBe(200);
    expect(res.body.data.enabled).toBe(true);
    expect(res.body.data.demoSessionId).toBe(demoSessionId);
    expect(res.body.data.biasedQuestionTitle).toBe('Idiomatic Colloquial Monologue');
    expect(res.body.data.rootCauseSkillSlug).toBe('networking-dns-tcp-http');
    expect(res.body.data.accounts.map((a) => a.role)).toEqual(['candidate', 'recruiter', 'admin']);
  });

  test('GET /api/sessions/:id/comprehensive-feedback returns scoreExplanation and integrityTimeline', async () => {
    const res = await request(app)
      .get(`/api/sessions/${demoSessionId}/comprehensive-feedback`)
      .set('Authorization', `Bearer ${candidateToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.scoreExplanation).toBeTruthy();
    expect(Object.keys(data.scoreExplanation.rubricDimensions)).toEqual(
      expect.arrayContaining(['correctness', 'depth', 'clarity', 'completeness', 'relevance'])
    );
    expect(data.scoreExplanation.llmConsensus.passes).toHaveLength(3);
    expect(typeof data.scoreExplanation.llmConsensus.variance).toBe('number');
    expect(data.scoreExplanation.evidenceQuotes.length).toBeGreaterThanOrEqual(2);
    expect(data.scoreExplanation.shap.contributions).toHaveLength(7);

    expect(data.integrityTimeline).toBeTruthy();
    expect(data.integrityTimeline.startingScore).toBe(100);
    expect(data.integrityTimeline.thresholdScore).toBe(75);
    expect(data.integrityTimeline.decayedCurve.length).toBeGreaterThanOrEqual(2);
    expect(data.integrityTimeline.events.length).toBeGreaterThanOrEqual(2);
    expect(data.integrityTimeline.evidenceSnapshots.length).toBeGreaterThanOrEqual(1);
    expect(data.integrityTimeline.evidenceSnapshots[0].snapshotDataUrl).toMatch(/^data:image\/svg\+xml;base64,/);
  });

  test('GET /api/skills/graph returns highlighted root cause node and path', async () => {
    const res = await request(app)
      .get('/api/skills/graph')
      .set('Authorization', `Bearer ${candidateToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.highlightedRootCause).toBeTruthy();
    expect(res.body.data.highlightedRootCause.rootCauseSlug).toBe('networking-dns-tcp-http');
    const rootNode = res.body.data.nodes.find((n) => n.data?.slug === 'networking-dns-tcp-http');
    expect(rootNode?.data?.isRootCause).toBe(true);
  });

  test('GET /api/fairness/questions-dif flags Idiomatic Colloquial Monologue as Mantel-Haenszel Category C', async () => {
    const res = await request(app)
      .get('/api/fairness/questions-dif')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const items = res.body.data.questions || [];
    const flagged = items.find((item) => item.title === 'Idiomatic Colloquial Monologue');
    expect(flagged).toBeTruthy();
    expect(flagged.category).toBe('C');
    expect(flagged.isBiased).toBe(true);
  });
});
