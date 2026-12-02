# AdaptIQ 200-VU Load Test Report

This document records the measured performance, error rate, bottlenecks uncovered, and fixes verified during 200-virtual-user load testing using Grafana `k6` (`scripts/load/k6-interview.js`).

---

## Test Environment & Scenario

- **Tool**: Grafana `k6` `v0.55.0`
- **Script**: [k6-interview.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/scripts/load/k6-interview.js)
- **Peak Concurrency**: `200 VUs` (`0 -> 50` over 10s, `50 -> 200` over 15s, hold `200 VUs` for 25s, ramp down 10s)
- **Server Mode**: Single Node.js v20 process (`BENCHMARK=true`, `USE_MEMORY_DB=true` in-process `MongoMemoryServer`, `MOCK_LLM_DELAY_MS=50`, `UV_THREADPOOL_SIZE=16`) running on the same Windows host as the `k6` load generator
- **Per-Iteration Flow**:
  1. `POST /api/auth/register` (once per VU -> 200 unique accounts, `bcrypt` 10 rounds)
  2. `POST /api/sessions/start` (`track: "fullstack"`)
  3. `POST /api/sessions/:id/answer` x 3 adaptive questions (triggers quality checks, EAP ability update, next question selection, and background `ScoringQueue` LLM passes)
  4. `POST /api/sessions/:id/finish`
  5. `GET /api/sessions/:id/comprehensive-feedback`

---

## Results Summary (Before vs. After Fixes)

| Metric | Initial Baseline Run | Intermediate Run (Query/Cache Fixes) | Final Tuned Run (Keep-Alive + Dedupe) |
| :--- | :---: | :---: | :---: |
| **Peak Virtual Users** | 200 | 200 | **200** |
| **Total HTTP Requests** | 1,773 (`27.01 req/s`) | 2,449 (`39.03 req/s`) | **2,366 (`37.63 req/s`)** |
| **Completed Interview Flows** | 254 (`3.87/s`) | 378 (`6.02/s`) | **361 (`5.74/s`)** |
| **HTTP Error Rate (`http_req_failed`)** | 0.05% (1 / 1,773) | 0.57% (14 / 2,449) | **0.00% (0 / 2,366)** |
| **Flow Failure Rate** | — | 3.19% (12 / 376) | **0.00% (0 / 361)** |
| **Checks Passed** | 99.91% (2,279 / 2,281) | 99.47% (3,011 / 3,027) | **100.00% (2,927 / 2,927)** |
| **`http_req_duration` p50 (Median)** | 4.08 s | 2.22 s | **2.24 s** |
| **`http_req_duration` p90** | 11.88 s | 8.19 s | **7.74 s** |
| **`http_req_duration` p95** | 18.19 s | 15.76 s | **17.79 s** |
| **`adaptiq_start_duration` p50 / p95** | 2.92 s / 6.14 s | 1.64 s / 6.41 s | **1.77 s / 6.07 s** |
| **`adaptiq_answer_duration` p50 / p95** | 5.02 s / 11.32 s | 2.42 s / 8.80 s | **2.48 s / 9.52 s** |
| **`adaptiq_report_duration` p50 / p95** | 1.78 s / 4.16 s | 1.48 s / 3.44 s | **1.43 s / 4.91 s** |

---

## Failures Uncovered & Fixes Applied

1. **`ReviewQueueItem` Validation Failure Under Load**
   - **Symptom**: Open-ended answers below the confidence threshold logged `ReviewQueueItem validation failed: candidateId: Path 'candidateId' is required`.
   - **Fix**: Updated `submitAnswer` in [answer.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/server/src/controllers/session/answer.js) to pass `session.candidateId || session.userId || req.user?.id || req.user?._id`.

2. **Redundant Per-Request DB Lookups & Document Hydration**
   - **Symptom**: `authenticate` hydrated full `User` Mongoose documents (including `profile.resumeText` and `refreshTokens` arrays) on every request, and `submitAnswer` executed an extra uncached `Question.findById` per answer plus duplicate `evaluateAnswerQualityChecks` calls.
   - **Fix**:
     - Added minimal `.select('_id id name email role demographicGroup').lean()` in [auth.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/server/src/middleware/auth.js).
     - Resolved submitted questions directly from cached `getOrSeedQuestionPool(session.track)` in [answer.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/server/src/controllers/session/answer.js), reusing `precomputedQualityChecks` instead of evaluating twice.
     - Added `.lean()` read path in `getComprehensiveSessionFeedback` ([evaluation.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/server/src/controllers/session/evaluation.js)) and raised Mongoose `maxPoolSize: 100, minPoolSize: 10` in [db.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/server/src/config/db.js).
     - **Impact**: Median `/answer` latency dropped from `5.02 s` to `2.48 s`, median `/start` dropped from `2.92 s` to `1.77 s`, and overall throughput increased by ~39%.

3. **TCP Socket Drops (`wsarecv: An existing connection was forcibly closed by the remote host`)**
   - **Symptom**: 14 HTTP requests (`0.57%`) aborted at peak 200-VU queue depth when Node's default 5s `keepAliveTimeout` closed pooled connections concurrently with `k6` reuse.
   - **Fix**: Configured `server.keepAliveTimeout = 65000`, `server.headersTimeout = 66000`, `server.requestTimeout = 30000`, and TCP `backlog = 2048` in [server.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/server/src/server.js).
   - **Impact**: Eliminated all socket drops (`0.00%` HTTP failure rate, `0` failed flows across all 361 full interviews).

---

## Bottleneck Analysis & Production Scaling Notes

In the final single-process test (`0.00%` error rate, 2,927/2,927 checks passing), `http_req_duration` crossed the strict `p(95) < 2000ms` budget (`17.79 s` p95 overall; `9.52 s` p95 on `/answer`) due to:
1. All 200 VUs simultaneously executing `POST /api/auth/register` (`bcrypt` cost factor 10) during the 25-second ramp-up on one `Node.js` event loop / `libuv` pool.
2. Co-located in-process `MongoMemoryServer`, background `ScoringQueue` workers (`concurrency: 4`), and `k6` load generation sharing the same single host machine.

For horizontal production scaling beyond ~40 req/s per instance, deploy multiple `app` replicas behind a load balancer with `REDIS_URL` enabled (`docker compose --profile redis up -d`) so `poolCache` and horizontal stateless JWT sessions scale linearly across CPU cores.
