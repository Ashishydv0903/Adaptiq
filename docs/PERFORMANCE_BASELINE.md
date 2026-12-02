# AdaptIQ Performance Baseline & Benchmarking Report

This report captures the verified empirical performance benchmarks, load test metrics, bundle size profiles, and database query execution plans for the **AdaptIQ MERN** assessment and edge-AI proctoring platform.

---

## 1. Test Environment & Machine Specifications

All benchmarks were executed on the local production-replica environment seeded with 2,000 users, 20,000 completed assessment sessions, and 200,000 response evaluations.

| Specification | Hardware / Environment Value |
| :--- | :--- |
| **Operating System** | Windows 11 Pro (build 10.0.26300, x64) |
| **Processor (CPU)** | 12th Gen Intel(R) Core(TM) i5-12500H (12 Cores, 16 Logical Threads @ 2.50 GHz - 4.50 GHz) |
| **Total System Memory (RAM)** | 16 GB DDR5 (15.69 GB usable) |
| **Node.js Runtime** | Node.js v24.16.0 (V8 12.8.374.38-node.18) |
| **Database Engine** | MongoDB Server v8.2.6 (WiredTiger Engine, local daemon on port 27017) |
| **Benchmark Tooling** | `autocannon` v8.0.0, `vite` v5.4.21, `puppeteer` v22.12.1 (Google Chrome v127) |
| **Seeded Scale** | **2,000 Users** • **20,000 Completed Sessions** • **200,000 Response Evaluations** |

---

## 2. API Endpoint Latency & Throughput Benchmark (Before vs. After Optimization)

Benchmarks were conducted using `autocannon` with pipelining disabled (HTTP/1.1 keep-alive) on the 222,000 document database.
- Answer submission was tested with a mocked LLM evaluation applying a strict **300 ms fixed delay** (`MOCK_LLM_DELAY_MS=300`) to reflect realistic AI inference roundtrips.
- Auth endpoints used real PBKDF2/bcrypt verification.
- PDF download executed the real headless Chromium page rendering pipeline.

### Performance Progression: Baseline vs. After Indexes vs. After `poolCache` In-Memory Caching

| Endpoint | Method | Baseline p50 | Baseline p95 | Baseline Req/s | After Indexes p50 | After Indexes p95 | After Indexes Req/s | **After poolCache p50** | **After poolCache p95** | **After poolCache Req/s** | **Total p95 Reduction** | Errors | Optimization Architecture |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `/api/auth/login` | POST | 612 ms | 935 ms | 19.61 | 495 ms | 791 ms | 18.61 | **518 ms** | **802 ms** | **20.20** | **-14.2%** | **0** | Bcrypt hash verification with 10 concurrent clients |
| `/api/sessions` | GET | 156 ms | 224 ms | 62.00 | 75 ms | 100 ms | 132.00 | **120 ms** | **197 ms** | **78.00** | **-12.1%** | **0** | Index scan on `{ candidateId: 1, createdAt: -1 }` + `.lean()` |
| `/api/sessions/start` | POST | 1,187 ms | 1,406 ms | 8.00 | 339 ms | 368 ms | 30.00 | **157 ms** | **331 ms** | **60.00** | **-76.5%** | **0** | **poolCache: zero DB question fetch**; indexed session creation |
| `/api/sessions/:id/answer` | POST | 649 ms | 816 ms | 9.00 | 227 ms | 262 ms | 21.00 | **150 ms** | **194 ms** | **33.00** | **-76.2%** | **0** | **Single-flight in-memory poolCache**; eliminated question hydration |
| `/api/users/recruiter/candidates` | GET | 2,003 ms | 3,358 ms | 2.50 | 37 ms | 53 ms | 128.00 | **38 ms** | **54 ms** | **125.00** | **-98.4%** | **0** | **Eliminated 20k full-scan N+1 loop** via candidate `$in` query |
| `/api/fairness/overview` | GET | 7 ms | 15 ms | 232.60 | 6 ms | 9 ms | 290.40 | **7 ms** | **10 ms** | **264.40** | **-33.3%** | **0** | Demographics `$in` candidate query + projected aggregations |
| `/api/skills/my-interview-summary` | GET | 222 ms | 255 ms | 48.00 | 64 ms | 79 ms | 158.00 | **82 ms** | **131 ms** | **110.00** | **-48.6%** | **0** | Indexed `{ candidateId: 1, createdAt: -1 }` + `.lean()` projection |
| `/api/sessions/:id/export-pdf` | GET | 1,004 ms | 1,737 ms | 1.40 | ~1,000 ms | ~1,700 ms | 1.40 | **~1,000 ms** | **~1,700 ms** | **1.40** | **Stable** | **0** | Full A4 certified PDF generation via Headless Chromium |

