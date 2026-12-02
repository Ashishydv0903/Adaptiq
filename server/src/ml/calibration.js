/**
 * @file 2PL Marginal Maximum Likelihood Estimation (MMLE / EM) IRT Calibration Engine
 *
 * Implements Bock & Aitkin (1981) EM algorithm for item parameter calibration under the 2PL
 * logistic model with fixed guessing c (0.25 for 4-option MCQ, 0 otherwise):
 *   P_i(theta) = c_i + (1 - c_i) / (1 + exp(-a_i * (theta - b_i)))
 *
 * Configuration:
 *   - 41-point uniform quadrature over [-4.0, +4.0] (step 0.2) with N(0, 1) prior
 *   - Max 50 EM iterations, convergence tolerance 1e-4
 *   - Parameter bounds: a in [0.3, 3.0], b in [-4.0, 4.0]
 *   - Sample gating: >= 200 unique examinees and >= 30 responses per item before updating
 *   - Outputs old vs new a/b, asymptotic SE(a)/SE(b), and Infit / Outfit / S-X2 fit statistics
 */

export const CALIBRATION_DEFAULTS = {
  QUADRATURE_POINTS: 41,
  THETA_MIN: -4.0,
  THETA_MAX: 4.0,
  MAX_ITERATIONS: 50,
  CONVERGENCE_TOLERANCE: 1e-4,
  A_MIN: 0.3,
  A_MAX: 3.0,
  B_MIN: -4.0,
  B_MAX: 4.0,
  MIN_RESPONDERS: 200,
  MIN_ITEM_RESPONSES: 30,
  BINARY_SCORE_CUTOFF: 0.6 // Normalized >= 0.6 or rubric >= 6/10
};

/**
 * Returns fixed guessing parameter c per item type:
 * 0.25 for 4-option MCQs, 0 otherwise.
 */
export function getFixedGuessingParameter(item = {}) {
  if (item.roundType === 'mcq') {
    if (Array.isArray(item.options)) {
      return item.options.length === 4 ? 0.25 : 0.0;
    }
    if (typeof item.optionCount === 'number') {
      return item.optionCount === 4 ? 0.25 : 0.0;
    }
    return typeof item.c === 'number' ? item.c : 0.25;
  }
  if (item.roundType) {
    return 0.0;
  }
  return typeof item.c === 'number' ? item.c : 0.0;
}

/**
 * Normalizes binary, [0, 1], 10-point rubric (>= 6/10), or 100-point scores (>= 60)
 * into dichotomous response u in {0, 1}.
 */
export function toBinaryScore(rawScore) {
  if (typeof rawScore === 'boolean') return rawScore ? 1 : 0;
  const val = Number(rawScore);
  if (Number.isNaN(val)) return 0;
  if (val <= 1.0) return val >= CALIBRATION_DEFAULTS.BINARY_SCORE_CUTOFF ? 1 : 0;
  if (val <= 10.0) return val >= 6.0 ? 1 : 0;
  return val >= 60.0 ? 1 : 0;
}

/**
 * Generates normalized 41-point quadrature grid [-4, +4] with N(0, 1) prior weights.
 */
export function buildQuadratureGrid(
  numPoints = CALIBRATION_DEFAULTS.QUADRATURE_POINTS,
  thetaMin = CALIBRATION_DEFAULTS.THETA_MIN,
  thetaMax = CALIBRATION_DEFAULTS.THETA_MAX
) {
  const step = (thetaMax - thetaMin) / (numPoints - 1);
  const points = new Array(numPoints);
  const rawWeights = new Array(numPoints);
  let weightSum = 0;

  for (let k = 0; k < numPoints; k++) {
    const theta = thetaMin + k * step;
    const density = Math.exp(-0.5 * theta * theta) / Math.sqrt(2 * Math.PI);
    points[k] = theta;
    rawWeights[k] = density * step;
    weightSum += rawWeights[k];
  }

  const weights = rawWeights.map((w) => w / weightSum);
  const logWeights = weights.map((w) => Math.log(Math.max(1e-300, w)));
  return { points, weights, logWeights, numPoints };
}

