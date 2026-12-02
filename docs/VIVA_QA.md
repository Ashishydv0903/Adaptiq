# AdaptIQ Viva Voce Questions & Answers (40 Q&A)

Comprehensive technical defence reference grounded in verified code paths, formulas, and benchmark artifacts ([CAT_VALIDATION.md](./CAT_VALIDATION.md), [PERFORMANCE_BASELINE.md](./PERFORMANCE_BASELINE.md), [PROCTORING_PERFORMANCE.md](./PROCTORING_PERFORMANCE.md), [LOAD_TEST.md](./LOAD_TEST.md)).

---

## Section A: Psychometrics, 3PL IRT & Computerized Adaptive Testing (Q1–Q10)

### 1. Why does AdaptIQ use 3PL Item Response Theory instead of Classical Test Theory (percentage scoring)?
Percentage scoring depends on which specific questions a candidate received: an easy 80% is not comparable to a hard 80%. **3PL IRT** estimates candidate latent ability $\theta \in [-4, +4]$ on a common scale invariant to the exact item subset, adjusting for item difficulty $b$, discrimination $a$, and pseudo-guessing $c$.

### 2. Write the 3PL Item Characteristic Curve formula used in AdaptIQ.
$$P_i(\theta) = c_i + \frac{1 - c_i}{1 + e^{-a_i(\theta - b_i)}}$$
Implemented in `server/src/ml/irt.js` (`calculateProbability`), where $a \in [0.3, 3.0]$, $b \in [-4.0, +4.0]$, and $c = 0.25$ for 4-option MCQs or $c = 0$ for open-ended/coding items.

### 3. How does AdaptIQ select the next adaptive question?
By maximizing **Fisher Item Information** around current ability $\hat{\theta}$:
$$I_i(\theta) = a_i^2 \frac{(P_i(\theta) - c_i)^2}{(1 - c_i)^2} \frac{1 - P_i(\theta)}{P_i(\theta)}$$
To avoid over-exposing top questions, `selectNextQuestion` combines Sympson-Hetter exposure control ($k_{\max} = 0.25$) with soft randomization over top candidates for the first 3 items.

### 4. Why does AdaptIQ estimate $\theta$ with 41-point EAP quadrature instead of Maximum Likelihood (MLE)?
MLE diverges to $\pm\infty$ when all answers so far are right or wrong (early-interview edge cases). **Expected A Posteriori (EAP)** integrates over a 41-point $N(0,1)$ prior grid across $[-4, +4]$, always yielding a finite estimate $\hat{\theta}_{\text{EAP}}$ and posterior Standard Error $SE(\hat{\theta})$ right from question 1.

### 5. What is the adaptive test stopping criterion?
Controlled by `shouldStopAdaptiveTest`: minimum **5 questions**, maximum **20 questions**, stopping early as soon as measurement precision reaches **$SE(\hat{\theta}) \le 0.30$**.

### 6. How did AdaptIQ validate CAT empirically against fixed random testing?
In `scripts/sim/cat-vs-random.js` across **1,000 simulated candidates** stratified uniformly across $\theta \in [-2.5, +2.5]$ (`200` per career track across 5 tracks):
- **Random Fixed-20 (420 items):** RMSE `0.4081`, mean length `20`, early $SE \le 0.30$ stop rate **`0%`**.
- **Adaptive CAT (420 items):** RMSE **`0.3093`**, mean length **`17.42`**, and **`74.8%`** of candidates met $SE(\hat{\theta}) \le 0.30$ early.

### 7. What happened when the item bank was skewed (176 items, 113 hard/expert) vs balanced (420 items)?
With the skewed 176-item pool, only **`16.5%`** reached $SE \le 0.30$, and candidates in the `Very Weak [-2.5, -1.5)` band suffered positive prior-pull bias of **`+0.5253`** (RMSE `0.6493`). Expanding each of the 5 tracks to **84 items** (**420 total**) balanced across difficulty strata cut `Very Weak` bias to **`+0.1790`** (RMSE **`0.3321`**) and raised $SE \le 0.30$ convergence to **`74.8%`**.

### 8. Are the 420 question difficulty parameters calibrated on real human examinees?
All **420 / 420** active items currently start with expert initial estimates (`calibration.status = 'expert_estimate'`, **0 / 420** empirically calibrated on live production data yet), and docs explicitly state this provenance. Real-data recalibration runs via `npm run calibrate` or the Admin IRT Calibration panel.

### 9. How does empirical IRT calibration work (`server/src/ml/calibration.js`)?
It implements **2PL Marginal Maximum Likelihood Estimation via EM (MMLE/EM)** using 41-point $N(0,1)$ quadrature (`maxIter = 50`, convergence tolerance `1e-4`, bounds $a \in [0.3, 3]$, $b \in [-4, 4]$, $c$ fixed per item type: `0.25` MCQ / `0` otherwise). Minimum data guards enforce **`>= 200` responders** and **`>= 30` responses per item**, compute $SE(a)$, $SE(b)$, Infit/Outfit, and Pearson $S\text{-}X^2$, and require **manual Admin review & approval** before updating any item.

