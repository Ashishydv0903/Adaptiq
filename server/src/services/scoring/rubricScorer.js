import { z } from 'zod';
import { generateStructuredJson, PROMPT_VERSIONS, LLMUnavailableError } from '../llm/index.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { scoringCache } from '../cache/scoringCache.js';

export const RUBRIC_PROMPT_VERSION = PROMPT_VERSIONS.RUBRIC_SCORER;

export const RubricDimensionSchema = z.object({
  score: z.number().min(0).max(10),
  justification: z.string(),
  evidenceQuotes: z.array(z.string()).default([])
});

export const RubricEvaluationSchema = z.object({
  correctness: RubricDimensionSchema,
  depth: RubricDimensionSchema,
  clarity: RubricDimensionSchema,
  completeness: RubricDimensionSchema,
  relevance: RubricDimensionSchema
});

/**
 * Normalizes text for substring matching (handles whitespace and punctuation differences)
 *
 * @param {string} str
 * @returns {string}
 */
export function normalizeTextForSearch(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Verifies whether an evidence quote actually appears within the candidate's answer
 *
 * @param {string} quote - Extracted evidence quote
 * @param {string} candidateAnswer - Candidate's original text
 * @returns {boolean}
 */
export function verifyQuoteInAnswer(quote, candidateAnswer) {
  if (!quote || !candidateAnswer) return false;
  const normalizedAnswer = normalizeTextForSearch(candidateAnswer);
  const normalizedQuote = normalizeTextForSearch(quote);

  if (!normalizedQuote) return false;

  // Direct normalized substring match
  if (normalizedAnswer.includes(normalizedQuote)) {
    return true;
  }

  // Sub-phrase match for longer quotes (e.g. 4+ consecutive words)
  const quoteWords = normalizedQuote.split(' ');
  if (quoteWords.length >= 4) {
    const chunk = quoteWords.slice(0, 4).join(' ');
    return normalizedAnswer.includes(chunk);
  }

  return false;
}

/**
 * Calculates median and sample variance for an array of numbers
 *
 * @param {number[]} numbers
 * @returns {{ median: number, variance: number, mean: number }}
 */
export function calculateMedianAndVariance(numbers) {
  if (!numbers || numbers.length === 0) {
    return { median: 0, variance: 0, mean: 0 };
  }

  const sorted = [...numbers].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;

  const mean = numbers.reduce((acc, val) => acc + val, 0) / numbers.length;
  const sumSquaredDiffs = numbers.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0);
  const variance = numbers.length > 1 ? sumSquaredDiffs / (numbers.length - 1) : 0;

  return {
    median: Number(median.toFixed(2)),
    variance: Number(variance.toFixed(4)),
    mean: Number(mean.toFixed(2))
  };
}

/**
 * Constructs prompt for the rubric scorer
 */
function buildRubricScorerPrompt({ question, candidateAnswer }) {
  return `
You are an expert technical evaluation system for AdaptIQ.
Prompt Version: ${RUBRIC_PROMPT_VERSION}

Evaluate the candidate's answer against the rubric below:

QUESTION TITLE:
${question.title || 'Technical Question'}

QUESTION PROMPT:
${question.prompt}

BENCHMARK IDEAL ANSWER / KEY CONCEPTS:
${question.idealAnswer || 'Comprehensive engineering answer'}

CANDIDATE'S SUBMITTED ANSWER:
"${candidateAnswer}"

EVALUATION CRITERIA (0.0 to 10.0 scale):
1. correctness: Factual accuracy, absence of misconceptions, logic correctness.
2. depth: Discussion of architecture, trade-offs, edge cases, underlying mechanics.
3. clarity: Readability, terminology precision, coherent structure.
4. completeness: Coverage of required solution components and steps.
5. relevance: Direct adherence to prompt without fluff or unrelated topics.

CRITICAL EVIDENCE REQUIREMENT:
- For each criterion, provide 1-3 verbatim "evidenceQuotes" extracted directly from the candidate's answer.
- Quotes MUST exist in the candidate answer text. If the candidate omitted something or no quote applies, return an empty array [].

OUTPUT FORMAT:
Return pure valid JSON matching this schema:
{
  "correctness": { "score": number, "justification": string, "evidenceQuotes": string[] },
  "depth": { "score": number, "justification": string, "evidenceQuotes": string[] },
  "clarity": { "score": number, "justification": string, "evidenceQuotes": string[] },
  "completeness": { "score": number, "justification": string, "evidenceQuotes": string[] },
  "relevance": { "score": number, "justification": string, "evidenceQuotes": string[] }
}
`;
}