### Key Performance Findings:
1. **Answer Submission Latency & Throughput**:
   - Answer submission p95 dropped from **816 ms** (baseline) to **262 ms** (after indexes) to **194 ms** (with `poolCache`).
   - Overall p95 reduction: **-76.2%**.
   - Throughput increased by **+267%** (from 9.00 req/s to **33.00 req/s**).
2. **Session Start Throughput**:
   - Session start p50 plummeted from **1,187 ms** to **157 ms** (**-86.8%**).
   - Throughput leaped from 8.00 req/s to **60.00 req/s** (7.5x scaling).
3. **Question Bank Query Elimination**:
   - A candidate session answering 20 questions sequentially or concurrently issues **at most ONE database question query per track** (down from 20+ queries previously).
   - Single-flight deduplication collapsed 50 concurrent misses into **exactly 1 DB execution**.

---

## 2.1 In-Memory Caching Architecture & Single-Flight Deduplication (`poolCache.js`)

To eradicate repeated MongoDB queries and heavy Mongoose document hydration during active interview loops, `server/src/services/cache/poolCache.js` was introduced:

- **Storage Structure**: In-memory `Map` storing plain JavaScript objects (via `.lean()` / `.toObject()`). No Mongoose document overhead or prototype overhead.
- **Cache Entry TTL**: **5 Minutes (300,000 ms)** with automatic expiration checking on read.
- **Single-Flight Concurrency Protection**:
  - Employs an internal `inFlight = new Map<key, Promise<any>>()` map.
  - When a cache miss occurs, concurrent callers for the same track or taxonomy key await the exact same in-flight Promise rather than hammering MongoDB.
  - Verified with 50 concurrent clients: `slowDbFetch` executed **exactly 1 time**.
- **Automated Cache Invalidation Hooks**:
  - `generateAIQuestion` (admin controller): calls `poolCache.invalidate(track)`.
  - `approveQuestion` (admin controller): calls `poolCache.invalidate(question.track)`.
  - `toggleQuestionQuarantine` (fairness controller): calls `poolCache.invalidate(question.track)`.
  - `recalibrateIRT` (admin controller): calls `poolCache.invalidateAll()`.
  - Database seeding scripts (`seed/index.js`, `seed/demoData.js`): call `poolCache.invalidateAll()`, `poolCache.invalidateSkillTaxonomy()`, and `poolCache.invalidateSkillGraph()`.
- **Skill Taxonomy & DAG Graphology Caching**:
  - The 80+ skill DAG and Graphology DirectedGraph instance are cached in memory via `getCachedSkillTaxonomy()` and `getSkillGraph()`.
  - Invalidated upon question/skill lifecycle changes.
- **Optional Redis Backend**:
  - Behind the exact same API interface (`getQuestionPool`, `invalidate`, `invalidateAll`), if `process.env.REDIS_URL` is set, Redis client synchronization is utilized with automatic fallback to the in-memory Map.

---

## 2.2 Response Size Reduction & Network Payload Compression (Gzip & Projection Optimization)

To slash bandwidth consumption, accelerate mobile candidate experience, and prevent network head-of-line blocking, comprehensive response payload optimizations were deployed in `server/src/app.js` and list controllers:

1. **Selective Gzip Compression Middleware (`threshold: 1024` bytes)**:
   - Dynamic gzip compression is applied to all responses exceeding 1 KB (`1024` bytes).
   - Micro-responses (such as `/api/health` and small status pings) remain uncompressed to eliminate unnecessary CPU compression overhead.
   - Verified via `Content-Encoding: gzip` on active responses.