### 10. How accurately did your parameter recovery test recover true $(a, b)$?
Across **2,000 synthetic examinees** on 80 `fullstack` items (`calibration.test.js`), MMLE/EM converged in **44 iterations** with difficulty correlation **`corr(b) = 0.9973`** ($\ge 0.90$), discrimination correlation **`corr(a) = 0.8386`** ($\ge 0.70$), `meanInfit = 0.961`, and `meanOutfit = 0.870`.

---

## Section B: Explainable AI (XAI), Rubric Scoring & Async Pipeline (Q11–Q18)

### 11. What prevents the LLM grader from inventing scores or praising empty answers?
Two defenses run before scoring: (1) an **Answer Relevance Gate** (`answerRelevanceGate`) checking length, entropy, and relevance to block gibberish/off-topic text; and (2) **verbatim quote extraction**, requiring the LLM to cite exact substrings from the candidate's response for each rubric dimension.

### 12. Describe the 5 rubric dimensions and consensus mechanism.
Every response is scored `0–10` on **`correctness`**, **`depth`**, **`clarity`**, **`completeness`**, and **`relevance`**. Multi-pass evaluation takes the **median** per dimension across up to 3 independent LLM calls and tracks pass-to-pass **variance**.

### 13. How does AdaptIQ cut LLM scoring cost without losing consensus reliability?
An **adaptive-passes rule**: pass 1 runs first; passes 2 and 3 only fire if the answer is long, pass 1 lands near a decision boundary, confidence is `< 0.80`, or the session is proctoring-flagged. Additionally, `(promptVersion, model, questionId, answerHash)` results are cached for **24 hours** (`< 1 ms` hit latency), cutting calls by **~67%** in standard cases.

### 14. How does the 7-feature Ridge SHAP model work, and why is it exact?
`extractScoringFeatures` scales the 5 rubric scores plus `conceptCoverage` and `semanticSimilarity` into $x \in [0, 10]^7$. Using weights $\beta = \{2.5, 1.8, 1.2, 1.8, 1.2, 0.8, 0.7\}$ ($\sum \beta_j = 10$, baseline $E[X_j] = 5.0$, baseline score $50.0$), linear SHAP values are **exact closed-form**:
$$\phi_j = \beta_j (x_j - E[X_j]), \qquad \sum_{j=1}^7 \phi_j = \hat{y} - 50.0$$
This guarantees the **Efficiency Axiom** holds to machine precision on every waterfall chart and live What-If slider adjustment.

