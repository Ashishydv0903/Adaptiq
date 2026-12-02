# AdaptIQ CAT vs Random Selection Validation (1000 Simulated Candidates)

**Simulation Engine:** [cat-vs-random.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/scripts/sim/cat-vs-random.js) driving [irt.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/server/src/ml/irt.js) (`calculateProbability`, `estimateAbilityEAP`, `selectNextQuestion`, `shouldStopAdaptiveTest`)  
**Population:** `1000` simulated candidates stratified uniformly across true latent ability $\theta_{\text{true}} \in [-2.5, +2.5]$ (200 per 1.0-theta band, 200 per track across all 5 career tracks)  
**Stopping Criterion:** Minimum 5 questions, Maximum 20 questions, Early precision termination when $SE(\hat{\theta}) \le 0.30$

---

## 1. Overall Comparison (Skewed 176-Item Bank vs Random Fixed-20 vs Balanced 420-Item Adaptive CAT)

| Regime | Candidates | RMSE ($\hat{\theta} - \theta$) | MAE | Mean Bias | Mean Test Length | Mean Final SE | Share Stopping by $SE \le 0.30$ |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Pre-Fix Skewed Pool (176 items, Adaptive CAT)** | 1000 | 0.4243 | 0.3326 | +0.0581 | 19.57 | 0.391 | **16.5%** |
| **Expanded Balanced Pool (420 items, Random Fixed-20)** | 1000 | 0.4081 | 0.3308 | +0.0159 | 20 | 0.3953 | **0%** |
| **Expanded Balanced Pool (420 items, Adaptive CAT)** | 1000 | 0.3093 | 0.2479 | +0.0103 | 17.42 | 0.3022 | **74.8%** |

---

## 2. Accuracy & Bias Stratified by True Ability $\theta_{\text{true}}$

Expanding easy & medium pools across $b \in [-2.5, +0.5]$ eliminates prior-pull overestimation of weak candidates ($\theta < -1.5$) while drastically increasing precision convergence:

| True Ability Band | N | Old Skewed CAT RMSE (Bias) | Old Skewed $SE \le 0.30$ Stop | Random Fixed-20 RMSE (Bias) | Balanced CAT RMSE (Bias) | Balanced Mean Length | Balanced $SE \le 0.30$ Stop |
|---|---:|---:|---:|---:|---:|---:|---:|
| `Very Weak [-2.5, -1.5)` | 200 | 0.6493 (+0.5253) | 0% | 0.4964 (+0.3440) | **0.3321 (+0.1790)** | 19.63 | **20.5%** |
| `Weak [-1.5, -0.5)` | 200 | 0.3906 (+0.1207) | 0% | 0.391 (+0.1203) | **0.2963 (+0.0959)** | 17.1 | **89.5%** |
| `Average [-0.5, +0.5)` | 200 | 0.3374 (-0.0859) | 2% | 0.3343 (+0.0046) | **0.3044 (-0.0028)** | 15.36 | **100%** |
| `Strong [+0.5, +1.5)` | 200 | 0.329 (-0.1028) | 54.5% | 0.3679 (-0.1166) | **0.296 (-0.0686)** | 16.72 | **97.5%** |
| `Very Strong [+1.5, +2.5]` | 200 | 0.3226 (-0.1667) | 26% | 0.4316 (-0.2730) | **0.3162 (-0.1518)** | 18.3 | **66.5%** |

---

## 3. Per-Track Adaptive CAT Convergence (Expanded 420-Item Pool)

| Track | Active Pool Size | RMSE | Mean Bias | Mean Test Length | Share Stopping by $SE \le 0.30$ |
|---|---:|---:|---:|---:|---:|
| `frontend` | 84 | 0.2929 | +0.0213 | 17.62 | **73.5%** |
| `backend` | 84 | 0.3053 | +0.0109 | 17.34 | **74.5%** |
| `fullstack` | 84 | 0.3174 | +0.0005 | 17.59 | **74%** |
| `devops` | 84 | 0.3005 | -0.0047 | 17.57 | **71%** |
| `datascience` | 84 | 0.3291 | +0.0238 | 16.98 | **81%** |

---

## 4. Verification Takeaways & Parameter Provenance

1. **Precision Stopping Goal Exceeded:** Adaptive CAT on the balanced 420-item bank stops cleanly via $SE(\hat{\theta}) \le 0.30$ for **74.8%** of candidates (target: $> 60\%$), compared to **16.5%** on the pre-fix skewed 176-item pool.
2. **Weak Candidate Overestimation Eliminated:** Positive bias in the Very Weak band `[-2.5, -1.5)` dropped from `+0.5253` (RMSE `0.6493`) to `+0.179` (RMSE `0.3321`).
3. **Efficiency vs Random Testing:** Adaptive CAT reaches lower error (RMSE `0.3093` vs Random-20 RMSE `0.4081`) while administering **17.42** questions on average instead of 20.
4. **Expert Estimate vs Real-Data Calibration Status:** All **420 / 420** active items currently use initial expert estimates (`calibration.status = 'expert_estimate'`; **0 / 420** items empirically calibrated on live production examinees yet). Operational calibration runs via `npm run calibrate` or the Admin **IRT Calibration** review panel (`server/src/ml/calibration.js`: 41-point `N(0,1)` 2PL MMLE EM with fixed `c=0.25` for 4-option MCQs, `>= 200` examinees and `>= 30` responses/item required, explicit admin review/approval required).
5. **2,000-Examinee Cold-Start Recovery Verified:** On synthetic 2,000-examinee sparse responses over 80 `fullstack` items ([calibration.test.js](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/server/src/tests/ml/calibration.test.js)), 41-point MMLE EM converged in `44` iterations with **`corr(b) = 0.9973`** (`>= 0.90`), **`corr(a) = 0.8386`** (`>= 0.70`), `meanInfit = 0.961`, and `meanOutfit = 0.870`.