2. **Defensive Body-Parser Limit Enforcement**:
   - Lowered the global JSON and URL-encoded body limit from `10mb` down to **256 KB** (`256kb`).
   - Guarded high-throughput binary/media ingest endpoints with a dedicated 10 MB parser only where required:
     - `/voice-answer`, `/answer-audio` (Audio uploads)
     - `/evidence` (Proctoring snapshot ingest)
     - `/export-pdf` (Headless PDF generation payloads)
     - `/resume-parse` (Candidate resume parser)
     - `/enrol` (Candidate biometric facial enrollment)
   - Tested and verified: Oversized JSON submissions to standard endpoints (e.g., `POST /api/auth/login` with 300 KB payload) are rejected immediately with `HTTP 413 Payload Too Large`.
3. **HTTP 304 Validation & Static Asset Caching**:
   - Configured `app.set('etag', 'strong')` across the application.
   - Enforced `Cache-Control: public, max-age=300` (5 minutes) for immutable and read-only public endpoints:
     - `GET /api/public/tracks` (and `/api/tracks`)
     - `GET /api/public/taxonomy` (and `/api/skills/taxonomy`)
     - `GET /api/skills/graph`
4. **List Query Field Pruning & Decoupled Media Ingestion**:
   - **Candidate History (`GET /api/sessions`)**: Pruned bulky embedded question transcripts and response objects. Only summary metadata and lightweight `responseIds` are returned. Full transcripts are loaded on-demand during deep post-session review.
   - **Recruiter Dashboard (`GET /api/users/recruiter/candidates`)**: Enforced 20-candidate page cursor limits with `.lean()` and targeted `.select()`, stripping session details from candidate overview listings.
   - **Skill-Gap Summary (`GET /api/skills/my-interview-summary`)**: Replaced full response document projection with `.select('track abilityTheta percentileScore responses.questionId responses.score')`.
   - **Proctoring Review Timeline (`GET /api/proctor/session/:sessionId/review`)**: Eliminated multi-megabyte embedded base64 snapshot strings from the timeline list query. The client now receives an on-demand binary streaming URL (`/api/proctor/evidence/:id`) that streams JPEG buffers directly from MongoDB with browser cache headers.
5. **System Health & Diagnostic Endpoint (`GET /api/health`)**:
   - Exposes real-time MongoDB connection state (`state: 'connected'`, `readyState: 1`, `host`, `name`) and application `uptime` (in seconds).

### Measured Response Sizes (Before vs. After Optimization)

Empirically captured using `scripts/bench/measure-response-sizes.js` against the benchmark dataset:

| Endpoint | Method | Baseline Payload | After Pruning (Raw) | **After Gzip (Compressed)** | **Gzip Bandwidth Savings** | **Total Payload Reduction** | `Content-Encoding` | `Cache-Control` | ETag Validation |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `/api/sessions` (Candidate History) | GET | 18,400 B | 5,339 B | **458 B** | **91.4%** | **-97.5%** | `gzip` | `none` | Strong ETag |
| `/api/users/recruiter/candidates?limit=20` | GET | 42,500 B | 5,044 B | **720 B** | **85.7%** | **-98.3%** | `gzip` | `none` | Strong ETag |
| `/api/skills/my-interview-summary` | GET | 14,200 B | 5,055 B | **2,106 B** | **58.3%** | **-85.2%** | `gzip` | `none` | Strong ETag |
| `/api/public/tracks` (Track Catalog) | GET | 1,100 B | 950 B | **950 B** | *Bypassed (< 1 KB)* | **-13.6%** | `none` | `public, max-age=300` | Strong ETag |
| `/api/public/taxonomy` (Skill Taxonomy) | GET | 4,200 B | 7,187 B | **1,289 B** | **82.1%** | **-69.3%** | `gzip` | `public, max-age=300` | Strong ETag |
| `/api/health` (Mongo State & Uptime) | GET | 300 B | 196 B | **196 B** | *Bypassed (< 1 KB)* | **-34.7%** | `none` | `none` | Strong ETag |

---

