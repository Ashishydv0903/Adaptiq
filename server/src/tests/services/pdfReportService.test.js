/**
 * @file Unit and Integration Tests for PDF Report Service, Singleton BrowserManager,
 * Job Queue (concurrency 2, 20s timeout), and 1-hour PDF Cache.
 */

import { jest } from '@jest/globals';
import { browserManager } from '../../services/report/browserManager.js';
import { pdfCache, DEFAULT_PDF_CACHE_TTL_MS } from '../../services/report/pdfCache.js';
import { pdfJobQueue, PdfJobQueue } from '../../services/report/pdfQueue.js';
import { generateSessionReportPdf, exportRoadmapToPdf } from '../../services/report/pdfReportService.js';

describe('PDF Report Service Optimization Suite', () => {
  beforeEach(() => {
    pdfCache.clear();
  });

  afterAll(async () => {
    await browserManager.closeBrowser();
  });

  describe('1. 1-Hour PDF Cache (pdfCache)', () => {
    test('canonical key generation formats key by sessionId:reportVersion', () => {
      const key1 = pdfCache.generateKey('sess_123', 'v1');
      expect(key1).toBe('sess_123:v1');

      const key2 = pdfCache.generateKey({ _id: 'mongo_id_456' }, 'v2');
      expect(key2).toBe('mongo_id_456:v2');

      const keyDefault = pdfCache.generateKey('sess_789');
      expect(keyDefault).toBe('sess_789:v1');
    });

    test('stores and retrieves cached PDF buffer with hit/miss tracking', () => {
      const key = 'session_test_1:v1';
      const samplePdf = Buffer.from('%PDF-1.4 Mock PDF Content', 'utf-8');

      expect(pdfCache.get(key)).toBeNull();
      expect(pdfCache.getStats().misses).toBe(1);

      pdfCache.set(key, samplePdf);
      expect(pdfCache.has(key)).toBe(true);

      const cached = pdfCache.get(key);
      expect(cached).toBeInstanceOf(Buffer);
      expect(cached.toString()).toBe('%PDF-1.4 Mock PDF Content');
      expect(pdfCache.getStats().hits).toBe(1);
    });

    test('expires entries after TTL', () => {
      const key = 'session_ttl_test:v1';
      const samplePdf = Buffer.from('%PDF-1.4 Expiring Content', 'utf-8');

      // Set with a short 50ms TTL
      pdfCache.set(key, samplePdf, 50);
      expect(pdfCache.has(key)).toBe(true);

      // Fast-forward or wait
      return new Promise((resolve) => {
        setTimeout(() => {
          expect(pdfCache.has(key)).toBe(false);
          expect(pdfCache.get(key)).toBeNull();
          resolve();
        }, 70);
      });
    });

    test('invalidates cache for a specific session ID', () => {
      const buf = Buffer.from('%PDF-1.4', 'utf-8');
      pdfCache.set('sess_abc:v1', buf);
      pdfCache.set('sess_abc:roadmap-v1', buf);
      pdfCache.set('sess_xyz:v1', buf);

      expect(pdfCache.has('sess_abc:v1')).toBe(true);
      expect(pdfCache.has('sess_abc:roadmap-v1')).toBe(true);
      expect(pdfCache.has('sess_xyz:v1')).toBe(true);

      pdfCache.invalidate('sess_abc');

      expect(pdfCache.has('sess_abc:v1')).toBe(false);
      expect(pdfCache.has('sess_abc:roadmap-v1')).toBe(false);
      expect(pdfCache.has('sess_xyz:v1')).toBe(true);
    });
  });

  describe('2. PDF Job Queue (pdfQueue)', () => {
    test('enforces max concurrency limit of 2', async () => {
      const testQueue = new PdfJobQueue(2, 5000);
      let concurrentActive = 0;
      let maxObservedConcurrent = 0;

      const makeTask = (id, ms) => async () => {
        concurrentActive++;
        maxObservedConcurrent = Math.max(maxObservedConcurrent, concurrentActive);
        await new Promise((r) => setTimeout(r, ms));
        concurrentActive--;
        return `done_${id}`;
      };

      const p1 = testQueue.add(makeTask(1, 50));
      const p2 = testQueue.add(makeTask(2, 50));
      const p3 = testQueue.add(makeTask(3, 30));
      const p4 = testQueue.add(makeTask(4, 30));

      const results = await Promise.all([p1, p2, p3, p4]);
      expect(results).toEqual(['done_1', 'done_2', 'done_3', 'done_4']);
      expect(maxObservedConcurrent).toBeLessThanOrEqual(2);
    });

    test('aborts job exceeding timeout threshold with TimeoutError', async () => {
      const shortTimeoutQueue = new PdfJobQueue(2, 80); // 80 ms timeout

      const slowTask = async () => {
        await new Promise((r) => setTimeout(r, 200));
        return 'too_late';
      };

      await expect(shortTimeoutQueue.add(slowTask)).rejects.toThrow(
        /PDF report generation timed out after 80ms/
      );
    });
  });

  describe('3. Singleton Browser Manager (browserManager)', () => {
    test('launches Chromium once lazily and reuses singleton across calls', async () => {
      const b1 = await browserManager.getBrowser();
      if (!b1) {
        // Puppeteer / Chrome not found in environment; skip browser assertions
        return;
      }
      expect(b1).toBeDefined();
      expect(b1.isConnected()).toBe(true);
      const initialLaunches = browserManager.getLaunchCount();

      const b2 = await browserManager.getBrowser();
      expect(b2).toBe(b1);
      expect(browserManager.getLaunchCount()).toBe(initialLaunches);
    }, 20000);

    test('createManagedPage opens a page and closes it cleanly', async () => {
      const managed = await browserManager.createManagedPage();
      if (!managed) return;

      expect(managed.page).toBeDefined();
      expect(typeof managed.close).toBe('function');

      await managed.close();
      expect(managed.page.isClosed()).toBe(true);
    }, 20000);
  });

  describe('4. End-to-End Report Generation & Sub-100ms Repeat Caching', () => {
    const mockSession = {
      _id: 'session_perf_test_999',
      id: 'session_perf_test_999',
      track: 'fullstack',
      candidateName: 'Ashish Performance Candidate',
      abilityTheta: 1.45,
      percentileScore: 92.5,
      integrityScore: 99,
      completedAt: new Date(),
      responses: [
        { roundType: 'mcq', durationSeconds: 20, score: 1.0, thetaAfter: 0.8 },
        { roundType: 'technical', durationSeconds: 50, score: 0.9, thetaAfter: 1.2 },
        {
          roundType: 'coding',
          durationSeconds: 110,
          score: 0.95,
          thetaAfter: 1.45,
          codeReview: { readabilityScore: 10, edgeCasesScore: 9, timeComplexity: 'O(N)', spaceComplexity: 'O(1)' }
        }
      ]
    };

    test('generateSessionReportPdf generates on first call and returns cached in < 100ms on second call', async () => {
      const t0 = Date.now();
      const firstBuffer = await generateSessionReportPdf({
        session: mockSession,
        user: { name: 'Ashish Performance Candidate' },
        reportVersion: 'v1'
      });
      const firstDuration = Date.now() - t0;

      expect(firstBuffer).toBeDefined();
      expect(firstBuffer.length).toBeGreaterThan(0);

      // Verify that cache has stored it
      const cacheKey = pdfCache.generateKey(mockSession._id, 'v1');
      expect(pdfCache.has(cacheKey)).toBe(true);

      // Second call: MUST return from cache in under 100 ms
      const t1 = Date.now();
      const secondBuffer = await generateSessionReportPdf({
        session: mockSession,
        user: { name: 'Ashish Performance Candidate' },
        reportVersion: 'v1'
      });
      const secondDuration = Date.now() - t1;

      expect(secondBuffer).toBe(firstBuffer);
      expect(secondDuration).toBeLessThan(100);
      expect(pdfCache.getStats().hits).toBeGreaterThanOrEqual(1);

      console.log(`[Test Perf] First render: ${firstDuration}ms, Cached repeat: ${secondDuration}ms`);
    });

    test('exportRoadmapToPdf caches by sessionId and returns cached on repeat in < 100ms', async () => {
      const roadmapData = {
        sessionId: 'roadmap_perf_test_888',
        candidateName: 'Ashish Roadmapper',
        targetRole: 'Senior Staff Engineer',
        matchPercentage: 88,
        claimedVsProven: [
          { skillName: 'React', category: 'Frontend', claimedLevel: 'Expert', provenMastery: 0.92, status: 'verified' }
        ],
        topGaps: [
          { name: 'Distributed Caching', gap: 0.45, recommendation: 'Study Redis persistence and eviction policies.' }
        ],
        roadmap: {
          totalEstimatedWeeks: 6,
          milestones: [
            {
              title: 'Master Redis & In-Memory Architectures',
              durationWeeks: 3,
              description: 'Learn Redis clusters and pub/sub.',
              skillsTargeted: ['Redis', 'Distributed Systems'],
              resources: [{ title: 'Redis in Action', type: 'book', difficulty: 'intermediate' }]
            }
          ]
        }
      };

      const t0 = Date.now();
      const firstPdf = await exportRoadmapToPdf(roadmapData);
      const firstDuration = Date.now() - t0;
      expect(firstPdf).toBeDefined();

      const t1 = Date.now();
      const secondPdf = await exportRoadmapToPdf(roadmapData);
      const secondDuration = Date.now() - t1;

      expect(secondPdf).toBe(firstPdf);
      expect(secondDuration).toBeLessThan(100);
      console.log(`[Test Perf Roadmap] First render: ${firstDuration}ms, Cached repeat: ${secondDuration}ms`);
    });
  });
});
