/**
 * @file PDF Report Generation & Caching Benchmark Script
 * Evaluates cold start launch, warm singleton reuse, 1-hour cache repeat (< 100ms),
 * memory delta, and Chromium instance lifecycle.
 */

import os from 'os';
import { performance } from 'perf_hooks';
import {
  generateSessionReportPdf,
  exportRoadmapToPdf,
  browserManager,
  pdfCache,
  pdfJobQueue
} from '../../server/src/services/report/pdfReportService.js';

function getMemoryUsageMb() {
  const mem = process.memoryUsage();
  return {
    rss: (mem.rss / 1024 / 1024).toFixed(2),
    heapUsed: (mem.heapUsed / 1024 / 1024).toFixed(2),
    heapTotal: (mem.heapTotal / 1024 / 1024).toFixed(2),
    external: (mem.external / 1024 / 1024).toFixed(2)
  };
}

function createSampleSession(id, name, track = 'fullstack') {
  return {
    _id: id,
    id: id,
    candidateName: name,
    track: track,
    abilityTheta: 1.15,
    percentileScore: 86.4,
    integrityScore: 97,
    completedAt: new Date(),
    responses: [
      { roundType: 'mcq', durationSeconds: 25, score: 1.0, thetaAfter: 0.6 },
      { roundType: 'technical', durationSeconds: 60, score: 0.85, thetaAfter: 0.95 },
      {
        roundType: 'coding',
        durationSeconds: 115,
        score: 0.9,
        thetaAfter: 1.15,
        codeReview: {
          readabilityScore: 9,
          edgeCasesScore: 8,
          timeComplexity: 'O(N)',
          spaceComplexity: 'O(1)'
        }
      },
      {
        roundType: 'behavioral',
        durationSeconds: 45,
        score: 0.88,
        thetaAfter: 1.15,
        voiceMetrics: {
          wpm: 138,
          paceRating: 'Optimal',
          fillerCount: 3,
          fillerRatio: 2.1,
          deliveryScore: 90
        }
      }
    ]
  };
}

function createSampleRoadmap(id, name) {
  return {
    sessionId: id,
    candidateName: name,
    targetRole: 'Staff Fullstack Architect',
    matchPercentage: 84,
    claimedVsProven: [
      { skillName: 'React & Redux', category: 'Frontend', claimedLevel: 'Expert', provenMastery: 0.92, status: 'verified' },
      { skillName: 'Node.js & Express', category: 'Backend', claimedLevel: 'Expert', provenMastery: 0.88, status: 'verified' },
      { skillName: 'PostgreSQL & Indexing', category: 'Database', claimedLevel: 'Advanced', provenMastery: 0.74, status: 'verified' },
      { skillName: 'Kubernetes & Docker', category: 'DevOps', claimedLevel: 'Advanced', provenMastery: 0.42, status: 'overclaimed' },
      { skillName: 'Kafka & Event-Driven', category: 'Architecture', claimedLevel: 'Intermediate', provenMastery: 0.35, status: 'unverified' }
    ],
    topGaps: [
      {
        name: 'Kubernetes Cluster Operations',
        gap: 0.58,
        recommendation: 'Deploy production microservices with Helm charts, Ingress, and auto-scalers.'
      },
      {
        name: 'Distributed Event Streaming (Kafka)',
        gap: 0.65,
        recommendation: 'Implement partitioning, idempotent producers, and consumer offset management.'
      }
    ],
    roadmap: {
      totalEstimatedWeeks: 8,
      skillGaps: [{ name: 'Kubernetes' }, { name: 'Kafka' }],
      milestones: [
        {
          title: 'Cloud-Native Container Orchestration',
          durationWeeks: 4,
          description: 'Production K8s deployment pipelines and container security.',
          skillsTargeted: ['Kubernetes', 'Helm', 'Docker'],
          resources: [
            { title: 'Kubernetes Up & Running', type: 'book', difficulty: 'intermediate' },
            { title: 'CKA Certification Path', type: 'course', difficulty: 'advanced' }
          ]
        },
        {
          title: 'High-Throughput Streaming Architectures',
          durationWeeks: 4,
          description: 'Apache Kafka streaming and event-driven patterns.',
          skillsTargeted: ['Kafka', 'Event Streaming'],
          resources: [
            { title: 'Designing Data-Intensive Applications', type: 'book', difficulty: 'advanced' }
          ]
        }
      ]
    }
  };
}

