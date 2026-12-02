import { jest } from '@jest/globals';
import { PassThrough } from 'stream';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../../app.js';
import { User, AssessmentSession } from '../../models/index.js';
import { hashRefreshToken } from '../../models/User.js';
import { env } from '../../config/env.js';
import { createPinoLogger } from '../../config/logger.js';
import {
  metricsRegistry,
  recordLlmLatency,
  updateScoringQueueMetrics
} from '../../services/metrics.js';

describe('Security, Observability & Validation Hardening', () => {
  const app = createApp();
  const mockCandidateId = '64b0f0000000000000000099';
  const mockRecruiterId = '64b0f0000000000000000088';

  const makeToken = (id, role = 'candidate') =>
    jwt.sign({ id, email: `${role}@adaptiq.ai`, role }, env.JWT_SECRET, { expiresIn: '1h' });

  afterEach(() => {
    delete process.env.FORCE_RATE_LIMIT;
    jest.restoreAllMocks();
  });

  describe('Pino JSON Logging & Request Correlation', () => {
    test('createPinoLogger emits structured JSON with ISO time, service metadata and redacted secrets', () => {
      const lines = [];
      const stream = new PassThrough();
      stream.on('data', (chunk) => {
        lines.push(chunk.toString('utf8'));
      });

      const testLogger = createPinoLogger({ level: 'info', destination: stream });
      const reqChild = testLogger.child({ requestId: 'req-trace-123' });
      reqChild.info(
        {
          password: 'super-secret-password',
          refreshToken: 'rt-secret-value',
          token: 'jwt-secret-value',
          req: { headers: { authorization: 'Bearer abc.def.ghi' } }
        },
        'http_request'
      );

      const raw = lines.join('').trim();
      const parsed = JSON.parse(raw);

      expect(parsed.requestId).toBe('req-trace-123');
      expect(parsed.service).toBe('adaptiq-server');
      expect(parsed.msg).toBe('http_request');
      expect(typeof parsed.time).toBe('string');
      expect(parsed.password).toBe('[REDACTED]');
      expect(parsed.refreshToken).toBe('[REDACTED]');
      expect(parsed.token).toBe('[REDACTED]');
      expect(parsed.req.headers.authorization).toBe('[REDACTED]');
    });

    test('propagates incoming X-Request-Id or generates UUID v4 when absent', async () => {
      const customRes = await request(app)
        .get('/api/health')
        .set('X-Request-Id', 'custom-corr-id-001');
      expect(customRes.headers['x-request-id']).toBe('custom-corr-id-001');

      const autoRes = await request(app).get('/api/health');
      expect(autoRes.headers['x-request-id']).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
    });
  });

  describe('Prometheus /metrics & SPA CSP Headers', () => {
    test('GET /metrics exposes request duration, LLM latency, queue length, and Mongo ping metrics', async () => {
      recordLlmLatency({ model: 'gemini-2.5-flash', status: 'ok', durationSeconds: 0.42 });
      updateScoringQueueMetrics({ pending: 3, active: 2 });

      // Trigger an HTTP request so http_request_duration histogram has observations
      await request(app).get('/api/health');

      const res = await request(app).get('/metrics');
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('text/plain');
      expect(res.text).toContain('adaptiq_http_request_duration_seconds');
      expect(res.text).toContain('adaptiq_llm_latency_seconds');
      expect(res.text).toContain('adaptiq_scoring_queue_length');
      expect(res.text).toContain('adaptiq_mongo_ping_duration_seconds');
      expect(res.text).toContain('adaptiq_mongo_connected');
      expect(await metricsRegistry.metrics()).toContain('adaptiq_llm_latency_seconds');
    });

    test('sets SPA-tuned Content-Security-Policy header via Helmet', async () => {
      const res = await request(app).get('/api/health');
      const csp = res.headers['content-security-policy'];
      expect(csp).toBeDefined();
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain('worker-src');
      expect(csp).toContain('blob:');
      expect(csp).toContain("'wasm-unsafe-eval'");
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    });
  });

  describe('Refresh Token Hashing, Rotation & Theft Detection', () => {
    test('hashRefreshToken produces deterministic SHA-256 hex digest distinct from raw token', () => {
      const token = 'sample.refresh.jwt';
      const digest = hashRefreshToken(token);
      expect(digest).toMatch(/^[a-f0-9]{64}$/);
      expect(digest).not.toBe(token);
      expect(hashRefreshToken(token)).toBe(digest);
    });

    test('POST /api/auth/refresh rotates token by hash and detects replay theft', async () => {
      const userId = '64b0f0000000000000000077';
      const userDoc = new User({
        _id: userId,
        name: 'Rotation User',
        email: 'rotate@adaptiq.ai',
        role: 'candidate'
      });

      const initialRefresh = userDoc.generateRefreshToken('fam-1');
      const initialHash = hashRefreshToken(initialRefresh);
      userDoc.refreshTokens = [
        {
          _id: 'rt-entry-1',
          tokenHash: initialHash,
          familyId: 'fam-1',
          expiresAt: new Date(Date.now() + 3600_000)
        }
      ];
      userDoc.revokedRefreshTokenHashes = [];
      userDoc.save = jest.fn().mockResolvedValue(userDoc);

      jest.spyOn(User, 'findById').mockResolvedValue(userDoc);
      const updateSpy = jest
        .spyOn(User, 'findByIdAndUpdate')
        .mockImplementation(async (_id, update) => {
          if (update.$set?.refreshTokens) {
            userDoc.refreshTokens = update.$set.refreshTokens;
          }
          if (update.$pull?.refreshTokens) {
            userDoc.refreshTokens = userDoc.refreshTokens.filter(
              (t) => t._id !== update.$pull.refreshTokens._id
            );
          }
          if (update.$push?.revokedRefreshTokenHashes?.$each) {
            userDoc.revokedRefreshTokenHashes.push(...update.$push.revokedRefreshTokenHashes.$each);
          }
          if (update.$push?.refreshTokens) {
            userDoc.refreshTokens.push(update.$push.refreshTokens);
          }
          return userDoc;
        });

      const res = await request(app)
        .post('/api/auth/refresh')
        .send({ refreshToken: initialRefresh });

      expect(res.statusCode).toBe(200);
      expect(res.body.data.refreshToken).toBeDefined();
      expect(res.body.data.refreshToken).not.toBe(initialRefresh);
      expect(userDoc.revokedRefreshTokenHashes.some((r) => r.tokenHash === initialHash)).toBe(true);
      expect(userDoc.refreshTokens.some((t) => t.tokenHash === hashRefreshToken(res.body.data.refreshToken))).toBe(true);

      // Replaying the already-rotated initialRefresh must trigger reuse detection and revoke all sessions
      const replayRes = await request(app)
        .post('/api/auth/refresh')
        .send({ refreshToken: initialRefresh });

      expect(replayRes.statusCode).toBe(401);
      expect(replayRes.body.message).toMatch(/reuse detected/i);
      expect(updateSpy).toHaveBeenCalledWith(userDoc._id, { $set: { refreshTokens: [] } });
      expect(userDoc.refreshTokens).toHaveLength(0);
    });
  });

  describe('Zod Validation & Answer Rate Limiting', () => {
    beforeEach(() => {
      jest.spyOn(User, 'findById').mockImplementation((id) => ({
        select: jest.fn().mockResolvedValue({
          _id: id,
          id,
          email: id === mockRecruiterId ? 'recruiter@adaptiq.ai' : 'candidate@adaptiq.ai',
          role: id === mockRecruiterId ? 'recruiter' : 'candidate'
        })
      }));
    });

    test('rejects invalid payloads via Zod schemas across session, proctor, user, and skillGap routes', async () => {
      const candidateToken = makeToken(mockCandidateId, 'candidate');
      const recruiterToken = makeToken(mockRecruiterId, 'recruiter');
      const mockSessionId = '64b0f0000000000000000011';

      jest.spyOn(AssessmentSession, 'findById').mockResolvedValue({
        _id: mockSessionId,
        candidateId: mockCandidateId,
        userId: mockCandidateId,
        status: 'in_progress'
      });

      const badAudit = await request(app)
        .post(`/api/sessions/${mockSessionId}/audit-event`)
        .set('Authorization', `Bearer ${candidateToken}`)
        .send({});
      expect(badAudit.statusCode).toBe(400);

      const badCheckText = await request(app)
        .post('/api/proctor/check-text')
        .set('Authorization', `Bearer ${candidateToken}`)
        .send({ text: '' });
      expect(badCheckText.statusCode).toBe(400);

      const badInvite = await request(app)
        .post('/api/users/recruiter/invite')
        .set('Authorization', `Bearer ${recruiterToken}`)
        .send({ email: 'not-an-email', name: '' });
      expect(badInvite.statusCode).toBe(400);

      const badJdScore = await request(app)
        .post('/api/skills/score-resume-jd')
        .set('Authorization', `Bearer ${candidateToken}`)
        .send({ jdText: 'short' });
      expect(badJdScore.statusCode).toBe(400);
    });

    test('answerLimiter returns HTTP 429 when candidate exceeds per-minute threshold', async () => {
      process.env.FORCE_RATE_LIMIT = 'true';
      const rateLimitUserId = '64b0f0000000000000000055';
      const candidateToken = makeToken(rateLimitUserId, 'candidate');
      const mockSessionId = '64b0f0000000000000000022';

      jest.spyOn(AssessmentSession, 'findById').mockResolvedValue({
        _id: mockSessionId,
        candidateId: rateLimitUserId,
        userId: rateLimitUserId,
        status: 'in_progress'
      });

      let lastStatus = 400;
      for (let i = 0; i < 32; i++) {
        // Send invalid answer body (fails Zod quickly after answerLimiter increments)
        const res = await request(app)
          .post(`/api/sessions/${mockSessionId}/answer`)
          .set('Authorization', `Bearer ${candidateToken}`)
          .send({});
        lastStatus = res.statusCode;
        if (lastStatus === 429) {
          expect(res.body.message).toMatch(/rate limit/i);
          break;
        }
      }

      expect(lastStatus).toBe(429);
    });
  });
});
