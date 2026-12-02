/**
 * @file Unit Tests for Question Pool & Skill Taxonomy Cache Service (poolCache)
 * Verifies cache hits, 5-minute TTL expiry, selective track invalidation,
 * single-flight deduplication under 50 concurrent requests, and session DB query bounds.
 */

import { jest } from '@jest/globals';
import { PoolCache } from '../../services/cache/poolCache.js';
import { getOrSeedQuestionPool } from '../../controllers/session/helpers.js';
import { Question } from '../../models/Question.js';

describe('PoolCache Service Unit & Concurrency Tests', () => {
  let cache;

  beforeEach(() => {
    cache = new PoolCache({ ttlMs: 5 * 60 * 1000 }); // 5 minutes
    cache.clear();
  });

  afterEach(() => {
    cache.clear();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe('1. Cache Hit & Miss Mechanics', () => {
    test('calls fetchFn on cache miss and caches result', async () => {
      const mockData = [{ id: 'q1', track: 'fullstack', title: 'React Hooks' }];
      const fetchFn = jest.fn().mockResolvedValue(mockData);

      const result1 = await cache.getQuestionPool('fullstack', fetchFn);
      expect(result1).toEqual(mockData);
      expect(fetchFn).toHaveBeenCalledTimes(1);

      // Second call should be a cache hit (fetchFn not called again)
      const result2 = await cache.getQuestionPool('fullstack', fetchFn);
      expect(result2).toEqual(mockData);
      expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    test('stores plain objects (stripping Mongoose document methods via toObject)', async () => {
      const mockDoc = {
        _id: 'q_mongo_1',
        title: 'Mongoose Document',
        track: 'backend',
        toObject: () => ({ _id: 'q_mongo_1', title: 'Plain Object', track: 'backend' })
      };
      const fetchFn = jest.fn().mockResolvedValue([mockDoc]);

      const result = await cache.getQuestionPool('backend', fetchFn);
      expect(result[0].title).toBe('Plain Object');
      expect(typeof result[0].toObject).toBe('undefined');
    });

    test('caches different tracks independently', async () => {
      const frontendData = [{ id: 'q_fe', track: 'frontend' }];
      const backendData = [{ id: 'q_be', track: 'backend' }];

      const feFetch = jest.fn().mockResolvedValue(frontendData);
      const beFetch = jest.fn().mockResolvedValue(backendData);

      const feResult = await cache.getQuestionPool('frontend', feFetch);
      const beResult = await cache.getQuestionPool('backend', beFetch);

      expect(feResult).toEqual(frontendData);
      expect(beResult).toEqual(backendData);
      expect(feFetch).toHaveBeenCalledTimes(1);
      expect(beFetch).toHaveBeenCalledTimes(1);

      // Verify hits
      await cache.getQuestionPool('frontend', feFetch);
      await cache.getQuestionPool('backend', beFetch);
      expect(feFetch).toHaveBeenCalledTimes(1);
      expect(beFetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('2. TTL Expiry', () => {
    test('expires cache entries after configured TTL (e.g. 5 minutes)', async () => {
      const shortTtlCache = new PoolCache({ ttlMs: 200 }); // 200ms TTL for testing
      const fetchFn = jest
        .fn()
        .mockResolvedValueOnce([{ id: 'q_v1', version: 1 }])
        .mockResolvedValueOnce([{ id: 'q_v2', version: 2 }]);

      // 1. Initial fetch
      const res1 = await shortTtlCache.getQuestionPool('devops', fetchFn);
      expect(res1[0].version).toBe(1);
      expect(fetchFn).toHaveBeenCalledTimes(1);

      // 2. Immediate second call is cache hit
      const res2 = await shortTtlCache.getQuestionPool('devops', fetchFn);
      expect(res2[0].version).toBe(1);
      expect(fetchFn).toHaveBeenCalledTimes(1);

      // 3. Wait for TTL to expire
      await new Promise((resolve) => setTimeout(resolve, 250));

      // 4. Third call after expiry should trigger fresh fetchFn
      const res3 = await shortTtlCache.getQuestionPool('devops', fetchFn);
      expect(res3[0].version).toBe(2);
      expect(fetchFn).toHaveBeenCalledTimes(2);
    });
  });

  describe('3. Selective & Bulk Invalidation', () => {
    test('invalidate(track) deletes specific track while keeping other tracks intact', async () => {
      const fullstackData = [{ id: 'q_fs' }];
      const backendData = [{ id: 'q_be' }];

      const fsFetch = jest.fn().mockResolvedValue(fullstackData);
      const beFetch = jest.fn().mockResolvedValue(backendData);

      await cache.getQuestionPool('fullstack', fsFetch);
      await cache.getQuestionPool('backend', beFetch);
      expect(fsFetch).toHaveBeenCalledTimes(1);
      expect(beFetch).toHaveBeenCalledTimes(1);

      // Invalidate ONLY fullstack
      cache.invalidate('fullstack');

      // Backend should still be cached
      await cache.getQuestionPool('backend', beFetch);
      expect(beFetch).toHaveBeenCalledTimes(1);

      // Fullstack should re-fetch
      await cache.getQuestionPool('fullstack', fsFetch);
      expect(fsFetch).toHaveBeenCalledTimes(2);
    });

    test('invalidateAll() clears all question pools across all tracks', async () => {
      const fsFetch = jest.fn().mockResolvedValue([{ id: 'fs' }]);
      const beFetch = jest.fn().mockResolvedValue([{ id: 'be' }]);
      const mlFetch = jest.fn().mockResolvedValue([{ id: 'ml' }]);

      await cache.getQuestionPool('fullstack', fsFetch);
      await cache.getQuestionPool('backend', beFetch);
      await cache.getQuestionPool('ml', mlFetch);

      cache.invalidateAll();

      // All should re-fetch
      await cache.getQuestionPool('fullstack', fsFetch);
      await cache.getQuestionPool('backend', beFetch);
      await cache.getQuestionPool('ml', mlFetch);

      expect(fsFetch).toHaveBeenCalledTimes(2);
      expect(beFetch).toHaveBeenCalledTimes(2);
      expect(mlFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('4. Single-Flight Concurrency (50 Concurrent Calls)', () => {
    test('deduplicates 50 concurrent misses for the same track into exactly ONE DB call', async () => {
      let callCount = 0;
      const expectedData = [
        { id: 'q_concurrency_1', title: 'Concurrent Race Resolution' }
      ];

      // Simulate a DB call with a 40ms async delay
      const slowDbFetch = jest.fn().mockImplementation(async () => {
        callCount++;
        await new Promise((resolve) => setTimeout(resolve, 40));
        return expectedData;
      });

      // Fire 50 concurrent requests simultaneously
      const CONCURRENT_REQUESTS = 50;
      const promises = Array.from({ length: CONCURRENT_REQUESTS }, () =>
        cache.getQuestionPool('system_design', slowDbFetch)
      );

      const results = await Promise.all(promises);

      // Verify all 50 callers received the identical payload
      expect(results.length).toBe(CONCURRENT_REQUESTS);
      for (const res of results) {
        expect(res).toEqual(expectedData);
      }

      // Crucial verification: slowDbFetch was called EXACTLY once!
      expect(slowDbFetch).toHaveBeenCalledTimes(1);
      expect(callCount).toBe(1);
    });

    test('cleans up in-flight promise map even if fetchFn throws an error', async () => {
      const failingFetch = jest.fn().mockRejectedValue(new Error('DB Connection Timeout'));

      // Fire 5 concurrent calls that will fail
      const calls = Array.from({ length: 5 }, () =>
        cache.getQuestionPool('faulty_track', failingFetch).catch((err) => err.message)
      );

      const errors = await Promise.all(calls);
      expect(errors.every((e) => e === 'DB Connection Timeout')).toBe(true);
      expect(failingFetch).toHaveBeenCalledTimes(1);

      // Verify in-flight is cleared and a subsequent call can retry
      const recoveringFetch = jest.fn().mockResolvedValue([{ id: 'recovered' }]);
      const res = await cache.getQuestionPool('faulty_track', recoveringFetch);
      expect(res).toEqual([{ id: 'recovered' }]);
      expect(recoveringFetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('5. Session Answer Loop DB Query Bounds', () => {
    test('a simulated session of 20 sequential answer/next-question calls causes at most 1 Question query per track', async () => {
      let dbQueryCount = 0;
      const mockQuestions = [
        { _id: 'q1', track: 'fullstack', status: 'active', title: 'Q1' },
        { _id: 'q2', track: 'fullstack', status: 'active', title: 'Q2' }
      ];

      // Spy on Question.find
      const findSpy = jest.spyOn(Question, 'find').mockImplementation(() => {
        dbQueryCount++;
        return {
          lean: async () => mockQuestions
        };
      });

      // Clear cache before test
      cache.clear();

      // Simulate 20 sequential answer calls asking for the question pool
      for (let i = 0; i < 20; i++) {
        const pool = await cache.getQuestionPool('fullstack', async () => {
          const q = Question.find({ track: 'fullstack', status: 'active' });
          return typeof q?.lean === 'function' ? await q.lean() : await q;
        });
        expect(pool).toBeDefined();
        expect(pool.length).toBe(2);
      }

      // Assert at most 1 DB query occurred!
      expect(dbQueryCount).toBe(1);
      expect(findSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('6. Skill Taxonomy & Prerequisite Graph Caching', () => {
    test('caches skill taxonomy with single-flight and invalidation', async () => {
      const mockTaxonomy = [{ slug: 'react', name: 'React' }, { slug: 'node', name: 'Node.js' }];
      const fetchTaxonomy = jest.fn().mockResolvedValue(mockTaxonomy);

      // Miss
      const res1 = await cache.getSkillTaxonomy(fetchTaxonomy);
      expect(res1).toEqual(mockTaxonomy);
      expect(fetchTaxonomy).toHaveBeenCalledTimes(1);

      // Hit
      const res2 = await cache.getSkillTaxonomy(fetchTaxonomy);
      expect(res2).toEqual(mockTaxonomy);
      expect(fetchTaxonomy).toHaveBeenCalledTimes(1);

      // Invalidation
      cache.invalidateSkillTaxonomy();
      const res3 = await cache.getSkillTaxonomy(fetchTaxonomy);
      expect(res3).toEqual(mockTaxonomy);
      expect(fetchTaxonomy).toHaveBeenCalledTimes(2);
    });

    test('caches skill graph with single-flight and invalidation', async () => {
      const mockGraph = { order: 80, size: 120 };
      const fetchGraph = jest.fn().mockResolvedValue(mockGraph);

      const g1 = await cache.getSkillGraph(fetchGraph);
      expect(g1).toEqual(mockGraph);
      expect(fetchGraph).toHaveBeenCalledTimes(1);

      const g2 = await cache.getSkillGraph(fetchGraph);
      expect(g2).toEqual(mockGraph);
      expect(fetchGraph).toHaveBeenCalledTimes(1);

      cache.invalidateSkillGraph();
      const g3 = await cache.getSkillGraph(fetchGraph);
      expect(g3).toEqual(mockGraph);
      expect(fetchGraph).toHaveBeenCalledTimes(2);
    });
  });

  describe('7. Optional Redis Backend Interface', () => {
    test('utilizes mock Redis client when provided and connected', async () => {
      const redisStore = new Map();
      const mockRedisClient = {
        isOpen: true,
        get: jest.fn(async (key) => redisStore.get(key) || null),
        set: jest.fn(async (key, val) => {
          redisStore.set(key, val);
          return 'OK';
        }),
        del: jest.fn(async (key) => {
          redisStore.delete(key);
          return 1;
        })
      };

      const redisCache = new PoolCache({
        ttlMs: 60000,
        redisClient: mockRedisClient
      });

      const sampleQuestions = [{ id: 'q_redis_1', title: 'Redis Cache Test' }];
      const fetchFn = jest.fn().mockResolvedValue(sampleQuestions);

      // Miss - should store in memory and Redis
      const res = await redisCache.getQuestionPool('backend', fetchFn);
      expect(res).toEqual(sampleQuestions);
      expect(fetchFn).toHaveBeenCalledTimes(1);
      expect(mockRedisClient.set).toHaveBeenCalled();

      // Invalidate should call redisClient.del
      redisCache.invalidate('backend');
      expect(mockRedisClient.del).toHaveBeenCalled();
    });
  });
});
