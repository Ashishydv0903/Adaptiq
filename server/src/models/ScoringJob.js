import mongoose from 'mongoose';

const scoringJobSchema = new mongoose.Schema(
  {
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AssessmentSession',
      required: true
    },
    questionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Question',
      required: true
    },
    candidateAnswer: {
      type: String,
      required: true
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed'],
      default: 'pending',
      index: true
    },
    attempts: {
      type: Number,
      default: 0
    },
    maxAttempts: {
      type: Number,
      default: 2
    },
    interimScore: {
      type: Number,
      default: 0
    },
    telemetry: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    options: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    result: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    error: {
      type: String,
      default: null
    },
    processedAt: {
      type: Date
    },
    completedAt: {
      type: Date
    }
  },
  {
    timestamps: true
  }
);

scoringJobSchema.index({ status: 1, createdAt: 1 });
scoringJobSchema.index({ sessionId: 1, questionId: 1 });

export const ScoringJob = mongoose.model('ScoringJob', scoringJobSchema);
export default ScoringJob;