/**
 * Executes a single evaluation pass with per-call timeout, AbortController, and 1 retry with jitter.
 */
async function runSingleRubricPassWithTimeoutAndRetry({
  question,
  candidateAnswer,
  passIndex,
  timeoutMs = 8000,
  maxRetries = 1
}) {
  const prompt = buildRubricScorerPrompt({ question, candidateAnswer });
  const model = env.GEMINI_MODEL || 'gemini-1.5-flash';

  let attempt = 0;
  let lastError = null;

  while (attempt <= maxRetries) {
    const controller = new AbortController();
    let timeoutId = null;

    try {
      const timeoutPromise = new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          const timeoutErr = new Error(`LLM rubric pass ${passIndex + 1} timed out after ${timeoutMs}ms`);
          timeoutErr.name = 'TimeoutError';
          timeoutErr.code = 'ETIMEDOUT';
          controller.abort(timeoutErr);
          reject(timeoutErr);
        }, timeoutMs);
      });

      const responsePromise = generateStructuredJson(prompt, RubricEvaluationSchema, {
        temperature: 0,
        model,
        signal: controller.signal
      });

      const response = await Promise.race([responsePromise, timeoutPromise]);
      clearTimeout(timeoutId);

      const rawLength = response.raw ? response.raw.length : 350;
      return {
        data: response.data,
        promptLength: prompt.length,
        rawLength
      };
    } catch (err) {
      if (timeoutId) clearTimeout(timeoutId);
      lastError = err;
      attempt++;

      if (attempt <= maxRetries) {
        // ONE retry with jitter (100ms - 300ms)
        const jitterMs = Math.floor(Math.random() * 200) + 100;
        logger.warn(
          `[RubricScorer] Pass ${passIndex + 1} attempt ${attempt} failed (${err.message}). Retrying with jitter in ${jitterMs}ms...`
        );
        await new Promise((resolve) => setTimeout(resolve, jitterMs));
      }
    }
  }

  throw lastError;
}

/**
 * Checks whether adaptive multi-pass rule requires running the other 2 passes.
 * Conditions:
 * 1. Session is flagged -> 3 passes
 * 2. Answer is long (wordCount >= 80 or length >= 500)
 * 3. First pass is near a decision boundary (near 6.0 pass mark, or within [5.5, 6.5] or [6.8, 7.2])
 * 4. First pass confidence < 0.80 (unverified quotes or short/vague)
 *
 * @param {Object} params
 * @returns {{ shouldRunMultiPass: boolean, reason: string }}
 */
export function checkShouldRunMultiPasses({ firstPass, candidateAnswer, isFlaggedSession = false }) {
  if (isFlaggedSession) {
    return { shouldRunMultiPass: true, reason: 'flagged_session' };
  }

  const words = (candidateAnswer || '').trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  // 1. Long answer
  if (wordCount >= 80 || (candidateAnswer || '').length >= 500) {
    return { shouldRunMultiPass: true, reason: 'long_answer' };
  }

  // 2. Near decision boundary (within ±0.6 of 6.0 or ±0.4 of 7.0)
  const scores = Object.values(firstPass || {}).map((dim) => (typeof dim?.score === 'number' ? dim.score : 5.0));
  const avgScore = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 5.0;

  const nearBoundary =
    (avgScore >= 5.5 && avgScore <= 6.5) ||
    (avgScore >= 6.8 && avgScore <= 7.2) ||
    scores.some((s) => s >= 5.5 && s <= 6.5);

  if (nearBoundary) {
    return { shouldRunMultiPass: true, reason: 'near_decision_boundary' };
  }

  // 3. Low confidence (< 0.80)
  let totalQuotes = 0;
  let verifiedQuotes = 0;
  for (const dim of Object.values(firstPass || {})) {
    const quotes = dim?.evidenceQuotes || [];
    totalQuotes += quotes.length;
    for (const q of quotes) {
      if (verifyQuoteInAnswer(q, candidateAnswer)) {
        verifiedQuotes++;
      }
    }
  }

  const quoteRatio = totalQuotes > 0 ? verifiedQuotes / totalQuotes : 0.6;
  const wordRatio = Math.min(1.0, wordCount / 25);
  const estimatedConfidence = quoteRatio * 0.6 + wordRatio * 0.4;

  if (estimatedConfidence < 0.80) {
    return { shouldRunMultiPass: true, reason: 'low_confidence' };
  }

  return { shouldRunMultiPass: false, reason: 'single_pass_optimal' };
}