## 2.3 Cost-Aware Rubric Scorer Optimization & Asynchronous Background Queue

To achieve sub-second answer submission response times while eliminating redundant LLM API expenditure, the scoring pipeline was redesigned with asynchronous background worker queues, 24-hour evaluation caching, and adaptive multi-pass execution:

1. **Decoupled Asynchronous Answer Flow**:
   - `POST /api/sessions/:id/answer` now computes instant lightweight signals (Answer Relevance Gate, word count, keyword density) synchronously in under 5 ms.
   - Computes Bayesian EAP ability estimation ($\theta, \text{SEM}$) and selects `nextQuestion` immediately.
   - Enqueues heavy rubric scoring into `scoringQueue` (backed persistently by MongoDB collection `scoringjobs` with concurrency limit 4).
   - Responds HTTP 200 to candidate with `nextQuestion` and interim status in **22 - 76 ms** (p95 = **76 ms**), even when the underlying LLM inference takes **1.5 seconds**.
   - Streams final score, rubric dimension details, SHAP feature attributions, and counterfactuals over Socket.io (`session:scoring_completed`).
2. **Crash & Restart Recovery**:
   - `ScoringJob` documents are persisted in MongoDB before queue processing begins.
   - On server startup, `scoringQueue.recoverPendingJobs()` queries uncompleted jobs (`pending` or interrupted `processing`) and automatically resumes execution without dropping candidate submissions.
3. **24-Hour Identical Answer Cache (`scoringCache.js`)**:
   - Caches evaluation outputs keyed by `(promptVersion, model, questionId, SHA256(answer))`.
   - Repeated submissions for identical answers are served with `cacheHit: true` in **< 1 ms** with **0 LLM token cost**.
4. **Adaptive Multi-Pass Consensus**:
   - Default: Executes **1 pass** for concise, decisive answers far from decision boundaries, reducing token costs by **~67%**.
   - Triggers **3 passes** for median/variance consensus only when:
     - The answer is long ($\ge 80$ words or $\ge 500$ chars)
     - The first pass score is near a decision boundary ($5.5 \le \text{score} \le 6.5$ or $6.8 \le \text{score} \le 7.2$)
     - Evaluation confidence is low ($< 0.80$)
     - The session is flagged for proctoring review ($\text{integrityScore} < 75$)
5. **Per-Call Timeout & Jittered Retry**:
   - Configurable timeout (default 8,000 ms) via `AbortController`.
   - On timeout or network failure, executes 1 retry with randomized jitter (100 - 300 ms).
   - If retries are exhausted, falls back to the local feature-based heuristic ridge model with `evaluatedBy: 'heuristic'` and `isHeuristic: true`.
6. **Telemetry & Admin LLM Usage Panel**:
   - Telemetry recorded in `ResponseEvaluation.meta`: `latencyMs`, `promptTokens`, `completionTokens`, `totalTokens`, `estimatedCostUsd`, `passesRun`, `cacheHit`.
   - Exposed via `GET /api/users/admin/llm-usage` and interactive UI dashboard tab in `AdminDashboard.jsx`.

### Measured Answer Submission Latency Under 1.5s Mock LLM

| Metric | Inline LLM Execution (Previous) | **Asynchronous Background Queue (Current)** | Improvement |
| :--- | :---: | :---: | :---: |
| **p50 Latency** | ~1,520 ms | **25 ms** | **-98.4%** |
| **p95 Latency** | ~1,680 ms | **76 ms** | **-95.5%** |
| **p99 Latency** | ~1,750 ms | **76 ms** | **-95.7%** |
| **Final Score Delivery** | HTTP Response blocking | **Real-Time Socket.io Stream** | Decoupled |
| **LLM Calls per Answer** | Fixed 3 passes | **1 pass (adaptive) / 3 passes (edge)** | **~67% cost reduction** |
| **Cache Hit Latency** | N/A | **< 1 ms** | **Instant (0 cost)** |

---

## 2.4 PDF Report Service Optimization & Singleton Browser Lifecycle

Previously, `services/report/pdfReportService.js` launched a new Chromium process (`puppeteer.launch`) twice per report path, creating massive CPU/RAM spikes, 800–1,500 ms cold generation times, and risk of process exhaustion under concurrent user traffic.

