import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  saveProctorConsent,
  getProctorConsent,
  enrolFaceBiometrics,
  getProctorSessionStatus,
  checkTextAIRisk,
  uploadEvidence,
  streamEvidence,
  getActiveProctorSessions,
  executeRecruiterSessionAction,
  getSessionAuditTrail,
  triggerEvidenceRetentionCleanup,
  getSessionReviewTimeline,
  postSessionReviewAction,
  getFalsePositiveTuningReport
} from '../controllers/proctorController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { sessionParamOwnership, requireSessionOwnership, requireEvidenceOwnership } from '../middleware/ownership.js';

const router = express.Router();

const consentSchema = z.object({
  consentVersion: z.string().max(50).optional(),
  accepted: z.boolean().optional().default(true)
});

const enrolSchema = z.object({
  sessionId: z.string().max(128).optional(),
  descriptor: z.array(z.number()).max(1024).optional(),
  snapshotBase64: z.string().max(5_000_000).optional()
}).passthrough();

const checkTextSchema = z.object({
  text: z.string().min(1, 'text is required').max(50000),
  questionContext: z.string().max(10000).optional().default('')
});

const recruiterActionSchema = z.object({
  action: z.string().min(1, 'action is required').max(100)
}).passthrough();

const reviewActionSchema = z.object({
  action: z.string().min(1, 'action is required').max(100),
  eventId: z.string().max(128).optional(),
  alertId: z.string().max(128).optional(),
  notes: z.string().max(2000).optional().default('')
});

// Memory upload for 10-second rolling MediaRecorder video buffer or snapshot
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024 // 25 MB max buffer
  }
});

// Require authentication for all proctoring routes
router.use(authenticate);

// Enforce session ownership on any route containing :sessionId
router.param('sessionId', sessionParamOwnership);

// Consent endpoints
router.post('/consent', validate(consentSchema), saveProctorConsent);
router.get('/consent', getProctorConsent);

// Biometric enrolment endpoints
router.post('/enrol', validate(enrolSchema), enrolFaceBiometrics);
router.post('/session/:sessionId/enrol', validate(enrolSchema), enrolFaceBiometrics);

// Status endpoint
router.get('/session/:sessionId/status', getProctorSessionStatus);

// AI Text Risk Indicator (burstiness + LLM)
router.post('/check-text', validate(checkTextSchema), checkTextAIRisk);

// Evidence handling (GridFS/Cloud storage)
router.post('/evidence', upload.single('videoBuffer'), uploadEvidence);
router.get('/evidence/:id', requireEvidenceOwnership, streamEvidence);
router.post('/evidence/cleanup', authorize('recruiter', 'admin'), triggerEvidenceRetentionCleanup);

// Recruiter live-monitor active session grid & actions
router.get('/active-sessions', authorize('recruiter', 'admin'), getActiveProctorSessions);
router.post('/session/:sessionId/action', authorize('recruiter', 'admin'), validate(recruiterActionSchema), executeRecruiterSessionAction);
router.get('/audit-logs/:sessionId', requireSessionOwnership('sessionId'), getSessionAuditTrail);

// Post-Session Timeline Review & Human-in-the-Loop Actions
router.get('/session/:sessionId/review', getSessionReviewTimeline);
router.post('/session/:sessionId/review-action', authorize('recruiter', 'admin'), validate(reviewActionSchema), postSessionReviewAction);

// Threshold Tuning Report
router.get('/tuning-metrics', getFalsePositiveTuningReport);

export default router;
