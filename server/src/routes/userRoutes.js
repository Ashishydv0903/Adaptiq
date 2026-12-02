import express from 'express';
import { z } from 'zod';
import User from '../models/User.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  inviteCandidate,
  getRecruiterCandidates,
  generateAIQuestion,
  getQuestionApprovalQueue,
  approveQuestion,
  recalibrateIRT,
  getCalibrationStatus,
  approveCalibrationProposals,
  rejectCalibrationProposals,
  getLeaderboard,
  toggleLeaderboardOptIn,
  createAdminUser,
  getLlmUsageStats
} from '../controllers/adminRecruiterController.js';

const router = express.Router();

const saveResumeSchema = z.object({
  resumeText: z.string().max(100000).optional(),
  resumeFileName: z.string().max(260).optional(),
  savedJDText: z.string().max(50000).optional()
});

const toggleLeaderboardSchema = z.object({
  optIn: z.boolean().optional()
});

const inviteCandidateSchema = z.object({
  email: z.string().email('Valid email is required'),
  name: z.string().min(1, 'Name is required').max(120),
  track: z.enum(['frontend', 'backend', 'fullstack', 'devops', 'datascience']).optional().default('fullstack'),
  customNote: z.string().max(2000).optional().default('')
});

const createAdminUserSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(120),
  email: z.string().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  role: z.enum(['candidate', 'recruiter', 'admin']).optional().default('recruiter'),
  demographicGroup: z.string().max(64).optional().default('unspecified')
});

const generateQuestionSchema = z.object({
  track: z.enum(['frontend', 'backend', 'fullstack', 'devops', 'datascience']).optional().default('fullstack'),
  roundType: z.enum(['technical', 'coding', 'behavioral', 'system_design', 'voice']).optional().default('technical'),
  topic: z.string().min(2).max(200).optional().default('Distributed Systems Caching'),
  difficultyLevel: z.enum(['easy', 'medium', 'hard', 'expert']).optional().default('hard')
});

const calibrationDecisionSchema = z.object({
  questionIds: z.array(z.string().min(1)).max(500).optional().default([])
});

router.use(authenticate);

// Saved Resume Persistence (Replaces old resume in DB on new upload)
router.get('/resume', async (req, res, next) => {
  try {
    const user = await User.findById(req.user?.id || req.user?._id).select('profile');
    res.status(200).json({
      success: true,
      data: {
        resumeText: user?.profile?.resumeText || '',
        resumeFileName: user?.profile?.resumeFileName || '',
        resumeUpdatedAt: user?.profile?.resumeUpdatedAt || null,
        savedJDText: user?.profile?.savedJDText || ''
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/resume', validate(saveResumeSchema), async (req, res, next) => {
  try {
    const { resumeText = '', resumeFileName = '', savedJDText = '' } = req.body;
    const update = {
      'profile.resumeUpdatedAt': new Date()
    };
    if (resumeText !== undefined) update['profile.resumeText'] = resumeText;
    if (resumeFileName !== undefined) update['profile.resumeFileName'] = resumeFileName;
    if (savedJDText !== undefined) update['profile.savedJDText'] = savedJDText;

    const user = await User.findByIdAndUpdate(
      req.user?.id || req.user?._id,
      { $set: update },
      { new: true }
    ).select('profile');

    res.status(200).json({
      success: true,
      message: 'Resume saved and replaced successfully in database',
      data: {
        resumeText: user?.profile?.resumeText || '',
        resumeFileName: user?.profile?.resumeFileName || '',
        resumeUpdatedAt: user?.profile?.resumeUpdatedAt || null,
        savedJDText: user?.profile?.savedJDText || ''
      }
    });
  } catch (err) {
    next(err);
  }
});

// Gamification & Leaderboard
router.get('/leaderboard', getLeaderboard);
router.post('/leaderboard/toggle', validate(toggleLeaderboardSchema), toggleLeaderboardOptIn);

// Recruiter Portal Endpoints
router.get('/recruiter/candidates', authorize('recruiter', 'admin'), getRecruiterCandidates);
router.post('/recruiter/invite', authorize('recruiter', 'admin'), validate(inviteCandidateSchema), inviteCandidate);

// Admin Question Generation, Approval & Recalibration Endpoints
router.post('/admin/create-user', authorize('admin'), validate(createAdminUserSchema), createAdminUser);
router.get('/admin/approval-queue', authorize('admin'), getQuestionApprovalQueue);
router.post('/admin/generate-question', authorize('admin'), validate(generateQuestionSchema), generateAIQuestion);
router.post('/admin/questions/:id/approve', authorize('admin'), approveQuestion);
router.get('/admin/calibration-status', authorize('admin'), getCalibrationStatus);
router.post('/admin/recalibrate-irt', authorize('admin'), recalibrateIRT);
router.post('/admin/calibration/approve', authorize('admin'), validate(calibrationDecisionSchema), approveCalibrationProposals);
router.post('/admin/calibration/reject', authorize('admin'), validate(calibrationDecisionSchema), rejectCalibrationProposals);
router.get('/admin/llm-usage', authorize('admin'), getLlmUsageStats);

export default router;