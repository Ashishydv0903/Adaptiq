/**
 * @file Question Pool & Skill Taxonomy Cache Service
 *
 * Implements an in-memory caching layer with:
 * - 5-minute TTL (300,000 ms)
 * - Single-flight concurrent Promise deduplication (thundering herd protection)
 * - Plain object storage (fast, detached from Mongoose hydration)
 * - Selective invalidation by track / domain
 * - Caching for Skill Taxonomy & Prerequisite Graphology DAG
 * - Optional Redis backend support when REDIS_URL is configured
 */

export class PoolCache {
  /**
   * @param {Object} [options]
   * @param {number} [options.ttlMs=300000] - Cache entry time-to-live in ms (default 5 minutes)
   * @param {string} [options.redisUrl] - Optional Redis connection URL (falls back to process.env.REDIS_URL)
   * @param {Object} [options.redisClient] - Optional injected Redis client (e.g. for testing)
   */
  constructor(options = {}) {
    this.ttlMs = options.ttlMs !== undefined ? options.ttlMs : 5 * 60 * 1000;
    this.memoryStore = new Map(); // key -> { data, expiresAt }
    this.inFlight = new Map();    // key -> Promise<any>
    this.redisClient = options.redisClient || null;
    this.isRedisReady = !!(options.redisClient && options.redisClient.isOpen);

    const redisUrl = options.redisUrl || (typeof process !== 'undefined' ? process.env?.REDIS_URL : null);
    if (!this.redisClient && redisUrl) {
      this._initRedis(redisUrl).catch(() => {});
    }
  }

  /**
   * Initialize optional Redis connection asynchronously
   */
  async _initRedis(redisUrl) {
    try {
      const { createClient } = await import('redis');
      const client = createClient({ url: redisUrl });
      client.on('error', () => {
        this.isRedisReady = false;
      });
      client.on('ready', () => {
        this.isRedisReady = true;
      });
      await client.connect();
      this.redisClient = client;
      this.isRedisReady = true;
    } catch {
      this.isRedisReady = false;
      this.redisClient = null;
    }
  }

