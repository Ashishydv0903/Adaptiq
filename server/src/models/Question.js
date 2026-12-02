import mongoose from 'mongoose';

const questionSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Question title is required'],
      trim: true
    },
    prompt: {
      type: String,
      required: [true, 'Question prompt is required']
    },
    track: {
      type: String,
      required: true,
      enum: ['frontend', 'backend', 'fullstack', 'devops', 'datascience']
    },
    roundType: {
      type: String,
      required: true,
      enum: ['mcq', 'technical', 'coding', 'system_design', 'behavioral', 'voice', 'hr']
    },
    difficultyLevel: {
      type: String,
      required: true,
      enum: ['easy', 'medium', 'hard', 'expert'],
      default: 'medium'
    },
    // Item Response Theory parameters
    irtParams: {
      a: { type: Number, default: 1.0 }, // Discrimination
      b: { type: Number, default: 0.0 }, // Difficulty
      c: { type: Number, default: 0.0 }  // Pseudo-guessing
    },
    skills: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Skill'
      }
    ],
    skillId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Skill',
      default: null
    },
    // For MCQ questions
    options: [
      {
        text: { type: String, required: true },
        isCorrect: { type: Boolean, required: true },
        explanation: { type: String, default: '' }
      }
    ],
    // For Coding questions
    codeStub: {
      language: { type: String, default: 'javascript' },
      starterCode: { type: String, default: '' },
      solutionTemplate: { type: String, default: '' }
    },
    starterCodes: {
      javascript: { type: String, default: '' },
      python: { type: String, default: '' },
      java: { type: String, default: '' },
      cpp: { type: String, default: '' }
    },
    testCases: [
      {
        input: { type: String, default: '' },
        expectedOutput: { type: String, default: '' },
        isHidden: { type: Boolean, default: false },
        explanation: { type: String, default: '' }
      }
    ],
    // 3-Level Costed Hint Ladder
    hints: [
      {
        level: { type: Number, required: true }, // 1, 2, or 3
        hintText: { type: String, required: true },
        penaltyPoints: { type: Number, default: 2 }
      }
    ],
    // Mentor benchmark answer for explainable diffs
    idealAnswer: {
      type: String,
      required: [true, 'Ideal benchmark answer is required for Explainable AI comparison']
    },
    embedding: {
      vector: { type: [Number], default: [] },
      model: { type: String, default: 'local-deterministic-64' },
      embeddingModel: { type: String, default: 'local-deterministic-64' },
      dimension: { type: Number, default: 64 },
      updatedAt: { type: Date, default: Date.now }
    },
    // Evaluation rubric weights
    rubricWeights: {
      technicalAccuracy: { type: Number, default: 0.35 },
      conceptualDepth: { type: Number, default: 0.20 },
      communication: { type: Number, default: 0.15 },
      codeEfficiency: { type: Number, default: 0.15 },
      problemSolving: { type: Number, default: 0.15 }
    },
    topic: {
      type: String,
      default: ''
    },
    isDemo: {
      type: Boolean,
      default: false
    },
    // Fairness DIF status
    status: {
      type: String,
      enum: ['active', 'quarantined', 'review', 'pending'],
      default: 'active'
    },
    difStats: {
      deltaMH: { type: Number, default: 0 },
      alphaMH: { type: Number, default: 1.0 },
      category: { type: String, enum: ['A', 'B', 'C'], default: 'A' },
      pValue: { type: Number, default: 1.0 },
      sampleSize: { type: Number, default: 0 },
      lastEvaluated: { type: Date, default: null }
    },
    calibration: {
      status: {
        type: String,
        enum: ['expert_estimate', 'pending_review', 'empirically_calibrated'],
        default: 'expert_estimate'
      },
      lastCalibratedAt: { type: Date, default: null },
      calibratedResponseCount: { type: Number, default: 0 },
      approvedBy: { type: String, default: null },
      seA: { type: Number, default: null },
      seB: { type: Number, default: null },
      infit: { type: Number, default: null },
      outfit: { type: Number, default: null },
      sX2: { type: Number, default: null },
      sX2PValue: { type: Number, default: null },
      fitStatus: { type: String, default: 'uncalibrated' },
      proposedParams: {
        a: { type: Number, default: null },
        b: { type: Number, default: null },
        c: { type: Number, default: null },
        seA: { type: Number, default: null },
        seB: { type: Number, default: null },
        infit: { type: Number, default: null },
        outfit: { type: Number, default: null },
        sX2: { type: Number, default: null },
        sX2PValue: { type: Number, default: null },
        fitStatus: { type: String, default: null },
        responseCount: { type: Number, default: 0 },
        responderCount: { type: Number, default: 0 },
        computedAt: { type: Date, default: null }
      }
    }
  },
  {
    timestamps: true
  }
);

questionSchema.pre('save', function (next) {
  if (!this.skillId && Array.isArray(this.skills) && this.skills.length > 0) {
    this.skillId = this.skills[0];
  }
  next();
});

// Performance compound and lookup indexes
questionSchema.index({ track: 1, status: 1 });
questionSchema.index({ skillId: 1 });

export const Question = mongoose.model('Question', questionSchema);
export default Question;
