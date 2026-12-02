import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import { env } from './config/env.js';
import { requestLogger } from './middleware/requestLogger.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import sessionRoutes from './routes/sessionRoutes.js';
import skillGapRoutes from './routes/skillGapRoutes.js';
import fairnessRoutes from './routes/fairnessRoutes.js';
import proctorRoutes from './routes/proctorRoutes.js';
import mongoose from 'mongoose';
import { checkJudge0Health } from './services/judge0/judge0Service.js';
import { checkAIHealth } from './services/llm/index.js';
import { Question, Skill, User, AssessmentSession } from './models/index.js';
import { getCachedSkillTaxonomy } from './services/skillGraph.js';
import { createMetricsHandler } from './services/metrics.js';
import { scoringQueue } from './services/scoring/scoringQueue.js';
import { seedDemoData } from './seed/demoData.js';

export const createApp = () => {
  const app = express();

  // ETag generation for cache validation and conditional requests (HTTP 304)
  app.set('etag', 'strong');

  // Security HTTP headers + SPA-tuned Content Security Policy
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'wasm-unsafe-eval'", 'blob:'],
          workerSrc: ["'self'", 'blob:'],
          connectSrc: [
            "'self'",
            env.CLIENT_URL,
            'http://localhost:5173',
            'http://127.0.0.1:5173',
            'ws:',
            'wss:'
          ],
          imgSrc: ["'self'", 'data:', 'blob:'],
          styleSrc: ["'self'", "'unsafe-inline'"],
          fontSrc: ["'self'", 'data:'],
          mediaSrc: ["'self'", 'blob:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"]
        }
      },
      crossOriginEmbedderPolicy: false
    })
  );

  // Enable CORS
  app.use(
    cors({
      origin: [env.CLIENT_URL, 'http://localhost:5173', 'http://127.0.0.1:5173'],
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
    })
  );

  // Gzip response compression for all responses >= 1 KB (threshold: 1024 bytes)
  app.use(compression({ threshold: 1024 }));

  // Selective Body Parsers: 256 KB global default; raised to 10 MB for routes
  // that genuinely require larger payloads (audio upload, proctor snapshots, report generation)
  const defaultJsonParser = express.json({ limit: '256kb' });
  const largeJsonParser = express.json({ limit: '10mb' });
  const defaultUrlencodedParser = express.urlencoded({ extended: true, limit: '256kb' });
  const largeUrlencodedParser = express.urlencoded({ extended: true, limit: '10mb' });

  const isLargePayloadPath = (req) => {
    const url = req.originalUrl || req.url || req.path || '';
    return (
      url.includes('/voice-answer') ||
      url.includes('/answer-audio') ||
      url.includes('/evidence') ||
      url.includes('/export-pdf') ||
      url.includes('/resume-parse') ||
      url.includes('/enrol')
    );
  };

  app.use((req, res, next) => {
    if (isLargePayloadPath(req)) {
      return largeJsonParser(req, res, next);
    }
    return defaultJsonParser(req, res, next);
  });

  app.use((req, res, next) => {
    if (isLargePayloadPath(req)) {
      return largeUrlencodedParser(req, res, next);
    }
    return defaultUrlencodedParser(req, res, next);
  });

  // HTTP Request Logging & Request ID correlation
  app.use(requestLogger);

  // Prometheus /metrics endpoint (request duration, LLM latency, queue depth, Mongo ping)
  app.get(
    '/metrics',
    createMetricsHandler(() => ({
      pending: scoringQueue?.queue?.length || 0,
      active: scoringQueue?.activeCount || 0
    }))
  );

  // Apply rate limiter to /api routes
  app.use('/api', apiLimiter);

  // Healthcheck endpoint with Mongo state and uptime
  app.get('/api/health', (req, res) => {
    const mongoStateMap = {
      0: 'disconnected',
      1: 'connected',
      2: 'connecting',
      3: 'disconnecting'
    };
    const readyState = mongoose.connection ? mongoose.connection.readyState : 0;
    const mongoState = mongoStateMap[readyState] || 'unknown';

    res.status(200).json({
      success: true,
      status: 'healthy',
      uptime: process.uptime(),
      mongo: {
        state: mongoState,
        readyState,
        connected: readyState === 1
      },
      timestamp: new Date().toISOString(),
      service: 'AdaptIQ Backend & ML Engine'
    });
  });

  // Judge0 Sandbox Health Probe endpoint
  app.get('/api/health/judge0', async (req, res) => {
    try {
      const health = await checkJudge0Health();
      res.status(200).json({
        success: true,
        data: health
      });
    } catch (error) {
      res.status(503).json({
        success: false,
        code: 'EXECUTION_UNAVAILABLE',
        message: 'Code execution is unavailable right now.',
        data: error.data || {
          status: 'DOWN',
          error: error.message
        }
      });
    }
  });

  // AI & LLM Subsystem Health Probe endpoint
  app.get('/api/health/ai', async (req, res) => {
    try {
      const health = await checkAIHealth();
      const statusCode = health.status === 'UP' || health.status === 'DEGRADED' ? 200 : 503;
      res.status(statusCode).json({
        success: health.status === 'UP' || health.status === 'DEGRADED',
        data: health
      });
    } catch (error) {
      res.status(503).json({
        success: false,
        code: 'AI_UNAVAILABLE',
        message: 'AI service is unavailable right now.',
        data: {
          status: 'DOWN',
          error: error.message
        }
      });
    }
  });

  // Public Platform Statistics Endpoint (used by landing page and status indicators)
  const getPublicStats = async (req, res) => {
    try {
      if (typeof res.set === 'function') {
        res.set('Cache-Control', 'public, max-age=300');
      } else if (typeof res.setHeader === 'function') {
        res.setHeader('Cache-Control', 'public, max-age=300');
      }
      let questionsCount = 0;
      let skillsCount = 0;
      try {
        if (mongoose.connection && mongoose.connection.readyState === 1) {
          questionsCount = await Question.countDocuments();
          skillsCount = await Skill.countDocuments();
        }
      } catch {
        // Fallback if database query fails
      }

      if (!questionsCount) questionsCount = 160;
      if (!skillsCount) skillsCount = 84;

      const tracks = [
        'Full-Stack Engineering',
        'Frontend Mastery',
        'Backend & Systems',
        'Algorithms & Data Structures',
        'DevOps & Cloud Architecture',
        'Data Science & ML',
        'STAR Behavioral & Architecture'
      ];

      res.status(200).json({
        success: true,
        data: {
          questionsCount,
          skillsCount,
          tracksCount: tracks.length,
          roundsCount: 5,
          tracks,
          stages: [
            'Resume & Role Matching',
            'Adaptive 3PL IRT Assessment',
            'Sandboxed Code Execution',
            'STAR Behavioral Analysis',
            'Explainable Feedback & DAG Roadmap'
          ],
          timestamp: new Date().toISOString()
        }
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve public statistics',
        error: error.message
      });
    }
  };

  app.get('/api/public/stats', getPublicStats);
  app.get('/api/stats/public', getPublicStats);

  // Read-only Public Tracks Endpoint with Cache-Control
  const getPublicTracks = (req, res) => {
    if (typeof res.set === 'function') {
      res.set('Cache-Control', 'public, max-age=300');
    } else if (typeof res.setHeader === 'function') {
      res.setHeader('Cache-Control', 'public, max-age=300');
    }
    const tracks = [
      { id: 'fullstack', name: 'Full-Stack Engineering', description: 'React, Node.js, Express, MongoDB, System Design' },
      { id: 'frontend', name: 'Frontend Mastery', description: 'React 18, React Hooks, TypeScript, DOM Performance, CSS/Tailwind' },
      { id: 'backend', name: 'Backend & Systems', description: 'Node.js runtime, SQL/NoSQL indexing, Redis caching, Microservices' },
      { id: 'algorithms', name: 'Algorithms & Data Structures', description: 'Binary search, Graph traversal, DP, Hash maps, Big-O' },
      { id: 'devops', name: 'DevOps & Cloud Architecture', description: 'Docker multi-stage, Kubernetes, CI/CD pipelines, Observability' },
      { id: 'datascience', name: 'Data Science & ML', description: 'Pandas, NumPy, Scikit-learn, Feature engineering, Model evaluation' },
      { id: 'behavioral', name: 'STAR Behavioral & Architecture', description: 'Situation-Task-Action-Result leadership, Conflict resolution, Tradeoffs' }
    ];
    res.status(200).json({
      success: true,
      data: {
        count: tracks.length,
        tracks
      }
    });
  };
  app.get('/api/public/tracks', getPublicTracks);
  app.get('/api/tracks', getPublicTracks);

  // Read-only Public Skill Taxonomy Endpoint with Cache-Control
  const getPublicTaxonomy = async (req, res, next) => {
    try {
      if (typeof res.set === 'function') {
        res.set('Cache-Control', 'public, max-age=300');
      } else if (typeof res.setHeader === 'function') {
        res.setHeader('Cache-Control', 'public, max-age=300');
      }
      const taxonomy = await getCachedSkillTaxonomy();
      res.status(200).json({
        success: true,
        data: {
          count: taxonomy.length,
          skills: taxonomy
        }
      });
    } catch (err) {
      next(err);
    }
  };
  app.get('/api/public/taxonomy', getPublicTaxonomy);
  app.get('/api/skills/taxonomy', getPublicTaxonomy);

  // Public Demo Mode discovery & 1-click reset
  app.get('/api/public/demo/status', async (req, res, next) => {
    try {
      const enabled = process.env.DEMO_MODE !== 'false';
      let demoSessionId = null;
      let flaggedSessionId = null;
      let counts = { users: 0, sessions: 0, questions: 0 };

      if (mongoose.connection.readyState === 1) {
        const demoCandidate = await User.findOne({ email: 'candidate@adaptiq.ai' })
          .select('_id name email role')
          .lean();

        const [primarySession, flaggedSession, usersCount, sessionsCount, questionsCount] =
          await Promise.all([
            demoCandidate
              ? AssessmentSession.findOne({
                  candidateId: demoCandidate._id,
                  status: 'completed',
                  isDemo: true
                })
                  .sort({ createdAt: 1 })
                  .select('_id track')
                  .lean()
              : null,
            AssessmentSession.findOne({
              reviewStatus: 'flagged',
              isDemo: true
            })
              .sort({ createdAt: -1 })
              .select('_id')
              .lean(),
            User.countDocuments({ isDemo: true }),
            AssessmentSession.countDocuments({ isDemo: true }),
            Question.countDocuments({ status: { $in: ['active', 'review'] } })
          ]);

        demoSessionId = primarySession?._id ? String(primarySession._id) : null;
        flaggedSessionId = flaggedSession?._id ? String(flaggedSession._id) : null;
        counts = { users: usersCount, sessions: sessionsCount, questions: questionsCount };
      }

      res.status(200).json({
        success: true,
        data: {
          enabled,
          demoSessionId,
          flaggedSessionId,
          biasedQuestionTitle: 'Idiomatic Colloquial Monologue',
          rootCauseSkillSlug: 'networking-dns-tcp-http',
          targetSkillSlug: 'kubernetes-ingress-helm',
          accounts: [
            { role: 'candidate', name: 'Alan Turing (Candidate)', email: 'candidate@adaptiq.ai' },
            { role: 'recruiter', name: 'Grace Hopper (Recruiter)', email: 'recruiter@adaptiq.ai' },
            { role: 'admin', name: 'Ada Lovelace (Admin)', email: 'admin@adaptiq.ai' }
          ],
          counts
        }
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/public/demo/reset', async (req, res, next) => {
    try {
      if (process.env.DEMO_MODE === 'false') {
        return res.status(403).json({
          success: false,
          message: 'Demo mode reset is disabled in this environment.'
        });
      }
      if (mongoose.connection.readyState !== 1) {
        return res.status(503).json({
          success: false,
          message: 'Database is not connected yet.'
        });
      }
      const result = await seedDemoData();
      res.status(200).json({
        success: true,
        message: 'Demo environment reset to crisp baseline state.',
        data: result
      });
    } catch (err) {
      next(err);
    }
  });

  // Root route handler: seamless redirection for browser navigation to frontend app
  app.get('/', (req, res) => {
    const clientUrl = env.CLIENT_URL || 'http://localhost:5173';
    if (req.accepts('html')) {
      return res.redirect(clientUrl);
    }
    res.status(200).json({
      success: true,
      service: 'AdaptIQ AI Interview & Proctoring Platform API',
      status: 'operational',
      clientUrl,
      apiHealth: '/api/health'
    });
  });

  // API Route Mounts
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/sessions', sessionRoutes);
  app.use('/api/skills', skillGapRoutes);
  app.use('/api/fairness', fairnessRoutes);
  app.use('/api/proctor', proctorRoutes);

  // Optionally serve built SPA bundle directly (e.g. unified Docker deployment)
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDistDir = path.resolve(__dirname, '../../client/dist');
  const shouldServeClient =
    (process.env.SERVE_CLIENT_DIST === 'true' || env.NODE_ENV === 'production') &&
    fs.existsSync(path.join(clientDistDir, 'index.html'));

  if (shouldServeClient) {
    app.use(express.static(clientDistDir, { maxAge: '1h', index: false }));
  }

  // For any non-API route accessed via browser, serve SPA bundle or redirect to client URL
  app.get('*', (req, res, next) => {
    if (!req.path.startsWith('/api') && !req.path.startsWith('/metrics') && req.accepts('html')) {
      if (shouldServeClient) {
        return res.sendFile(path.join(clientDistDir, 'index.html'));
      }
      const clientUrl = env.CLIENT_URL || 'http://localhost:5173';
      return res.redirect(`${clientUrl}${req.originalUrl}`);
    }
    next();
  });

  // 404 Handler
  app.use(notFoundHandler);

  // Centralized Error Handler
  app.use(errorHandler);

  return app;
};

export default createApp;
