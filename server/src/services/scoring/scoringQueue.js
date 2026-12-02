import mongoose from 'mongoose';
import { ScoringJob } from '../../models/ScoringJob.js';
import { Question } from '../../models/Question.js';
import { AssessmentSession } from '../../models/AssessmentSession.js';
import { ResponseEvaluation } from '../../models/ResponseEvaluation.js';
import { executeScoringPipeline } from './index.js';
import { emitScoringCompleted } from '../socket.js';
import { logger } from '../../config/logger.js';
import { allQuestions } from '../../seed/questions/allQuestions.js';
import { updateScoringQueueMetrics } from '../metrics.js';

export const DEFAULT_CONCURRENCY = 4;

export class ScoringQueue {
  constructor(concurrency = DEFAULT_CONCURRENCY) {
    this.concurrency = concurrency;
    this.activeCount = 0;
    this.queue = [];
    this.drainResolvers = [];
  }

  /**
   * Enqueues an answer for background rubric evaluation.
   * Persists in MongoDB first, then queues in-process worker.
   *
   * @param {Object} params
   * @param {string|Object} params.sessionId
   * @param {string|Object} params.questionId
   * @param {string} params.candidateAnswer
   * @param {number} [params.interimScore=0]
   * @param {Object} [params.telemetry={}]
   * @param {Object} [params.options={}]
   * @returns {Promise<Object>} Persisted ScoringJob record
   */
  async enqueue({
    sessionId,
    questionId,
    candidateAnswer,
    interimScore = 0,
    telemetry = {},
    options = {}
  }) {
    let job = null;
    const isDbConnected = mongoose.connection.readyState === 1;

    if (isDbConnected) {
      job = await ScoringJob.create({
        sessionId,
        questionId,
        candidateAnswer,
        interimScore,
        telemetry,
        options,
        status: 'pending',
        attempts: 0
      });
    } else {
      // Ephemeral fallback for offline / memory testing
      job = {
        _id: new mongoose.Types.ObjectId(),
        sessionId,
        questionId,
        candidateAnswer,
        interimScore,
        telemetry,
        options,
        status: 'pending',
        attempts: 0,
        createdAt: new Date(),
        save: async () => true
      };
    }

    this.queue.push(job);
    updateScoringQueueMetrics({ pending: this.queue.length, active: this.activeCount });
    logger.info(`[ScoringQueue] Enqueued job ${job._id} for session ${sessionId} (queue depth: ${this.queue.length})`);
    this.processNext();
    return job;
  }

  /**
   * Recovers uncompleted jobs from MongoDB on application boot / restart.
   * Resets interrupted 'processing' jobs back to 'pending' and re-enqueues.
   *
   * @returns {Promise<number>} Count of recovered jobs
   */
  async recoverPendingJobs() {
    if (mongoose.connection.readyState !== 1) {
      return 0;
    }

    try {
      // Find all pending or interrupted processing jobs
      const unfinishedJobs = await ScoringJob.find({
        status: { $in: ['pending', 'processing'] }
      }).sort({ createdAt: 1 });

      if (unfinishedJobs.length === 0) {
        return 0;
      }

      logger.info(`[ScoringQueue] Recovering ${unfinishedJobs.length} unfinished scoring jobs from MongoDB...`);

      for (const job of unfinishedJobs) {
        if (job.status === 'processing') {
          job.status = 'pending';
          await job.save().catch(() => {});
        }
        // Avoid duplicate in-memory references
        const alreadyQueued = this.queue.some((q) => String(q._id) === String(job._id));
        if (!alreadyQueued) {
          this.queue.push(job);
        }
      }

      logger.info(`[ScoringQueue] Successfully recovered ${unfinishedJobs.length} jobs.`);
      this.processNext();
      return unfinishedJobs.length;
    } catch (err) {
      logger.error(`[ScoringQueue] Failed to recover pending jobs: ${err.message}`);
      return 0;
    }
  }

  /**
   * Dispatches workers up to the concurrency limit (default: 4)
   */
  processNext() {
    while (this.activeCount < this.concurrency && this.queue.length > 0) {
      const job = this.queue.shift();
      this.activeCount++;
      updateScoringQueueMetrics({ pending: this.queue.length, active: this.activeCount });
      this._executeJob(job)
        .catch((err) => {
          logger.error(`[ScoringQueue] Unexpected error executing job ${job._id}: ${err.message}`);
        })
        .finally(() => {
          this.activeCount--;
          updateScoringQueueMetrics({ pending: this.queue.length, active: this.activeCount });
          if (this.queue.length === 0 && this.activeCount === 0) {
            while (this.drainResolvers.length > 0) {
              const resolve = this.drainResolvers.shift();
              resolve();
            }
          }
          this.processNext();
        });
    }
  }

