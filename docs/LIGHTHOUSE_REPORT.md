# AdaptIQ Lighthouse CI & Frontend Optimization Report

This document records empirical **before** and **after** Lighthouse CI audits across the core entry routes (`Landing`, `Login`, and `Dashboard`), alongside client bundle chunk audits, lazy-loading gates, and WebP/image compression metrics.

All audits were executed reproducibly using [`scripts/bench/lighthouse-bench.mjs`](../scripts/bench/lighthouse-bench.mjs) against production builds (`client/dist`) with gzip compression enabled.

---

## 1. Lighthouse CI Results — Mobile 4G (Default CI Preset)

*Preset: Lighthouse v12 default mobile emulation (simulated 4G throttling, 4x CPU slowdown).*

| Route | Phase | Performance Score | FCP (ms) | LCP (ms) | TBT (ms) | CLS | Initial JS Transfer (KB) | Target Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Landing** (`/`) | Before | 95 | 756 | 2,905 | 76 | 0.0001 | 96.65 KB | — |
| **Landing** (`/`) | **After** | **94** | **755** | 3,083 | **7** (-90.8%) | **0.0001** | **107.91 KB** | **Perf >= 90 MET • JS < 200 KB MET** |
| **Login** (`/login`) | Before | 97 | 756 | 2,559 | 0 | 0.0001 | 88.29 KB | — |
| **Login** (`/login`) | **After** | **96** | **755** | 2,707 | **0** | **0.0001** | **99.35 KB** | **Perf >= 90 MET** |
| **Dashboard** (`/candidate/dashboard`) | Before | 98 | 610 | 1,455 | 181 | 0 | 13.16 KB (cached vendor) | — |
| **Dashboard** (`/candidate/dashboard`) | **After** | **100** | **610** | **1,286** (-11.6%) | **65** (-64.1%) | **0** | **13.23 KB** (cached vendor) | **100/100 Performance** |

> [!NOTE]
> Initial JS transferred on Landing (`107.91 KB` across React core, router, Lucide, TanStack Query, app shell, and Landing page chunk) remains strictly **below the 200 KB gzip threshold** (`92.09 KB` under budget). Heavy modules (`vendor-vision` at `680.57 KB` gzip, `vendor-recharts` at `111.39 KB` gzip, `vendor-reactflow` at `31.19 KB` gzip, and `vendor-monaco` at `5.02 KB` gzip + worker) are completely excluded from first load.

---

## 2. Lighthouse CI Results — Desktop CI Preset

*Preset: Lighthouse desktop emulation (1350x940, 10 Mbps broadband, 1x CPU).*

| Route | Phase | Performance Score | FCP (ms) | LCP (ms) | TBT (ms) | CLS | Initial JS Transfer (KB) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Landing** (`/`) | Before | 100 | 128 | 227 | 0 | 0.0005 | 96.65 KB |
| **Landing** (`/`) | **After** | **100** | **103** (-19.5%) | **188** (-17.2%) | **0** | **0.0005** | **107.91 KB** |
| **Login** (`/login`) | Before | 100 | 139 | 168 | 0 | 0.0002 | 88.29 KB |
| **Login** (`/login`) | **After** | **100** | **122** (-12.2%) | **167** | **0** | **0.0002** | **99.35 KB** |
| **Dashboard** (`/candidate/dashboard`) | Before | 100 | 93 | 259 | 0 | 0 | 13.16 KB |
| **Dashboard** (`/candidate/dashboard`) | **After** | **100** | **78** (-16.1%) | **172** (-33.6%) | **0** | **0** | **13.23 KB** |

---

## 3. Lazy-Loading, Consent-Gated Vision, Virtualization & Caching Architecture

1. **Consent-Gated & Web Worker-Warmed Vision Stack** (`PreInterviewSystemCheck.jsx`, `hooks/useProctor.js`, `workers/proctor.worker.js`):
   - Converted static `@mediapipe/tasks-vision`, `@tensorflow/tfjs`, `@tensorflow-models/coco-ssd`, and `@vladmandic/face-api` imports into dynamic `import()` calls inside `faceLandmarker.js`, `objectDetector.js`, and `faceIdentity.js`.
   - Vision SDK chunks (`vendor-vision`, `680.57 KB` gzip) are **only downloaded and initialized after the candidate explicitly grants camera/proctoring consent**.
   - On consent grant, `proctor.worker.js` receives `WARMUP_VISION_MODELS` to prefetch `.task` binaries and JSON weight manifests off the main thread.
2. **Feature-Level Lazy Splitting Inside Routes**:
   - **Monaco Editor** (`InterviewQuestionCard.jsx`): `MonacoCodeEditor` (`vendor-monaco`) is dynamically imported only when `currentQuestion.roundType === 'coding'`. Non-coding rounds (MCQ, technical, behavioral) never fetch Monaco.
   - **Recharts** (`RecruiterDashboard.jsx`): Extracted `CandidateComparisonRadar` (`React.memo` + `useMemo`) loaded via `React.lazy()` only when opening the side-by-side comparison modal (`111.39 KB` gzip deferred).
   - **React Flow** (`SkillGraphPage.jsx`): Extracted `SkillGraphCanvas` (`React.memo` + `useCallback`) wrapped in `React.lazy()`.
   - **Demo & Completion Overlays** (`InterviewScreen.jsx`): Lazy-loaded `ProctorDemoControls` (shrinking main shell by ~14 KB gzip) and `InterviewCompletedView`.
3. **List Virtualization (`react-window` v2.5.4)**:
   - `RecruiterLiveMonitor.jsx`: Virtualized candidate monitoring grid rows via `<List rowComponent={MonitorSessionRow}>` with responsive column grouping.
   - `AdminFairnessDashboard.jsx`: Virtualized the Human Review Queue via `<List rowComponent={ReviewQueueRow}>`.
   - `AdminDashboard.jsx`: Virtualized the Question Approval Queue via `<List rowComponent={ApprovalQueueRow}>`.
4. **TanStack Query Caching & Request Deduplication** (`client/src/lib/queryClient.js`):
   - Enabled stale-while-revalidate caching (`staleTime: 60s`, `gcTime: 10m`) and automatic concurrent request deduplication across `LandingPage`, `CandidateDashboard`, `RecruiterDashboard`, `RecruiterLiveMonitor`, `AdminDashboard`, `AdminFairnessDashboard`, and `SkillGraphPage`.
5. **Images, Fonts & Network Optimization**:
   - Generated compressed `1200x750` WebP screenshots (`27.14–30.59 KB` per asset) via [`scripts/optimize-images.mjs`](../scripts/optimize-images.mjs) wrapped in `<picture>` with explicit `width`/`height` (`1200x750`), `aspect-[16/10]`, `loading="lazy"`, and `decoding="async"`.
   - Added explicit `width`/`height` on `MascotRobot` SVG (`460x460`) and `PostSessionReview` snapshots (`640x360`).
   - Added `<link rel="preconnect">` and `<link rel="dns-prefetch">` for the API origin in `client/index.html` (with dynamic origin substitution via `vite.config.js`).
   - Scoped `@fontsource/inter` and `@fontsource/outfit` imports to `latin-*.css` subsets, eliminating ~50 unused font binaries.
