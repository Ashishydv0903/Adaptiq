import { useState, useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { api, sessionAPI } from '../services/api';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://127.0.0.1:5000';

export const useInterviewSession = ({
  sessionId,
  proctorHooks = {},
  isProctorLocked = false
}) => {
  const [session, setSession] = useState(null);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [answer, setAnswer] = useState('');
  const [codingLanguage, setCodingLanguage] = useState('javascript');
  const [useVoiceMode, setUseVoiceMode] = useState(false);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState('');
  const [lastFeedback, setLastFeedback] = useState(null);
  const [integrityWarnings, setIntegrityWarnings] = useState(0);

  // Pause / Resume & Server Timer State
  const [isPaused, setIsPaused] = useState(false);
  const [remainingTimerSeconds, setRemainingTimerSeconds] = useState(90);

  // Follow-Up Engine State
  const [activeFollowUp, setActiveFollowUp] = useState(null);
  const [followUpsCompleted, setFollowUpsCompleted] = useState([]);

  // Behavioral STAR state & Standalone Evaluator
  const [starFeedback, setStarFeedback] = useState(null);
  const [evaluatingStar, setEvaluatingStar] = useState(false);
  const [unlockedHints, setUnlockedHints] = useState([]);
  const [unlockingHint, setUnlockingHint] = useState(false);

  // Explainable AI Modal State
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [activeEvaluation, setActiveEvaluation] = useState(null);

  // Live IRT state
  const [abilityData, setAbilityData] = useState({
    theta: 0.0,
    sem: 1.0,
    percentile: 50.0,
    isLive: false
  });

  // Dual-Input telemetry state
  const [answerTelemetry, setAnswerTelemetry] = useState({
    inputMode: 'type',
    transcript: '',
    audioUrl: '',
    editedAfterTranscription: false,
    speechMetrics: null
  });
  const [spokenExplanation, setSpokenExplanation] = useState(null);

  // Comprehensive Points-Wise Feedback State
  const [comprehensiveFeedback, setComprehensiveFeedback] = useState(null);
  const [loadingFeedback, setLoadingFeedback] = useState(false);

  // Exit Interview Confirmation Modal State
  const [showExitModal, setShowExitModal] = useState(false);
  const [isExiting, setIsExiting] = useState(false);

  const socketRef = useRef(null);
  const [activeSocket, setActiveSocket] = useState(null);
  const questionStartTimeRef = useRef(Date.now());

  // Automatically activate voice mode if question requires voice
  useEffect(() => {
    if (currentQuestion) {
      if (currentQuestion.roundType === 'voice') {
        setUseVoiceMode(true);
      } else {
        setUseVoiceMode(false);
      }
    }
  }, [currentQuestion]);

  // Fetch points-wise feedback ONLY when assessment is officially completed
  useEffect(() => {
    if (session?.status === 'completed') {
      const fetchComprehensiveFeedback = async () => {
        setLoadingFeedback(true);
        try {
          const res = await api.get(`/sessions/${sessionId}/comprehensive-feedback`);
          if (res.data?.data) {
            setComprehensiveFeedback(res.data.data);
          }
        } catch (err) {
          console.warn('Could not load comprehensive feedback report:', err.message);
        } finally {
          setLoadingFeedback(false);
        }
      };
      fetchComprehensiveFeedback();
    }
  }, [session?.status, sessionId]);

  // Fetch assessment session details
  const fetchSession = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await api.get(`/sessions/${sessionId}`);
      const sessionData = res.data.data.session;
      setSession(sessionData);

      const initialTimer = res.data.data.timer?.remainingSeconds ?? sessionData.timer?.remainingSeconds ?? 90;
      setRemainingTimerSeconds(initialTimer);

      if (sessionData.status === 'paused') {
        setIsPaused(true);
      }

      setAbilityData({
        theta: sessionData.abilityTheta,
        sem: sessionData.abilitySem,
        percentile: sessionData.percentileScore,
        isLive: true
      });

      if (res.data.data.currentQuestion) {
        setCurrentQuestion(res.data.data.currentQuestion);
        questionStartTimeRef.current = Date.now();
      } else if (sessionData.isTargeted && sessionData.customQuestions && sessionData.customQuestions.length > 0) {
        const targetIndex = sessionData.responses?.length || 0;
        const targetQ = sessionData.customQuestions[targetIndex] || sessionData.customQuestions[0];
        setCurrentQuestion(targetQ);
        questionStartTimeRef.current = Date.now();
      } else if (sessionData.status !== 'completed') {
        const qRes = await api.post('/sessions/start', { track: sessionData.track });
        setCurrentQuestion(qRes.data.data.currentQuestion);
        if (qRes.data.data.session?.timer) {
          setRemainingTimerSeconds(qRes.data.data.session.timer.remainingSeconds);
        }
        questionStartTimeRef.current = Date.now();
      }
    } catch (err) {
      console.error('Fetch session error:', err);
      setError(err.response?.data?.message || 'Failed to load assessment session. Please retry.');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  // Initial load
  useEffect(() => {
    fetchSession();
  }, [fetchSession]);

  // Socket.io connection & integrity listeners
  useEffect(() => {
    let socket;
    const token = localStorage.getItem('token');
    socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      auth: { token }
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('join_session', sessionId);
      setActiveSocket(socket);
      setAbilityData((prev) => ({ ...prev, isLive: true }));
    });

    socket.on('session:ability_updated', (data) => {
      setAbilityData({
        theta: data.theta,
        sem: data.sem,
        percentile: data.percentileScore,
        isLive: true
      });
    });

    socket.on('session:completed', (data) => {
      setSession((prev) => ({
        ...prev,
        status: 'completed',
        abilityTheta: data.finalTheta,
        abilitySem: data.finalSEM,
        percentileScore: data.finalPercentile
      }));
    });

    const handleBlur = () => {
      if (isPaused) return;
      setIntegrityWarnings((prev) => prev + 1);
      socket.emit('client_integrity_event', {
        sessionId,
        eventType: 'tab_switch',
        timestamp: new Date().toISOString()
      });
      api.post(`/sessions/${sessionId}/integrity-event`, { eventType: 'tab_switch' }).catch(() => {});
    };

    const handleFullscreenChange = () => {
      if (!document.fullscreenElement && !isPaused) {
        socket.emit('client_integrity_event', {
          sessionId,
          eventType: 'fullscreen_exit',
          timestamp: new Date().toISOString()
        });
      }
    };

    const handlePaste = (e) => {
      if (isPaused) return;
      const pasted = e.clipboardData ? e.clipboardData.getData('text') : '';
      if (pasted.length > 50) {
        socket.emit('client_integrity_event', {
          sessionId,
          eventType: 'paste',
          metadata: { charCount: pasted.length },
          timestamp: new Date().toISOString()
        });
      }
    };

    window.addEventListener('blur', handleBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('paste', handlePaste);

    return () => {
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('paste', handlePaste);
      socket.disconnect();
    };
  }, [sessionId, isPaused]);

  // Pause session
  const handlePauseSession = async () => {
    try {
      const res = await api.post(`/sessions/${sessionId}/pause`);
      setIsPaused(true);
      if (res.data.data?.remainingSeconds !== undefined) {
        setRemainingTimerSeconds(res.data.data.remainingSeconds);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to pause assessment');
    }
  };

  // Resume session
  const handleResumeSession = async () => {
    try {
      const res = await api.post(`/sessions/${sessionId}/resume`);
      const { session: resumedSession, currentQuestion: resumedQ } = res.data.data;
      setSession(resumedSession);
      if (resumedQ) setCurrentQuestion(resumedQ);
      setRemainingTimerSeconds(resumedSession.timer?.remainingSeconds || 90);
      setIsPaused(false);
      questionStartTimeRef.current = Date.now();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to resume assessment');
    }
  };

  // Finish & Conclude Assessment Early
  const handleFinishAssessment = async () => {
    if (window.confirm('Are you ready to conclude your assessment and calculate your final certified score and explainable feedback?')) {
      setSubmitting(true);
      try {
        const res = await api.post(`/sessions/${sessionId}/finish`);
        const updated = res.data?.data?.session;
        setSession((prev) => ({
          ...prev,
          status: 'completed',
          abilityTheta: updated?.abilityTheta ?? abilityData.theta,
          percentileScore: updated?.percentileScore ?? abilityData.percentile
        }));
        setCurrentQuestion(null);
      } catch (err) {
        alert(err.response?.data?.message || 'Failed to conclude assessment');
      } finally {
        setSubmitting(false);
      }
    }
  };

  // Graceful Exit Interview handler
  const handleConfirmExitInterview = async (telemetryOverrides = {}) => {
    setIsExiting(true);
    try {
      const payload = {
        currentAnswer: answer ? {
          questionId: currentQuestion?._id || currentQuestion?.id,
          answer: answer,
          roundType: currentQuestion?.roundType
        } : null,
        integrityMetrics: { ...telemetryOverrides },
        auditLog: telemetryOverrides.auditLog || []
      };

      const res = await sessionAPI.exitSession(sessionId, payload);
      setShowExitModal(false);

      if (res.data?.data?.session) {
        setSession(res.data.data.session);
      } else {
        setSession((prev) => ({ ...prev, status: 'completed' }));
      }
      setCurrentQuestion(null);
    } catch (err) {
      console.error('Failed to exit session gracefully:', err);
      setSession((prev) => ({ ...prev, status: 'completed' }));
      setCurrentQuestion(null);
      setShowExitModal(false);
    } finally {
      setIsExiting(false);
    }
  };

  // Standalone STAR Evaluator (/sessions/:id/evaluate-star)
  const handleEvaluateStar = async () => {
    if (isProctorLocked) {
      setError('Cannot evaluate STAR structure while proctoring lock is active. Please turn on your camera.');
      return;
    }
    if (!answer.trim()) {
      alert('Please enter or dictate your response before checking STAR storytelling structure.');
      return;
    }
    try {
      setEvaluatingStar(true);
      const res = await api.post(`/sessions/${sessionId}/evaluate-star`, {
        questionId: currentQuestion._id || currentQuestion.id,
        candidateAnswer: answer
      });
      if (res.data?.data?.evaluation) {
        setStarFeedback(res.data.data.evaluation);
      }
    } catch (err) {
      console.error('STAR evaluation error:', err);
      alert(err.response?.data?.message || 'Could not evaluate STAR structure.');
    } finally {
      setEvaluatingStar(false);
    }
  };

  // Unlock Question Hints (/sessions/:id/unlock-hint)
  const handleUnlockHint = async (level = 1) => {
    try {
      setUnlockingHint(true);
      const res = await api.post(`/sessions/${sessionId}/unlock-hint`, {
        questionId: currentQuestion._id || currentQuestion.id,
        hintLevel: level
      });
      if (res.data?.data) {
        const hintObj = res.data.data.unlockedHint || { level, hintText: `Hint level ${level} unlocked.` };
        setUnlockedHints((prev) => {
          if (prev.some((h) => h.level === hintObj.level)) return prev;
          return [...prev, hintObj];
        });
      }
    } catch (err) {
      console.warn('Hint unlock warning:', err.message);
    } finally {
      setUnlockingHint(false);
    }
  };

  // Submit Answer to Main Question
  const handleSubmitAnswer = async (overrideAnswer, overrideLang, options = {}) => {
    if (isProctorLocked) {
      setError('Submission blocked: Continuous camera monitoring and face presence are required. Please ensure camera is on and face is visible.');
      return;
    }

    const finalAnswer = overrideAnswer !== undefined ? overrideAnswer : answer;
    const finalLang = overrideLang || codingLanguage || 'javascript';
    const continueWithoutRunning = Boolean(options.continueWithoutRunning);

    if (!finalAnswer.trim() && currentQuestion?.roundType !== 'mcq') {
      alert('Please provide an answer before submitting.');
      return;
    }

    setSubmitting(true);
    setError('');

    const durationSeconds = Math.round((Date.now() - questionStartTimeRef.current) / 1000);

    // Typing-pattern & AI risk checks via proctorHooks
    if (proctorHooks.checkAnswerSpeed) {
      proctorHooks.checkAnswerSpeed({ text: finalAnswer, durationSeconds });
    }
    if (proctorHooks.checkAITextRisk) {
      proctorHooks.checkAITextRisk(finalAnswer, currentQuestion?.prompt || currentQuestion?.title);
    }

    try {
      const res = await api.post(`/sessions/${sessionId}/answer`, {
        questionId: currentQuestion._id || currentQuestion.id,
        answer: finalAnswer,
        language: finalLang,
        durationSeconds,
        inputMode: answerTelemetry?.inputMode || 'type',
        transcript: answerTelemetry?.transcript || '',
        audioUrl: answerTelemetry?.audioUrl || '',
        editedAfterTranscription: Boolean(answerTelemetry?.editedAfterTranscription),
        speechMetrics: answerTelemetry?.speechMetrics || null,
        spokenExplanation: spokenExplanation || null,
        continueWithoutRunning
      });

      const { data } = res.data;

      setLastFeedback({
        wasCorrect: data.feedback?.wasCorrect,
        score: data.feedback?.score,
        newTheta: data.theta
      });

      if (data.feedback?.starEvaluation) {
        setStarFeedback(data.feedback.starEvaluation);
      } else {
        setStarFeedback(null);
      }

      if (data.rounds) {
        setSession((prev) => ({
          ...prev,
          rounds: data.rounds,
          currentRound: data.currentRound,
          currentRoundIndex: data.currentRoundIndex
        }));
      }

      if (session?.isPractice && data.feedback) {
        setActiveEvaluation(data.feedback);
        setFeedbackModalOpen(true);
      }

      setUnlockedHints([]);

      if (data.isCompleted) {
        setSession((prev) => ({ ...prev, status: 'completed' }));
        setCurrentQuestion(null);
      } else {
        setCurrentQuestion(data.nextQuestion);
        setAnswer('');
        setActiveFollowUp(null);
        setFollowUpsCompleted([]);
        setRemainingTimerSeconds(data.timer?.remainingSeconds || 90);
        questionStartTimeRef.current = Date.now();
      }
    } catch (err) {
      const isUnavailable =
        err.response?.status === 503 ||
        err.response?.data?.code === 'EXECUTION_UNAVAILABLE' ||
        (err.response?.data?.message || '').includes('unavailable');

      if (isUnavailable) {
        setError('Code execution is unavailable right now. Retry, or continue without running.');
      } else {
        setError(err.response?.data?.message || 'Failed to submit answer');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAnalyzeWithAI = async () => {
    if (!answer.trim()) {
      alert('Please provide your response before analyzing.');
      return;
    }

    setEvaluating(true);
    setError('');

    const durationSeconds = Math.round((Date.now() - questionStartTimeRef.current) / 1000);

    if (proctorHooks.checkAnswerSpeed) {
      proctorHooks.checkAnswerSpeed({ text: answer, durationSeconds });
    }
    if (proctorHooks.checkAITextRisk) {
      proctorHooks.checkAITextRisk(answer, currentQuestion?.prompt || currentQuestion?.title);
    }

    try {
      const res = await api.post(`/sessions/${sessionId}/evaluate-response`, {
        questionId: currentQuestion._id || currentQuestion.id,
        answer,
        telemetry: { durationSeconds, tabSwitches: integrityWarnings }
      });

      const evalData = res.data.data.evaluation || res.data.data.pipeline;
      setActiveEvaluation(evalData);
      setFeedbackModalOpen(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to analyze response with AI');
    } finally {
      setEvaluating(false);
    }
  };

  const handleViewCompletionFeedback = async () => {
    setEvaluating(true);
    try {
      const res = await api.get(`/sessions/${sessionId}/evaluations`);
      const evals = res.data.data.evaluations;
      if (evals && evals.length > 0) {
        setActiveEvaluation(evals[0]);
        setFeedbackModalOpen(true);
      } else {
        const feedbackRes = await api.get(`/sessions/${sessionId}/feedback/default`);
        setActiveEvaluation(feedbackRes.data.data.evaluation);
        setFeedbackModalOpen(true);
      }
    } catch (err) {
      alert('Failed to load feedback report');
    } finally {
      setEvaluating(false);
    }
  };

  const handleTimeUp = () => {
    if (!isPaused && !submitting) {
      handleSubmitAnswer();
    }
  };

  return {
    session,
    setSession,
    currentQuestion,
    setCurrentQuestion,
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
    lastFeedback,
    integrityWarnings,
    isPaused,
    setIsPaused,
    remainingTimerSeconds,
    setRemainingTimerSeconds,
    activeFollowUp,
    setActiveFollowUp,
    followUpsCompleted,
    setFollowUpsCompleted,
    starFeedback,
    evaluatingStar,
    unlockedHints,
    unlockingHint,
    feedbackModalOpen,
    setFeedbackModalOpen,
    activeEvaluation,
    setActiveEvaluation,
    abilityData,
    setAbilityData,
    answerTelemetry,
    setAnswerTelemetry,
    spokenExplanation,
    setSpokenExplanation,
    comprehensiveFeedback,
    loadingFeedback,
    showExitModal,
    setShowExitModal,
    isExiting,
    activeSocket,
    questionStartTimeRef,
    fetchSession,
    handlePauseSession,
    handleResumeSession,
    handleFinishAssessment,
    handleConfirmExitInterview,
    handleEvaluateStar,
    handleUnlockHint,
    handleSubmitAnswer,
    handleAnalyzeWithAI,
    handleViewCompletionFeedback,
    handleTimeUp
  };
};

export default useInterviewSession;
