import React, { useMemo, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Legend
} from 'recharts';
import {
  Atom,
  Sliders,
  Sparkles,
  BookOpen,
  Target,
  Activity,
  CheckCircle2
} from 'lucide-react';
import { Link } from 'react-router-dom';

function renderLatex(tex, displayMode = true) {
  return katex.renderToString(tex, {
    displayMode,
    throwOnError: false,
    strict: false
  });
}

const BENCHMARK_ITEMS = [
  { id: 'easy', name: 'Easy Conceptual (b = -1.5, a = 1.1)', shortName: 'Easy', a: 1.1, b: -1.5, color: '#38bdf8' },
  { id: 'medium', name: 'Medium Systems (b = 0.0, a = 1.3)', shortName: 'Medium', a: 1.3, b: 0.0, color: '#52D68A' },
  { id: 'hard', name: 'Hard Architecture (b = +1.5, a = 1.5)', shortName: 'Hard', a: 1.5, b: 1.5, color: '#f59e0b' },
  { id: 'expert', name: 'High-Discrimination (b = +0.5, a = 1.6)', shortName: 'High-Disc', a: 1.6, b: 0.5, color: '#c084fc' }
];

function compute3PLProbability(theta, a, b, c) {
  const expTerm = Math.exp(-a * (theta - b));
  const p = c + (1 - c) / (1 + expTerm);
  return Math.max(1e-6, Math.min(1 - 1e-6, p));
}

function computeFisherInformation(theta, a, b, c) {
  const p = compute3PLProbability(theta, a, b, c);
  const q = 1 - p;
  if (p <= c || c >= 1) return 0;
  const info = (a * a * Math.pow(p - c, 2) * q) / (Math.pow(1 - c, 2) * p);
  return Number(Math.max(0, info).toFixed(4));
}

const FORMULA_CARDS = [
  {
    id: '3pl',
    badge: 'IRT Response Model',
    title: '3-Parameter Logistic (3PL) Probability',
    tex: String.raw`P_i(\theta) = c_i + \frac{1 - c_i}{1 + e^{-a_i(\theta - b_i)}}`,
    summary:
      'Models the probability that a candidate with latent ability theta answers item i correctly given discrimination a_i, difficulty b_i, and pseudo-guessing floor c_i (0.25 for 4-option MCQ, 0 for open-ended/coding).'
  },
  {
    id: 'fisher',
    badge: 'CAT Item Selection',
    title: 'Fisher Item Information Function',
    tex: String.raw`I_i(\theta) = a_i^2 \cdot \frac{\left(P_i(\theta) - c_i\right)^2}{(1 - c_i)^2} \cdot \frac{1 - P_i(\theta)}{P_i(\theta)}`,
    summary:
      'Measures how much precision item i contributes around ability theta. AdaptIQ picks the next unasked item maximizing I_i(theta) with Sympson-Hetter exposure caps (k_max = 0.25) and first-3-question randomization.'
  },
  {
    id: 'eap',
    badge: '41-Point Quadrature',
    title: 'Expected A Posteriori (EAP) & SEM Stopping',
    tex: String.raw`\hat{\theta}_{\text{EAP}} = \frac{\sum_{q=1}^{41} \theta_q L(\mathbf{u}\mid\theta_q)\pi(\theta_q)}{\sum_{q=1}^{41} L(\mathbf{u}\mid\theta_q)\pi(\theta_q)}, \quad \text{SE}(\hat{\theta}) = \sqrt{\frac{\sum_{q=1}^{41} (\theta_q - \hat{\theta}_{\text{EAP}})^2 L(\mathbf{u}\mid\theta_q)\pi(\theta_q)}{\sum_{q=1}^{41} L(\mathbf{u}\mid\theta_q)\pi(\theta_q)}}`,
    summary:
      'Integrates the likelihood over a 41-point N(0,1) quadrature grid across [-4, +4]. Adaptive testing stops early as soon as SE(theta) <= 0.30 (after at least 5 items) or at 20 questions.'
  },
  {
    id: 'bkt',
    badge: 'Prerequisite Mastery',
    title: 'Bayesian Knowledge Tracing (BKT) Update',
    tex: String.raw`P(L_t \mid \text{correct}) = \frac{P(L_{t-1})(1 - p_S)}{P(L_{t-1})(1 - p_S) + (1 - P(L_{t-1}))p_G}, \quad P(L_t)_{\text{next}} = P(L_t \mid \text{obs}) + (1 - P(L_t \mid \text{obs}))p_T`,
    summary:
      'Tracks continuous mastery probability per skill node (p_L0 = 0.20, p_T = 0.15, p_G = 0.15, p_S = 0.10) across the 83-skill DAG so blocked root-cause prerequisites are surfaced automatically.'
  }
];

