import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine
} from 'recharts';
import {
  Shield,
  Clock,
  Eye,
  EyeOff,
  Camera,
  AlertTriangle,
  CheckCircle2,
  Lock
} from 'lucide-react';

/**
 * Renders the Proctoring Integrity Timeline:
 * 1. Decayed Trust Score curve starting from 100 across chronological offsets
 * 2. Detailed chronological event breakdown with deductions & running score
 * 3. Privacy-blurred evidence snapshots that remain blurred until clicked by a reviewer
 */
export const IntegrityTimelineSection = ({
  integrityTimeline,
  integrityMetrics = {},
  auditLog = []
}) => {
  const [revealedIds, setRevealedIds] = useState({});

  const toggleSnapshotReveal = (id) => {
    setRevealedIds((prev) => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const startingScore = integrityTimeline?.startingScore ?? 100;
  const thresholdScore = integrityTimeline?.thresholdScore ?? 75;
  const finalScore =
    integrityTimeline?.finalScore ?? integrityMetrics?.trustScore ?? 100;

  const { decayedCurve, events, evidenceSnapshots } = useMemo(() => {
    if (integrityTimeline?.decayedCurve?.length) {
      return {
        decayedCurve: integrityTimeline.decayedCurve,
        events: integrityTimeline.events || [],
        evidenceSnapshots: integrityTimeline.evidenceSnapshots || []
      };
    }

    let running = startingScore;
    const curve = [
      { label: '0:00', offsetMinutes: 0, score: running, eventType: 'Session Started', deduction: 0 }
    ];
    const mappedEvents = (auditLog || []).map((ev, idx) => {
      const ded = Number(ev.deduction || ev.scoreDeduction || 0);
      running = Math.max(0, running - ded);
      const mins = (idx + 1) * 4;
      const label = `${mins}:00`;
      curve.push({
        label,
        offsetMinutes: mins,
        score: running,
        eventType: ev.eventType || 'proctor_event',
        deduction: ded
      });
      return {
        id: `fallback-${idx}`,
        eventType: ev.eventType || 'proctor_event',
        severity: ev.severity || (ded >= 10 ? 'HIGH' : 'WARNING'),
        deduction: ded,
        timeLabel: label,
        resultingScore: running,
        message: ev.metadata?.message || '',
        timestamp: ev.timestamp
      };
    });

    return {
      decayedCurve: curve,
      events: mappedEvents,
      evidenceSnapshots: []
    };
  }, [integrityTimeline, auditLog, startingScore]);

  const badgeTone = (severity = '') => {
    const s = String(severity).toUpperCase();
    if (s === 'CRITICAL' || s === 'RED') {
      return 'bg-rose-500/15 text-rose-300 border-rose-500/40';
    }
    if (s === 'HIGH' || s === 'ORANGE') {
      return 'bg-orange-500/15 text-orange-300 border-orange-500/40';
    }
    return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
  };

  return (
    <div
      className="bg-[#0B192C] rounded-2xl border border-[#1B3A60] p-4 sm:p-6 space-y-5"
      data-testid="integrity-timeline-section"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#1B3A60]/80">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#52D68A]" />
            Integrity Timeline &amp; Decayed Trust Curve
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Starts at {startingScore} pts and applies time-stamped event deductions. Review threshold: {thresholdScore} pts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full text-xs font-mono font-bold bg-[#071322] border border-[#1B3A60] text-[#52D68A]">
            Final Integrity: {finalScore} / 100
          </span>
        </div>
      </div>

      {/* 1. Decayed Score Curve Chart */}
      <div className="bg-[#071322] rounded-xl border border-[#1B3A60] p-4 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="font-semibold text-slate-200">Decayed Score Curve Over Session Time</span>
          <span>Dashed line = {thresholdScore}-pt review floor</span>
        </div>
        <div className="w-full h-52 min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={decayedCurve} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="integrityDecayGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#52D68A" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#52D68A" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1B3A60" opacity={0.5} />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
              <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={11} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0B192C',
                  border: '1px solid #1B3A60',
                  borderRadius: '10px',
                  fontSize: '12px',
                  color: '#fff'
                }}
                formatter={(val, _name, item) => [
                  `${val} pts (${item?.payload?.eventType || 'Point'})`,
                  'Trust Score'
                ]}
              />
              <ReferenceLine
                y={thresholdScore}
                stroke="#f59e0b"
                strokeDasharray="4 4"
                label={{ value: `Threshold (${thresholdScore})`, fill: '#fbbf24', fontSize: 10, position: 'insideBottomRight' }}
              />
              <Area
                type="stepAfter"
                dataKey="score"
                stroke="#52D68A"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#integrityDecayGrad)"
                dot={{ r: 4, fill: '#52D68A', strokeWidth: 2, stroke: '#071322' }}
                activeDot={{ r: 6 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 2. Chronological Event Timeline */}
      <div className="space-y-2.5">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
          <Clock className="w-3.5 h-3.5 text-[#52D68A]" />
          Chronological Integrity Events ({events.length})
        </h4>
        {events.length === 0 ? (
          <div className="p-3 bg-emerald-500/10 rounded-xl border border-emerald-500/20 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>No integrity anomalies occurred. Trust score remained 100 throughout the interview.</span>
          </div>
        ) : (
          <div className="space-y-2">
            {events.map((ev, idx) => (
              <div
                key={ev.id || idx}
                data-testid={`timeline-event-${idx}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-[#071322] border border-[#1B3A60]"
              >
                <div className="flex items-start gap-2.5">
                  <span className="px-2 py-0.5 rounded-md bg-[#0F2238] border border-[#1B3A60] font-mono text-[10px] text-[#52D68A] shrink-0 mt-0.5">
                    +{ev.timeLabel || `${(idx + 1) * 4}:00`}
                  </span>
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-white capitalize">
                        {String(ev.eventType || 'proctor_event').replace(/_/g, ' ')}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${badgeTone(ev.severity)}`}>
                        {ev.severity}
                      </span>
                    </div>
                    {ev.message && (
                      <p className="text-[11px] text-slate-400">{ev.message}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3 sm:text-right shrink-0">
                  {ev.deduction > 0 && (
                    <span className="text-xs font-mono font-bold text-rose-400">
                      -{ev.deduction} pts
                    </span>
                  )}
                  <span className="text-xs font-mono text-slate-300">
                    Score &rarr; <b className="text-white">{ev.resultingScore ?? finalScore}</b>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Evidence Snapshots (Blurred until Reviewer Clicks) */}
      <div className="space-y-2.5 pt-2 border-t border-[#1B3A60]/70">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
            <Camera className="w-3.5 h-3.5 text-amber-400" />
            Proctoring Evidence Snapshots ({evidenceSnapshots.length})
          </h4>
          <span className="text-[10px] text-slate-400 flex items-center gap-1">
            <Lock className="w-3 h-3 text-amber-400" /> Privacy-blurred by default &bull; Click a snapshot to inspect
          </span>
        </div>

        {evidenceSnapshots.length === 0 ? (
          <p className="text-xs text-slate-400 italic">
            No camera snapshot captures were attached to this session.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {evidenceSnapshots.map((snap, idx) => {
              const snapId = snap.id || `snap-${idx}`;
              const isRevealed = Boolean(revealedIds[snapId]);
              const imgSrc = snap.snapshotDataUrl || snap.imageUrl;

              return (
                <div
                  key={snapId}
                  data-testid={`evidence-snapshot-card-${idx}`}
                  className="rounded-xl bg-[#071322] border border-[#1B3A60] overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => toggleSnapshotReveal(snapId)}
                    data-testid={`evidence-snapshot-toggle-${idx}`}
                    aria-pressed={isRevealed}
                    className="relative w-full h-44 bg-[#040c17] overflow-hidden group text-left focus:outline-none focus:ring-2 focus:ring-[#52D68A]"
                  >
                    <img
                      src={imgSrc}
                      alt={snap.label || `Evidence snapshot ${idx + 1}`}
                      data-testid={`evidence-snapshot-img-${idx}`}
                      className={`w-full h-full object-cover transition-all duration-300 ${
                        isRevealed ? 'blur-none scale-100' : 'blur-md scale-105 opacity-70'
                      }`}
                    />
                    {!isRevealed ? (
                      <div
                        data-testid={`evidence-snapshot-blur-overlay-${idx}`}
                        className="absolute inset-0 bg-[#071322]/55 backdrop-blur-sm flex flex-col items-center justify-center gap-1.5 text-center p-3"
                      >
                        <div className="p-2 rounded-full bg-[#0F2238] border border-amber-400/50 text-amber-300">
                          <Eye className="w-4 h-4" />
                        </div>
                        <span className="text-xs font-bold text-white">
                          Blurred for Candidate Privacy
                        </span>
                        <span className="text-[11px] text-slate-300">
                          Click to reveal evidence snapshot
                        </span>
                      </div>
                    ) : (
                      <span className="absolute top-2 right-2 px-2 py-1 rounded-md bg-black/75 text-[10px] font-semibold text-white flex items-center gap-1 border border-white/15">
                        <EyeOff className="w-3 h-3" /> Click to blur
                      </span>
                    )}
                  </button>

                  <div className="p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-slate-200 block">
                        {snap.label || `Snapshot #${idx + 1}`}
                      </span>
                      <span className="text-[10px] text-slate-400 capitalize">
                        {String(snap.eventType || 'alert').replace(/_/g, ' ')}
                      </span>
                    </div>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${badgeTone(snap.severity)}`}>
                      <AlertTriangle className="w-2.5 h-2.5 inline mr-1" />
                      {String(snap.severity || 'orange').toUpperCase()}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default IntegrityTimelineSection;
