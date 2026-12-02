# AdaptIQ 3-Minute Live Demo Script

**Goal:** Show a complete, zero-setup walkthrough of AdaptIQ's Adaptive CAT Engine, Glass-Box Explainable AI, Off-Main-Thread Proctoring Governance, Skill Graph Root-Cause Diagnostics, Fairness DIF Auditing, and Psychometric Math in **exactly 3 minutes**.

**Pre-Flight Setup (`0` manual steps):**
```bash
docker compose up
```
Open **`http://localhost:5000`** once `adaptiq-app` reports healthy. Notice the top **DEMO MODE** bar is immediately available on every screen.

---

## Timeline & Exact Clicks (`0:00` – `3:00`)

### `0:00 – 0:25` | Landing & One-Click Demo Entry
- **Visual:** AdaptIQ Landing Page (`/`), displaying **420+ questions across 5 tracks, 83 skills**, and sub-200 KB initial bundle load.
- **Click 1 (`0:08`):** On the top **DEMO MODE** bar, click **`Prefilled Report + SHAP`**.
- **Narration:** *"AdaptIQ boots pre-seeded via `seedDemoData()`. One click authenticates as Candidate Alan Turing and opens a completed Fullstack assessment (`theta = +1.65`, `94.2` percentile) without filling forms or waiting on live API keys."*

---

### `0:25 – 1:05` | "How the Score Was Computed" & Live What-If Simulator
- **Visual:** `ComprehensiveFeedbackReport` (`30-Second Candidate Summary`).
- **Click 2 (`0:30`):** Click **`How the score was computed`** in the top-right header of the scorecard card.
- **Show inside the slide-over drawer:**
  1. **Five Rubric Dimensions** (`Correctness 8.8`, `Depth 7.8`, `Clarity 8.6`, `Completeness 8.0`, `Relevance 9.0`).
  2. **Multi-Pass Consensus** (`3` passes, median consensus, variance `0.0625`).
  3. **Verbatim Evidence Quotes** (*"Using Cache-Aside with Redis TTL jitter keeps read latency predictable..."*) — proof grades are grounded in candidate text.
  4. **Seven-Feature SHAP Waterfall** shifting up from the `50.0` baseline via exact $\phi_j = \beta_j (x_j - E[X_j])$.
- **Click 3 (`0:52`):** Drag the **Technical Depth** or **Concept Coverage** slider in **Interactive What-If Simulator** up to `9.5 / 10`.
- **Narration:** *"Moving a single rubric slider updates the Ridge regression score instantaneously in the UI because our linear SHAP attributions are mathematically exact."*
- **Click 4 (`1:02`):** Click **`X`** (top-right of drawer) to close it.

---

### `1:05 – 1:40` | Integrity Timeline & Privacy-Blurred Evidence
- **Visual:** Scroll down slightly on the report to **Integrity Timeline & Decayed Trust Curve**.
- **Highlight (`1:10`):** Point to the Recharts **Decayed Score Curve** starting at `100`, stepping down cleanly across `tab_switch (-5)`, `looking_away (-6)`, and `paste_anomaly (-3)` to `86 / 100` (above the `75`-pt review threshold).
- **Click 5 (`1:22`):** Under **Proctoring Evidence Snapshots**, show both cards are **privacy-blurred by default** (`Blurred for Candidate Privacy — Click to reveal`). Click the first snapshot card to toggle unblur, then click again to re-blur.
- **Click 6 (`1:32`):** *(Optional quick switch)* Click **`Recruiter Review`** in the top **DEMO MODE** bar to show a flagged session (`ReviewQueueItem`) where AI proctoring acts strictly as **advisory human-in-the-loop** triage with click-to-reveal snapshot inspection.

---

### `1:40 – 2:10` | Skill Ontology DAG & Root-Cause Bottleneck
- **Click 7 (`1:40`):** On the top **DEMO MODE** bar, click **`Skill Graph Root Cause`** (`/skills/graph`).
- **Visual:** React Flow **83-skill topological DAG**.
- **Click 8 (`1:50`):** Point to the crimson **Highlighted Root Cause** banner (*`Networking Fundamentals (DNS, TCP/UDP, HTTP/2)` Mastery 24% blocks downstream `Kubernetes Ingress, Services & Helm`*) and click **`Focus Root Cause Node`** to zoom/filter right onto the glowing red-ringed node (`ROOT CAUSE: Networking Fundamentals`).
- **Narration:** *"Instead of telling a candidate they merely failed Kubernetes, BFS over our BKT-tracked Graphology DAG pinpoints the unmastered networking root prerequisite."*

---

### `2:10 – 2:35` | Fairness & Mantel-Haenszel DIF Bias Audit
- **Click 9 (`2:10`):** On the top **DEMO MODE** bar, click **`Fairness DIF Audit`** (auto-logs in as Admin Ada Lovelace and opens `/admin/fairness?tab=dif`).
- **Visual:** `Item DIF Analysis` tab (`AdminFairnessDashboard`).
- **Point out (`2:18`):** At the top of the table sits **`Idiomatic Colloquial Monologue`**, automatically flagged **Mantel-Haenszel Category C** (`flagged / isBiased: true`), ready for human review/quarantine alongside EEOC 4/5ths cohort ratios.

---

### `2:35 – 2:55` | "About the Science" & Live Interactive CAT Curves
- **Click 10 (`2:35`):** On the top **DEMO MODE** bar (or Navbar), click **`About Science`** (`/science`).
- **Visual:** KaTeX-rendered equations for **3PL IRT**, **Fisher Information**, **41-point EAP + SEM**, and **BKT**.
- **Click 11 (`2:42`):** Drag the **Candidate Latent Ability ($\theta$)** slider from `-2.0` to `+1.8` and toggle **`4-Opt MCQ (c = 0.25)`** vs **`Open-Ended (c = 0)`**.
- **Narration:** *"At $\theta = -1.5$, Easy items carry peak Fisher information; as ability moves to $+1.5$, Hard and High-Discrimination items automatically win selection — which is why our 1,000-candidate CAT simulation cut RMSE from 0.408 to 0.309 with 74.8% stopping at $SE \le 0.30$."*

---

### `2:55 – 3:00` | Single-Button Demo Reset
- **Click 12 (`2:55`):** Click **`Reset Demo`** (amber button on the right of the **DEMO MODE** bar).
- **Visual:** Backend clears mutated demo rows, re-seeds all 3 roles + 12 sessions + SHAP + snapshots + DIF item, flushes `poolCache` & `pdfCache`, shows **`Demo reset!`** toast, and returns cleanly to Alan Turing's crisp prefilled report.