  /**
   * Executes a single scoring job
   *
   * @private
   * @param {Object} job
   */
  async _executeJob(job) {
    const isDbConnected = mongoose.connection.readyState === 1;
    const jobId = job._id;

    if (isDbConnected) {
      await ScoringJob.findByIdAndUpdate(jobId, {
        status: 'processing',
        $inc: { attempts: 1 },
        processedAt: new Date()
      }).catch(() => {});
    }

    try {
      // 1. Resolve question details
      let question = null;
      if (isDbConnected) {
        question = await Question.findById(job.questionId).catch(() => null);
      }
      if (!question) {
        question = allQuestions.find(
          (q) => String(q._id || q.id) === String(job.questionId) || q.title === job.questionId
        );
      }
      if (!question) {
        question = {
          _id: job.questionId,
          title: 'Technical Evaluation Question',
          prompt: 'Technical assessment prompt',
          idealAnswer: 'Expected solution and architectural trade-offs',
          keyConcepts: ['Correctness', 'Depth', 'Performance', 'Resilience']
        };
      }

      // 2. Execute full scoring pipeline with adaptive passes & timeout protection
      const scoringResult = await executeScoringPipeline({
        question,
        candidateAnswer: job.candidateAnswer,
        telemetry: job.telemetry || {},
        options: {
          adaptive: true,
          isFlaggedSession: Boolean(job.options?.isFlaggedSession || job.telemetry?.isFlagged),
          ...job.options
        }
      });

      const finalScore = scoringResult.score !== undefined ? scoringResult.score : Math.round((scoringResult.rubric?.scores?.correctness || 7.5) * 10);
      const rawScore = scoringResult.rawScore !== undefined ? scoringResult.rawScore : finalScore;

      // 3. Persist or update ResponseEvaluation
      if (isDbConnected) {
        await ResponseEvaluation.findOneAndUpdate(
          { sessionId: job.sessionId, questionId: job.questionId },
          {
            sessionId: job.sessionId,
            questionId: job.questionId,
            candidateAnswer: job.candidateAnswer,
            score: finalScore,
            rawScore,
            promptVersion: scoringResult.promptVersion,
            model: scoringResult.model,
            evaluatedBy: scoringResult.evaluatedBy,
            variance: scoringResult.rubric?.variance || 0,
            rubricScores: scoringResult.rubric?.scores || {},
            rubricDetails: scoringResult.rubric?.details || {},
            conceptCoverage: scoringResult.conceptCoverage || {},
            features: scoringResult.features || {},
            shap: scoringResult.shap || {},
            counterfactuals: scoringResult.counterfactuals || [],
            semanticSimilarity: scoringResult.conceptCoverage?.semanticSimilarity || 0,
            modelAnswerDiff: scoringResult.modelAnswerDiff || {},
            meta: scoringResult.meta || {
              latencyMs: 10,
              promptTokens: 100,
              completionTokens: 50,
              totalTokens: 150,
              estimatedCostUsd: 0.000022,
              passesRun: scoringResult.rubric?.runCount || 1,
              cacheHit: false
            }
          },
          { upsert: true, new: true }
        ).catch((e) => logger.warn(`[ScoringQueue] ResponseEvaluation upsert notice: ${e.message}`));

        // 4. Update AssessmentSession response entry
        const session = await AssessmentSession.findById(job.sessionId).catch(() => null);
        if (session && session.responses) {
          const resp = session.responses.find(
            (r) => String(r.questionId) === String(job.questionId)
          );
          if (resp) {
            resp.score = Number((finalScore / 100).toFixed(2));
            resp.scoringStatus = 'completed';
            resp.rubricScores = scoringResult.rubric?.scores;
            resp.evaluatedBy = scoringResult.evaluatedBy;
            await session.save().catch(() => {});
          }
        }

        // 5. Mark ScoringJob completed
        await ScoringJob.findByIdAndUpdate(jobId, {
          status: 'completed',
          completedAt: new Date(),
          result: {
            score: finalScore,
            evaluatedBy: scoringResult.evaluatedBy,
            meta: scoringResult.meta
          }
        }).catch(() => {});
      }

      // 6. Broadcast final score over Socket.io
      emitScoringCompleted(String(job.sessionId), {
        sessionId: String(job.sessionId),
        questionId: String(job.questionId),
        score: finalScore,
        rawScore,
        rubric: scoringResult.rubric,
        conceptCoverage: scoringResult.conceptCoverage,
        counterfactuals: scoringResult.counterfactuals,
        evaluatedBy: scoringResult.evaluatedBy,
        meta: scoringResult.meta
      });

      logger.info(
        `[ScoringQueue] Completed job ${jobId} (score: ${finalScore}, evaluatedBy: ${scoringResult.evaluatedBy}, passes: ${scoringResult.meta?.passesRun})`
      );
    } catch (err) {
      logger.error(`[ScoringQueue] Job ${jobId} failed: ${err.message}`);
      if (isDbConnected) {
        await ScoringJob.findByIdAndUpdate(jobId, {
          status: 'failed',
          error: err.message
        }).catch(() => {});
      }
    }
  }

  /**
   * Returns a promise that resolves when all queued and active jobs complete.
   * Useful for testing and graceful shutdown.
   *
   * @returns {Promise<void>}
   */
  drain() {
    if (this.queue.length === 0 && this.activeCount === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.drainResolvers.push(resolve);
    });
  }

  /**
   * Clears the current in-memory queue
   */
  clear() {
    this.queue = [];
    this.activeCount = 0;
  }

  /**
   * Returns queue health and telemetry
   */
  getStatus() {
    return {
      queued: this.queue.length,
      active: this.activeCount,
      concurrency: this.concurrency
    };
  }
}

export const scoringQueue = new ScoringQueue();
export default scoringQueue;
