import crypto from 'crypto';
import { logger } from '../../config/logger.js';
import { normalizeTextForSearch } from '../scoring/rubricScorer.js';

// Default TTL: 24 hours in milliseconds
export const DEFAULT_SCORING_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

class ScoringCache {
  constructor(defaultTtlMs = DEFAULT_SCORING_CACHE_TTL_MS) {
    this.defaultTtlMs = defaultTtlMs;
    this.cache = new Map();
    this.stats = {
      hits: 0,
      misses: 0
    };
  }

  /**
   * Generates a deterministic hash of candidate answer text
   *
   * @param {string} candidateAnswer
   * @returns {string} Hex SHA-256 digest
   */
  hashAnswer(candidateAnswer) {
    const normalized = normalizeTextForSearch(candidateAnswer) || (candidateAnswer || '').trim();
    return crypto.createHash('sha256').update(normalized).digest('hex');
  }

  /**
   * Constructs the canonical evaluation cache key:
   * (promptVersion, model, questionId, answerHash)
   *
   * @param {Object} params
   * @param {string} params.promptVersion
   * @param {string} params.model
   * @param {string|Object} params.questionId
   * @param {string} params.candidateAnswer
   * @param {string} [params.answerHash]
   * @returns {string}
   */
  generateKey({ promptVersion, model, questionId, candidateAnswer, answerHash }) {
    const qIdStr = String(questionId?._id || questionId?.id || questionId || 'generic');
    const hash = answerHash || this.hashAnswer(candidateAnswer);
    return `${promptVersion || 'v1.0.0'}:${model || 'gemini-1.5-flash'}:${qIdStr}:${hash}`;
  }

  /**
   * Retrieves evaluation from cache if present and not expired
   *
   * @param {string} key
   * @returns {Object|null}
   */
  get(key) {
    const entry = this.cache.get(key);
    if (!entry) {
      this.stats.misses++;
      return null;
    }

    const now = Date.now();
    if (now > entry.expiresAt) {
      this.cache.delete(key);
      this.stats.misses++;
      return null;
    }

    this.stats.hits++;
    // Return deep cloned object with cacheHit marker
    return {
      ...JSON.parse(JSON.stringify(entry.data)),
      cacheHit: true
    };
  }

  /**
   * Stores an evaluation in the cache
   *
   * @param {string} key
   * @param {Object} data
   * @param {number} [ttlMs]
   */
  set(key, data, ttlMs = this.defaultTtlMs) {
    const now = Date.now();
    this.cache.set(key, {
      data: JSON.parse(JSON.stringify(data)),
      createdAt: now,
      expiresAt: now + ttlMs
    });
  }

  /**
   * Checks if an unexpired key exists in cache
   *
   * @param {string} key
   * @returns {boolean}
   */
  has(key) {
    const entry = this.cache.get(key);
    if (!entry) return false;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return false;
    }
    return true;
  }

  /**
   * Invalidates a specific key
   *
   * @param {string} key
   */
  invalidate(key) {
    this.cache.delete(key);
  }

  /**
   * Clears all cached evaluations
   */
  clear() {
    this.cache.clear();
    this.stats = { hits: 0, misses: 0 };
  }

  /**
   * Returns current cache telemetry
   *
   * @returns {{ size: number, hits: number, misses: number, hitRate: string }}
   */
  getStats() {
    const total = this.stats.hits + this.stats.misses;
    const hitRate = total > 0 ? `${((this.stats.hits / total) * 100).toFixed(1)}%` : '0.0%';
    return {
      size: this.cache.size,
      hits: this.stats.hits,
      misses: this.stats.misses,
      hitRate
    };
  }
}

export const scoringCache = new ScoringCache();
export default scoringCache;