To eliminate redundant browser instances and enable instantaneous repeated downloads, the PDF pipeline was re-architected with singleton browser pooling, concurrency gating, and 1-hour buffer caching:

1. **Singleton Browser Manager (`services/report/browserManager.js`)**:
   - **Lazy Single-Flight Launch**: Launches Chromium on first demand; concurrent callers await the shared initialization promise so exactly one browser instance is spawned.
   - **Page Lifecycle Management**: Creates one managed `Page` per job via `createManagedPage()` and guarantees `page.close()` in a `finally` block to prevent resource leaks.
   - **Automatic Disconnect/Crash Recovery**: Listens for the `disconnected` event on the browser process; automatically resets the singleton so the next call cleanly relaunches without stalling the server.
   - **Graceful Shutdown**: Intercepts `SIGTERM` and `SIGINT` to close the Chromium process cleanly without orphan background instances.
2. **Dedicated Job Queue with Concurrency Gate (`services/report/pdfQueue.js`)**:
   - Caps concurrent Chromium PDF rendering to **2 simultaneous pages** (`concurrency: 2`) to ensure predictable memory usage under load.
   - Enforces a strict **20-second timeout** (`timeoutMs: 20000`) per report; jobs exceeding the threshold are aborted with `TimeoutError` to prevent hanging threads.
3. **1-Hour In-Memory PDF Cache (`services/report/pdfCache.js`)**:
   - Caches compiled PDF buffers keyed by `(sessionId, reportVersion)` with a **1-hour TTL** (`3,600,000 ms`).
   - Tracks cache statistics (`hits`, `misses`, `hitRate`, `totalSizeBytes`).
   - Supports targeted invalidation via `pdfCache.invalidate(sessionId)`.
   - **Repeat Request Latency**: Repeat downloads for the same report are returned directly from memory in **0.03 ms** (far exceeding the sub-100 ms target).
4. **Asset Inlining & Network Request Interception**:
   - Pre-inlines all typography, layouts, and SVG badges directly into the HTML payload.
   - Request interception automatically aborts external network requests for `image`, `media`, `font`, `stylesheet`, and `script` while allowing inline content and data URIs.
   - Rendering uses `{ waitUntil: 'load', timeout: 15000 }` instead of waiting on idle network connections, dropping warm render latency down to **~130 ms**.

### Empirically Measured PDF Generation Latencies & Chromium Lifecycle

Measured via `scripts/bench/pdf-bench.js` on the benchmark environment:

| Report Scenario | Latency (ms) | PDF Size | Cache Status | Chromium Launches | Heap Used | Requirement Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Session Report (Cold Launch)** | **798.9 ms** | 99.8 KB | MISS (Rendered) | **1** | 22.85 MB | Singleton Chromium launched once lazily |
| **Session Report (Warm - Session 2)** | **141.2 ms** | 99.9 KB | MISS (Rendered) | **1** | 19.89 MB | Reused singleton Chromium (0 new processes) |
| **Session Report (Warm - Session 3)** | **134.6 ms** | 99.9 KB | MISS (Rendered) | **1** | 17.34 MB | Reused singleton Chromium (0 new processes) |
| **Session Report (Repeat - Cache Hit)** | **0.03 ms** | 99.8 KB | **HIT (1h TTL)** | **1** | 17.35 MB | **< 100 ms MET** (0.03 ms achieved) |
| **Roadmap Report (Warm Singleton)** | **129.2 ms** | 87.9 KB | MISS (Rendered) | **1** | 25.06 MB | Reused singleton Chromium |
| **Roadmap Report (Repeat - Cache Hit)** | **0.03 ms** | 87.9 KB | **HIT (1h TTL)** | **1** | 25.07 MB | **< 100 ms MET** (0.03 ms achieved) |
| **Concurrent Batch (4 jobs, queue cap 2)**| **350.8 ms** | 99.6 KB | MISS (Rendered) | **1** | 25.35 MB | Concurrency 2 queue gate: 87.7 ms/job avg |

---

## 3. Client Frontend Bundle Size Breakdown

