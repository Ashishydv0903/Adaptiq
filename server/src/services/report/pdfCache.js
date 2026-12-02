import { logger } from '../../config/logger.js';

// Default TTL: 1 hour (3,600,000 milliseconds)
export const DEFAULT_PDF_CACHE_TTL_MS = 60 * 60 * 1000;

class PdfReportCache {
  constructor(defaultTtlMs = DEFAULT_PDF_CACHE_TTL_MS) {
    this.defaultTtlMs = defaultTtlMs;
    this.cache = new Map();
    this.stats = {
      hits: 0,
      misses: 0
    };
  }

  /**
   * Constructs canonical cache key from sessionId and reportVersion
   *
   * @param {string|Object} sessionId
   * @param {string} [reportVersion='v1']
   * @returns {string}
   */
  generateKey(sessionId, reportVersion = 'v1') {
    const sIdStr = String(sessionId?._id || sessionId?.id || sessionId || 'anonymous');
    return `${sIdStr}:${reportVersion}`;
  }

  /**
   * Retrieves cached PDF buffer if present and unexpired
   *
   * @param {string} key
   * @returns {Buffer|null}
   */
  get(key) {
    const entry = this.cache.get(key);
    if (!entry) {
      this.stats.misses++;
      return null;
    }

    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      this.stats.misses++;
      return null;
    }

    this.stats.hits++;
    return entry.buffer;
  }

  /**
   * Stores PDF buffer in cache
   *
   * @param {string} key
   * @param {Buffer} buffer
   * @param {number} [ttlMs]
   */
  set(key, buffer, ttlMs = this.defaultTtlMs) {
    const now = Date.now();
    this.cache.set(key, {
      buffer,
      createdAt: now,
      expiresAt: now + ttlMs,
      sizeBytes: buffer.length
    });
  }

  /**
   * Checks whether key exists in cache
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
   * Invalidates any cached reports for a specific session ID
   *
   * @param {string} sessionId
   */
  invalidate(sessionId) {
    const prefix = String(sessionId);
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) {
        this.cache.delete(key);
      }
    }
  }

  /**
   * Clears the entire PDF cache
   */
  clear() {
    this.cache.clear();
    this.stats = { hits: 0, misses: 0 };
  }

  /**
   * Returns cache metrics
   */
  getStats() {
    const total = this.stats.hits + this.stats.misses;
    const hitRate = total > 0 ? `${((this.stats.hits / total) * 100).toFixed(1)}%` : '0.0%';
    let totalSizeBytes = 0;
    for (const entry of this.cache.values()) {
      totalSizeBytes += entry.sizeBytes || 0;
    }

    return {
      size: this.cache.size,
      totalSizeBytes,
      hits: this.stats.hits,
      misses: this.stats.misses,
      hitRate
    };
  }
}

export const pdfCache = new PdfReportCache();
export default pdfCache;
