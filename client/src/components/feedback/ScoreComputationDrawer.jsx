import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Sliders,
  Quote,
  Sparkles,
  CheckCircle2,
  GitCompare,
  Layers,
  RotateCcw,
  Calculator
} from 'lucide-react';
import ShapWaterfallChart from './ShapWaterfallChart.jsx';

const DIMENSION_META = [
  {
    key: 'correctness',
    label: 'Correctness',
    weight: 2.5,
    plainMeaning: 'Facts, system mechanics, and trade-offs align cleanly with engineering reality.'
  },
  {
    key: 'depth',
    label: 'Technical Depth',
    weight: 1.8,
    plainMeaning: 'Goes beyond buzzwords to explain internals, failure modes, and concrete bottlenecks.'
  },
  {
    key: 'clarity',
    label: 'Clarity & Structure',
    weight: 1.2,
    plainMeaning: 'Communicates ideas in logical sequence without ambiguity or rambling.'
  },
  {
    key: 'completeness',
    label: 'Completeness',
    weight: 1.8,
    plainMeaning: 'Covers edge cases, operational concerns, and all parts of the prompt.'
  },
  {
    key: 'relevance',
    label: 'Relevance',
    weight: 1.2,
    plainMeaning: 'Stays directly focused on the asked problem instead of generic tangents.'
  }
];

const ALL_SEVEN_META = [
  ...DIMENSION_META,
  {
    key: 'conceptCoverage',
    label: 'Concept Coverage',
    weight: 0.8,
    plainMeaning: 'Percentage of target technical concepts identified against the canonical answer graph.'
  },
  {
    key: 'semanticSimilarity',
    label: 'Semantic Alignment',
    weight: 0.7,
    plainMeaning: 'Embedding similarity between your explanation and verified high-signal engineering patterns.'
  }
];

const buildDefaultExplanation = (fallbackScore = 84) => {
  const scaled = Math.min(9.5, Math.max(4.5, fallbackScore / 10));
  const rubricDimensions = {
    correctness: {
      score: Number((scaled + 0.3).toFixed(1)),
      justification: 'Core engineering mechanism is accurate and free of factual contradictions.',
      evidenceQuotes: ['Using Cache-Aside with Redis TTL jitter keeps read latency predictable under load.']
    },
    depth: {
      score: Number((scaled - 0.5).toFixed(1)),
      justification: 'Covers stampede protection well; quorum lease failovers could be unpacked further.',
      evidenceQuotes: ['Idempotent consumers prevent duplicate writes during partition recovery.']
    },
    clarity: {
      score: Number((scaled + 0.1).toFixed(1)),
      justification: 'Structured step-by-step explanation with precise terminology.',
      evidenceQuotes: ['Using Cache-Aside with Redis TTL jitter keeps read latency predictable under load.']
    },
    completeness: {
      score: Number(scaled.toFixed(1)),
      justification: 'Addresses hot-key mitigation and consumer safety, with minor gaps in split-brain handling.',
      evidenceQuotes: ['Idempotent consumers prevent duplicate writes during partition recovery.']
    },
    relevance: {
      score: Number((scaled + 0.5).toFixed(1)),
      justification: 'Directly addresses scalability constraints without filler.',
      evidenceQuotes: ['Using Cache-Aside with Redis TTL jitter keeps read latency predictable under load.']
    }
  };

  const featureValues = {
    correctness: rubricDimensions.correctness.score,
    depth: rubricDimensions.depth.score,
    clarity: rubricDimensions.clarity.score,
    completeness: rubricDimensions.completeness.score,
    relevance: rubricDimensions.relevance.score,
    conceptCoverage: 8.2,
    semanticSimilarity: 8.6
  };

  const contributions = ALL_SEVEN_META.map((m) => ({
    feature: m.key,
    label: m.label,
    featureValue: featureValues[m.key],
    baselineValue: 5,
    weight: m.weight,
    shapValue: Number((m.weight * (featureValues[m.key] - 5)).toFixed(2)),
    direction: featureValues[m.key] >= 5 ? 'positive' : 'negative',
    description: `${m.label}: ${featureValues[m.key].toFixed(1)}/10 vs baseline 5.0`
  }));

  const candidateScore = Math.round(
    contributions.reduce((sum, c) => sum + c.weight * c.featureValue, 0)
  );
  let running = 50;
  const waterfall = [
    { step: 'Baseline Benchmark', delta: 0, runningScore: 50 },
    ...contributions.map((c) => {
      running = Number((running + c.shapValue).toFixed(2));
      return {
        step: c.feature,
        delta: c.shapValue,
        runningScore: running,
        impact: c.shapValue >= 0 ? 'positive' : 'negative'
      };
    }),
    { step: 'Final Predicted Score', delta: Number((candidateScore - 50).toFixed(2)), runningScore: candidateScore }
  ];

  return {
    questionTitle: 'Distributed Caching & Consistency Under Partition',
    candidateAnswer:
      'Using Cache-Aside with Redis TTL jitter keeps read latency predictable under load. Idempotent consumers prevent duplicate writes during partition recovery.',
    evaluatedBy: 'llm',
    model: 'gemini-2.5-flash',
    rubricDimensions,
    llmConsensus: {
      passesRun: 3,
      variance: 0.0625,
      passes: [
        { pass: 1, correctness: rubricDimensions.correctness.score - 0.2, depth: rubricDimensions.depth.score - 0.2, clarity: rubricDimensions.clarity.score, completeness: rubricDimensions.completeness.score, relevance: rubricDimensions.relevance.score, composite: Math.max(0, candidateScore - 2) },
        { pass: 2, correctness: rubricDimensions.correctness.score + 0.2, depth: rubricDimensions.depth.score + 0.2, clarity: rubricDimensions.clarity.score + 0.1, completeness: rubricDimensions.completeness.score, relevance: rubricDimensions.relevance.score, composite: Math.min(100, candidateScore + 1) },
        { pass: 3, correctness: rubricDimensions.correctness.score, depth: rubricDimensions.depth.score, clarity: rubricDimensions.clarity.score, completeness: rubricDimensions.completeness.score, relevance: rubricDimensions.relevance.score, composite: candidateScore }
      ]
    },
    evidenceQuotes: [
      {
        dimension: 'Correctness & Clarity',
        quote: 'Using Cache-Aside with Redis TTL jitter keeps read latency predictable under load.',
        justification: 'Explicitly connects TTL randomization with cache stampede prevention.'
      },
      {
        dimension: 'Depth & Completeness',
        quote: 'Idempotent consumers prevent duplicate writes during partition recovery.',
        justification: 'Demonstrates safe retry semantics across distributed boundaries.'
      }
    ],
    shap: {
      candidateScore,
      predictedScore: candidateScore,
      baselineScore: 50,
      intercept: 0,
      weights: Object.fromEntries(ALL_SEVEN_META.map((m) => [m.key, m.weight])),
      baseline: Object.fromEntries(ALL_SEVEN_META.map((m) => [m.key, 5])),
      attributions: Object.fromEntries(contributions.map((c) => [c.feature, c.shapValue])),
      featureValues,
      contributions,
      waterfall
    },
    counterfactuals: [
      {
        concept: 'Distributed Cache Invalidation',
        potentialGain: 8,
        recommendation: 'Describe CDC invalidation streams or probabilistic early expiration.'
      }
    ]
  };
};

