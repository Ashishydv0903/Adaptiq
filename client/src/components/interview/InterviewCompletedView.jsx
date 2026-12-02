import React, { useEffect } from 'react';
import { Award, Zap, Sparkles, Home } from 'lucide-react';
import ComprehensiveFeedbackReport from './ComprehensiveFeedbackReport';
import ExplainableFeedbackModal from '../feedback/ExplainableFeedbackModal';
import { stopAllMediaStreams } from '../../utils/mediaStreamRegistry';

export const InterviewCompletedView = ({
  loadingFeedback,
  comprehensiveFeedback,
  sessionId,
  abilityData,
  handleViewCompletionFeedback,
  evaluating,
  navigate,
  feedbackModalOpen,
  setFeedbackModalOpen,
  activeEvaluation
}) => {
  // Ensure all interview camera and mic streams are released once interview is completed
  useEffect(() => {
    stopAllMediaStreams();
  }, []);
  if (loadingFeedback) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center text-slate-300 bg-[#0B192C] px-4 text-center">
        <div className="w-12 h-12 border-4 border-[#52D68A] border-t-transparent rounded-full animate-spin mb-4" />
        <h2 className="text-xl font-bold text-white tracking-tight">
          Analyzing Your Monitored Interview...
        </h2>
        <p className="text-xs text-slate-300 max-w-md mt-1.5 leading-relaxed">
          Generating your plain-English strengths, improvement areas, and priority topics to focus on.
        </p>
      </div>
    );
  }

  if (comprehensiveFeedback) {
    return (
      <ComprehensiveFeedbackReport
        feedbackData={comprehensiveFeedback}
        sessionId={sessionId}
        onRetake={() => navigate('/candidate/dashboard')}
      />
    );
  }

  const scoreOutOf100 = Math.round(Math.max(10, Math.min(100, ((abilityData.theta + 3) / 6) * 100)));

  return (
    <div className="max-w-3xl mx-auto px-4 py-12 text-center space-y-6 bg-[#0B192C] text-white">
      <div className="inline-flex p-4 rounded-3xl bg-[#52D68A]/15 border border-[#52D68A]/30 text-[#52D68A] mb-2">
        <Award className="w-12 h-12" />
      </div>

      <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
        Great Job! Interview Completed 🎉
      </h1>
      <p className="text-slate-300 text-xs sm:text-sm max-w-xl mx-auto">
        You finished the assessment rounds. Here is your verified skill rating and personalized feedback.
      </p>

      {/* Final Ability Score Card */}
      <div className="bg-[#0F2238] border border-[#1B3A60] rounded-3xl p-6 shadow-2xl max-w-lg mx-auto space-y-4">
        <div className="text-xs uppercase font-semibold text-slate-300 tracking-wider">
          Your Final Score
        </div>
        <div className="text-5xl font-mono font-bold text-[#52D68A]">
          {scoreOutOf100} <span className="text-lg text-slate-400 font-sans font-normal">/ 100</span>
        </div>
        <div className="text-sm text-slate-200">
          Class Standing: <span className="font-bold text-amber-300">Top {Math.max(1, Math.round(100 - abilityData.percentile))}%</span>
        </div>

        <div className="pt-2 flex flex-wrap justify-center gap-3">
          <button
            onClick={handleViewCompletionFeedback}
            disabled={evaluating}
            className="px-5 py-2.5 bg-[#0B192C] hover:bg-[#132A46] text-white text-xs font-semibold rounded-xl border border-[#1B3A60] shadow-md flex items-center gap-2 transition-all"
          >
            {evaluating ? (
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-amber-300" /> View Answer Feedback & Tips
              </>
            )}
          </button>

          <button
            onClick={() => navigate('/skills/gap-analysis')}
            className="px-5 py-2.5 bg-[#52D68A] hover:bg-[#45C07A] text-[#0B192C] text-xs font-bold rounded-xl shadow-lg shadow-[#52D68A]/20 flex items-center gap-2 transition-all"
          >
            <Zap className="w-4 h-4 text-[#0B192C]" /> View My Skill Gaps & Study Plan
          </button>

          <button
            onClick={() => navigate('/candidate/dashboard')}
            className="px-5 py-2.5 bg-[#0B192C] hover:bg-[#132A46] text-slate-200 text-xs font-semibold rounded-xl border border-[#1B3A60] flex items-center gap-2 transition-all"
          >
            <Home className="w-4 h-4" /> Return to Dashboard
          </button>
        </div>
      </div>

      <ExplainableFeedbackModal
        isOpen={feedbackModalOpen}
        onClose={() => setFeedbackModalOpen(false)}
        evaluation={activeEvaluation}
        question={{ title: 'Assessment Responses Feedback' }}
      />
    </div>
  );
};

export default InterviewCompletedView;