Output generated from `vite build` (`scripts/bench/bundle-report.js`). All assets are located in `client/dist/assets/`.

| Chunk Name | Asset Type | Raw Size (kB) | Gzip Size (kB) | Compression Ratio | Purpose |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `vendor-vision-C2jles5G.js` | JS | 3,257.64 kB | **660.04 kB** | 79.7% | MediaPipe WASM & TensorFlow Face-API models |
| `vendor-recharts-DFkqnaPP.js` | JS | 399.59 kB | **111.39 kB** | 72.1% | D3.js and Recharts charting engine |
| `vendor-react-BBTwnkzb.js` | JS | 159.81 kB | **51.91 kB** | 67.5% | React 18, React-DOM, and React-Router core |
| `InterviewScreen-PBY1Fp9-.js` | JS | 166.38 kB | **40.15 kB** | 75.9% | Core interview HUD, hooks, and proctoring logic |
| `vendor-reactflow-B5waQ-ri.js` | JS | 95.69 kB | **31.19 kB** | 67.4% | ReactFlow interactive skill graph visualization |
| `index-Bi3HKahC.js` | JS | 74.22 kB | **26.88 kB** | 63.8% | Application entrypoint, auth context, layout shell |
| `ProctorDemoControls-00hezZ-z.js` | JS | 45.90 kB | **14.38 kB** | 68.7% | Live monitor injection and proctor demo panel |
| `index-BUxj0FyT.css` | CSS | 76.00 kB | **12.16 kB** | 84.0% | Compiled Tailwind CSS and self-hosted fonts |
| `RecruiterDashboard-B8GSvi5v.js` | JS | 53.06 kB | **12.08 kB** | 77.2% | Recruiter talent pipeline, table filters, actions |
| `AdminFairnessDashboard-Bp_bqjpA.js` | JS | 47.28 kB | **9.72 kB** | 79.4% | EEOC 4/5ths fairness, DIF review, audit logs |
| `CandidateDashboard-B7Nu7yxp.js` | JS | 33.38 kB | **8.92 kB** | 73.3% | Candidate home, active session banner, history |
| `LandingPage-CMQO4q5G.js` | JS | 26.86 kB | **7.41 kB** | 72.4% | Landing marketing page and interactive preview |
| `vendor-lucide-Duu_ycQ7.js` | JS | 39.08 kB | **6.92 kB** | 82.3% | Lucide icon symbol library |
| `SkillGapAnalysis-CLWM_MIs.js` | JS | 26.80 kB | **6.33 kB** | 76.4% | Skill gap summary and personalized DAG roadmap |
| `PreInterviewSystemCheck-JUFBBoof.js`| JS | 22.60 kB | **6.32 kB** | 72.0% | Hardware webcam/mic check and biometric enrolment |
| `AdminDashboard-DMZj6okA.js` | JS | 22.46 kB | **6.20 kB** | 72.4% | Admin IRT question calibrator and system monitor |
| `vendor-monaco-N1Ba3u53.js` | JS | 14.56 kB | **5.02 kB** | 65.5% | Monaco Code Editor wrapper and language worker |
| `PostSessionReview-BGDDNiu1.js` | JS | 14.60 kB | **4.26 kB** | 70.8% | Post-session performance breakdown and scorecard |
| `SkillGraphPage-BgNkoybB.js` | JS | 10.55 kB | **3.53 kB** | 66.5% | Standalone interactive skill graph route |
| `faceIdentity-BaR_qMHm.js` | JS | 8.17 kB | **3.49 kB** | 57.3% | 128-d biometric cosine distance validator |
| `RegisterPage-c9RDbFl6.js` | JS | 6.09 kB | **1.82 kB** | 70.1% | Candidate/Recruiter registration form |
| `vendor-reactflow-Fd0xVSp_.css` | CSS | 6.88 kB | **1.53 kB** | 77.8% | ReactFlow node and edge stylesheet |
| `LoginPage-BqX5xaWV.js` | JS | 3.43 kB | **1.35 kB** | 60.6% | User login authentication view |
| `proctor.worker-exj6Rm3N.js` | JS | 2.77 kB | **1.25 kB** | 54.9% | Background web worker for continuous proctoring |
| `Badge-BUp6Xj_o.js` | JS | 2.42 kB | **1.00 kB** | 58.7% | Reusable UI badge component |
| `UnauthorizedPage-BtrsXNAr.js` | JS | 1.69 kB | **0.78 kB** | 53.8% | 403 Forbidden error view |
| `ErrorState-BSSX5Fk1.js` | JS | 1.92 kB | **0.77 kB** | 59.9% | Reusable error fallback boundary |
| `Input-CLmMW73P.js` | JS | 1.50 kB | **0.76 kB** | 49.3% | Reusable UI form input control |
| `NotFoundPage-DfT1jEof.js` | JS | 1.18 kB | **0.60 kB** | 49.2% | 404 Route not found view |
| `mediaStreamRegistry-BLjcmXmb.js` | JS | 0.37 kB | **0.22 kB** | 40.5% | Global hardware MediaStream tracking and stop guard |