### 15. How did you prevent slow LLM calls from stalling the candidate's interview flow?
`submitAnswer` returns the next adaptive question immediately once fast rule/similarity checks and EAP updates complete, pushing the full LLM rubric evaluation into an asynchronous `ScoringQueue` (`p-limit` concurrency **4**, pending jobs persisted in MongoDB so server restarts don't drop work) that streams the final score over **Socket.io**. Under a 1.5 s mock LLM, `/answer` p95 latency fell from **~1,680 ms** to **76 ms** (**-95.5%**).

### 16. What happens if the external Gemini API times out or is unreachable?
Each LLM call uses an `AbortController` (**8,000 ms** timeout) plus **1 jittered retry (`100–300 ms`)**. If both fail, scoring falls back deterministically to the local Ridge heuristic (`evaluatedBy: 'heuristic'`) and displays a clear `"Offline estimate (not AI-evaluated)"` badge on the report.

### 17. What are Counterfactuals on the feedback card?
Actionable minimal changes (`potentialGain`, `simulatedScore`, missing concept + recommendation) computed from uncovered key concepts so candidates see concretely *what adding one missing concept* (e.g., CDC cache invalidation: `+8` pts) changes about their score.

### 18. How is per-answer LLM spend monitored?
Every evaluation records `latencyMs`, `promptTokens`, `completionTokens`, `totalTokens`, `estimatedCostUsd`, `passesRun`, and `cacheHit` into `ResponseEvaluation.meta`, surfaced in the Admin **LLM Usage** panel via `GET /api/users/admin/llm-usage`.

---

## Section C: Skill Ontology DAG, BKT & Roadmaps (Q19–Q24)

### 19. How is the technical skill taxonomy structured and verified?
AdaptIQ maintains **83 skills** across 7 engineering categories in a Directed Acyclic Graph (`graphology`) linking prerequisites to advanced skills. `scripts/audit-seed.js` enforces 100% question-to-skill mapping (**420/420** questions linked, `>= 2` questions per skill, throwing in non-production on unknown slugs).

### 20. How does Bayesian Knowledge Tracing (BKT) update skill mastery?
With prior $p_{L_0} = 0.20$, transition $p_T = 0.15$, guess $p_G = 0.15$, slip $p_S = 0.10$:
$$P(L_t \mid \text{correct}) = \frac{P(L_{t-1})(1 - p_S)}{P(L_{t-1})(1 - p_S) + (1 - P(L_{t-1}))p_G}, \quad P(L_t)_{\text{next}} = P(L_t \mid \text{obs}) + (1 - P(L_t \mid \text{obs})) p_T$$

### 21. What is the Claimed-vs-Proven Matrix ("Bluff Detection")?
Resumes parsed via `/api/skills/resume-parse` produce a **claimed** skill set; interview answers produce **proven** BKT mastery scores. If a candidate claims a skill (`>= 0.70` resume claim) while proving `< 0.45` in adaptive evaluation, it is highlighted as an over-claim / bluff gap rather than silently trusted.

### 22. How does Root-Cause Prerequisite Gap Detection work?
Given an unmastered target skill (e.g. `kubernetes-ingress-helm`), `detectRootCauseGaps` traverses incoming prerequisite edges via BFS across `graphology` and surfaces the deepest unmastered foundation (`networking-dns-tcp-http` -> `kubernetes-architecture` -> `kubernetes-ingress-helm`) so learners fix foundations before studying surface tools.

### 23. How are personalized learning roadmaps ordered?
Using **Kahn's Topological Sort** over the subgraph of deficient prerequisites, ensuring foundational skills always schedule in earlier milestones than dependent skills.

### 24. How is Question-to-Skill linking used to speed up runtime queries?
`getCachedSkillTaxonomy()` and `getSkillGraph()` cache the 83-skill taxonomy and Graphology instance inside `poolCache`, avoiding repeated graph rebuilds across requests and invalidating only on seed/admin updates.

---

## Section D: Edge-AI Proctoring, Privacy & Fairness Governance (Q25–Q32)

### 25. Why run face landmarks and object detection in the browser Web Worker instead of uploading raw video to the backend?
For three reasons: (1) **privacy** (webcam frames stay local unless a specific flagged event warrants a compressed `480 px` JPEG evidence snapshot), (2) **bandwidth/cost** (no multi-megabit continuous video streaming), and (3) **UI responsiveness**.

### 26. How did you keep main-thread UI smooth during live computer-vision proctoring?
In `useProctor.js` + `proctor.worker.js`, frames are resized to `<= 480 px` via `createImageBitmap`, transferred zero-copy into an `OffscreenCanvas` worker running landmarks at **5 fps** and object detection at **1 fps**, auto-throttling (`2.5/0.5 fps` -> `1.0/0.2 fps`) whenever worker frame processing exceeds **120 ms**. Measured in Chrome DevTools over a 3,000-frame workload, CDP main-thread CPU dropped from **84.2%** to **1.9%**, UI held **60.2 FPS**, and **100%** of frames finished under `50 ms`.

### 27. What happens when a candidate switches tabs or minimizes the window?
`document.visibilitychange` pauses worker inference (`PAUSE_DETECTION`), logs the `tab_switch` event (`-5` pts), and on return triggers `performCameraCheck()` + `RESUME_DETECTION` so models resume cleanly without queued frame bursts.

### 28. How are proctoring events transmitted and snapshots protected?
Normal (`yellow`/`orange`) alerts flush in **2-second batches** over `proctor:events_batch`, while `red` alerts emit immediately; snapshots are compressed to `<= 480 px` JPEG quality `0.6` (`2.52–2.57 KB`), and on both candidate/recruiter review pages snapshots render **blurred by default until explicitly clicked** (`IntegrityTimelineSection` and `PostSessionReview`).

### 29. Explain the Decayed Integrity Score Timeline.
Sessions start at `100` integrity points with a review floor at `75`. Each timestamped event applies a transparent, deterministic deduction, generating a step-decay curve paired with human-readable reasons and click-to-reveal snapshots.

### 30. How does AdaptIQ detect statistically biased interview questions?
Using **Mantel-Haenszel Differential Item Functioning (DIF)** (`server/src/ml/dif.js`), matching focal and reference cohorts by total ability strata:
$$\Delta_{MH} = -2.35 \ln(\hat{\alpha}_{MH})$$
Items with $|\Delta_{MH}| \ge 1.5$ and Mantel-Haenszel $\chi^2 \ge 3.841$ ($p < 0.05$) classify as **ETS Category C (Moderate-to-Large Bias)** and trigger review/quarantine workflows (e.g., *Idiomatic Colloquial Monologue* in Demo Mode).

### 31. How is EEOC Four-Fifths (80%) adverse impact checked?
`fairnessMetrics.js` computes Selection Rate Ratio $SR_{\text{min}} / SR_{\text{maj}}$ plus Cohen's $d$. Any subgroup selection ratio `< 0.80` flags non-compliance in `AdminFairnessDashboard`.

### 32. What does Mandatory Human-in-the-Loop Governance mean in AdaptIQ?
AI flags (`ReviewQueueItem`, proctoring RED alerts, heuristic fallback scores, DIF Category C flags) are **strictly advisory**. Automated rejection or calibration mutation is disabled; every final hire/disqualification or IRT parameter change requires authenticated recruiter/admin approval.

---

## Section E: Performance Engineering, Security & DevOps (Q33–Q40)

### 33. How did you solve the MongoDB N+1 and question-hydration bottleneck?
`server/src/services/cache/poolCache.js` stores `.lean()` plain objects keyed by track with a **5-minute TTL** and single-flight in-flight Promise deduplication (verified under 50 concurrent calls -> **1** DB query). Combined with compound MongoDB `IXSCAN` indexes (`score_1_questionId_1` covered scan = 0 docs examined, `candidateId_1_createdAt_-1`, `sessionId_1_createdAt_1`) and `.select().lean()`, `/api/users/recruiter/candidates` p95 fell from **3,358 ms to 54 ms (-98.4%)**, and `/api/sessions/:id/answer` p95 fell from **816 ms to 194 ms** (and **76 ms** with async queue).

### 34. How is Puppeteer PDF export optimized (`pdfReportService.js`)?
Replaced per-report `puppeteer.launch` with a **singleton Chromium `browserManager`** (lazy single-flight launch, `page.close()` per job, auto-relaunch on disconnect, `SIGTERM` shutdown), capped by a `concurrency: 2` **20 s queue**, network request interception aborting unneeded external requests, and a **1-hour `(sessionId, reportVersion)` buffer cache** delivering repeat exports in **0.03 ms**.

### 35. How did you keep initial landing JS small despite Monaco, React Flow, Recharts, KaTeX, and Vision SDKs?
Route-level `React.lazy` splitting + explicit chunking keeps initial Landing JS transfer at **107.91 KB gzip** (well under the `200 KB` target), loading `vendor-vision` only after camera consent inside the Web Worker, and loading Monaco, Recharts, React Flow, and KaTeX only when their respective routes/modals mount.

### 36. What did your 200-virtual-user `k6` load test show, and what bugs did it catch?
Testing full interview flows up to **200 VUs** (`2,366` HTTP requests, `361` complete interviews) initially uncovered a `ReviewQueueItem` missing `candidateId` validation failure and per-request `User` hydration overhead. After fixing those, raising Mongo `maxPoolSize: 100`, and enabling Keep-Alive, the tuned run achieved **0.00% HTTP errors (`0 / 2,366`)**, **`100%` check pass rate (`2,927 / 2,927`)**, **`2.24 s`** median latency, and **`17.79 s`** p95 under single-node in-memory DB load.

### 37. What security controls harden authentication, inputs, and logs?
- **Refresh token hashing & rotation** (SHA-256 stored hashes + replay theft detection invalidating family tokens).
- **Zod schema validation** on session, proctor, user, and skillGap routes + **rate limiters** on login & answer endpoints (`HTTP 429`).
- **256 KB** default `express.json` limit (raised to `10 MB` only on audio/evidence/resume/PDF routes) + **SPA-tuned Helmet CSP**.
- **Pino structured JSON logs** automatically redacting `password`, `refreshToken`, `token`, and `authorization` headers.

### 38. How is observability wired?
`services/metrics.js` exposes Prometheus histograms/gauges on **`GET /metrics`** (`http_request_duration_seconds`, LLM latency, `ScoringQueue` length, Mongo ping) plus a ready Grafana dashboard JSON in `docs/`. **`GET /api/health`** reports live Mongo state, uptime, and queue metrics.

### 39. How does CI prevent regressions before merge?
GitHub Actions runs ESLint, server Jest suites (`>= 80%` lines gate on `src/ml` and `src/services/scoring`), client Vitest suites (`>= 70%` lines gate on hooks), Vite production build + bundle-budget check (`<= +10%` guard), and a Playwright E2E smoke test (`register -> start -> answer 3 questions -> report`) against `mongodb-memory-server`.

### 40. How does a reviewer or examiner run the complete system with zero manual setup?
Run **`docker compose up`**: MongoDB 7 starts healthy, `server/src/config/db.js` detects an empty DB and automatically runs `seedDemoData()`, and the built SPA launches at `http://localhost:5000` with the top **Demo Mode** bar offering 1-click access to Alan Turing's completed SHAP report, Integrity Timeline, Root-Cause Skill Graph, Mantel-Haenszel DIF Category C flag, the live `/science` KaTeX simulation, and a single **"Reset Demo"** button.