function logisticProb(theta, a, b, c = 0.0) {
  const z = Math.max(-30, Math.min(30, a * (theta - b)));
  const pStar = 1.0 / (1.0 + Math.exp(-z));
  return c + (1.0 - c) * pStar;
}

function clamp(v, minV, maxV) {
  return Math.max(minV, Math.min(maxV, v));
}

function computeItemLogLikAndDeriv(points, Nik, Rik, a, b, c) {
  let ll = 0;
  let gA = 0;
  let gB = 0;
  let iAA = 0;
  let iBB = 0;
  let iAB = 0;

  const oneMinusC = Math.max(1e-6, 1.0 - c);

  for (let k = 0; k < points.length; k++) {
    const nk = Nik[k];
    if (nk <= 1e-12) continue;

    const theta = points[k];
    const rk = Rik[k];
    const p = clamp(logisticProb(theta, a, b, c), 1e-8, 1.0 - 1e-8);
    const q = 1.0 - p;

    ll += rk * Math.log(p) + (nk - rk) * Math.log(q);

    const pMinusC = Math.max(0, p - c);
    const wStar = pMinusC / (oneMinusC * p);
    const resid = rk - nk * p;
    const diff = theta - b;

    gA += diff * wStar * resid;
    gB += -a * wStar * resid;

    const infoFactor = (pMinusC * pMinusC * q) / (oneMinusC * oneMinusC * p);
    iAA += nk * diff * diff * infoFactor;
    iBB += a * a * nk * infoFactor;
    iAB += -a * nk * diff * infoFactor;
  }

  return { ll, gA, gB, iAA, iBB, iAB };
}

/**
 * Maximizes item (a, b) via damped Fisher scoring with weak boundary regularization
 * for small samples and returns updated (a, b, seA, seB).
 */
function optimizeItemMStep(points, Nik, Rik, initA, initB, c) {
  let a = clamp(initA, CALIBRATION_DEFAULTS.A_MIN, CALIBRATION_DEFAULTS.A_MAX);
  let b = clamp(initB, CALIBRATION_DEFAULTS.B_MIN, CALIBRATION_DEFAULTS.B_MAX);

  // Inner Fisher-scoring steps inside M-step
  for (let iter = 0; iter < 6; iter++) {
    const stats = computeItemLogLikAndDeriv(points, Nik, Rik, a, b, c);
    // Tiny stabilizing ridge only on diagonal for numerical safety
    const hAA = stats.iAA + 0.05;
    const hBB = stats.iBB + 0.02;
    const hAB = stats.iAB;
    const det = hAA * hBB - hAB * hAB;
    if (det <= 1e-10) break;

    let stepA = (hBB * stats.gA - hAB * stats.gB) / det;
    let stepB = (-hAB * stats.gA + hAA * stats.gB) / det;

    // Step trust-region clamping
    stepA = clamp(stepA, -0.45, 0.45);
    stepB = clamp(stepB, -0.75, 0.75);

    if (Math.abs(stepA) < 1e-5 && Math.abs(stepB) < 1e-5) {
      break;
    }

    // Backtracking line search to guarantee non-decreasing log-likelihood
    let accepted = false;
    for (let backtrack = 0; backtrack < 6; backtrack++) {
      const candA = clamp(a + stepA, CALIBRATION_DEFAULTS.A_MIN, CALIBRATION_DEFAULTS.A_MAX);
      const candB = clamp(b + stepB, CALIBRATION_DEFAULTS.B_MIN, CALIBRATION_DEFAULTS.B_MAX);
      const candStats = computeItemLogLikAndDeriv(points, Nik, Rik, candA, candB, c);
      if (candStats.ll >= stats.ll - 1e-7) {
        a = candA;
        b = candB;
        accepted = true;
        break;
      }
      stepA *= 0.5;
      stepB *= 0.5;
    }
    if (!accepted) break;
  }

  // Final asymptotic standard errors from unpenalized Fisher information matrix
  const finalInfo = computeItemLogLikAndDeriv(points, Nik, Rik, a, b, c);
  const rawDet = finalInfo.iAA * finalInfo.iBB - finalInfo.iAB * finalInfo.iAB;
  let seA = 9.99;
  let seB = 9.99;
  if (rawDet > 1e-8) {
    seA = Math.sqrt(Math.max(1e-8, finalInfo.iBB / rawDet));
    seB = Math.sqrt(Math.max(1e-8, finalInfo.iAA / rawDet));
  }

  return {
    a: Number(a.toFixed(4)),
    b: Number(b.toFixed(4)),
    seA: Number(Math.min(9.99, seA).toFixed(4)),
    seB: Number(Math.min(9.99, seB).toFixed(4))
  };
}

