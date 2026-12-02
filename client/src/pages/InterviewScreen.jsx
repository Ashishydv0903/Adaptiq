import React, { useState, useEffect, useRef, useMemo, Suspense, lazy } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useProctor } from '../hooks/useProctor';
import { useInterviewSession } from '../hooks/useInterviewSession';
import { AbilityMeter } from '../components/interview/AbilityMeter';
import { QuestionTimer } from '../components/interview/QuestionTimer';
import RoundProgressBar from '../components/interview/RoundProgressBar';
import LiveProctoringMonitor from '../components/interview/LiveProctoringMonitor';
import InterviewHeader from '../components/interview/InterviewHeader';
import InterviewExitModal from '../components/interview/InterviewExitModal';
import InterviewPausedModal from '../components/interview/InterviewPausedModal';
import { ProctorWarningBanner } from '../components/interview/ProctorWarningBanner';
import InterviewQuestionCard from '../components/interview/InterviewQuestionCard';
import { stopAllMediaStreams } from '../utils/mediaStreamRegistry';

// Lazy-load secondary / conditional interview views
const ProctorDemoControls = lazy(() => import('../components/interview/ProctorDemoControls'));
const InterviewCompletedView = lazy(() => import('../components/interview/InterviewCompletedView'));
import {
  AlertTriangle,
  AlertOctagon,
  CheckCircle2,
  Sparkles,
  Pause,
  LogOut,
  RotateCcw,
  Home,
  Camera,
  CameraOff,
  Zap
} from 'lucide-react';

