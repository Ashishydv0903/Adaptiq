import React from 'react';
import { Lightbulb } from 'lucide-react';

export const InterviewHintsPanel = ({
  hints = [],
  unlockedHints = [],
  onUnlockHint,
  unlockingHint = false,
  isPractice = false
}) => {
  if (!isPractice && (!hints || hints.length === 0)) {
    return null;
  }

  return (
    <div className="p-3.5 bg-[#0B192C] border border-[#1B3A60] rounded-2xl space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
          <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
          Practice Hint Ladder
        </span>
        <button
          type="button"
          onClick={() => onUnlockHint(unlockedHints.length + 1)}
          disabled={unlockingHint || unlockedHints.length >= 3}
          className="px-3 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/30 text-xs font-semibold transition disabled:opacity-40"
        >
          {unlockingHint ? 'Unlocking...' : unlockedHints.length >= 3 ? 'All Hints Revealed' : `Reveal Hint ${unlockedHints.length + 1}`}
        </button>
      </div>

      <div className="space-y-1.5 pt-1">
        {unlockedHints.map((item, idx) => (
          <div key={idx} className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-100 flex items-start gap-2">
            <span className="font-bold text-amber-400 shrink-0">Level {item.level || idx + 1}:</span>
            <span className="leading-relaxed">{item.hint || (typeof item === 'string' ? item : '')}</span>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-slate-400">
        Hints provide progressive guidance with a minor scoring calibration in practice mode.
      </p>
    </div>
  );
};

export default InterviewHintsPanel;