// Regularized upper incomplete gamma approximation (Wilson-Hilferty chi-square p-value)
function chiSquarePValue(chiSq, df) {
  if (df <= 0 || chiSq <= 0) return 1.0;
  const k = df;
  const z = (Math.pow(chiSq / k, 1 / 3) - (1 - 2 / (9 * k))) / Math.sqrt(2 / (9 * k));
  // Standard normal upper-tail probability via erf approximation
  const absZ = Math.abs(z);
  const t = 1 / (1 + 0.2316419 * absZ);
  const d = 0.3989423 * Math.exp(-0.5 * absZ * absZ);
  const pUpperPos = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  const p = z >= 0 ? pUpperPos : 1 - pUpperPos;
  return Number(clamp(p, 0, 1).toFixed(4));
}

function computeItemFitMetrics(itemIndex, examinees, examineeThetas, a, b, c) {
  let numSumSq = 0;
  let denVarSum = 0;
  let zSqSum = 0;
  const obsPairs = [];

  for (let j = 0; j < examinees.length; j++) {
    const resp = examinees[j].itemMap.get(itemIndex);
    if (resp === undefined) continue;

    const theta = examineeThetas[j];
    const p = clamp(logisticProb(theta, a, b, c), 1e-6, 1.0 - 1e-6);
    const v = Math.max(1e-5, p * (1.0 - p));
    const resid = resp - p;

    numSumSq += resid * resid;
    denVarSum += v;
    zSqSum += (resid * resid) / v;
    obsPairs.push({ theta, u: resp, p });
  }

  const n = obsPairs.length;
  if (n === 0) {
    return { infit: null, outfit: null, sX2: null, sX2Df: null, sX2PValue: null, fitStatus: 'uncalibrated' };
  }

  const infit = Number((numSumSq / Math.max(1e-6, denVarSum)).toFixed(3));
  const outfit = Number((zSqSum / n).toFixed(3));

  // Score-ability binned S-X2 goodness-of-fit statistic (adaptive quantile bins, max 10 bins)
  obsPairs.sort((x, y) => x.theta - y.theta);
  const numBins = Math.max(3, Math.min(10, Math.floor(n / 10)));
  let sX2 = 0;
  let usedBins = 0;
  const binSize = Math.ceil(n / numBins);

  for (let start = 0; start < n; start += binSize) {
    const slice = obsPairs.slice(start, start + binSize);
    if (slice.length === 0) continue;
    const nj = slice.length;
    const obsPass = slice.reduce((s, r) => s + r.u, 0);
    const expPass = slice.reduce((s, r) => s + r.p, 0);
    const expVar = Math.max(1e-3, slice.reduce((s, r) => s + r.p * (1 - r.p), 0));
    if (expPass >= 0.5 && nj - expPass >= 0.5) {
      sX2 += Math.pow(obsPass - expPass, 2) / expVar;
      usedBins++;
    }
  }

  const sX2Df = Math.max(1, usedBins - 2);
  const sX2Rounded = Number(sX2.toFixed(3));
  const sX2PValue = chiSquarePValue(sX2, sX2Df);

  const fitStatus =
    infit >= 0.65 && infit <= 1.35 && outfit >= 0.60 && outfit <= 1.45 ? 'good' : 'misfit';

  return {
    infit,
    outfit,
    sX2: sX2Rounded,
    sX2Df,
    sX2PValue,
    fitStatus
  };
}

