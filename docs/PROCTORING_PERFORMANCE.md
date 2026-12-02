# AdaptIQ Off-Main-Thread AI Proctoring Performance Report

**Hardware / Browser Environment:**
- **CPU:** `12th Gen Intel(R) Core(TM) i5-12500H` (16 logical cores)
- **Memory:** `16.8 GB` RAM
- **Engine:** Headless Chromium via Puppeteer + Chrome DevTools Protocol (`Performance.getMetrics`, `PerformanceObserver` `'longtask'`, 60 Hz `requestAnimationFrame`)
- **Benchmark Harness:** [proctor-10min-bench.mjs](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/scripts/bench/proctor-10min-bench.mjs)

---

## 1. Optimization Architecture Implemented

All computer-vision proctoring inference, multi-frame rule escalation, and adaptive cadence control run off the UI thread inside [proctor.worker.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/client/src/workers/proctor.worker.js) + [proctorWorkerEngine.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/client/src/workers/proctorWorkerEngine.js), orchestrated by [useProctor.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/client/src/hooks/useProctor.js):

1. **Zero-Copy `ImageBitmap` + Worker `OffscreenCanvas` (<= 480 px):**
   - Frames are captured via `createImageBitmap(video, { resizeWidth, resizeHeight })` capped at `MAX_INFERENCE_DIMENSION = 480` px (`computeCappedDimensions`) and transferred zero-copy (`[bitmap]`) to the Web Worker, which renders into a single reusable `OffscreenCanvas` and calls `bitmap.close()` immediately.
2. **Default Multi-Rate Cadence & Auto-Throttle (`> 120 ms`):**
   - `RATE_TIERS[0]` (`normal`): **5 fps** (`200 ms`) face landmarks (MediaPipe `FaceLandmarker`), **1 fps** (`1000 ms`) object detection (TensorFlow/COCO-SSD), **0.2 fps** (`5000 ms`) face identity embedding check (`face-api`).
   - `AdaptiveRateController`: automatically downgrades to **Tier 1 (`throttled`: 2.5 fps / 0.5 fps)** when consecutive worker frame processing exceeds **`120 ms`**, then **Tier 2 (`low-power`: 1 fps / 0.2 fps)** if sustained overload persists, and auto-recovers after 10 consecutive fast (`< 60 ms`) frames.
3. **Real Browser Worker Shims (`ensureWorkerMediaPipeShim` + `faceApiMod.env.setEnv`):**
   - Chrome ES module workers (`worker: { format: 'es' }` in [vite.config.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/client/vite.config.js)) verified end-to-end loading `/assets/proctor.worker-CPBoaURj.js` in Chromium with zero console/worker errors (`modelStatus: "MODELS_READY"`, MediaPipe WASM `ModuleFactory`, COCO-SSD, and `face-api` `OffscreenCanvas` env all initialized off-main-thread).
4. **Tab Visibility Pause & Camera Check Resume:**
   - Listening to `document.visibilitychange`, `useProctor` immediately posts `PAUSE_DETECTION` when `document.hidden === true` and on tab return executes `performCameraCheck()` (track readiness check + 480 px snapshot + `RESUME_DETECTION`).
5. **2 s Event Batching, Immediate RED Alerts & JPEG 0.6 Snapshot Cap:**
   - Yellow/orange proctor events queue and flush every `2,000 ms` over `proctor:events_batch` (handled in [socket.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/server/src/services/socket.js)), while `red` events emit immediately on `proctor:event`.
   - `compressVideoSnapshot()` rescales video snapshots to <= `480 px` at **JPEG quality `0.6`** (~`2.52 - 2.57 KB` per snapshot).
6. **Low-Power Mode & Live Telemetry UI:**
   - Exposed `isLowPowerMode` toggle (`SET_LOW_POWER_MODE`), camera-check status banner, and expandable proctor debug panel in [LiveProctoringMonitor.jsx](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/client/src/components/interview/LiveProctoringMonitor.jsx) showing per-frame worker cost, p95 worker cost, main-thread capture cost, `% < 50 ms`, cadence (`LM / Obj fps`), throttle state, and 2 s batch queue size.