export const InterviewScreen = () => {
  const { sessionId } = useParams();
  const navigate = useNavigate();

  const proctorVideoRef = useRef(null);
  const liveProctorRef = useRef(null);
  const proctorRef = useRef(null);
  const [cameraActive, setCameraActive] = useState(true);
  const [missingFaceSeconds, setMissingFaceSeconds] = useState(0);

  // Reference biometric embedding from pre-interview system check
  const referenceEmbedding = useMemo(() => {
    try {
      const raw = sessionStorage.getItem('adaptiq_proctor_ref_emb');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const hasEnrolledBiometrics = Boolean(
    referenceEmbedding ||
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('adaptiq_proctor_ref_emb'))
  );

  const isProctorLockedRef = useRef(false);

  // Interview session hook encapsulating state, timers, submissions, and feedback
  const sessionHook = useInterviewSession({
    sessionId,
    isProctorLocked: isProctorLockedRef.current,
    proctorHooks: {
      checkAnswerSpeed: (...args) => proctorRef.current?.checkAnswerSpeed?.(...args),
      checkAITextRisk: (...args) => proctorRef.current?.checkAITextRisk?.(...args)
    }
  });

  const {
    session,
    currentQuestion,
    answer,
    setAnswer,
    codingLanguage,
    setCodingLanguage,
    useVoiceMode,
    setUseVoiceMode,
    loading,
    submitting,
    evaluating,
    error,
    setError,
    integrityWarnings,
    isPaused,
    setIsPaused,
    remainingTimerSeconds,
    starFeedback,
    evaluatingStar,
    unlockedHints,
    unlockingHint,
    feedbackModalOpen,
    setFeedbackModalOpen,
    activeEvaluation,
    abilityData,
    setAnswerTelemetry,
    comprehensiveFeedback,
    loadingFeedback,
    showExitModal,
    setShowExitModal,
    isExiting,
    activeSocket,
    fetchSession,
    handlePauseSession,
    handleResumeSession,
    handleFinishAssessment,
    handleConfirmExitInterview,
    handleEvaluateStar,
    handleUnlockHint,
    handleSubmitAnswer,
    handleViewCompletionFeedback,
    handleTimeUp
  } = sessionHook;

  const isProctoringActive = Boolean(
    session?.isProctored ||
    hasEnrolledBiometrics ||
    session?.proctoringEnrolment?.status === 'enrolled'
  );

  // Web Worker continuous AI proctoring hook with browser, typing, audio & time-decayed scoring
  const proctor = useProctor({
    videoRef: proctorVideoRef,
    sessionId,
    referenceEmbedding,
    isEnabled: isProctoringActive && !isPaused && session?.status !== 'completed',
    hasCameraConsent: isProctoringActive && cameraActive,
    isWriteMode: true,
    socket: activeSocket
  });
  proctorRef.current = proctor;

  const {
    latestWarning,
    dismissWarning,
    violationCounts,
    integrityScore,
    trustScore,
    integrityStatus,
    sessionControlState,
    liveFaceInFrame,
    liveGaze,
    liveEyeFocus,
    tabSwitchCount,
    focusStatus,
    facePresenceStatus,
    cameraAvailable,
    micAvailable,
    facePresencePct,
    focusRetentionPct,
    trustDeductions,
    auditLog,
    isFaceMissingLong,
    modelsError,
    isLowPerformanceMode,
    isLowPowerMode,
    toggleLowPowerMode,
    isDetectionPaused,
    cameraCheckStatus,
    proctorDebugStats,
    retryModels,
    injectDemoEvent
  } = proctor;

  // Real-time camera status & face absence evaluation
  const isCameraOff = !cameraActive || !cameraAvailable;
  const isFaceAbsent = !liveFaceInFrame || liveGaze === 'no_face' || facePresenceStatus === 'face_missing' || isFaceMissingLong;
  const isProctorLocked = Boolean(
    isProctoringActive &&
    !isPaused &&
    session?.status !== 'completed' &&
    (isCameraOff || isFaceAbsent || missingFaceSeconds >= 1)
  );
  isProctorLockedRef.current = isProctorLocked;

  // Track continuous face absence / covered camera to enforce proctoring integrity lock
  useEffect(() => {
    if (!isProctoringActive) {
      setMissingFaceSeconds(0);
      return;
    }
    let interval = null;
    const isMissing = !liveFaceInFrame || liveGaze === 'no_face' || !cameraActive || !cameraAvailable || facePresenceStatus === 'face_missing';

    if (isMissing && !isPaused && session?.status !== 'completed') {
      interval = setInterval(() => {
        setMissingFaceSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      setMissingFaceSeconds(0);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isProctoringActive, liveFaceInFrame, liveGaze, cameraActive, cameraAvailable, facePresenceStatus, isPaused, session?.status]);

  // Automatically update pause state if recruiter/onRed policy triggers pause
  useEffect(() => {
    if (sessionControlState?.status === 'paused' && !isPaused) {
      setIsPaused(true);
    } else if (sessionControlState?.status === 'in_progress' && isPaused) {
      setIsPaused(false);
    }
  }, [sessionControlState?.status, isPaused, setIsPaused]);

  // Guarantee that camera/mic streams are completely shut down when navigating away from the interview screen
  useEffect(() => {
    return () => {
      if (liveProctorRef.current) {
        try {
          liveProctorRef.current.stopCamera();
        } catch (e) {}
      }
      if (proctorVideoRef.current && proctorVideoRef.current.srcObject) {
        try {
          const stream = proctorVideoRef.current.srcObject;
          if (stream.getTracks) {
            stream.getTracks().forEach((track) => {
              try { track.stop(); } catch (e) {}
            });
          }
        } catch (e) {}
        proctorVideoRef.current.srcObject = null;
      }
      stopAllMediaStreams();
    };
  }, []);

  // Stop camera immediately as soon as interview is completed or terminated
  useEffect(() => {
    if (session?.status === 'completed' || session?.status === 'terminated' || sessionControlState?.status === 'terminated') {
      if (liveProctorRef.current) {
        try {
          liveProctorRef.current.stopCamera();
        } catch (e) {}
      }
      if (proctorVideoRef.current && proctorVideoRef.current.srcObject) {
        try {
          const stream = proctorVideoRef.current.srcObject;
          if (stream.getTracks) {
            stream.getTracks().forEach((track) => {
              try { track.stop(); } catch (e) {}
            });
          }
        } catch (e) {}
        proctorVideoRef.current.srcObject = null;
      }
      stopAllMediaStreams();
    }
  }, [session?.status, sessionControlState?.status]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B192C] flex flex-col items-center justify-center text-slate-300">
        <div className="w-10 h-10 border-4 border-[#52D68A] border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm font-medium tracking-wide">Setting up your interview questions...</p>
      </div>
    );
  }

  // Error Screen if loading failed and no question is present
  if (error && !currentQuestion) {
    return (
      <div className="min-h-screen bg-[#0B192C] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-[#0F2238] border border-rose-500/40 rounded-3xl p-8 text-center space-y-5 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-400">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-white tracking-tight">Could Not Load Interview</h2>
            <p className="text-xs text-rose-300 leading-relaxed">{error}</p>
          </div>
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={() => {
                setError('');
                fetchSession();
              }}
              className="w-full sm:w-auto px-5 py-2.5 bg-[#52D68A] hover:bg-[#45C07A] text-[#0B192C] text-xs font-bold rounded-xl shadow-lg transition flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" /> Retry Loading
            </button>
            <button
              onClick={() => navigate('/candidate/dashboard')}
              className="w-full sm:w-auto px-5 py-2.5 bg-[#0B192C] hover:bg-[#132A46] text-slate-200 text-xs font-semibold rounded-xl border border-[#1B3A60] transition flex items-center justify-center gap-2"
            >
              <Home className="w-4 h-4" /> Return to Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  // If session is active but current question is still being prepared
  if (!currentQuestion && session?.status !== 'completed') {
    return (
      <div className="min-h-screen bg-[#0B192C] flex flex-col items-center justify-center text-slate-300 p-4 text-center">
        <div className="w-10 h-10 border-4 border-[#52D68A] border-t-transparent rounded-full animate-spin mb-4" />
        <h2 className="text-lg font-bold text-white">Preparing Your Tailored Questions...</h2>
        <p className="text-xs text-slate-400 max-w-sm mt-1">
          Configuring your adaptive DSA concepts and resume deep-dive modules.
        </p>
        <button
          onClick={fetchSession}
          className="mt-4 px-4 py-2 bg-[#1B3A60] hover:bg-[#224775] text-white text-xs font-bold rounded-xl transition flex items-center gap-2"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Refresh Questions
        </button>
      </div>
    );
  }

  // Session Completed Screen (Points-Wise Feedback & Topics to Focus On)
  if (session?.status === 'completed') {
    return (
      <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading completion scorecard...</div>}>
        <InterviewCompletedView
          loadingFeedback={loadingFeedback}
          comprehensiveFeedback={comprehensiveFeedback}
          sessionId={sessionId}
          abilityData={abilityData}
          handleViewCompletionFeedback={handleViewCompletionFeedback}
          evaluating={evaluating}
          navigate={navigate}
          feedbackModalOpen={feedbackModalOpen}
          setFeedbackModalOpen={setFeedbackModalOpen}
          activeEvaluation={activeEvaluation}
        />
      </Suspense>
    );
  }

  // Session Terminated by Proctor Overlay / Screen
  if (sessionControlState?.status === 'terminated' || session?.status === 'terminated') {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <div className="bg-[#0F2238] border-2 border-rose-500/50 rounded-3xl p-8 shadow-2xl space-y-6">
          <div className="w-16 h-16 rounded-full bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-400">
            <AlertOctagon className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-white tracking-tight">Interview Session Terminated</h2>
            <p className="text-sm text-rose-300">
              {sessionControlState?.reason || 'This interview has been terminated by the proctoring authority due to an integrity policy infraction.'}
            </p>
          </div>
          <p className="text-xs text-slate-400">
            All audit logs, biometric embeddings, and alert evidence have been recorded in accordance with proctoring compliance.
          </p>
          <button
            onClick={() => navigate('/candidate/dashboard')}
            className="px-6 py-2.5 bg-[#0B192C] hover:bg-[#132A46] text-slate-200 text-xs font-semibold rounded-xl border border-[#1B3A60] inline-flex items-center gap-2 transition"
          >
            <Home className="w-4 h-4" /> Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Persistent Top Header Bar with Exit Interview Button */}
      <InterviewHeader
        session={session}
        isProctoringActive={isProctoringActive}
        onExitClick={() => setShowExitModal(true)}
      />

      {/* Recruiter Immediate Advisory Warning Banner */}
      {sessionControlState?.activeWarning && (
        <div role="alert" aria-live="assertive" className="p-4 bg-rose-500/15 border-2 border-rose-500/60 rounded-2xl text-rose-200 text-sm flex items-start justify-between gap-3 shadow-xl animate-bounce">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-white">PROCTOR DIRECT ADVISORY</div>
              <p className="text-xs text-rose-200 mt-0.5">{sessionControlState.activeWarning}</p>
            </div>
          </div>
          <button
            onClick={dismissWarning}
            className="text-xs bg-rose-500/20 hover:bg-rose-500/40 text-rose-200 px-2.5 py-1 rounded-lg border border-rose-500/30 transition"
          >
            Acknowledge
          </button>
        </div>
      )}

      {/* Real-Time Candidate-Side Proctoring Warning Banner */}
      {isProctoringActive && (
        <ProctorWarningBanner
          warning={latestWarning}
          onDismiss={dismissWarning}
          counts={violationCounts}
          integrityScore={integrityScore}
          integrityStatus={integrityStatus}
        />
      )}

      {/* Integrity Warning Banner */}
      {isProctoringActive && integrityWarnings > 0 && (
        <div role="status" aria-live="polite" className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-400 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            <span>Window blur detected ({integrityWarnings} switch). Proctoring integrity log active.</span>
          </div>
          <span className="font-mono text-[11px] text-amber-300">Monitored</span>
        </div>
      )}

      {/* Targeted Interview Banner (If Personalized by Resume + JD) */}
      {(session?.isTargeted || session?.targetRole) && (
        <div className="bg-[#0F2238] border border-[#52D68A]/40 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#52D68A]/15 text-[#52D68A] flex items-center justify-center flex-shrink-0 border border-[#52D68A]/30 font-bold">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#52D68A] bg-[#52D68A]/10 px-2 py-0.5 rounded-full border border-[#52D68A]/20">
                  Targeted Mock Interview
                </span>
                <span className="text-xs text-slate-400">Personalized to your Resume & Job Description</span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-white mt-0.5">
                {session?.targetRole || 'Software Development Engineer'} {session?.targetCompany ? `• ${session?.targetCompany}` : ''}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
            <span className="px-2.5 py-1 rounded-lg bg-[#0B192C] border border-[#1B3A60] font-medium text-amber-300">
              Resume Projects
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#0B192C] border border-[#1B3A60] font-medium text-[#52D68A]">
              Core CS
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#0B192C] border border-[#1B3A60] font-medium text-sky-400">
              DSA Screening
            </span>
          </div>
        </div>
      )}

      {/* Multi-Round Stepper & Progress Bar */}
      <RoundProgressBar
        rounds={session?.rounds || []}
        currentRoundIndex={session?.currentRoundIndex || 0}
        currentRoundType={session?.currentRound || currentQuestion?.roundType}
      />

      {/* Top HUD: Proctoring Camera Feed & Ability Meter & Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Continuous Live Proctoring Camera Feed OR Practice Sandbox Card */}
        <div className="lg:col-span-4 order-2 lg:order-1">
          {isProctoringActive ? (
            <LiveProctoringMonitor
              ref={liveProctorRef}
              sessionId={sessionId}
              videoRef={proctorVideoRef}
              integrityWarnings={integrityWarnings}
              integrityScore={integrityScore}
              trustScore={trustScore}
              integrityStatus={integrityStatus}
              onCameraStatusChange={setCameraActive}
              faceInFrame={liveFaceInFrame}
              gazeStatus={liveGaze}
              eyeFocusRatio={liveEyeFocus}
              focusStatus={focusStatus}
              facePresenceStatus={facePresenceStatus}
              tabSwitchCount={tabSwitchCount}
              facePresencePct={facePresencePct}
              focusRetentionPct={focusRetentionPct}
              cameraAvailable={cameraAvailable}
              micAvailable={micAvailable}
              trustDeductions={trustDeductions}
              isLowPowerMode={isLowPowerMode}
              onToggleLowPowerMode={toggleLowPowerMode}
              isDetectionPaused={isDetectionPaused}
              cameraCheckStatus={cameraCheckStatus}
              proctorDebugStats={proctorDebugStats}
            />
          ) : (
            <div className="bg-[#0F2238] border border-[#1B3A60] rounded-2xl p-4 text-center space-y-2.5 shadow-lg">
              <div className="inline-flex p-2.5 rounded-xl bg-[#52D68A]/10 text-[#52D68A] border border-[#52D68A]/20">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="text-xs font-bold text-white uppercase tracking-wider">Practice Sandbox Mode</div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Camera and proctoring checks are disabled. Take your time, practice speaking or typing comfortably!
              </p>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#52D68A]/15 text-[#52D68A] text-[11px] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" /> Proctoring Off
              </div>
            </div>
          )}
        </div>

        {/* Ability Meter & Session Controls */}
        <div className="lg:col-span-8 order-1 lg:order-2 space-y-4">
          <AbilityMeter
            theta={abilityData.theta}
            sem={abilityData.sem}
            percentile={abilityData.percentile}
            isLive={abilityData.isLive}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Server-Validated Question Timer */}
            <QuestionTimer
              totalSeconds={remainingTimerSeconds}
              onTimeUp={handleTimeUp}
              isRunning={!submitting && !isPaused}
            />

            {/* Pause / Resume / Exit Control Box */}
            <div className="bg-[#0F2238] border border-[#1B3A60] rounded-2xl p-3.5 space-y-2 text-xs">
              <div className="flex justify-between items-center text-slate-300">
                <span>Continuous Monitoring</span>
                <span className={`font-semibold ${isProctoringActive ? 'text-[#52D68A]' : 'text-slate-400'}`}>
                  {isProctoringActive ? 'Camera Feed Active' : 'Disabled (Practice)'}
                </span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>Round Format</span>
                <span className="font-semibold text-amber-300 uppercase">{currentQuestion?.roundType}</span>
              </div>

              <div className="pt-1 flex gap-2">
                <button
                  type="button"
                  onClick={handlePauseSession}
                  disabled={isPaused || submitting}
                  className="flex-1 py-1.5 px-2 rounded-xl bg-[#0B192C] hover:bg-[#132A46] border border-[#1B3A60] text-slate-200 text-xs font-medium flex items-center justify-center gap-1 transition"
                >
                  <Pause className="w-3.5 h-3.5 text-amber-400" />
                  Pause
                </button>
                <button
                  type="button"
                  onClick={handleFinishAssessment}
                  disabled={submitting}
                  className="flex-1 py-1.5 px-2 rounded-xl bg-[#52D68A]/15 hover:bg-[#52D68A]/25 border border-[#52D68A]/40 text-[#52D68A] text-xs font-semibold flex items-center justify-center gap-1 transition"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#52D68A]" />
                  Conclude
                </button>
                <button
                  type="button"
                  onClick={() => setShowExitModal(true)}
                  disabled={submitting}
                  className="py-1.5 px-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center justify-center gap-1 transition"
                  title="Exit interview early"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-400" />
                  Exit
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Active Question Card Component */}
      <InterviewQuestionCard
        currentQuestion={currentQuestion}
        session={session}
        answer={answer}
        setAnswer={setAnswer}
        codingLanguage={codingLanguage}
        setCodingLanguage={setCodingLanguage}
        useVoiceMode={useVoiceMode}
        setUseVoiceMode={setUseVoiceMode}
        submitting={submitting}
        isProctorLocked={isProctorLocked}
        sessionId={sessionId}
        setAnswerTelemetry={setAnswerTelemetry}
        handleSubmitAnswer={handleSubmitAnswer}
        starFeedback={starFeedback}
        evaluatingStar={evaluatingStar}
        handleEvaluateStar={handleEvaluateStar}
        unlockedHints={unlockedHints}
        unlockingHint={unlockingHint}
        handleUnlockHint={handleUnlockHint}
        error={error}
      />

      {/* Closed Camera / Face Missing Blocking Proctoring Overlay */}
      {isProctorLocked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#071322]/95 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-[#0F2238] border-2 border-rose-500 rounded-3xl p-8 max-w-lg w-full text-center space-y-5 shadow-2xl">
            <div className="w-16 h-16 rounded-full bg-rose-500/20 border border-rose-500/40 flex items-center justify-center mx-auto text-rose-400">
              <CameraOff className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-rose-400 bg-rose-500/10 px-3 py-1 rounded-full border border-rose-500/30">
                PROCTORING INTEGRITY LOCK
              </span>
              <h3 className="text-xl font-bold text-white tracking-tight pt-2">
                {isCameraOff ? 'Webcam Stream Disconnected or Blocked' : 'Candidate Not Detected in Camera Frame'}
              </h3>
              <p className="text-xs text-rose-200 leading-relaxed">
                {isCameraOff
                  ? 'Your webcam is currently turned off, disconnected, or permission has been revoked. Continuous camera monitoring is strictly mandatory for the entire duration of the assessment.'
                  : `No face is detected in your webcam stream (${missingFaceSeconds || 1}s elapsed). In accordance with proctoring integrity policies, you must remain centered and clearly visible in front of your camera at all times.`}
              </p>
            </div>

            <div className="p-3 bg-[#0B192C] rounded-2xl border border-rose-500/30 text-xs text-slate-300">
              Exam answering, code editing, and submissions are strictly locked. Restore continuous camera monitoring to resume.
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  liveProctorRef.current?.startCamera();
                  setCameraActive(true);
                }}
                className="w-full sm:w-auto px-5 py-2.5 bg-[#52D68A] hover:bg-[#45C07A] text-[#0B192C] text-xs font-bold rounded-xl shadow-lg transition flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4" /> Turn On / Reconnect Camera
              </button>
            </div>

            <div className="text-[11px] text-amber-300 font-mono">
              Integrity Status: {integrityStatus} • Focus: 0% • Continuous AI Monitoring
            </div>
          </div>
        </div>
      )}

      {/* Exit Interview Confirmation Dialog Modal */}
      <InterviewExitModal
        isOpen={showExitModal}
        isExiting={isExiting}
        onClose={() => setShowExitModal(false)}
        onConfirmExit={() =>
          handleConfirmExitInterview({
            facePresencePct,
            focusRetentionPct,
            tabSwitchCount,
            cameraAvailable,
            micAvailable,
            trustScore: trustScore !== undefined ? trustScore : integrityScore,
            trustDeductions,
            auditLog
          })
        }
      />

      {/* Paused Overlay Modal */}
      <InterviewPausedModal
        isPaused={isPaused}
        remainingSeconds={remainingTimerSeconds}
        onResume={handleResumeSession}
      />

      {/* Low Performance Mode Warning Pill */}
      {isLowPerformanceMode && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 bg-amber-950/90 border border-amber-500/50 rounded-full px-4 py-1 text-xs text-amber-200 shadow-xl backdrop-blur-md flex items-center gap-2">
          <Zap className="w-3.5 h-3.5 text-amber-400" />
          <span>Low Performance Mode: Vision inference exceeded 400ms. Reduced frame rate to preserve device responsiveness.</span>
        </div>
      )}

      {/* Models Error Blocking Overlay (Fail Loudly) */}
      {modelsError && (
        <div className="fixed inset-0 z-50 bg-[#0B192C]/95 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#0F2238] border-2 border-rose-500 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl text-center space-y-4 animate-in fade-in">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
              <AlertOctagon className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-bold text-white tracking-tight">AI Proctoring Models Required</h2>
            <p className="text-xs text-rose-200 leading-relaxed">
              {modelsError}
            </p>
            <p className="text-[11px] text-slate-400">
              The interview cannot proceed without computer vision integrity models. There is no silent fallback to simulation.
            </p>
            <button
              type="button"
              onClick={retryModels}
              className="px-5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-2 mx-auto shadow-lg"
            >
              <RotateCcw className="w-4 h-4" /> Retry Loading Models
            </button>
          </div>
        </div>
      )}

      {/* Viva Demo Controls (visible only when VITE_DEMO_MODE === 'true') */}
      <Suspense fallback={null}>
        <ProctorDemoControls onInjectEvent={injectDemoEvent} />
      </Suspense>
    </div>
  );
};

export default InterviewScreen;