/**
 * Calibrates active items via 2PL MMLE-EM with fixed c per item type.
 *
 * @param {Object} params
 * @param {Array<{ id?: string, _id?: any, title?: string, roundType?: string, options?: Array, irtParams?: { a?: number, b?: number, c?: number } }>} params.items
 * @param {Array<Array<number|null|undefined>|Array<{ itemIndex: number, score: number }>>} params.responseMatrix
 *   Either dense N x M matrix (null/undefined for skipped) or sparse array of { itemIndex, score } per examinee.
 * @param {Object} [params.options]
 * @param {number} [params.options.minResponders=200]
 * @param {number} [params.options.minItemResponses=30]
 * @param {number} [params.options.maxIterations=50]
 * @param {number} [params.options.tolerance=1e-4]
 * @param {boolean} [params.options.coldStart=false] - Start optimization from neutral (a=1.0, b=logit) ignoring initial irtParams
 */
export function calibrateItemBankEM({ items = [], responseMatrix = [], options = {} }) {
  const minResponders = options.minResponders ?? CALIBRATION_DEFAULTS.MIN_RESPONDERS;
  const minItemResponses = options.minItemResponses ?? CALIBRATION_DEFAULTS.MIN_ITEM_RESPONSES;
  const maxIterations = options.maxIterations ?? CALIBRATION_DEFAULTS.MAX_ITERATIONS;
  const tolerance = options.tolerance ?? CALIBRATION_DEFAULTS.CONVERGENCE_TOLERANCE;
  const coldStart = Boolean(options.coldStart);

  const numItems = items.length;
  const itemMeta = items.map((item, index) => {
    const oldA = clamp(item.irtParams?.a ?? 1.0, CALIBRATION_DEFAULTS.A_MIN, CALIBRATION_DEFAULTS.A_MAX);
    const oldB = clamp(item.irtParams?.b ?? 0.0, CALIBRATION_DEFAULTS.B_MIN, CALIBRATION_DEFAULTS.B_MAX);
    const c = getFixedGuessingParameter(item);
    return {
      index,
      id: item.id || (item._id ? String(item._id) : `item_${index}`),
      title: item.title || `Item ${index}`,
      track: item.track || null,
      roundType: item.roundType || 'technical',
      oldA,
      oldB,
      c,
      responseCount: 0,
      passCount: 0
    };
  });

  // Parse examinees cleanly into sparse indexed maps
  const examinees = [];
  for (let j = 0; j < responseMatrix.length; j++) {
    const row = responseMatrix[j];
    const itemMap = new Map();
    if (Array.isArray(row)) {
      if (row.length > 0 && typeof row[0] === 'object' && row[0] !== null && 'itemIndex' in row[0]) {
        for (const cell of row) {
          if (cell.itemIndex >= 0 && cell.itemIndex < numItems && cell.score !== null && cell.score !== undefined) {
            const u = toBinaryScore(cell.score);
            itemMap.set(cell.itemIndex, u);
          }
        }
      } else {
        for (let i = 0; i < Math.min(numItems, row.length); i++) {
          if (row[i] !== null && row[i] !== undefined) {
            const u = toBinaryScore(row[i]);
            itemMap.set(i, u);
          }
        }
      }
    }
    if (itemMap.size > 0) {
      for (const [i, u] of itemMap.entries()) {
        itemMeta[i].responseCount += 1;
        itemMeta[i].passCount += u;
      }
      examinees.push({ itemMap });
    }
  }

  const responderCount = examinees.length;

  // Enforce global minimum 200 examinees requirement
  if (responderCount < minResponders || numItems === 0) {
    return {
      eligible: false,
      reason: `Minimum ${minResponders} completed examinees required before EM recalibration (observed: ${responderCount}).`,
      totalResponders: responderCount,
      minRespondersRequired: minResponders,
      minItemResponsesRequired: minItemResponses,
      iterations: 0,
      converged: false,
      maxDelta: 0,
      quadraturePoints: CALIBRATION_DEFAULTS.QUADRATURE_POINTS,
      calibratedCount: 0,
      unchangedCount: numItems,
      items: itemMeta.map((m) => ({
        ...m,
        eligibleForUpdate: false,
        changed: false,
        newA: m.oldA,
        newB: m.oldB,
        seA: null,
        seB: null,
        infit: null,
        outfit: null,
        sX2: null,
        sX2Df: null,
        sX2PValue: null,
        fitStatus: 'unchanged_insufficient_responders'
      }))
    };
  }

  const eligibleFlags = itemMeta.map((m) => m.responseCount >= minItemResponses);
  const quad = buildQuadratureGrid(
    CALIBRATION_DEFAULTS.QUADRATURE_POINTS,
    CALIBRATION_DEFAULTS.THETA_MIN,
    CALIBRATION_DEFAULTS.THETA_MAX
  );
  const Q = quad.numPoints;

  // Working parameters: initialize eligible items cleanly (cold-start or warm prior)
  const currA = itemMeta.map((m, idx) => {
    if (!eligibleFlags[idx]) return m.oldA;
    return coldStart ? 1.0 : m.oldA;
  });
  const currB = itemMeta.map((m, idx) => {
    if (!eligibleFlags[idx]) return m.oldB;
    if (coldStart) {
      const p = clamp((m.passCount + 0.5) / (m.responseCount + 1.0), 0.03, 0.97);
      const pAdj = m.c > 0 ? clamp((p - m.c) / (1 - m.c), 0.03, 0.97) : p;
      return clamp(Math.log((1 - pAdj) / pAdj), -3.0, 3.0);
    }
    return m.oldB;
  });

  const seA = new Array(numItems).fill(null);
  const seB = new Array(numItems).fill(null);

  let iterations = 0;
  let converged = false;
  let maxDelta = 0;
  const posteriors = Array.from({ length: responderCount }, () => new Float64Array(Q));

  // Preallocate quadrature item tables for E-step
  const probTable = Array.from({ length: numItems }, () => new Float64Array(Q));
  const logProbTable = Array.from({ length: numItems }, () => new Float64Array(Q));
  const logOneMinusProbTable = Array.from({ length: numItems }, () => new Float64Array(Q));
  const Nik = Array.from({ length: numItems }, () => new Float64Array(Q));
  const Rik = Array.from({ length: numItems }, () => new Float64Array(Q));

  for (let emIter = 1; emIter <= maxIterations; emIter++) {
    iterations = emIter;

    // Precompute P_ik lookup across 41 quadrature points
    for (let i = 0; i < numItems; i++) {
      const a = currA[i];
      const b = currB[i];
      const c = itemMeta[i].c;
      for (let k = 0; k < Q; k++) {
        const p = clamp(logisticProb(quad.points[k], a, b, c), 1e-8, 1.0 - 1e-8);
        probTable[i][k] = p;
        logProbTable[i][k] = Math.log(p);
        logOneMinusProbTable[i][k] = Math.log(1.0 - p);
      }
      Nik[i].fill(0);
      Rik[i].fill(0);
    }

    // E-Step: Posterior examinee weights across 41-point N(0,1) quadrature
    for (let j = 0; j < responderCount; j++) {
      const post = posteriors[j];
      const itemMap = examinees[j].itemMap;
      let maxLog = -Infinity;

      for (let k = 0; k < Q; k++) {
        let logLik = quad.logWeights[k];
        for (const [itemIdx, u] of itemMap.entries()) {
          logLik += u === 1 ? logProbTable[itemIdx][k] : logOneMinusProbTable[itemIdx][k];
        }
        post[k] = logLik;
        if (logLik > maxLog) maxLog = logLik;
      }

      let sumExp = 0;
      for (let k = 0; k < Q; k++) {
        const w = Math.exp(post[k] - maxLog);
        post[k] = w;
        sumExp += w;
      }
      const invSum = sumExp > 0 ? 1.0 / sumExp : 1.0 / Q;
      for (let k = 0; k < Q; k++) {
        const pk = post[k] * invSum;
        post[k] = pk;
        for (const [itemIdx, u] of itemMap.entries()) {
          Nik[itemIdx][k] += pk;
          if (u === 1) Rik[itemIdx][k] += pk;
        }
      }
    }

    // M-Step: Update only items meeting minItemResponses >= 30
    maxDelta = 0;
    for (let i = 0; i < numItems; i++) {
      if (!eligibleFlags[i]) continue;
      const updated = optimizeItemMStep(quad.points, Nik[i], Rik[i], currA[i], currB[i], itemMeta[i].c);
      const da = Math.abs(updated.a - currA[i]);
      const db = Math.abs(updated.b - currB[i]);
      if (da > maxDelta) maxDelta = da;
      if (db > maxDelta) maxDelta = db;

      currA[i] = updated.a;
      currB[i] = updated.b;
      seA[i] = updated.seA;
      seB[i] = updated.seB;
    }

    if (maxDelta < tolerance) {
      converged = true;
      break;
    }
  }

  // Final E-step EAP ability estimates for item fit metrics
  const examineeThetas = new Float64Array(responderCount);
  for (let j = 0; j < responderCount; j++) {
    let thetaHat = 0;
    const post = posteriors[j];
    for (let k = 0; k < Q; k++) {
      thetaHat += quad.points[k] * post[k];
    }
    examineeThetas[j] = thetaHat;
  }

  let calibratedCount = 0;
  const calibratedItems = itemMeta.map((m, i) => {
    const eligible = eligibleFlags[i];
    if (!eligible) {
      return {
        ...m,
        eligibleForUpdate: false,
        changed: false,
        newA: m.oldA,
        newB: m.oldB,
        seA: null,
        seB: null,
        infit: null,
        outfit: null,
        sX2: null,
        sX2Df: null,
        sX2PValue: null,
        fitStatus: 'unchanged_insufficient_responses'
      };
    }

    calibratedCount++;
    const fit = computeItemFitMetrics(i, examinees, examineeThetas, currA[i], currB[i], m.c);
    const changed = Math.abs(currA[i] - m.oldA) >= 1e-4 || Math.abs(currB[i] - m.oldB) >= 1e-4;

    return {
      ...m,
      eligibleForUpdate: true,
      changed,
      newA: currA[i],
      newB: currB[i],
      deltaA: Number((currA[i] - m.oldA).toFixed(4)),
      deltaB: Number((currB[i] - m.oldB).toFixed(4)),
      seA: seA[i],
      seB: seB[i],
      ...fit
    };
  });

  return {
    eligible: true,
    totalResponders: responderCount,
    minRespondersRequired: minResponders,
    minItemResponsesRequired: minItemResponses,
    iterations,
    converged,
    maxDelta: Number(maxDelta.toFixed(6)),
    quadraturePoints: Q,
    calibratedCount,
    unchangedCount: numItems - calibratedCount,
    items: calibratedItems
  };
}