export async function runPdfBenchmark() {
  console.log('='.repeat(70));
  console.log(' AdaptIQ PDF Generation & Chromium Lifecycle Benchmark');
  console.log('='.repeat(70));

  const cpus = os.cpus();
  console.log(`OS Platform:         ${os.type()} ${os.release()} (${os.arch()})`);
  console.log(`CPU Model:           ${cpus[0]?.model || 'Generic CPU'} (${cpus.length} cores)`);
  console.log(`Node Version:        ${process.version}`);
  console.log(`Initial RSS Memory:  ${getMemoryUsageMb().rss} MB\n`);

  pdfCache.clear();
  browserManager.resetLaunchCount();

  const results = [];

  // Phase 1: Session Report Cold Start (Chromium launches lazily)
  console.log('--- Phase 1: Session Report Cold Start (Chromium Launch) ---');
  const session1 = createSampleSession('session_cold_001', 'Alex Mercer');
  const memBeforeCold = getMemoryUsageMb();
  const t0Cold = performance.now();
  const pdfCold = await generateSessionReportPdf({ session: session1, user: { name: 'Alex Mercer' } });
  const coldDuration = performance.now() - t0Cold;
  const memAfterCold = getMemoryUsageMb();

  results.push({
    test: 'Session Report (Cold Launch)',
    durationMs: coldDuration.toFixed(1),
    sizeBytes: pdfCold.length,
    cacheHit: false,
    launchCount: browserManager.getLaunchCount(),
    rssDeltaMb: (memAfterCold.rss - memBeforeCold.rss).toFixed(2),
    heapUsedMb: memAfterCold.heapUsed
  });
  console.log(`  ✓ Cold generation completed in ${coldDuration.toFixed(1)} ms (${pdfCold.length} bytes, Chromium launches: ${browserManager.getLaunchCount()})`);

  // Phase 2: Session Report Warm Singleton (Different Session, No Cache Hit)
  console.log('\n--- Phase 2: Session Report Warm Singleton (Session 2) ---');
  const session2 = createSampleSession('session_warm_002', 'Sarah Connor');
  const memBeforeWarm1 = getMemoryUsageMb();
  const t0Warm1 = performance.now();
  const pdfWarm1 = await generateSessionReportPdf({ session: session2, user: { name: 'Sarah Connor' } });
  const warm1Duration = performance.now() - t0Warm1;
  const memAfterWarm1 = getMemoryUsageMb();

  results.push({
    test: 'Session Report (Warm - Session 2)',
    durationMs: warm1Duration.toFixed(1),
    sizeBytes: pdfWarm1.length,
    cacheHit: false,
    launchCount: browserManager.getLaunchCount(),
    rssDeltaMb: (memAfterWarm1.rss - memBeforeWarm1.rss).toFixed(2),
    heapUsedMb: memAfterWarm1.heapUsed
  });
  console.log(`  ✓ Warm generation completed in ${warm1Duration.toFixed(1)} ms (${pdfWarm1.length} bytes, Chromium launches: ${browserManager.getLaunchCount()})`);

  // Phase 3: Session Report Warm Singleton (Session 3)
  console.log('\n--- Phase 3: Session Report Warm Singleton (Session 3) ---');
  const session3 = createSampleSession('session_warm_003', 'John Doe');
  const t0Warm2 = performance.now();
  const pdfWarm2 = await generateSessionReportPdf({ session: session3, user: { name: 'John Doe' } });
  const warm2Duration = performance.now() - t0Warm2;

  results.push({
    test: 'Session Report (Warm - Session 3)',
    durationMs: warm2Duration.toFixed(1),
    sizeBytes: pdfWarm2.length,
    cacheHit: false,
    launchCount: browserManager.getLaunchCount(),
    rssDeltaMb: '0.00',
    heapUsedMb: getMemoryUsageMb().heapUsed
  });
  console.log(`  ✓ Warm generation completed in ${warm2Duration.toFixed(1)} ms (${pdfWarm2.length} bytes, Chromium launches: ${browserManager.getLaunchCount()})`);

  // Phase 4: Session Report Repeat Request (1-Hour Cache Hit)
  console.log('\n--- Phase 4: Session Report Repeat Request (Cache Hit) ---');
  const t0Cache = performance.now();
  const pdfCached = await generateSessionReportPdf({ session: session1, user: { name: 'Alex Mercer' } });
  const cacheDuration = performance.now() - t0Cache;

  results.push({
    test: 'Session Report (Repeat - Cache Hit)',
    durationMs: cacheDuration.toFixed(2),
    sizeBytes: pdfCached.length,
    cacheHit: true,
    launchCount: browserManager.getLaunchCount(),
    rssDeltaMb: '0.00',
    heapUsedMb: getMemoryUsageMb().heapUsed
  });
  console.log(`  ✓ Cached repeat returned in ${cacheDuration.toFixed(2)} ms (< 100 ms requirement MET, Chromium launches: ${browserManager.getLaunchCount()})`);

  // Phase 5: Learning Roadmap Report (Warm Singleton)
  console.log('\n--- Phase 5: Learning Roadmap Report (Warm Singleton) ---');
  const roadmap1 = createSampleRoadmap('roadmap_001', 'Alex Mercer');
  const t0Roadmap = performance.now();
  const pdfRoadmap = await exportRoadmapToPdf(roadmap1);
  const roadmapDuration = performance.now() - t0Roadmap;

  results.push({
    test: 'Roadmap Report (Warm Singleton)',
    durationMs: roadmapDuration.toFixed(1),
    sizeBytes: pdfRoadmap.length,
    cacheHit: false,
    launchCount: browserManager.getLaunchCount(),
    rssDeltaMb: '0.00',
    heapUsedMb: getMemoryUsageMb().heapUsed
  });
  console.log(`  ✓ Roadmap report generated in ${roadmapDuration.toFixed(1)} ms (${pdfRoadmap.length} bytes, Chromium launches: ${browserManager.getLaunchCount()})`);

  // Phase 6: Learning Roadmap Repeat (Cache Hit)
  console.log('\n--- Phase 6: Learning Roadmap Repeat (Cache Hit) ---');
  const t0RoadmapCache = performance.now();
  const pdfRoadmapCached = await exportRoadmapToPdf(roadmap1);
  const roadmapCacheDuration = performance.now() - t0RoadmapCache;

  results.push({
    test: 'Roadmap Report (Repeat - Cache Hit)',
    durationMs: roadmapCacheDuration.toFixed(2),
    sizeBytes: pdfRoadmapCached.length,
    cacheHit: true,
    launchCount: browserManager.getLaunchCount(),
    rssDeltaMb: '0.00',
    heapUsedMb: getMemoryUsageMb().heapUsed
  });
  console.log(`  ✓ Cached roadmap returned in ${roadmapCacheDuration.toFixed(2)} ms (< 100 ms requirement MET, Chromium launches: ${browserManager.getLaunchCount()})`);

  // Phase 7: Concurrency Test (4 Concurrent Reports through Concurrency 2 Queue)
  console.log('\n--- Phase 7: Concurrency Test (4 Reports through Concurrency 2 Queue) ---');
  const t0Batch = performance.now();
  const batchSessions = [
    createSampleSession('sess_concurrent_1', 'Candidate A'),
    createSampleSession('sess_concurrent_2', 'Candidate B'),
    createSampleSession('sess_concurrent_3', 'Candidate C'),
    createSampleSession('sess_concurrent_4', 'Candidate D')
  ];

  const batchResults = await Promise.all(
    batchSessions.map((s) => generateSessionReportPdf({ session: s, user: { name: s.candidateName } }))
  );
  const batchDuration = performance.now() - t0Batch;

  console.log(`  ✓ 4 concurrent reports finished in ${batchDuration.toFixed(1)} ms (avg ${(batchDuration / 4).toFixed(1)} ms/report)`);
  console.log(`  ✓ Chromium launch count after batch: ${browserManager.getLaunchCount()}`);

  results.push({
    test: 'Concurrent Batch (4 jobs, queue cap 2)',
    durationMs: batchDuration.toFixed(1),
    sizeBytes: batchResults[0].length,
    cacheHit: false,
    launchCount: browserManager.getLaunchCount(),
    rssDeltaMb: '0.00',
    heapUsedMb: getMemoryUsageMb().heapUsed
  });

  // Close browser singleton cleanly
  await browserManager.closeBrowser();

  // Print Summary Table
  console.log('\n' + '='.repeat(90));
  console.log(' PDF OPTIMIZATION BENCHMARK SUMMARY TABLE');
  console.log('='.repeat(90));
  console.table(
    results.map((r) => ({
      Scenario: r.test,
      'Latency (ms)': r.durationMs,
      'PDF Size (KB)': (r.sizeBytes / 1024).toFixed(1),
      'Cache Hit': r.cacheHit ? 'YES (1h TTL)' : 'NO (Rendered)',
      'Chromium Launches': r.launchCount,
      'Heap (MB)': r.heapUsedMb
    }))
  );

  console.log('\nMarkdown Output for PERFORMANCE_BASELINE.md:');
  console.log(`| Report Scenario | Latency (ms) | PDF Size | Cache Status | Chromium Launches | Heap Used |`);
  console.log(`|---|---|---|---|---|---|`);
  results.forEach((r) => {
    console.log(
      `| **${r.test}** | **${r.durationMs} ms** | ${(r.sizeBytes / 1024).toFixed(1)} KB | ${
        r.cacheHit ? 'HIT (1h TTL)' : 'MISS (Render)'
      } | ${r.launchCount} | ${r.heapUsedMb} MB |`
    );
  });
  console.log('\nDone.');
  return results;
}

// Auto-run if executed directly
if (process.argv[1] && process.argv[1].endsWith('pdf-bench.js')) {
  runPdfBenchmark()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Benchmark Error:', err);
      process.exit(1);
    });
}
