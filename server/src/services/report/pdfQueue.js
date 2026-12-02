import { logger } from '../../config/logger.js';

export const DEFAULT_PDF_CONCURRENCY = 2;
export const DEFAULT_PDF_TIMEOUT_MS = 20 * 1000; // 20 seconds

export class PdfJobQueue {
  constructor(concurrency = DEFAULT_PDF_CONCURRENCY, timeoutMs = DEFAULT_PDF_TIMEOUT_MS) {
    this.concurrency = concurrency;
    this.timeoutMs = timeoutMs;
    this.activeCount = 0;
    this.queue = [];
    this.drainResolvers = [];
  }

  /**
   * Enqueues a PDF render function with concurrency gate (max 2) and 20s timeout.
   *
   * @param {() => Promise<Buffer>} renderFn
   * @returns {Promise<Buffer>}
   */
  async add(renderFn) {
    return new Promise((resolve, reject) => {
      this.queue.push({
        renderFn,
        resolve,
        reject,
        queuedAt: Date.now()
      });
      this.processNext();
    });
  }

  /**
   * Processes the next pending job if worker slots are available
   */
  processNext() {
    while (this.activeCount < this.concurrency && this.queue.length > 0) {
      const job = this.queue.shift();
      this.activeCount++;

      this._executeJob(job).finally(() => {
        this.activeCount--;
        if (this.queue.length === 0 && this.activeCount === 0) {
          while (this.drainResolvers.length > 0) {
            const res = this.drainResolvers.shift();
            res();
          }
        }
        this.processNext();
      });
    }
  }

  /**
   * Runs the job function with a strict 20s timeout race
   *
   * @private
   * @param {Object} job
   */
  async _executeJob(job) {
    let timeoutTimer = null;

    try {
      const timeoutPromise = new Promise((_, reject) => {
        timeoutTimer = setTimeout(() => {
          const err = new Error(`PDF report generation timed out after ${this.timeoutMs}ms`);
          err.name = 'TimeoutError';
          err.code = 'ETIMEDOUT';
          reject(err);
        }, this.timeoutMs);
      });

      const result = await Promise.race([job.renderFn(), timeoutPromise]);
      if (timeoutTimer) clearTimeout(timeoutTimer);
      job.resolve(result);
    } catch (err) {
      if (timeoutTimer) clearTimeout(timeoutTimer);
      logger.warn(`[PdfJobQueue] Job failed or timed out: ${err.message}`);
      job.reject(err);
    }
  }

  /**
   * Returns a promise that resolves when all active and queued jobs complete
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
   * Clears any waiting jobs in the queue
   */
  clear() {
    this.queue = [];
    this.activeCount = 0;
  }

  /**
   * Returns current queue state
   */
  getStatus() {
    return {
      queued: this.queue.length,
      active: this.activeCount,
      concurrency: this.concurrency,
      timeoutMs: this.timeoutMs
    };
  }
}

export const pdfJobQueue = new PdfJobQueue();
export default pdfJobQueue;