/**
 * Helper to extract responseMatrix + question list from AssessmentSession documents.
 */
export function buildResponseMatrixFromSessions(questions = [], sessions = []) {
  const indexById = new Map();
  questions.forEach((q, idx) => {
    indexById.set(String(q._id || q.id), idx);
  });

  // Aggregate unique responder entries (grouped by candidateId when available, else sessionId)
  const responderMap = new Map();

  for (const session of sessions) {
    const responderKey = session.candidateId ? String(session.candidateId) : String(session._id || Math.random());
    if (!responderMap.has(responderKey)) {
      responderMap.set(responderKey, new Map());
    }
    const cellMap = responderMap.get(responderKey);
    const resps = Array.isArray(session.responses) ? session.responses : [];
    for (const r of resps) {
      const itemIdx = indexById.get(String(r.questionId));
      if (itemIdx !== undefined && !cellMap.has(itemIdx)) {
        cellMap.set(itemIdx, toBinaryScore(r.score));
      }
    }
  }

  const responseMatrix = [];
  for (const cellMap of responderMap.values()) {
    if (cellMap.size > 0) {
      responseMatrix.push(
        Array.from(cellMap.entries()).map(([itemIndex, score]) => ({ itemIndex, score }))
      );
    }
  }

  return responseMatrix;
}

export default {
  CALIBRATION_DEFAULTS,
  getFixedGuessingParameter,
  toBinaryScore,
  buildQuadratureGrid,
  calibrateItemBankEM,
  buildResponseMatrixFromSessions
};