  /**
   * Generic single-flight cache-aside getter.
   * Concurrent callers for the same key share the same Promise.
   *
   * @param {string} key
   * @param {Function} fetchFn - Async function returning data on cache miss
   * @param {number} [customTtlMs]
   * @returns {Promise<any>}
   */
  async getOrSet(key, fetchFn, customTtlMs) {
    const ttl = customTtlMs !== undefined ? customTtlMs : this.ttlMs;

    // 1. Check in-memory Map
    const cached = this.memoryStore.get(key);
    if (cached) {
      if (Date.now() < cached.expiresAt) {
        return cached.data;
      }
      this.memoryStore.delete(key);
    }

    // 2. Check optional Redis if ready
    if (this.isRedisReady && this.redisClient) {
      try {
        const raw = await this.redisClient.get(`pool:${key}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          this.memoryStore.set(key, {
            data: parsed,
            expiresAt: Date.now() + ttl
          });
          return parsed;
        }
      } catch {
        // Fall back to fetchFn on redis error
      }
    }

    // 3. Single-flight: Deduplicate concurrent in-flight executions
    if (this.inFlight.has(key)) {
      return await this.inFlight.get(key);
    }

    // 4. Cache miss: Execute fetchFn once and share Promise
    const promise = (async () => {
      try {
        const result = await fetchFn();

        // Convert Mongoose documents or nested documents to plain objects if applicable
        const plainData = Array.isArray(result)
          ? result.map((item) => (item && typeof item.toObject === 'function' ? item.toObject() : item))
          : (result && typeof result.toObject === 'function' ? result.toObject() : result);

        // Store in memory Map
        if (plainData !== undefined) {
          this.memoryStore.set(key, {
            data: plainData,
            expiresAt: Date.now() + ttl
          });

          // Sync with Redis if available
          if (this.isRedisReady && this.redisClient) {
            try {
              await this.redisClient.set(
                `pool:${key}`,
                JSON.stringify(plainData),
                { PX: ttl }
              );
            } catch {
              // Graceful failure
            }
          }
        }

        return plainData;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, promise);
    return await promise;
  }

  /**
   * Retrieves active question pool for a track, using cache and single-flight execution.
   *
   * @param {string} track
   * @param {Function} fetchFn
   * @returns {Promise<Array<Object>>}
   */
  async getQuestionPool(track, fetchFn) {
    const key = `question:${track}`;
    return this.getOrSet(key, fetchFn);
  }

  /**
   * Invalidates cached question pool for a specific track.
   *
   * @param {string} track
   */
  invalidate(track) {
    if (!track) return;
    const key = `question:${track}`;
    this.memoryStore.delete(key);
    this.memoryStore.delete(track); // Also delete raw key if set
    this.inFlight.delete(key);
    this.inFlight.delete(track);

    if (this.isRedisReady && this.redisClient) {
      this.redisClient.del(`pool:${key}`).catch(() => {});
      this.redisClient.del(`pool:${track}`).catch(() => {});
    }
  }

  /**
   * Invalidates all cached question pools across all tracks.
   */
  invalidateAll() {
    // Delete all question:* keys from memory store
    for (const key of this.memoryStore.keys()) {
      if (key.startsWith('question:')) {
        this.memoryStore.delete(key);
      }
    }
    // Delete all question:* keys from in-flight
    for (const key of this.inFlight.keys()) {
      if (key.startsWith('question:')) {
        this.inFlight.delete(key);
      }
    }

    if (this.isRedisReady && this.redisClient) {
      // Best-effort scan or delete for question:*
      this.redisClient.keys('pool:question:*').then((keys) => {
        if (keys && keys.length > 0) {
          this.redisClient.del(keys).catch(() => {});
        }
      }).catch(() => {});
    }
  }

  /**
   * Retrieves skill taxonomy data with cache and single-flight protection.
   *
   * @param {Function} fetchFn
   * @returns {Promise<any>}
   */
  async getSkillTaxonomy(fetchFn) {
    return this.getOrSet('taxonomy:skills', fetchFn);
  }

  /**
   * Invalidates skill taxonomy cache.
   */
  invalidateSkillTaxonomy() {
    this.memoryStore.delete('taxonomy:skills');
    this.inFlight.delete('taxonomy:skills');

    if (this.isRedisReady && this.redisClient) {
      this.redisClient.del('pool:taxonomy:skills').catch(() => {});
    }
  }

  /**
   * Retrieves skill prerequisite graph data with cache and single-flight protection.
   *
   * @param {Function} fetchFn
   * @returns {Promise<any>}
   */
  async getSkillGraph(fetchFn) {
    return this.getOrSet('graph:skills', fetchFn);
  }

  /**
   * Invalidates skill prerequisite graph cache.
   */
  invalidateSkillGraph() {
    this.memoryStore.delete('graph:skills');
    this.inFlight.delete('graph:skills');

    if (this.isRedisReady && this.redisClient) {
      this.redisClient.del('pool:graph:skills').catch(() => {});
    }
  }

  /**
   * Full cache wipe (used in testing or global maintenance)
   */
  clear() {
    this.memoryStore.clear();
    this.inFlight.clear();
    if (this.isRedisReady && this.redisClient) {
      this.redisClient.flushDb().catch(() => {});
    }
  }

  /**
   * Returns current cache statistics for monitoring
   */
  getStats() {
    return {
      size: this.memoryStore.size,
      keys: Array.from(this.memoryStore.keys()),
      inFlightCount: this.inFlight.size,
      isRedisReady: this.isRedisReady
    };
  }
}

// Export singleton instance as default and named export
export const poolCache = new PoolCache();
export default poolCache;