export const AboutSciencePage = () => {
  const [theta, setTheta] = useState(0.5);
  const [guessingMode, setGuessingMode] = useState('open'); // 'open' (c=0) | 'mcq' (c=0.25)
  const cParam = guessingMode === 'mcq' ? 0.25 : 0.0;

  const formulasHtml = useMemo(
    () =>
      FORMULA_CARDS.map((card) => ({
        ...card,
        html: renderLatex(card.tex, true)
      })),
    []
  );

  const curveData = useMemo(() => {
    const rows = [];
    for (let t = -3.5; t <= 3.501; t += 0.2) {
      const roundedT = Number(t.toFixed(1));
      const row = { theta: roundedT };
      let totalInfo = 0;
      BENCHMARK_ITEMS.forEach((item) => {
        const info = computeFisherInformation(roundedT, item.a, item.b, cParam);
        row[item.id] = info;
        totalInfo += info;
      });
      row.totalScaled = Number((totalInfo / 2).toFixed(4));
      rows.push(row);
    }
    return rows;
  }, [cParam]);

  const currentSnapshot = useMemo(() => {
    const itemsAtTheta = BENCHMARK_ITEMS.map((item) => ({
      ...item,
      probability: compute3PLProbability(theta, item.a, item.b, cParam),
      information: computeFisherInformation(theta, item.a, item.b, cParam)
    }));
    const bestItem = [...itemsAtTheta].sort((x, y) => y.information - x.information)[0];
    const totalInfo = itemsAtTheta.reduce((s, item) => s + item.information, 0);
    const impliedSe = totalInfo > 0 ? Number((1 / Math.sqrt(totalInfo)).toFixed(3)) : 1.0;
    return { itemsAtTheta, bestItem, totalInfo: Number(totalInfo.toFixed(3)), impliedSe };
  }, [theta, cParam]);

  return (
    <div className="min-h-screen bg-[#0B192C] text-white py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-10">
        {/* Hero Header */}
        <header className="bg-[#0F2238] border border-[#1B3A60] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-[#52D68A]/15 text-[#52D68A] border border-[#52D68A]/30">
              <Atom className="w-3.5 h-3.5" /> Psychometric &amp; ML Foundations
            </span>
            <Link
              to="/login"
              className="text-xs font-semibold text-[#52D68A] hover:underline flex items-center gap-1"
            >
              Try Demo Assessment &rarr;
            </Link>
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
            About the Science Behind AdaptIQ
          </h1>
          <p className="text-sm text-slate-300 max-w-3xl leading-relaxed">
            Every interview score, stopping rule, skill prerequisite diagnostic, and fairness audit in AdaptIQ is backed
            by closed-form psychometric mathematics: <strong>3PL Item Response Theory</strong>,{' '}
            <strong>Maximum Fisher Information CAT</strong>, <strong>41-Point EAP Quadrature</strong>, and{' '}
            <strong>Bayesian Knowledge Tracing</strong>.
          </p>
        </header>

        {/* Live Interactive Ability & Fisher Information Widget */}
        <section
          className="bg-[#0F2238] border-2 border-[#52D68A]/40 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6"
          data-testid="science-interactive-widget"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#1B3A60]">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#52D68A] flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5" /> Interactive CAT Simulation
              </div>
              <h2 className="text-xl font-extrabold text-white mt-1">
                Move Candidate Ability (&theta;) &amp; Watch Item Information Curves
              </h2>
              <p className="text-xs text-slate-300 mt-1">
                Fisher information peaks near an item&apos;s difficulty <code>b</code>. Drag &theta; left or right to
                watch AdaptIQ automatically switch which question maximizes measurement precision.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setGuessingMode('open')}
                data-testid="mode-open-btn"
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                  guessingMode === 'open'
                    ? 'bg-[#52D68A] text-[#0B192C] border-[#52D68A]'
                    : 'bg-[#0B192C] text-slate-300 border-[#1B3A60] hover:border-slate-500'
                }`}
              >
                Open-Ended (c = 0)
              </button>
              <button
                type="button"
                onClick={() => setGuessingMode('mcq')}
                data-testid="mode-mcq-btn"
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                  guessingMode === 'mcq'
                    ? 'bg-[#52D68A] text-[#0B192C] border-[#52D68A]'
                    : 'bg-[#0B192C] text-slate-300 border-[#1B3A60] hover:border-slate-500'
                }`}
              >
                4-Opt MCQ (c = 0.25)
              </button>
            </div>
          </div>

          {/* Slider Control + Live KPIs */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-center">
            <div className="lg:col-span-2 p-4 rounded-2xl bg-[#0B192C] border border-[#1B3A60] space-y-3">
              <div className="flex items-center justify-between">
                <label htmlFor="theta-slider" className="text-xs font-bold text-white">
                  Candidate Latent Ability (&theta;)
                </label>
                <span
                  data-testid="science-theta-value"
                  className="px-3 py-1 rounded-full bg-[#52D68A]/15 text-[#52D68A] border border-[#52D68A]/30 font-mono text-sm font-extrabold"
                >
                  &theta; = {theta >= 0 ? `+${theta.toFixed(1)}` : theta.toFixed(1)}
                </span>
              </div>
              <input
                id="theta-slider"
                data-testid="science-theta-slider"
                type="range"
                min="-3"
                max="3"
                step="0.1"
                value={theta}
                onChange={(e) => setTheta(Number(e.target.value))}
                className="w-full accent-[#52D68A] cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>-3.0 (Novice)</span>
                <span>0.0 (Median Population)</span>
                <span>+3.0 (Principal)</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[#071322] border border-[#52D68A]/30 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                CAT Optimal Next Selection
              </div>
              <div className="text-sm font-extrabold text-[#52D68A] flex items-center gap-1.5" data-testid="cat-best-item">
                <Target className="w-4 h-4 shrink-0" />
                {currentSnapshot.bestItem.shortName} Item
              </div>
              <div className="text-xs text-slate-300">
                Peak Fisher Info:{' '}
                <strong className="font-mono text-white">
                  {currentSnapshot.bestItem.information.toFixed(3)}
                </strong>
              </div>
              <div className="text-[11px] text-slate-400 pt-1 border-t border-[#1B3A60]/70">
                4-Item Test Info: <strong className="text-white font-mono">{currentSnapshot.totalInfo}</strong> &bull; Implied SE:{' '}
                <strong className="text-white font-mono">{currentSnapshot.impliedSe}</strong>
              </div>
            </div>
          </div>

          {/* Item Information Curve Chart */}
          <div className="bg-[#071322] rounded-2xl border border-[#1B3A60] p-4 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-400 flex-wrap gap-2">
              <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[#52D68A]" />
                Item Information Curves I_i(&theta;) Across Ability Range [-3.5, +3.5]
              </span>
              <span>Vertical marker tracks candidate &theta; = {theta.toFixed(1)}</span>
            </div>
            <div className="w-full h-72 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={curveData} margin={{ top: 12, right: 16, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1B3A60" opacity={0.45} />
                  <XAxis dataKey="theta" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B192C',
                      border: '1px solid #1B3A60',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#fff'
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <ReferenceLine
                    x={Number(theta.toFixed(1))}
                    stroke="#ffffff"
                    strokeDasharray="4 4"
                    label={{ value: `theta=${theta.toFixed(1)}`, fill: '#fff', fontSize: 10, position: 'top' }}
                  />
                  {BENCHMARK_ITEMS.map((item) => (
                    <Line
                      key={item.id}
                      type="monotone"
                      dataKey={item.id}
                      name={item.shortName}
                      stroke={item.color}
                      strokeWidth={2.5}
                      dot={false}
                      activeDot={{ r: 5 }}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Per-Item Live Readout Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {currentSnapshot.itemsAtTheta.map((item) => {
              const isBest = item.id === currentSnapshot.bestItem.id;
              return (
                <div
                  key={item.id}
                  data-testid={`science-item-card-${item.id}`}
                  className={`p-3.5 rounded-xl border transition ${
                    isBest
                      ? 'bg-[#52D68A]/10 border-[#52D68A]/60 shadow-lg'
                      : 'bg-[#0B192C] border-[#1B3A60]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-bold text-white" style={{ color: item.color }}>
                      {item.shortName}
                    </span>
                    {isBest && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#52D68A] text-[#0B192C] flex items-center gap-0.5">
                        <CheckCircle2 className="w-2.5 h-2.5" /> Selected
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    a = {item.a}, b = {item.b}, c = {cParam}
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="text-slate-300">P(&theta;): <b>{(item.probability * 100).toFixed(1)}%</b></span>
                    <span className="font-mono font-bold text-white">I: {item.information.toFixed(3)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* KaTeX Rendered Psychometric Equations */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#52D68A]" />
            Core Mathematical Formulas (Rendered with KaTeX)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {formulasHtml.map((card) => (
              <article
                key={card.id}
                data-testid={`formula-card-${card.id}`}
                className="bg-[#0F2238] border border-[#1B3A60] rounded-2xl p-5 sm:p-6 space-y-3 flex flex-col justify-between shadow-xl"
              >
                <div className="space-y-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                    <Sparkles className="w-3 h-3" /> {card.badge}
                  </span>
                  <h3 className="text-base font-bold text-white">{card.title}</h3>
                  <div
                    className="p-3.5 rounded-xl bg-[#071322] border border-[#1B3A60] overflow-x-auto text-slate-100"
                    dangerouslySetInnerHTML={{ __html: card.html }}
                  />
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{card.summary}</p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

export default AboutSciencePage;