/**
 * Evaluates candidate answer using local feature-based heuristic model when LLM is unavailable.
 * Analyzes word count, prompt keyword overlap, technical vocabulary density, and structure.
 * Returns scores strictly on the standard 0.0 - 10.0 scale with evaluatedBy: 'heuristic'.
 *
 * @param {Object} params
 * @param {Object} params.question - Question object
 * @param {string} params.candidateAnswer - Candidate's text answer
 * @returns {Object} Heuristic rubric evaluation result
 */
export function evaluateRubricHeuristic({ question, candidateAnswer = '' }) {
  const text = (candidateAnswer || '').trim();
  const words = text.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  const idealText = (question.idealAnswer || question.prompt || '').toLowerCase();
  const idealWords = idealText.split(/\W+/).filter((w) => w.length > 3);

  // Overlap ratio with benchmark ideal answer / question prompt keywords
  let matchedCount = 0;
  const textLower = text.toLowerCase();
  for (const w of idealWords) {
    if (textLower.includes(w)) {
      matchedCount++;
    }
  }
  const overlapRatio = idealWords.length > 0 ? Math.min(1.0, matchedCount / Math.max(5, idealWords.length * 0.4)) : 0.5;

  // Technical term matches
  const techTerms = [
    'architecture', 'cache', 'database', 'latency', 'scale', 'async', 'microservice',
    'transaction', 'index', 'lock', 'event', 'api', 'state', 'security', 'memory',
    'throughput', 'protocol', 'algorithm', 'complexity', 'thread', 'query', 'schema'
  ];
  const techMatches = techTerms.filter((term) => textLower.includes(term));
  const techDensity = Math.min(1.0, techMatches.length / 3);

  // Structural quality indicators (paragraphs, punctuation, lists)
  const hasParagraphs = text.includes('\n');
  const hasStructure = text.includes('.') || text.includes('-') || text.includes('1.') || hasParagraphs;

  // Compute 0.0 - 10.0 scale dimension scores
  let baseScore = wordCount < 5 ? 1.0 : wordCount < 15 ? 3.0 : wordCount < 30 ? 5.0 : 6.5;

  const correctness = Math.min(10.0, Math.max(1.0, baseScore * 0.7 + overlapRatio * 3.5));
  const depth = Math.min(10.0, Math.max(1.0, (baseScore - 1.0) * 0.5 + techDensity * 4.5 + (wordCount > 50 ? 1.5 : 0)));
  const clarity = Math.min(10.0, Math.max(1.0, baseScore * 0.8 + (hasStructure ? 1.5 : 0)));
  const completeness = Math.min(10.0, Math.max(1.0, baseScore * 0.6 + overlapRatio * 3.0 + (wordCount >= 40 ? 1.5 : 0)));
  const relevance = Math.min(10.0, Math.max(1.0, Math.min(baseScore + 1.0, 4.0 + overlapRatio * 5.5)));

  const scores = {
    correctness: Number(correctness.toFixed(1)),
    depth: Number(depth.toFixed(1)),
    clarity: Number(clarity.toFixed(1)),
    completeness: Number(completeness.toFixed(1)),
    relevance: Number(relevance.toFixed(1))
  };

  // Find genuine candidate excerpt as evidence quote
  const candidateSentences = text
    .split(/[.?!;\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 10 && verifyQuoteInAnswer(s, text));
  const sampleQuote = candidateSentences[0] || (words.length >= 3 ? words.slice(0, 5).join(' ') : text);
  const verifiedEvidence = sampleQuote && verifyQuoteInAnswer(sampleQuote, text) ? [sampleQuote] : [];

  const dimensionDetails = {};
  for (const dim of ['correctness', 'depth', 'clarity', 'completeness', 'relevance']) {
    dimensionDetails[dim] = {
      score: scores[dim],
      variance: 0.0,
      mean: scores[dim],
      justification: `Offline heuristic estimate for ${dim} based on response length (${wordCount} words), keyword overlap, and structural analysis.`,
      evidenceQuotes: verifiedEvidence,
      verifiedQuotes: verifiedEvidence,
      quoteVerificationDetails: verifiedEvidence.map((q) => ({ quote: q, isVerified: true }))
    };
  }

  return {
    rubricScores: scores,
    dimensionDetails,
    dimensionStats: {
      correctness: { scores: [scores.correctness], median: scores.correctness, variance: 0, mean: scores.correctness },
      depth: { scores: [scores.depth], median: scores.depth, variance: 0, mean: scores.depth },
      clarity: { scores: [scores.clarity], median: scores.clarity, variance: 0, mean: scores.clarity },
      completeness: { scores: [scores.completeness], median: scores.completeness, variance: 0, mean: scores.completeness },
      relevance: { scores: [scores.relevance], median: scores.relevance, variance: 0, mean: scores.relevance }
    },
    averageVariance: 0.0,
    totalVariance: 0.0,
    promptVersion: 'heuristic-v1.0.0',
    model: 'local-heuristic-ridge',
    evaluatedBy: 'heuristic',
    isHeuristic: true,
    runCount: 1,
    meta: {
      latencyMs: 1,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
      passesRun: 0,
      cacheHit: false
    },
    evaluatedAt: new Date().toISOString()
  };
}

/**
 * Evaluates candidate answer across 5 rubric dimensions:
 * - Checks 24-hour cache for identical evaluations
 * - Adaptive passes: runs 1 pass, then checks if 2 extra passes needed
 * - Per-call timeout (default 8s) with AbortController and 1 retry with jitter
 * - Falls back to local heuristic model on failure/timeout
 * - Computes median, variance, verified quotes, and telemetry meta
 *
 * @param {Object} params
 * @param {Object} params.question - Question object with title, prompt, idealAnswer
 * @param {string} params.candidateAnswer - Candidate's written answer
 * @param {number} [params.runCount] - Forced run count override (default: adaptive)
 * @param {boolean} [params.adaptive] - Whether adaptive passes are enabled (default: true if runCount is undefined)
 * @param {boolean} [params.isFlaggedSession=false] - If flagged, forces 3 passes
 * @param {number} [params.timeoutMs=8000] - Per-call timeout in ms
 * @param {number} [params.maxRetries=1] - Number of retries on timeout/error
 * @param {Object} [params.options]
 * @returns {Promise<Object>} Aggregated rubric evaluation
 */
export async function evaluateRubric({
  question,
  candidateAnswer,
  runCount,
  adaptive,
  isFlaggedSession = false,
  timeoutMs = parseInt(process.env.LLM_PER_CALL_TIMEOUT_MS, 10) || 8000,
  maxRetries = 1,
  options = {}
}) {
  const startTime = Date.now();
  const model = env.GEMINI_MODEL || 'gemini-1.5-flash';
  const dimensions = ['correctness', 'depth', 'clarity', 'completeness', 'relevance'];
  const promptVersion = RUBRIC_PROMPT_VERSION;

  // 1. Check 24-hour cache
  const cacheKey = scoringCache.generateKey({
    promptVersion,
    model,
    questionId: question?._id || question?.id,
    candidateAnswer
  });

  if (!options.bypassCache) {
    const cached = scoringCache.get(cacheKey);
    if (cached) {
      return cached;
    }
  }

  // Determine whether to use adaptive pass logic
  // If runCount is explicitly passed and adaptive is not true, respect runCount
  const useAdaptive = adaptive === true || (runCount === undefined && adaptive !== false);
  const flagged = Boolean(isFlaggedSession || options.isFlaggedSession);

  try {
    const rawRuns = [];
    let totalPromptChars = 0;
    let totalCompletionChars = 0;

    if (!useAdaptive) {
      // Fixed run count mode (e.g. forced 3 runs)
      const count = runCount || 3;
      const passPromises = [];
      for (let i = 0; i < count; i++) {
        passPromises.push(
          runSingleRubricPassWithTimeoutAndRetry({
            question,
            candidateAnswer,
            passIndex: i,
            timeoutMs,
            maxRetries
          })
        );
      }
      const results = await Promise.all(passPromises);
      for (const res of results) {
        rawRuns.push(res.data);
        totalPromptChars += res.promptLength;
        totalCompletionChars += res.rawLength;
      }
    } else if (flagged) {
      // Flagged session: always run all 3 passes
      const passPromises = [];
      for (let i = 0; i < 3; i++) {
        passPromises.push(
          runSingleRubricPassWithTimeoutAndRetry({
            question,
            candidateAnswer,
            passIndex: i,
            timeoutMs,
            maxRetries
          })
        );
      }
      const results = await Promise.all(passPromises);
      for (const res of results) {
        rawRuns.push(res.data);
        totalPromptChars += res.promptLength;
        totalCompletionChars += res.rawLength;
      }
    } else {
      // Adaptive mode: Run Pass 1 first
      const pass1 = await runSingleRubricPassWithTimeoutAndRetry({
        question,
        candidateAnswer,
        passIndex: 0,
        timeoutMs,
        maxRetries
      });

      rawRuns.push(pass1.data);
      totalPromptChars += pass1.promptLength;
      totalCompletionChars += pass1.rawLength;

      // Evaluate whether to trigger the other 2 passes
      const decision = checkShouldRunMultiPasses({
        firstPass: pass1.data,
        candidateAnswer,
        isFlaggedSession: false
      });

      if (decision.shouldRunMultiPass) {
        // Run Pass 2 and Pass 3 in parallel
        const extraPromises = [
          runSingleRubricPassWithTimeoutAndRetry({
            question,
            candidateAnswer,
            passIndex: 1,
            timeoutMs,
            maxRetries
          }),
          runSingleRubricPassWithTimeoutAndRetry({
            question,
            candidateAnswer,
            passIndex: 2,
            timeoutMs,
            maxRetries
          })
        ];

        const extraResults = await Promise.all(extraPromises);
        for (const res of extraResults) {
          rawRuns.push(res.data);
          totalPromptChars += res.promptLength;
          totalCompletionChars += res.rawLength;
        }
      }
    }

    // Group scores by dimension & compute statistics
    const dimensionStats = {};
    const medianRubricScores = {};
    const dimensionDetails = {};
    let totalVariance = 0;

    for (const dim of dimensions) {
      const scores = rawRuns.map((r) => r[dim]?.score ?? 5.0);
      const { median, variance, mean } = calculateMedianAndVariance(scores);

      dimensionStats[dim] = { scores, median, variance, mean };
      medianRubricScores[dim] = median;
      totalVariance += variance;

      // Representative run closest to median
      let bestRunIndex = 0;
      let minDiff = Infinity;
      for (let i = 0; i < rawRuns.length; i++) {
        const diff = Math.abs((rawRuns[i][dim]?.score ?? 5.0) - median);
        if (diff < minDiff) {
          minDiff = diff;
          bestRunIndex = i;
        }
      }

      const representative = rawRuns[bestRunIndex][dim] || {
        justification: '',
        evidenceQuotes: []
      };

      const rawQuotes = representative.evidenceQuotes || [];
      const verifiedQuotes = [];
      const quoteVerificationDetails = [];

      for (const quote of rawQuotes) {
        const isVerified = verifyQuoteInAnswer(quote, candidateAnswer);
        quoteVerificationDetails.push({ quote, isVerified });
        if (isVerified) {
          verifiedQuotes.push(quote);
        }
      }

      dimensionDetails[dim] = {
        score: median,
        variance,
        mean,
        justification: representative.justification,
        evidenceQuotes: verifiedQuotes,
        verifiedQuotes,
        quoteVerificationDetails
      };
    }

    const averageVariance = Number((totalVariance / dimensions.length).toFixed(4));
    const latencyMs = Math.max(1, Date.now() - startTime);

    // Token estimation & Gemini 1.5 Flash cost calculation ($0.075 / 1M in, $0.30 / 1M out)
    const promptTokens = Math.max(10, Math.ceil(totalPromptChars / 4));
    const completionTokens = Math.max(10, Math.ceil(totalCompletionChars / 4));
    const totalTokens = promptTokens + completionTokens;
    const estimatedCostUsd = Number(((promptTokens * 0.000000075) + (completionTokens * 0.0000003)).toFixed(6));

    const result = {
      rubricScores: medianRubricScores,
      dimensionDetails,
      dimensionStats,
      averageVariance,
      totalVariance: Number(totalVariance.toFixed(4)),
      promptVersion,
      model,
      evaluatedBy: 'llm',
      isHeuristic: false,
      runCount: rawRuns.length,
      meta: {
        latencyMs,
        promptTokens,
        completionTokens,
        totalTokens,
        estimatedCostUsd,
        passesRun: rawRuns.length,
        cacheHit: false
      },
      evaluatedAt: new Date().toISOString()
    };

    // Store in 24-hour cache
    scoringCache.set(cacheKey, result);

    return result;
  } catch (error) {
    logger.warn(
      `[RubricScorer] LLM rubric evaluation failed or timed out (${error.message}). Falling back to local heuristic scorer.`
    );
    const heuristic = evaluateRubricHeuristic({ question, candidateAnswer });
    heuristic.meta.latencyMs = Date.now() - startTime;
    return heuristic;
  }
}

export default {
  evaluateRubric,
  evaluateRubricHeuristic,
  checkShouldRunMultiPasses,
  verifyQuoteInAnswer,
  calculateMedianAndVariance,
  normalizeTextForSearch,
  RUBRIC_PROMPT_VERSION
};