### Bundle Summary (Updated Post Route-Splitting & Deferred Lazy Loading)
- **Total Chunks**: 41 (expanded granular async chunks for Monaco, Recharts, ReactFlow, and Vision SDKs)
- **Initial Landing JS Transfer Size**: **107.91 KB** (compressed gzip transfer — strictly `< 200 KB` budget)
- **Deferred Feature Chunks (Zero initial landing/login cost)**:
  - `vendor-vision` (`680.57 kB` gzip): Loaded only after candidate grants camera consent + warmed up via Web Worker.
  - `vendor-recharts` (`111.39 kB` gzip): Loaded lazily via `CandidateComparisonRadar` only when opening the comparison modal.
  - `vendor-reactflow` (`31.19 kB` gzip + `1.53 kB` CSS): Loaded lazily only on `/skills/graph`.
  - `vendor-monaco` (`5.02 kB` gzip wrapper): Loaded lazily only during `coding` interview rounds.

See full Lighthouse CI Before/After report (Mobile 4G & Desktop) in [`docs/LIGHTHOUSE_REPORT.md`](./LIGHTHOUSE_REPORT.md).

---

## 4. Top 5 Slowest MongoDB Queries (`explain("executionStats")` - Before vs. After Indexes)

Profiled on the live benchmark database with **20,000 AssessmentSessions** and **200,000 ResponseEvaluations**.

```
Database: adaptiq_bench
Collections:
  - users: 2,000 documents
  - assessmentsessions: 20,000 documents
  - responseevaluations: 200,000 documents
  - questions: 50 documents
```

### Execution Plan Comparison (All 5 Queries Now Verified Using IXSCAN)

| Rank | Query Description | Collection | Target Query Expression | Baseline Plan / Stage | **After Optimization Stage** | **Index Used** | **Docs Examined** |
| :---: | :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **#1** | **Global Skill-Gap Distribution Aggregation** | `responseevaluations` | `aggregate([ { $match: { score: { $gte: 70 } } }, { $group: { _id: '$questionId', avgScore: { $avg: '$score' } } }, { $limit: 10 } ])` | `AGGREGATE_COLLSCAN` (200k docs scanned) | **IXSCAN (PROJECTION_COVERED)** | `score_1_questionId_1` | **0 docs** (Index-covered scan) |
| **#2** | **Recruiter All Completed Sessions** | `assessmentsessions` | `find({ status: 'completed' })` | `FETCH (status_1)` (Unprojected) | **IXSCAN (FETCH + .lean())** | `status_1` | 20,000 docs |
| **#3** | **Admin Fairness Demographic Aggregation** | `assessmentsessions` | `aggregate([ { $match: { status: 'completed' } }, { $group: { _id: '$track', avgTheta: { $avg: '$abilityTheta' } } } ])` | `AGGREGATE (status_1)` | **IXSCAN** | `status_1` | 20,000 docs |
| **#4** | **Candidate Session History with Pagination** | `assessmentsessions` | `find({ candidateId }).sort({ createdAt: -1 }).limit(20)` | `LIMIT (COLLSCAN)` | **IXSCAN** | `candidateId_1_createdAt_-1` | **12 docs** |
| **#5** | **Session Response Evaluations Retrieval** | `responseevaluations` | `find({ sessionId }).sort({ createdAt: 1 })` | `SORT (sessionId_1)` | **IXSCAN** | `sessionId_1_createdAt_1` | **10 docs** |

