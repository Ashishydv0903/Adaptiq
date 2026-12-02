import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { ScoringQueue } from '../../services/scoring/scoringQueue.js';
import { ScoringJob } from '../../models/ScoringJob.js';
import { Question } from '../../models/Question.js';
import { AssessmentSession } from '../../models/AssessmentSession.js';
import { ResponseEvaluation } from '../../models/ResponseEvaluation.js';

describe('ScoringQueue Worker & Recovery Unit Tests', () => {
  const originalReadyStateDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');

  afterEach(() => {
    if (originalReadyStateDescriptor) {
      Object.defineProperty(mongoose.connection, 'readyState', originalReadyStateDescriptor);
    } else {
      delete mongoose.connection.readyState;
    }
    jest.restoreAllMocks();
  });

  test('enqueues ephemerally offline, processes job, exposes getStatus/drain/clear', async () => {
    const queue = new ScoringQueue(2);
    expect(queue.getStatus()).toEqual({ queued: 0, active: 0, concurrency: 2 });
    await expect(queue.drain()).resolves.toBeUndefined();

    const qId = new mongoose.Types.ObjectId();
    const sId = new mongoose.Types.ObjectId();

    const job = await queue.enqueue({
      sessionId: sId,
      questionId: qId,
      candidateAnswer: 'Binary search divides the sorted array in half each step for O(log n) lookup.',
      interimScore: 80
    });

    expect(job._id).toBeDefined();
    await queue.drain();
    queue.clear();
    expect(queue.getStatus().queued).toBe(0);
    expect(queue.getStatus().active).toBe(0);
  });

  test('recoverPendingJobs skips when DB disconnected and re-enqueues pending/processing jobs when connected', async () => {
    const queue = new ScoringQueue(1);
    Object.defineProperty(mongoose.connection, 'readyState', { value: 0, configurable: true });
    expect(await queue.recoverPendingJobs()).toBe(0);

    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
    const mockJob = {
      _id: new mongoose.Types.ObjectId(),
      sessionId: new mongoose.Types.ObjectId(),
      questionId: new mongoose.Types.ObjectId(),
      candidateAnswer: 'Event loop delegates async callbacks via microtask and macrotask queues.',
      status: 'processing',
      save: jest.fn().mockResolvedValue(true)
    };

    jest.spyOn(ScoringJob, 'find').mockReturnValue({
      sort: jest.fn().mockResolvedValue([mockJob])
    });
    jest.spyOn(ScoringJob, 'findByIdAndUpdate').mockResolvedValue(mockJob);
    jest.spyOn(Question, 'findById').mockResolvedValue(null);
    jest.spyOn(ResponseEvaluation, 'findOneAndUpdate').mockResolvedValue({});
    jest.spyOn(AssessmentSession, 'findById').mockResolvedValue({
      _id: mockJob.sessionId,
      responses: [{ questionId: mockJob.questionId, score: 0.5 }],
      save: jest.fn().mockResolvedValue(true)
    });

    const recovered = await queue.recoverPendingJobs();
    expect(recovered).toBe(1);
    expect(mockJob.save).toHaveBeenCalled();
    await queue.drain();
    expect(ScoringJob.findByIdAndUpdate).toHaveBeenCalledWith(
      mockJob._id,
      expect.objectContaining({ status: 'completed' })
    );
  });

  test('persists job via ScoringJob.create when DB connected and records failed status on pipeline throw', async () => {
    const queue = new ScoringQueue(1);
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

    const jobId = new mongoose.Types.ObjectId();
    const sId = new mongoose.Types.ObjectId();
    const qId = new mongoose.Types.ObjectId();

    const persistedJob = {
      _id: jobId,
      sessionId: sId,
      questionId: qId,
      candidateAnswer: 'Answer text for error path test',
      status: 'pending'
    };

    jest.spyOn(ScoringJob, 'create').mockResolvedValue(persistedJob);
    jest.spyOn(ScoringJob, 'findByIdAndUpdate').mockResolvedValue(persistedJob);
    jest.spyOn(Question, 'findById').mockImplementation(() => {
      throw new Error('Synthetic DB read failure');
    });

    await queue.enqueue({
      sessionId: sId,
      questionId: qId,
      candidateAnswer: 'Answer text for error path test'
    });
    await queue.drain();

    expect(ScoringJob.findByIdAndUpdate).toHaveBeenCalledWith(
      jobId,
      expect.objectContaining({ status: 'failed', error: 'Synthetic DB read failure' })
    );

    // Also cover recoverPendingJobs catch block
    jest.spyOn(ScoringJob, 'find').mockImplementation(() => {
      throw new Error('Find failed');
    });
    expect(await queue.recoverPendingJobs()).toBe(0);
  });
});
