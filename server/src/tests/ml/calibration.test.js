/**
 * @file 2PL MMLE EM Calibration & Parameter Recovery Test Suite
 * Tests:
 *  - Parameter recovery on 2,000 simulated examinees: r(b) >= 0.90 and r(a) >= 0.70
 *  - Guessing c fixed at 0.25 for 4-option MCQ and 0 for technical/coding/non-MCQ
 *  - Sample-size gating: leaves items unchanged when < 200 examinees or < 30 responses/item
 *  - Binary scoring conversion (>= 0.6 / >= 6/10 rubric / >= 60 percentage)
 *  - Standard errors & Infit / Outfit / S-X2 fit calculation
 */

import {
  CALIBRATION_DEFAULTS,
  getFixedGuessingParameter,
  toBinaryScore,
  buildQuadratureGrid,
  calibrateItemBankEM
} from '../../ml/calibration.js';
import { calculateProbability } from '../../ml/irt.js';
import { allQuestions } from '../../seed/questions/allQuestions.js';

function createPrng(seed = 20261201) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleStandardNormal(rand) {
  const u1 = Math.max(1e-12, rand());
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function pearsonCorrelation(xs, ys) {
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  return num / Math.sqrt(denX * denY);
}

describe('2PL MMLE-EM IRT Calibration Engine', () => {
  test('Builds 41-point N(0,1) quadrature grid over [-4, 4]', () => {
    const grid = buildQuadratureGrid();
    expect(grid.numPoints).toBe(41);
    expect(grid.points[0]).toBeCloseTo(-4.0, 5);
    expect(grid.points[40]).toBeCloseTo(4.0, 5);
    const weightSum = grid.weights.reduce((s, w) => s + w, 0);
    expect(weightSum).toBeCloseTo(1.0, 6);
  });

  test('Fixes c = 0.25 strictly for 4-option MCQ and c = 0 otherwise', () => {
    expect(
      getFixedGuessingParameter({
        roundType: 'mcq',
        options: [{ text: 'A' }, { text: 'B' }, { text: 'C' }, { text: 'D' }]
      })
    ).toBe(0.25);

    expect(
      getFixedGuessingParameter({
        roundType: 'mcq',
        options: [{ text: 'True' }, { text: 'False' }]
      })
    ).toBe(0.0);

    expect(getFixedGuessingParameter({ roundType: 'technical' })).toBe(0.0);
    expect(getFixedGuessingParameter({ roundType: 'coding' })).toBe(0.0);
  });

  test('Converts binary, normalized [0,1], 10-point rubric (>= 6/10), and 100-point scores accurately', () => {
    expect(toBinaryScore(1)).toBe(1);
    expect(toBinaryScore(0)).toBe(0);
    expect(toBinaryScore(0.6)).toBe(1);
    expect(toBinaryScore(0.59)).toBe(0);
    expect(toBinaryScore(6)).toBe(1);
    expect(toBinaryScore(5.9)).toBe(0);
    expect(toBinaryScore(60)).toBe(1);
    expect(toBinaryScore(59)).toBe(0);
  });

  test('Leaves bank unchanged when responder count < 200 or item responses < 30', () => {
    const items = [
      { id: 'q1', roundType: 'technical', irtParams: { a: 1.5, b: 0.4, c: 0 } },
      { id: 'q2', roundType: 'technical', irtParams: { a: 1.2, b: -0.8, c: 0 } }
    ];

    // Case 1: Only 150 responders (< 200)
    const smallMatrix = Array.from({ length: 150 }, (_, j) => [j % 2, (j + 1) % 2]);
    const resTooFewResponders = calibrateItemBankEM({ items, responseMatrix: smallMatrix });
    expect(resTooFewResponders.eligible).toBe(false);
    expect(resTooFewResponders.calibratedCount).toBe(0);
    expect(resTooFewResponders.items[0].newB).toBe(0.4);

    // Case 2: 220 responders, but q2 only answered 20 times (< 30)
    const sparseMatrix = Array.from({ length: 220 }, (_, j) => [
      j % 2,
      j < 20 ? j % 2 : null
    ]);
    const resItemThreshold = calibrateItemBankEM({ items, responseMatrix: sparseMatrix });
    expect(resItemThreshold.eligible).toBe(true);
    expect(resItemThreshold.calibratedCount).toBe(1);
    expect(resItemThreshold.items[0].eligibleForUpdate).toBe(true);
    expect(resItemThreshold.items[1].eligibleForUpdate).toBe(false);
    expect(resItemThreshold.items[1].newA).toBe(1.2);
    expect(resItemThreshold.items[1].newB).toBe(-0.8);
  });

  test('PARAMETER RECOVERY: 2,000 examinees on current bank recover true b (r >= 0.9) and a (r >= 0.7) from cold start', () => {
    // Take representative active items across all 5 tracks (84 fullstack items spanning [-2.5, +2.5], both 2PL & 4-opt MCQ)
    const bankSlice = allQuestions.filter((q) => q.track === 'fullstack').slice(0, 80);
    const rand = createPrng(98765);
    const numExaminees = 2000;

    // Ground-truth examinee abilities ~ N(0, 1)
    const trueThetas = Array.from({ length: numExaminees }, () =>
      Math.max(-3.5, Math.min(3.5, sampleStandardNormal(rand)))
    );

    // Build realistic sparse operational response matrix (~35 responses per examinee -> ~875 responses/item >= 30)
    const responseMatrix = [];
    for (let j = 0; j < numExaminees; j++) {
      const row = [];
      const theta = trueThetas[j];
      for (let i = 0; i < bankSlice.length; i++) {
        // Each examinee answers ~45% of the track pool
        if (rand() < 0.45) {
          const item = bankSlice[i];
          const trueA = item.irtParams.a;
          const trueB = item.irtParams.b;
          const fixedC = getFixedGuessingParameter(item);
          const p = calculateProbability(theta, trueB, trueA, fixedC);
          const u = rand() < p ? 1 : 0;
          row.push({ itemIndex: i, score: u });
        }
      }
      responseMatrix.push(row);
    }

    // Calibrate from cold start (ignoring prior irtParams a/b values) using 41-point EM
    const result = calibrateItemBankEM({
      items: bankSlice,
      responseMatrix,
      options: {
        coldStart: true,
        maxIterations: CALIBRATION_DEFAULTS.MAX_ITERATIONS,
        tolerance: CALIBRATION_DEFAULTS.CONVERGENCE_TOLERANCE
      }
    });

    expect(result.eligible).toBe(true);
    expect(result.totalResponders).toBe(2000);
    expect(result.quadraturePoints).toBe(41);
    expect(result.iterations).toBeLessThanOrEqual(50);
    expect(result.calibratedCount).toBe(bankSlice.length);

    const trueAs = bankSlice.map((q) => q.irtParams.a);
    const trueBs = bankSlice.map((q) => q.irtParams.b);
    const recAs = result.items.map((r) => r.newA);
    const recBs = result.items.map((r) => r.newB);

    const corrB = pearsonCorrelation(trueBs, recBs);
    const corrA = pearsonCorrelation(trueAs, recAs);
    const meanInfit = result.items.reduce((s, x) => s + x.infit, 0) / result.items.length;
    const meanOutfit = result.items.reduce((s, x) => s + x.outfit, 0) / result.items.length;
    console.info(
      `[Calibration Recovery] n=2000, items=${bankSlice.length}, iters=${result.iterations}, converged=${result.converged}, corr(b)=${corrB.toFixed(4)}, corr(a)=${corrA.toFixed(4)}, meanInfit=${meanInfit.toFixed(3)}, meanOutfit=${meanOutfit.toFixed(3)}`
    );

    // Every calibrated item must carry valid bounds, SEs, and fit statistics
    for (const item of result.items) {
      expect(item.newA).toBeGreaterThanOrEqual(0.3);
      expect(item.newA).toBeLessThanOrEqual(3.0);
      expect(item.newB).toBeGreaterThanOrEqual(-4.0);
      expect(item.newB).toBeLessThanOrEqual(4.0);
      expect(item.seA).toBeGreaterThan(0);
      expect(item.seB).toBeGreaterThan(0);
      expect(item.infit).toBeGreaterThan(0.3);
      expect(item.outfit).toBeGreaterThan(0.2);
      expect(item.outfit).toBeLessThan(2.5);
      expect(typeof item.sX2).toBe('number');
    }

    expect(corrB).toBeGreaterThanOrEqual(0.9);
    expect(corrA).toBeGreaterThanOrEqual(0.7);
  }, 30000);
});