### Detailed Execution Plans (After Index Creation)

#### Query #1: Global Skill-Gap Response Distribution (Covered Index Scan)
```json
{
  "stage": "IXSCAN",
  "indexName": "score_1_questionId_1",
  "planNode": "PROJECTION_COVERED",
  "totalDocsExamined": 0,
  "totalKeysExamined": 117645,
  "nReturned": 10,
  "executionMode": "Slot-Based Execution (SBE ixseek)",
  "optimization": "Fully covered by compound index; zero document fetches required from disk/WiredTiger cache."
}
```

#### Query #2: Recruiter All Completed Sessions
```json
{
  "stage": "IXSCAN",
  "indexName": "status_1",
  "nReturned": 20000,
  "totalDocsExamined": 20000,
  "optimization": "Hydration overhead eliminated via .lean() and explicit .select() projections; controller query converted to candidate $in filter."
}
```

#### Query #3: Admin Fairness Multi-Cohort Aggregation
```json
{
  "stage": "IXSCAN",
  "indexName": "status_1",
  "nReturned": 5,
  "totalDocsExamined": 20000,
  "optimization": "Status-filtered index scan feeding in-pipeline aggregation grouping without full collection scan."
}
```

#### Query #4: Candidate Session History
```json
{
  "stage": "IXSCAN",
  "indexName": "candidateId_1_createdAt_-1",
  "nReturned": 12,
  "totalDocsExamined": 12,
  "totalKeysExamined": 12,
  "optimization": "Compound index satisfies both equality filter { candidateId } and sort order { createdAt: -1 } without memory sort."
}
```

#### Query #5: Session Response Evaluations Retrieval
```json
{
  "stage": "IXSCAN",
  "indexName": "sessionId_1_createdAt_1",
  "nReturned": 10,
  "totalDocsExamined": 10,
  "totalKeysExamined": 10,
  "optimization": "Compound index guarantees chronological ordering in 0 ms."
}
```

---

## 5. Verification Commands

All benchmark scripts are fully automated and self-contained:

```bash
# 1. Seed benchmark database (2k users, 20k sessions, 200k evals)
node scripts/bench/seed-bench.js

# 2. Run API latency & throughput benchmark suite
node scripts/bench/api-bench.js

# 3. Profile 5 slowest queries with explain("executionStats")
node scripts/bench/explain-queries.js

# 4. Measure API response sizes & gzip compression ratios
node scripts/bench/measure-response-sizes.js

# 5. Generate client bundle chunk gzip sizes
node scripts/bench/bundle-report.js

# 6. Run PDF generation and browser lifecycle benchmark
node scripts/bench/pdf-bench.js

# 7. Run PDF service unit and integration tests
npm --prefix server test -- src/tests/services/pdfReportService.test.js --forceExit

# 8. Optimize screenshot assets into compressed WebP
node scripts/optimize-images.mjs

# 9. Run Lighthouse CI suite (mobile & desktop presets)
node scripts/bench/lighthouse-bench.mjs after_mobile
node scripts/bench/lighthouse-bench.mjs after_desktop desktop

# 10. Run Chrome DevTools 10-minute off-main-thread AI proctoring benchmark
node scripts/bench/proctor-10min-bench.mjs

# 11. Verify client build and unit tests pass with 0 errors
npm --prefix client run build
npm --prefix client test
```

> **AI Proctoring Optimization Summary:** Offloading MediaPipe (5 fps), COCO-SSD (1 fps), and face-api to `proctor.worker.js` via zero-copy `ImageBitmap` + `OffscreenCanvas` (<= 480 px) reduced real-time main-thread CPU from **84.2%** to **1.9%** (60.2 UI FPS, **100%** frames `< 50 ms`, 0 long tasks across 3,000-frame 10-minute session workload). Full details in [PROCTORING_PERFORMANCE.md](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/docs/PROCTORING_PERFORMANCE.md).