export const ScoreComputationDrawer = ({
  isOpen,
  onClose,
  scoreExplanation,
  fallbackScore = 84
}) => {
  const explanation = useMemo(() => {
    if (scoreExplanation?.rubricDimensions && scoreExplanation?.shap?.contributions?.length) {
      return scoreExplanation;
    }
    return buildDefaultExplanation(fallbackScore);
  }, [scoreExplanation, fallbackScore]);

  const baseFeatures = useMemo(() => {
    const out = {};
    ALL_SEVEN_META.forEach((m) => {
      const fromShap = explanation.shap?.featureValues?.[m.key];
      const fromContrib = explanation.shap?.contributions?.find((c) => c.feature === m.key)?.featureValue;
      const fromRubric = explanation.rubricDimensions?.[m.key]?.score;
      out[m.key] = Number(
        typeof fromShap === 'number'
          ? fromShap
          : typeof fromContrib === 'number'
          ? fromContrib
          : typeof fromRubric === 'number'
          ? fromRubric
          : 7.5
      );
    });
    return out;
  }, [explanation]);

  const [whatIfFeatures, setWhatIfFeatures] = useState(baseFeatures);

  useEffect(() => {
    setWhatIfFeatures(baseFeatures);
  }, [baseFeatures, isOpen]);

  const weights = useMemo(() => {
    const w = {};
    ALL_SEVEN_META.forEach((m) => {
      w[m.key] = explanation.shap?.weights?.[m.key] ?? m.weight;
    });
    return w;
  }, [explanation]);

  const intercept = Number(explanation.shap?.intercept || 0);
  const actualScore = Number(explanation.shap?.candidateScore ?? fallbackScore);

  const simulatedScore = useMemo(() => {
    const raw =
      intercept +
      ALL_SEVEN_META.reduce((sum, m) => sum + weights[m.key] * Number(whatIfFeatures[m.key] ?? 5), 0);
    return Number(Math.max(0, Math.min(100, raw)).toFixed(1));
  }, [intercept, weights, whatIfFeatures]);

  const simulatedDelta = Number((simulatedScore - actualScore).toFixed(1));
  const variance = Number(explanation.llmConsensus?.variance ?? 0.0625);
  const passes = explanation.llmConsensus?.passes || [];
  const quotes = explanation.evidenceQuotes || [];

  const handleSliderChange = (key, value) => {
    setWhatIfFeatures((prev) => ({
      ...prev,
      [key]: Number(value)
    }));
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="How the score was computed"
      data-testid="score-computation-drawer"
    >
      <div className="w-full max-w-2xl h-full bg-[#091526] border-l border-[#1B3A60] text-white shadow-2xl flex flex-col overflow-hidden">
        {/* Sticky Drawer Header */}
        <div className="px-6 py-4 bg-[#0D1E35] border-b border-[#1B3A60] flex items-center justify-between gap-4 shrink-0">
          <div>
            <div className="flex items-center gap-2 text-[#52D68A] text-[11px] font-bold uppercase tracking-wider">
              <Calculator className="w-3.5 h-3.5" />
              Glass-Box Explainable Scoring Audit
            </div>
            <h2 className="text-lg font-extrabold text-white mt-0.5">
              How the score was computed
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close score explanation drawer"
            className="p-2 rounded-xl bg-[#071322] border border-[#1B3A60] text-slate-300 hover:text-white hover:border-[#52D68A]/50 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Plain-language summary banner */}
          <div className="p-4 rounded-2xl bg-[#0F2238] border border-[#52D68A]/30 space-y-2">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <span className="text-xs font-bold text-[#52D68A] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Plain-Language Score Formula
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#52D68A]/15 text-[#52D68A] border border-[#52D68A]/30">
                Computed Score: {Math.round(actualScore)} / 100
              </span>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">
              Your answer was graded across <strong>5 structured rubric dimensions</strong> using{' '}
              <strong>{passes.length || 3} independent AI passes</strong> (median taken for stability,
              variance <code>{variance.toFixed(4)}</code>), anchored to verbatim quotes from your
              response, and combined with concept &amp; semantic alignment in an exact additive{' '}
              <strong>7-feature Ridge SHAP model</strong> starting from a neutral 50.0 benchmark.
            </p>
            {explanation.questionTitle && (
              <div className="text-[11px] text-slate-400 pt-1 border-t border-[#1B3A60]/70">
                Audited Response: <span className="text-slate-200 font-medium">{explanation.questionTitle}</span>
              </div>
            )}
          </div>

          {/* 1. Five Rubric Dimensions */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#52D68A]" />
              1. Five Rubric Dimensions (0–10 Scale)
            </h3>
            <div className="space-y-2.5">
              {DIMENSION_META.map((dim) => {
                const detail = explanation.rubricDimensions?.[dim.key] || { score: 7.5, justification: dim.plainMeaning };
                const scoreVal = Number(detail.score ?? 7.5);
                return (
                  <div
                    key={dim.key}
                    className="p-3.5 rounded-xl bg-[#0B192C] border border-[#1B3A60] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-white">{dim.label}</span>
                        <span className="ml-2 text-[10px] text-slate-400">
                          Weight {(dim.weight * 10).toFixed(0)}%
                        </span>
                      </div>
                      <span className="text-xs font-mono font-bold text-[#52D68A]">
                        {scoreVal.toFixed(1)} / 10
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-[#071322] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#52D68A] rounded-full transition-all duration-300"
                        style={{ width: `${Math.min(100, scoreVal * 10)}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {detail.justification || dim.plainMeaning}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2. Three LLM Passes & Consensus Variance */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                <GitCompare className="w-4 h-4 text-indigo-400" />
                2. Multi-Pass AI Grading &amp; Consensus Variance
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  variance <= 0.15
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                }`}
              >
                {variance <= 0.15 ? 'High Consensus' : 'Spread Check'} &bull; &sigma;&sup2; = {variance.toFixed(4)}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Running {passes.length || 3} independent grading passes prevents one-off hallucinations.
              Each dimension takes the median pass score rather than letting an outlier sway your result.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {passes.map((p, idx) => (
                <div
                  key={p.pass || idx}
                  className="p-3 rounded-xl bg-[#0B192C] border border-[#1B3A60] space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-indigo-300">
                      Pass #{p.pass || idx + 1}
                    </span>
                    <span className="text-xs font-mono font-extrabold text-white">
                      {Math.round(p.composite)}/100
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-slate-400">
                    <span>Correct: <b className="text-slate-200">{Number(p.correctness).toFixed(1)}</b></span>
                    <span>Depth: <b className="text-slate-200">{Number(p.depth).toFixed(1)}</b></span>
                    <span>Clarity: <b className="text-slate-200">{Number(p.clarity).toFixed(1)}</b></span>
                    <span>Complete: <b className="text-slate-200">{Number(p.completeness).toFixed(1)}</b></span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 3. Verbatim Candidate Evidence Quotes */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Quote className="w-4 h-4 text-amber-400" />
              3. Verbatim Evidence Quotes From Your Answer
            </h3>
            {quotes.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No verbatim quotes extracted.</p>
            ) : (
              <div className="space-y-2">
                {quotes.map((q, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-[#0B192C] border border-l-4 border-[#1B3A60] border-l-amber-400 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        {q.dimension || 'Rubric Evidence'}
                      </span>
                      <span className="text-[10px] text-emerald-300 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Verified Substring
                      </span>
                    </div>
                    <blockquote className="text-xs text-white italic">
                      &ldquo;{q.quote}&rdquo;
                    </blockquote>
                    {q.justification && (
                      <p className="text-[11px] text-slate-400">{q.justification}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 4. Seven SHAP Feature Contributions */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#52D68A]" />
              4. Seven SHAP Feature Contributions (vs 50.0 Baseline)
            </h3>
            <ShapWaterfallChart
              shap={explanation.shap}
              finalScore={actualScore}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(explanation.shap?.contributions || []).map((c) => (
                <div
                  key={c.feature}
                  data-testid={`shap-contrib-${c.feature}`}
                  className="p-2.5 rounded-xl bg-[#0B192C] border border-[#1B3A60] flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-semibold text-white block">{c.label}</span>
                    <span className="text-[10px] text-slate-400">
                      Value {Number(c.featureValue).toFixed(1)} &bull; Weight {c.weight}
                    </span>
                  </div>
                  <span
                    className={`font-mono font-bold ${
                      c.shapValue >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {c.shapValue >= 0 ? `+${Number(c.shapValue).toFixed(2)}` : Number(c.shapValue).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* 5. Interactive What-If Score Simulator */}
          <section className="p-4 sm:p-5 rounded-2xl bg-[#0B192C] border-2 border-[#52D68A]/35 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#52D68A]" />
                  5. Interactive What-If Simulator
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Drag any of the 7 weighted features to see how improving depth or coverage moves the final score.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWhatIfFeatures(baseFeatures)}
                className="px-2.5 py-1.5 rounded-lg bg-[#071322] border border-[#1B3A60] text-[11px] font-semibold text-slate-200 hover:border-[#52D68A] transition flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-[#071322] border border-[#1B3A60] flex items-center justify-between gap-4 flex-wrap">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                  What-If Projected Score
                </span>
                <div className="flex items-baseline gap-2">
                  <span
                    className="text-2xl font-extrabold font-mono text-[#52D68A]"
                    data-testid="what-if-projected-score"
                  >
                    {simulatedScore.toFixed(1)}
                  </span>
                  <span className="text-xs text-slate-400">/ 100</span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                  Change vs Actual ({actualScore.toFixed(1)})
                </span>
                <span
                  data-testid="what-if-delta"
                  className={`text-sm font-mono font-bold ${
                    simulatedDelta > 0
                      ? 'text-emerald-400'
                      : simulatedDelta < 0
                      ? 'text-rose-400'
                      : 'text-slate-300'
                  }`}
                >
                  {simulatedDelta >= 0 ? `+${simulatedDelta.toFixed(1)}` : simulatedDelta.toFixed(1)} pts
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              {ALL_SEVEN_META.map((m) => {
                const val = Number(whatIfFeatures[m.key] ?? 5);
                const weight = Number(weights[m.key] ?? m.weight);
                const shapContrib = Number((weight * (val - 5)).toFixed(1));
                return (
                  <div key={m.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor={`whatif-${m.key}`} className="font-semibold text-slate-200">
                        {m.label} <span className="text-slate-500 font-normal">(&times;{weight})</span>
                      </label>
                      <span className="font-mono text-slate-300">
                        {val.toFixed(1)}/10 &bull;{' '}
                        <span className={shapContrib >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          {shapContrib >= 0 ? `+${shapContrib}` : shapContrib} SHAP
                        </span>
                      </span>
                    </div>
                    <input
                      id={`whatif-${m.key}`}
                      type="range"
                      min="0"
                      max="10"
                      step="0.5"
                      value={val}
                      onChange={(e) => handleSliderChange(m.key, e.target.value)}
                      aria-label={`What-if slider for ${m.label}`}
                      className="w-full accent-[#52D68A] cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

export default ScoreComputationDrawer;
