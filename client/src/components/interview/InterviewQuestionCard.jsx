import React, { Suspense, lazy } from 'react';
import {
  Zap,
  Mic,
  Target,
  Shield,
  Sparkles,
  ChevronRight,
  AlertOctagon
} from 'lucide-react';
import DualInputAnswerBox from './DualInputAnswerBox';
import StarFeedbackCard from './StarFeedbackCard';
import InterviewHintsPanel from './InterviewHintsPanel';

// Lazy-load Monaco Editor only when rendering a coding round
const MonacoCodeEditor = lazy(() => import('./MonacoCodeEditor'));

export const InterviewQuestionCard = ({
  currentQuestion,
  session,
  answer,
  setAnswer,
  codingLanguage,
  setCodingLanguage,
  useVoiceMode,
  setUseVoiceMode,
  submitting,
  isProctorLocked = false,
  sessionId,
  setAnswerTelemetry,
  handleSubmitAnswer,
  starFeedback,
  evaluatingStar,
  handleEvaluateStar,
  unlockedHints,
  unlockingHint,
  handleUnlockHint,
  error
}) => {
  if (!currentQuestion) return null;

  return (
    <div className="bg-[#0F2238] border border-[#1B3A60] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
      {/* Proctoring Lock Warning Pill */}
      {isProctorLocked && (
        <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/50 text-rose-200 text-xs flex items-center gap-2.5 animate-pulse">
          <AlertOctagon className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>
            <strong className="text-white">Exam Answering Locked:</strong> Continuous camera monitoring is currently interrupted. Please enable your webcam and remain centered in frame to answer or submit questions.
          </span>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#52D68A]/10 text-[#52D68A] border border-[#52D68A]/20">
              <Zap className="w-3.5 h-3.5" /> Question #{session?.responses?.length ? session.responses.length + 1 : (session?.currentQuestionIndex || 0) + 1} of ~8
            </div>
            <span className="text-[11px] text-slate-400">
              Round {(session?.currentRoundIndex || 0) + 1} of {session?.rounds?.length || 6}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {currentQuestion.roundType !== 'mcq' && currentQuestion.roundType !== 'coding' && (
              <button
                type="button"
                onClick={() => setUseVoiceMode(!useVoiceMode)}
                className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-indigo-500/20 flex items-center gap-1.5 transition"
              >
                <Mic className="w-3 h-3 text-indigo-400" />
                {useVoiceMode ? 'Switch to Text Input' : 'Enable Voice Mode'}
              </button>
            )}

            <span className="text-xs text-slate-400 capitalize font-medium">
              Difficulty: <strong className="text-indigo-300">{currentQuestion.difficultyLevel}</strong>
            </span>
          </div>
        </div>

        <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">{currentQuestion.title}</h2>
        <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">{currentQuestion.prompt}</p>

        {/* Targeted Reason Badge */}
        {currentQuestion?.targetReason && (
          <div className="p-3 rounded-xl bg-[#52D68A]/10 border border-[#52D68A]/30 text-xs text-slate-200 flex items-start gap-2">
            <Target className="w-4 h-4 text-[#52D68A] flex-shrink-0 mt-0.5" />
            <span>
              <strong className="text-[#52D68A]">Why this question was selected:</strong> {currentQuestion.targetReason}
            </span>
          </div>
        )}
      </div>

      {/* Answering Interfaces (Coding vs MCQ vs Dual-Input) */}
      {currentQuestion.roundType === 'coding' ? (
        <div className="space-y-4">
          <Suspense
            fallback={
              <div className="h-[420px] rounded-2xl bg-[#0B192C] border border-[#1B3A60] flex flex-col items-center justify-center gap-3 text-slate-400">
                <div className="w-8 h-8 rounded-full border-2 border-[#1B3A60] border-t-[#52D68A] animate-spin" />
                <span className="text-xs font-medium">Loading Monaco Code Sandbox...</span>
              </div>
            }
          >
            <MonacoCodeEditor
              question={currentQuestion}
              sessionId={sessionId}
              code={answer}
              onChange={setAnswer}
              onSubmitSolution={(finalCode, lang, testResults, codeReview, options) => {
                setAnswer(finalCode);
                setCodingLanguage(lang);
                handleSubmitAnswer(finalCode, lang, options);
              }}
              submitting={submitting}
              isProctorLocked={isProctorLocked}
            />
          </Suspense>
        </div>
      ) : currentQuestion.roundType === 'mcq' && currentQuestion.options ? (
        <div className="space-y-3 pt-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Select the best answer:
          </div>
          <div className="grid grid-cols-1 gap-2.5">
            {currentQuestion.options.map((opt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setAnswer(opt.text)}
                disabled={submitting || isProctorLocked}
                className={`p-4 rounded-2xl border text-left text-sm transition-all flex items-start gap-3 disabled:opacity-50 disabled:cursor-not-allowed ${
                  answer === opt.text
                    ? 'bg-indigo-600/15 border-indigo-500 text-indigo-200 ring-1 ring-indigo-500 shadow-md'
                    : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-900'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5 ${
                    answer === opt.text ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {String.fromCharCode(65 + idx)}
                </span>
                <span>{opt.text}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <DualInputAnswerBox
          value={answer}
          onChange={setAnswer}
          onTelemetryChange={setAnswerTelemetry}
          sessionId={sessionId}
          questionId={currentQuestion._id || currentQuestion.id}
          disabled={submitting || isProctorLocked}
          placeholder={
            currentQuestion.roundType === 'behavioral'
              ? 'Type or speak your STAR story (Situation, Task, Action, Result)...'
              : 'Type your technical solution or speak to dictate your thoughts naturally...'
          }
        />
      )}

      {/* Behavioral STAR Structured Evaluation Display */}
      {starFeedback && (
        <div className="pt-2 animate-in fade-in">
          <StarFeedbackCard starEvaluation={starFeedback} />
        </div>
      )}

      {/* Practice Mode Hint Ladder (/sessions/:id/unlock-hint) */}
      <InterviewHintsPanel
        hints={currentQuestion?.hints || []}
        unlockedHints={unlockedHints}
        onUnlockHint={handleUnlockHint}
        unlockingHint={unlockingHint}
        isPractice={Boolean(session?.isPractice)}
      />

      {/* Error message */}
      {error && <div className="text-xs text-rose-400 font-medium">{error}</div>}

      {/* Action Controls for Non-Coding & Non-Voice modes */}
      {currentQuestion.roundType !== 'coding' && !(useVoiceMode || currentQuestion.roundType === 'voice') && (
        <div className="flex flex-col sm:flex-row items-center justify-between pt-4 border-t border-[#1B3A60] gap-3">
          <div className="text-xs text-slate-400 flex items-center gap-1.5 self-start sm:self-auto">
            <Shield className="w-3.5 h-3.5 text-[#52D68A]" /> Focus monitoring active
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto justify-end">
            {/* Standalone STAR Evaluator Button for Behavioral Rounds */}
            {(currentQuestion.roundType === 'behavioral' || currentQuestion.topic?.toLowerCase().includes('behavioral')) && (
              <button
                type="button"
                onClick={handleEvaluateStar}
                disabled={evaluatingStar || !answer.trim() || isProctorLocked}
                className="px-4 py-2.5 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/40 text-sm font-semibold rounded-xl transition flex items-center gap-2 disabled:opacity-50"
              >
                {evaluatingStar ? (
                  <div className="w-4 h-4 border-2 border-indigo-300 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-indigo-400" />
                    Check STAR Structure
                  </>
                )}
              </button>
            )}

            {/* Submit & Next Question */}
            <button
              type="button"
              onClick={() => handleSubmitAnswer()}
              disabled={submitting || isProctorLocked || (!answer && currentQuestion.roundType === 'mcq')}
              className="px-6 py-2.5 bg-[#52D68A] hover:bg-[#45C07A] text-[#0B192C] text-sm font-bold rounded-xl shadow-lg shadow-[#52D68A]/20 transition flex items-center gap-2 disabled:opacity-50"
            >
              {submitting ? (
                <div className="w-4 h-4 border-2 border-[#0B192C] border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <>
                  Submit & Next <ChevronRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default InterviewQuestionCard;