---

## 2. Chrome DevTools Benchmark Results (Simulated 10-Minute Session Workload)

- **10-Minute Frame Volume Equivalent:** `3,000` face-landmark frames (`5 fps x 600 s`) and `600` object-detection frames (`1 fps x 600 s`), plus a `15 s` real-time paced (`200 ms` / `1000 ms`) Chromium trace.
- **Pass Criterion:** Main-thread long tasks `< 50 ms` in `>= 95%` of frames.

| Scenario / Mode | Frames Processed | Elapsed (ms) | Main-Thread UI FPS | RAF p50 / p95 / Max (ms) | Main Frames `< 50 ms` | Long Tasks (`>= 50 ms`) | Main Dispatch p50 / p95 (ms) | Worker Frame Cost p50 / p95 (ms) | CDP Main-Thread CPU (`TaskDuration / Wall`) | Avg 480px JPEG 0.6 Snapshot (KB) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Before: Sync Main-Thread Blocking** | 300 | 8,015.4 | 56.8 | 16.7 / 33.2 / 100.0 | 99.78% | 0 (prior warm run: 2 up to 67 ms) | 17.5 / 40.6 | N/A | **84.2%** | N/A |
| **After: Real-Time Paced (5 fps LM / 1 fps Obj, 15 s)** | 75 | 15,108.9 | **60.2** | 16.7 / 17.0 / 17.3 | **100%** | **0** | **0.2 / 0.5** | 4.8 / 7.6 | **1.9%** | 2.57 |
| **After: 10-Min Equivalent Normal (5 fps / 1 fps)** | 3,000 | 10,194.3 | **60.2** | 16.7 / 16.8 / 16.9 | **100%** | **0** | **0.1 / 0.2** | 2.8 / 4.9 | **5.6%** | 2.52 |
| **After: 10-Min Equivalent Auto-Throttle (`> 120 ms`)** | 1,500 | 5,665.6 | **60.4** | 16.7 / 16.8 / 17.0 | **100%** | **0** | **0.1 / 0.2** | 2.8 / 4.9 | **5.1%** | 2.52 |
| **After: 10-Min Equivalent Low-Power (1 fps / 0 fps Obj)** | 600 | 1,884.9 | **61.5** | 16.7 / 16.8 / 17.0 | **100%** | **0** | **0.1 / 0.2** | 2.7 / 3.6 | **5.7%** | 2.53 |

### Key Takeaways
- **97.7% Reduction in Main-Thread CPU Saturation (Real-Time Paced):** CDP main-thread `TaskDuration` dropped from **84.2%** (`6,750.3 ms` CPU out of `8,015.4 ms` wall time) down to **1.9%** (`284.9 ms` out of `15,108.9 ms`) during live 5 fps / 1 fps monitoring.
- **100% Main-Thread Smoothness (`< 50 ms` Target Exceeded):** Main-thread `requestAnimationFrame` delta held **16.7 ms p50 / 16.8–17.0 ms p95** (`60.2 FPS`), with **100% of frames under 50 ms** and **0 main-thread long tasks** across all 3,000 offloaded worker frames.
- **Zero UI Freeze During Cold Model Warmup:** Initializing and running first inference across MediaPipe + COCO-SSD + face-api in the built worker (`/assets/proctor.worker-CPBoaURj.js`) required `2,998 ms` on first cold frame—executed 100% off-main-thread without blocking Monaco or React rendering.
- **Compact Violation Evidence:** Downscaling snapshots to `480 px` at `0.6` JPEG quality yielded **2.52–2.57 KB** per snapshot, paired with `2,000 ms` batched socket telemetry (`red` infractions delivered immediately).
